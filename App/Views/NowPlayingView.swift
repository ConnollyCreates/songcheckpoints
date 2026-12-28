import SwiftUI
import CheckpointCore

struct NowPlayingView: View {
    @EnvironmentObject private var player: PlayerService
    @State private var editing: CheckpointRecord?
    @State private var expanded = false

    var body: some View {
        NavigationStack {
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
            .navigationTitle("Now Playing")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if player.currentSong != nil {
                    ToolbarItem(placement: .topBarLeading) {
                        Button { expanded = true } label: {
                            Label("Large controls", systemImage: "arrow.up.left.and.arrow.down.right")
                        }
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Menu {
                            if player.currentSong?.isDemo == true {
                                Button("Restore test cues") { player.restoreDemoCues() }
                            } else {
                                Button("Play wheel test") { player.playDemo() }
                            }
                            Button("End session", role: .destructive) { player.stopSession() }
                        } label: {
                            Label("Playback options", systemImage: "ellipsis.circle")
                        }
                    }
                }
            }
            .sheet(item: $editing) { checkpoint in
                CheckpointEditorView(checkpoint: checkpoint)
            }
            .fullScreenCover(isPresented: $expanded) {
                LargeControlsView()
            }
            .onChange(of: player.currentTrack?.key) { editing = nil }
        }
    }

    private func content(for song: PlaybackSong) -> some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Label(player.engineLabel, systemImage: player.isDirect ? "waveform" : "music.note")
                        Spacer()
                        Text(player.output)
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(song.title).font(.title.bold()).lineLimit(2)
                        Text(song.isDemo ? "Wheel test · Repeats" : song.artist)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                        if player.session.count > 1 {
                            Text("Song \(player.sessionIndex + 1) of \(player.session.count)")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    ScrubTimeline()
                    PlaybackButtons()
                    Button {
                        player.dropCheckpoint(source: .app)
                    } label: {
                        Label("Drop Checkpoint", systemImage: "bookmark.fill")
                            .font(.headline)
                            .frame(maxWidth: .infinity, minHeight: 36)
                    }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("drop")
                    .disabled(!player.canControl)
                    if let problem = player.problem {
                        Text(problem).font(.subheadline).foregroundStyle(.red)
                        HStack {
                            Button("Try again") { player.retry() }
                            if !song.isDemo { Button("Play wheel test") { player.playDemo() } }
                        }
                        .buttonStyle(.bordered)
                    } else {
                        HStack(spacing: 8) {
                            if player.isLoading {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "steeringwheel").foregroundStyle(.tint)
                            }
                            Text(player.lastAction).font(.footnote.weight(.medium)).monospacedDigit()
                            Spacer(minLength: 0)
                        }
                        .frame(minHeight: 22, alignment: .leading)
                    }
                }
                .padding(.vertical, 6)
            } footer: {
                if let hint = player.queueHint {
                    Text(hint)
                    if player.canRetryMusicQueue {
                        Button("Retry with Apple Music IDs") { player.retryMusicQueue() }
                            .buttonStyle(.bordered)
                    }
                } else if !player.isDirect {
                    Text("Keep Checkpoints open for Apple Music. Use the expand button to keep the screen awake during a parked test.")
                }
            }

            Section {
                if let name = player.sharedFrom {
                    VStack(alignment: .leading, spacing: 6) {
                        Label("Shared · \(name)", systemImage: "person.2").font(.subheadline)
                        HStack {
                            Button("Keep my own copy") { player.keepShared() }
                            Spacer()
                            Button("Hide") { player.hideShared() }
                        }
                        .buttonStyle(.borderless)
                    }
                } else if player.sharedHidden {
                    Button("Show shared checkpoints") { player.showShared() }
                }
                if player.checkpointRecords.isEmpty {
                    Text("Tap Drop Checkpoint at a moment you want to replay. Until then, Next skips \(Int(AppSettings.skipInterval)) seconds.")
                        .font(.subheadline).foregroundStyle(.secondary)
                } else {
                    ForEach(Array(player.checkpointRecords.enumerated()), id: \.element.id) { index, point in
                        HStack(spacing: 10) {
                            Button {
                                player.preview(at: point.time, leadIn: 0)
                            } label: {
                                HStack(spacing: 12) {
                                    Image(systemName: "play.fill").font(.caption).foregroundStyle(.tint)
                                    Text(TimeFormat.string(point.time)).monospacedDigit().fontWeight(.medium)
                                    Text(point.label.isEmpty ? "Checkpoint \(index + 1)" : point.label)
                                        .lineLimit(1)
                                        .foregroundStyle(.secondary)
                                    Spacer(minLength: 0)
                                }
                                .frame(minHeight: 44)
                                .contentShape(Rectangle())
                            }
                            .foregroundStyle(.primary)
                            .disabled(!player.canControl)
                            .accessibilityLabel("Play \(point.label) at \(TimeFormat.string(point.time))")
                            .accessibilityIdentifier("cue\(index)")
                            if player.sharedFrom == nil {
                                Button { editing = point } label: {
                                    Image(systemName: "slider.horizontal.3")
                                        .frame(width: 44, height: 44)
                                        .contentShape(Rectangle())
                                }
                                .accessibilityLabel("Edit \(point.label.isEmpty ? "checkpoint \(index + 1)" : point.label)")
                                .accessibilityIdentifier("editPoint\(index)")
                            }
                        }
                        .buttonStyle(.borderless)
                        .deleteDisabled(player.sharedFrom != nil)
                        .listRowInsets(.init(top: 2, leading: 16, bottom: 2, trailing: 6))
                    }
                    .onDelete(perform: deleteCheckpoints)
                }
            } header: {
                HStack {
                    Text("Checkpoints")
                    Spacer()
                    Text("\(player.checkpointRecords.count)").monospacedDigit()
                }
            } footer: {
                if player.sharedFrom != nil {
                    Text("Tap a row to jump. Keep a copy or drop a new cue to make your own version.")
                } else if !player.checkpointRecords.isEmpty {
                    Text("Tap a row to play. Use the sliders to edit or swipe left to delete.")
                }
            }
            Section("Wheel & remote") {
                LabeledContent("Jumps received", value: "\(player.remoteCount)")
                if let event = player.lastTrigger {
                    Text(event).font(.footnote.monospacedDigit())
                } else {
                    Text("While parked, try Next on the lock screen, then on the wheel. The Test Log records what reaches the app.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
        .listSectionSpacing(14)
    }

    private func deleteCheckpoints(at offsets: IndexSet) {
        guard player.sharedFrom == nil else { return }
        let doomed = offsets.compactMap { player.checkpointRecords.indices.contains($0) ? player.checkpointRecords[$0] : nil }
        for point in doomed { CheckpointStore.delete(point) }
        player.reloadCheckpoints()
    }
}

struct ScrubTimeline: View {
    @EnvironmentObject private var player: PlayerService
    @State private var preview: Double?
    private var value: Double { preview ?? player.position }
    private var total: Double { max(1, player.duration) }

    var body: some View {
        VStack(spacing: 0) {
            GeometryReader { geometry in
                let width = geometry.size.width
                let fraction = min(1, max(0, value / total))
                ZStack(alignment: .leading) {
                    Capsule().fill(.secondary.opacity(0.2)).frame(height: 6)
                    Capsule().fill(Color.accentColor).frame(width: width * fraction, height: 6)
                    ForEach(player.checkpointRecords) { point in
                        Capsule().fill(.orange).frame(width: 3, height: 20)
                            .offset(x: width * min(max(point.time / total, 0), 1) - 1.5)
                    }
                    Circle().fill(Color.accentColor).frame(width: 14, height: 14)
                        .offset(x: width * fraction - 7)
                }
                .frame(height: 40)
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0)
                    .onChanged { drag in
                        preview = min(1, max(0, drag.location.x / max(1, width))) * total
                    }
                    .onEnded { drag in
                        player.scrub(to: drag.location.x / max(1, width) * total)
                        preview = nil
                    })
            }
            .frame(height: 40)
            HStack {
                Text(TimeFormat.string(value))
                Spacer()
                Text(TimeFormat.string(player.duration.rounded(), tenths: false))
            }
            .font(.caption.monospacedDigit()).foregroundStyle(.secondary)
        }
        .disabled(!player.canControl || player.duration == 0)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Playback position")
        .accessibilityValue(TimeFormat.string(value))
        .accessibilityAdjustableAction { action in
            player.scrub(to: value + (action == .increment ? 5 : -5))
        }
    }
}

struct PlaybackButtons: View {
    @EnvironmentObject private var player: PlayerService
    var large = false

    var body: some View {
        HStack(spacing: 2) {
            if !large && player.session.count > 1 {
                button("backward.end.fill", "Previous song", "previousSong", size: 19) {
                    player.skipSong(by: -1)
                }
            }
            button("backward.fill", "Previous checkpoint", "jumpBack", size: large ? 38 : 28) {
                player.previousCheckpoint(source: .app)
            }
            .disabled(!player.canControl)
            button(player.isPlaying ? "pause.circle.fill" : "play.circle.fill", "Play or pause",
                   "playPause", size: large ? 76 : 54) {
                player.togglePlayPause()
            }
            .accessibilityValue(player.isPlaying ? "Playing" : "Paused")
            button("forward.fill", "Next checkpoint", "jumpForward", size: large ? 38 : 28) {
                player.nextCheckpoint(source: .app)
            }
            .disabled(!player.canControl)
            .accessibilityValue(TimeFormat.string(player.position, tenths: false))
            if !large && player.session.count > 1 {
                button("forward.end.fill", "Next song", "nextSong", size: 19) {
                    player.skipSong(by: 1)
                }
            }
        }
        .buttonStyle(.borderless)
    }

    private func button(_ icon: String, _ title: String, _ id: String, size: CGFloat,
                        action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: size))
                .frame(maxWidth: .infinity, minHeight: large ? 100 : 58)
                .contentShape(Rectangle())
        }
        .accessibilityLabel(title)
        .accessibilityIdentifier(id)
    }
}

struct LargeControlsView: View {
    @EnvironmentObject private var player: PlayerService
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    private var stayAwake: Bool { player.isPlaying && phase == .active }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 26) {
                    Label(player.output, systemImage: "speaker.wave.2.fill")
                        .font(.headline).foregroundStyle(.secondary)
                    Text(player.currentSong?.title ?? "Checkpoints")
                        .font(.largeTitle.bold()).lineLimit(2)
                        .multilineTextAlignment(.center)
                    Text(TimeFormat.string(player.position, tenths: false))
                        .font(.system(size: 68, weight: .bold, design: .rounded)).monospacedDigit()
                    PlaybackButtons(large: true)
                    Text(player.problem ?? player.lastAction)
                        .font(.title3.weight(.semibold)).monospacedDigit()
                        .multilineTextAlignment(.center)
                    Button {
                        player.dropCheckpoint(source: .app)
                    } label: {
                        Label("Drop Checkpoint", systemImage: "bookmark.fill")
                            .font(.title3.bold())
                            .frame(maxWidth: .infinity, minHeight: 60)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(!player.canControl)
                    Text("The screen stays awake while playing. Set up and test while parked.")
                        .font(.footnote).foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .padding(24)
            }
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .navigationBarTitleDisplayMode(.inline)
        }
        .preferredColorScheme(.dark)
        .tint(.mint)
        .onAppear { UIApplication.shared.isIdleTimerDisabled = stayAwake }
        .onChange(of: stayAwake) { UIApplication.shared.isIdleTimerDisabled = stayAwake }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }
}
