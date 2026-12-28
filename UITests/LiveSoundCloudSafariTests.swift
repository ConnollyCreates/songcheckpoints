#if targetEnvironment(simulator)
import XCTest

/// Opt in with SC_LIVE_TEST=1. Exercise the same unmodified static page in
/// Mobile Safari, with a fresh browser profile and a public NASA recording.
final class LiveSoundCloudSafariTests: XCTestCase {
    /// Exercise the same picker as the public pilot. There is no test-only
    /// browser route, injected audio, or synthetic profile in this test.
    @MainActor
    func testChoosePublicPlaylistsAndReopenAMarkInSafari() throws {
        continueAfterFailure = false
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        safari.open(try XCTUnwrap(URL(string: "http://127.0.0.1:48227/friends/")))
        defer { safari.terminate() }
        let web = safari.webViews.firstMatch
        func button(_ name: String) -> XCUIElement { web.buttons[name].firstMatch }
        func tap(_ item: XCUIElement, _ purpose: String, timeout: TimeInterval = 25) {
            guard item.waitForExistence(timeout: timeout) else {
                print(safari.debugDescription)
                return XCTFail("No control for \(purpose)")
            }
            item.tap()
        }
        func capture(_ name: String) {
            let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            shot.name = name
            shot.lifetime = .keepAlways
            add(shot)
        }
        let profile = button("Choose from a profile")
        for _ in 0..<3 {
            if profile.waitForExistence(timeout: 7) { break }
            let welcome = safari.buttons.matching(
                NSPredicate(format: "label IN {'Continue','Not Now','No Thanks'}")
            ).firstMatch
            if welcome.exists && welcome.isHittable { welcome.tap() }
        }
        dismissSafariTip(safari, web: web)
        tap(profile, "open SoundCloud profile")
        let select = button("Select all")
        if !select.waitForExistence(timeout: 8), profile.exists && profile.isHittable && profile.isEnabled {
            dismissSafariTip(safari, web: web)
            profile.tap()
        }
        tap(select, "select only playlists", timeout: 35)
        let both = button("Import 2 playlists")
        XCTAssertTrue(both.waitForExistence(timeout: 12))
        capture("Safari · real SoundCloud playlist picker")
        tap(both, "import both playlists")
        let apollo = web.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] 'Apollo Sounds'")).firstMatch
        tap(apollo, "open Apollo Sounds")
        let drop = button("Drop checkpoint")
        tap(drop, "mark the current recording", timeout: 40)
        let personal = web.descendants(matching: .any).matching(NSPredicate(format: "label == 'My checkpoints'")).firstMatch
        guard personal.waitForExistence(timeout: 16) else {
            print(safari.debugDescription)
            return XCTFail("The widget did not confirm the new mark")
        }
        let edit = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Edit Checkpoint'")).firstMatch
        XCTAssertTrue(edit.waitForExistence(timeout: 25))
        let quickEdit = button("Edit saved checkpoint at 0:00.0")
        guard quickEdit.waitForExistence(timeout: 45) else {
            print(safari.debugDescription)
            return XCTFail("Expected an Edit action beside the saved timestamp")
        }
        XCTAssertTrue(quickEdit.isHittable, "Editing the last drop must not require a scroll")
        capture("Safari · edit beside the saved time")
        quickEdit.tap()
        // Accessibility snapshots on a busy hosted simulator can pause for
        // more than 25 seconds while a web dialog opens or closes.
        tap(button("+1s"), "nudge my checkpoint one second", timeout: 75)
        tap(button("Save"), "save the edited time", timeout: 55)
        let playSaved = button("Play Checkpoint 1 at 0:01.0")
        XCTAssertTrue(playSaved.waitForExistence(timeout: 12))
        capture("Safari · my mark with Apollo field notes")
        tap(button("Playlists"), "return to the playlist library")
        tap(apollo, "reopen Apollo Sounds")
        // Safari exposes aria-pressed buttons as switches on iOS 26.
        // Match the exact accessible title across both representations.
        let marked = web.descendants(matching: .any).matching(
            NSPredicate(format: "label == 'Checkpoints · 4'")
        ).firstMatch
        tap(marked, "show the saved checkpoint on the first recording", timeout: 40)
        XCTAssertTrue(personal.waitForExistence(timeout: 15))
        XCTAssertTrue(edit.waitForExistence(timeout: 15))
        XCTAssertTrue(playSaved.waitForExistence(timeout: 12))
        // Safari sometimes places the first row behind the bottom toolbar.
        // Use an ordinary swipe in the gutter so the saved row is in view.
        if playSaved.frame.maxY > safari.frame.height - 98 || !playSaved.isHittable {
            let from = safari.coordinate(withNormalizedOffset: CGVector(dx: 0.035, dy: 0.76))
            let to = safari.coordinate(withNormalizedOffset: CGVector(dx: 0.035, dy: 0.47))
            from.press(forDuration: 0.08, thenDragTo: to)
        }
        capture("Safari · reopened personal checkpoint")
        tap(playSaved, "play from the saved one-second mark")
        verifyAdvance(in: safari, matching: "0:(0[2-9]|1[0-2])[.][0-9]")
        capture("Safari · playback from the reopened checkpoint")
        print("SOUNDCLOUD: Safari imported both sets, edited and reopened a personal mark and played past it")
    }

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
        verifyAdvance(in: safari, matching: "0:(09|1[0-8])[.][0-9]")
        capture("Safari SoundCloud playback")
        print("SOUNDCLOUD: Safari playhead advanced after tapping the 0:08 cue")
        let change = button("Library")
        XCTAssertTrue(change.waitForExistence(timeout: 8))
        change.tap()
        XCTAssertTrue(sample.waitForExistence(timeout: 18))
    }

    @MainActor
    private func verifyAdvance(in safari: XCUIApplication, matching pattern: String) {
        let web = safari.webViews.firstMatch
        func capture(_ name: String) {
            let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            shot.name = name
            shot.lifetime = .keepAlways
            add(shot)
        }
        let advancing = web.staticTexts.matching(
            NSPredicate(format: "label MATCHES %@", pattern)
        ).firstMatch
        // The widget may show Pause while it buffers at a cue, then return
        // to Play several seconds later. A single check can miss that change.
        // Follow the visible prompt once and still require a later playhead.
        let listen = web.descendants(matching: .any).matching(
            NSPredicate(format: "label ==[c] 'Listen in browser'")
        ).firstMatch
        let play = web.buttons["Play"].firstMatch
        var progressed = advancing.waitForExistence(timeout: 6)
        if !progressed { capture("Safari SoundCloud first play") }
        var usedListen = false
        var usedPlay = false
        let deadline = Date().addingTimeInterval(48)
        while !progressed && Date() < deadline {
            if !usedListen && listen.exists && listen.isHittable {
                listen.tap()
                usedListen = true
                print("SOUNDCLOUD: Safari requested Listen in browser")
            } else if !usedPlay && play.exists && play.isEnabled && play.isHittable {
                play.tap()
                usedPlay = true
                print("SOUNDCLOUD: Safari required a second user gesture after the seek")
            }
            progressed = advancing.waitForExistence(timeout: 4)
        }
        guard progressed else {
            capture("Safari SoundCloud stalled")
            print(safari.debugDescription)
            return XCTFail("SoundCloud did not advance from the selected checkpoint in Safari.")
        }
    }
}
#endif
