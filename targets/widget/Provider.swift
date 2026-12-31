import CoreLocation
import WidgetKit

struct Entry: TimelineEntry {
    enum Content {
        case departures([NearbyMode], updated: Date)
        /// Stops whose lines and times are still to come. `dim` alternates, to make them pulse.
        case loading([NearbyMode], dim: Bool)
        /// Stops without recent times, and a hint to refresh.
        case stops([NearbyMode])
        case message(String)
    }

    var date: Date
    var choice = Choice()
    var content: Content
    /// How long this took to load. Only in debug builds.
    var timing: String?

    static func sample(at now: Date) -> Entry {
        Entry(date: now, content: .departures(Nearby.sample(at: now).upcoming(at: now, timetable: false), updated: now))
    }
}

/// An error whose text is shown in the widget. Only for what the refresh button cannot fix.
struct Problem: Error {
    var text: String
}

struct Provider: AppIntentTimelineProvider {
    /// When to refresh each day, in local time: before the usual trips to and from work.
    /// iOS never says when the widget is looked at, so this is mainly to know the stops by then,
    /// and the refresh button gets the times. iOS also reloads widgets that use location after
    /// a significant move. Each refresh costs about 7 requests of the server's monthly quota.
    private static let refreshHours = [7, 16]
    private static let retryMinutes = 10.0
    /// After this, a lack of departures only means that the last answer has run out.
    private static let emptyIsTrueSeconds = 600.0
    /// How long a press of a mode button may wait for the times before the widget shows that it is
    /// loading. iOS always draws the widget once after a press, but may put off drawing it again.
    private static let directSeconds = 1.5
    static let refreshPrompt = "Tap refresh to get new times."

    func placeholder(in context: Context) -> Entry { .sample(at: .now) }

    func snapshot(for intent: ModesIntent, in context: Context) async -> Entry {
        if context.isPreview { return .sample(at: .now) }
        return await load(intent, in: context).entries[0]
    }

    func timeline(for intent: ModesIntent, in context: Context) async -> Timeline<Entry> {
        let size = context.family.description
        let ignoresKnown = Timing.ignoresKnownLocation(intent)
        let press = Loading.press
        guard Loading.isFirstTimeline(for: size), let press else {
            let timeline = await load(intent, in: context)
            if let press { Loading.finished(for: size, press) }
            return timeline
        }
        // Usually the times come soon enough to be what is drawn after the press.
        let request = Request(Choice.load(), Settings.load(), context.family, press: press, ignoresKnownLocation: ignoresKnown)
        Task { try? await Loads.shared.load(request) }
        if await Loads.shared.isReady(request, within: Self.directSeconds) {
            let timeline = await load(intent, in: context) // the same answer
            Loading.finished(for: size, press)
            return timeline
        }
        // iOS usually asks again by itself. If it has not soon, ask it to, more than once because
        // it may ignore that. This also keeps the widget running meanwhile.
        ProcessInfo.processInfo.performExpiringActivity(withReason: "Load departures") { expired in
            if expired { return }
            Thread.sleep(forTimeInterval: 1)
            if Loading.isWaiting(for: size) { WidgetCenter.shared.reloadAllTimelines() }
            for pause in [2.0, 3, 4, 5] {
                Thread.sleep(forTimeInterval: pause)
                guard Loading.isUnfinished(for: size, press) else { return }
                WidgetCenter.shared.reloadAllTimelines()
            }
        }
        return loadingTimeline(in: context)
    }

    private func load(_ intent: ModesIntent, in context: Context) async -> Timeline<Entry> {
        var timing = Timing(intent, size: context.family.description)
        let choice = Choice.load()
        let modes = choice.shown
        let settings = Settings.load()
        let stopsEach = Self.stopsEach(choice, context.family)
        do {
            let request = Request(choice, settings, context.family, press: Loading.press, ignoresKnownLocation: timing.ignoresKnownLocation)
            let loaded = try await Loads.shared.load(request)
            timing.location = loaded.location
            timing.server = loaded.server
            timing.serverHadIt = loaded.serverHadIt
            let nearby = loaded.nearby
            let saved = Saved(nearby: nearby, date: nearby.updated, place: settings.place, modes: modes)
            saved.store()
            return Timeline(entries: timing.finish(countdown(saved, choice, stopsEach), modes), policy: .after(Self.nextRefresh()))
        } catch {
            let retry = TimelineReloadPolicy.after(.now.addingTimeInterval(Self.retryMinutes * 60))
            if let saved = Saved.load(place: settings.place, modes: modes) {
                return Timeline(entries: timing.finish(countdown(saved, choice, stopsEach), modes, failed: true), policy: retry)
            }
            let content = (error as? Problem).map { .message($0.text) } ?? Self.withoutTimes(choice, settings.place, stopsEach)
            return Timeline(entries: timing.finish([Entry(date: .now, choice: choice, content: content)], modes, failed: true), policy: retry)
        }
    }

    private static func nextRefresh() -> Date {
        let next = refreshHours.compactMap {
            Calendar.current.nextDate(after: .now, matching: DateComponents(hour: $0, minute: 0), matchingPolicy: .nextTime)
        }.min() ?? .now.addingTimeInterval(12 * 3600)
        return next.addingTimeInterval(.random(in: 0..<1200)) // so that widgets do not all ask at once
    }

    /// The stops, if any are known, with a hint to refresh.
    private static func withoutTimes(_ choice: Choice, _ place: Place?, _ stopsEach: Int) -> Entry.Content {
        let stops = Saved.expectedStops(place: place, modes: choice.shown, stopsEach: stopsEach).filter { $0.stop != nil }
        return stops.isEmpty ? .message(refreshPrompt) : .stops(stops)
    }

    /// How many stops of each mode fit. The server gives at most 4.
    fileprivate static func stopsEach(_ choice: Choice, _ family: WidgetFamily) -> Int {
        choice.selected == nil ? 1 : family == .systemLarge ? 4 : 2
    }

    /// The new choice's stops, without waiting for their times.
    private func loadingTimeline(in context: Context) -> Timeline<Entry> {
        let choice = Choice.load()
        let place = Settings.load().place
        let stopsEach = Self.stopsEach(choice, context.family)
        let stops = Saved.expectedStops(place: place, modes: choice.shown, stopsEach: stopsEach)
        let now = Date.now
        let pulses = 20 // longer than iOS is asked for the times
        var entries = (0..<pulses).map { second in
            Entry(date: now.addingTimeInterval(Double(second)), choice: choice, content: .loading(stops, dim: second % 2 == 1))
        }
        // If the times still have not come, show the last ones instead of loading forever.
        let end = now.addingTimeInterval(Double(pulses))
        if let saved = Saved.load(place: place, modes: choice.shown) {
            entries += countdown(saved, choice, stopsEach, from: end)
        } else {
            entries.append(Entry(date: end, choice: choice, content: Self.withoutTimes(choice, place, stopsEach)))
        }
        return Timeline(entries: entries, policy: .after(now.addingTimeInterval(2)))
    }

    /// One entry a minute, so the countdown runs without asking the server again.
    private func countdown(_ saved: Saved, _ choice: Choice, _ stopsEach: Int, from start: Date = .now) -> [Entry] {
        let end = saved.date.addingTimeInterval(Saved.usableSeconds)
        let timetable = choice.timetable ?? false
        let withoutTimes = Self.withoutTimes(choice, saved.place, stopsEach)
        var entries = stride(from: start, to: end, by: 60).map { date in
            let modes = saved.nearby.upcoming(at: date, timetable: timetable)
            if modes.allSatisfy(\.rows.isEmpty), date.timeIntervalSince(saved.date) > Self.emptyIsTrueSeconds {
                return Entry(date: date, choice: choice, content: withoutTimes)
            }
            return Entry(date: date, choice: choice, content: modes.isEmpty
                ? .message("No stops nearby.")
                : .departures(modes, updated: saved.date))
        }
        entries.append(Entry(date: max(start, end), choice: choice, content: withoutTimes))
        return entries
    }
}

/// What to ask the server for.
private struct Request: Hashable {
    var modes: [Mode]
    var stopsEach: Int
    var server: URL?
    /// Nil to use the device's location.
    var place: Place?
    /// Of the mode button that this is for, if any.
    var press: Date?
    var ignoresKnownLocation: Bool

    init(_ choice: Choice, _ settings: Settings, _ family: WidgetFamily, press: Date?, ignoresKnownLocation: Bool) {
        modes = choice.shown
        stopsEach = Provider.stopsEach(choice, family)
        server = settings.serverUrl
        place = settings.place
        self.press = press
        self.ignoresKnownLocation = ignoresKnownLocation
    }
}

private struct Loaded {
    var nearby: Nearby
    /// Seconds that it took. Nil when an address is used instead.
    var location: Double?
    var server: Double
    /// See Timing.
    var serverHadIt: Bool
}

/// The server has had too many requests, so asking again at once would not help.
private struct Busy: Error {}

/// Asks the server only once for all the timelines that follow one press of a mode button.
private actor Loads {
    static let shared = Loads()
    private var ofPress: [Request: Task<Loaded, Error>] = [:]
    private var loaded: Set<Request> = []

    func load(_ request: Request) async throws -> Loaded {
        guard request.press != nil else { return try await Self.fetchPatiently(request) }
        if let task = ofPress[request] { return try await task.value }
        ofPress = ofPress.filter { $0.key.press == request.press } // earlier ones are no longer needed
        loaded = loaded.filter { $0.press == request.press }
        let task = Task { try await Self.fetchPatiently(request) }
        ofPress[request] = task
        do {
            let answer = try await task.value
            loaded.insert(request)
            return answer
        } catch {
            ofPress[request] = nil // a later timeline may have more luck
            throw error
        }
    }

    /// Waits until this has been loaded, but no longer than `seconds`.
    func isReady(_ request: Request, within seconds: Double) async -> Bool {
        let end = Date.now.addingTimeInterval(seconds)
        while !loaded.contains(request) {
            if Date.now >= end { return false }
            try? await Task.sleep(for: .seconds(0.03))
        }
        return true
    }

    /// Tries a second time if something goes wrong that may be over soon.
    private static func fetchPatiently(_ request: Request) async throws -> Loaded {
        do {
            return try await fetch(request)
        } catch {
            if error is Problem || error is Busy || (error as? URLError)?.code == .timedOut { throw error }
            try await Task.sleep(for: .seconds(0.5))
            return try await fetch(request)
        }
    }

    private static func fetch(_ wanted: Request) async throws -> Loaded {
        guard let server = wanted.server else { throw Problem(text: "Open Poppy once to set up this widget.") }
        let here: CLLocationCoordinate2D
        var location: Double?
        if let place = wanted.place {
            here = .init(latitude: place.lat, longitude: place.lon)
        } else {
            let start = Date.now
            here = try await Locator.locate(inHurry: wanted.press != nil, ignoringKnown: wanted.ignoresKnownLocation)
            location = Date.now.timeIntervalSince(start)
        }
        // Four decimals, about 10 m, is as exact as this needs to be.
        let url = server.appending(path: "nearby").appending(queryItems: [
            URLQueryItem(name: "lat", value: String(format: "%.4f", here.latitude)),
            URLQueryItem(name: "lon", value: String(format: "%.4f", here.longitude)),
            URLQueryItem(name: "modes", value: wanted.modes.map(\.rawValue).joined(separator: ",")),
            URLQueryItem(name: "stops", value: String(wanted.stopsEach)),
        ])
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        let start = Date.now
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode
        if status == 429 { throw Busy() }
        guard status == 200 else { throw URLError(.badServerResponse) }
        let nearby = try JSONDecoder().decode(Nearby.self, from: data)
        return Loaded(
            nearby: nearby,
            location: location,
            server: Date.now.timeIntervalSince(start),
            // More than a second, because the server's clock may be a little behind this one.
            serverHadIt: nearby.updated < start.addingTimeInterval(-1)
        )
    }
}

/// Finds the device once. Must stay on the main thread, where its callbacks arrive.
@MainActor
final class Locator: NSObject, CLLocationManagerDelegate {
    private static let recentSeconds = 120.0
    /// After a mode button. A new location can take seconds, and the refresh button still gets one.
    private static let recentSecondsInHurry = 300.0
    /// The same stops will do until the device has moved about 500 m, so this need not be exact.
    private static let goodEnoughMeters = 500.0
    /// After this, the last known position has to do, however old.
    private static let timeoutSeconds = 3.0

    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<CLLocation, Error>?

    /// Fixes from before this do not count.
    private var earliest = Date.distantPast

    static func locate(inHurry: Bool, ignoringKnown: Bool) async throws -> CLLocationCoordinate2D {
        let locator = Locator()
        if ignoringKnown { locator.earliest = .now }
        return try await locator.run(maxAge: inHurry ? recentSecondsInHurry : recentSeconds).coordinate
    }

    private func run(maxAge: Double) async throws -> CLLocation {
        guard manager.isAuthorizedForWidgetUpdates else {
            throw Problem(text: "Allow location for Poppy and its widgets in Settings, or enter an address in the app.")
        }
        if let last = manager.location, isGoodEnough(last, maxAge: maxAge) { return last }
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        return try await withCheckedThrowingContinuation {
            continuation = $0
            // Not requestLocation(), which often takes 10 seconds to settle on an answer.
            manager.startUpdatingLocation()
            Task {
                try? await Task.sleep(for: .seconds(Self.timeoutSeconds))
                finish(manager.location.map { .success($0) } ?? .failure(CLError(.locationUnknown)))
            }
        }
    }

    private func isGoodEnough(_ location: CLLocation, maxAge: Double = Locator.recentSeconds) -> Bool {
        location.timestamp >= earliest
            && -location.timestamp.timeIntervalSinceNow < maxAge
            && (0...Self.goodEnoughMeters).contains(location.horizontalAccuracy)
    }

    /// Only the first call counts.
    private func finish(_ result: Result<CLLocation, Error>) {
        manager.stopUpdatingLocation()
        continuation?.resume(with: result)
        continuation = nil
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        MainActor.assumeIsolated {
            if isGoodEnough(location) { finish(.success(location)) }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if (error as? CLError)?.code == .locationUnknown { return } // it keeps trying
        MainActor.assumeIsolated { finish(.failure(error)) }
    }
}
