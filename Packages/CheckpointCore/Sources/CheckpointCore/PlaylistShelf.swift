import Foundation

/// A device-only pointer to the library. Audio, copies of playlists and track
/// positions do not belong in this collection.
public struct PlaylistChoice: Identifiable, Equatable {
    public let id: UInt64
    public let name: String
    public let count: Int
    public init(id: UInt64, name: String, count: Int) {
        self.id = id
        self.name = name
        self.count = count
    }
}

public struct PlaylistShelf: Equatable {
    public private(set) var ids: [UInt64]

    public init(raw: String = "[]") {
        let decoded = (try? JSONDecoder().decode([UInt64].self, from: Data(raw.utf8))) ?? []
        var seen = Set<UInt64>()
        ids = decoded.filter { $0 != 0 && seen.insert($0).inserted }
    }
    public var raw: String {
        guard let data = try? JSONEncoder().encode(ids) else { return "[]" }
        return String(decoding: data, as: UTF8.self)
    }

    public static func available(_ choices: [PlaylistChoice], search: String = "") -> [PlaylistChoice] {
        let q = search.trimmingCharacters(in: .whitespacesAndNewlines)
        var seen = Set<UInt64>()
        return choices.filter { c in
            c.id != 0 && c.count > 0 && seen.insert(c.id).inserted &&
                (q.isEmpty || c.name.range(of: q, options: [.caseInsensitive, .diacriticInsensitive]) != nil)
        }
    }

    public func shown(in choices: [PlaylistChoice]) -> [PlaylistChoice] {
        let eligible = Dictionary(uniqueKeysWithValues: Self.available(choices).map { ($0.id, $0) })
        return ids.compactMap { eligible[$0] }
    }

    public func applying(_ picked: Set<UInt64>, available choices: [PlaylistChoice]) -> Self {
        let offered = Self.available(choices).map(\.id)
        let known = Set(offered), already = Set(ids)
        var result = self
        // Filtering, an empty iCloud response or a transient missing playlist
        // must never erase saved choices.
        result.ids = ids.filter { !known.contains($0) || picked.contains($0) }
        result.ids += offered.filter { picked.contains($0) && !already.contains($0) }
        return result
    }

    public func removing(_ key: UInt64) -> Self {
        var result = self
        result.ids.removeAll { $0 == key }
        return result
    }
}

/// Re-resolve a specific occurrence in the latest order returned by Music.
public struct PlaylistStart: Equatable {
    public let key: String
    public let occurrence: Int
    public init?(_ keys: [String], index: Int) {
        guard keys.indices.contains(index), !keys[index].isEmpty else { return nil }
        let selected = keys[index]
        key = selected
        occurrence = keys.prefix(index).filter { $0 == selected }.count
    }
    public func index(in keys: [String]) -> Int? {
        var skip = occurrence
        for (index, current) in keys.enumerated() where current == key {
            if skip == 0 { return index }
            skip -= 1
        }
        return nil
    }
}
