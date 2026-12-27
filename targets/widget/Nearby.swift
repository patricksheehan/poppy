import Foundation
import Security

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

    var symbol: String {
        switch self {
        case .lightRail: "tram.fill"
        case .subway: "tram.fill.tunnel"
        case .train: "train.side.front.car"
        case .bus: "bus.fill"
        }
    }
}

/// The server's answer to `/nearby` (see worker/index.ts). Its order is the order shown.
struct Nearby: Codable {
    var modes: [NearbyMode]

    /// Drops departed vehicles, then the lines and modes left with none. Soonest line first.
    func upcoming(at date: Date) -> [NearbyMode] {
        modes.compactMap { mode in
            var mode = mode
            mode.rows = mode.rows
                .compactMap { row in
                    var row = row
                    row.departures.removeAll { $0.date < date }
                    return row.departures.isEmpty ? nil : row
                }
                .sorted { $0.departures[0].time < $1.departures[0].time }
            return mode.rows.isEmpty ? nil : mode
        }
    }
}

struct NearbyMode: Codable {
    struct Stop: Codable {
        var name: String
        var distanceMeters: Double
    }

    var mode: Mode
    var stop: Stop?
    var rows: [Row]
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

    var date: Date { Date(timeIntervalSince1970: time / 1000) }

    func minutes(from now: Date) -> Int { max(0, Int(date.timeIntervalSince(now) / 60)) }
}

/// An address chosen in the app, to use instead of the device's location.
struct Place: Codable, Equatable {
    var lat: Double
    var lon: Double
    var label: String
}

/// What the app shares through the Keychain (see src/widget.ios.ts).
struct Settings: Decodable {
    var serverUrl: URL?
    var place: Place?

    static func load() -> Settings {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: "app:no-auth", // where expo-secure-store puts it
            kSecAttrAccount: Data("widget".utf8),
            kSecReturnData: true,
        ]
        var item: CFTypeRef?
        SecItemCopyMatching(query as CFDictionary, &item)
        return (item as? Data).flatMap { try? JSONDecoder().decode(Settings.self, from: $0) } ?? Settings()
    }
}

/// The last good answer, to fall back on when there is no signal, e.g. underground.
struct Saved: Codable {
    var nearby: Nearby
    var date: Date
    var place: Place?
    var modes: [Mode]

    private static let key = "nearby"

    /// Nil when the last answer was for another place, or lacks one of `modes`.
    static func load(place: Place?, modes: [Mode]) -> Saved? {
        guard let data = UserDefaults.standard.data(forKey: key),
              var saved = try? JSONDecoder().decode(Saved.self, from: data),
              saved.place == place, Set(modes).isSubset(of: saved.modes)
        else { return nil }
        saved.nearby.modes.removeAll { !modes.contains($0.mode) }
        return saved
    }

    func store() {
        UserDefaults.standard.set(try? JSONEncoder().encode(self), forKey: Self.key)
    }
}

extension Nearby {
    /// Made-up departures, for the widget gallery.
    static func sample(at now: Date) -> Nearby {
        func row(_ route: String, _ destination: String, _ color: String, _ minutes: [Double], live: Bool = true) -> Row {
            Row(route: route, destination: destination, color: color, departures: minutes.map {
                Departure(time: (now.timeIntervalSince1970 + $0 * 60 + 30) * 1000, realtime: live)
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
                row("22", "Marina District", "#005B95", [8, 21, 33], live: false),
            ]),
        ])
    }
}
