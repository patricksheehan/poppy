import Foundation
import os

/// How long one load took, to try out ways to make it faster. Only debug builds measure
/// and show it. Leaves out the time iOS takes to draw the widget afterwards.
struct Timing {
    /// From the press of a button until iOS asked for the timeline. Nil when none was pressed.
    private var wait: Double?
    /// Nil when an address is used instead.
    var location: Double?
    var server: Double?
    /// The server gave times it already had, which is much faster. It keeps them for 45 seconds.
    var serverHadIt = false
    private(set) var ignoresKnownLocation = false
    private let start = Date.now

    #if DEBUG
    /// The size and setting. iOS may go on loading with the old setting after a change, so
    /// each has its own presses and line.
    private var widget: String
    private static let pressedKey = "timingPressed"
    private static let finishedKey = "timings"
    private static let kept = 20
    /// How long the timing of a press stays. iOS often loads again a few seconds after one.
    private static let shownSeconds = 60.0
    private static let log = Logger(subsystem: "pjsheehan.Poppy.departures", category: "timing")

    private struct Finished: Codable {
        /// Only loads of the same kind can be compared.
        var kind: String
        var total: Double
    }

    init(_ intent: ModesIntent, size: String) {
        ignoresKnownLocation = intent.ignoresKnownLocation
        widget = "\(size) \(intent.ignoresKnownLocation)"
        let timedKey = "timingPressed \(widget)"
        if let pressed = UserDefaults.standard.object(forKey: Self.pressedKey) as? Date,
           UserDefaults.standard.object(forKey: timedKey) as? Date != pressed {
            UserDefaults.standard.set(pressed, forKey: timedKey) // later loads are not for this press
            let seconds = start.timeIntervalSince(pressed)
            if (0..<10).contains(seconds) { wait = seconds }
        }
    }

    static func ignoresKnownLocation(_ intent: ModesIntent) -> Bool { intent.ignoresKnownLocation }

    static func pressed() {
        UserDefaults.standard.set(Date.now, forKey: pressedKey)
    }

    /// Adds the timing to `entries`: this one, or that of a press just before. The median is
    /// only of loads after a press.
    func finish(_ entries: [Entry], _ modes: [Mode], failed: Bool = false) -> [Entry] {
        let total = (wait ?? 0) + Date.now.timeIntervalSince(start)
        var parts = [("wait", wait), (ignoresKnownLocation ? "newloc" : "loc", location), ("net", server)]
            .compactMap { name, seconds in seconds.map { "\(name) \(Self.format($0))" } }
        if serverHadIt { parts.append("(cached)") }
        parts.append(failed ? "failed after \(Self.format(total))" : "= \(Self.format(total))s")
        if !failed && wait != nil {
            let kind = "\(widget) \(modes.map(\.rawValue)) \(location != nil) \(serverHadIt)"
            let same = Self.store(Finished(kind: kind, total: total)).filter { $0.kind == kind }.map(\.total).sorted()
            parts.append("med \(Self.format(same[same.count / 2]))/\(same.count)")
        }
        var text = parts.joined(separator: " ")
        Self.log.notice("\(text, privacy: .public)")
        let lineKey = "timingLine \(widget)"
        if wait != nil {
            UserDefaults.standard.set(["text": text, "date": Date.now], forKey: lineKey)
        } else if let line = UserDefaults.standard.dictionary(forKey: lineKey),
                  let pressed = line["text"] as? String, let date = line["date"] as? Date,
                  (0..<Self.shownSeconds).contains(-date.timeIntervalSinceNow) {
            text = pressed
        }
        return entries.map { entry in
            var entry = entry
            entry.timing = text
            return entry
        }
    }

    /// Returns the last ones, with this.
    private static func store(_ finished: Finished) -> [Finished] {
        let before = UserDefaults.standard.data(forKey: finishedKey)
            .flatMap { try? JSONDecoder().decode([Finished].self, from: $0) } ?? []
        let all = Array((before + [finished]).suffix(kept))
        UserDefaults.standard.set(try? JSONEncoder().encode(all), forKey: finishedKey)
        return all
    }

    private static func format(_ seconds: Double) -> String { String(format: "%.2f", seconds) }
    #else
    init(_ intent: ModesIntent, size: String) {}
    static func ignoresKnownLocation(_ intent: ModesIntent) -> Bool { false }
    static func pressed() {}
    func finish(_ entries: [Entry], _ modes: [Mode], failed: Bool = false) -> [Entry] { entries }
    #endif
}
