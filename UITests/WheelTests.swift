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
