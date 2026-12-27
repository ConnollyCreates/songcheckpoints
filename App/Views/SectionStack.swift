import SwiftUI
import CheckpointCore

/// The song as a stack of sections. It fills the space when there are a few and scrolls when there are many.
struct SectionStack: View {
    var onEdit: (CheckpointRecord) -> Void

    @EnvironmentObject private var player: PlayerService
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ScaledMetric private var rowHeight: CGFloat = 48
    private let minimumOpenHeight: CGFloat = 200

    private var shift: Animation? { reduceMotion ? nil : Theme.shift }

    var body: some View {
        GeometryReader { geometry in
            let sections = player.sections
            let closed = rowHeight * CGFloat(max(sections.count - 1, 0))
            let openHeight = max(minimumOpenHeight, geometry.size.height - closed)

            ScrollViewReader { proxy in
                ScrollView {
                    VStack(spacing: 0) {
                        ForEach(sections) { section in
                            let isOpen = section.index == player.sectionIndex
                            SectionRow(section: section, isOpen: isOpen, onEdit: onEdit)
                                .frame(height: isOpen ? openHeight : rowHeight)
                                .clipped()
                                .id(section.id)
                        }
                    }
                    .animation(shift, value: player.sectionIndex)
                    .animation(shift, value: sections.count)
                }
                .scrollIndicators(.hidden)
                .scrollBounceBehavior(.basedOnSize)
                .onChange(of: player.sectionIndex) { _, index in
                    withAnimation(shift) { proxy.scrollTo(index, anchor: .center) }
                }
            }
        }
    }
}

private struct SectionRow: View {
    let section: SongSection
    let isOpen: Bool
    var onEdit: (CheckpointRecord) -> Void

    @EnvironmentObject private var player: PlayerService

    private var checkpoint: CheckpointRecord? {
        player.checkpointRecords.indices.contains(section.index) ? player.checkpointRecords[section.index] : nil
    }
    private var name: String { player.name(forSection: section.index) }

    var body: some View {
        ZStack(alignment: .topLeading) {
            Theme.color(section.index)
            if isOpen {
                openContent.transition(.opacity)
            } else {
                closedContent.transition(.opacity)
            }
        }
        .foregroundStyle(Theme.ink)
        .buttonStyle(PressStyle())
    }

    // MARK: Closed

    private var closedContent: some View {
        HStack(spacing: 0) {
            Button { player.preview(at: section.start, leadIn: 0) } label: {
                HStack {
                    Text(name)
                        .font(.system(.title2, weight: .bold).width(.condensed))
                        .lineLimit(1)
                    Spacer()
                    Text(TimeFormat.string(section.start, tenths: false))
                        .font(.callout.weight(.medium).monospacedDigit())
                }
                .padding(.leading, 20)
                .frame(maxHeight: .infinity)
            }
            .disabled(!player.canControl)
            .accessibilityLabel("Play \(name) at \(TimeFormat.string(section.start))")
            .accessibilityIdentifier(section.index < 0 ? "intro" : "cue\(section.index)")
            editButton
        }
        .opacity(section.index < player.sectionIndex ? 0.78 : 1)
        .padding(.trailing, 8)
    }

    @ViewBuilder
    private var editButton: some View {
        if let checkpoint, player.sharedFrom == nil {
            Button { onEdit(checkpoint) } label: {
                Image(systemName: "slider.horizontal.3")
                    .font(.body.weight(.bold))
                    .frame(width: 48, height: 44)
            }
            .accessibilityLabel("Edit \(checkpoint.label.isEmpty ? "checkpoint \(section.index + 1)" : checkpoint.label)")
            .accessibilityIdentifier("editPoint\(section.index)")
        } else {
            Color.clear.frame(width: 12, height: 1)
        }
    }

    // MARK: Open

    private var openContent: some View {
        ZStack(alignment: .topLeading) {
            progressFill
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    countdown
                    Spacer()
                    editButton
                }
                .frame(minHeight: 44)
                Spacer(minLength: 0)
                if let checkpoint, checkpoint.label.isEmpty, player.sharedFrom == nil {
                    nameChips(for: checkpoint)
                }
                Text(name)
                    .font(.display(88))
                    .lineLimit(1)
                    .minimumScaleFactor(0.35)
            }
            .padding(.leading, 20)
            .padding(.trailing, 8)
            .padding(.vertical, 8)
        }
    }

    private var progressFill: some View {
        GeometryReader { geometry in
            TimelineView(.animation(minimumInterval: 1 / 30, paused: !player.isPlaying)) { _ in
                Rectangle()
                    .fill(Theme.ink.opacity(0.13))
                    .frame(height: geometry.size.height * CGFloat(section.progress(at: player.livePosition)))
            }
        }
        .accessibilityHidden(true)
    }

    private var countdown: some View {
        TimelineView(.animation(minimumInterval: 0.25, paused: !player.isPlaying)) { _ in
            let left = max(0, section.end - player.livePosition).rounded(.up)
            let isLast = section.index + 1 >= player.checkpointRecords.count
            Text("\(TimeFormat.string(left, tenths: false)) until \(isLast ? "the end" : player.name(forSection: section.index + 1))")
                .font(.callout.weight(.semibold).monospacedDigit())
                .lineLimit(1)
        }
    }

    private func nameChips(for checkpoint: CheckpointRecord) -> some View {
        HStack(spacing: 6) {
            ForEach(Theme.quickNames, id: \.self) { choice in
                Button { player.rename(checkpoint, to: choice) } label: {
                    Text(choice)
                        .font(.callout.weight(.bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14)
                        .frame(height: 44)
                        .background(Theme.ink)
                }
                .accessibilityLabel("Name it \(choice)")
            }
            Button { player.delete(checkpoint) } label: {
                Text("Undo")
                    .font(.callout.weight(.bold))
                    .underline()
                    .padding(.horizontal, 10)
                    .frame(height: 44)
            }
        }
        .lineLimit(1)
        .transition(.scale(scale: 0.8, anchor: .bottomLeading).combined(with: .opacity))
    }
}
