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

/// Has nothing to edit, because the buttons and the app do that. It keeps its old name
/// so that widgets already on people's Home Screens still work.
struct ModesIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Departures"
}

/// Shows only one mode, or all of them again.
struct ToggleModeIntent: AppIntent {
    static let title: LocalizedStringResource = "Choose what to show"
    static let isDiscoverable = false

    /// A Mode, as text because intents only take a few types.
    @Parameter(title: "Mode") var mode: String

    init() {}

    init(_ mode: Mode) {
        self.mode = mode.rawValue
    }

    func perform() async throws -> some IntentResult {
        if let mode = Mode(rawValue: mode) {
            var choice = Choice.load()
            choice.toggle(mode)
            choice.save()
            // First show the new stops, then load their times. iOS shows nothing new while a
            // timeline is loading, so this takes two. The pause lets the first one be drawn.
            Loading.begin()
            WidgetCenter.shared.reloadAllTimelines() // the others share the choice
            try? await Task.sleep(for: .milliseconds(600))
            Loading.end()
            WidgetCenter.shared.reloadAllTimelines()
        }
        return .result()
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
            .containerBackground(navy, for: .widget)
    }
}
