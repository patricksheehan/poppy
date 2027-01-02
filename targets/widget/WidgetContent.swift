import SwiftUI
import WidgetKit

// The app's colors (src/theme.ts).
private let orange = Color(hex: "#FA8205")
private let violet = Color(hex: "#9CA0EC")
let navy = Color(hex: "#002B36")
private let textColor = Color(hex: "#C3C6F7")
private let green = Color(hex: "#4DB012") // as in the icon
private let red = Color(hex: "#FF8C8C")

private func mono(_ size: Double, _ weight: Font.Weight = .regular) -> Font {
    .system(size: size, weight: weight, design: .monospaced)
}

struct WidgetContent: View {
    var entry: Entry
    var small: Bool
    /// How much larger than usual the departures are.
    var textScale = 1.0

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            content
                .environment(\.textScale, textScale)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .invalidatableContent() // dims from a press until the reload. iOS has no such sign for its own reloads
            buttons
            if let timing = entry.timing {
                Text(timing)
                    .font(mono(9))
                    .foregroundStyle(violet)
                    .lineLimit(small ? 2 : 1)
                    .minimumScaleFactor(0.6)
                    .layoutPriority(1)
            }
        }
        .textCase(.lowercase) // as in the app
    }

    @ViewBuilder private var content: some View {
        switch entry.content {
        case let .departures(modes, _):
            departures(modes)
        case .poppy:
            Poppies()
        case let .message(text):
            Text(text)
                .font(mono((small ? 12 : 14) * textScale))
                .foregroundStyle(textColor)
                .minimumScaleFactor(0.7)
        }
    }

    /// When the times are from, if there are any, or their age once they are old.
    private var refreshLabel: Text {
        if let minutes = entry.minutesOld { return Text("\(minutes)m old") }
        if case let .departures(_, updated) = entry.content { return Text(updated, style: .time) }
        return Text("Refresh")
    }

    private var showsNew: Bool {
        if case .departures = entry.content { return entry.isNew && entry.minutesOld == nil }
        return false
    }

    /// The small widget has no room for the modes, and just follows the choice.
    private var buttons: some View {
        HStack(spacing: 6) {
            if !small {
                ForEach(entry.choice.available, id: \.self) { mode in
                    modeButton(mode)
                }
            }
            refreshButton
                .frame(width: small ? nil : 92)
        }
        .layoutPriority(1)
    }

    private func modeButton(_ mode: Mode) -> some View {
        let selected = entry.choice.selected
        return Button(intent: ToggleModeIntent(mode)) {
            ModeSymbol(mode: mode)
                .foregroundStyle(mode == selected ? navy : orange)
                .frame(maxWidth: .infinity, minHeight: 26)
                .background(orange.opacity(mode == selected ? 1 : 0.18), in: .capsule)
                .opacity(selected == nil || mode == selected ? 1 : 0.55)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Only \(mode.label.lowercased())")
        .accessibilityAddTraits(mode == selected ? .isSelected : [])
    }

    private var refreshButton: some View {
        Button(intent: RefreshIntent()) {
            HStack(spacing: 4) {
                refreshLabel
                Image(systemName: showsNew ? "checkmark" : "arrow.clockwise")
                    .contentTransition(.symbolEffect(.replace))
            }
            .font(mono(11, .semibold))
            .foregroundStyle(orange)
            .frame(maxWidth: .infinity, minHeight: 26) // the full width, so it is easy to hit
            .background(orange.opacity(0.18), in: .capsule)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Refresh departures")
        .accessibilityValue(entry.minutesOld.map { "\($0) minutes old" } ?? (showsNew ? "Just updated" : ""))
    }

    /// Shows as much as fits: stop names when there is room, and at least one line per stop.
    private func departures(_ modes: [NearbyMode]) -> some View {
        GeometryReader { space in
            let fitted: ListLayout = entry.choice.selected == nil
                ? .best(for: modes, size: space.size, stopNames: !small, scale: textScale)
                : .oneMode(modes, size: space.size, scale: textScale)
            // The larger text is only for the extra-large size, which often has room to spare.
            let layout = textScale > 1 ? fitted.spread(over: space.size.height) : fitted
            let left = CGSize(width: space.size.width, height: space.size.height - layout.height - 12)
            list(modes, layout: layout)
                .frame(width: space.size.width, height: space.size.height, alignment: .topLeading)
                .overlay(alignment: .bottom) {
                    if let picture = PoppyPicture.largest(in: left) {
                        picture.accessibilityHidden(true)
                    }
                }
        }
    }

    private func list(_ modes: [NearbyMode], layout: ListLayout) -> some View {
        VStack(alignment: .leading, spacing: layout.modeSpacing) {
            ForEach(Array(zip(modes, layout.rows).enumerated()), id: \.offset) { _, item in
                let (mode, rows) = item
                VStack(alignment: .leading, spacing: ListLayout.lineSpacing) {
                    if layout.stopNames { StopName(mode: mode, icon: small || entry.choice.selected == nil).frame(height: layout.lineHeight) }
                    if mode.rows.isEmpty {
                        note(mode, lines: rows, layout: layout)
                    } else {
                        ForEach(0..<rows, id: \.self) { index in
                            HStack(spacing: 6) {
                                if !layout.stopNames {
                                    ModeIcon(mode: mode.mode).opacity(index == 0 ? 1 : 0)
                                }
                                RowView(row: mode.rows[index], now: entry.date, small: small, old: entry.minutesOld != nil)
                            }
                            .frame(height: layout.lineHeight)
                        }
                    }
                }
            }
        }
    }

    /// In place of a stop's rows when it has none.
    private func note(_ mode: NearbyMode, lines: Int, layout: ListLayout) -> some View {
        HStack(alignment: lines > 1 ? .top : .center, spacing: 6) {
            if !layout.stopNames { ModeIcon(mode: mode.mode) }
            Text(lines >= layout.noteLines(mode) ? mode.note : mode.shortNote)
                .font(mono(13 * textScale))
                .foregroundStyle(textColor.opacity(0.7))
                .lineLimit(lines)
                .lineSpacing(layout.extraHeight)
                .minimumScaleFactor(0.7)
                .padding(.vertical, layout.extraHeight / 2)
            Spacer(minLength: 0)
        }
        .frame(height: Double(lines) * (layout.lineHeight + ListLayout.lineSpacing) - ListLayout.lineSpacing, alignment: .top)
    }
}

/// Works out what fits by adding up line heights. Not ViewThatFits, which draws every option for
/// each minute of the countdown, and so takes many seconds.
private struct ListLayout {
    static let lineSpacing = 2.0

    /// How many rows each stop shows, or lines of its note if it has no times. Stops after
    /// the last of these are left out.
    var rows: [Int]
    var stopNames: Bool
    var width: Double
    /// Of the text.
    var scale: Double
    /// How much further apart than usual the lines are.
    var stretch = 1.0

    var lineHeight: Double { 16 * scale * stretch }
    /// The part of a line's height that is from the stretch.
    var extraHeight: Double { 16 * scale * (stretch - 1) }
    var modeSpacing: Double { (stopNames ? 8 : 5) * scale * stretch }

    /// How many lines the whole note of a stop without times takes.
    func noteLines(_ mode: NearbyMode) -> Int {
        // A character is about 0.62 as wide as the font's size. An icon takes 26 beside the note.
        let perLine = Int((width - (stopNames ? 0 : 6 + 20 * scale)) / (13 * scale * 0.62))
        var lines = 1
        var used = 0
        for word in mode.note.split(separator: " ") {
            if used > 0, used + 1 + word.count > perLine {
                lines += 1
                used = word.count
            } else {
                used += (used > 0 ? 1 : 0) + word.count
            }
        }
        return lines
    }

    static func best(for modes: [NearbyMode], size: CGSize, stopNames: Bool, scale: Double) -> ListLayout {
        let height = size.height
        func layout(_ most: Int, _ stopNames: Bool) -> ListLayout {
            var layout = ListLayout(rows: [], stopNames: stopNames, width: size.width, scale: scale)
            layout.rows = modes.map { mode in
                if !mode.rows.isEmpty { return min(most, mode.rows.count) }
                let lines = layout.noteLines(mode)
                return lines <= most ? lines : 1 // the short note
            }
            return layout
        }
        let named = stopNames ? [10, 9, 8, 7, 6, 5, 4, 3, 2].map { layout($0, true) } : []
        let plain = [3, 2].map { layout($0, false) }
        return (named + plain).first { $0.height <= height } ?? layout(1, false).squeezed(into: height)
    }

    /// With the lines a little closer together if that is what it takes, and without the last stops if even
    /// that is not enough. The small and medium sizes have no room for every mode on some iPhones.
    private func squeezed(into height: Double) -> ListLayout {
        var layout = self
        while layout.height * 0.9 > height, layout.rows.count > 1 { layout.rows.removeLast() }
        layout.stretch = min(1, max(0.9, height / layout.height))
        return layout
    }

    /// As many stops of one mode as fit, then more rows for each in turn, nearest first.
    static func oneMode(_ stops: [NearbyMode], size: CGSize, scale: Double) -> ListLayout {
        let height = size.height
        var layout = ListLayout(rows: [], stopNames: true, width: size.width, scale: scale)
        for _ in stops {
            var next = layout
            next.rows.append(1)
            if next.height > height { break }
            layout = next
        }
        var added = true
        while added {
            added = false
            for (index, rows) in layout.rows.enumerated() {
                let stop = stops[index]
                let wanted = stop.rows.isEmpty ? layout.noteLines(stop) : stop.rows.count
                if rows >= wanted { continue }
                var next = layout
                next.rows[index] = stop.rows.isEmpty ? wanted : rows + 1 // a note needs all its lines at once
                if next.height > height { continue }
                layout = next
                added = true
            }
        }
        return layout
    }

    /// With the lines further apart, up to a point, to use more of the height.
    func spread(over height: Double) -> ListLayout {
        var layout = self
        layout.stretch = min(1.5, max(1, height / self.height))
        return layout
    }

    var height: Double {
        let lines = rows.map { $0 + (stopNames ? 1 : 0) }
        return lines.reduce(0) { $0 + Double($1) * (lineHeight + Self.lineSpacing) - Self.lineSpacing }
            + modeSpacing * Double(rows.count - 1)
    }
}

/// The app's icons (src/ModeIcon.tsx), named after the modes in expo-target.config.js.
private struct ModeSymbol: View {
    var mode: Mode
    var size = 18.0

    var body: some View {
        Image(mode.rawValue).renderingMode(.template).resizable().frame(width: size, height: size)
    }
}

private struct ModeIcon: View {
    @Environment(\.textScale) private var scale
    var mode: Mode

    var body: some View {
        ModeSymbol(mode: mode, size: 18 * scale)
            .foregroundStyle(orange)
            .frame(width: 20 * scale)
            .accessibilityLabel(mode.label)
    }
}

private struct StopName: View {
    @Environment(\.textScale) private var scale
    var mode: NearbyMode
    var icon: Bool

    var body: some View {
        HStack(spacing: 6) {
            if icon { ModeIcon(mode: mode.mode) }
            Text(mode.stop?.name ?? mode.mode.label)
                .font(mono(13 * scale, .semibold))
            Spacer(minLength: 0)
            if let meters = mode.stop?.distanceMeters {
                Text(String(format: "%.1f mi", meters / 1609.34))
                    .font(mono(10 * scale))
                    .fixedSize()
            }
        }
        .lineLimit(1)
        .foregroundStyle(orange)
    }
}

/// Shown when there are no recent times, so that there is something to dim while they load.
private struct Poppies: View {
    @Environment(\.widgetFamily) private var family

    var body: some View {
        GeometryReader { space in
            // The small sizes need the room for the flowers, and have the button right below.
            let hint = family == .systemSmall || family == .systemMedium ? 0.0 : 14
            VStack(spacing: 2) {
                PoppyPicture(art: art, space: CGSize(width: space.size.width, height: space.size.height - hint - 2))
                if hint > 0 {
                    Text("tap refresh")
                        .font(mono(11))
                        .foregroundStyle(textColor)
                        .frame(height: hint)
                }
            }
            .frame(width: space.size.width, height: space.size.height)
        }
        .accessibilityElement()
        .accessibilityLabel("No recent times. Tap refresh.")
    }

    private var art: String {
        switch family {
        case .systemSmall: PoppyArt.small
        case .systemMedium: PoppyArt.medium
        default: family.isExtraLarge ? PoppyArt.extraLarge : PoppyArt.large
        }
    }
}

/// One of the drawings in PoppyArt, as large as fits.
private struct PoppyPicture: View {
    private static let stems: Set<Character> = ["|", "/", "\\", "X", "0"] // and buds
    private static let smallestFont = 5.5 // below this they no longer look like flowers

    private var art: String
    private var fontSize: Double
    private var area: Double

    init(art: String, space: CGSize, largestFont: Double = 18) {
        let lines = art.split(separator: "\n", omittingEmptySubsequences: false)
        // A character is about 0.62 as wide as the font's size, and a line 1.2 times as high.
        let width = Double(lines.map(\.count).max() ?? 1) * 0.62
        let height = Double(lines.count) * 1.2
        self.art = art
        fontSize = min(largestFont, space.width / width, space.height / height)
        area = fontSize * fontSize * width * height
    }

    /// The drawing that fills the most of a space below the departures, or nil if none fits. The limit to the
    /// font is for a detailed drawing in a large space, not a simple one enlarged.
    static func largest(in space: CGSize) -> PoppyPicture? {
        [PoppyArt.small, PoppyArt.medium, PoppyArt.large, PoppyArt.extraLarge]
            .map { PoppyPicture(art: $0, space: space, largestFont: 12) }
            .filter { $0.fontSize >= smallestFont }
            .max { $0.area < $1.area }
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            Text(String(art.map { Self.stems.contains($0) ? " " : $0 })).foregroundStyle(orange)
            Text(String(art.map { Self.stems.contains($0) || $0.isWhitespace ? $0 : " " })).foregroundStyle(green)
        }
        .textCase(nil)
        .font(mono(max(1, fontSize), .medium))
        .fixedSize()
    }
}

private struct RowView: View {
    @Environment(\.textScale) private var scale
    var row: Row
    var now: Date
    var small: Bool
    var old: Bool

    var body: some View {
        HStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 1.5)
                .fill(row.color.map(Color.init(hex:)) ?? violet)
                .frame(width: 3, height: 13 * scale)
            Text(small ? row.shortLabel : row.label)
                .textCase(nil) // keeps the codes of lines
                .foregroundStyle(textColor)
            Spacer(minLength: 0)
            times
                .contentTransition(.numericText()) // so that new times are noticed when they arrive
                .fixedSize()
                .opacity(old ? 0.6 : 1)
        }
        .font(mono(13 * scale))
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }

    /// Minutes, underlined red when they are only from the timetable.
    private var times: Text {
        row.departures.prefix(small ? 2 : 3).enumerated().reduce(Text("")) { text, item in
            let (index, departure) = item
            return text
                + Text(index == 0 ? "" : ", ").foregroundStyle(textColor)
                + Text("\(departure.minutes(from: now))")
                    .foregroundStyle(departure.realtime ? textColor : red)
                    .underline(!departure.realtime)
        }
    }
}

private struct TextScaleKey: EnvironmentKey {
    static let defaultValue = 1.0
}

private extension EnvironmentValues {
    var textScale: Double {
        get { self[TextScaleKey.self] }
        set { self[TextScaleKey.self] = newValue }
    }
}

extension Color {
    /// "#rrggbb"
    init(hex: String) {
        let value = Int(hex.dropFirst(), radix: 16) ?? 0x9CA0EC
        self.init(
            red: Double(value >> 16 & 255) / 255,
            green: Double(value >> 8 & 255) / 255,
            blue: Double(value & 255) / 255
        )
    }
}
