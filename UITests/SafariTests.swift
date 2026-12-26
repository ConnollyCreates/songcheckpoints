#if targetEnvironment(simulator)
import XCTest

/// Open the unmodified site in the simulator's Safari application. The
/// loopback server has the same MIME and range behavior as static hosting.
/// All interactions use accessibility elements and real simulated taps.
final class SafariTests: XCTestCase {
    @MainActor
    func testTapToSeekAndPlayInSafari() throws {
        continueAfterFailure = false
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        let url = try XCTUnwrap(URL(string: "http://127.0.0.1:48227/"))
        safari.open(url)
        defer { safari.terminate() }
        let web = safari.webViews.firstMatch

        func evidence(_ name: String) {
            let item = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            item.name = name
            item.lifetime = .keepAlways
            add(item)
        }

        // Some fresh simulators show Safari's first-run information sheet.
        for _ in 0..<3 {
            if web.buttons["Next checkpoint"].firstMatch.waitForExistence(timeout: 6) { break }
            let welcome = safari.buttons.matching(
                NSPredicate(format: "label IN {'Continue', 'Not Now', 'No Thanks'}")
            ).firstMatch
            if welcome.exists && welcome.isHittable { welcome.tap() }
        }

        func tap(_ name: String, line: UInt = #line) throws {
            let button = web.buttons[name].firstMatch
            guard button.waitForExistence(timeout: 12) else {
                evidence("Safari missing \(name)")
                print(safari.debugDescription)
                XCTFail("Missing Safari button \(name)", line: line)
                return
            }
            button.tap()
        }

        func verifyJump(_ target: String, line: UInt = #line) {
            let label = NSPredicate(format: "label CONTAINS[c] 'Screen' AND label CONTAINS[c] %@", target)
            guard web.staticTexts.matching(label).firstMatch.waitForExistence(timeout: 8) else {
                evidence("Safari missed \(target)")
                print(safari.debugDescription)
                XCTFail("The onscreen jump did not reach \(target)", line: line)
                return
            }
        }

        XCTAssertTrue(web.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Play Drums'"))
            .firstMatch.waitForExistence(timeout: 40))
        // A fresh Safari profile presents a one-time "View Bookmarks,
        // Share Menu, and Open Tabs" tip that consumes the first outside tap.
        // Dismiss it on the inert title without touching a playback control.
        let title = web.staticTexts["Signal Run"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 12))
        let tip = safari.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'View Bookmarks'")).firstMatch
        _ = tip.waitForExistence(timeout: 4)
        title.tap()
        if tip.exists {
            let dismissed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: tip)
            XCTAssertEqual(XCTWaiter.wait(for: [dismissed], timeout: 10), .completed)
        }
        evidence("Safari player")
        try tap("Next checkpoint")
        verifyJump("Drums")
        try tap("Next checkpoint")
        verifyJump("Marimba")
        try tap("Previous checkpoint")
        verifyJump("Drums")
        try tap("Play")
        let pause = web.buttons["Pause"].firstMatch
        XCTAssertTrue(pause.waitForExistence(timeout: 15))
        // A cue label alone is not proof of a successful seek. Read the
        // moving playhead after a real tap has started media playback.
        let advances = NSPredicate(format: "label MATCHES '0:(1[7-9]|2[0-9])[.][0-9]'")
        if !web.staticTexts.matching(advances).firstMatch.waitForExistence(timeout: 14) {
            evidence("Safari playhead stalled")
            print(safari.debugDescription)
            XCTFail("Safari did not play audio from the selected cue")
        }
        evidence("Safari playback")
        pause.tap()
        XCTAssertTrue(web.buttons["Play"].firstMatch.waitForExistence(timeout: 10))
        try tap("Library")
        XCTAssertTrue(web.buttons["Close library"].firstMatch.waitForExistence(timeout: 15))
        XCTAssertTrue(web.buttons["Choose Signal Run"].firstMatch.waitForExistence(timeout: 10))
        evidence("Safari Files")
    }
}
#endif
