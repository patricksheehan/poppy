import XCTest

final class Shots: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "pjsheehan.Poppy")
    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    func save(_ name: String) {
        let folder = "/tmp/shots/" + UIDevice.current.name.replacingOccurrences(of: " ", with: "-")
        try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
        try! XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(folder)/\(name).png"))
    }

    func dump(_ name: String) {
        save("debug-" + name)
        let folder = "/tmp/shots/" + UIDevice.current.name.replacingOccurrences(of: " ", with: "-")
        try? home.debugDescription.write(toFile: "\(folder)/debug-\(name).txt", atomically: true, encoding: .utf8)
    }

    func allow() {
        for label in ["Allow While Using App", "Allow", "Always Allow", "Allow While Using the App or Widgets"] {
            let button = home.alerts.buttons[label]
            if button.exists { button.tap(); sleep(2) }
        }
    }

    func test1App() {
        app.launch()
        sleep(4); allow()
        XCTAssert(app.staticTexts.containing(NSPredicate(format: "label CONTAINS 'miles away'")).firstMatch.waitForExistence(timeout: 90))
        sleep(12)
        save("app-all")
        for mode in ["bus", "subway", "light rail"] {
            let button = app.buttons["Only " + mode]
            button.tap(); sleep(15)
            save("app-" + mode.replacingOccurrences(of: " ", with: "-"))
            button.tap(); sleep(1)
        }
    }

    func test2Widget() {
        XCUIDevice.shared.press(.home); sleep(2)
        XCUIDevice.shared.press(.home); sleep(2)
        home.swipeLeft(); sleep(2) // the page with the most room
        dump("home")
        home.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.66)).press(forDuration: 2.5); sleep(2)
        dump("jiggle")
        home.buttons["Edit"].firstMatch.tap(); sleep(2)
        dump("edit")
        home.buttons["Add Widget"].firstMatch.tap(); sleep(4)
        dump("gallery")
        let search = home.searchFields.firstMatch
        if search.waitForExistence(timeout: 10) { search.tap(); sleep(1); search.typeText("Poppy"); sleep(3) }
        dump("search")
        let result = home.cells.matching(NSPredicate(format: "label CONTAINS 'Poppy'")).firstMatch
        (result.exists ? result : home.staticTexts["Poppy"].firstMatch).tap(); sleep(3)
        dump("sizes")
        home.swipeLeft(); sleep(1); home.swipeLeft(); sleep(2)
        dump("large")
        home.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch.tap(); sleep(3)
        dump("added")
        let done = home.buttons["Done"].firstMatch
        if done.exists { done.tap() } else { XCUIDevice.shared.press(.home) }
        sleep(5); dump("alert"); allow()
        app.activate(); sleep(8) // leaving the app reloads the widget
        XCUIDevice.shared.press(.home); sleep(20)
        allow(); sleep(10)
        dump("final")
        save("widget-large")
    }
}
