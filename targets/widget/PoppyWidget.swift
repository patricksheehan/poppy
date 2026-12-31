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
        .supportedFamilies(Self.families)
    }

    private static var families: [WidgetFamily] {
        let families: [WidgetFamily] = [.systemSmall, .systemMedium, .systemLarge]
        if #available(iOS 27.0, *) { return families + [.systemExtraLargePortrait] }
        return families
    }
}

extension WidgetFamily {
    /// Fills a page of an iPhone's Home Screen. New in iOS 27.
    var isExtraLarge: Bool {
        if #available(iOS 27.0, *) { return self == .systemExtraLargePortrait }
        return false
    }
}

/// Has nothing to edit, except in debug builds, because the buttons and the app do that. It keeps its old name
/// so that widgets already on people's Home Screens still work.
struct ModesIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Departures"

    #if DEBUG
    /// For timing a load as if the device had not been located lately. Under Edit Widget.
    @Parameter(title: "Ignore known location", default: false) var ignoresKnownLocation: Bool
    #endif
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
            ModePress.store()
            Timing.pressed()
            // iOS reloads this widget after any press. This is for the others, which share the choice.
            WidgetCenter.shared.reloadAllTimelines()
        }
        return .result()
    }
}

/// iOS reloads the widget whenever one of its buttons is pressed, so this need not.
struct RefreshIntent: AppIntent {
    static let title: LocalizedStringResource = "Refresh departures"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        ModePress.clear()
        Timing.pressed()
        return .result()
    }
}

struct EntryView: View {
    @Environment(\.widgetFamily) private var family
    var entry: Entry

    var body: some View {
        WidgetContent(entry: entry, small: family == .systemSmall, textScale: family.isExtraLarge ? 15.0 / 13 : 1)
            .containerBackground(navy, for: .widget)
    }
}
