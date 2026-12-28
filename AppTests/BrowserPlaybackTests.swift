import XCTest
import UIKit
import WebKit
@testable import SongCheckpoints

/// This uses the iOS framework, not a desktop browser with an iPhone user agent.
/// scripts/test-iphone.sh serves the same static assets on the Mac's loopback.
final class BrowserPlaybackTests: XCTestCase {
    @MainActor
    func testImportSeekAndReopenInIOSWebKit() async throws {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let browser = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = try XCTUnwrap(scene?.windows.first)
        window.addSubview(browser)
        defer { browser.removeFromSuperview() }
        let local = try XCTUnwrap(URL(string: "http://127.0.0.1:48227/"))
        browser.load(URLRequest(url: local))
        try await waitUntilLoaded(browser, url: local)
        let result = try await run(browser, """
            const get = id => document.getElementById(id);
            const audio = document.querySelector('audio');
            const wait = async (stage,condition,seconds=20) => {
              const deadline=performance.now()+seconds*1000;
              do {
                if(condition())return;
                await new Promise(resolve=>setTimeout(resolve,100));
              } while(performance.now()<deadline);
              throw Error(stage+' '+JSON.stringify({
                ready:audio.readyState,paused:audio.paused,time:audio.currentTime,
                network:audio.networkState,seeking:audio.seeking,error:audio.error?.code,
                protocol:audio.currentSrc.split(':')[0],status:get('status').textContent,
                files:get('file-status').textContent
              }));
            };
            // Match an iPhone user's first tap. WebKit can defer loading
            // metadata until Play, especially during a cold simulator boot.
            await wait('wheel test controls',()=>!get('play').disabled,45);
            get('play').click();
            await wait('demo playback',()=>audio.readyState>0 && !audio.paused && audio.currentTime>0.05,75);
            const burst = () => ['next','next','previous','next'].forEach(id=>get(id).click());
            burst();
            await wait('playing burst',()=>!audio.seeking && audio.currentTime>32.05 && audio.currentTime<36);
            get('play').click();
            burst();
            await wait('paused burst',()=>audio.paused && !audio.seeking && Math.abs(audio.currentTime-64)<0.05);
            get('play').click();
            await wait('resume at 64s',()=>!audio.paused && audio.currentTime>64.1);
            get('play').click();
            const file = await (await fetch('SignalRun.m4a')).blob();
            const transfer = new DataTransfer();
            transfer.items.add(new File([file], 'iOS recording.m4a',{type:'audio/mp4'}));
            get('library').click();
            get('audio-files').files = transfer.files;
            get('audio-files').dispatchEvent(new Event('change'));
            await wait('imported recording',()=>get('title').textContent === 'iOS recording',40);
            get('play').click();
            await wait('imported playback',()=>audio.readyState>0 && !audio.paused && audio.currentTime>0.05,40);
            get('play').click();
            const s=get('seek');
            s.value='21.3';s.dispatchEvent(new Event('change'));
            await wait('file scrub',()=>audio.paused && !audio.seeking && Math.abs(audio.currentTime-21.3)<0.05);
            get('drop').click();
            s.value='0';s.dispatchEvent(new Event('change'));
            await wait('rewind',()=>!audio.seeking && audio.currentTime<0.05);
            get('next').click();
            await wait('jump to saved cue',()=>!audio.seeking && Math.abs(audio.currentTime-21)<0.05);
            window.beforeReload=true;
            return get('cues').textContent;
            """)
        XCTAssertTrue(result.contains("0:21.0"), result)
        print("WEBKIT: played the demo, imported a recording and jumped to 21s")
        browser.reload()
        try await waitUntilLoaded(browser, url: local)
        let saved = try await run(browser, """
            document.getElementById('library').click();
            for(let i=0;i<80;i++){
              const choice=Array.from(document.querySelectorAll('.pick-track')).find(e=>e.textContent.includes('iOS recording'));
              if(choice){
                choice.click();
                const audio=document.querySelector('audio');
                for(let k=0;k<100;k++){
                  if(!audio.paused && audio.currentTime>0.1) return document.getElementById('cues').textContent;
                  await new Promise(resolve=>setTimeout(resolve,100));
                }
                return 'Saved recording did not play';
              }
              await new Promise(resolve=>setTimeout(resolve,100));
            }
            return 'Recording missing after reload';
            """)
        XCTAssertTrue(saved.contains("0:21.0"), saved)
        print("WEBKIT: replayed the imported file and found the cue after reload")
    }

    @MainActor
    func testPlaylistComparisonSeeksInIOSWebKitWithoutRangeSupport() async throws {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        let browser = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let window = try XCTUnwrap(scene?.windows.first)
        window.addSubview(browser)
        defer { browser.removeFromSuperview() }
        let local = try XCTUnwrap(URL(string: "http://127.0.0.1:48227/playlist-lab.html"))
        browser.load(URLRequest(url: local))
        try await waitUntilLoaded(browser, url: local)
        let result = try await run(browser, """
            const get=id=>document.getElementById(id);
            const action=id=>document.querySelector('[data-id="'+id+'"]').click();
            get('entry-choice').value='saved';
            get('mode-choice').value='auto';
            action('explore');action('resume');action('cue-1');
            const audio=get('sample-audio');
            for(let i=0;i<190;i++){
              if(!audio.paused && audio.currentTime>32.05 && audio.currentTime<36 &&
                 get('sound-state').textContent.includes('0:32') && get('success').dataset.actions==='2'){
                audio.pause();return 'confirmed';
              }
              await new Promise(resolve=>setTimeout(resolve,100));
            }
            return get('sound-state').textContent+' '+audio.currentTime+' '+audio.error?.code;
            """)
        XCTAssertEqual(result,"confirmed")
        print("WEBKIT: comparison demo playhead past 32s \(result)")
    }

    // The overload with two 'in:' labels has a default completion handler.
    // Pass an explicit one so Swift never picks the synchronous Void result.
    @MainActor
    private func run(_ browser: WKWebView, _ script: String) async throws -> String {
        // Keep the stage and media state if WebKit turns a rejected Promise
        // into a generic Swift error. A failed stage is always a test failure.
        let wrapped = """
            try { return await (async()=>{ \(script) })(); }
            catch(error) { return 'WEBKIT_ERROR '+String(error); }
            """
        let value: String = try await withCheckedThrowingContinuation { continuation in
            browser.callAsyncJavaScript(wrapped, arguments: [:], in: nil, in: .page) { result in
                continuation.resume(with: result.map { $0 as? String ?? "Not a string" })
            }
        }
        if value.hasPrefix("WEBKIT_ERROR ") {
            print("WEBKIT: \(value)")
            throw NSError(domain: "BrowserPlaybackTests", code: 2,
                          userInfo: [NSLocalizedDescriptionKey: value])
        }
        return value
    }

    @MainActor
    private func waitUntilLoaded(_ browser: WKWebView, url: URL) async throws {
        // An entirely cold simulator can still be booting WebKit's network
        // service after 15 seconds. Never execute imports on about:blank.
        let start = ProcessInfo.processInfo.systemUptime
        var restartedBlankFrame = false
        while ProcessInfo.processInfo.systemUptime - start < 70 {
            if browser.url == url, !browser.isLoading {
                let ready = try? await browser.evaluateJavaScript("""
                    !window.beforeReload && location.protocol === 'http:' &&
                    (typeof document.getElementById('drop')?.onclick === 'function' ||
                     !!document.getElementById('entry-choice')) &&
                    document.readyState === 'complete'
                    """)
                if ready as? Bool == true { return }
            } else if !restartedBlankFrame, ProcessInfo.processInfo.systemUptime - start > 30,
                      browser.url == nil || browser.url?.absoluteString == "about:blank" {
                restartedBlankFrame = true
                print("No navigation committed after 30s. Opening loopback in the blank WebKit frame.")
                browser.load(URLRequest(url: url))
            }
            try await Task.sleep(for: .milliseconds(200))
        }
        let state = try? await browser.evaluateJavaScript(
            "location.href + ' ' + document.readyState + ' ' + document.body.innerText.slice(0,150)")
        throw NSError(domain: "BrowserPlaybackTests", code: 1, userInfo: [
            NSLocalizedDescriptionKey: "Loopback page unavailable. \(String(describing: state))"
        ])
    }
}
