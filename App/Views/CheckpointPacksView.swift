import SwiftUI
import UniformTypeIdentifiers
import CheckpointCore

struct CheckpointPacksView: View {
    let records: [TrackRecord]
    @ObservedObject private var shelf = RecordingShelf.shared
    @EnvironmentObject private var player: PlayerService
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var preview: CheckpointPack?
    @State private var note = ""
    @State private var picking = false
    @State private var removing = false
    @State private var outgoing: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Label("\(shelf.snapshot.entries.count) shared recordings", systemImage: "person.2.fill")
                    Text("Matching tracks load their checkpoints when you press play. Your personal changes always win.")
                        .font(.subheadline)
                    if !shelf.snapshot.entries.isEmpty {
                        Button("Remove shared checkpoints", role: .destructive) { removing = true }
                    }
                } footer: {
                    Text("Use this page for Music and Files. SoundCloud has its own packs inside its player.")
                }
                Section("Add a pack") {
                    Button("Open JSON file", systemImage: "doc") { picking = true }
                        .accessibilityIdentifier("readPack")
                    TextField("Or paste checkpoint text", text: $text, axis: .vertical)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .lineLimit(2...5)
                        .accessibilityIdentifier("packText")
                        .onChange(of: text) { _, _ in preview = nil; note = "" }
                    Button("Review pack") { review(Data(text.utf8)) }.disabled(text.isEmpty)
                    if let preview {
                        let entries = preview.tracks.filter(\.isDeviceRecording)
                        let replaced = entries.filter { shelf.snapshot.entries[$0.key] != nil }.count
                        Text("“\(preview.name)”").font(.headline)
                        Text("\(entries.count) recordings · \(entries.reduce(0) { $0 + $1.points.count }) cues · \(replaced) shared updates")
                        Text("Unverified sender. Add only packs you trust. Only Music and Files entries will be added.")
                            .font(.footnote).foregroundStyle(.secondary)
                        Button("Add checkpoints") { add(preview) }
                            .accessibilityIdentifier("acceptPack")
                    }
                    if !note.isEmpty { Text(note).font(.callout).accessibilityIdentifier("packNote") }
                }
                Section {
                    Button("Prepare my checkpoints") {
                        outgoing = nil
                        do {
                            let pack = try RecordingShelf.export(records)
                            outgoing = String(decoding: try pack.encoded(), as: UTF8.self)
                            note = ""
                        } catch { note = error.localizedDescription }
                    }
                    if let outgoing {
                        ShareLink(item: outgoing) { Label("Share checkpoint text", systemImage: "square.and.arrow.up") }
                        DisclosureGroup("Review text") {
                            Text(outgoing).font(.caption.monospaced()).textSelection(.enabled)
                        }
                    }
                } header: { Text("Make a pack") }
                footer: {
                    Text("Includes times, labels, recording identifiers and lengths of eligible marked Music and Files tracks. Device-only Music IDs, audio, playlist names and play history are excluded.")
                }
            }
            .navigationTitle("Checkpoint packs")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .confirmationDialog("Remove all accepted packs? Your personal checkpoints stay.",
                                isPresented: $removing, titleVisibility: .visible) {
                Button("Remove shared checkpoints", role: .destructive) {
                    shelf.restore(.init())
                    player.reloadCheckpoints()
                    note = "Shared checkpoints removed."
                }
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.json]) { result in
                preview = nil
                do {
                    let url = try result.get()
                    let access = url.startAccessingSecurityScopedResource()
                    defer { if access { url.stopAccessingSecurityScopedResource() } }
                    let file = try FileHandle(forReadingFrom: url)
                    defer { try? file.close() }
                    review(try file.read(upToCount: CheckpointPack.maxBytes + 1) ?? Data())
                } catch { note = error.localizedDescription }
            }
        }
    }

    private func review(_ data: Data) {
        note = ""
        preview = nil
        do {
            let pack = try CheckpointPack.read(data)
            guard pack.tracks.contains(where: \.isDeviceRecording) else { throw CheckpointPack.Problem.unsupported }
            preview = pack
        } catch { note = error.localizedDescription }
    }

    private func add(_ pack: CheckpointPack) {
        do {
            try shelf.add(pack)
            player.reloadCheckpoints()
            preview = nil
            note = "Ready. Choose a playlist or file in your library."
        } catch { note = error.localizedDescription }
    }
}
