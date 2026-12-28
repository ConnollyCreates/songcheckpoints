#if targetEnvironment(simulator)
import XCTest

/// Drive actual Safari. A time on the seek bar and a saved, editable mark
/// have to appear before this passes. No injected JavaScript or mock audio.
final class FriendsSafariTests: XCTestCase {
    @MainActor
    func testDemoMarkAndJumpInSafari() throws {
        continueAfterFailure = false
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        safari.open(try XCTUnwrap(URL(string: "http://127.0.0.1:48227/friends/")))
        defer { safari.terminate() }
        let web = safari.webViews.firstMatch
        let start = web.links["Play the originals"].firstMatch
        let drop = web.buttons["Drop checkpoint"].firstMatch
        for _ in 0..<3 {
            if start.waitForExistence(timeout: 6) { break }
            let welcome = safari.buttons.matching(
                NSPredicate(format: "label IN {'Continue','Not Now','No Thanks'}")
            ).firstMatch
            if welcome.exists && welcome.isHittable { welcome.tap() }
        }
        guard start.waitForExistence(timeout: 25) else {
            print(safari.debugDescription)
            return XCTFail("Safari did not load the playlist home page")
        }
        dismissSafariTip(safari, web: web)
        start.tap()
        if !drop.waitForExistence(timeout: 10), start.exists && start.isHittable {
            dismissSafariTip(safari, web: web)
            start.tap()
        }
        guard drop.waitForExistence(timeout: 25) else {
            print(safari.debugDescription)
            return XCTFail("Safari did not load the friends player")
        }
        dismissSafariTip(safari, web: web)
        let rail = web.sliders["Track position"].firstMatch
        let play = web.buttons["Play"].firstMatch
        let pause = web.buttons["Pause"].firstMatch
        XCTAssertTrue(play.waitForExistence(timeout: 15))
        XCTAssertTrue(rail.waitForExistence(timeout: 12))
        play.tap()
        if !pause.waitForExistence(timeout: 5), play.exists && play.isHittable {
            dismissSafariTip(safari, web: web)
            play.tap()
        }
        XCTAssertTrue(pause.waitForExistence(timeout: 15))
        func sample() -> Double {
            guard let value = rail.value as? String else { return -1 }
            let parts = value.prefix { $0 != " " }.split(separator: ":")
            guard parts.count == 2, let m = Double(parts[0]), let s = Double(parts[1]) else { return -1 }
            return m * 60 + s
        }
        let deadline = Date().addingTimeInterval(20)
        var position = sample()
        while position < 1.0 && Date() < deadline { position = sample() }
        guard position >= 1.0 else {
            print(safari.debugDescription)
            return XCTFail("Safari never advanced the demo")
        }
        pause.tap()
        XCTAssertTrue(play.waitForExistence(timeout: 12))
        let paused = sample()
        XCTAssertGreaterThanOrEqual(paused, position - 0.1)
        // A very slow runner may pause exactly on an existing mark. Seek a
        // moment past it before saving, just like a listener would.
        if [8.0, 16, 32, 48, 56].contains(where: { abs(paused - 0.30 - $0) <= 0.35 }) {
            play.tap()
            XCTAssertTrue(pause.waitForExistence(timeout: 12))
            pause.tap()
        }
        drop.tap()
        guard web.buttons["Edit Moment 1"].firstMatch.waitForExistence(timeout: 15) else {
            print(safari.debugDescription)
            return XCTFail("A tappable mark was not saved")
        }
        let breakdown = web.buttons.matching(NSPredicate(
            format: "label CONTAINS[c] 'Breakdown' AND NOT (label BEGINSWITH 'Edit')"
        )).firstMatch
        XCTAssertTrue(breakdown.waitForExistence(timeout: 12))
        breakdown.tap()
        XCTAssertTrue(pause.waitForExistence(timeout: 15))
        let afterJump = sample()
        XCTAssertGreaterThan(afterJump, 32.0)
        print("FRIENDS: first playback \(position), paused \(paused), jumped to \(afterJump)")
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = "Friends Safari · real playback and personal mark"
        image.lifetime = .keepAlways
        add(image)
        pause.tap()
    }
}
#endif
