import CoreLocation
import WidgetKit

struct Entry: TimelineEntry {
    enum Content {
        case departures([NearbyMode], updated: Date)
        case message(String)
    }

    var date: Date
    var content: Content

    static func sample(at now: Date) -> Entry {
        Entry(date: now, content: .departures(Nearby.sample(at: now).upcoming(at: now), updated: now))
    }
}

/// An error whose text is shown in the widget.
struct Problem: Error {
    var text: String
}

struct Provider: AppIntentTimelineProvider {
    /// How long to count down from one answer. After this it is too old to trust.
    private static let usableMinutes = 60
    /// Each refresh costs about 7 requests of the server's monthly quota.
    /// iOS never says when the widget is looked at, so ask often. It allows about
    /// 40 to 70 refreshes a day, and more for widgets that are seen more.
    private static let refreshMinutes = 15.0
    private static let retryMinutes = 10.0

    func placeholder(in context: Context) -> Entry { .sample(at: .now) }

    func snapshot(for intent: ModesIntent, in context: Context) async -> Entry {
        if context.isPreview { return .sample(at: .now) }
        return await timeline(for: intent, in: context).entries[0]
    }

    func timeline(for intent: ModesIntent, in context: Context) async -> Timeline<Entry> {
        let modes = intent.modes
        if modes.isEmpty {
            return Timeline(
                entries: [Entry(date: .now, content: .message("Choose what to show: touch and hold, then tap Edit Widget."))],
                policy: .never
            )
        }
        let settings = Settings.load()
        do {
            let nearby = try await fetch(modes, settings)
            let saved = Saved(nearby: nearby, date: .now, place: settings.place, modes: modes)
            saved.store()
            return timeline(saved, refreshAfter: Self.refreshMinutes)
        } catch {
            if let saved = Saved.load(place: settings.place, modes: modes), saved.date.addingTimeInterval(Double(Self.usableMinutes) * 60) > .now {
                return timeline(saved, refreshAfter: Self.retryMinutes)
            }
            let text = (error as? Problem)?.text ?? "Could not load departures."
            return Timeline(
                entries: [Entry(date: .now, content: .message(text))],
                policy: .after(.now.addingTimeInterval(Self.retryMinutes * 60))
            )
        }
    }

    /// One entry a minute, so the countdown runs without asking the server again.
    private func timeline(_ saved: Saved, refreshAfter minutes: Double) -> Timeline<Entry> {
        let now = Date.now
        let end = saved.date.addingTimeInterval(Double(Self.usableMinutes) * 60)
        var entries = stride(from: now, to: end, by: 60).map { date in
            let modes = saved.nearby.upcoming(at: date)
            return Entry(date: date, content: modes.isEmpty
                ? .message("No departures nearby in the next 2 hours.")
                : .departures(modes, updated: saved.date))
        }
        entries.append(Entry(date: end, content: .message("These times are out of date.")))
        return Timeline(entries: entries, policy: .after(now.addingTimeInterval(minutes * 60)))
    }

    private func fetch(_ modes: [Mode], _ settings: Settings) async throws -> Nearby {
        guard let server = settings.serverUrl else { throw Problem(text: "Open Poppy once to set up this widget.") }
        let here: CLLocationCoordinate2D
        if let place = settings.place {
            here = .init(latitude: place.lat, longitude: place.lon)
        } else {
            here = try await Locator.locate()
        }
        // Four decimals, about 10 m, is as exact as this needs to be.
        let url = server.appending(path: "nearby").appending(queryItems: [
            URLQueryItem(name: "lat", value: String(format: "%.4f", here.latitude)),
            URLQueryItem(name: "lon", value: String(format: "%.4f", here.longitude)),
            URLQueryItem(name: "modes", value: modes.map(\.rawValue).joined(separator: ",")),
        ])
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return try JSONDecoder().decode(Nearby.self, from: data)
    }
}

/// Finds the device once. Must stay on the main thread, where its callbacks arrive.
@MainActor
final class Locator: NSObject, CLLocationManagerDelegate {
    private static let recentSeconds = 120.0
    private static let goodEnoughMeters = 200.0
    private static let timeoutSeconds = 6.0

    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<CLLocation, Error>?

    static func locate() async throws -> CLLocationCoordinate2D {
        try await Locator().run().coordinate
    }

    private func run() async throws -> CLLocation {
        guard manager.isAuthorizedForWidgetUpdates else {
            throw Problem(text: "Allow location for Poppy and its widgets in Settings, or enter an address in the app.")
        }
        if let last = manager.location, isGoodEnough(last) { return last }
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        do {
            return try await withCheckedThrowingContinuation {
                continuation = $0
                // Not requestLocation(), which often takes 10 seconds to settle on an answer.
                manager.startUpdatingLocation()
                Task {
                    try? await Task.sleep(for: .seconds(Self.timeoutSeconds))
                    finish(manager.location.map { .success($0) } ?? .failure(CLError(.locationUnknown)))
                }
            }
        } catch {
            throw Problem(text: "Could not find your location.")
        }
    }

    private func isGoodEnough(_ location: CLLocation) -> Bool {
        -location.timestamp.timeIntervalSinceNow < Self.recentSeconds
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
