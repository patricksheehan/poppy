import XCTest
final class Test: XCTestCase {
    let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    func snap(_ n: String) {
        let d = XCUIScreen.main.screenshot().pngRepresentation
        try? d.write(to: URL(fileURLWithPath: "/tmp/shots/\(n).png"))
    }
    func allow() {
        let labels = ["Allow While Using App", "Always Allow", "Allow", "OK"]
        for _ in 0..<3 { // slow simulators show these late
            guard sb.alerts.firstMatch.waitForExistence(timeout: 25) else { return }
            for label in labels where sb.alerts.buttons[label].exists {
                snap("alert-\(label)"); print("ALERT \(label)"); sb.alerts.buttons[label].tap(); sleep(2); break
            }
        }
    }
    func requests() -> Int {
        ((try? String(contentsOfFile: "/tmp/wrangler.log", encoding: .utf8)) ?? "").components(separatedBy: "GET /nearby").count - 1
    }
    func refresh() {
        let button = sb.buttons["Refresh departures"].firstMatch
        XCTAssert(button.waitForExistence(timeout: 5), "no refresh button")
        for n in 1...1 {
            sleep(n == 1 ? 48 : 15)
            let before = requests()
            print("TAP \(n) \(Date()) frame \(button.frame) hittable \(button.isHittable) count \(sb.buttons.matching(identifier: "Refresh departures").count)")
            if n % 2 == 1 { button.tap() } else { button.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.5)).tap() }
            usleep(700_000); snap("6-tap\(n)"); sleep(8); snap("7-tap\(n)")
            print("REQUESTS \(n) before \(before) after \(requests())")
            XCTAssertGreaterThan(requests(), before)
        }
    }
    func chooseModes() {
        sb.buttons["Refresh departures"].firstMatch.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: -2)).press(forDuration: 2)
        sleep(1); snap("8-menu")
        let edit = sb.buttons["Edit Widget"]
        XCTAssert(edit.waitForExistence(timeout: 5)); edit.tap(); sleep(10); snap("8-options")
        for name in ["Train", "Bus"] {
            let s = sb.switches[name].firstMatch
            print("SWITCH \(name) exists \(s.exists) value \(String(describing: s.value)) frame \(s.frame)")
            s.coordinate(withNormalizedOffset: .init(dx: 0.92, dy: 0.5)).tap(); sleep(2)
            print("SWITCH \(name) now \(String(describing: s.value))")
        }
        snap("8-options-off"); XCUIDevice.shared.press(.home); sleep(25); snap("9-two-modes")
    }
    func testWidget() {
        let app = XCUIApplication(bundleIdentifier: "pjsheehan.Poppy")
        XCUIDevice.shared.press(.home); sleep(2); XCUIDevice.shared.press(.home); sleep(2); app.launch(); allow(); sleep(12); snap("1-app")
        XCUIDevice.shared.press(.home); sleep(2)
                for (i, size) in [(1, "medium")] {
            sb.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.72)).press(forDuration: 2.5)
            sleep(1); snap("2-\(size)-jiggle")
            let menu = sb.buttons["Edit Home Screen"]
            if menu.exists { menu.tap(); sleep(2) }
            let edit = sb.buttons["Edit"]
            if edit.waitForExistence(timeout: 3) { edit.tap(); sleep(1); sb.buttons["Add Widget"].firstMatch.tap() }
            else if sb.buttons["Add Widget"].exists { sb.buttons["Add Widget"].firstMatch.tap() }
            else { snap("fail-\(size)"); XCUIDevice.shared.press(.home); continue }
            let search = sb.searchFields.firstMatch
            XCTAssert(search.waitForExistence(timeout: 10)); search.tap(); search.typeText("Poppy"); sleep(2); snap("3-\(size)-search")
            let cell = sb.collectionViews.cells.matching(NSPredicate(format: "label CONTAINS 'Poppy'")).firstMatch
            if cell.waitForExistence(timeout: 12) { cell.tap() } else { print("GALLERY empty"); XCUIDevice.shared.press(.home); sleep(20); continueAfterFailure = false; XCTFail("gallery") }
            sleep(3)
            for _ in 0..<i { sb.swipeLeft(); sleep(1) }
            snap("4-\(size)-gallery")
            sb.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch.tap(); sleep(2)
            allow()
            if sb.buttons["Done"].exists { sb.buttons["Done"].tap() }
            allow(); sleep(15); snap("5-\(size)-home")
            try? sb.debugDescription.write(toFile: "/tmp/shots/tree-\(size).txt", atomically: true, encoding: .utf8)
        }
        chooseModes()
    }
}
