import XCTest
@testable import CheckpointCore

final class PlaylistShelfTests: XCTestCase {
    private let choices = [
        PlaylistChoice(id: 11, name: "Café", count: 3),
        PlaylistChoice(id: 22, name: "Morning", count: 2),
        PlaylistChoice(id: 3, name: "Empty", count: 0),
        PlaylistChoice(id: 99, name: "Morning", count: 1)
    ]

    func testEligibleListsHaveSongsAndDistinctPersistentIDs() {
        let options = PlaylistShelf.available(choices + [choices[0], .init(id: 0, name: "Bad", count: 1)])
        XCTAssertEqual(options.map(\.id), [11,22,99])
        XCTAssertEqual(PlaylistShelf.available(options, search: "  cafe ").map(\.id), [11])
        XCTAssertEqual(PlaylistShelf.available(options, search: "MORN").map(\.id), [22,99])
    }

    func testImportRoundTripPreservesUnavailableChoicesAndValidatesCorruptState() {
        let saved = PlaylistShelf(raw: "[11,99,0,11,817]")
        XCTAssertEqual(saved.ids, [11,99,817])
        XCTAssertEqual(PlaylistShelf(raw: saved.raw), saved)
        XCTAssertEqual(PlaylistShelf(raw: "bad data").ids, [])
        XCTAssertEqual(saved.shown(in: choices.reversed().map { $0 }).map(\.id), [11,99])
        let updated = saved.applying([22,99,3,777], available: choices)
        XCTAssertEqual(updated.ids, [99,817,22])
        XCTAssertEqual(updated.shown(in: choices).map(\.id), [99,22])
        XCTAssertEqual(updated.removing(99).ids, [817,22])
        XCTAssertEqual(PlaylistShelf(raw: "[]").applying([11,22,99], available: choices).ids, [11,22,99])
    }

    func testAnExplicitSongSurvivesReorderButNeverSubstitutesAnotherSong() {
        let keys = ["store:2","store:1","store:2","store:3"]
        let pick = PlaylistStart(keys, index: 2)
        XCTAssertEqual(pick?.index(in: ["store:2","store:2","store:1","store:3"]), 1)
        XCTAssertNil(pick?.index(in: ["store:2","store:3"]))
        XCTAssertNil(pick?.index(in: []))
        XCTAssertNil(PlaylistStart(keys, index: -1))
        XCTAssertNil(PlaylistStart(keys, index: 4))
        XCTAssertNil(PlaylistStart([""], index: 0))
    }
}
