import XCTest
import UIKit
import WebKit
import MediaPlayer
@testable import SongCheckpoints

final class SoundCloudTests: XCTestCase {
    @MainActor
    func testLocalPlayerBootAndControls() async throws {
        let view = SoundCloudBridge.makeView()
        let bridge = SoundCloudBridge()
        bridge.attach(to: view)
        defer { bridge.detach() }
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = try XCTUnwrap(scene?.windows.first)
        view.frame = window.bounds
        window.addSubview(view)
        defer { view.removeFromSuperview() }
        try await until("packaged player") {
            (try? await view.evaluateJavaScript("typeof document.getElementById('open') === 'object' && typeof window.checkpointCommand === 'function'") as? Bool) == true
        }
        let worked = try await view.evaluateJavaScript("""
            (() => {
                const get=id=>document.getElementById(id);
                get('link').value='https://example.org/invalid';
                get('open').click();
                return !get('error').hidden && !document.querySelector('iframe') &&
                  window.CheckpointRules.next(3,[{time:3},{time:8}],19)===8;
            })()
            """)
        XCTAssertEqual(worked as? Bool, true)
        // A real postMessage from the page must reach the native command owner.
        _ = try await view.evaluateJavaScript("""
            window.testEvents=[];
            window.checkpointCommand=(a,s,t)=>{testEvents.push([a,s,t]);return true};
            window.webkit.messageHandlers.checkpointHost.postMessage({kind:'state',playing:true,title:'Bridge test',artist:'',duration:19,position:1.5});
            """)
        try await until("media activation") { SoundCloudBridge.active === bridge }
        let cc = MPRemoteCommandCenter.shared()
        let next = try XCTUnwrap(bridge.remote.handler(for: cc.nextTrackCommand))
        let previous = try XCTUnwrap(bridge.remote.handler(for: cc.previousTrackCommand))
        XCTAssertEqual(next(nil), .success)
        XCTAssertEqual(previous(nil), .success)
        _ = try await DropCheckpointIntent().perform()
        try await until("remote and Siri commands") {
            (try? await view.evaluateJavaScript("testEvents.length") as? Int) == 3
        }
        let events = try await view.evaluateJavaScript("testEvents.map(e=>e[0]+' '+e[1]).sort().join(',')")
        XCTAssertEqual(events as? String, "drop Siri,next Remote,previous Remote")
        bridge.detach()
        XCTAssertNil(SoundCloudBridge.active)
        XCTAssertNil(bridge.remote.handler(for: cc.nextTrackCommand))
    }

    @MainActor
    private func until(_ reason: String, _ ready: @escaping @MainActor () async -> Bool) async throws {
        let deadline = Date().addingTimeInterval(70)
        while Date() < deadline {
            if await ready() { return }
            try await Task.sleep(for: .milliseconds(200))
        }
        throw NSError(domain: "SoundCloudTests", code: 1, userInfo: [
            NSLocalizedDescriptionKey: "Timed out waiting for " + reason
        ])
    }
}
