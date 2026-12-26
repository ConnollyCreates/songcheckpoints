import Foundation
import SwiftData
import MediaPlayer

// Models follow CloudKit's rules (every property has a default, relationships are optional,
// no unique constraints) so iCloud sync can be switched on later without a migration.

@Model
final class TrackRecord {
    /// Stable identity for the recording: "store:<Apple Music ID>" when available, else "pid:<library ID>".
    var key: String = ""
    /// Device library persistent ID, used to find the song again on this phone.
    var libraryID: String = ""
    var title: String = ""
    var artist: String = ""
    var duration: Double = 0
    var createdAt: Date = Date()

    @Relationship(deleteRule: .cascade, inverse: \CheckpointRecord.track)
    var checkpoints: [CheckpointRecord]? = []

    init(key: String, libraryID: String, title: String, artist: String, duration: Double) {
        self.key = key
        self.libraryID = libraryID
        self.title = title
        self.artist = artist
        self.duration = duration
        self.createdAt = Date()
    }

    var sortedCheckpoints: [CheckpointRecord] {
        (checkpoints ?? []).sorted { $0.time < $1.time }
    }
}

@Model
final class CheckpointRecord {
    var time: Double = 0
    var label: String = ""
    var createdAt: Date = Date()
    var track: TrackRecord?

    init(time: Double, label: String = "") {
        self.time = time
        self.label = label
        self.createdAt = Date()
    }
}

@MainActor
enum Persistence {
    private(set) static var isTemporary = false
    static let schema = Schema([TrackRecord.self, CheckpointRecord.self])
    static let container: ModelContainer = {
        do {
            // A fresh app sandbox can be missing Application Support entirely.
            try FileManager.default.createDirectory(at: .applicationSupportDirectory,
                                                    withIntermediateDirectories: true)
            return try ModelContainer(for: schema)
        } catch {
            // Leave a damaged or temporarily inaccessible database untouched.
            DiagnosticsLog.shared.log("DB", "Temporary session: \(error.localizedDescription)")
            isTemporary = true
            return try! ModelContainer(for: schema,
                configurations: ModelConfiguration(schema: schema, isStoredInMemoryOnly: true))
        }
    }()

    static var context: ModelContext { container.mainContext }
}

@MainActor
enum CheckpointStore {
    static func track(forKey key: String) -> TrackRecord? {
        var descriptor = FetchDescriptor<TrackRecord>(predicate: #Predicate { $0.key == key })
        descriptor.fetchLimit = 1
        return (try? Persistence.context.fetch(descriptor))?.first
    }

    static func ensureTrack(for song: PlaybackSong) -> TrackRecord {
        let key = song.key
        if let existing = track(forKey: key) {
            if song.duration > 0 { existing.duration = song.duration }
            existing.libraryID = song.libraryID
            existing.title = song.title
            existing.artist = song.artist
            if Persistence.context.hasChanges { save() }
            return existing
        }
        let track = TrackRecord(
            key: key,
            libraryID: song.libraryID,
            title: song.title,
            artist: song.artist,
            duration: song.duration
        )
        Persistence.context.insert(track)
        if song.isDemo {
            seedDemo(on: track)
        }
        save()
        return track
    }

    static func seedDemo(on track: TrackRecord) {
        guard track.key == PlaybackSong.demoKey else { return }
        for (time, label) in PlaybackSong.demoCues {
            if (track.checkpoints ?? []).contains(where: { abs($0.time - time) < 0.05 }) { continue }
            let cue = CheckpointRecord(time: time, label: label)
            Persistence.context.insert(cue)
            cue.track = track
        }
        save()
    }

    @discardableResult
    static func addCheckpoint(time: Double, to track: TrackRecord) -> CheckpointRecord {
        let checkpoint = CheckpointRecord(time: time)
        Persistence.context.insert(checkpoint)
        checkpoint.track = track
        save()
        return checkpoint
    }

    static func delete(_ checkpoint: CheckpointRecord) {
        checkpoint.track = nil
        Persistence.context.delete(checkpoint)
        save()
    }

    @discardableResult
    static func save() -> Bool {
        do {
            try Persistence.context.save()
            return true
        } catch {
            DiagnosticsLog.shared.log("DB", "Save failed: \(error.localizedDescription)")
            return false
        }
    }
}
