import Foundation

/// The native library can review one contribution across services. Only its
/// SoundCloud rows are written to the local widget collection. The separate
/// personal-marks store and all of the widget's playlist state stay intact.
public struct SoundCloudPackStorage {
    private var fields: [String: Any]
    public private(set) var entries: [String: CheckpointPack.Entry] = [:]
    public private(set) var sources: [String: String] = [:]
    public var keys: Set<String> { Set(entries.keys) }
    public static let maxBytes = 1_500_000

    public init(serialized text: String?) throws {
        let data = Data((text ?? "{}").utf8)
        guard data.count <= Self.maxBytes,
              let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw CheckpointPack.Problem.invalid
        }
        fields = object
        guard let value = object["accepted"], !(value is NSNull) else { return }
        guard let existing = value as? [String: Any] else { throw CheckpointPack.Problem.invalid }
        let pack = try CheckpointPack.read(JSONSerialization.data(withJSONObject: existing, options: [.withoutEscapingSlashes]))
        let names = object["names"] as? [String: String] ?? [:]
        for item in pack.tracks {
            guard item.key.hasPrefix("soundcloud:") else { throw CheckpointPack.Problem.invalid }
            entries[item.key] = item
            sources[item.key] = names[item.key] ?? pack.name
        }
    }

    public func merging(_ pack: CheckpointPack) throws -> Self {
        var next = self
        for entry in pack.tracks where entry.key.hasPrefix("soundcloud:") {
            next.entries[entry.key] = entry
            next.sources[entry.key] = pack.name
        }
        // Preflight both the merged pack limit and the complete bridge payload.
        _ = try next.serialized()
        return next
    }

    public func cleared() -> Self {
        var next = self
        next.entries.removeAll()
        next.sources.removeAll()
        return next
    }

    public func serialized() throws -> String {
        var data = fields
        data["names"] = sources
        if entries.isEmpty {
            data["accepted"] = NSNull()
        } else {
            let sorted = entries.values.sorted { $0.key < $1.key }
            let accepted = try CheckpointPack(name: "Shared", tracks: sorted)
            data["accepted"] = try JSONSerialization.jsonObject(with: accepted.encoded())
        }
        let json = try JSONSerialization.data(withJSONObject: data, options: [.sortedKeys, .withoutEscapingSlashes])
        guard json.count <= Self.maxBytes else { throw CheckpointPack.Problem.limit }
        return String(decoding: json, as: UTF8.self)
    }
}
