import Foundation

/// A metadata-only exchange format. A pack never authenticates its sender.
/// The native Music + Files queue and SoundCloud resolve their own IDs only.
public struct CheckpointPack: Encodable, Equatable, Sendable {
    public struct Point: Codable, Equatable, Sendable {
        public let time: Double
        public let label: String

        public init(time: Double, label: String) {
            self.time = time
            self.label = label
        }
    }

    public struct Entry: Codable, Equatable, Sendable {
        public let key: String
        public let durationMs: Int
        public let version: String?
        public let points: [Point]

        public init(key: String, durationMs: Int, points: [Point], version: String? = nil) {
            self.key = key
            self.durationMs = durationMs
            self.points = points
            self.version = version
        }

        public var isDeviceRecording: Bool {
            (key.hasPrefix("store:") || key.hasPrefix("file:")) && CheckpointPack.eligible(key)
        }

        public func matches(key candidate: String, seconds: Double) -> Bool {
            guard key == candidate, isDeviceRecording, seconds.isFinite, seconds > 0,
                  let end = points.last?.time else { return false }
            return abs((seconds * 1000).rounded() - Double(durationMs)) <= 350 && end <= seconds - 0.45
        }
    }

    public enum Problem: Error, LocalizedError {
        case invalid, limit, empty, unsupported
        public var errorDescription: String? {
            switch self {
            case .invalid: return "Check the pack format, times, labels and recording IDs."
            case .limit: return "Use up to 500 recordings, 100 checkpoints per song and 500 KB per collection."
            case .empty: return "Mark a full recording with a stable Music ID or import an audio file first."
            case .unsupported: return "This pack contains no Music or Files recordings. Use SoundCloud for its own packs."
            }
        }
    }

    public let format = "checkpoints.v1"
    public let name: String
    public let tracks: [Entry]
    public static let maxBytes = 500_000

    public static func eligible(_ key: String) -> Bool {
        let fields = key.split(separator: ":", omittingEmptySubsequences: false)
        guard fields.count == 2 else { return false }
        let bytes = fields[1].utf8
        switch fields[0] {
        case "store", "soundcloud":
            return (1...20).contains(bytes.count) && bytes.first != 48 &&
                bytes.allSatisfy { (48...57).contains($0) }
        case "file":
            return bytes.count == 64 && bytes.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
        default: return false
        }
    }

    public init(name: String, tracks: [Entry]) throws {
        guard !tracks.isEmpty else { throw Problem.empty }
        guard tracks.count <= 500 else { throw Problem.limit }
        self.name = try Self.clean(name, max: 60)
        guard !self.name.isEmpty else { throw Problem.invalid }
        var seen = Set<String>()
        self.tracks = try tracks.map { entry in
            guard Self.eligible(entry.key), seen.insert(entry.key).inserted,
                  (500...86_400_000).contains(entry.durationMs),
                  !entry.points.isEmpty else { throw Problem.invalid }
            guard entry.points.count <= 100 else { throw Problem.limit }
            if let version = entry.version {
                guard entry.key.hasPrefix("soundcloud:"), version.utf8.count == 20,
                      version.range(of: #"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$"#,
                                    options: .regularExpression) != nil else { throw Problem.invalid }
            }
            var last = -1.0
            let points = try entry.points.map { cue -> Point in
                guard cue.time.isFinite, cue.time >= 0, cue.time * 1000 <= Double(entry.durationMs - 500),
                      cue.time - last >= 0.049999 else { throw Problem.invalid }
                last = cue.time
                return Point(time: cue.time, label: try Self.clean(cue.label, max: 70))
            }
            return Entry(key: entry.key, durationMs: entry.durationMs, points: points, version: entry.version)
        }
        guard try encoded().count <= Self.maxBytes else { throw Problem.limit }
    }

    private static func clean(_ value: String, max: Int) throws -> String {
        guard value.utf16.count <= max, !value.unicodeScalars.contains(where: {
            switch $0.value {
            case 0...31, 127...159, 0x202a...0x202e, 0x2066...0x2069: return true
            default: return false
            }
        }) else { throw Problem.invalid }
        return value.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    public func encoded() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return try encoder.encode(self)
    }

    public static func read(_ data: Data) throws -> Self {
        struct Incoming: Decodable {
            let format: String
            let name: String
            let tracks: [Entry]
        }
        guard data.count <= maxBytes else { throw Problem.limit }
        guard let decoded = try? JSONDecoder().decode(Incoming.self, from: data),
              decoded.format == "checkpoints.v1" else { throw Problem.invalid }
        return try Self(name: decoded.name, tracks: decoded.tracks)
    }
}
