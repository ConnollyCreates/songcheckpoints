import SwiftUI
import CheckpointCore

/// The song is the screen: one colored section per checkpoint, with the one playing now opened up.
struct NowPlayingView: View {
    @EnvironmentObject private var player: PlayerService
    @State private var editing: CheckpointRecord?
    @State private var isDriving = false

    var body: some View {
        Group {
            if let song = player.currentSong {
                content(for: song)
            } else {
                ContentUnavailableView {
                    Label("Nothing playing", systemImage: "music.note")
                } description: {
                    Text("Choose a song in Library or play the offline wheel test.")
                } actions: {
                    Button("Play wheel test") { player.playDemo() }.buttonStyle(.borderedProminent)
                }
            }
        }
        .sheet(item: $editing) { checkpoint in
            CheckpointEditorView(checkpoint: checkpoint, colorIndex: index(of: checkpoint))
        }
        .fullScreenCover(isPresented: $isDriving) { DriveView() }
        .onChange(of: player.currentTrack?.key) { editing = nil }
        // Drive mode covers this view and plays its own.
        .sensoryFeedback(trigger: player.jumpCount) { _, _ in isDriving ? nil : .impact(weight: .medium) }
        .sensoryFeedback(trigger: player.markCount) { _, _ in isDriving ? nil : .success }
    }

    private func index(of checkpoint: CheckpointRecord) -> Int {
        player.checkpointRecords.firstIndex { $0 === checkpoint } ?? 0
    }

    private func content(for song: PlaybackSong) -> some View {
        VStack(spacing: 0) {
            header(for: song)
            ScrubStrip()
                .padding(.horizontal, 20)
                .padding(.bottom, 8)
            notices(for: song)
            SectionStack { editing = $0 }
            dock
        }
    }

    // MARK: Header

    private func header(for song: PlaybackSong) -> some View {
        HStack(spacing: 4) {
            Menu {
                if player.session.count > 1 {
                    Button { player.skipSong(by: 1) } label: { Label("Next song", systemImage: "forward.end") }
                        .accessibilityIdentifier("nextSong")
                    Button { player.skipSong(by: -1) } label: { Label("Previous song", systemImage: "backward.end") }
                        .accessibilityIdentifier("previousSong")
                }
                if song.isDemo {
                    Button("Restore test cues") { player.restoreDemoCues() }
                } else {
                    Button("Play wheel test") { player.playDemo() }
                }
                Button("End session", role: .destructive) { player.stopSession() }
            } label: {
                Image(systemName: "ellipsis").frame(width: 52, height: 52)
            }
            .accessibilityLabel("Playback options")

            VStack(spacing: 1) {
                Text(song.title).font(.headline.weight(.bold))
                Text(subtitle(for: song)).font(.footnote).foregroundStyle(.secondary)
                Text("\(player.engineLabel), \(player.output)").font(.caption).foregroundStyle(.secondary)
            }
            .lineLimit(1)
            .frame(maxWidth: .infinity)

            Button { isDriving = true } label: {
                Image(systemName: "steeringwheel").frame(width: 52, height: 52)
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel("Drive mode")
            .accessibilityIdentifier("Large controls")
        }
        .font(.title3.weight(.bold))
        .foregroundStyle(.primary)
        .padding(.horizontal, 8)
    }

    private func subtitle(for song: PlaybackSong) -> String {
        let artist = song.isDemo ? "Wheel test, repeats" : song.artist
        guard player.session.count > 1 else { return artist }
        return "\(artist), song \(player.sessionIndex + 1) of \(player.session.count)"
    }

    // MARK: Notices

    @ViewBuilder
    private func notices(for song: PlaybackSong) -> some View {
        if let problem = player.problem {
            notice(problem) {
                Button("Try again") { player.retry() }
                if !song.isDemo { Button("Play wheel test") { player.playDemo() } }
            }
        } else if let hint = player.queueHint {
            notice(hint) {
                if player.canRetryMusicQueue {
                    Button("Retry with Apple Music IDs") { player.retryMusicQueue() }
                }
            }
        }
        if let name = player.sharedFrom {
            notice("Shared by \(name)") {
                Button("Keep my own copy") { player.keepShared() }
                Button("Hide") { player.hideShared() }
            }
        } else if player.sharedHidden {
            notice("Shared checkpoints are hidden.") {
                Button("Show shared checkpoints") { player.showShared() }
            }
        }
    }

    private func notice<Actions: View>(_ text: String, @ViewBuilder actions: () -> Actions) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(text).font(.subheadline)
            HStack(spacing: 20) { actions() }
                .font(.subheadline.weight(.bold))
                .buttonStyle(.borderless)
                .frame(minHeight: 40)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 20)
        .padding(.top, 6)
    }

    // MARK: Dock

    private var dock: some View {
        VStack(spacing: 4) {
            HStack(spacing: 8) {
                if player.isLoading { ProgressView().controlSize(.small).tint(.white) }
                Text(player.lastAction)
                    .font(.footnote.weight(.medium).monospacedDigit())
                    .foregroundStyle(.white.opacity(0.78))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(minHeight: 20)
            PlaybackButtons()
            Button {
                player.dropCheckpoint(source: .app)
            } label: {
                BlockLabel(title: "Mark this moment", fill: Theme.color(player.sectionIndex + 1), text: Theme.ink, height: 56)
            }
            .buttonStyle(PressStyle())
            .accessibilityIdentifier("drop")
            .disabled(!player.canControl)
            .animation(Theme.shift, value: player.sectionIndex)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Theme.ink)
    }
}

/// Previous, play and next. The values let tests and VoiceOver read the state.
struct PlaybackButtons: View {
    @EnvironmentObject private var player: PlayerService

    var body: some View {
        HStack(spacing: 0) {
            button("backward.end.fill", "Previous checkpoint", "jumpBack") { player.previousCheckpoint(source: .app) }
                .disabled(!player.canControl)
            button(player.isPlaying ? "pause.fill" : "play.fill", "Play or pause", "playPause") { player.togglePlayPause() }
                .accessibilityValue(player.isPlaying ? "Playing" : "Paused")
            TimelineView(.animation(minimumInterval: 1, paused: !player.isPlaying)) { _ in
                button("forward.end.fill", "Next checkpoint", "jumpForward") { player.nextCheckpoint(source: .app) }
                    .accessibilityValue(TimeFormat.string(player.livePosition, tenths: false))
            }
            .disabled(!player.canControl)
        }
    }

    private func button(_ icon: String, _ title: String, _ id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 34, weight: .bold))
                .foregroundStyle(.white)
                .contentTransition(.symbolEffect(.replace))
                .frame(maxWidth: .infinity, minHeight: 64)
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(title)
        .accessibilityIdentifier(id)
    }
}
