import XCTest
import UIKit
import WebKit
import MediaPlayer
import CheckpointCore
@testable import SongCheckpoints

final class SoundCloudTests: XCTestCase {
    @MainActor
    func testLocalPlayerBootAndControls() async throws {
        let view = SoundCloudBridge.makeView()
        let bridge = SoundCloudBridge()
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = try XCTUnwrap(scene?.windows.first)
        view.frame = window.bounds
        window.addSubview(view)
        bridge.attach(to: view)
        defer { bridge.detach(); view.removeFromSuperview() }
        try await until("packaged player") {
            (try? await self.evaluate(view, "!!document.getElementById('open') && typeof window.checkpointCommand === 'function'") as? Bool) == true
        }
        let worked = try await evaluate(view, """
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
        _ = try await evaluate(view, """
            window.testEvents=[];
            window.checkpointCommand=(a,s,t)=>{testEvents.push([a,s,t]);return true};
            window.webkit.messageHandlers.checkpointHost.postMessage({kind:'state',playing:true,title:'Bridge test',artist:'',duration:19,position:1.5});
            true;
            """)
        try await until("media activation") { SoundCloudBridge.active === bridge }
        let cc = MPRemoteCommandCenter.shared()
        let next = try XCTUnwrap(bridge.remote.handler(for: cc.nextTrackCommand))
        let previous = try XCTUnwrap(bridge.remote.handler(for: cc.previousTrackCommand))
        XCTAssertEqual(next(nil), .success)
        XCTAssertEqual(previous(nil), .success)
        do { _ = try await DropCheckpointIntent().perform() }
        catch { return XCTFail("SoundCloud Drop Checkpoint shortcut failed: \(error)") }
        try await until("remote and Siri commands") {
            (try? await self.evaluate(view, "testEvents.length") as? Int) == 3
        }
        let events = try await evaluate(view, "testEvents.map(e=>e[0]+' '+e[1]).sort().join(',')")
        XCTAssertEqual(events as? String, "drop Siri,next Remote,previous Remote")
        bridge.detach()
        XCTAssertNil(SoundCloudBridge.active)
        XCTAssertNil(bridge.remote.handler(for: cc.nextTrackCommand))
    }

    @MainActor
    func testMarksSurviveClosingAndRemainLiteralText() async throws {
        let key = SoundCloudBridge.savedKey
        let saved = UserDefaults.standard.string(forKey: key)
        UserDefaults.standard.removeObject(forKey: key)
        defer { UserDefaults.standard.set(saved, forKey: key) }
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = try XCTUnwrap(scene?.windows.first)
        for pass in 1...2 {
            let view = SoundCloudBridge.makeView()
            let bridge = SoundCloudBridge()
            window.addSubview(view)
            view.frame = window.bounds
            bridge.attach(to: view)
            defer { bridge.detach(); view.removeFromSuperview() }
            try await until("player \(pass)") {
                (try? await self.evaluate(view, "typeof window.checkpointCommand") as? String) == "function"
            }
            if pass == 1 {
                let sent = try await evaluate(view, """
                    (() => {
                        const value = JSON.stringify({34:{title:'<i>My track</i>',link:'https://soundcloud.com/artist/signal-run',
                          points:[{time:9.51,label:'" + window.unwanted + "'}],updated:1}});
                        window.webkit.messageHandlers.checkpointHost.postMessage({kind:'marks',data:value});
                        return value;
                    })()
                    """)
                let json = try XCTUnwrap(sent as? String)
                try await until("saving marks") { UserDefaults.standard.string(forKey: key) == json }
            } else {
                let restored = try await evaluate(view, """
                    (() => {
                        const row = document.querySelector('.reopen');
                        const cue = JSON.parse(window.checkpointSaved)['34'].points[0];
                        return row?.textContent === '<i>My track</i>1 checkpoint' && !row.querySelector('i') &&
                          cue.time === 9.51 && cue.label === '" + window.unwanted + "';
                    })()
                    """)
                XCTAssertEqual(restored as? Bool, true)
                _ = try await evaluate(view, """
                    document.querySelector('.forget').click();
                    document.getElementById('forget').click();
                    true;
                    """)
                try await until("forgetting marks") { UserDefaults.standard.string(forKey: key) == "{}" }
            }
        }
    }

    @MainActor
    func testSavedPlaylistsPersistAcrossPrivateWebViewsAndNeverOpenAutomatically() async throws {
        let key = SoundCloudBridge.playlistsKey
        let previous = UserDefaults.standard.string(forKey: key)
        defer { UserDefaults.standard.set(previous, forKey: key) }
        let row = #"{"kind":"playlists","id":"654","key":"playlists:654","link":"https://soundcloud.com/field/sets/road","owner":"field","title":"Road <em>mix</em>","author":"Field"}"#
        UserDefaults.standard.set("[\(row)]", forKey: key)
        for pass in 0..<2 {
            let view = SoundCloudBridge.makeView()
            let bridge = SoundCloudBridge()
            let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
            let window = try XCTUnwrap(scene?.windows.first)
            view.frame = window.bounds
            window.addSubview(view)
            bridge.attach(to: view)
            defer { bridge.detach(); view.removeFromSuperview() }
            try await until("native playlists") {
                (try? await self.evaluate(view, "typeof window.checkpointCommand") as? String) == "function"
            }
            let count = try await evaluate(view, "document.querySelectorAll('#imports .openSet').length")
            XCTAssertEqual(count as? Int, pass == 0 ? 1 : 0)
            let silent = try await evaluate(view, "!document.querySelector('iframe') && document.getElementById('examples').hidden")
            XCTAssertEqual(silent as? Bool, true)
            if pass == 0 {
                let removed = try await evaluate(view, """
                    (() => {
                        const node=document.querySelector('#imports .openSet b');
                        if(!node||node.children.length||node.textContent!=='Road <em>mix</em>')return false;
                        document.querySelector('#imports .removeList').click();
                        return true;
                    })()
                    """)
                XCTAssertEqual(removed as? Bool, true)
                try await until("forget a playlist") { UserDefaults.standard.string(forKey: key) == "[]" }
            }
        }
    }

    @MainActor
    func testShareActionHandsTheLinkToTheBundledPlayerAndRejectsNonPublicInput() async throws {
        let inbox = SoundCloudInbox.shared
        let old = inbox.request
        defer { inbox.request = old }
        let action = OpenSoundCloudPlaylistIntent()
        action.link = "https://soundcloud.com/test/sets/road"
        _ = try await action.perform()
        XCTAssertEqual(inbox.request?.link,action.link)
        let bridge = SoundCloudBridge()
        let view = SoundCloudBridge.makeView()
        bridge.incomingLink = "https://soundcloud.com/test/sets/road/s-private"
        bridge.attach(to: view)
        defer { bridge.detach() }
        try await until("share validation") {
            let valid = try? await self.evaluate(view, """
                document.getElementById("error")?.hidden === false && !document.querySelector("iframe") &&
                !document.getElementById("link").value
                """)
            return valid as? Bool == true
        }
    }

    @MainActor
    func testOneLibraryApprovalRoutesExactVersionsAndProtectsBothStores() async throws {
        let shelf = RecordingShelf.shared
        let backup = shelf.snapshot
        let defaults = UserDefaults.standard
        let key = SoundCloudBridge.collectionKey
        let previous = defaults.string(forKey: key)
        let personal = defaults.string(forKey: SoundCloudBridge.savedKey)
        defer {
            shelf.restore(backup)
            defaults.set(previous, forKey: key)
        }
        let mark = CheckpointPack.Point(time: 11.7, label: "Liftoff")
        let version = "2025-12-31T15:26:08Z"
        let mixed = try CheckpointPack(name: "Group pack", tracks: [
            .init(key: "store:172374177", durationMs: 24862, points: [.init(time: 2, label: "Music version")]),
            .init(key: "soundcloud:172374177", durationMs: 24862, points: [mark], version: version)
        ])
        // A malformed existing collection must not allow a partial Music update.
        defaults.set("[]", forKey: key)
        XCTAssertThrowsError(try shelf.add(mixed))
        XCTAssertEqual(shelf.snapshot.entries, backup.entries)
        XCTAssertEqual(defaults.string(forKey: key), "[]")
        defaults.set(#"{"sets":[],"muted":["788"],"accepted":null}"#, forKey: key)
        try shelf.add(mixed)
        XCTAssertEqual(shelf.entry(key: "store:172374177", seconds: 24.862)?.points.first?.time, 2)
        XCTAssertNil(shelf.entry(key: "soundcloud:172374177", seconds: 24.862))
        let view = SoundCloudBridge.makeView()
        let bridge = SoundCloudBridge()
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = try XCTUnwrap(scene?.windows.first)
        view.frame = window.bounds
        window.addSubview(view)
        bridge.attach(to: view)
        defer { bridge.detach(); view.removeFromSuperview() }
        try await until("mixed pack bridge") {
            (try? await self.evaluate(view, "typeof window.checkpointCommand") as? String) == "function"
        }
        let ok = try await evaluate(view, """
            (() => {
                const state = JSON.parse(window.checkpointCollection);
                const pack = CheckpointCatalog.indexPack(state.accepted);
                const song = {key:'soundcloud:172374177',durationMs:24862,version:'2025-12-31T15:26:08Z'};
                const exact = CheckpointCatalog.match(pack,song);
                return document.querySelector('#pack-active').textContent.includes('1 shared recording') &&
                    state.names[song.key] === 'Group pack' && state.muted.includes('788') &&
                    pack.entries.size === 1 && !pack.entries.has('store:172374177') &&
                    exact.points[0].time === 11.7 && !CheckpointCatalog.match(pack,{...song,version:'2026-01-01T00:00:00Z'});
            })()
            """)
        XCTAssertEqual(ok as? Bool, true)
        XCTAssertEqual(defaults.string(forKey: SoundCloudBridge.savedKey), personal)
        try shelf.removeCloudPacks()
        let after = try SoundCloudPackStorage(serialized: defaults.string(forKey: key))
        XCTAssertTrue(after.keys.isEmpty)
        XCTAssertTrue(try after.serialized().contains("788"))
        XCTAssertEqual(shelf.entry(key: "store:172374177", seconds: 24.862)?.points.first?.time, 2)
        print("SOUNDCLOUD: one mixed approval reached its two independent players")
    }

    @MainActor
    private func evaluate(_ view: WKWebView, _ script: String, line: UInt = #line) async throws -> Any? {
        try await withCheckedThrowingContinuation { continuation in
            view.evaluateJavaScript(script) { value, error in
                if let error {
                    print("SOUNDCLOUD: JavaScript at line \(line) failed. \(error)")
                    continuation.resume(throwing: error)
                } else { continuation.resume(returning: value) }
            }
        }
    }

    @MainActor
    private func until(_ reason: String, _ ready: @escaping @MainActor () async -> Bool) async throws {
        print("SOUNDCLOUD: waiting for \(reason)")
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
