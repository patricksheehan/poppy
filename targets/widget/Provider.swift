import CoreLocation
import WidgetKit

struct Entry: TimelineEntry {
    enum Content {
        case departures([NearbyMode], updated: Date)
        /// Nothing recent to show: poppies, and a hint to refresh.
        case poppy
        case message(String)
    }

    var date: Date
    var choice = Choice()
    var content: Content
    /// Whether these times have only just arrived. iOS cannot show that it is loading by itself, so this
    /// shows that it has.
    var isNew = false
    /// How long this took to load. Only in debug builds.
    var timing: String?

    /// Nil until the times are old enough to say so.
    var minutesOld: Int? {
        guard case let .departures(_, updated) = content else { return nil }
        let minutes = Int(date.timeIntervalSince(updated) / 60)
        return minutes >= Self.oldMinutes ? minutes : nil
    }

    private static let oldMinutes = 5

    static func sample(at now: Date) -> Entry {
        Entry(date: now, content: .departures(Nearby.sample(at: now).upcoming(at: now, timetable: false), updated: now))
    }
}

/// An error whose text is shown in the widget. Only for what the refresh button cannot fix.
struct Problem: Error {
    var text: String
}

struct Provider: AppIntentTimelineProvider {
    /// The usual trips to and from work, in minutes after midnight, local time. On weekdays the widget
    /// refreshes all through these, and at weekends only as each starts.
    /// iOS never says when the widget is looked at, so this has recent times ready, and the refresh button
    /// gets them otherwise. iOS also reloads widgets that use location after a significant move.
    /// Each refresh costs about 7 requests of the server's monthly quota, which all widgets share.
    private static let commutes = [7 * 60...9 * 60, 16 * 60...18 * 60 + 30]
    private static let commuteRefreshMinutes = 15.0
    private static let retryMinutes = 10.0
    /// After this, a lack of departures only means that the last answer has run out.
    private static let emptyIsTrueSeconds = 600.0

    func placeholder(in context: Context) -> Entry { .sample(at: .now) }

    func snapshot(for intent: ModesIntent, in context: Context) async -> Entry {
        if context.isPreview { return .sample(at: .now) }
        return await load(intent, in: context).entries[0]
    }

    /// iOS draws the widget once after a press, but may put off or ignore any further request to.
    /// So this never shows that it is loading. The view dims what it shows until this is done.
    func timeline(for intent: ModesIntent, in context: Context) async -> Timeline<Entry> {
        await load(intent, in: context)
    }

    private func load(_ intent: ModesIntent, in context: Context) async -> Timeline<Entry> {
        var timing = Timing(intent, size: context.family.description)
        let choice = Choice.load()
        let modes = choice.shown
        let settings = Settings.load()
        do {
            let request = Request(choice, settings, context.family, press: ModePress.latest, ignoresKnownLocation: timing.ignoresKnownLocation)
            let loaded = try await Loads.shared.load(request)
            timing.location = loaded.location
            timing.server = loaded.server
            timing.serverHadIt = loaded.serverHadIt
            let nearby = loaded.nearby
            let saved = Saved(nearby: nearby, date: nearby.updated, place: settings.place, modes: modes)
            saved.store()
            var entries = countdown(saved, choice)
            entries[0].isNew = true // for a minute, until the next entry
            return Timeline(entries: timing.finish(entries, modes), policy: .after(Self.nextRefresh()))
        } catch {
            let retry = TimelineReloadPolicy.after(.now.addingTimeInterval(Self.retryMinutes * 60))
            if let saved = Saved.load(place: settings.place, modes: modes) {
                return Timeline(entries: timing.finish(countdown(saved, choice), modes, failed: true), policy: retry)
            }
            let content: Entry.Content = (error as? Problem).map { .message($0.text) } ?? .poppy
            return Timeline(entries: timing.finish([Entry(date: .now, choice: choice, content: content)], modes, failed: true), policy: retry)
        }
    }

    private static func nextRefresh() -> Date {
        let calendar = Calendar.current
        // Counted from this refresh, so that one after a press or a move puts off the next.
        let soon = Date.now.addingTimeInterval(commuteRefreshMinutes * 60)
        let time = calendar.dateComponents([.hour, .minute], from: soon)
        let minutes = (time.hour ?? 0) * 60 + (time.minute ?? 0)
        if !calendar.isDateInWeekend(soon), commutes.contains(where: { $0.contains(minutes) }) { return soon }

        let next = commutes.compactMap {
            let start = DateComponents(hour: $0.lowerBound / 60, minute: $0.lowerBound % 60)
            return calendar.nextDate(after: .now, matching: start, matchingPolicy: .nextTime)
        }.min() ?? .now.addingTimeInterval(12 * 3600)
        return next.addingTimeInterval(.random(in: 0..<300)) // so that widgets do not all ask at once
    }

    /// How many stops of each mode fit. The server gives at most 4.
    fileprivate static func stopsEach(_ choice: Choice, _ family: WidgetFamily) -> Int {
        choice.selected == nil ? 1 : family == .systemLarge || family.isExtraLarge ? 4 : 2
    }

    /// One entry a minute, so the countdown runs without asking the server again.
    private func countdown(_ saved: Saved, _ choice: Choice) -> [Entry] {
        let start = Date.now
        let end = saved.date.addingTimeInterval(Saved.usableSeconds)
        let timetable = choice.timetable ?? false
        var entries = stride(from: start, to: end, by: 60).map { date in
            let modes = saved.nearby.upcoming(at: date, timetable: timetable)
            if modes.allSatisfy(\.rows.isEmpty), date.timeIntervalSince(saved.date) > Self.emptyIsTrueSeconds {
                return Entry(date: date, choice: choice, content: .poppy)
            }
            return Entry(date: date, choice: choice, content: modes.isEmpty
                ? .message("No stops nearby.")
                : .departures(modes, updated: saved.date))
        }
        entries.append(Entry(date: max(start, end), choice: choice, content: .poppy))
        return entries
    }
}

/// What to ask the server for.
private struct Request: Hashable {
    var modes: [Mode]
    var stopsEach: Int
    /// Whether scheduled times will be shown, which the server otherwise leaves out for some agencies.
    var timetable: Bool
    var server: URL?
    /// Nil to use the device's location.
    var place: Place?
    /// Of the mode button that this is for, if any.
    var press: Date?
    var ignoresKnownLocation: Bool

    init(_ choice: Choice, _ settings: Settings, _ family: WidgetFamily, press: Date?, ignoresKnownLocation: Bool) {
        modes = choice.shown
        stopsEach = Provider.stopsEach(choice, family)
        timetable = choice.timetable ?? false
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

    func load(_ request: Request) async throws -> Loaded {
        guard request.press != nil else { return try await Self.fetchPatiently(request) }
        if let task = ofPress[request] { return try await task.value }
        ofPress = ofPress.filter { $0.key.press == request.press } // earlier ones are no longer needed
        let task = Task { try await Self.fetchPatiently(request) }
        ofPress[request] = task
        do {
            return try await task.value
        } catch {
            ofPress[request] = nil // a later timeline may have more luck
            throw error
        }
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
        ] + (wanted.timetable ? [URLQueryItem(name: "timetable", value: "true")] : []))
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
    private static let recentSeconds = 30.0
    /// After a mode button. A new location can take seconds, and the refresh button still gets one.
    private static let recentSecondsInHurry = 60.0
    /// Stops can be a short walk apart. The app has the same limit, in core/moved.ts.
    private static let goodEnoughMeters = 100.0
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
