import XCTest
final class UI: XCTestCase {
  let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  func shot(_ n: String) {
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/\(n).png"))
  }
  func tap(_ names: [String], _ step: String) {
    for _ in 0..<10 {
      for n in names {
        let e = sb.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@ OR identifier CONTAINS[c] %@", n, n)).allElementsBoundByIndex.last { $0.exists && $0.isHittable }
        if let e { e.tap(); sleep(2); return }
      }
      sleep(1)
    }
    shot("fail-\(step)"); print("TREE \(step)\n" + sb.debugDescription); XCTFail(step)
  }
  func add(_ swipes: Int, _ name: String) {
    continueAfterFailure = false
    XCUIApplication().launch(); sleep(2)
    XCUIDevice.shared.press(.home); sleep(2)
    XCUIDevice.shared.press(.home); sleep(2)
    sb.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 2.5); sleep(1)
    tap(["Edit"], name + "-edit")
    tap(["Add Widget"], name + "-addmenu")
    let f = sb.searchFields.firstMatch
    if !f.waitForExistence(timeout: 15) { shot("fail-search"); print("TREE search\n" + sb.debugDescription); XCTFail("search") }
    f.tap(); f.typeText("Poppy"); sleep(3); shot(name + "-search")
    let r = sb.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Poppy'")).allElementsBoundByIndex.last { $0.isHittable && $0.elementType != .searchField }
    guard let r else { shot("fail-result"); print("TREE result\n" + sb.debugDescription); XCTFail("result"); return }
    r.tap(); sleep(3)
    for _ in 0..<swipes { sb.swipeLeft(); sleep(2) }
    shot(name + "-gallery")
    tap(["Add Widget"], name + "-add")
    sleep(3); shot(name + "-added")
    let done = sb.buttons["Done"]; if done.exists { done.tap() } else { XCUIDevice.shared.press(.home) }
    sleep(45); shot(name + "-final")
    print("TREE \(name)-final\n" + sb.debugDescription)
  }
  func testLarge() { add(2, "large") }
  func testXL() { add(3, "xl") }
}
