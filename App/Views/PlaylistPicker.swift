import SwiftUI
import MediaPlayer
import CheckpointCore

struct PlaylistPicker: View {
    let available: [PlaylistChoice]
    let shelf: PlaylistShelf
    let confirm: (PlaylistShelf) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var picked: Set<UInt64>
    @State private var search = ""

    init(choices: [PlaylistChoice], shelf: PlaylistShelf, confirm: @escaping (PlaylistShelf) -> Void) {
        let options = PlaylistShelf.available(choices)
        self.available = options
        self.shelf = shelf
        self.confirm = confirm
        _picked = State(initialValue: Set(shelf.shown(in: options).map(\.id)))
    }

    var body: some View {
        let visible = PlaylistShelf.available(available, search: search)
        let shown = Set(visible.map(\.id))
        let selectedAll = shown.isSubset(of: picked)
        let firstTime = shelf.shown(in: available).isEmpty
        NavigationStack {
            List {
                Section {
                    HStack(spacing: 13) {
                        Image(systemName: "music.note.list").font(.title2).foregroundStyle(.pink)
                        VStack(alignment: .leading) {
                            Text("Apple Music").font(.headline)
                            Text("\(available.count) available on this iPhone")
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                } footer: {
                    Text("Changes stay in Checkpoints. Removing a playlist here keeps the saved moments on its songs.")
                }
                Section {
                    ForEach(visible) { option in
                        let selected = picked.contains(option.id)
                        Button {
                            if selected { picked.remove(option.id) } else { picked.insert(option.id) }
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                                    .font(.title2).foregroundStyle(selected ? Color.accentColor : Color.secondary)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(option.name).fontWeight(.medium).foregroundStyle(.primary).lineLimit(2)
                                    Text(option.count == 1 ? "1 song" : "\(option.count) songs")
                                        .font(.subheadline).foregroundStyle(.secondary)
                                }
                                Spacer()
                            }
                            .frame(minHeight: 48)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("choosePlaylist\(option.id)")
                        .accessibilityValue(selected ? "Selected" : "Not selected")
                    }
                    if visible.isEmpty {
                        Text(available.isEmpty ? "Add playlists with songs to your library in Music, then refresh." : "No matching playlists.")
                            .foregroundStyle(.secondary)
                    }
                } header: {
                    HStack {
                        Text("Playlists")
                        Spacer()
                        if !visible.isEmpty {
                            Button(selectedAll ? "Clear visible" : (search.isEmpty ? "Select all" : "Select matches")) {
                                if selectedAll { picked.subtract(shown) } else { picked.formUnion(shown) }
                            }
                            .frame(minHeight: 44)
                            .textCase(nil)
                            .accessibilityIdentifier("selectVisiblePlaylists")
                        }
                    }
                }
            }
            .navigationTitle("Choose playlists")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $search, prompt: "Find a playlist")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
            .safeAreaInset(edge: .bottom) {
                Button {
                    confirm(shelf.applying(picked, available: available))
                    dismiss()
                } label: {
                    Text(firstTime ? (picked.count == 1 ? "Import 1 playlist" : "Import \(picked.count) playlists") :
                        "Save selection · \(picked.count)")
                        .font(.headline).frame(maxWidth: .infinity, minHeight: 36)
                }
                .accessibilityIdentifier("savePlaylistSelection")
                .buttonStyle(.borderedProminent)
                .disabled(firstTime && picked.isEmpty)
                .padding(.horizontal).padding(.vertical, 10)
                .background(.regularMaterial)
            }
        }
    }
}

struct MusicPlaylistDetail: View {
    let choice: PlaylistChoice
    let counts: [String: Int]
    let play: (PlaylistStart?) -> Void
    @ObservedObject private var shared = RecordingShelf.shared
    @State private var items: [MPMediaItem] = []
    @State private var search = ""
    @State private var marked = false
    @Environment(\.scenePhase) private var scenePhase

    private func count(_ item: MPMediaItem) -> Int {
        let key = LibraryAccess.key(for: item)
        let personal = counts[key, default: 0]
        if personal > 0 { return personal }
        return shared.entry(key: key, seconds: item.playbackDuration)?.points.count ?? 0
    }

    private func reload() {
        guard LibraryAccess.status == .authorized,
              let current = LibraryAccess.playlists().first(where: { $0.persistentID == choice.id }) else {
            items = []
            return
        }
        items = current.items.filter { $0.mediaType.contains(.music) }
    }

    var body: some View {
        let rows = items.indices.filter { i in
            let item = items[i]
            if marked && count(item) == 0 { return false }
            return search.isEmpty || [item.title, item.artist].compactMap { $0 }.joined(separator: " ").localizedStandardContains(search)
        }
        List {
            Section {
                HStack {
                    Button { play(nil) } label: { Label("Play all", systemImage: "play.fill") }
                        .buttonStyle(.borderedProminent).disabled(items.isEmpty)
                    Spacer()
                    Button {
                        marked.toggle()
                    } label: {
                        Label(marked ? "Marked only" : "All songs", systemImage: marked ? "bookmark.fill" : "music.note")
                    }.buttonStyle(.bordered)
                }
            }
            Section {
                ForEach(rows, id: \.self) { index in
                    if items.indices.contains(index) {
                        let song = items[index]
                        Button {
                            if let start = PlaylistStart(items.map { LibraryAccess.key(for: $0) }, index: index) {
                                play(start)
                            }
                        } label: {
                            SongRow(song: .music(song), count: count(song))
                        }.foregroundStyle(.primary)
                    }
                }
                if rows.isEmpty {
                    Text(items.isEmpty ? "No songs available. Refresh after checking Music." :
                        (marked ? "No marked songs match. Tap Marked only to show all." : "No songs match."))
                        .foregroundStyle(.secondary)
                }
            } header: {
                Text("\(rows.count) of \(items.count) songs")
            }
        }
        .navigationTitle(choice.name)
        .searchable(text: $search, prompt: "Find a song or artist")
        .refreshable { reload() }
        .onAppear { reload() }
        .onChange(of: scenePhase) { _, state in if state == .active { reload() } }
    }
}
