import Foundation

enum Mode: String, Codable, CaseIterable {
    case lightRail, subway, train, bus

    var label: String {
        switch self {
        case .lightRail: "Light rail"
        case .subway: "Subway"
        case .train: "Train"
        case .bus: "Bus"
        }
    }
}

/// The server's answer to `/nearby` (see worker/index.ts). Its order is the order shown.
struct Nearby: Codable {
    var modes: [NearbyMode]
    /// When the times were fetched, in Unix milliseconds. The server gives older ones when it is busy.
    var updatedAt: Double?
    /// The nearest stops of modes that were not asked for, by Mode. Not for buses.
    var nearest: [String: [NearbyMode.Stop]]?

    /// The server's clock may be ahead of this one.
    var updated: Date { updatedAt.map { min(.now, Date(timeIntervalSince1970: $0 / 1000)) } ?? .now }

    /// Only live times, or with `timetable` only scheduled ones (as in core/departures.ts).
    /// Drops departed vehicles, then the lines left with none. Soonest line first. Keeps the
    /// stops left with none, but not modes without a stop nearby.
    func upcoming(at date: Date, timetable: Bool) -> [NearbyMode] {
        modes.compactMap { mode in
            var mode = mode
            mode.rows = mode.rows
                .compactMap { row in
                    var row = row
                    row.departures = row.departures
                        .compactMap { timetable ? $0.fromTimetable : $0.realtime ? $0 : nil }
                        .filter { $0.date >= date }
                        .sorted { $0.time < $1.time }
                    return row.departures.isEmpty ? nil : row
                }
                .sorted { $0.departures[0].time < $1.departures[0].time }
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
    /// The mode's next stops, which were not loaded. Only on the last one that was.
    var others: [Stop]?
}

struct Row: Codable {
    var route: String
    var destination: String
    /// "#rrggbb"
    var color: String?
    var departures: [Departure]

    var label: String { route.isEmpty ? destination : "\(route) \(destination)" }
    /// Just "J" or "14R", but the destination when there is no such number, e.g. "Local Weekend".
    var shortLabel: String { (1...4).contains(route.count) ? route : destination }
}

struct Departure: Codable {
    /// Unix time in milliseconds.
    var time: Double
    /// False when this is only a timetable entry.
    var realtime: Bool
    /// For a live one, when the timetable has it, if known.
    var scheduled: Double?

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

/// A recent good answer, to fall back on when there is no signal, e.g. underground,
/// and to know which stops to show while loading. The last one for each set of modes is kept.
struct Saved: Codable {
    /// How long to count down from one answer. After this it is too old to trust.
    static let usableSeconds = 3600.0
    /// The stops stay useful for much longer than their times.
    private static let stopsUsableSeconds = 7 * 86_400.0

    var nearby: Nearby
    var date: Date
    var place: Place?
    var modes: [Mode]

    private static let key = "nearby"

    /// The answers for this place whose stops are usable, newest first.
    private static func recent(place: Place?) -> [Saved] {
        let all = UserDefaults.standard.data(forKey: key).flatMap { try? JSONDecoder().decode([Saved].self, from: $0) } ?? []
        return all
            .filter { $0.place == place && $0.date.addingTimeInterval(stopsUsableSeconds) > .now }
            .sorted { $0.date > $1.date }
    }

    /// The newest answer that has all of `modes`, if its times are usable.
    static func load(place: Place?, modes: [Mode]) -> Saved? {
        guard var saved = recent(place: place).first(where: { Set(modes).isSubset(of: $0.modes) }),
              saved.date.addingTimeInterval(usableSeconds) > .now
        else { return nil }
        saved.nearby.modes.removeAll { !modes.contains($0.mode) }
        return saved
    }

    /// The stops that will probably be shown for `modes`. Only their names and number of rows matter.
    static func expectedStops(place: Place?, modes: [Mode], stopsEach: Int) -> [NearbyMode] {
        let recent = recent(place: place)
        let stops = modes.flatMap { mode in
            let answers = recent.compactMap { saved in
                saved.modes.contains(mode)
                    ? saved.nearby.modes.filter { $0.mode == mode }
                    : saved.nearby.nearest?[mode.rawValue]?.map { unknownStop(mode, $0) }
            }
            guard let newest = answers.first else { return [unknownStop(mode)] }
            // An older answer may have loaded more stops, but may also be for somewhere else.
            let best = answers
                .filter { $0.first?.stop?.name == newest.first?.stop?.name }
                .max { $0.count < $1.count } ?? newest
            let others = best.flatMap { $0.others ?? [] }.map { unknownStop(mode, $0) }
            return Array((best + others).prefix(stopsEach))
        }
        return stops.isEmpty ? modes.map { unknownStop($0) } : stops
    }

    /// A stop whose lines are not known, and perhaps not its name either.
    private static func unknownStop(_ mode: Mode, _ stop: NearbyMode.Stop? = nil) -> NearbyMode {
        let row = Row(route: "", destination: "", color: nil, departures: [])
        return NearbyMode(mode: mode, stop: stop, rows: [row, row])
    }

    func store() {
        let others = Self.recent(place: place).filter { $0.modes != modes }
        UserDefaults.standard.set(try? JSONEncoder().encode([self] + others), forKey: Self.key)
    }
}

/// After a mode button is pressed, each size of widget gets a timeline with the times if they come
/// soon, or else first one without times, then a real one. iOS runs both only once the button's action has ended, so they cannot overlap with it.
/// It does not always ask for the second by itself, or when asked once (see Provider.timeline).
enum Loading {
    private static let pressedKey = "pressed"
    private static let stagesKey = "loadingStages"
    private static let lock = NSLock()

    static func pressed() {
        lock.withLock {
            UserDefaults.standard.set(Date.now, forKey: pressedKey)
            UserDefaults.standard.removeObject(forKey: stagesKey)
        }
    }

    /// When a mode button was pressed, if this load is for that, rather than for new times.
    static var press: Date? {
        guard let pressed = UserDefaults.standard.object(forKey: pressedKey) as? Date,
              (0..<30).contains(-pressed.timeIntervalSinceNow) else { return nil }
        return pressed
    }

    /// The refresh button was pressed, which asks for new times and a new location.
    static func refreshPressed() {
        lock.withLock { UserDefaults.standard.removeObject(forKey: pressedKey) }
    }

    /// True once for each size after a press. Any later timeline should have the times.
    static func isFirstTimeline(for size: String) -> Bool {
        lock.withLock {
            guard let pressed = UserDefaults.standard.object(forKey: pressedKey) as? Date,
                  (0..<5).contains(-pressed.timeIntervalSinceNow) else { return false }
            let isFirst = stages[size] == nil
            setStage(isFirst ? "waiting" : "started", for: size)
            return isFirst
        }
    }

    /// Whether iOS has yet to ask for the timeline with the times.
    static func isWaiting(for size: String) -> Bool {
        lock.withLock { stages[size] == "waiting" }
    }

    /// The timeline with the times is ready, so iOS need not be asked for it again.
    static func finished(for size: String, _ press: Date) {
        lock.withLock {
            // Another press may have come meanwhile.
            if UserDefaults.standard.object(forKey: pressedKey) as? Date == press { setStage("finished", for: size) }
        }
    }

    /// Whether the timeline with the times, for this press, is still to come.
    static func isUnfinished(for size: String, _ press: Date) -> Bool {
        lock.withLock {
            UserDefaults.standard.object(forKey: pressedKey) as? Date == press && stages[size] != "finished"
        }
    }

    private static var stages: [String: String] {
        UserDefaults.standard.dictionary(forKey: stagesKey) as? [String: String] ?? [:]
    }

    private static func setStage(_ stage: String, for size: String) {
        UserDefaults.standard.set(stages.merging([size: stage]) { $1 }, forKey: stagesKey)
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
