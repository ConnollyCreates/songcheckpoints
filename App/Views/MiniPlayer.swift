import SwiftUI

/// What's playing, in the color of the section it's in. Sits above the tab bar in Library.
struct MiniPlayer: View {
    var onOpen: () -> Void
    @EnvironmentObject private var player: PlayerService

    var body: some View {
        HStack(spacing: 0) {
            Button(action: onOpen) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(player.name(forSection: player.sectionIndex)).font(.display(26))
                    Text(player.currentSong?.title ?? "").font(.subheadline)
                }
                .lineLimit(1)
                .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
            }
            .accessibilityHint("Opens Now Playing")
            Button { player.togglePlayPause() } label: {
                Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
                    .contentTransition(.symbolEffect(.replace))
                    .frame(width: 54, height: 60)
            }
            .accessibilityLabel(player.isPlaying ? "Pause" : "Play")
            Button { player.nextCheckpoint(source: .app) } label: {
                Image(systemName: "forward.end.fill").frame(width: 58, height: 60)
            }
            .disabled(!player.canControl)
            .accessibilityLabel("Next checkpoint")
        }
        .font(.title2.weight(.bold))
        .buttonStyle(PressStyle())
        .foregroundStyle(Theme.ink)
        .padding(.leading, 20)
        .padding(.trailing, 6)
        .background(Theme.color(player.sectionIndex))
        .animation(Theme.shift, value: player.sectionIndex)
    }
}
