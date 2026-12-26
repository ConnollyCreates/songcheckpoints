import XCTest
@testable import CheckpointCore

final class PlaybackStartTests: XCTestCase {
    func testReadyItemWinsEvenIfRunLoopWasDelayed() {
        XCTAssertFalse(PlaybackStart.timedOut(after: 70, ready: true, hasMusicFallback: false))
        XCTAssertFalse(PlaybackStart.timedOut(after: 15, ready: true, hasMusicFallback: true))
    }

    func testOfflineStartupAllowsForColdMediaServices() {
        XCTAssertFalse(PlaybackStart.timedOut(after: 20, ready: false, hasMusicFallback: false))
        XCTAssertTrue(PlaybackStart.timedOut(after: 46, ready: false, hasMusicFallback: false))
        XCTAssertTrue(PlaybackStart.timedOut(after: 13, ready: false, hasMusicFallback: true))
    }

    func testOnlyTheCurrentRequestMayRetryOnce() {
        var gate = PlaybackStart()
        let stale = gate.begin()
        let current = gate.begin()
        XCTAssertFalse(gate.expire(stale))
        XCTAssertTrue(gate.expire(current))
        XCTAssertFalse(gate.expire(current))
    }

    func testPauseOrInterruptionCancelsTheTimer() {
        var gate = PlaybackStart()
        let first = gate.begin()
        gate.cancel()
        XCTAssertFalse(gate.expire(first))
    }

    func testStartedThenPausedByTheSystemDoesNotRestart() {
        var gate = PlaybackStart()
        let request = gate.begin()
        gate.observe(playing: true)
        gate.observe(playing: false)
        XCTAssertFalse(gate.expire(request))
    }

    func testDelayedPlaybackCanStillBeRetried() {
        var gate = PlaybackStart()
        let request = gate.begin()
        gate.observe(playing: false)
        XCTAssertTrue(gate.expire(request))
    }
}
