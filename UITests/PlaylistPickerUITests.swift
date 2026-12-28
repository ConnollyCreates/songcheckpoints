#if targetEnvironment(simulator)
import XCTest

final class PlaylistPickerUITests: XCTestCase {
    @MainActor
    func testSelectSeveralListsAndCancelChangesWithoutTouchingMusic() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-CheckpointPickerFixture"]
        app.launch()
        func tap(_ id: String) {
            let element = app.buttons[id].firstMatch
            XCTAssertTrue(element.waitForExistence(timeout: 35), id)
            element.tap()
        }

        tap("Choose lists")
        let done = app.buttons["savePlaylistSelection"].firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 20))
        XCTAssertFalse(done.isEnabled)
        XCTAssertFalse(app.buttons["choosePlaylist51"].exists)
        tap("choosePlaylist42")
        tap("choosePlaylist48")
        XCTAssertEqual(done.label, "Import 2 playlists")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Select Apple Music playlists · simulator fixture"
        shot.lifetime = .keepAlways
        add(shot)
        tap("savePlaylistSelection")
        XCTAssertTrue(app.staticTexts["Imported 2"].waitForExistence(timeout: 16))
        tap("Choose lists")
        tap("selectVisiblePlaylists")
        XCTAssertTrue(done.waitForExistence(timeout: 16))
        XCTAssertEqual(done.label, "Save selection · 3")
        tap("Cancel")
        XCTAssertTrue(app.staticTexts["Imported 2"].waitForExistence(timeout: 16))
        XCTAssertFalse(app.staticTexts["Night drive"].exists)
    }
}
#endif
