import XCTest

final class PlaylistLibraryUITests: XCTestCase {
    @MainActor
    func testReviewOneStarterPackThenJumpInIncludedFile() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()

        func tap(_ id: String) {
            let button = app.buttons[id].firstMatch
            XCTAssertTrue(button.waitForExistence(timeout: 25), "Missing \(id)")
            if !button.isHittable { app.swipeUp() }
            button.tap()
        }
        func capture(_ title: String) {
            let shot = XCTAttachment(screenshot: app.screenshot())
            shot.name = title
            shot.lifetime = .keepAlways
            add(shot)
        }

        tap("openPacks")
        tap("examplePack")
        let preview = app.staticTexts.matching(NSPredicate(format: "label CONTAINS '12 recordings' AND label CONTAINS '36 cues'")).firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 20))
        XCTAssertFalse(app.buttons["playPackFile"].exists)
        capture("Review starter pack")
        tap("acceptPack")
        tap("playPackFile")
        let pause = app.buttons["playPause"].firstMatch
        pause.expectControlValue("Playing", timeout: 50)
        tap("playPause")
        pause.expectControlValue("Paused", timeout: 20)
        let forward = app.buttons["jumpForward"].firstMatch
        for _ in 0..<5 {
            tap("jumpBack")
            if forward.value as? String == "0:00" { break }
        }
        forward.expectControlValue("0:00", timeout: 20)
        XCTAssertTrue(app.buttons["Keep my own copy"].firstMatch.waitForExistence(timeout: 12))
        tap("jumpForward")
        forward.expectControlValue("0:16", timeout: 20)
        tap("jumpForward")
        forward.expectControlValue("0:32", timeout: 20)
        capture("Matched pack at Marimba")
    }
}
