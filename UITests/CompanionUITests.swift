import XCTest

final class CompanionUITests: XCTestCase {
    @MainActor
    func testFollowMusicAndNotificationConsentAreIndependentOfDirectPlayback() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let follow = app.buttons["followMusic"].firstMatch
        XCTAssertTrue(follow.waitForExistence(timeout: 45))
        let canTap = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hittable == true"), object: follow)
        XCTAssertEqual(XCTWaiter.wait(for: [canTap], timeout: 35), .completed)
        follow.tap()
        let sheet = app.navigationBars["Follow Music"].firstMatch
        // A cold simulator sometimes drops the first tap while the Library
        // accessibility tree loads. Retry only if Library is still the top view.
        if !sheet.waitForExistence(timeout: 15),
           app.navigationBars["Library"].firstMatch.exists, follow.exists && follow.isHittable {
            follow.tap()
        }
        XCTAssertTrue(sheet.waitForExistence(timeout: 25))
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
        let library = app.tabBars.buttons["Library"].firstMatch
        XCTAssertTrue(library.waitForExistence(timeout: 25))
        library.tap()
        let original = app.buttons["wheelTest"].firstMatch
        // Wait for the tab transition and the accessibility tree to settle
        // before sending the tap. A visible tab alone is not a ready player.
        XCTAssertTrue(original.waitForExistence(timeout: 50))
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hittable == true"), object: original)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 25), .completed)
        original.tap()
        app.buttons["playPause"].firstMatch.expectControlValue("Playing", timeout: 40)
    }
}
