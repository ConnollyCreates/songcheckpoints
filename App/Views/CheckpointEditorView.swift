import SwiftUI
import SwiftData
import CheckpointCore

/// Line a checkpoint up by ear: drag the ruler, let go, and hear it from one second before.
struct CheckpointEditorView: View {
    @Bindable var checkpoint: CheckpointRecord
    let colorIndex: Int

    @EnvironmentObject private var player: PlayerService
    @Environment(\.dismiss) private var dismiss
    @State private var deleteOnClose = false
    @State private var saveFailed = false

    private var songDuration: Double? {
        let value = checkpoint.track?.duration ?? player.duration
        return value > 0 ? value : nil
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                HStack {
                    Text(checkpoint.label.isEmpty ? "Name it" : checkpoint.label)
                        .font(.display(46))
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                    Spacer()
                    Button(action: done) {
                        BlockLabel(title: "Done", height: 48).frame(width: 96)
                    }
                    .accessibilityIdentifier("Done")
                }

                VStack(spacing: 6) {
                    TextField("", text: $checkpoint.label, prompt: Text("Drop, Chorus, Verse 2").foregroundColor(Theme.ink.opacity(0.65)))
                        .font(.body.weight(.semibold))
                        .padding(.horizontal, 14)
                        .frame(height: 48)
                        .border(Theme.ink, width: 2)
                        .accessibilityLabel("Name")
                        .accessibilityIdentifier("checkpointLabel")
                    HStack(spacing: 6) {
                        ForEach(Theme.quickNames + ["Build"], id: \.self) { name in
                            Button { checkpoint.label = name } label: {
                                Text(name)
                                    .font(.callout.weight(.bold))
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.7)
                                    .foregroundStyle(checkpoint.label == name ? Color.white : Theme.ink)
                                    .frame(maxWidth: .infinity, minHeight: 44)
                                    .background(checkpoint.label == name ? Theme.ink : Theme.ink.opacity(0.12))
                            }
                            .accessibilityLabel("Name it \(name)")
                        }
                    }
                }

                Text(TimeFormat.string(checkpoint.time))
                    .font(.system(size: 50, weight: .bold).monospacedDigit())
                    .contentTransition(.numericText())

                TimeRuler(time: $checkpoint.time, duration: songDuration) { hear() }
                    .frame(height: 80)
                    .padding(.horizontal, -20)

                Text("Drag to adjust. Let go to hear it from one second before.")
                    .font(.footnote.weight(.medium))
                    .multilineTextAlignment(.center)

                HStack(spacing: 6) {
                    nudge(-0.1, title: "\u{2212}0.1 s")
                    Button(action: hear) { BlockLabel(title: "Hear it", height: 54) }
                    nudge(0.1, title: "+0.1 s")
                }

                HStack {
                    Button("Use current spot") {
                        checkpoint.time = CheckpointMath.clamp(player.livePosition, duration: songDuration)
                    }
                    Spacer()
                    Button("Delete") {
                        deleteOnClose = true
                        dismiss()
                    }
                    .accessibilityIdentifier("Delete Checkpoint")
                }
                .font(.callout.weight(.bold))
                .frame(minHeight: 44)
            }
            .padding(20)
        }
        .scrollBounceBehavior(.basedOnSize)
        .foregroundStyle(Theme.ink)
        .tint(Theme.ink)
        .buttonStyle(PressStyle())
        .presentationDetents([.height(580), .large])
        .presentationBackground(Theme.color(colorIndex))
        .sensoryFeedback(.selection, trigger: Int((checkpoint.time * 10).rounded()))
        .alert("Couldn’t save this checkpoint", isPresented: $saveFailed) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("Keep the editor open, check available storage and try Done again.")
        }
        .onDisappear {
            if deleteOnClose {
                CheckpointStore.delete(checkpoint)
            } else if Persistence.context.hasChanges {
                // Also retain edits when the sheet was swiped down.
                CheckpointStore.save()
            }
            player.reloadCheckpoints()
        }
    }

    private func done() {
        // An immediate relaunch can interrupt the dismissal animation
        // before onDisappear. Commit the label and time first.
        guard CheckpointStore.save() else {
            saveFailed = true
            return
        }
        dismiss()
    }

    private func hear() { player.preview(at: checkpoint.time, leadIn: 1) }

    private func nudge(_ delta: Double, title: String) -> some View {
        Button {
            withAnimation(Theme.pop) {
                checkpoint.time = CheckpointMath.nudge(checkpoint.time, by: delta, duration: songDuration)
            }
            hear()
        } label: {
            BlockLabel(title: title, fill: Theme.ink.opacity(0.12), text: Theme.ink, height: 54)
        }
    }
}

/// A ruler that slides under a fixed pointer. One second is 120 points, so a tenth is easy to hit.
private struct TimeRuler: View {
    @Binding var time: Double
    let duration: Double?
    var onRelease: () -> Void

    @State private var dragStart: Double?
    private let pointsPerSecond: Double = 120

    var body: some View {
        Canvas { context, size in
            let center = Double(size.width) / 2
            let first = Int(((time - center / pointsPerSecond) * 10).rounded(.down))
            let last = Int(((time + center / pointsPerSecond) * 10).rounded(.up))
            for tenth in max(0, first)...max(0, last) {
                let x = center + (Double(tenth) / 10 - time) * pointsPerSecond
                let isSecond = tenth % 10 == 0
                let tick = CGRect(x: x - (isSecond ? 1.5 : 1), y: 0, width: isSecond ? 3 : 2, height: isSecond ? 46 : 22)
                context.fill(Path(tick), with: .color(Theme.ink))
            }
            let pointer = CGRect(x: center - 2, y: 3, width: 4, height: 70)
            context.fill(Path(pointer.insetBy(dx: -3, dy: -3)), with: .color(Theme.ink))
            context.fill(Path(pointer), with: .color(.white))
        }
        .contentShape(Rectangle())
        .gesture(
            DragGesture(minimumDistance: 2)
                .onChanged { value in
                    let start = dragStart ?? time
                    dragStart = start
                    time = CheckpointMath.clamp(start - Double(value.translation.width) / pointsPerSecond, duration: duration)
                }
                .onEnded { _ in
                    dragStart = nil
                    onRelease()
                }
        )
        .accessibilityElement()
        .accessibilityLabel("Checkpoint time")
        .accessibilityValue(TimeFormat.string(time))
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: time = CheckpointMath.nudge(time, by: 0.1, duration: duration)
            case .decrement: time = CheckpointMath.nudge(time, by: -0.1, duration: duration)
            @unknown default: return
            }
            onRelease()
        }
    }
}
