import SwiftUI
import UIKit
import CheckpointCore

/// For a phone in a mount. Most of the screen is one Next button.
/// The screen stays on while playing, so the Apple Music trigger modes keep working in the foreground.
struct DriveView: View {
    @EnvironmentObject private var player: PlayerService
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase

    private var stayAwake: Bool { player.isPlaying && phase == .active }

    var body: some View {
        VStack(spacing: 2) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(player.currentSong?.title ?? "Checkpoints").font(.title3.weight(.bold))
                    Text(player.problem ?? player.lastAction)
                        .font(.footnote.monospacedDigit())
                        .foregroundStyle(.white.opacity(0.75))
                }
                .lineLimit(1)
                Spacer(minLength: 0)
                Button { dismiss() } label: {
                    BlockLabel(title: "Done", fill: Color(hex: 0x2B2927), height: 52).frame(width: 96)
                }
                .accessibilityIdentifier("Done")
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 10)

            nextButton

            HStack(spacing: 2) {
                control("Back", id: "jumpBack") { player.previousCheckpoint(source: .app) }
                    .disabled(!player.canControl)
                control(player.isPlaying ? "Pause" : "Play", id: "playPause") { player.togglePlayPause() }
                    .accessibilityValue(player.isPlaying ? "Playing" : "Paused")
                control("Mark", id: "driveMark") { player.dropCheckpoint(source: .app) }
                    .disabled(!player.canControl)
            }

            Text("Set up while parked. The screen stays on while playing.")
                .font(.footnote)
                .foregroundStyle(.white.opacity(0.75))
                .padding(.vertical, 8)
        }
        .foregroundStyle(.white)
        .buttonStyle(PressStyle())
        .background(Color.black.ignoresSafeArea())
        .preferredColorScheme(.dark)
        .sensoryFeedback(.impact(weight: .heavy), trigger: player.jumpCount)
        .sensoryFeedback(.success, trigger: player.markCount)
        .onAppear { UIApplication.shared.isIdleTimerDisabled = stayAwake }
        .onChange(of: stayAwake) { UIApplication.shared.isIdleTimerDisabled = stayAwake }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    private var nextButton: some View {
        let index = player.sectionIndex
        return Button { player.nextCheckpoint(source: .app) } label: {
            ZStack(alignment: .topLeading) {
                Theme.night(index)
                progressFill(for: index)
                VStack(alignment: .leading, spacing: 4) {
                    Text("Now: \(player.name(forSection: index))").font(.title2.weight(.semibold))
                    Spacer(minLength: 0)
                    Text("Tap anywhere here for").font(.title2.weight(.semibold))
                    Text(player.nextName)
                        .font(.display(124))
                        .minimumScaleFactor(0.35)
                }
                .lineLimit(1)
                .foregroundStyle(Theme.color(index))
                .padding(20)
            }
        }
        .disabled(!player.canControl)
        .animation(Theme.shift, value: index)
        .accessibilityLabel("Next, \(player.nextName)")
        .accessibilityValue(TimeFormat.string(player.position, tenths: false))
        .accessibilityIdentifier("jumpForward")
    }

    private func progressFill(for index: Int) -> some View {
        GeometryReader { geometry in
            TimelineView(.animation(minimumInterval: 1 / 15, paused: !player.isPlaying)) { _ in
                let section = player.sections.first { $0.index == index }
                Rectangle()
                    .fill(Theme.color(index).opacity(0.16))
                    .frame(height: geometry.size.height * CGFloat(section?.progress(at: player.livePosition) ?? 0))
            }
        }
        .accessibilityHidden(true)
    }

    private func control(_ title: String, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.title2.weight(.bold))
                .frame(maxWidth: .infinity, minHeight: 116)
                .background(Color(hex: 0x211F1E))
        }
        .accessibilityIdentifier(id)
    }
}
