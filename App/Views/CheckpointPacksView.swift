import SwiftUI
import UniformTypeIdentifiers
import CheckpointCore

struct CheckpointPacksView: View {
    let records: [TrackRecord]
    let playExample: (URL) -> Void
    @ObservedObject private var shelf = RecordingShelf.shared
    @EnvironmentObject private var player: PlayerService
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var preview: CheckpointPack?
    @State private var bundled = false
    @State private var exampleReady = false
    @State private var cloudKeys = Set<String>()
    @State private var note = ""
    @State private var picking = false
    @State private var removing = false
    @State private var outgoing: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Label("\(shelf.snapshot.entries.count + cloudKeys.count) shared recordings", systemImage: "person.2.fill")
                    Text("Music & Files · \(shelf.snapshot.entries.count)      SoundCloud · \(cloudKeys.count)")
                        .font(.subheadline).foregroundStyle(.secondary)
                    if !shelf.snapshot.entries.isEmpty || !cloudKeys.isEmpty {
                        Button("Remove shared checkpoints", role: .destructive) { removing = true }
                    }
                } footer: {
                    Text("Approve once for all three sources. Matches load as you play. Your own edits always win.")
                }
                if let preview {
                    confirmation(preview)
                } else if !note.isEmpty || exampleReady {
                    Section {
                        if !note.isEmpty { Text(note).font(.callout).accessibilityIdentifier("packNote") }
                        if exampleReady {
                            Button("Play included file", systemImage: "play.circle.fill") {
                                guard let url = Bundle.main.url(forResource: "SignalRun", withExtension: "m4a") else {
                                    note = "The example recording is missing."
                                    return
                                }
                                dismiss()
                                playExample(url)
                            }
                            .accessibilityIdentifier("playPackFile")
                            Text("Adds a copy of Signal Run to Files on this iPhone. For the other 11 recordings, open SoundCloud and try the Apollo playlist.")
                                .font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
                Section("Add a pack") {
                    Button("Open JSON file", systemImage: "doc") { picking = true }
                        .accessibilityIdentifier("readPack")
                    Button("Review example pack", systemImage: "headphones") {
                        do {
                            guard let path = Bundle.main.url(forResource: "PlaylistStarter", withExtension: "json")
                            else { throw CheckpointPack.Problem.invalid }
                            review(try Data(contentsOf: path), isExample: true)
                        } catch { note = error.localizedDescription }
                    }
                    .accessibilityIdentifier("examplePack")
                    TextField("Or paste checkpoint text", text: $text, axis: .vertical)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .lineLimit(2...5)
                        .accessibilityIdentifier("packText")
                        .onChange(of: text) { _, _ in preview = nil; note = ""; exampleReady = false }
                    Button("Review text") { review(Data(text.utf8)) }.disabled(text.isEmpty)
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
                    Text("Share your Music and Files recording IDs, lengths, times and labels. Audio, device-only Music IDs, playlist names and play history stay here. Share SoundCloud marks in its player.")
                }
            }
            .navigationTitle("Checkpoint packs")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .onAppear { refreshCloud() }
            .confirmationDialog("Choose which shared checkpoints to remove. Personal marks stay.",
                                isPresented: $removing, titleVisibility: .visible) {
                if !shelf.snapshot.entries.isEmpty {
                    Button("Remove Music and Files packs", role: .destructive) {
                        shelf.restore(.init())
                        player.reloadCheckpoints()
                        preview = nil
                        exampleReady = false
                        note = "Music and Files packs removed."
                    }
                }
                if !cloudKeys.isEmpty {
                    Button("Remove SoundCloud packs", role: .destructive) {
                        preview = nil
                        exampleReady = false
                        do {
                            try shelf.removeCloudPacks()
                            refreshCloud()
                            note = "SoundCloud packs removed. Built-in examples remain available."
                        } catch { note = error.localizedDescription }
                    }
                }
            }
            .fileImporter(isPresented: $picking, allowedContentTypes: [.json]) { result in
                preview = nil
                exampleReady = false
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

    private func confirmation(_ pack: CheckpointPack) -> some View {
        let rows = pack.tracks
        let replaced = rows.filter { shelf.snapshot.entries[$0.key] != nil || cloudKeys.contains($0.key) }.count
        let count = rows.reduce(0) { $0 + $1.points.count }
        let music = rows.filter { $0.key.hasPrefix("store:") }.count
        let files = rows.filter { $0.key.hasPrefix("file:") }.count
        return Section("Review") {
            Text(pack.name).font(.headline)
            Text("\(rows.count) recordings · \(count) cues")
            Text("Music · \(music)    Files · \(files)    SoundCloud · \(rows.count - music - files)")
                .font(.subheadline).foregroundStyle(.secondary)
            if replaced > 0 {
                Text("\(replaced) existing shared entries will be replaced.").font(.subheadline)
            }
            Text(bundled ? "Project examples for our original file and public historical speech." :
                "Unverified sender. Only approve checkpoints you trust.")
                .font(.footnote).foregroundStyle(.secondary)
            DisclosureGroup("Review times and labels") {
                ForEach(rows, id: \.key) { row in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(row.key).font(.caption.monospaced())
                        Text(row.points.map { TimeFormat.string($0.time) + " " + $0.label }.joined(separator: " · "))
                            .font(.footnote)
                    }
                }
            }
            Button("Add checkpoints") { add(pack) }
                .accessibilityIdentifier("acceptPack")
            Button("Cancel review", role: .cancel) { preview = nil; note = "" }
            if !note.isEmpty { Text(note).font(.callout).foregroundStyle(.secondary) }
        }
    }

    private func refreshCloud() {
        do { cloudKeys = try shelf.cloudPacks().keys }
        catch { note = "The SoundCloud collection couldn’t be read. Your data has not been changed." }
    }

    private func review(_ data: Data, isExample: Bool = false) {
        note = ""
        preview = nil
        bundled = isExample
        exampleReady = false
        do { preview = try CheckpointPack.read(data) }
        catch { note = error.localizedDescription }
    }

    private func add(_ pack: CheckpointPack) {
        do {
            try shelf.add(pack)
            player.reloadCheckpoints()
            preview = nil
            exampleReady = bundled
            note = "Ready. Open a matching playlist or file."
            refreshCloud()
        } catch { note = error.localizedDescription }
    }
}
