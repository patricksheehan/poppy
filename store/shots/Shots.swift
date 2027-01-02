import XCTest

/// Takes the screenshots of the app, then puts the widget on the Home Screen for run.sh to take.
final class Shots: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "pjsheehan.Poppy")
    private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() {
        continueAfterFailure = false
        _ = Self.ignoreAnimations
    }

    func test1App() {
        app.launch()
        allowLocation()
        waitForTimes()
        save("1-app-all")
        for (name, mode) in [("3-app-bus", "bus"), ("4-app-subway", "subway"), ("5-app-light-rail", "light rail")] {
            let button = app.buttons["Only " + mode]
            select(button, true)
            waitForTimes()
            save(name)
            select(button, false) // back to all
        }
    }

    func test2Widget() {
        XCUIDevice.shared.press(.home); sleep(2)
        XCUIDevice.shared.press(.home); sleep(2)
        home.swipeLeft(); sleep(2) // the page with the most room
        // It is still there when the simulator has been used before.
        if !home.buttons["Refresh departures"].firstMatch.waitForExistence(timeout: 3) { addLargeWidget() }
        allowLocation()
        app.activate(); sleep(5) // leaving the app reloads the widget
        XCUIDevice.shared.press(.home)
        // Such as "0.3 mi". The first load can fail on a busy machine.
        let distance = home.staticTexts.matching(NSPredicate(format: "label MATCHES '[0-9.]+ mi'")).firstMatch
        // Times from before would do for this test, but not for the screenshot.
        let old = home.buttons["Refresh departures"].firstMatch
        if old.waitForExistence(timeout: 5) { old.tap(); sleep(5) }
        for _ in 0..<8 {
            allowLocation()
            if distance.waitForExistence(timeout: 20) { break }
            debug("no-times")
            let refresh = home.buttons["Refresh departures"].firstMatch
            if refresh.exists { refresh.tap() }
        }
        debug("widget")
        XCTAssert(distance.exists, "The widget has no departures")
        sleep(5)
        clearNotification()
    }

    /// XCTest waits up to a minute, before and after each tap, for the app's animations to end. The blur of
    /// Poppy's bars is an animation that is held partway, so they never do. This leaves animations out of the
    /// wait, only for Poppy. XCTest has no public way to. Without this method the test still works, but slowly.
    private static let ignoreAnimations: Void = {
        let wait = NSSelectorFromString("waitForQuiescenceIncludingAnimationsIdle:usingActivity:isPreEvent:")
        guard let process = NSClassFromString("XCUIApplicationProcess"),
              let method = class_getInstanceMethod(process, wait),
              method_getTypeEncoding(method).map({ String(cString: $0) }) == "v28@0:8B16B20B24"
        else { return print("XCTest has changed, so each tap waits for animations") }
        typealias Wait = @convention(c) (NSObject, Selector, Bool, Bool, Bool) -> Void
        let original = unsafeBitCast(method_getImplementation(method), to: Wait.self)
        let replacement: @convention(block) (NSObject, Bool, Bool, Bool) -> Void = { app, animations, activity, before in
            let isPoppy = app.value(forKey: "bundleID") as? String == "pjsheehan.Poppy"
            original(app, wait, animations && !isPoppy, activity, before)
        }
        method_setImplementation(method, imp_implementationWithBlock(replacement))
    }()

    /// Taps again if nothing happens, because the app can miss a tap just after another.
    private func select(_ button: XCUIElement, _ selected: Bool) {
        let isDone = NSPredicate(format: "isSelected == %@", NSNumber(value: selected))
        for _ in 0..<5 {
            button.tap()
            let done = XCTNSPredicateExpectation(predicate: isDone, object: button)
            if XCTWaiter.wait(for: [done], timeout: 3) == .completed { return sleepBriefly() }
        }
        debug("select")
        XCTFail("\(button) does not change")
    }

    private func sleepBriefly() { usleep(500_000) }

    private func addLargeWidget() {
        home.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.7)).press(forDuration: 2.5)
        tap(home.buttons["Edit"].firstMatch, "edit")
        tap(home.buttons["Add Widget"].firstMatch, "add")
        let search = home.searchFields.firstMatch
        tap(search, "search")
        search.typeText("Poppy"); sleep(3)
        tap(home.cells.matching(NSPredicate(format: "label CONTAINS 'Poppy'")).firstMatch, "result")
        sleep(3)
        for _ in 0..<2 { home.swipeLeft(); sleep(2) } // past small and medium
        tap(home.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch, "size")
        sleep(3)
        let done = home.buttons["Done"].firstMatch
        if done.exists { done.tap() } else { XCUIDevice.shared.press(.home) }
        sleep(3)
    }

    private func tap(_ element: XCUIElement, _ step: String) {
        let found = element.waitForExistence(timeout: 15)
        sleep(1) // for animations
        debug(step)
        XCTAssert(found, "Nothing to tap for \(step)")
        element.tap()
    }

    /// Until there are stops, and nothing has been loading for 3 seconds.
    private func waitForTimes() {
        let stop = app.staticTexts.containing(NSPredicate(format: "label CONTAINS[c] 'miles away'")).firstMatch
        let loading = app.staticTexts.containing(NSPredicate(format: "label CONTAINS[c] 'loading times'")).firstMatch
        var calm = 0
        for _ in 0..<60 {
            sleep(1)
            calm = stop.exists && !loading.exists && app.activityIndicators.count == 0 ? calm + 1 : 0
            if calm == 3 { return }
        }
        debug("app")
        XCTFail("The app has no departures")
    }

    private func allowLocation() {
        for label in ["Allow While Using App", "Allow While Using the App or Widgets", "Always Allow", "Allow"] {
            let button = home.alerts.buttons[label]
            if button.exists { button.tap(); sleep(2) }
        }
    }

    /// Without any notification over it, such as the ones that iOS sends on a new iPhone.
    private func save(_ name: String) {
        for _ in 0..<5 {
            clearNotification()
            let screenshot = XCUIScreen.main.screenshot()
            if notification.exists { continue } // it may have come just before
            return write(screenshot.pngRepresentation, "OUT", name + ".png")
        }
        debug("notification")
        XCTFail("A notification stays over \(name)")
    }

    private var notification: XCUIElement {
        home.descendants(matching: .any).matching(identifier: "NotificationShortLookView").firstMatch
    }

    private func clearNotification() {
        guard notification.exists else { return }
        notification.swipeUp()
        _ = notification.waitForNonExistence(timeout: 10)
        sleep(1) // for the animation
    }

    /// For finding out what went wrong.
    private func debug(_ name: String) {
        write(XCUIScreen.main.screenshot().image.jpegData(compressionQuality: 0.3)!, "DEBUG", name + ".jpg")
        write(Data(home.debugDescription.utf8), "DEBUG", name + ".txt")
    }

    private func write(_ data: Data, _ folder: String, _ name: String) {
        let folder = ProcessInfo.processInfo.environment[folder]!
        try! data.write(to: URL(fileURLWithPath: folder).appendingPathComponent(name))
    }
}
