import XCTest
import MediaPlayer
import AVFoundation
import SwiftData
@testable import SongCheckpoints

final class PlaybackTests: XCTestCase {
    @MainActor
    func testShortcutSessionGateAndAllThreeActions() async throws {
        let service = PlayerService.shared
        service.stopSession()
        do {
            _ = try await NextCheckpointIntent().perform()
            XCTFail("A shortcut with no active track must explain how to start")
        } catch {
            XCTAssertFalse(error.localizedDescription.isEmpty)
        }
        service.playDemo()
        defer { service.stopSession() }
        try await eventually("start for shortcuts") { service.isPlaying }
        service.togglePlayPause()
        _ = try await NextCheckpointIntent().perform()
        _ = try await NextCheckpointIntent().perform()
        try await eventually("second cue via shortcut") {
            abs(service.direct.currentTime().seconds - 32) < 0.04
        }
        _ = try await PreviousCheckpointIntent().perform()
        try await eventually("first cue via shortcut") {
            abs(service.direct.currentTime().seconds - 16) < 0.04
        }
        service.scrub(to: 7.3)
        _ = try await DropCheckpointIntent().perform()
        let added = try XCTUnwrap(service.checkpointRecords.first { abs($0.time - 7) < 0.02 })
        CheckpointStore.delete(added)
        service.reloadCheckpoints()
        XCTAssertEqual(service.checkpointTimes, [16, 32, 48, 64])
    }

    @MainActor
    private func eventually(_ label: String, timeout: Double = 12, _ condition: () -> Bool,
                            file: StaticString = #filePath, line: UInt = #line) async throws {
        let start = Date()
        while !condition() {
            guard Date().timeIntervalSince(start) < timeout else {
                XCTFail("Timed out waiting for \(label). \(PlayerService.shared.lastAction)",
                        file: file, line: line)
                return
            }
            try await Task.sleep(for: .milliseconds(80))
        }
    }

    @MainActor
    func testAudioAdvancesAndRemoteCommandsSeekTheRealPlayer() async throws {
        let service = PlayerService.shared
        service.ensureStarted()
        service.playDemo()
        defer { service.stopSession() }
        try await eventually("actual audio") {
            service.position > 0.12 && service.isPlaying && service.duration > 79
        }
        XCTAssertEqual(service.checkpointTimes, [16, 32, 48, 64])
        XCTAssertTrue(MPRemoteCommandCenter.shared().nextTrackCommand.isEnabled)
        XCTAssertTrue(MPRemoteCommandCenter.shared().previousTrackCommand.isEnabled)
        let info = try XCTUnwrap(MPNowPlayingInfoCenter.default().nowPlayingInfo)
        XCTAssertEqual(info[MPMediaItemPropertyTitle] as? String, "Signal Run")
        XCTAssertNotNil(info[MPMediaItemPropertyArtwork] as? MPMediaItemArtwork)
        XCTAssertEqual(info[MPNowPlayingInfoPropertyPlaybackRate] as? Double, 1)
        let center = MPRemoteCommandCenter.shared()
        let next = try XCTUnwrap(service.remote.handler(for: center.nextTrackCommand))
        let previous = try XCTUnwrap(service.remote.handler(for: center.previousTrackCommand))
        let pause = try XCTUnwrap(service.remote.handler(for: center.pauseCommand))
        let play = try XCTUnwrap(service.remote.handler(for: center.playCommand))
        let send = try XCTUnwrap(service.remote.dispatch)
        // Next/Previous carry no payload. Exercise the exact callbacks added
        // to Apple's command objects, including dispatch from a non-UI thread.
        let handled = await Task.detached {
            next(nil) == .success && next(nil) == .success
        }.value
        XCTAssertTrue(handled)
        try await eventually("second cue") {
            (31.98..<35).contains(service.direct.currentTime().seconds)
        }
        XCTAssertEqual(pause(nil), .success)
        try await eventually("pause") { !service.isPlaying && service.direct.rate == 0 }
        XCTAssertEqual(previous(nil), .success)
        try await eventually("previous while paused") {
            abs(service.direct.currentTime().seconds - 16) < 0.05
        }
        XCTAssertFalse(service.isPlaying)
        send(.scrub(46.5))
        try await eventually("lock screen scrub") {
            abs(service.direct.currentTime().seconds - 46.5) < 0.05
        }
        XCTAssertEqual(play(nil), .success)
        try await eventually("resume") { service.direct.currentTime().seconds > 46.7 }
        XCTAssertTrue(DiagnosticsLog.shared.entries.contains { $0.category == "REMOTE" })
        service.stopSession()
        XCTAssertNil(service.remote.handler(for: center.nextTrackCommand))
        _ = play(nil)
        try await Task.sleep(for: .milliseconds(180))
        XCTAssertNil(service.direct.currentItem)
        XCTAssertNil(MPNowPlayingInfoCenter.default().nowPlayingInfo)
        XCTAssertFalse(service.isPlaying)
    }

    @MainActor
    func testImportDedupeSaveReloadAndNaturalEnd() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let source = try XCTUnwrap(Bundle.main.url(forResource: "SignalRun", withExtension: "m4a"))
        let store = AudioFiles(directory: folder)
        let first = try await store.importFile(source)
        let again = try await store.importFile(source)
        XCTAssertEqual(first.key, again.key)
        XCTAssertEqual(try store.songs().count, 1)
        XCTAssertTrue(FileManager.default.fileExists(atPath: first.url.path))
        XCTAssertNotEqual(first.url, source)
        let service = PlayerService.shared
        service.play(songs: [.file(first), .demo])
        defer { service.stopSession() }
        try await eventually("imported audio") { service.isPlaying && service.position > 0 }
        service.scrub(to: 24)
        try await eventually("scrubbed") { abs(service.direct.currentTime().seconds - 24) < 0.5 }
        let saved = try XCTUnwrap(service.dropCheckpoint(source: .app))
        XCTAssertEqual(saved.time, 23.7, accuracy: 0.6)
        saved.label = "Import test"
        CheckpointStore.save()
        let secondContext = ModelContext(Persistence.container)
        let persisted = try secondContext.fetch(FetchDescriptor<TrackRecord>()).first { $0.key == first.key }
        XCTAssertEqual(persisted?.checkpoints?.first?.label, "Import test")
        CheckpointStore.delete(saved)
        service.reloadCheckpoints()
        XCTAssertTrue(service.checkpointTimes.isEmpty)
        service.scrub(to: 79.3)
        try await eventually("second track") {
            service.sessionIndex == 1 && service.isPlaying && service.position < 5
        }
        service.stopSession()
        try store.remove(first)
        XCTAssertTrue(try store.songs().isEmpty)
        XCTAssertTrue(FileManager.default.fileExists(atPath: source.path))
    }

    @MainActor
    func testPausedScrubDoesNotInventElapsedPlayback() async throws {
        let service = PlayerService.shared
        service.playDemo()
        defer { service.stopSession() }
        try await eventually("play") { service.isPlaying }
        service.togglePlayPause()
        service.scrub(to: 15.50)
        try await Task.sleep(for: .milliseconds(650))
        XCTAssertEqual(service.direct.currentTime().seconds, 15.5, accuracy: 0.03)
        service.nextCheckpoint(source: .app)
        try await eventually("first cue after paused scrub", timeout: 2) {
            abs(service.direct.currentTime().seconds - 16) < 0.04
        }
    }

    @MainActor
    func testLoopAndAudioInterruption() async throws {
        let service = PlayerService.shared
        service.playDemo()
        defer { service.stopSession() }
        try await eventually("play") { service.isPlaying }
        service.scrub(to: 79.1)
        try await eventually("cue near end") { service.direct.currentTime().seconds > 79 }
        try await eventually("test track repeats without tapping") {
            service.position < 4 && service.position > 0.2 && service.direct.rate > 0
        }
        let center = NotificationCenter.default
        center.post(name: AVAudioSession.interruptionNotification, object: nil,
                    userInfo: [AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.began.rawValue])
        try await eventually("interrupted") { !service.isPlaying }
        center.post(name: AVAudioSession.interruptionNotification, object: nil,
                    userInfo: [AVAudioSessionInterruptionTypeKey: AVAudioSession.InterruptionType.ended.rawValue,
                               AVAudioSessionInterruptionOptionKey: AVAudioSession.InterruptionOptions.shouldResume.rawValue])
        try await eventually("resumed") { service.isPlaying && service.direct.rate > 0 }
        center.post(name: AVAudioSession.routeChangeNotification, object: nil,
                    userInfo: [AVAudioSessionRouteChangeReasonKey: AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue])
        try await eventually("pause after disconnection") { !service.isPlaying && service.direct.rate == 0 }
    }

    func testRejectsBadAudioAndLeavesNoBrokenRows() async throws {
        let fm = FileManager.default
        let temp = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: temp) }
        let source = temp.appendingPathComponent("broken.m4a")
        try Data("invalid audio".utf8).write(to: source)
        let store = AudioFiles(directory: temp.appendingPathComponent("music"))
        do {
            _ = try await store.importFile(source)
            XCTFail("Should reject unreadable audio")
        } catch {
            XCTAssertTrue(try store.songs().isEmpty)
            XCTAssertTrue(fm.fileExists(atPath: source.path))
        }
    }
}
