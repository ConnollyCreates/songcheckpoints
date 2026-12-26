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
        let load = web.buttons["Open in player"].firstMatch
        XCTAssertTrue(load.waitForExistence(timeout: 65))
        XCTAssertTrue(web.buttons["Try the NASA launch"].firstMatch.exists)
        XCTAssertTrue(web.buttons["Try the Apollo playlist"].firstMatch.exists)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "SoundCloud entry"
        shot.lifetime = .keepAlways
        add(shot)
        load.tap()
        let invalid = web.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'Paste one public'")).firstMatch
        XCTAssertTrue(invalid.waitForExistence(timeout: 12))
        web.links["Checkpoints"].firstMatch.tap()
        XCTAssertTrue(button.waitForExistence(timeout: 25))
        XCTAssertFalse(web.exists)
    }
}
