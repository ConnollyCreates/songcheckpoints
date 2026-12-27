import SwiftUI
import SwiftData
import MediaPlayer
import UniformTypeIdentifiers
import CheckpointCore

struct LibraryView: View {
    var onStartPlayback: () -> Void
    @EnvironmentObject private var player: PlayerService
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL
    @Query(sort: \TrackRecord.createdAt, order: .reverse) private var tracks: [TrackRecord]
    @State private var status = LibraryAccess.status
    @State private var songs: [MPMediaItem] = []
    @State private var playlists: [MPMediaPlaylist] = []
    @State private var files: [AudioFile] = []
    @State private var search = ""
    @State private var scope: Scope = .playlists
    @AppStorage("library.playlistSelections.v1") private var playlistIDs = "[]"
    @State private var choices: [PlaylistChoice] = []
    @State private var choosingPlaylists = false
    private var chosen: PlaylistShelf { PlaylistShelf(raw: playlistIDs) }
    @State private var loaded = false
    @State private var pickingFile = false
    @ObservedObject private var shelf = RecordingShelf.shared
    @AppStorage("library.lastPlaylist") private var lastPlaylist = ""
    @State private var showingPacks = false
    @State private var follow = false
    @AppStorage("library.markedOnly") private var markedOnly = false
    @AppStorage("library.sortTitle") private var sortTitle = false
    @State private var importing = false
    @State private var message: String?
    @State private var removal: AudioFile?
    @State private var requesting = false

    enum Scope: String, CaseIterable, Identifiable {
        case songs = "Songs"
        case playlists = "Playlists"
        case files = "Files"
        case saved = "Saved"
        var id: String { rawValue }
    }

    var body: some View {
        NavigationStack {
            List {
                if search.isEmpty {
                    Section {
                        connectMusic
                        Button {
                            SoundCloudInbox.shared.request = .init(link: nil)
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: "waveform")
                                    .font(.headline).foregroundStyle(.orange)
                                    .frame(width: 36, height: 36)
                                    .background(.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("SoundCloud").font(.headline).foregroundStyle(.primary)
                                    Text("Find a profile or paste playlist links").font(.subheadline).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(.tertiary)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Open SoundCloud")
                        .accessibilityIdentifier("soundCloud")
                        Button { follow = true } label: {
                            Label("Follow Music", systemImage: "music.note.tv")
                        }
                        .accessibilityIdentifier("followMusic")
                        Button {
                            player.playDemo()
                            onStartPlayback()
                        } label: {
                            Label("Play offline example", systemImage: "steeringwheel")
                        }
                        .accessibilityIdentifier("wheelTest")
                        if let recent = playlists.first(where: { String($0.persistentID) == lastPlaylist }) {
                            Button { openPlaylist(recent.persistentID) } label: {
                                Label("Play again · \(recent.name ?? "Playlist")", systemImage: "play.circle.fill")
                                    .lineLimit(1)
                            }
                        }
                    }
                }
                Section {
                    Picker("Library", selection: $scope) {
                        ForEach(Scope.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                }
                Section {
                    switch scope {
                    case .files: fileRows
                    case .saved: savedRows
                    case .songs, .playlists:
                        if status == .authorized { musicRows }
                        else if !search.isEmpty || scope == .songs { permission }
                        else {
                            Text("Connect your Music library or open SoundCloud to add playlists. Your checkpoints follow each recording.")
                                .foregroundStyle(.secondary)
                        }
                    }
                } footer: {
                    if scope == .files {
                        Text("Choose an MP3, M4A or WAV in Files. Checkpoints keeps a private copy on this iPhone.")
                    } else if scope == .saved {
                        Text("Songs with checkpoints appear here. Use the same recording to reopen your cues.")
                    }
                }
            }
            .listSectionSpacing(16)
            .navigationTitle("Library")
            .sheet(isPresented: $choosingPlaylists) {
                PlaylistPicker(choices: choices, shelf: chosen) { next in
                    playlistIDs = next.raw
                    if let last = UInt64(lastPlaylist), !next.ids.contains(last) { lastPlaylist = "" }
                    scope = .playlists
                    search = ""
                }
            }
            .sheet(isPresented: $follow) { FollowMusicView() }
            .sheet(isPresented: $showingPacks) {
                CheckpointPacksView(records: tracks) { url in importSelected(.success([url])) }
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { showingPacks = true } label: {
                        Label("Packs", systemImage: "person.2")
                            .labelStyle(.titleAndIcon)
                    }
                    .accessibilityLabel("Checkpoint packs")
                    .accessibilityIdentifier("openPacks")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { pickingFile = true } label: {
                        Label("Import audio", systemImage: "square.and.arrow.down")
                    }
                    .disabled(importing)
                }
            }
            .searchable(text: $search, prompt: scope == .playlists ? "Search your playlists" : "Search songs and artists")
            .refreshable { reload() }
            .task { reloadIfNeeded() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { reloadIfNeeded() }
            }
            .fileImporter(isPresented: $pickingFile, allowedContentTypes: [.audio],
                          allowsMultipleSelection: true, onCompletion: importSelected)
            .alert("Library", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) {
                Button("OK", role: .cancel) { message = nil }
            } message: { Text(message ?? "") }
            .confirmationDialog("Remove this copy from Checkpoints?",
                                isPresented: Binding(get: { removal != nil }, set: { if !$0 { removal = nil } }),
                                titleVisibility: .visible, presenting: removal) { file in
                Button("Remove local copy", role: .destructive) { remove(file) }
                Button("Cancel", role: .cancel) {}
            } message: { file in
                Text("Your original file stays in Files. Import \(file.title) again to use its saved checkpoints.")
            }
        }
    }

    private var connectMusic: some View {
        Button {
            if status == .restricted || status == .denied {
                if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                return
            }
            requesting = true
            Task { @MainActor in
                if LibraryAccess.status == .notDetermined {
                    _ = await LibraryAccess.requestAuthorization()
                }
                reload()
                requesting = false
                if status == .authorized { choosingPlaylists = true }
            }
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "music.note.list").font(.headline).foregroundStyle(.pink)
                    .frame(width: 36, height: 36)
                    .background(.pink.opacity(0.12), in: RoundedRectangle(cornerRadius: 10))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Apple Music").font(.headline).foregroundStyle(.primary)
                    if status == .restricted || status == .denied {
                        Text("Allow Music in Settings").font(.subheadline).foregroundStyle(.secondary)
                    } else {
                        Text(chosen.ids.isEmpty ? "Choose playlists from this iPhone" : "Manage imported playlists")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if requesting { ProgressView() }
                else { Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(.tertiary) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(requesting)
        .accessibilityIdentifier("chooseMusic")
    }

    @ViewBuilder private var permission: some View {
        if !search.isEmpty { connectMusic }
        Text("Use the Apple Music button to allow access to songs and playlists on this iPhone.")
            .foregroundStyle(.secondary)
        importButton
    }

    @ViewBuilder private var musicRows: some View {
        let saved = savedMoments
        if scope == .songs {
            let matches = filteredMusic(saved)
            HStack {
                Button(markedOnly ? "Marked only" : "All songs") { markedOnly.toggle() }
                Spacer()
                Button(sortTitle ? "Title A-Z" : "Library order") { sortTitle.toggle() }
            }.buttonStyle(.borderless)
            if matches.isEmpty {
                Text(markedOnly ? "No marked songs here. Tap Marked only to show everything." : (search.isEmpty ? "Add songs to your library in Music, then pull down to refresh." : "No songs match."))
                    .foregroundStyle(.secondary)
            }
            ForEach(Array(matches.enumerated()), id: \.element.persistentID) { index, item in
                Button {
                    start(matches.map(PlaybackSong.music), at: index)
                } label: {
                    let key = LibraryAccess.key(for: item)
                    SongRow(song: .music(item),
                            times: shelf.moments(key: key, seconds: item.playbackDuration, personal: saved[key]))
                }
                .foregroundStyle(.primary)
            }
        } else {
            let imported = chosen.shown(in: choices)
            let matches = PlaylistShelf.available(imported, search: search)
            if matches.isEmpty {
                if imported.isEmpty {
                    Button("Choose playlists") { choosingPlaylists = true }
                    Text(choices.isEmpty ? "Your Music library hasn’t returned any playlists with songs. Pull to refresh." : "Pick any of the \(choices.count) available playlists.")
                        .foregroundStyle(.secondary)
                } else {
                    Text("No matching playlists.").foregroundStyle(.secondary)
                }
            }
            ForEach(matches) { choice in
                NavigationLink {
                    MusicPlaylistDetail(choice: choice, saved: saved) { request in
                        openPlaylist(choice.id, selection: request)
                    }
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "music.note.list").foregroundStyle(.pink)
                        Text(choice.name).lineLimit(2)
                        Spacer()
                        Text("\(choice.count)").foregroundStyle(.secondary).monospacedDigit()
                    }.frame(minHeight: 42)
                }
                .swipeActions(allowsFullSwipe: false) {
                    Button("Remove here", role: .destructive) {
                        playlistIDs = chosen.removing(choice.id).raw
                        if lastPlaylist == String(choice.id) { lastPlaylist = "" }
                    }
                }
            }
        }
    }

    private var importButton: some View {
        Button { pickingFile = true } label: {
            if importing { ProgressView("Importing audio…") }
            else { Label("Import from Files", systemImage: "folder.badge.plus") }
        }
        .disabled(importing)
        .buttonStyle(.borderless)
        .frame(minHeight: 36)
    }

    @ViewBuilder private var fileRows: some View {
        let saved = savedMoments
        let durations = Dictionary(tracks.map { ($0.key, $0.duration) }, uniquingKeysWith: max)
        let visible = files.filter { matchesSearch($0.title, "") }
        importButton
        ForEach(Array(visible.enumerated()), id: \.element.id) { index, file in
            Button {
                start(visible.map(PlaybackSong.file), at: index)
            } label: {
                let seconds = durations[file.key] ?? 0
                SongRow(title: file.title, artist: PlaybackSong.file(file).artist, duration: seconds,
                        times: shelf.moments(key: file.key, seconds: seconds, personal: saved[file.key]))
            }
            .foregroundStyle(.primary)
            .swipeActions(allowsFullSwipe: false) {
                Button("Remove", role: .destructive) { removal = file }
            }
        }
    }

    @ViewBuilder private var savedRows: some View {
        let saved = tracks.filter { !($0.checkpoints ?? []).isEmpty && matchesSearch($0.title, $0.artist) }
        if saved.isEmpty {
            Text(search.isEmpty ? "Drop a checkpoint to save a song here." : "No saved songs match.")
                .foregroundStyle(.secondary)
        }
        ForEach(saved) { track in
            Button { startSaved(track, in: saved) } label: {
                SongRow(title: track.title, artist: track.artist, duration: track.duration,
                        times: track.sortedCheckpoints.map(\.time))
            }
            .foregroundStyle(.primary)
        }
    }

    private var savedMoments: [String: [Double]] {
        Dictionary(tracks.map { ($0.key, $0.sortedCheckpoints.map(\.time)) }, uniquingKeysWith: +)
    }

    private func matchesSearch(_ title: String, _ artist: String) -> Bool {
        search.isEmpty || title.localizedStandardContains(search) || artist.localizedStandardContains(search)
    }

    private func filteredMusic(_ saved: [String: [Double]]) -> [MPMediaItem] {
        let result = songs.filter { item in
            guard matchesSearch(item.title ?? "", item.artist ?? "") else { return false }
            guard markedOnly else { return true }
            let key = LibraryAccess.key(for: item)
            return !shelf.moments(key: key, seconds: item.playbackDuration, personal: saved[key]).isEmpty
        }
        guard sortTitle else { return result }
        return result.sorted { ($0.title ?? "").localizedStandardCompare($1.title ?? "") == .orderedAscending }
    }

    private func reloadIfNeeded() {
        let access = LibraryAccess.status
        guard !loaded || access != status else { return }
        reload()
    }

    private func reload() {
        status = LibraryAccess.status
        if status == .authorized {
            songs = LibraryAccess.allSongs()
            playlists = LibraryAccess.playlists()
            choices = PlaylistShelf.available(playlists.compactMap { item -> PlaylistChoice? in
                guard item.mediaTypes.contains(.music) else { return nil }
                let amount = item.mediaTypes == .music ? item.count : item.items.filter { $0.mediaType.contains(.music) }.count
                return PlaylistChoice(id: item.persistentID, name: item.name ?? "Playlist", count: amount)
            })
        } else {
            choices = []
            songs = []
            playlists = []
        }
        do { files = try AudioFiles.shared.songs() }
        catch { message = error.localizedDescription }
        loaded = true
        DiagnosticsLog.shared.log("APP", "Loaded \(songs.count) songs, \(playlists.count) playlists, \(files.count) local files")
    }

    private func openPlaylist(_ id: UInt64, selection: PlaylistStart? = nil) {
        // A listener may edit the list in Music while Checkpoints is open.
        // Resolve the current order once at playback instead of copying it on setup.
        guard LibraryAccess.status == .authorized else { reload(); return }
        playlists = LibraryAccess.playlists()
        guard let latest = playlists.first(where: { $0.persistentID == id }) else {
            if lastPlaylist == String(id) { lastPlaylist = "" }
            message = "This playlist is no longer available. Choose another playlist."
            return
        }
        let songs = latest.items.filter { $0.mediaType.contains(.music) }.map(PlaybackSong.music)
        let startIndex: Int
        if let selection {
            guard let match = selection.index(in: songs.map(\.key)) else {
                message = "This song changed in Music. Refresh the playlist and choose a song again."
                return
            }
            startIndex = match
        } else {
            startIndex = 0
        }
        if !songs.isEmpty { lastPlaylist = String(latest.persistentID) }
        start(songs, at: startIndex)
    }

    private func start(_ songs: [PlaybackSong], at index: Int) {
        guard songs.indices.contains(index) else { message = "No playable songs here."; return }
        player.play(songs: songs, startAt: index)
        onStartPlayback()
    }

    private func startSaved(_ track: TrackRecord, in list: [TrackRecord]) {
        let byID = Dictionary(songs.map { (String($0.persistentID), $0) }, uniquingKeysWith: { first, _ in first })
        let filesByKey = Dictionary(files.map { ($0.key, $0) }, uniquingKeysWith: { first, _ in first })
        let playable = list.compactMap { record -> PlaybackSong? in
            if record.key == PlaybackSong.demoKey { return .demo }
            if let file = filesByKey[record.key] { return .file(file) }
            if let item = byID[record.libraryID] { return .music(item) }
            if record.key.hasPrefix("store:"), let item = songs.first(where: { LibraryAccess.key(for: $0) == record.key }) {
                return .music(item)
            }
            return nil
        }
        guard let index = playable.firstIndex(where: { $0.key == track.key }) else {
            message = track.key.hasPrefix("file:") ? AudioFiles.ImportError.missing.localizedDescription :
                "Check your Music library access and pull down to refresh. This song may have been removed."
            return
        }
        start(playable, at: index)
    }

    private func importSelected(_ result: Result<[URL], Error>) {
        switch result {
        case .failure(let error): message = error.localizedDescription
        case .success(let urls):
            guard !urls.isEmpty else { return }
            scope = .files
            search = ""
            importing = true
            Task { @MainActor in
                var imported: [AudioFile] = []
                var failures: [String] = []
                for url in urls {
                    do {
                        let song = try await AudioFiles.shared.importFile(url)
                        if !imported.contains(song) { imported.append(song) }
                    } catch { failures.append("\(url.lastPathComponent) — \(error.localizedDescription)") }
                }
                importing = false
                do { files = try AudioFiles.shared.songs() }
                catch { message = error.localizedDescription; return }
                if !failures.isEmpty { message = failures.prefix(3).joined(separator: "\n"); return }
                if !imported.isEmpty { start(imported.map(PlaybackSong.file), at: 0) }
            }
        }
    }

    private func remove(_ file: AudioFile) {
        do {
            if player.session.contains(where: { $0.key == file.key }) { player.stopSession() }
            try AudioFiles.shared.remove(file)
            files = try AudioFiles.shared.songs()
        } catch { message = error.localizedDescription }
    }
}

/// A song with its checkpoints drawn as a strip, so you can recognize it by shape.
struct SongRow: View {
    let title: String
    let artist: String
    let duration: Double
    let times: [Double]

    init(song: PlaybackSong, times: [Double]) {
        self.init(title: song.title, artist: song.artist, duration: song.duration, times: times)
    }

    init(title: String, artist: String, duration: Double, times: [Double]) {
        self.title = title
        self.artist = artist
        self.duration = duration
        self.times = times
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline) {
                Text(title).font(.headline.weight(.bold)).lineLimit(1)
                Spacer()
                if !times.isEmpty {
                    Text("\(times.count) \(times.count == 1 ? "moment" : "moments")")
                        .font(.footnote).foregroundStyle(.secondary).fixedSize()
                }
            }
            Text(artist).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
            if !times.isEmpty {
                MomentStrip(sections: SongMap.sections(times: times, duration: duration))
                    .frame(height: 12)
                    .padding(.top, 6)
            }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}
