import XCTest

final class CompanionUITests: XCTestCase {
    @MainActor
    func testFollowMusicAndNotificationConsentAreIndependentOfDirectPlayback() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let follow = app.buttons["followMusic"].firstMatch
        XCTAssertTrue(follow.waitForExistence(timeout: 25))
        follow.tap()
        XCTAssertTrue(app.navigationBars["Follow Music"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["musicAccess"].exists || app.buttons["refreshMusic"].exists)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Follow Music"
        shot.lifetime = .keepAlways
        add(shot)
        app.buttons["closeFollow"].firstMatch.tap()
        app.tabBars.buttons["Settings"].firstMatch.tap()
        let reminder = app.switches["weeklyReminder"].firstMatch
        XCTAssertTrue(reminder.waitForExistence(timeout: 10))
        XCTAssertEqual(reminder.value as? String, "0")
        app.tabBars.buttons["Library"].firstMatch.tap()
        app.buttons["wheelTest"].firstMatch.tap()
        app.buttons["playPause"].firstMatch.expectControlValue("Playing", timeout: 40)
    }
}
