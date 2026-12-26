import XCTest

final class WheelTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
    }

    private func capture(_ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }

    private func tap(_ identifier: String, file: StaticString = #filePath, line: UInt = #line) {
        let button = app.buttons[identifier].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 8), "Missing \(identifier)", file: file, line: line)
        button.tap()
    }

    private func expect(_ identifier: String, value: String,
                        file: StaticString = #filePath, line: UInt = #line) {
        let control = app.buttons[identifier].firstMatch
        let condition = NSPredicate(format: "value == %@", value)
        let wait = XCTNSPredicateExpectation(predicate: condition, object: control)
        XCTAssertEqual(XCTWaiter.wait(for: [wait], timeout: 8), .completed,
                       "Expected \(identifier) = \(value), got \(String(describing: control.value))",
                       file: file, line: line)
    }

    @MainActor
    func testPlayWithoutPermissionAndJumpInBothDirections() throws {
        capture("Library")
        tap("wheelTest")
        expect("playPause", value: "Playing")
        capture("Playing")
        tap("playPause")
        expect("playPause", value: "Paused")
        tap("jumpForward")
        expect("jumpForward", value: "0:16")
        tap("jumpForward")
        expect("jumpForward", value: "0:32")
        tap("jumpBack")
        expect("jumpForward", value: "0:16")
        tap("playPause")
        expect("playPause", value: "Playing")
        capture("Jumped")
    }

    @MainActor
    func testControlCenterNext() throws {
        tap("wheelTest")
        expect("playPause", value: "Playing")
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: 0.005))
        edge.press(forDuration: 0.08, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: 0.65)))
        let systemNext = springboard.buttons.matching(
            NSPredicate(format: "label CONTAINS[c] 'Next' OR identifier CONTAINS[c] 'NextTrack'")
        ).firstMatch
        let exists = systemNext.waitForExistence(timeout: 6)
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "Control Center"
        shot.lifetime = .keepAlways
        add(shot)
        if !exists {
            print(springboard.debugDescription)
            XCTFail("No Next button in Control Center")
            return
        }
        systemNext.tap()
        XCUIDevice.shared.press(.home)
        app.activate()
        let result = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'remote' AND label CONTAINS[c] 'Next'"))
        XCTAssertTrue(result.firstMatch.waitForExistence(timeout: 8))
        capture("After Control Center")
    }

    @MainActor
    func testDropEditRelaunchAndDelete() throws {
        tap("wheelTest")
        expect("playPause", value: "Playing")
        tap("playPause")
        expect("playPause", value: "Paused")
        tap("drop")
        tap("editPoint0")
        let label = app.textFields["checkpointLabel"]
        XCTAssertTrue(label.waitForExistence(timeout: 5))
        label.tap()
        label.typeText("My saved cue")
        tap("Done")
        app.terminate()
        app.launch()
        tap("wheelTest")
        let saved = app.buttons["editPoint0"].firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 5))
        XCTAssertTrue(saved.label.contains("My saved cue"))
        saved.tap()
        tap("Delete Checkpoint")
        XCTAssertTrue(app.buttons["jumpForward"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["editPoint0"].firstMatch.label.contains("My saved cue"))
    }
}
