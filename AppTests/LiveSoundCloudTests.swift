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
    func testSetSwitchUsesTheNextRecordingsCues() async throws {
        let playlists = SoundCloudBridge.playlistsKey
        let savedRows = UserDefaults.standard.string(forKey: playlists)
        UserDefaults.standard.set("[]", forKey: playlists)
        defer { UserDefaults.standard.set(savedRows, forKey: playlists) }
        let key = SoundCloudBridge.collectionKey
        let backup = UserDefaults.standard.string(forKey: key)
        UserDefaults.standard.removeObject(forKey: key)
        defer { UserDefaults.standard.set(backup, forKey: key) }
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
        let opened = try await run(view, """
            const get=id=>document.getElementById(id);
            get('exampleProfile').click();
            const find=id=>document.querySelector('#choices [data-key="playlists:'+id+'"]');
            for(let i=0;i<280;i++){
              if(find('55323442')&&find('55323699'))break;
              if(!get('error').hidden)return get('error').textContent;
              await new Promise(r=>setTimeout(r,100));
            }
            if(!find('55323442')||!find('55323699'))return 'No NASA playlist choices';
            find('55323442').click();
            find('55323699').click();
            get('commitPicker').click();
            if(document.querySelectorAll('#imports .openSet').length!==2)return 'Both sets must be available';
            document.querySelector('#imports [data-key="playlists:55323442"]').click();
            for(let i=0;i<330;i++){
              if(!get('drop').disabled && get('marks').textContent.includes('Goodnight'))return 'ready';
              if(!get('error').hidden)return get('error').textContent;
              await new Promise(r=>setTimeout(r,100));
            }
            return get('track-title').textContent+' '+get('source-info').textContent;
            """)
        guard opened == "ready" else { return XCTFail("Apollo set unavailable. \(opened)") }
        let chosen = UserDefaults.standard.string(forKey: playlists) ?? ""
        XCTAssertTrue(chosen.contains("55323442") && chosen.contains("55323699"))
        print("SOUNDCLOUD: Official profile metadata, selected and imported both public sets")
        let jumped = try await run(view, """
            const get=id=>document.getElementById(id);
            get('next-song').click();
            for(let i=0;i<180;i++){
              if(get('song-picker').value==='1' && get('marks').textContent.includes('Liftoff') && !get('drop').disabled)break;
              await new Promise(r=>setTimeout(r,100));
            }
            const widget=SC.Widget(document.querySelector('iframe'));
            const title=get('track-title').textContent;
            if(!get('marks').textContent.includes('Liftoff')||get('marks').textContent.includes('Goodnight'))return title;
            get('marks').querySelectorAll('.cue-play')[1].click();
            for(let i=0;i<150;i++){
              const t=await new Promise(r=>widget.getPosition(r));
              const paused=await new Promise(r=>widget.isPaused(r));
              if(!paused&&t>=11600&&t<14600)return 'confirmed';
              await new Promise(r=>setTimeout(r,100));
            }
            return title+' '+get('status').textContent;
            """)
        XCTAssertEqual(jumped, "confirmed")
        XCTAssertTrue(UserDefaults.standard.string(forKey: key)?.contains("172374177") == true)
        print("SOUNDCLOUD: Apollo track two seek \(jumped)")
    }

    @MainActor
    func testOfficialWidgetSeeksThroughRemoteHandlers() async throws {
        let key = SoundCloudBridge.savedKey
        let original = UserDefaults.standard.string(forKey: key)
        UserDefaults.standard.removeObject(forKey: key)
        defer { UserDefaults.standard.set(original, forKey: key) }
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
              if(t>3150 && t<5500)return 'yes';
              await new Promise(r=>setTimeout(r,100));
            }
            return 'no';
            """)
        XCTAssertEqual(resumed, "yes")
        let count = try await run(view, "return document.getElementById('remote').textContent")
        XCTAssertEqual(count, "Remote jumps · 3")
        // Check a moving seek as well as the exact paused positions. Require
        // the player to keep running and the fourth request to target 0:08.
        XCTAssertEqual(next(nil), .success)
        let moving = try await run(view, """
            const widget=SC.Widget(document.querySelector('iframe'));
            for(let i=0;i<100;i++){
              const t=await new Promise(r=>widget.getPosition(r));
              if(t>8170 && t<12500 && document.getElementById('status').textContent.includes('Next → 0:08.0') &&
                 document.getElementById('remote').textContent==='Remote jumps · 4' &&
                 !(await new Promise(r=>widget.isPaused(r))))return 'yes';
              await new Promise(r=>setTimeout(r,80));
            }
            return document.getElementById('status').textContent;
            """)
        XCTAssertEqual(moving, "yes")
        print("SOUNDCLOUD: seek during playback confirmed = \(moving)")
        let snapshot = try await view.takeSnapshot(configuration: nil)
        let capture = XCTAttachment(image: snapshot)
        capture.name = "SoundCloud live sample"
        capture.lifetime = .keepAlways
        add(capture)
        XCTAssertEqual(pause(nil), .success)
        let stopped = try await run(view, """
            const widget=SC.Widget(document.querySelector('iframe'));
            for(let i=0;i<60;i++){
              if(await new Promise(r=>widget.isPaused(r)))return 'yes';
              await new Promise(r=>setTimeout(r,100));
            }
            return 'no';
            """)
        XCTAssertEqual(stopped, "yes")
        bridge.command("scrub", position: 11)
        try await check(view, milliseconds: 11000)
        _ = try await DropCheckpointIntent().perform()
        let marked = try await run(view, """
            for(let i=0;i<80;i++){
              if(document.getElementById('count').textContent==='4' &&
                 document.getElementById('marks').textContent.includes('0:11.0'))return 'yes';
              await new Promise(r=>setTimeout(r,100));
            }
            return 'no';
            """)
        XCTAssertEqual(marked, "yes")
        print("SOUNDCLOUD: Drop Checkpoint intent added cue at 11s = \(marked)")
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
        // This sequence runs while paused. Confirm Now Playing gets each
        // update, including two jumps inside the normal progress interval.
        let target = Double(milliseconds) / 1000
        var elapsed: Double?
        for _ in 0..<60 {
            let info = MPNowPlayingInfoCenter.default().nowPlayingInfo
            elapsed = info?[MPNowPlayingInfoPropertyElapsedPlaybackTime] as? Double
            if let elapsed, abs(elapsed - target) < 0.15 { break }
            try await Task.sleep(for: .milliseconds(80))
        }
        let actual = try XCTUnwrap(elapsed)
        print("SOUNDCLOUD: iOS Now Playing read \(actual)s for \(target)s")
        XCTAssertEqual(actual, target, accuracy: 0.15)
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
