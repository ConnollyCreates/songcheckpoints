import XCTest

final class SoundCloudUITests: XCTestCase {
    @MainActor
    func testSoundCloudLinkEntryAndReturn() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let button = app.buttons["soundCloud"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 30))
        button.tap()
        let web = app.webViews.firstMatch
        let load = web.buttons["Find playlists"].firstMatch
        XCTAssertTrue(load.waitForExistence(timeout: 65))
        XCTAssertTrue(web.buttons["Choose from a profile"].firstMatch.waitForExistence(timeout: 15))
        XCTAssertFalse(web.links["Play the originals"].firstMatch.exists)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "SoundCloud entry"
        shot.lifetime = .keepAlways
        add(shot)
        load.tap()
        let invalid = web.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Enter a SoundCloud'")).firstMatch
        XCTAssertTrue(invalid.waitForExistence(timeout: 12))
        let library = web.links["Back to Library"].firstMatch
        XCTAssertTrue(library.waitForExistence(timeout: 20))
        library.tap()
        XCTAssertTrue(button.waitForExistence(timeout: 25))
        XCTAssertFalse(web.exists)
    }
}
