import Foundation
import XCTest
@testable import CheckpointCore

final class SoundCloudPackStorageTests: XCTestCase {
    private func entry(_ key: String, _ label: String = "Opening") -> CheckpointPack.Entry {
        .init(key: key, durationMs: 14000, points: [.init(time: 2.5, label: label)],
              version: key.hasPrefix("soundcloud:") ? "2025-12-31T15:26:08Z" : nil)
    }

    func testOneApprovalRoutesOnlySoundCloudEntriesAndKeepsPlayerState() throws {
        let original = #"{"muted":["77"],"names":{},"sets":[{"id":"91","index":0}],"accepted":null,"future":true}"#
        let prior = try SoundCloudPackStorage(serialized: original)
        let pack = try CheckpointPack(name: "Listening group", tracks: [
            entry("soundcloud:77"),entry("store:77"),entry("file:" + String(repeating:"5",count:64))
        ])
        let updated = try prior.merging(pack)
        XCTAssertTrue(prior.keys.isEmpty)
        XCTAssertEqual(updated.keys, ["soundcloud:77"])
        let result = try updated.serialized()
        XCTAssertFalse(result.contains("store:"))
        XCTAssertFalse(result.contains("file:"))
        let data = try XCTUnwrap(try JSONSerialization.jsonObject(with: Data(result.utf8)) as? [String:Any])
        XCTAssertEqual(data["muted"] as? [String],["77"])
        XCTAssertEqual((data["sets"] as? [[String:Any]])?.first?["id"] as? String,"91")
        XCTAssertEqual(data["future"] as? Bool,true)
        let reopened = try SoundCloudPackStorage(serialized: result)
        XCTAssertEqual(reopened.entries["soundcloud:77"]?.version,"2025-12-31T15:26:08Z")
        XCTAssertEqual(reopened.sources, ["soundcloud:77":"Listening group"])
    }

    func testOverlapsReplaceOnlyReviewedRowsAndPreserveOtherSources() throws {
        let initial = try SoundCloudPackStorage(serialized: nil)
            .merging(CheckpointPack(name: "First",tracks: [entry("soundcloud:1"),entry("soundcloud:2")]))
        let update = try CheckpointPack(name: "Second",tracks:[entry("soundcloud:1","New label"),entry("store:2")])
        let after = try SoundCloudPackStorage(serialized: initial.serialized()).merging(update)
        XCTAssertEqual(after.entries["soundcloud:1"]?.points.first?.label,"New label")
        XCTAssertEqual(after.entries["soundcloud:2"]?.points.first?.label,"Opening")
        XCTAssertEqual(after.sources, ["soundcloud:1":"Second","soundcloud:2":"First"])
        XCTAssertEqual(initial.sources["soundcloud:1"],"First")
        XCTAssertEqual(after.keys.count,2)
        let cleared = try SoundCloudPackStorage(serialized: after.cleared().serialized())
        XCTAssertTrue(cleared.entries.isEmpty && cleared.sources.isEmpty)
    }

    func testUnusableOrOversizeCollectionCannotSilentlyLoseEarlierWork() throws {
        for bad in ["", "[]", #"{"accepted":{"format":"other"}}"#, #"{"accepted":false}"#] {
            XCTAssertThrowsError(try SoundCloudPackStorage(serialized:bad))
        }
        let full = try CheckpointPack(name: "Full", tracks: (1...500).map { entry("soundcloud:\($0)") })
        let prior = try SoundCloudPackStorage(serialized:nil).merging(full)
        let extra = try CheckpointPack(name: "More", tracks:[entry("soundcloud:501"),entry("store:502")])
        XCTAssertThrowsError(try prior.merging(extra))
        XCTAssertEqual(prior.keys.count,500)
        XCTAssertTrue(prior.keys.contains("soundcloud:1"))
    }
}
