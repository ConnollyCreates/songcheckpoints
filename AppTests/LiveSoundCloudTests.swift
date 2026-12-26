#if targetEnvironment(simulator)
import XCTest
import WebKit
import UIKit
import MediaPlayer
@testable import SongCheckpoints

/// Explicit opt-in. A public NASA launch recording exercises the provider
/// without a user account or any access to personal songs or login state.
final class LiveSoundCloudTests: XCTestCase {
    @MainActor
    func testOfficialWidgetSeeksThroughRemoteHandlers() async throws {
        let bridge = SoundCloudBridge()
        let view = SoundCloudBridge.makeView()
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = try XCTUnwrap(scene?.windows.first)
        view.frame = window.bounds
        window.addSubview(view)
        bridge.attach(to: view)
        defer { bridge.detach(); view.removeFromSuperview() }
        let deadline = Date().addingTimeInterval(65)
        while Date() < deadline {
            if (try? await view.evaluateJavaScript("typeof window.checkpointCommand") as? String) == "function" { break }
            try await Task.sleep(for: .milliseconds(200))
        }
        let title = try await run(view, """
            document.getElementById('sample').click();
            for(let i=0;i<350;i++){
              if(!document.getElementById('drop').disabled)
                return document.getElementById('track-title').textContent;
              const err=document.getElementById('error');
              if(err && !err.hidden) return err.textContent;
              await new Promise(r=>setTimeout(r,100));
            }
            return 'Provider did not respond';
            """)
        guard title.contains("STS-131") else { return XCTFail("SoundCloud could not open the NASA sample. \(title)") }
        let started = try await run(view, """
            const widget=SC.Widget(document.querySelector('iframe'));
            document.getElementById('play').click();
            for(let i=0;i<180;i++){
              const t=await new Promise(r=>widget.getPosition(r));
              if(t>120 && document.getElementById('play').getAttribute('aria-label')==='Pause')return 'yes';
              await new Promise(r=>setTimeout(r,100));
            }
            return document.getElementById('status').textContent;
            """)
        guard started == "yes" else { return XCTFail("No progress from the live player. \(started)") }
        let center = MPRemoteCommandCenter.shared()
        for _ in 0..<50 {
            if bridge.remote.handler(for: center.pauseCommand) != nil { break }
            try await Task.sleep(for: .milliseconds(100))
        }
        let pause = try XCTUnwrap(bridge.remote.handler(for: center.pauseCommand))
        let play = try XCTUnwrap(bridge.remote.handler(for: center.playCommand))
        let next = try XCTUnwrap(bridge.remote.handler(for: center.nextTrackCommand))
        let previous = try XCTUnwrap(bridge.remote.handler(for: center.previousTrackCommand))
        XCTAssertEqual(pause(nil), .success)
        let paused = try await run(view, """
            const widget=SC.Widget(document.querySelector('iframe'));
            for(let i=0;i<60;i++){
              if(await new Promise(r=>widget.isPaused(r)))return 'yes';
              await new Promise(r=>setTimeout(r,100));
            }
            return 'no';
            """)
        XCTAssertEqual(paused, "yes")
        bridge.command("scrub", position: 0.5)
        try await check(view, milliseconds: 500)
        for (handler,target) in [(next,3000),(next,8000),(previous,3000)] {
            XCTAssertEqual(handler(nil), .success)
            try await check(view, milliseconds: target)
        }
        XCTAssertEqual(play(nil), .success)
        let resumed = try await run(view, """
            const widget=SC.Widget(document.querySelector('iframe'));
            for(let i=0;i<100;i++){
              const t=await new Promise(r=>widget.getPosition(r));
              if(t>3150 && t<8000)return 'yes';
              await new Promise(r=>setTimeout(r,100));
            }
            return 'no';
            """)
        XCTAssertEqual(resumed, "yes")
        let count = try await run(view, "return document.getElementById('remote').textContent")
        XCTAssertEqual(count, "Remote jumps · 3")
        let snapshot = try await view.takeSnapshot(configuration: nil)
        let capture = XCTAttachment(image: snapshot)
        capture.name = "SoundCloud live sample"
        capture.lifetime = .keepAlways
        add(capture)
    }

    @MainActor
    private func check(_ view: WKWebView, milliseconds: Int) async throws {
        let text = try await run(view, """
            const widget=SC.Widget(document.querySelector('iframe'));
            let t;
            for(let i=0;i<60;i++){
              t=await new Promise(r=>widget.getPosition(r));
              if(Math.abs(t-\(milliseconds))<150)break;
              await new Promise(r=>setTimeout(r,100));
            }
            return String(t);
            """)
        print("SOUNDCLOUD: requested \(milliseconds)ms, widget reported \(text)ms")
        XCTAssertEqual(try XCTUnwrap(Double(text)), Double(milliseconds), accuracy: 150)
    }

    @MainActor
    private func run(_ view: WKWebView, _ source: String) async throws -> String {
        // Bound every provider call, including getters whose callback never arrives.
        let bounded = """
            return await Promise.race([
              (async()=>{ \(source) })(),
              new Promise(resolve=>setTimeout(()=>resolve('SoundCloud call timed out'),40000))
            ]);
            """
        return try await withCheckedThrowingContinuation { continuation in
            view.callAsyncJavaScript(bounded, arguments: [:], in: nil, in: .page) { result in
                continuation.resume(with: result.map { $0 as? String ?? "Unknown response" })
            }
        }
    }
}
#endif
