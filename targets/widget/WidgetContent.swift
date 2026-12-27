import SwiftUI

// The app's colors (src/theme.ts).
private let orange = Color(hex: "#FA8205")
private let violet = Color(hex: "#9CA0EC")
private let red = Color(hex: "#FF6666")

struct WidgetContent: View {
    var entry: Entry
    var small: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            switch entry.content {
            case let .departures(modes, updated):
                departures(modes)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                refreshButton(Text(small ? "" : "Updated ") + Text(updated, style: .time))
            case let .message(text):
                Text(text)
                    .font(.system(size: small ? 12 : 14, design: .monospaced))
                    .foregroundStyle(violet)
                    .minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                refreshButton(Text("Refresh"))
            }
        }
    }

    private func refreshButton(_ label: Text) -> some View {
        Button(intent: RefreshIntent()) {
            HStack(spacing: 4) {
                label
                Image(systemName: "arrow.clockwise")
            }
            .font(.system(size: 11, weight: .semibold, design: .monospaced))
            .foregroundStyle(orange)
            .frame(maxWidth: .infinity, minHeight: 24) // the full width, so it is easy to hit
            .background(orange.opacity(0.18), in: .capsule)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Refresh departures")
        .layoutPriority(1)
    }

    /// Shows as much as fits: stop names when there is room, and at least one line per mode.
    private func departures(_ modes: [NearbyMode]) -> some View {
        GeometryReader { space in
            list(modes, layout: .best(for: modes, height: space.size.height, stopNames: !small))
        }
    }

    private func list(_ modes: [NearbyMode], layout: ListLayout) -> some View {
        VStack(alignment: .leading, spacing: layout.modeSpacing) {
            ForEach(modes, id: \.mode) { mode in
                VStack(alignment: .leading, spacing: ListLayout.lineSpacing) {
                    if layout.stopNames { StopName(mode: mode).frame(height: ListLayout.lineHeight) }
                    ForEach(Array(mode.rows.prefix(layout.rows).enumerated()), id: \.offset) { index, row in
                        HStack(spacing: 6) {
                            if !layout.stopNames {
                                ModeIcon(mode: mode.mode).opacity(index == 0 ? 1 : 0)
                            }
                            RowView(row: row, now: entry.date, small: small)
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

    /// The most rows for each mode.
    var rows: Int
    var stopNames: Bool

    var modeSpacing: Double { stopNames ? 8 : 5 }

    static func best(for modes: [NearbyMode], height: Double, stopNames: Bool) -> ListLayout {
        let named = stopNames ? [6, 5, 4, 3, 2].map { ListLayout(rows: $0, stopNames: true) } : []
        let plain = [3, 2].map { ListLayout(rows: $0, stopNames: false) }
        return (named + plain).first { $0.height(of: modes) <= height } ?? ListLayout(rows: 1, stopNames: false)
    }

    private func height(of modes: [NearbyMode]) -> Double {
        let lines = modes.map { min(rows, $0.rows.count) + (stopNames ? 1 : 0) }
        return lines.reduce(0) { $0 + Double($1) * (Self.lineHeight + Self.lineSpacing) - Self.lineSpacing }
            + modeSpacing * Double(modes.count - 1)
    }
}

private struct ModeIcon: View {
    var mode: Mode

    var body: some View {
        Image(systemName: mode.symbol)
            .font(.system(size: 13))
            .foregroundStyle(orange)
            .frame(width: 20)
            .accessibilityLabel(mode.label)
    }
}

private struct StopName: View {
    var mode: NearbyMode

    var body: some View {
        HStack(spacing: 6) {
            ModeIcon(mode: mode.mode)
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
                .foregroundStyle(violet)
            Spacer(minLength: 0)
            times.fixedSize().invalidatableContent() // dims while a refresh is loading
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
                + Text(index == 0 ? "" : ", ").foregroundStyle(violet)
                + Text("\(departure.minutes(from: now))")
                    .foregroundStyle(departure.realtime ? violet : red)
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
