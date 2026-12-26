#if targetEnvironment(simulator)
import XCTest

/// Opt in with SC_LIVE_TEST=1. Exercise the same unmodified static page in
/// Mobile Safari, with a fresh browser profile and a public NASA recording.
final class LiveSoundCloudSafariTests: XCTestCase {
    @MainActor
    func testSoundCloudCueMovesThePlayheadInSafari() throws {
        continueAfterFailure = false
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        safari.open(try XCTUnwrap(URL(string: "http://127.0.0.1:48227/soundcloud.html")))
        defer { safari.terminate() }
        let web = safari.webViews.firstMatch
        func capture(_ name: String) {
            let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            shot.name = name
            shot.lifetime = .keepAlways
            add(shot)
        }
        func button(_ name: String) -> XCUIElement { web.buttons[name].firstMatch }
        let sample = button("Try the NASA launch")
        for _ in 0..<3 {
            if sample.waitForExistence(timeout: 8) { break }
            let welcome = safari.buttons.matching(
                NSPredicate(format: "label IN {'Continue', 'Not Now', 'No Thanks'}")
            ).firstMatch
            if welcome.exists && welcome.isHittable { welcome.tap() }
        }
        XCTAssertTrue(sample.waitForExistence(timeout: 30))
        dismissSafariTip(safari, web: web)
        sample.tap()
        let cue = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Play Launch at'")).firstMatch
        if !cue.waitForExistence(timeout: 8), sample.exists && sample.isEnabled {
            dismissSafariTip(safari, web: web)
            sample.tap()
        }
        guard cue.waitForExistence(timeout: 36) else {
            capture("Safari SoundCloud unavailable")
            print(safari.debugDescription)
            return XCTFail("No usable checkpoint in the public SoundCloud sample.")
        }
        capture("Safari SoundCloud ready")
        // A position of 8.0 alone could be an optimistic label. Insist on
        // seeing the actual progress value advance after selecting the row.
        cue.tap()
        let advancing = web.staticTexts.matching(
            NSPredicate(format: "label MATCHES '0:(09|1[0-8])[.][0-9]'")
        ).firstMatch
        if !advancing.waitForExistence(timeout: 10) {
            capture("Safari SoundCloud first play")
            let listen = web.descendants(matching: .any).matching(
                NSPredicate(format: "label ==[c] 'Listen in browser'")
            ).firstMatch
            if listen.exists && listen.isHittable {
                listen.tap()
            } else if button("Play").exists && button("Play").isHittable {
                button("Play").tap()
            }
            if !advancing.waitForExistence(timeout: 15) {
                capture("Safari SoundCloud stalled")
                print(safari.debugDescription)
                return XCTFail("SoundCloud did not advance from the 0:08 checkpoint in Safari.")
            }
        }
        capture("Safari SoundCloud playback")
        print("SOUNDCLOUD: Safari playhead advanced after tapping the 0:08 cue")
        let change = button("Change track")
        XCTAssertTrue(change.waitForExistence(timeout: 8))
        change.tap()
        XCTAssertTrue(sample.waitForExistence(timeout: 18))
    }
}
#endif
