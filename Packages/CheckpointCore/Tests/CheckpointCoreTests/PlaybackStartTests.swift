import XCTest
@testable import CheckpointCore

final class PlaybackStartTests: XCTestCase {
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
