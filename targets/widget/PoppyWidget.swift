import AppIntents
import SwiftUI
import WidgetKit

@main
struct PoppyWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "PoppyWidget", intent: ModesIntent.self, provider: Provider()) { entry in
            EntryView(entry: entry)
        }
        .configurationDisplayName("Departures")
        .description("The next light rail, subway, train and bus near you.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

/// The choices under Edit Widget. Each widget has its own.
struct ModesIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Departures"
    static let description = IntentDescription("Fewer kinds load faster and leave room for more of each.")

    @Parameter(title: "Light rail", default: true) var lightRail: Bool
    @Parameter(title: "Subway", default: true) var subway: Bool
    @Parameter(title: "Train", default: true) var train: Bool
    @Parameter(title: "Bus", default: true) var bus: Bool

    var modes: [Mode] {
        Mode.allCases.filter {
            switch $0 {
            case .lightRail: lightRail
            case .subway: subway
            case .train: train
            case .bus: bus
            }
        }
    }
}

/// iOS reloads the widget whenever one of its buttons is pressed, so there is nothing to do.
struct RefreshIntent: AppIntent {
    static let title: LocalizedStringResource = "Refresh departures"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult { .result() }
}

struct EntryView: View {
    @Environment(\.widgetFamily) private var family
    var entry: Entry

    var body: some View {
        WidgetContent(entry: entry, small: family == .systemSmall)
            .containerBackground(Color(hex: "#002B36"), for: .widget)
    }
}
