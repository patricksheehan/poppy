import Foundation

enum Mode: String, Codable, CaseIterable {
    case lightRail, subway, train, bus, ferry

    var label: String {
        switch self {
        case .lightRail: "Light rail"
        case .subway: "Subway"
        case .train: "Train"
        case .bus: "Bus"
        case .ferry: "Ferry"
        }
    }
}

/// The server's answer to `/nearby` (see worker/cache.ts). Its order is the order shown.
struct Nearby: Codable {
    var modes: [NearbyMode]
    /// When the times were fetched, in Unix milliseconds. The server gives older ones when it is busy.
    var updatedAt: Double?

    /// The server's clock may be ahead of this one.
    var updated: Date { updatedAt.map { min(.now, Date(timeIntervalSince1970: $0 / 1000)) } ?? .now }

    /// Only live times and those of agencies that have none, or with `timetable` only scheduled ones (as in core/departures.ts).
    /// Drops departed vehicles, then the lines left with none. Soonest line first. Keeps the
    /// stops left with none, but not modes without a stop nearby.
    func upcoming(at date: Date, timetable: Bool) -> [NearbyMode] {
        modes.compactMap { mode in
            var mode = mode
            let hasAny = mode.rows.contains { $0.departures.contains { $0.date >= date } }
            mode.rows = mode.rows
                .compactMap { row in
                    var row = row
                    row.departures = row.departures
                        .compactMap { timetable ? $0.fromTimetable : $0.realtime || $0.timetableOnly == true ? $0 : nil }
                        .filter { $0.date >= date }
                        .sorted { $0.time < $1.time }
                    return row.departures.isEmpty ? nil : row
                }
                .sorted { $0.departures[0].time < $1.departures[0].time }
            mode.onlyScheduled = !timetable && mode.rows.isEmpty && hasAny
            return mode.rows.isEmpty && mode.stop == nil ? nil : mode
        }
    }
}

/// One stop. A mode can have several.
struct NearbyMode: Codable {
    struct Stop: Codable {
        var name: String
        var distanceMeters: Double
    }

    var mode: Mode
    var stop: Stop?
    var rows: [Row]
    /// There are times, but no live ones to show. Set by `upcoming`, not by the server.
    var onlyScheduled: Bool?

    /// What to say when there are no rows, as in the app (src/StopSection.tsx).
    var note: String {
        onlyScheduled == true
            ? "No live times now. For scheduled times, tap the info icon."
            : "No departures in the next 2 hours"
    }
    /// For when there is no room for all of it.
    var shortNote: String { onlyScheduled == true ? "No live times now" : "No departures" }
}

struct Row: Codable {
    var route: String
    var destination: String
    /// "#rrggbb"
    var color: String?
    var departures: [Departure]

    var label: String { route.isEmpty ? shownDestination : "\(shownRoute) \(shownDestination)" }
    /// Just "J" or "14R", but the destination when there is no such number, e.g. "Local Weekend".
    var shortLabel: String { (1...4).contains(route.count) ? shownRoute : shownDestination }
    /// Lowercase like all text, except codes such as J or 14R, which stay as on signs (LINE_CODE in src/StopSection.tsx).
    private var shownRoute: String {
        route.count <= 4 && !route.contains(where: { ("a"..."z").contains($0) }) ? route : route.lowercased()
    }
    private var shownDestination: String { destination.lowercased() }
}

struct Departure: Codable {
    /// Unix time in milliseconds.
    var time: Double
    /// False when this is only a timetable entry.
    var realtime: Bool
    /// For a live one, when the timetable has it, if known.
    var scheduled: Double?

    /// Its agency never has live times, so this shows even where only live times do.
    var timetableOnly: Bool?

    /// At its scheduled time. Nil when that is not known.
    var fromTimetable: Departure? {
        realtime ? scheduled.map { Departure(time: $0, realtime: false) } : self
    }

    var date: Date { Date(timeIntervalSince1970: time / 1000) }

    func minutes(from now: Date) -> Int { max(0, Int(date.timeIntervalSince(now) / 60)) }
}

/// An address chosen in the app, to use instead of the device's location.
struct Place: Codable, Hashable {
    var lat: Double
    var lon: Double
    var label: String
}

/// What the app shares through the Keychain (see src/widget.ios.ts).
struct Settings: Decodable {
    var serverUrl: URL?
    var place: Place?

    static func load() -> Settings {
        Keychain.read("widget").flatMap { try? JSONDecoder().decode(Settings.self, from: $0) } ?? Settings()
    }
}

/// A recent good answer, to fall back on when there is no signal, e.g. underground.
/// The last one for each set of modes is kept.
struct Saved: Codable {
    /// How long to count down from one answer. After this it is too old to trust.
    static let usableSeconds = 3600.0

    var nearby: Nearby
    var date: Date
    var place: Place?
    var modes: [Mode]

    private static let key = "nearby"

    /// The answers for this place whose times are usable, newest first.
    private static func recent(place: Place?) -> [Saved] {
        let all = UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode([Saved].self, from: $0) } ?? []
        return all
            .filter { $0.place == place && $0.date.addingTimeInterval(usableSeconds) > .now }
            .sorted { $0.date > $1.date }
    }

    /// The newest answer that has all of `modes`.
    static func load(place: Place?, modes: [Mode]) -> Saved? {
        guard var saved = recent(place: place).first(where: { Set(modes).isSubset(of: $0.modes) })
        else { return nil }
        saved.nearby.modes.removeAll { !modes.contains($0.mode) }
        return saved
    }

    func store() {
        let others = Self.recent(place: place).filter { $0.modes != modes }
        UserDefaults.standard.set(try? JSONEncoder().encode([self] + others), forKey: Self.key)
    }
}

/// When a mode button was last pressed. Loads that follow it can share one request and an older
/// location, unlike those for new times.
enum ModePress {
    private static let key = "pressed"

    static func store() { UserDefaults.standard.set(Date.now, forKey: key) }

    /// The refresh button was pressed, which asks for new times and a new location.
    static func clear() { UserDefaults.standard.removeObject(forKey: key) }

    /// Nil when it was too long ago for this load to be for it.
    static var latest: Date? {
        guard let pressed = UserDefaults.standard.object(forKey: key) as? Date,
              (0..<30).contains(-pressed.timeIntervalSinceNow) else { return nil }
        return pressed
    }
}

extension Nearby {
    /// Made-up departures, for the widget gallery.
    static func sample(at now: Date) -> Nearby {
        func row(_ route: String, _ destination: String, _ color: String, _ minutes: [Double]) -> Row {
            Row(route: route, destination: destination, color: color, departures: minutes.map {
                Departure(time: (now.timeIntervalSince1970 + $0 * 60 + 30) * 1000, realtime: true)
            })
        }
        func mode(_ mode: Mode, _ stop: String, _ meters: Double, _ rows: [Row]) -> NearbyMode {
            NearbyMode(mode: mode, stop: .init(name: stop, distanceMeters: meters), rows: rows)
        }
        return Nearby(modes: [
            mode(.lightRail, "Church St & 16th St", 1_050, [
                row("J", "Balboa Park", "#A96614", [4, 16, 28]),
                row("J", "Embarcadero", "#A96614", [9, 20, 31]),
            ]),
            mode(.subway, "16th Street / Mission", 60, [
                row("", "Berryessa/North San Jose", "#339933", [1, 21, 41]),
                row("", "Millbrae", "#FF0000", [3, 23, 43]),
                row("", "Antioch", "#FFFF33", [6, 26, 46]),
            ]),
            mode(.train, "Caltrain 22nd Street", 2_600, [
                row("Local", "San Jose Diridon", "#E31837", [12, 42, 72]),
                row("Local", "San Francisco", "#E31837", [17, 47, 77]),
            ]),
            mode(.bus, "Mission St & 16th St", 110, [
                row("14", "Daly City BART", "#005B95", [2, 11, 19]),
                row("14", "Ferry Plaza", "#005B95", [5, 13, 24]),
                row("22", "Marina District", "#005B95", [8, 21, 33]),
            ]),
        ])
    }
}
