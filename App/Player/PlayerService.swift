import Foundation
import Combine
import MediaPlayer
import AVFoundation
import UIKit
import CheckpointCore

enum TriggerSource: String {
    case remoteCommand = "remote"
    case systemDetected = "Music queue"
    case siri = "Siri / Shortcut"
    case app = "screen"
}

/// Both engines use the same stored cues, jump policy and command path.
/// The direct player owns Now Playing. Apple's library player owns its queue.
@MainActor
final class PlayerService: ObservableObject {
    static let shared = PlayerService()

    @Published private(set) var session: [PlaybackSong] = []
    @Published private(set) var sessionIndex = 0
    @Published private(set) var currentTrack: TrackRecord?
    @Published private(set) var checkpointRecords: [CheckpointRecord] = [] { didSet { updateSection() } }
    @Published private(set) var sharedFrom: String?
    @Published private(set) var sharedHidden = false
    /// Not published: it changes five times a second and would redraw every screen.
    /// Anything that moves reads `livePosition` inside a `TimelineView`.
    private(set) var position: Double = 0 {
        didSet {
            clock.sample(position, at: now, isRunning: isPlaying)
            updateSection()
        }
    }
    /// The section the playhead is in. Changes only when the playhead crosses a checkpoint.
    @Published private(set) var sectionIndex = SongMap.intro
    /// Counters the screens watch to play haptics, whichever button caused the change.
    @Published private(set) var jumpCount = 0
    @Published private(set) var markCount = 0
    @Published private(set) var duration: Double = 0
    @Published private(set) var isPlaying = false {
        didSet {
            let shown = livePosition
            clock.sample(shown, at: now, isRunning: isPlaying)
        }
    }
    @Published private(set) var isLoading = false
    @Published private(set) var isDirect = false
    @Published private(set) var lastAction = "Pick a song"
    @Published private(set) var problem: String?
    @Published private(set) var queueHint: String?
    @Published private(set) var activeMode: TriggerMode = .both
    @Published private(set) var remoteCount = 0
    @Published private(set) var lastTrigger: String?
    @Published private(set) var output = "iPhone"

    let direct = AVPlayer()
    let remote = RemoteControls()
    private lazy var artwork: MPMediaItemArtwork? = {
        guard let icon = UIImage(named: "NowPlaying") else { return nil }
        return MPMediaItemArtwork(boundsSize: icon.size) { _ in icon }
    }()
    private var clock = PositionClock()
    private var music: MusicQueue?
    private let diag = DiagnosticsLog.shared
    private var started = false
    private var timers: [Timer] = []
    private var observers: [NSObjectProtocol] = []
    private var predictor = PressPredictor()
    private var seekID = 0
    private var pendingSeek: Double?
    private var wantsPlay = false
    private var finished = false
    private var directStart = 0.0
    private var activated = false
    private var resumeOnEnd = false
    private var lastHeartbeat: Date?
    private var now: Double { ProcessInfo.processInfo.systemUptime }
    private var policy: JumpPolicy { JumpPolicy(skipInterval: AppSettings.skipInterval) }
    private var knownDuration: Double? { duration > 0 ? duration : nil }
    private init() {}

    var currentSong: PlaybackSong? {
        session.indices.contains(sessionIndex) ? session[sessionIndex] : nil
    }
    var checkpointTimes: [Double] { checkpointRecords.map(\.time) }
    /// The position with the time since the last poll filled in, so motion is smooth.
    var livePosition: Double { clock.position(at: now, duration: knownDuration) }
    var sections: [SongSection] { SongMap.sections(times: checkpointTimes, duration: duration) }

    /// What to call a section on screen. One past the last checkpoint is where Next leads from there.
    func name(forSection index: Int) -> String {
        guard index >= 0 else { return "Intro" }
        if checkpointRecords.indices.contains(index) {
            let label = checkpointRecords[index].label
            return label.isEmpty ? "Marked" : label
        }
        if currentSong?.isDemo == true { return "Start" }
        return sessionIndex + 1 < session.count ? "Next song" : "The end"
    }

    /// What the Next button does from here.
    var nextName: String {
        checkpointRecords.isEmpty ? "+\(Int(AppSettings.skipInterval)) sec" : name(forSection: sectionIndex + 1)
    }

    private func updateSection() {
        let index = SongMap.currentIndex(at: position, times: checkpointTimes)
        if index != sectionIndex { sectionIndex = index }
    }

    var engineLabel: String { isDirect ? "Direct audio" : "Apple Music · \(activeMode.rawValue)" }
    var canControl: Bool { currentSong != nil && !isLoading && problem == nil }
    var canRetryMusicQueue: Bool { !isDirect && canControl && music?.canRetryCopies == true }

    func ensureStarted() {
        guard !started else { return }
        started = true
        AppSettings.register()
        activeMode = AppSettings.triggerMode
        direct.audiovisualBackgroundPlaybackPolicy = .continuesIfPossible
        direct.actionAtItemEnd = .pause
        observeNotifications()
        refreshOutput()
        let poll = Timer(timeInterval: 0.2, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
        let pulse = Timer(timeInterval: 5, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.heartbeat() }
        }
        for timer in [poll, pulse] { RunLoop.main.add(timer, forMode: .common) }
        timers = [poll, pulse]
        diag.log("APP", "Launched. iOS \(UIDevice.current.systemVersion), \(DeviceInfo.model), library access \(LibraryAccess.statusLabel)")
    }

    func applyTriggerMode(reloadSong: Bool) {
        activeMode = AppSettings.triggerMode
        diag.log("MODE", "Music \(activeMode.title). Session activation \(AppSettings.activateAudioSession)")
        if reloadSong, !isDirect, currentSong != nil {
            load(at: currentPosition(), play: isLoading ? wantsPlay : isPlaying, forceMusic: true)
        }
    }

    func playDemo() { play(songs: [.demo]) }

    func play(songs: [PlaybackSong], startAt index: Int = 0) {
        guard songs.indices.contains(index) else { return }
        ensureStarted()
        session = songs
        sessionIndex = index
        remoteCount = 0
        lastTrigger = nil
        load(at: 0, play: true)
    }

    func stopSession() {
        unload()
        session = []
        sessionIndex = 0
        currentTrack = nil
        checkpointRecords = []
        sharedFrom = nil
        sharedHidden = false
        position = 0
        duration = 0
        lastAction = "Stopped"
        diag.log("QUEUE", "Session closed")
    }

    private func unload() {
        remote.remove()
        seekID += 1
        pendingSeek = nil
        predictor.reset()
        if isDirect {
            direct.pause()
            direct.replaceCurrentItem(with: nil)
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        } else if music != nil {
            music?.stop()
        }
        releaseSession()
        resumeOnEnd = false
        isDirect = false
        isLoading = false
        isPlaying = false
        wantsPlay = false
        finished = false
        problem = nil
        queueHint = nil
    }

    func retry() { load(at: position, play: true) }

    func retryMusicQueue() {
        guard canRetryMusicQueue else { return }
        queueHint = nil
        predictor.reset()
        music?.retryCopies(at: currentPosition(), play: isPlaying)
        tick()
    }

    private func load(at time: Double, play: Bool, forceMusic: Bool = false) {
        guard let song = currentSong else { return }
        unload()
        currentTrack = CheckpointStore.ensureTrack(for: song)
        reloadCheckpoints()
        duration = currentTrack?.duration ?? 0
        position = time
        wantsPlay = play
        isLoading = true
        lastAction = "Loading…"
        if !forceMusic, let url = song.directURL {
            isDirect = true
            guard !play || activateSession() else { return }
            let item = AVPlayerItem(url: url)
            direct.replaceCurrentItem(with: item)
            if time > 0 { seek(to: time) }
            if play { direct.play() }
            directStart = now
            updateNowPlaying()
        } else if let item = song.media {
            guard LibraryAccess.status == .authorized else {
                fail("Allow Media & Apple Music in Settings, or choose the wheel test.")
                return
            }
            if AppSettings.activateAudioSession, !activateSession() { return }
            if music == nil {
                music = MusicQueue()
                music?.onChange = { [weak self] in self?.tick() }
            }
            let copies = activeMode.usesClones ? AppSettings.cloneCount : 1
            music?.load(item, copies: copies, at: time, play: play)
        } else {
            fail("The audio file is missing. Choose it again in Library.")
            return
        }
        if isDirect || activeMode.usesRemoteHandlers {
            remote.install(direct: isDirect) { [weak self] command in self?.handle(command) }
        }
        refreshOutput()
        diag.log("QUEUE", "\(engineLabel), song \(sessionIndex + 1)/\(session.count), \(checkpointRecords.count) cues, \(output)")
    }

    private func handle(_ command: PlaybackCommand) {
        guard currentSong != nil else { return }
        diag.log("REMOTE", "\(command) handler fired · \(engineLabel)")
        switch command {
        case .next: nextCheckpoint(source: .remoteCommand)
        case .previous: previousCheckpoint(source: .remoteCommand)
        case .play: setPlaying(true)
        case .pause, .stop: setPlaying(false)
        case .toggle: togglePlayPause()
        case .scrub(let time): scrub(to: time)
        }
    }

    func togglePlayPause() { setPlaying(isLoading ? !wantsPlay : !isPlaying) }

    private func setPlaying(_ play: Bool) {
        guard currentSong != nil else { return }
        resumeOnEnd = false
        if play && (problem != nil || finished) {
            load(at: finished ? 0 : position, play: true)
            return
        }
        wantsPlay = play
        if isDirect {
            if play {
                guard activateSession() else { return }
                direct.play()
            } else {
                direct.pause()
                isPlaying = false
            }
            updateNowPlaying()
        } else {
            music?.setPlaying(play)
        }
        diag.log("PLAYER", "\(play ? "Play" : "Pause") at \(fmt(position))")
    }

    func skipSong(by delta: Int) {
        advance(by: delta, play: true)
    }

    private func advance(by delta: Int, play: Bool) {
        let target = sessionIndex + delta
        if session.indices.contains(target) {
            sessionIndex = target
            load(at: 0, play: play)
        } else if delta < 0 || currentSong?.isDemo == true {
            // Only the bundled wheel test repeats, so a long lock test can run
            // without a second recording. Playback of user's songs ends normally.
            seek(to: 0)
            if play { setPlaying(true) }
            lastAction = "Back to the start"
        } else {
            setPlaying(false)
            if !isDirect { music?.stop() }
            finished = true
            isPlaying = false
            lastAction = "End of queue · Play to restart"
            updateNowPlaying()
            diag.log("QUEUE", "End of session")
        }
    }

    // MARK: Checkpoints

    @discardableResult
    func dropCheckpoint(source: TriggerSource) -> CheckpointRecord? {
        guard canControl, let track = currentTrack else { return nil }
        let time = CheckpointMath.dropTime(at: currentPosition(), reactionOffset: AppSettings.reactionOffset,
                                           duration: knownDuration)
        if let existing = checkpointRecords.first(where: { abs($0.time - time) < JumpEngine.duplicateTolerance }) {
            lastAction = "Already marked at \(fmt(existing.time))"
            return existing
        }
        if sharedFrom != nil { keepShared() }
        let checkpoint = CheckpointStore.addCheckpoint(time: time, to: track)
        reloadCheckpoints()
        markCount += 1
        lastAction = "Checkpoint saved at \(fmt(time))"
        diag.log("EDIT", "Dropped \(fmt(time)) via \(source.rawValue)")
        return checkpoint
    }

    func reloadCheckpoints() {
        sharedFrom = nil
        sharedHidden = false
        checkpointRecords = currentTrack?.sortedCheckpoints ?? []
        guard checkpointRecords.isEmpty, let track = currentTrack else { return }
        let shelf = RecordingShelf.shared
        guard let entry = shelf.entry(key: track.key, seconds: track.duration, includingHidden: true) else { return }
        if shelf.snapshot.hidden.contains(track.key) { sharedHidden = true; return }
        sharedFrom = shelf.snapshot.sources[track.key] ?? "Shared pack"
        // Temporary objects carry the same timestamps through the existing jump
        // engine. No SwiftData relationship is attached until an explicit edit.
        checkpointRecords = entry.points.map { CheckpointRecord(time: $0.time, label: $0.label) }
    }

    func keepShared() {
        guard sharedFrom != nil, let track = currentTrack, track.sortedCheckpoints.isEmpty else { return }
        for point in checkpointRecords {
            let copy = CheckpointRecord(time: point.time, label: point.label)
            Persistence.context.insert(copy)
            copy.track = track
        }
        // Deleting the last personal cue must not bring suggestions right back.
        RecordingShelf.shared.hide(track.key, true)
        CheckpointStore.save()
        reloadCheckpoints()
    }

    func hideShared() {
        guard sharedFrom != nil, let track = currentTrack else { return }
        RecordingShelf.shared.hide(track.key, true)
        reloadCheckpoints()
    }

    func showShared() {
        guard let track = currentTrack else { return }
        RecordingShelf.shared.hide(track.key, false)
        reloadCheckpoints()
    }

    func rename(_ checkpoint: CheckpointRecord, to label: String) {
        guard sharedFrom == nil else { return }
        checkpoint.label = label
        CheckpointStore.save()
        reloadCheckpoints()
    }

    func delete(_ checkpoint: CheckpointRecord) {
        guard sharedFrom == nil else { return }
        CheckpointStore.delete(checkpoint)
        reloadCheckpoints()
    }

    func restoreDemoCues() {
        guard let currentTrack, currentSong?.isDemo == true else { return }
        CheckpointStore.seedDemo(on: currentTrack)
        reloadCheckpoints()
        lastAction = "Restored test cues"
    }

    func preview(at time: Double, leadIn: Double = 2) {
        guard canControl else { return }
        seek(to: max(0, time - leadIn))
        setPlaying(true)
    }

    func scrub(to target: Double) {
        guard canControl, target.isFinite else { return }
        seek(to: CheckpointMath.clamp(target, duration: knownDuration))
        lastAction = "Moved to \(fmt(position))"
    }

    func nextCheckpoint(source: TriggerSource) { jump(forward: true, source: source) }
    func previousCheckpoint(source: TriggerSource) { jump(forward: false, source: source) }

    private func jump(forward: Bool, source: TriggerSource, from: Double? = nil, count: Int = 1) {
        guard canControl else {
            diag.log("JUMP", "\(source.rawValue) ignored while no song is ready")
            return
        }
        // Direct seeks have completion callbacks and a precise pending target.
        // Only Music needs prediction while its reported position catches up.
        let effective = isDirect ? currentPosition() : predictor.effectivePosition(
            reported: from ?? currentPosition(), now: now, playing: isPlaying && wantsPlay
        )
        let action = forward
            ? JumpEngine.next(from: effective, checkpoints: checkpointTimes, duration: knownDuration,
                              policy: policy, count: count)
            : JumpEngine.previous(from: effective, checkpoints: checkpointTimes, policy: policy, count: count)
        let direction = forward ? "Next" : "Previous"
        let description: String
        switch action {
        case .seek(let target): description = fmt(target)
        case .nextSong: description = currentSong?.isDemo == true ? "Start" : "Next song"
        case .previousSong: description = sessionIndex == 0 ? "Start" : "Previous song"
        }
        let summary = "\(direction)\(count > 1 ? " ×\(count)" : "") → \(description) · \(source.rawValue)"
        diag.log("JUMP", "\(fmt(effective)) · \(summary)")
        jumpCount += 1
        lastAction = summary
        if source == .remoteCommand || source == .systemDetected {
            remoteCount += count
            lastTrigger = summary
        }
        switch action {
        case .seek(let target):
            seek(to: target, resumeMusic: source == .systemDetected && wantsPlay)
        case .nextSong: advance(by: 1, play: wantsPlay || isPlaying)
        case .previousSong: advance(by: -1, play: wantsPlay || isPlaying)
        }
    }

    private func currentPosition() -> Double {
        if let pendingSeek { return pendingSeek }
        let time = isDirect ? direct.currentTime().seconds : music?.position ?? position
        return time.isFinite && time >= 0 ? time : position
    }

    private func seek(to target: Double, resumeMusic: Bool = false) {
        guard currentSong != nil, target.isFinite else { return }
        let time = CheckpointMath.clamp(target, duration: knownDuration)
        if finished && !isDirect { load(at: time, play: false); return }
        finished = false
        predictor.recordJump(to: time, at: now)
        position = time
        if isDirect {
            seekID += 1
            let ticket = seekID
            pendingSeek = time
            direct.seek(to: CMTime(seconds: time, preferredTimescale: 600),
                        toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] completed in
                Task { @MainActor in
                    guard let self, self.seekID == ticket else { return }
                    self.pendingSeek = nil
                    if !completed { self.predictor.reset() }
                    self.tick()
                    self.updateNowPlaying()
                }
            }
            updateNowPlaying()
        } else {
            music?.seek(to: time, play: isPlaying || resumeMusic)
        }
    }

    // MARK: State observation

    private func tick() {
        guard currentSong != nil, !finished, problem == nil else { return }
        if isDirect { tickDirect() } else { tickMusic() }
    }

    private func tickDirect() {
        guard let item = direct.currentItem else { return }
        let elapsed = now - directStart
        let timedOut = isLoading && PlaybackStart.timedOut(
            after: elapsed, ready: item.status == .readyToPlay, hasMusicFallback: currentSong?.media != nil
        )
        if item.status == .failed || timedOut {
            diag.log("AUDIO", "Direct player failed: \(item.error?.localizedDescription ?? "timeout")")
            if currentSong?.media != nil {
                load(at: position, play: wantsPlay, forceMusic: true)
            } else {
                fail("Audio couldn’t start. Check your output or choose another file.")
            }
            return
        }
        guard item.status == .readyToPlay else {
            if elapsed > 5 && lastAction == "Loading…" {
                lastAction = "Waiting for audio. Check the selected output."
            }
            return
        }
        let seconds = item.duration.seconds
        if seconds.isFinite, seconds > 0, seconds != duration {
            duration = seconds
            currentTrack?.duration = seconds
            CheckpointStore.save()
            reloadCheckpoints()
        }
        let ready = isLoading
        if ready {
            isLoading = false
            lastAction = currentSong?.isDemo == true ? "Press Next for the drums at 0:16" : "Ready"
        }
        let playing = direct.timeControlStatus == .playing
        let changed = playing != isPlaying
        if changed { isPlaying = playing }
        let time = currentPosition()
        if time != position { position = time }
        if ready || changed { updateNowPlaying() }
    }

    private func tickMusic() {
        guard let music else { return }
        if let error = music.error { fail(error); return }
        if let hint = music.warning, queueHint != hint { queueHint = hint }
        if music.loading {
            if !isLoading { isLoading = true }
            return
        }
        if isLoading {
            isLoading = false
            lastAction = "Apple Music · Try Next with the screen on"
        }
        if let seconds = currentSong?.duration, seconds > 0, duration != seconds {
            duration = seconds
            currentTrack?.duration = seconds
            CheckpointStore.save()
            reloadCheckpoints()
        }

        // The system may already have stopped the current copy. Keep the last
        // play state until we have interpreted the transition.
        if let event = music.detect(duration: knownDuration) {
            switch event {
            case .systemNext(let from, let count):
                diag.log("DETECT", "System skip NEXT ×\(count) from \(fmt(from))")
                jump(forward: true, source: .systemDetected, from: from, count: count)
            case .systemPrevious(let from, let count):
                diag.log("DETECT", "System PREVIOUS ×\(count) from \(fmt(from))")
                jump(forward: false, source: .systemDetected, from: from, count: count)
            case .naturalEnd:
                diag.log("DETECT", "Song ended naturally")
                advance(by: 1, play: true)
            }
            return
        }
        if let t = music.position, t != position { position = t }
        if music.playing != isPlaying {
            isPlaying = music.playing
            wantsPlay = isPlaying
        }
    }

    private func fail(_ message: String) {
        problem = message
        diag.log("ERROR", message)
        wantsPlay = false
        isPlaying = false
        isLoading = false
        if isDirect { direct.pause() } else { music?.stop() }
        updateNowPlaying()
    }

    private func heartbeat() {
        guard currentSong != nil, !finished else { lastHeartbeat = nil; return }
        let date = Date()
        if let lastHeartbeat, date.timeIntervalSince(lastHeartbeat) > 15 {
            diag.log("HEART", "⚠️ No heartbeat for \(Int(date.timeIntervalSince(lastHeartbeat)))s. Possible suspension.")
        }
        lastHeartbeat = date
        let entry = isDirect ? "direct" : music?.index.map(String.init) ?? "none"
        diag.log("HEART", "\(engineLabel) · pos \(fmt(position)), entry \(entry), \(isPlaying ? "playing" : "paused"), \(output)")
    }

    private func fmt(_ seconds: Double) -> String { TimeFormat.string(seconds) }

    // MARK: Audio ownership and lifecycle

    private func activateSession() -> Bool {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default)
            try session.setActive(true)
            activated = true
            return true
        } catch {
            fail("Audio output is unavailable. \(error.localizedDescription)")
            return false
        }
    }

    private func releaseSession() {
        guard activated else { return }
        do {
            try AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        } catch { diag.log("AUDIO", "Could not release session: \(error.localizedDescription)") }
        activated = false
    }

    private func updateNowPlaying() {
        guard isDirect, let song = currentSong else { return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: song.title,
            MPMediaItemPropertyArtist: song.artist,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying && wantsPlay ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue
        ]
        if let cover = song.media?.artwork ?? artwork {
            info[MPMediaItemPropertyArtwork] = cover
        }
        if duration > 0 { info[MPMediaItemPropertyPlaybackDuration] = duration }
        // Deliberately omit song queue position. On a one-song session Next
        // and Previous still have useful targets inside the recording.
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func refreshOutput() {
        let routes = AVAudioSession.sharedInstance().currentRoute.outputs
        output = routes.map { output in
            switch output.portType {
            case .builtInSpeaker: return "iPhone speaker"
            case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE: return "Bluetooth"
            case .carAudio: return "Car audio"
            case .headphones: return "Headphones"
            case .airPlay: return "AirPlay"
            default: return output.portType.rawValue
            }
        }.joined(separator: ", ")
        if output.isEmpty { output = "No output" }
    }

    private func observeNotifications() {
        let center = NotificationCenter.default
        let lifecycle: [(Notification.Name, String)] = [
            (UIApplication.didEnterBackgroundNotification, "Entered background"),
            (UIApplication.willEnterForegroundNotification, "Returning to foreground"),
            (UIApplication.willTerminateNotification, "Terminating"),
            (UIApplication.didReceiveMemoryWarningNotification, "Memory warning")
        ]
        for (name, text) in lifecycle {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main) { _ in
                MainActor.assumeIsolated { DiagnosticsLog.shared.log("APP", text) }
            })
        }
        observers.append(center.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main) {
            [weak self] note in
            MainActor.assumeIsolated {
                guard let self, self.isDirect, let item = note.object as? AVPlayerItem,
                      self.direct.currentItem === item, self.pendingSeek == nil, !self.finished else { return }
                self.diag.log("PLAYER", "Direct audio ended")
                self.advance(by: 1, play: self.wantsPlay)
            }
        })
        observers.append(center.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: nil, queue: .main) {
            [weak self] note in
            MainActor.assumeIsolated {
                guard let self, self.isDirect, let item = note.object as? AVPlayerItem,
                      self.direct.currentItem === item else { return }
                self.fail("Playback stopped. Try this track again or import another file.")
            }
        })
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) {
            [weak self] note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            let options = note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
            MainActor.assumeIsolated {
                guard let self, let raw, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
                let began = type == .began
                self.diag.log("AUDIO", began ? "Interruption began" : "Interruption ended")
                guard self.isDirect else {
                    if began {
                        self.music?.interrupted()
                        self.wantsPlay = false
                    }
                    return
                }
                if began {
                    self.resumeOnEnd = self.wantsPlay
                    self.wantsPlay = false
                    self.direct.pause()
                    self.isPlaying = false
                    self.updateNowPlaying()
                } else {
                    let resume = self.resumeOnEnd && AVAudioSession.InterruptionOptions(rawValue: options).contains(.shouldResume)
                    self.resumeOnEnd = false
                    if resume { self.setPlaying(true) }
                }
            }
        })
        observers.append(center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) {
            [weak self] note in
            let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt ?? 0
            MainActor.assumeIsolated {
                guard let self else { return }
                self.refreshOutput()
                self.diag.log("AUDIO", "Route changed (\(reason)) → \(self.output)")
                if reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                    self.setPlaying(false)
                }
            }
        })
    }
}
