import SwiftUI
import MediaPlayer
import CheckpointCore
import AppIntents

// These commands never prepare, replace, copy, start or advance a Music queue.
enum MusicSeek {
    case next, time(Double)
    static func target(_ command: Self, time: Double, duration: Double, cues: [Double],
                       sameRecording: Bool) -> Double? {
        guard sameRecording, time.isFinite, time >= 0, time < duration, duration.isFinite else { return nil }
        let result: Double?
        switch command {
        case .next: result = JumpEngine.normalize(cues, duration: duration).first { $0 > time + 0.25 }
        case .time(let seconds): result = seconds
        }
        guard let result, result.isFinite, result >= 0, result < duration - 0.25 else { return nil }
        return result
    }
}

@MainActor
enum FollowMusic {
    struct Snapshot {
        let item: MPMediaItem
        let key: String
        let seconds: Double
        let duration: Double
        let cues: [(time: Double, label: String)]
        let shared: Bool
    }
    static var player: MPMusicPlayerController { .systemMusicPlayer }

    static func read() -> Snapshot? {
        guard LibraryAccess.status == .authorized, player.playbackState == .playing,
              let item = player.nowPlayingItem, item.mediaType.contains(.music) else { return nil }
        let key = LibraryAccess.key(for: item)
        let d = item.playbackDuration
        let t = player.currentPlaybackTime
        guard key != "pid:0", d.isFinite, d > 0, t.isFinite, t >= 0, t < d else { return nil }
        let track = CheckpointStore.track(forKey: key)
        if let track, track.duration > 0, abs(track.duration - d) > 0.35 { return nil }
        var cues = track?.sortedCheckpoints.map { (time: $0.time, label: $0.label) } ?? []
        var shared = false
        if cues.isEmpty, let entry = RecordingShelf.shared.entry(key: key, seconds: d) {
            cues = entry.points.map { (time: $0.time, label: $0.label) }
            shared = true
        }
        return Snapshot(item: item, key: key, seconds: t, duration: d, cues: cues, shared: shared)
    }

    static var unavailable: String {
        LibraryAccess.status == .authorized
            ? "Start a full track in Music. Checkpoints needs an identifiable playing song."
            : "Allow Media & Apple Music in Checkpoints first."
    }

    static func perform(_ command: MusicSeek?, expected: String? = nil) -> String {
        guard let snap = read() else { return unavailable }
        guard expected == nil || expected == snap.key,
              let current = player.nowPlayingItem, player.playbackState == .playing,
              LibraryAccess.key(for: current) == snap.key, abs(current.playbackDuration-snap.duration) < 0.35
        else { return "Song changed. Try again." }
        if let command {
            guard let t = MusicSeek.target(command, time: snap.seconds, duration: snap.duration,
                                           cues: snap.cues.map(\.time), sameRecording: true)
            else { return "No matching checkpoint ahead. Music kept playing." }
            player.currentPlaybackTime = t
            return "Asked Music to jump to \(TimeFormat.string(t))."
        }
        let t = CheckpointMath.dropTime(at: snap.seconds, reactionOffset: AppSettings.reactionOffset, duration: snap.duration)
        if snap.cues.contains(where: { abs($0.time-t) < 0.25 }) { return "Already marked here." }
        let track = CheckpointStore.ensureTrack(for: .music(snap.item))
        if snap.shared {
            for point in snap.cues {
                let copy = CheckpointRecord(time: point.time, label: point.label)
                Persistence.context.insert(copy)
                copy.track = track
            }
        }
        let point = CheckpointRecord(time: t)
        Persistence.context.insert(point)
        point.track = track
        guard CheckpointStore.save() else { return "Unable to save. Check storage." }
        if PlayerService.shared.currentTrack?.key == snap.key { PlayerService.shared.reloadCheckpoints() }
        return Persistence.isTemporary ? "Saved for this session only." : "Saved at \(TimeFormat.string(t))."
    }
}

struct FollowMusicView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase
    @State private var status = LibraryAccess.status
    @State private var song: FollowMusic.Snapshot?
    @State private var message = "Play a song in Music. Your queue stays there."
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Label(song?.item.title ?? "Listen in Apple Music", systemImage: "music.note")
                        .font(.title3.bold())
                    if let song {
                        Text(song.item.artist ?? "Apple Music").foregroundStyle(.secondary)
                        ProgressView(value: song.seconds, total: song.duration)
                        Text(TimeFormat.string(song.seconds) + " / " + TimeFormat.string(song.duration)).monospacedDigit()
                    }
                    Text(message).font(.callout)
                    if status != .authorized {
                        Button(status == .notDetermined ? "Allow Music access" : "Open Settings") {
                            if status == .notDetermined {
                                Task { status = await LibraryAccess.requestAuthorization(); refresh() }
                            } else if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                        }.accessibilityIdentifier("musicAccess")
                    } else {
                        Button("Refresh current song") { refresh(); message = song == nil ? FollowMusic.unavailable : "Following Music." }
                            .accessibilityIdentifier("refreshMusic")
                    }
                } footer: {
                    Text("Use the Shortcuts app to add Mark in Music or Next in Music to an Action button. Standard track controls stay with Music.")
                }
                if let current = song {
                    Section {
                        Button { run(nil, key: current.key) } label: { Label("Drop checkpoint", systemImage: "bookmark.fill") }
                        Button { run(.next, key: current.key) } label: { Label("Next checkpoint", systemImage: "forward.end") }
                    }
                    Section(current.shared ? "From your approved pack" : "Your checkpoints") {
                        ForEach(Array(current.cues.enumerated()), id: \.offset) { index, cue in
                            Button { run(.time(cue.time), key: current.key) } label: {
                                Text(TimeFormat.string(cue.time) + "   " + (cue.label.isEmpty ? "Moment \(index+1)" : cue.label))
                            }
                        }
                    }
                }
            }
            .navigationTitle("Follow Music").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Done") { dismiss() }.accessibilityIdentifier("closeFollow") }
            .task(id: phase) {
                guard phase == .active else { return }
                while !Task.isCancelled {
                    refresh()
                    do { try await Task.sleep(for: .seconds(1)) } catch { return }
                }
            }
        }
    }
    private func refresh() { status = LibraryAccess.status; song = FollowMusic.read() }
    private func run(_ command: MusicSeek?, key: String) {
        message = FollowMusic.perform(command, expected: key)
        refresh()
    }
}

struct MarkSystemMusic: AppIntent {
    static let title: LocalizedStringResource = "Mark in Music"
    static let openAppWhenRun = false
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = FollowMusic.perform(nil)
        return .result(dialog: "\(text)")
    }
}
struct NextSystemMusic: AppIntent {
    static let title: LocalizedStringResource = "Next in Music"
    static let openAppWhenRun = false
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = FollowMusic.perform(.next)
        return .result(dialog: "\(text)")
    }
}
struct Jump45SystemMusic: AppIntent {
    static let title: LocalizedStringResource = "Jump to 45 seconds in Music"
    static let openAppWhenRun = false
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let text = FollowMusic.perform(.time(45))
        return .result(dialog: "\(text)")
    }
}
