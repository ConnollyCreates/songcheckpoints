import XCTest
import CheckpointCore
import MediaPlayer
import AVFoundation
import SwiftData
@testable import SongCheckpoints

final class PlaybackTests: XCTestCase {
    @MainActor
    func testSharedPackFollowsExactFileAcrossQueueAndProtectsPersonalEdits() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let source = try XCTUnwrap(Bundle.main.url(forResource: "SignalRun", withExtension: "m4a"))
        let store = AudioFiles(directory: folder)
        let file = try await store.importFile(source)
        let shelf = RecordingShelf.shared
        let backup = shelf.snapshot
        let service = PlayerService.shared
        service.stopSession()
        let record = CheckpointStore.ensureTrack(for: .file(file))
        let personal = record.sortedCheckpoints
        guard personal.isEmpty else { return XCTFail("Unexpected state in the test sandbox") }
        defer {
            service.stopSession()
            for point in record.sortedCheckpoints { CheckpointStore.delete(point) }
            shelf.restore(backup)
        }
        let pack = try CheckpointPack(name: "Test listener", tracks: [
            .init(key: file.key, durationMs: 80000, points: [
                .init(time: 8, label: "Warm up"), .init(time: 24, label: "Kick")
            ])
        ])
        try shelf.add(pack)
        service.play(songs: [.file(file),.demo])
        try await eventually("approved file marks") { service.isPlaying && service.checkpointTimes == [8,24] }
        XCTAssertEqual(service.sharedFrom,"Test listener")
        XCTAssertTrue(record.sortedCheckpoints.isEmpty)
        service.nextCheckpoint(source: .app)
        try await eventually("jump on shared marks") { abs(service.direct.currentTime().seconds - 8) < 0.7 }
        service.hideShared()
        XCTAssertTrue(service.checkpointTimes.isEmpty)
        service.showShared()
        XCTAssertEqual(service.checkpointTimes,[8,24])
        service.keepShared()
        XCTAssertNil(service.sharedFrom)
        XCTAssertEqual(record.sortedCheckpoints.count,2)
        record.sortedCheckpoints[0].label = "My version"
        CheckpointStore.save()
        try shelf.add(pack)
        service.play(songs: [.demo,.file(file)], startAt: 1)
        try await eventually("personal version") { service.isPlaying && service.checkpointRecords.first?.label == "My version" }
        XCTAssertNil(service.sharedFrom)
        let outgoing = try RecordingShelf.export([record])
        XCTAssertEqual(outgoing.tracks.first?.points.first?.label,"My version")
        XCTAssertEqual(outgoing.tracks.first?.key,file.key)
    }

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
    private func eventually(_ label: String, timeout: Double = 15, _ condition: () -> Bool,
                            file: StaticString = #filePath, line: UInt = #line) async throws {
        let start = Date()
        while !condition() {
            guard Date().timeIntervalSince(start) < timeout else {
                let service = PlayerService.shared
                XCTFail("Timed out waiting for \(label). \(service.problem ?? service.lastAction)",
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
        try await eventually("actual audio", timeout: 50) {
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
    func testRemoteBurstsRevisitingTheSameTime() async throws {
        let service = PlayerService.shared
        service.playDemo()
        defer { service.stopSession() }
        try await eventually("start before rapid remote commands", timeout: 50) { service.isPlaying }
        service.togglePlayPause()
        service.scrub(to: 0)
        let center = MPRemoteCommandCenter.shared()
        let next = try XCTUnwrap(service.remote.handler(for: center.nextTrackCommand))
        let back = try XCTUnwrap(service.remote.handler(for: center.previousTrackCommand))
        // Revisit an intermediate time before a seek can finish. Verify the
        // actual AVPlayer position on every burst, including while paused.
        for group in 0..<30 {
            let forward = group.isMultiple(of: 2)
            let buttons = forward ? [next, next, back, next] : [back, next, back, back]
            for button in buttons { XCTAssertEqual(button(nil), .success) }
            let target = forward ? 32.0 : 0.0
            try await eventually("remote burst \(group + 1)") {
                service.remoteCount == 4 * (group + 1) &&
                abs(service.direct.currentTime().seconds - target) < 0.04
            }
            guard service.remoteCount == 4 * (group + 1),
                  abs(service.direct.currentTime().seconds - target) < 0.04 else { return }
            XCTAssertEqual(service.direct.rate, 0)
        }
        XCTAssertEqual(service.remoteCount, 120)
        let play = try XCTUnwrap(service.remote.handler(for: center.playCommand))
        XCTAssertEqual(play(nil), .success)
        try await eventually("audio advances after 120 presses") {
            service.isPlaying && (0.12..<5).contains(service.direct.currentTime().seconds)
        }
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
        // Verify the requested location while stationary. On a loaded simulator
        // more than 500 ms can elapse before the first poll after a running seek.
        service.togglePlayPause()
        try await eventually("pause imported audio") { !service.isPlaying && service.direct.rate == 0 }
        service.scrub(to: 24)
        try await eventually("scrubbed") { abs(service.direct.currentTime().seconds - 24) < 0.04 }
        let saved = try XCTUnwrap(service.dropCheckpoint(source: .app))
        XCTAssertEqual(saved.time, 23.7, accuracy: 0.04)
        saved.label = "Import test"
        CheckpointStore.save()
        let secondContext = ModelContext(Persistence.container)
        let persisted = try secondContext.fetch(FetchDescriptor<TrackRecord>()).first { $0.key == first.key }
        XCTAssertEqual(persisted?.checkpoints?.first?.label, "Import test")
        CheckpointStore.delete(saved)
        service.reloadCheckpoints()
        XCTAssertTrue(service.checkpointTimes.isEmpty)
        service.scrub(to: 79.3)
        try await eventually("near natural end") { abs(service.direct.currentTime().seconds - 79.3) < 0.04 }
        service.togglePlayPause()
        try await eventually("second track") {
            service.sessionIndex == 1 && service.isPlaying && service.position < 5
        }
        service.stopSession()
        try store.remove(first)
        XCTAssertTrue(try store.songs().isEmpty)
        XCTAssertTrue(FileManager.default.fileExists(atPath: source.path))
    }

    @MainActor
    func testRemoteOnMP3AndWAVAndReimportUnderNewName() async throws {
        let fm = FileManager.default
        let folder = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: folder) }
        let sample = try XCTUnwrap(Bundle(for: PlaybackTests.self)
            .url(forResource: "SignalSample", withExtension: "mp3"))
        let wav = folder.appendingPathComponent("SignalSample.wav")
        try makeWaveFile(from: sample, to: wav)
        let store = AudioFiles(directory: folder.appendingPathComponent("imports"))
        let first = try await store.importFile(sample)
        let second = try await store.importFile(wav)
        XCTAssertEqual(first.title, second.title)
        XCTAssertNotEqual(first.key, second.key)
        let service = PlayerService.shared
        service.play(songs: [.file(first), .file(second)])
        defer { service.stopSession() }
        try await eventually("MP3 playback") { service.isPlaying && service.position > 0.1 }
        service.togglePlayPause()
        for mark in [3.0, 6.0] {
            service.scrub(to: mark + 0.3)
            _ = try XCTUnwrap(service.dropCheckpoint(source: .app))
        }
        XCTAssertEqual(service.checkpointTimes, [3, 6])
        service.scrub(to: 0)
        let next = try XCTUnwrap(service.remote.handler(for: MPRemoteCommandCenter.shared().nextTrackCommand))
        XCTAssertEqual(next(nil), .success)
        try await eventually("MP3 jumped to 3") { abs(service.direct.currentTime().seconds - 3) < 0.12 }
        XCTAssertEqual(next(nil), .success)
        try await eventually("MP3 jumped to 6") { abs(service.direct.currentTime().seconds - 6) < 0.12 }
        service.skipSong(by: 1)
        try await eventually("WAV playback") {
            service.currentSong?.key == second.key && service.isPlaying && service.position > 0.1
        }
        XCTAssertTrue(service.checkpointTimes.isEmpty)
        _ = next(nil) // an old MP3 command must never jump the new WAV
        try await Task.sleep(for: .milliseconds(220))
        XCTAssertTrue(service.isPlaying)
        XCTAssertEqual(service.remoteCount, 2)
        service.stopSession()
        try store.remove(first)
        let renamed = folder.appendingPathComponent("Different name.mp3")
        try fm.copyItem(at: sample, to: renamed)
        let restored = try await store.importFile(renamed)
        XCTAssertEqual(restored.key, first.key)
        service.play(songs: [.file(restored)])
        XCTAssertEqual(service.checkpointTimes, [3, 6])
        for point in service.checkpointRecords { CheckpointStore.delete(point) }
        service.reloadCheckpoints()
    }

    private func makeWaveFile(from source: URL, to destination: URL) throws {
        let audio = try AVAudioFile(forReading: source)
        let buffer = try XCTUnwrap(AVAudioPCMBuffer(pcmFormat: audio.processingFormat,
                                                  frameCapacity: AVAudioFrameCount(audio.length)))
        try audio.read(into: buffer)
        let output = try AVAudioFile(forWriting: destination, settings: audio.processingFormat.settings)
        try output.write(from: buffer)
    }

    @MainActor
    func testPausedScrubDoesNotInventElapsedPlayback() async throws {
        let service = PlayerService.shared
        service.playDemo()
        defer { service.stopSession() }
        try await eventually("audio started before paused scrub") {
            service.isPlaying && service.direct.currentTime().seconds > 0.08
        }
        service.togglePlayPause()
        try await eventually("paused before scrub") { !service.isPlaying && service.direct.rate == 0 }
        service.scrub(to: 15.50)
        XCTAssertEqual(service.position, 15.5, accuracy: 0.03)
        // An AVPlayer seek completes asynchronously. Measure drift only once
        // the actual media clock has reached the requested position.
        try await eventually("media clock at 15.5 while paused", timeout: 5) {
            abs(service.direct.currentTime().seconds - 15.5) < 0.03 && service.direct.rate == 0
        }
        try await Task.sleep(for: .milliseconds(650))
        XCTAssertFalse(service.isPlaying)
        XCTAssertEqual(service.direct.rate, 0)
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
