#if targetEnvironment(simulator)
import XCTest

/// The new-tab tip can arrive during navigation. On some iOS versions its
/// accessibility element survives an outside tap. Prefer its close button.
@MainActor
func dismissSafariTip(_ safari: XCUIApplication, web: XCUIElement) {
    let tip = safari.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'View Bookmarks'")).firstMatch
    _ = tip.waitForExistence(timeout: 4)
    for _ in 0..<3 {
        guard tip.exists else { break }
        let buttons = safari.buttons.matching(
            NSPredicate(format: "label IN[c] {'Close', 'Close Tip', 'Dismiss', 'Dismiss Tip'}")
        )
        if let close = buttons.allElementsBoundByIndex.first(where: {
            $0.isHittable && $0.frame.midY > safari.frame.height * 0.5 &&
                $0.frame.midX > safari.frame.width * 0.65
        }) {
            close.tap()
        } else {
            // The strip between the two header controls has no action.
            web.coordinate(withNormalizedOffset: CGVector(dx: 0.59, dy: 0.035)).tap()
        }
        let dismissed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: tip)
        _ = XCTWaiter.wait(for: [dismissed], timeout: 2)
    }
}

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
        let title = web.staticTexts["Signal Run"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 12))
        dismissSafariTip(safari, web: web)
        evidence("Safari player")
        try tap("Next checkpoint")
        // A late Safari tip may consume the first tap. Only repeat the tap
        // if the playhead is still at the start and no jump appeared.
        let jumped = web.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Screen'")).firstMatch
        if !jumped.waitForExistence(timeout: 4), web.staticTexts["0:00.0"].firstMatch.exists {
            dismissSafariTip(safari, web: web)
            try tap("Next checkpoint")
        }
        verifyJump("Drums")
        try tap("Next checkpoint")
        verifyJump("Marimba")
        try tap("Previous checkpoint")
        verifyJump("Drums")
        let tappedAt = ProcessInfo.processInfo.systemUptime
        try tap("Play")
        let pause = web.buttons["Pause"].firstMatch
        XCTAssertTrue(pause.waitForExistence(timeout: 15))
        // A cue label alone is not proof of a successful seek. Read the
        // moving playhead after a real tap has started media playback.
        // Check the actual slider, avoiding broad tree scans for a constantly
        // changing label. A slow runner previously missed the whole 17–29 s
        // sample window while audio continued to 1:17.
        let position = web.sliders["Playback position"].firstMatch
        let startsAtDrums = web.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Playing from 0:16.'")).firstMatch
        XCTAssertTrue(startsAtDrums.waitForExistence(timeout: 12))
        let advance = NSPredicate { object, _ in
            guard let control = object as? XCUIElement,
                  let value = control.value as? String else { return false }
            let fields = value.prefix { $0 != " " }.split(separator: ":")
            guard fields.count == 2, let minutes = Double(fields[0]), let seconds = Double(fields[1]) else { return false }
            let played = minutes * 60 + seconds - 16
            return played >= 0.5 && played <= ProcessInfo.processInfo.systemUptime - tappedAt + 2
        }
        let movement = XCTNSPredicateExpectation(predicate: advance, object: position)
        if XCTWaiter.wait(for: [movement], timeout: 22) != .completed {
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
