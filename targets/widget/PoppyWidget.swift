import AppIntents
import SwiftUI
import WidgetKit

@main
struct PoppyWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PoppyWidget", provider: Provider()) { entry in
            EntryView(entry: entry)
        }
        .configurationDisplayName("Departures")
        .description("The next light rail, subway, train and bus near you.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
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
