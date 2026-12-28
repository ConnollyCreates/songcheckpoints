import Foundation
import MediaPlayer

/// A song keeps the same checkpoint key if a playable library asset needs to
/// fall back to Apple's queue. Protected songs only use Apple's player.
enum PlaybackSong {
    case music(MPMediaItem)
    case file(AudioFile)
    case demo

    static let demoKey = "demo:signal-run-v1"
    static let demoCues: [(Double, String)] = [
        (16, "Drums"), (32, "Marimba"), (48, "Full band"), (64, "Piano")
    ]

    var media: MPMediaItem? {
        if case .music(let item) = self { return item }
        return nil
    }

    var isDemo: Bool {
        if case .demo = self { return true }
        return false
    }

    var key: String {
        switch self {
        case .music(let item): return LibraryAccess.key(for: item)
        case .file(let file): return file.key
        case .demo: return Self.demoKey
        }
    }

    var title: String {
        switch self {
        case .music(let item): return item.title ?? "Unknown Song"
        case .file(let file): return file.title
        case .demo: return "Signal Run"
        }
    }

    var artist: String {
        switch self {
        case .music(let item): return item.artist ?? "Unknown Artist"
        case .file: return "On this iPhone"
        case .demo: return "Song Checkpoints"
        }
    }

    var directURL: URL? {
        switch self {
        case .demo: return Bundle.main.url(forResource: "SignalRun", withExtension: "m4a")
        case .file(let song): return song.url
        case .music(let item):
            guard !item.hasProtectedAsset else { return nil }
            return item.assetURL
        }
    }

    var libraryID: String {
        media.map { String($0.persistentID) } ?? ""
    }

    var duration: Double {
        guard let seconds = media?.playbackDuration, seconds.isFinite, seconds > 0 else { return 0 }
        return seconds
    }
}
