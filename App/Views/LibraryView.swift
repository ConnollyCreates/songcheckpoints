import SwiftUI
import SwiftData
import MediaPlayer
import UniformTypeIdentifiers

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
    @State private var scope: Scope = .songs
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
                        WheelTestCard {
                            player.playDemo()
                            onStartPlayback()
                        }
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                    }
                    Section {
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
                                    Text("Open a public playlist or track").font(.subheadline).foregroundStyle(.secondary)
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
                        if let recent = playlists.first(where: { String($0.persistentID) == lastPlaylist }) {
                            Button { openPlaylist(recent) } label: {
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
                        if status == .authorized { musicRows } else { permission }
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
            .searchable(text: $search, prompt: "Search songs and artists")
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

    private var permission: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Apple Music", systemImage: "music.note").font(.headline)
            if status == .notDetermined {
                Text("Play songs and playlists you’ve added to your Music library.")
                    .foregroundStyle(.secondary)
                Button("Allow Library Access") {
                    requesting = true
                    Task { @MainActor in
                        status = await LibraryAccess.requestAuthorization()
                        DiagnosticsLog.shared.log("APP", "Library access → \(LibraryAccess.statusLabel)")
                        requesting = false
                        reload()
                    }
                }
                .buttonStyle(.borderedProminent)
                .disabled(requesting)
            } else {
                Text("Allow Media & Apple Music for Checkpoints in Settings, or use Files and the wheel test.")
                    .foregroundStyle(.secondary)
                Button("Open Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                }
                .buttonStyle(.bordered)
            }
            importButton
        }
        .padding(.vertical, 8)
    }

    @ViewBuilder private var musicRows: some View {
        let counts = checkpointCounts
        if scope == .songs {
            let matches = filteredMusic(counts)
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
                    let personal = counts[key] ?? 0
                    let shared = shelf.entry(key: key, seconds: item.playbackDuration)?.points.count
                    SongRow(song: .music(item), count: personal > 0 ? personal : (shared ?? 0))
                }
                .foregroundStyle(.primary)
            }
        } else {
            let matches = playlists.filter { matchesSearch($0.name ?? "", "") }
            if matches.isEmpty {
                Text("No playlists found. Pull down to refresh.").foregroundStyle(.secondary)
            }
            ForEach(matches, id: \.persistentID) { playlist in
                Button {
                    openPlaylist(playlist)
                } label: {
                    HStack {
                        Image(systemName: "music.note.list").foregroundStyle(.tint)
                        Text(playlist.name ?? "Playlist")
                        Spacer()
                        Text("\(playlist.count)").foregroundStyle(.secondary)
                    }
                }
                .foregroundStyle(.primary)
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
        let counts = checkpointCounts
        let durations = Dictionary(tracks.map { ($0.key, $0.duration) }, uniquingKeysWith: max)
        let visible = files.filter { matchesSearch($0.title, "") }
        importButton
        ForEach(Array(visible.enumerated()), id: \.element.id) { index, file in
            Button {
                start(visible.map(PlaybackSong.file), at: index)
            } label: {
                let personal = counts[file.key] ?? 0
                let shared = shelf.entry(key: file.key, seconds: durations[file.key] ?? 0)?.points.count
                SongRow(song: .file(file), count: personal > 0 ? personal : (shared ?? 0))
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
                SongRow(title: track.title, artist: track.artist, count: track.checkpoints?.count ?? 0)
            }
            .foregroundStyle(.primary)
        }
    }

    private var checkpointCounts: [String: Int] {
        Dictionary(tracks.map { ($0.key, $0.checkpoints?.count ?? 0) }, uniquingKeysWith: +)
    }

    private func matchesSearch(_ title: String, _ artist: String) -> Bool {
        search.isEmpty || title.localizedStandardContains(search) || artist.localizedStandardContains(search)
    }

    private func filteredMusic(_ counts: [String:Int]) -> [MPMediaItem] {
        let result = songs.filter { item in
            guard matchesSearch(item.title ?? "", item.artist ?? "") else { return false }
            guard markedOnly else { return true }
            let key = LibraryAccess.key(for: item)
            return (counts[key] ?? 0) > 0 || shelf.entry(key: key, seconds: item.playbackDuration) != nil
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
        } else {
            songs = []
            playlists = []
        }
        do { files = try AudioFiles.shared.songs() }
        catch { message = error.localizedDescription }
        loaded = true
        DiagnosticsLog.shared.log("APP", "Loaded \(songs.count) songs, \(playlists.count) playlists, \(files.count) local files")
    }

    private func openPlaylist(_ playlist: MPMediaPlaylist) {
        // A listener may edit the list in Music while Checkpoints is open.
        // Resolve the current order once at playback instead of copying it on setup.
        guard LibraryAccess.status == .authorized else { reload(); return }
        playlists = LibraryAccess.playlists()
        guard let latest = playlists.first(where: { $0.persistentID == playlist.persistentID }) else {
            if lastPlaylist == String(playlist.persistentID) { lastPlaylist = "" }
            message = "This playlist is no longer available. Choose another playlist."
            return
        }
        let songs = latest.items.filter { $0.mediaType.contains(.music) }.map(PlaybackSong.music)
        if !songs.isEmpty { lastPlaylist = String(latest.persistentID) }
        start(songs, at: 0)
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

struct WheelTestCard: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 6) {
                    Image(systemName: "steeringwheel")
                    Text("WHEEL TEST").tracking(1.4)
                    Spacer()
                    Text("1:20").monospacedDigit()
                }
                .font(.caption.bold())
                .foregroundStyle(Color.mint)
                HStack {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Signal Run").font(.title.bold())
                        Text("Try Next to jump to the drums.")
                            .font(.subheadline)
                            .foregroundStyle(.white.opacity(0.86))
                    }
                    Spacer()
                    Image(systemName: "play.circle.fill")
                        .font(.system(size: 48))
                        .foregroundStyle(Color.mint)
                }
                .foregroundStyle(.white)
                CueWaveform()
                    .frame(height: 34)
                    .accessibilityHidden(true)
                Text("Works offline · No library access needed")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.white.opacity(0.85))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .background(LinearGradient(colors: [Color(red: 0.05, green: 0.12, blue: 0.19),
                                               Color(red: 0.07, green: 0.26, blue: 0.28)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing))
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Play wheel test, Signal Run")
        .accessibilityHint("Four saved checkpoints. Press Next for the drums.")
        .accessibilityIdentifier("wheelTest")
    }
}

private struct CueWaveform: View {
    var body: some View {
        Canvas { context, size in
            let width = size.width / CGFloat(Self.levels.count)
            for (index, level) in Self.levels.enumerated() {
                let height = max(3, size.height * level * 0.84)
                let bar = CGRect(x: CGFloat(index) * width, y: (size.height - height) / 2,
                                 width: max(1, width * 0.55), height: height)
                context.fill(Path(roundedRect: bar, cornerRadius: 1), with: .color(.mint.opacity(0.75)))
            }
            for n in 1...4 {
                let x = size.width * CGFloat(n) / 5
                context.fill(Path(roundedRect: CGRect(x: x - 1, y: 0, width: 2, height: size.height), cornerRadius: 1),
                             with: .color(.white))
            }
        }
    }
    // Normalized RMS sampled from the bundled recording.
    static let levels: [CGFloat] = [0.84, 0.75, 0.62, 0.60, 0.44, 1.00, 0.74, 0.81, 0.81, 0.68, 0.73, 0.61, 0.64, 0.71, 0.81, 0.93, 0.78, 0.69, 0.63, 0.55, 0.82, 0.77, 0.61, 0.60, 0.50, 0.35, 0.61, 0.64, 0.63, 0.50, 0.83, 0.74, 0.50, 0.53, 0.57, 0.68, 0.59, 0.61, 0.64, 0.59, 0.19, 0.20, 0.27, 0.29, 0.22, 0.16, 0.19, 0.20, 0.19, 0.22, 0.18, 0.19, 0.21, 0.24, 0.20, 0.16, 0.19, 0.18, 0.14, 0.13, 0.85, 0.72, 0.66, 0.63, 0.56, 0.41, 0.63, 0.67, 0.71, 0.58, 0.82, 0.73, 0.59, 0.60, 0.61, 0.33, 0.33, 0.54, 0.65, 0.58, 0.37, 0.29, 0.30, 0.28, 0.24, 0.26, 0.22, 0.25, 0.28, 0.27, 0.29, 0.27, 0.29, 0.22, 0.23, 0.20, 0.17, 0.22, 0.19, 0.09]
}

struct SongRow: View {
    let title: String
    let artist: String
    let count: Int

    init(song: PlaybackSong, count: Int) {
        self.init(title: song.title, artist: song.artist, count: count)
    }

    init(title: String, artist: String, count: Int) {
        self.title = title
        self.artist = artist
        self.count = count
    }

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 3) {
                Text(title).font(.body.weight(.medium)).lineLimit(1)
                Text(artist).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer()
            if count > 0 {
                Label("\(count)", systemImage: "bookmark.fill")
                    .font(.caption.weight(.medium)).foregroundStyle(.tint)
            }
            Image(systemName: "play.fill").font(.caption).foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
    }
}
