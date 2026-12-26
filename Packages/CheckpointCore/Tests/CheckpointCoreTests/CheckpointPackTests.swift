import Foundation
import XCTest
@testable import CheckpointCore

final class CheckpointPackTests: XCTestCase {
    let json = #"{"format":"checkpoints.v1","name":"Friends","verified":true,"tracks":[{"key":"store:125","durationMs":80000,"points":[{"time":2.3,"label":"Intro"},{"time":8,"label":"Lift"}]}]}"#

    func testPortableFormatKeepsOnlyReviewedFields() throws {
        let pack = try CheckpointPack.read(Data(json.utf8))
        XCTAssertEqual(pack.name,"Friends")
        let entry = try XCTUnwrap(pack.tracks.first)
        XCTAssertTrue(entry.matches(key: "store:125", seconds: 80.05))
        XCTAssertFalse(entry.matches(key: "store:125", seconds: 80.5))
        XCTAssertFalse(entry.matches(key: "store:125", seconds: .nan))
        XCTAssertFalse(entry.matches(key: "store:126", seconds: 80))
        XCTAssertFalse(entry.matches(key: "pid:125", seconds: 80))
        XCTAssertEqual(entry.points.first?.time,2.3)
        let output = try pack.encoded()
        XCTAssertFalse(String(decoding: output, as: UTF8.self).contains("verified"))
        XCTAssertEqual(try CheckpointPack.read(output),pack)
    }

    func testNoDeviceKeysNamesOrCrossProviderMapping() throws {
        XCTAssertTrue(CheckpointPack.eligible("file:"+String(repeating:"a",count:64)))
        for id in ["file:song","pid:125","store:0","store:125\n","spotify:123","demo:signal-run-v1","store:-4","store:₂"] {
            XCTAssertFalse(CheckpointPack.eligible(id))
        }
        let pack = try CheckpointPack.read(Data(json.replacingOccurrences(of:"store:125",with:"soundcloud:125").utf8))
        XCTAssertFalse(pack.tracks[0].matches(key:"store:125",seconds:80))
        XCTAssertFalse(pack.tracks[0].matches(key:"soundcloud:125",seconds:80))
    }

    func testRejectMalformedInsteadOfSilentlyRetiming() throws {
        for (a,b) in [("v1","v2"),("Friends","  "),("Intro",String(repeating:"a",count:71)),("Intro","\\u202E"),
                      ("store:125","pid:125"),("80000","4000"),("2.3","8.0"),("2.3","-1"),("2.3","7.99")] {
            XCTAssertThrowsError(try CheckpointPack.read(Data(json.replacingOccurrences(of:a,with:b).utf8)))
        }
        XCTAssertThrowsError(try CheckpointPack.read(Data(repeating:0,count:500001)))
        let pack = try CheckpointPack.read(Data(json.utf8))
        XCTAssertThrowsError(try CheckpointPack(name:"Duplicates",tracks:pack.tracks+pack.tracks))
    }
}
