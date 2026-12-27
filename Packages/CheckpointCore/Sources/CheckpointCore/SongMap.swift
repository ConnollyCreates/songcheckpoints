import Foundation

/// One stretch of a song: from a moment to the one after it.
/// `index` matches the moment that starts it; the part before the first moment is `SongMap.intro`.
public struct SongSection: Equatable, Identifiable, Sendable {
    public let index: Int
    public let start: Double
    public let end: Double

    public init(index: Int, start: Double, end: Double) {
        self.index = index
        self.start = start
        self.end = end
    }

    public var id: Int { index }
    public var length: Double { max(0, end - start) }

    /// How far through this section the playhead is, from 0 to 1.
    public func progress(at position: Double) -> Double {
        guard length > 0 else { return 0 }
        return min(1, max(0, (position - start) / length))
    }
}

/// Turns a song's moments into the sections the player draws.
public enum SongMap {
    public static let intro = -1
    /// An intro shorter than this isn't worth its own section.
    public static let minimumIntro = 0.5

    /// `times` must be sorted. Section indexes line up with it one to one.
    public static func sections(times: [Double], duration: Double) -> [SongSection] {
        let end = duration.isFinite ? max(duration, times.last ?? 0) : (times.last ?? 0)
        var result: [SongSection] = []
        let firstStart = times.first ?? end
        if times.isEmpty || firstStart >= minimumIntro {
            result.append(SongSection(index: intro, start: 0, end: firstStart))
        }
        for (index, start) in times.enumerated() {
            let next = index + 1 < times.count ? times[index + 1] : end
            result.append(SongSection(index: index, start: start, end: next))
        }
        return result
    }

    /// Which section the playhead is in. A seek can land a hair early, so allow a little slack.
    public static func currentIndex(at position: Double, times: [Double], slack: Double = 0.05) -> Int {
        let index = times.lastIndex { $0 <= position + slack }
        if let index { return index }
        if let first = times.first, first < minimumIntro { return 0 }
        return intro
    }
}

/// The player only reports its position a few times a second. This fills the gaps so motion is smooth.
public struct PositionClock: Equatable, Sendable {
    public private(set) var position: Double = 0
    private var sampledAt: Double = 0
    private var isRunning = false
    /// Stop guessing if samples dry up, for example while a stream buffers.
    public var maximumGap: Double

    public init(maximumGap: Double = 1) {
        self.maximumGap = maximumGap
    }

    public mutating func sample(_ position: Double, at now: Double, isRunning: Bool) {
        self.position = position.isFinite ? max(0, position) : 0
        self.sampledAt = now
        self.isRunning = isRunning
    }

    public func position(at now: Double, duration: Double?) -> Double {
        let elapsed = isRunning ? min(maximumGap, max(0, now - sampledAt)) : 0
        let value = position + elapsed
        guard let duration, duration > 0 else { return value }
        return min(value, duration)
    }
}
