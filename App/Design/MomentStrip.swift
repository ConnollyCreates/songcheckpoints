import SwiftUI
import CheckpointCore

/// A whole recording as one bar, split at its checkpoints. The library and the player share it.
struct MomentStrip: View {
    let sections: [SongSection]
    private let gap: CGFloat = 2

    var body: some View {
        GeometryReader { geometry in
            let total = max(sections.reduce(0) { $0 + $1.length }, 0.001)
            let usable = max(0, geometry.size.width - gap * CGFloat(max(sections.count - 1, 0)))
            HStack(spacing: gap) {
                ForEach(sections) { section in
                    Rectangle()
                        .fill(Theme.color(section.index))
                        .frame(width: max(1, usable * CGFloat(section.length / total)))
                }
            }
        }
        .accessibilityHidden(true)
    }
}

/// The strip with a playhead you can drag.
struct ScrubStrip: View {
    @EnvironmentObject private var player: PlayerService
    @State private var preview: Double?

    private var shown: Double { preview ?? player.livePosition }
    private var isStill: Bool { !player.isPlaying && preview == nil }

    var body: some View {
        VStack(spacing: 2) {
            GeometryReader { geometry in
                let width = max(1, geometry.size.width)
                ZStack(alignment: .leading) {
                    MomentStrip(sections: player.sections)
                        .frame(height: 18)
                        .animation(Theme.shift, value: player.checkpointRecords.count)
                    TimelineView(.animation(minimumInterval: 1 / 30, paused: isStill)) { _ in
                        Rectangle()
                            .fill(.primary)
                            .frame(width: 4, height: 34)
                            .offset(x: width * CGFloat(min(1, max(0, shown / max(1, player.duration)))) - 2)
                    }
                }
                .frame(maxHeight: .infinity)
                .contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0)
                    .onChanged { drag in
                        preview = Double(min(1, max(0, drag.location.x / width))) * player.duration
                    }
                    .onEnded { _ in
                        if let preview { player.scrub(to: preview) }
                        preview = nil
                    })
            }
            .frame(height: 44)

            TimelineView(.animation(minimumInterval: 0.25, paused: isStill)) { _ in
                HStack {
                    Text(TimeFormat.string(shown, tenths: false))
                    Spacer()
                    Text(TimeFormat.string(player.duration.rounded(), tenths: false))
                }
                .font(.footnote.monospacedDigit())
                .foregroundStyle(.secondary)
            }
        }
        .disabled(!player.canControl || player.duration == 0)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Playback position")
        .accessibilityValue(TimeFormat.string(player.position))
        .accessibilityAdjustableAction { action in
            player.scrub(to: player.position + (action == .increment ? 5 : -5))
        }
    }
}
