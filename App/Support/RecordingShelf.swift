import Foundation
import Combine
import CheckpointCore

/// The device keeps accepted sheets apart from SwiftData personal checkpoints.
/// Reading one on first play never creates a copy in the listener's library.
@MainActor
final class RecordingShelf: ObservableObject {
    static let shared = RecordingShelf()
    private static let storage = "recording.packs.v1"
    struct Snapshot: Codable {
        var entries: [String: CheckpointPack.Entry] = [:]
        var sources: [String: String] = [:]
        var hidden: Set<String> = []
    }
    @Published private(set) var snapshot = Snapshot()

    private init() {
        guard let data = UserDefaults.standard.data(forKey: Self.storage),
              let saved = try? JSONDecoder().decode(Snapshot.self, from: data),
              saved.entries.allSatisfy({ $0.key == $0.value.key && $0.value.isDeviceRecording }) else { return }
        if !saved.entries.isEmpty {
            guard (try? CheckpointPack(name: "Shared", tracks: Array(saved.entries.values))) != nil else { return }
        }
        snapshot = saved
    }

    /// Times to draw for a recording. Personal checkpoints win over shared ones.
    func moments(key: String, seconds: Double, personal: [Double]?) -> [Double] {
        if let personal, !personal.isEmpty { return personal.sorted() }
        return entry(key: key, seconds: seconds)?.points.map(\.time) ?? []
    }

    func restore(_ value: Snapshot) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        UserDefaults.standard.set(data, forKey: Self.storage)
        snapshot = value
    }

    func cloudPacks() throws -> SoundCloudPackStorage {
        try SoundCloudPackStorage(serialized: UserDefaults.standard.string(forKey: SoundCloudBridge.collectionKey))
    }

    func removeCloudPacks() throws {
        let value = try cloudPacks().cleared().serialized()
        UserDefaults.standard.set(value, forKey: SoundCloudBridge.collectionKey)
    }

    func add(_ pack: CheckpointPack) throws {
        let tracks = pack.tracks.filter(\.isDeviceRecording)
        var next = snapshot
        for track in tracks {
            next.entries[track.key] = track
            next.sources[track.key] = pack.name
        }

        // Preflight all destinations before writing either. No cross-service IDs
        // or personal data enter the isolated widget page.
        var device: Data?
        if !tracks.isEmpty {
            _ = try CheckpointPack(name: "Shared", tracks: Array(next.entries.values))
            device = try JSONEncoder().encode(next)
        }
        var soundCloud: String?
        if tracks.count != pack.tracks.count {
            soundCloud = try cloudPacks().merging(pack).serialized()
        }
        if let soundCloud {
            UserDefaults.standard.set(soundCloud, forKey: SoundCloudBridge.collectionKey)
        }
        if let device {
            UserDefaults.standard.set(device, forKey: Self.storage)
            snapshot = next
        }
    }

    func entry(key: String, seconds: Double, includingHidden: Bool = false) -> CheckpointPack.Entry? {
        guard includingHidden || !snapshot.hidden.contains(key),
              let entry = snapshot.entries[key], entry.matches(key: key, seconds: seconds) else { return nil }
        return entry
    }

    func hide(_ key: String, _ hidden: Bool) {
        var next = snapshot
        if hidden { next.hidden.insert(key) } else { next.hidden.remove(key) }
        restore(next)
    }

    static func export(_ records: [TrackRecord]) throws -> CheckpointPack {
        let tracks = records.compactMap { record -> CheckpointPack.Entry? in
            guard CheckpointPack.eligible(record.key), !record.key.hasPrefix("soundcloud:"),
                  record.duration.isFinite, (0.5...86400).contains(record.duration),
                  !record.sortedCheckpoints.isEmpty else { return nil }
            return .init(key: record.key, durationMs: Int((record.duration * 1000).rounded()),
                         points: record.sortedCheckpoints.map { .init(time: $0.time, label: $0.label) })
        }
        return try CheckpointPack(name: "Shared checkpoints", tracks: tracks)
    }
}
