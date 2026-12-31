import SwiftUI

// The app's colors (src/theme.ts).
private let orange = Color(hex: "#FA8205")
private let violet = Color(hex: "#9CA0EC")
let navy = Color(hex: "#002B36")
private let textColor = Color(hex: "#C3C6F7")
private let red = Color(hex: "#FF8C8C")

struct WidgetContent: View {
    var entry: Entry
    var small: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            switch entry.content {
            case let .departures(modes, updated):
                departures(modes)
                    .invalidatableContent() // dims from a press until the reload
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                buttons(Text(updated, style: .time))
            case let .loading(stops, dim):
                departures(stops, loading: true)
                    .opacity(dim ? 0.35 : 1)
                    .animation(.easeInOut(duration: 0.9), value: dim)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                buttons(Text("Loading"))
            case let .stops(stops):
                stopNames(stops)
                    .invalidatableContent()
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                buttons(small ? Text("Refresh") : nil)
            case let .message(text):
                Text(text)
                    .font(.system(size: small ? 12 : 14, design: .monospaced))
                    .foregroundStyle(textColor)
                    .minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                buttons(small ? Text("Refresh") : nil)
            }
            if let timing = entry.timing {
                Text(timing)
                    .font(.system(size: 9, design: .monospaced))
                    .foregroundStyle(violet)
                    .lineLimit(small ? 2 : 1)
                    .minimumScaleFactor(0.6)
                    .layoutPriority(1)
            }
        }
    }

    /// The small widget has no room for the modes, and just follows the choice.
    private func buttons(_ label: Text?) -> some View {
        HStack(spacing: 6) {
            if !small {
                ForEach(entry.choice.available, id: \.self) { mode in
                    modeButton(mode)
                }
            }
            refreshButton(label)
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

    private func refreshButton(_ label: Text?) -> some View {
        Button(intent: RefreshIntent()) {
            HStack(spacing: 4) {
                label
                Image(systemName: "arrow.clockwise")
            }
            .font(.system(size: 11, weight: .semibold, design: .monospaced))
            .foregroundStyle(orange)
            .frame(maxWidth: .infinity, minHeight: 26) // the full width, so it is easy to hit
            .background(orange.opacity(0.18), in: .capsule)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Refresh departures")
    }

    /// As many stops as fit above the hint. The small widget's hint takes two lines.
    private func stopNames(_ stops: [NearbyMode]) -> some View {
        GeometryReader { space in
            let line = ListLayout.lineHeight + ListLayout.lineSpacing
            let hint = small ? 28.0 : 16.0
            let fit = max(1, Int((space.size.height - hint) / line))
            VStack(alignment: .leading, spacing: ListLayout.lineSpacing) {
                ForEach(Array(stops.prefix(fit).enumerated()), id: \.offset) { _, stop in
                    StopName(mode: stop, icon: true).frame(height: ListLayout.lineHeight)
                }
                Text(Provider.refreshPrompt)
                    .font(.system(size: small ? 11 : 13, design: .monospaced))
                    .foregroundStyle(textColor)
                    .minimumScaleFactor(0.7)
                    .frame(height: hint, alignment: .topLeading)
            }
        }
    }

    /// Shows as much as fits: stop names when there is room, and at least one line per stop.
    private func departures(_ modes: [NearbyMode], loading: Bool = false) -> some View {
        GeometryReader { space in
            list(modes, layout: entry.choice.selected == nil
                ? .best(for: modes, height: space.size.height, stopNames: !small)
                : .oneMode(modes, height: space.size.height), loading: loading)
        }
    }

    private func list(_ modes: [NearbyMode], layout: ListLayout, loading: Bool) -> some View {
        VStack(alignment: .leading, spacing: layout.modeSpacing) {
            ForEach(Array(zip(modes, layout.rows).enumerated()), id: \.offset) { _, item in
                let (mode, rows) = item
                VStack(alignment: .leading, spacing: ListLayout.lineSpacing) {
                    if layout.stopNames { StopName(mode: mode, icon: small || entry.choice.selected == nil).frame(height: ListLayout.lineHeight) }
                    ForEach(0..<rows, id: \.self) { index in
                        HStack(spacing: 6) {
                            if !layout.stopNames {
                                ModeIcon(mode: mode.mode).opacity(index == 0 ? 1 : 0)
                            }
                            if loading {
                                LoadingRow(index: index)
                            } else if index < mode.rows.count {
                                RowView(row: mode.rows[index], now: entry.date, small: small)
                            } else {
                                Text(entry.choice.timetable == true ? "No scheduled times" : "No live times")
                                    .font(.system(size: 13, design: .monospaced))
                                    .foregroundStyle(textColor.opacity(0.7))
                                    .lineLimit(1)
                                Spacer(minLength: 0)
                            }
                        }
                        .frame(height: ListLayout.lineHeight)
                    }
                }
            }
        }
    }
}

/// Works out what fits by adding up line heights. ViewThatFits would draw every option for
/// each minute of the countdown, which made refreshing take many seconds.
private struct ListLayout {
    static let lineHeight = 16.0
    static let lineSpacing = 2.0

    /// How many rows each stop shows, of which one is a note if it has no times. Stops after
    /// the last of these are left out.
    var rows: [Int]
    var stopNames: Bool

    var modeSpacing: Double { stopNames ? 8 : 5 }

    static func best(for modes: [NearbyMode], height: Double, stopNames: Bool) -> ListLayout {
        func layout(_ most: Int, _ stopNames: Bool) -> ListLayout {
            ListLayout(rows: modes.map { min(most, max(1, $0.rows.count)) }, stopNames: stopNames)
        }
        let named = stopNames ? [6, 5, 4, 3, 2].map { layout($0, true) } : []
        let plain = [3, 2].map { layout($0, false) }
        return (named + plain).first { $0.height <= height } ?? layout(1, false)
    }

    /// As many stops of one mode as fit, then more rows for each in turn, nearest first.
    static func oneMode(_ stops: [NearbyMode], height: Double) -> ListLayout {
        var layout = ListLayout(rows: [], stopNames: true)
        for _ in stops {
            var next = layout
            next.rows.append(1)
            if next.height > height { break }
            layout = next
        }
        var added = true
        while added {
            added = false
            for (index, rows) in layout.rows.enumerated() where rows < stops[index].rows.count {
                var next = layout
                next.rows[index] += 1
                if next.height > height { return layout }
                layout = next
                added = true
            }
        }
        return layout
    }

    private var height: Double {
        let lines = rows.map { $0 + (stopNames ? 1 : 0) }
        return lines.reduce(0) { $0 + Double($1) * (Self.lineHeight + Self.lineSpacing) - Self.lineSpacing }
            + modeSpacing * Double(rows.count - 1)
    }
}

/// The app's icons (src/ModeIcon.tsx), named after the modes in expo-target.config.js.
private struct ModeSymbol: View {
    var mode: Mode

    var body: some View {
        Image(mode.rawValue).renderingMode(.template).resizable().frame(width: 18, height: 18)
    }
}

private struct ModeIcon: View {
    var mode: Mode

    var body: some View {
        ModeSymbol(mode: mode)
            .foregroundStyle(orange)
            .frame(width: 20)
            .accessibilityLabel(mode.label)
    }
}

private struct StopName: View {
    var mode: NearbyMode
    var icon: Bool

    var body: some View {
        HStack(spacing: 6) {
            if icon { ModeIcon(mode: mode.mode) }
            Text(mode.stop?.name ?? mode.mode.label)
                .font(.system(size: 13, weight: .semibold, design: .monospaced))
            Spacer(minLength: 0)
            if let meters = mode.stop?.distanceMeters {
                Text(String(format: "%.1f mi", meters / 1609.34))
                    .font(.system(size: 10, design: .monospaced))
                    .fixedSize()
            }
        }
        .lineLimit(1)
        .foregroundStyle(orange)
    }
}

/// Bars where a line and its times will be.
private struct LoadingRow: View {
    var index: Int

    var body: some View {
        HStack(spacing: 6) {
            bar(width: 3)
            bar(width: nil).frame(maxWidth: index % 2 == 0 ? 130 : 95)
            Spacer(minLength: 0)
            bar(width: 44)
        }
        .opacity(0.4)
        .accessibilityElement()
        .accessibilityLabel("Loading")
    }

    private func bar(width: Double?) -> some View {
        RoundedRectangle(cornerRadius: 1.5)
            .fill(violet)
            .frame(width: width.map { CGFloat($0) }, height: 11)
    }
}

private struct RowView: View {
    var row: Row
    var now: Date
    var small: Bool

    var body: some View {
        HStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 1.5)
                .fill(row.color.map(Color.init(hex:)) ?? violet)
                .frame(width: 3, height: 13)
            Text(small ? row.shortLabel : row.label)
                .foregroundStyle(textColor)
            Spacer(minLength: 0)
            times.fixedSize()
        }
        .font(.system(size: 13, design: .monospaced))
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
