import XCTest
import UserNotifications
@testable import SongCheckpoints

final class CompanionTests: XCTestCase {
    func testNoSeekingWhenRecordingChangesOrHasNoCues() {
        let marks = [16.0, 32.0, 48.0]
        XCTAssertNil(MusicSeek.target(.next, time: 10, duration: 80, cues: [], sameRecording: true))
        XCTAssertNil(MusicSeek.target(.next, time: 10, duration: 80, cues: marks, sameRecording: false))
        XCTAssertNil(MusicSeek.target(.next, time: 60, duration: 80, cues: marks, sameRecording: true))
        XCTAssertNil(MusicSeek.target(.time(45), time: 3, duration: 30, cues: marks, sameRecording: true))
        XCTAssertEqual(MusicSeek.target(.next, time: 16, duration: 80, cues: marks, sameRecording: true),32)
        XCTAssertEqual(MusicSeek.target(.time(45), time: 65, duration: 80, cues: marks, sameRecording: true),45)
    }
    func testReminderIsWeeklyLocalAndHasNoTrackName() throws {
        let request = ListeningReminder.request(weekday: 2, hour: 9, minute: 15)
        let trigger = try XCTUnwrap(request.trigger as? UNCalendarNotificationTrigger)
        XCTAssertTrue(trigger.repeats)
        XCTAssertEqual(trigger.dateComponents.weekday,2)
        XCTAssertEqual(trigger.dateComponents.hour,9)
        XCTAssertEqual(trigger.dateComponents.minute,15)
        XCTAssertTrue(request.content.userInfo.isEmpty)
    }
}
