import XCTest

extension XCUIElement {
    /// The simulator can spend a full timeout fetching a single accessibility
    /// snapshot. Check the resolved value before declaring a missing state.
    @MainActor
    func expectControlValue(_ expected: String, timeout: TimeInterval,
                            file: StaticString = #filePath, line: UInt = #line) {
        let condition = NSPredicate(format: "value == %@", expected)
        let expectation = XCTNSPredicateExpectation(predicate: condition, object: self)
        let result = XCTWaiter.wait(for: [expectation], timeout: timeout)
        if result == .timedOut {
            let resolved = value as? String
            print("Delayed accessibility snapshot after \(timeout)s. Expected \(expected), got \(resolved ?? "none").")
            XCTAssertEqual(resolved, expected, file: file, line: line)
        } else {
            XCTAssertEqual(result, .completed, file: file, line: line)
        }
    }
}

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
        XCTAssertTrue(button.waitForExistence(timeout: 20), "Missing \(identifier)", file: file, line: line)
        button.tap()
    }

    @MainActor
    private func expect(_ identifier: String, value: String,
                        file: StaticString = #filePath, line: UInt = #line) {
        let control = app.buttons[identifier].firstMatch
        let timeout: TimeInterval = identifier == "playPause" && value == "Playing" ? 50 : 20
        control.expectControlValue(value, timeout: timeout, file: file, line: line)
    }

    @MainActor
    private func pauseAndRewindDemo() {
        tap("playPause")
        expect("playPause", value: "Paused")
        // A busy runner can deliver Pause after one or more cues. Navigate
        // back through the four real checkpoints and verify the origin.
        let position = app.buttons["jumpForward"].firstMatch
        for _ in 0..<5 {
            tap("jumpBack")
            if position.value as? String == "0:00" { break }
        }
        expect("jumpForward", value: "0:00")
    }

    @MainActor
    func testPlayWithoutPermissionAndJumpInBothDirections() throws {
        capture("Library")
        tap("wheelTest")
        expect("playPause", value: "Playing")
        capture("Playing")
        pauseAndRewindDemo()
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
    func testLargeControlsKeepTheSameSession() throws {
        tap("wheelTest")
        expect("playPause", value: "Playing")
        pauseAndRewindDemo()
        tap("Large controls")
        XCTAssertTrue(app.buttons["Done"].firstMatch.waitForExistence(timeout: 16))
        tap("jumpForward")
        expect("jumpForward", value: "0:16")
        tap("jumpForward")
        expect("jumpForward", value: "0:32")
        tap("jumpBack")
        expect("jumpForward", value: "0:16")
        capture("Large controls")
        tap("playPause")
        expect("playPause", value: "Playing")
        tap("Done")
        XCTAssertTrue(app.buttons["drop"].firstMatch.waitForExistence(timeout: 12))
        expect("playPause", value: "Playing")
    }

    @MainActor
    func testSystemNowPlayingNext() throws {
        tap("wheelTest")
        expect("playPause", value: "Playing")
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let systemNext = springboard.buttons.matching(
            NSPredicate(format: "label ==[c] 'Next' OR label ==[c] 'Next Track' OR identifier CONTAINS[c] 'NextTrack' OR identifier ==[c] 'NextButton'")
        ).firstMatch
        // Control Center on a clean simulator can be entirely empty. Pull down
        // the lock-screen style Notification Center to reach Now Playing.
        func pull(_ x: CGFloat) {
            let edge = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.002))
            edge.press(forDuration: 0.08, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.82)))
        }
        func snapshot(_ name: String) {
            let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            shot.name = name
            shot.lifetime = .keepAlways
            add(shot)
        }
        pull(0.12)
        if !systemNext.waitForExistence(timeout: 5) {
            snapshot("Notification Center")
            let label = NSPredicate(format: "label CONTAINS[c] 'Signal Run' OR label CONTAINS[c] 'Now Playing' OR label CONTAINS[c] 'Not Playing'")
            let media = springboard.descendants(matching: .any).matching(label)
            let hasLockPlayer = media.firstMatch.exists
            XCUIDevice.shared.press(.home)
            app.activate()
            pull(0.94)
            if !systemNext.waitForExistence(timeout: 5) {
                snapshot("Control Center")
                #if targetEnvironment(simulator)
                let configure = springboard.buttons["Add Controls"]
                if !hasLockPlayer && configure.exists && !media.firstMatch.exists {
                    // Stock simulator images can have no Now Playing module
                    // even in the gallery. Report that as unavailable, never
                    // as a successful system event. A real device must pass.
                    configure.tap()
                    let add = springboard.buttons["Add a Control"].firstMatch
                    if add.waitForExistence(timeout: 5) {
                        add.tap()
                        let search = springboard.searchFields.firstMatch
                        if search.waitForExistence(timeout: 6) {
                            search.tap()
                            search.typeText("Now Playing")
                            let choices = springboard.icons.matching(label)
                            let available = choices.firstMatch.waitForExistence(timeout: 5)
                            snapshot("Media controls available")
                            if !available && !springboard.buttons.matching(label).firstMatch.exists {
                                print(springboard.debugDescription)
                                XCUIDevice.shared.press(.home)
                                throw XCTSkip("This simulator has no Now Playing control in either system panel or its controls gallery. Test on iPhone.")
                            }
                        }
                    }
                }
                #endif
                print(springboard.debugDescription)
                XCUIDevice.shared.press(.home)
                XCTFail("A system panel did not provide Next for Signal Run")
                return
            }
        }
        snapshot("System player")
        systemNext.tap()
        snapshot("After system Next")
        XCUIDevice.shared.press(.home)
        app.activate()
        let result = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'remote' AND label CONTAINS[c] 'Next'"))
        XCTAssertTrue(result.firstMatch.waitForExistence(timeout: 8))
        capture("Remote jump")
    }

    @MainActor
    func testDropEditRelaunchAndDelete() throws {
        tap("wheelTest")
        expect("playPause", value: "Playing")
        pauseAndRewindDemo()
        func firstEditButton(_ label: String) -> XCUIElement {
            app.buttons.matching(NSPredicate(format: "identifier == 'editPoint0' AND label == %@", label)).firstMatch
        }
        XCTAssertTrue(firstEditButton("Edit Drums").waitForExistence(timeout: 10))
        tap("drop")
        let added = firstEditButton("Edit checkpoint 1")
        XCTAssertTrue(added.waitForExistence(timeout: 10))
        added.tap()
        let label = app.textFields["checkpointLabel"]
        XCTAssertTrue(label.waitForExistence(timeout: 5))
        label.tap()
        label.typeText("My saved cue")
        label.expectControlValue("My saved cue", timeout: 10)
        tap("Done")
        // Kill immediately. A save deferred until sheet dismissal can lose edits.
        app.terminate()
        app.launch()
        tap("wheelTest")
        let saved = firstEditButton("Edit My saved cue")
        XCTAssertTrue(saved.waitForExistence(timeout: 15))
        saved.tap()
        tap("Delete Checkpoint")
        XCTAssertTrue(firstEditButton("Edit Drums").waitForExistence(timeout: 15))
        XCTAssertFalse(saved.exists)
    }
}
