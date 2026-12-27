import XCTest
@testable import CheckpointCore

final class SongMapTests: XCTestCase {
    func testNoMomentsIsOneSection() {
        XCTAssertEqual(SongMap.sections(times: [], duration: 200), [SongSection(index: -1, start: 0, end: 200)])
    }

    func testSectionsCoverTheWholeSong() {
        let sections = SongMap.sections(times: [10, 60], duration: 200)
        XCTAssertEqual(sections.map(\.index), [-1, 0, 1])
        XCTAssertEqual(sections.map(\.length), [10, 50, 140])
    }

    func testMomentAtTheStartHasNoIntro() {
        XCTAssertEqual(SongMap.sections(times: [0.2, 60], duration: 200).map(\.index), [0, 1])
        XCTAssertEqual(SongMap.currentIndex(at: 0, times: [0.2, 60]), 0)
    }

    func testEveryCurrentIndexHasASection() {
        for times in [[], [0.0], [0.4], [0.5], [3, 9]] as [[Double]] {
            let ids = Set(SongMap.sections(times: times, duration: 20).map(\.index))
            for step in 0...80 {
                let index = SongMap.currentIndex(at: Double(step) / 4, times: times)
                XCTAssertTrue(ids.contains(index), "\(times) at \(Double(step) / 4) gave \(index)")
            }
        }
    }

    func testUnknownDurationStaysOrdered() {
        let sections = SongMap.sections(times: [10, 60], duration: 0)
        XCTAssertEqual(sections.last?.length, 0)
        XCTAssertEqual(sections.last?.progress(at: 90), 0)
    }

    func testCurrentIndexToleratesAnEarlySeek() {
        XCTAssertEqual(SongMap.currentIndex(at: 9.97, times: [10, 60]), 0)
        XCTAssertEqual(SongMap.currentIndex(at: 9.5, times: [10, 60]), -1)
        XCTAssertEqual(SongMap.currentIndex(at: 199, times: [10, 60]), 1)
    }

    func testProgressIsClamped() {
        let section = SongSection(index: 0, start: 10, end: 20)
        XCTAssertEqual(section.progress(at: 5), 0)
        XCTAssertEqual(section.progress(at: 15), 0.5)
        XCTAssertEqual(section.progress(at: 50), 1)
    }

    func testClockFillsGapsOnlyWhilePlaying() {
        var clock = PositionClock()
        clock.sample(30, at: 100, isRunning: true)
        XCTAssertEqual(clock.position(at: 100.2, duration: 200), 30.2, accuracy: 0.0001)
        XCTAssertEqual(clock.position(at: 109, duration: 200), 31, accuracy: 0.0001)
        XCTAssertEqual(clock.position(at: 100.9, duration: 30.5), 30.5, accuracy: 0.0001)
        clock.sample(30, at: 100, isRunning: false)
        XCTAssertEqual(clock.position(at: 105, duration: 200), 30)
    }
}
