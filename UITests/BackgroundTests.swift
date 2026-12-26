import XCTest

/// Opt in with SC_LONG_TEST=1. The simulator can check home-screen
/// backgrounding, but cannot establish what a physical lock or car does.
final class BackgroundTests: XCTestCase {
    @MainActor
    func testTenMinutesOfBackgroundAudio() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let wheel = app.buttons["wheelTest"].firstMatch
        XCTAssertTrue(wheel.waitForExistence(timeout: 20))
        wheel.tap()
        let toggle = app.buttons["playPause"].firstMatch
        let playing = NSPredicate(format: "value == 'Playing'")
        let active = XCTNSPredicateExpectation(predicate: playing, object: toggle)
        XCTAssertEqual(XCTWaiter.wait(for: [active], timeout: 50), .completed)

        func position() throws -> Double {
            let label = try XCTUnwrap(app.buttons["jumpForward"].firstMatch.value as? String)
            let parts = label.split(separator: ":").compactMap { Double($0) }
            guard parts.count == 2 else {
                XCTFail("Unexpected playhead \(label)")
                return 0
            }
            return parts[0] * 60 + parts[1]
        }

        let start = try position()
        let uptime = ProcessInfo.processInfo.systemUptime
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 20))
        // Leave the app entirely alone across seven natural 80-second loops.
        let interval = XCTestExpectation(description: "Ten minutes elapsed")
        DispatchQueue.global().asyncAfter(deadline: .now() + 605) { interval.fulfill() }
        XCTAssertEqual(XCTWaiter.wait(for: [interval], timeout: 630), .completed)
        XCTAssertEqual(app.state, .runningBackground)
        app.activate()
        XCTAssertTrue(toggle.waitForExistence(timeout: 20))
        XCTAssertEqual(toggle.value as? String, "Playing")
        let finish = try position()
        let elapsed = ProcessInfo.processInfo.systemUptime - uptime
        let expected = (start + elapsed).truncatingRemainder(dividingBy: 80)
        let difference = abs(finish - expected)
        print("SOAK: \(elapsed) seconds elapsed, playhead \(start) → \(finish), expected \(expected)")
        XCTAssertGreaterThanOrEqual(elapsed, 600)
        XCTAssertLessThan(min(difference, 80 - difference), 9)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "After ten minutes"
        shot.lifetime = .keepAlways
        add(shot)
        toggle.tap()
        app.buttons["jumpForward"].firstMatch.tap()
        let jump = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Next' AND label CONTAINS[c] 'screen'"))
        // After the final cue the demo intentionally wraps to its start.
        let restarted = app.staticTexts["Back to the start"]
        XCTAssertTrue(jump.firstMatch.waitForExistence(timeout: 10) || restarted.exists)
    }
}
