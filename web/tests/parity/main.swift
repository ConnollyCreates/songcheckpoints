import Foundation
// Deterministic input stream with extra samples exactly at the gesture boundaries.
var state: UInt64 = 20261226
func choose(_ max: Int) -> Int {
    state = state &* 6364136223846793005 &+ 1442695040888963407
    return Int((state >> 29) % UInt64(max))
}
func target(_ action: JumpAction) -> Double {
    switch action {
    case .previousSong: return -2
    case .nextSong: return -1
    case .seek(let time): return time
    }
}
struct Output: Encodable {
    let p: Double
    let d: Double
    let raw: [Double]
    let cues: [Double]
    let next: Double
    let previous: Double
    let drop: Double
    let time: String
    let seconds: String
}
let encoder = JSONEncoder()
for sample in 0..<25000 {
    let length = 1 + choose(45000)
    let duration = Double(length) / 100
    var raw = (0..<choose(11)).map { _ in Double(choose(length)) / 100 }
    var position = Double(choose(length)) / 100
    if let first = raw.first {
        raw.append(contentsOf: [first, first + 0.04, first + 0.05, -4, duration])
        if sample % 10 < 7 {
            position = max(0, min(duration, first + [-0.26, -0.25, -0.24, 0.0, 1.99, 2.0, 2.01][sample % 10]))
        }
    }
    let cues = JumpEngine.normalize(raw, duration: duration)
    let answer = Output(
        p: position, d: duration, raw: raw, cues: cues,
        next: target(JumpEngine.next(from: position, checkpoints: raw, duration: duration)),
        previous: target(JumpEngine.previous(from: position, checkpoints: raw)),
        drop: CheckpointMath.dropTime(at: position, reactionOffset: 0.3, duration: duration),
        time: TimeFormat.string(position), seconds: TimeFormat.string(position, tenths: false))
    print(String(decoding: try encoder.encode(answer), as: UTF8.self))
}
