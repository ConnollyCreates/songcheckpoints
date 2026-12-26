import Foundation
import MediaPlayer
import CheckpointCore

/// Apple owns playback of protected library songs. Keep queue replacement,
/// transient player state and the experimental clone detector in one place.
@MainActor
final class MusicQueue {
    private let player = MPMusicPlayerController.applicationQueuePlayer
    private let log = DiagnosticsLog.shared
    private var detector = SkipDetector()
    private var start = PlaybackStart()
    private var observers: [NSObjectProtocol] = []
    private var item: MPMediaItem?
    private var copies = 1
    private var actualCount = 1
    private var usingStoreIDs = false
    private var generation = 0
    private var initialTime = 0.0
    private var wantsPlay = false
    private(set) var loading = false
    private(set) var warning: String?
    private(set) var error: String?
    var onChange: (() -> Void)?

    var playing: Bool { player.playbackState == .playing }
    var canRetryCopies: Bool {
        guard let item, warning != nil, !usingStoreIDs else { return false }
        return LibraryAccess.isUsableStoreID(item.playbackStoreID)
    }
    var position: Double? {
        let t = player.currentPlaybackTime
        return t.isFinite && t >= 0 ? t : nil
    }
    var index: Int? {
        let i = player.indexOfNowPlayingItem
        return i == NSNotFound || i < 0 ? nil : i
    }
    private var now: Double { ProcessInfo.processInfo.systemUptime }

    init() {
        player.beginGeneratingPlaybackNotifications()
        let names: [Notification.Name] = [.MPMusicPlayerControllerNowPlayingItemDidChange,
                                          .MPMusicPlayerControllerPlaybackStateDidChange]
        for name in names {
            let observer = NotificationCenter.default.addObserver(forName: name, object: player, queue: .main) {
                [weak self] _ in
                Task { @MainActor in
                    guard let self, self.item != nil else { return }
                    self.log.log("PLAYER", "Apple Music entry \(self.index.map(String.init) ?? "none"), state \(self.player.playbackState.rawValue)")
                    self.onChange?()
                }
            }
            observers.append(observer)
        }
    }

    func load(_ song: MPMediaItem, copies: Int, at time: Double, play: Bool, storeIDs: Bool = false) {
        start.cancel()
        generation += 1
        let ticket = generation
        self.copies = copies
        self.item = song
        actualCount = copies
        initialTime = time
        wantsPlay = play
        loading = true
        usingStoreIDs = storeIDs
        error = nil
        warning = nil
        detector.reset()
        player.repeatMode = .none
        player.shuffleMode = .off
        if storeIDs {
            player.setQueue(with: Array(repeating: song.playbackStoreID, count: copies))
        } else {
            player.setQueue(with: MPMediaItemCollection(items: Array(repeating: song, count: copies)))
        }
        log.log("QUEUE", "Loading \(copies) entries at \(TimeFormat.string(time)) via \(storeIDs ? "store IDs" : "library").")
        player.prepareToPlay { [weak self] error in
            let message = error?.localizedDescription
            Task { @MainActor in self?.finish(ticket, problem: message) }
        }
        // Some OS versions never call the completion handler. Try play once
        // and verify progress separately, still honoring pause and song changes.
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in
            self?.finish(ticket, problem: "Preparation timed out")
        }
    }

    private func finish(_ ticket: Int, problem: String?) {
        guard generation == ticket, loading else { return }
        if let problem { log.log("QUEUE", problem) }
        loading = false
        detector.reset()
        detector.noteAppAction(at: now)
        if initialTime > 0 { player.currentPlaybackTime = initialTime }
        if wantsPlay { player.play() } else { player.pause() }
        if copies > 1 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
                self?.checkCopies(ticket)
            }
        }
        if wantsPlay { monitorStart(ticket) }
    }

    private func monitorStart(_ ticket: Int) {
        let request = start.begin()
        start.observe(playing: playing)
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in
            guard let self, self.generation == ticket, self.start.expire(request),
                  self.wantsPlay, !self.playing, let song = self.item else { return }
            if !self.usingStoreIDs && LibraryAccess.isUsableStoreID(song.playbackStoreID) {
                self.log.log("QUEUE", "No playback. Retrying with the store ID.")
                self.load(song, copies: self.copies, at: self.initialTime, play: true, storeIDs: true)
            } else {
                self.wantsPlay = false
                self.error = "Apple Music couldn’t start this song. Play it in Music first, or use the wheel test or an audio file."
                self.log.log("QUEUE", "Apple Music did not start.")
                self.onChange?()
            }
        }
    }

    private func checkCopies(_ ticket: Int) {
        guard generation == ticket else { return }
        player.perform(queueTransaction: { _ in }) { [weak self] queue, error in
            let count = queue.items.count
            let problem = error?.localizedDescription
            Task { @MainActor in
                guard let self, ticket == self.generation, self.item != nil else { return }
                if let problem {
                    self.log.log("QUEUE", "Could not check copies. \(problem)")
                    return
                }
                self.log.log("QUEUE", "iOS reports \(count) queued entr\(count == 1 ? "y" : "ies") (asked for \(self.copies))")
                guard count > 0 else { return }
                self.actualCount = count
                if count == 1 {
                    // A delayed queue transaction can finish after a pause.
                    // Never restart a working or deliberately paused song here.
                    self.warning = "Music kept one copy. If Next skips the song, try the wheel test or a file."
                    self.onChange?()
                }
            }
        }
    }

    func detect(duration: Double?) -> SkipEvent? {
        guard !loading, item != nil, error == nil else { return nil }
        start.observe(playing: playing)
        if playing { wantsPlay = true }
        return detector.ingest(.init(time: now, entryIndex: index, position: position, duration: duration))
    }

    func retryCopies(at time: Double, play: Bool) {
        guard let item, canRetryCopies else { return }
        load(item, copies: copies, at: time, play: play, storeIDs: true)
    }

    func interrupted() {
        start.cancel()
        wantsPlay = false
    }

    func seek(to target: Double, play: Bool) {
        guard let item else { return }
        if !play { start.cancel() }
        if loading { initialTime = target; wantsPlay = play; return }
        guard let index, actualCount <= 3 || actualCount - index > 2 else {
            load(item, copies: copies, at: target, play: play, storeIDs: usingStoreIDs)
            return
        }
        detector.noteSeek(at: now)
        player.currentPlaybackTime = target
        if play && !playing { player.play() }
        if !play && playing { player.pause() }
        wantsPlay = play
    }

    func setPlaying(_ shouldPlay: Bool) {
        guard let item else { return }
        if !shouldPlay { start.cancel() }
        wantsPlay = shouldPlay
        guard !loading else { return }
        if shouldPlay {
            if index == nil || error != nil {
                load(item, copies: copies, at: 0, play: true)
            } else {
                player.play()
                monitorStart(generation)
            }
        } else {
            player.pause()
        }
    }

    func stop() {
        start.cancel()
        generation += 1
        item = nil
        loading = false
        wantsPlay = false
        player.stop()
        detector.reset()
    }
}
