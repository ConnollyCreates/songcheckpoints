/// One-shot permission for an asynchronous start watchdog. Once a song has
/// played, a subsequent pause (including one from the system) is intentional.
public struct PlaybackStart: Sendable {
    private var sequence = 0
    private var pending: Int?

    public init() {}

    /// On a cold device the first poll can itself arrive after the deadline.
    /// An item that already became ready must never be thrown away. Where
    /// Apple can play a library asset another way, try that path sooner.
    public static func timedOut(after seconds: Double, ready: Bool, hasMusicFallback: Bool) -> Bool {
        !ready && seconds > (hasMusicFallback ? 12 : 45)
    }

    public mutating func begin() -> Int {
        sequence &+= 1
        pending = sequence
        return sequence
    }

    public mutating func observe(playing: Bool) {
        if playing { cancel() }
    }

    public mutating func cancel() {
        pending = nil
    }

    public mutating func expire(_ request: Int) -> Bool {
        guard pending == request else { return false }
        pending = nil
        return true
    }
}
