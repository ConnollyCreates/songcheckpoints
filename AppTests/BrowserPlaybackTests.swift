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
            const wait = async (condition) => {
              for(let i=0;i<160;i++){
                if(condition())return;
                await new Promise(resolve=>setTimeout(resolve,100));
              }
              throw Error(document.getElementById('file-status').textContent+' / '+document.getElementById('status').textContent);
            };
            const get = id => document.getElementById(id);
            const audio = document.querySelector('audio');
            await wait(()=>!get('play').disabled && audio.readyState>0);
            get('play').click();
            await wait(()=>!audio.paused && audio.currentTime>0.05);
            const burst = () => ['next','next','previous','next'].forEach(id=>get(id).click());
            burst();
            await wait(()=>!audio.seeking && audio.currentTime>32.05 && audio.currentTime<36);
            get('play').click();
            burst();
            await wait(()=>audio.paused && !audio.seeking && Math.abs(audio.currentTime-64)<0.05);
            get('play').click();
            await wait(()=>!audio.paused && audio.currentTime>64.1);
            get('play').click();
            const file = await (await fetch('SignalRun.m4a')).blob();
            const transfer = new DataTransfer();
            transfer.items.add(new File([file], 'iOS recording.m4a',{type:'audio/mp4'}));
            get('library').click();
            get('audio-files').files = transfer.files;
            get('audio-files').dispatchEvent(new Event('change'));
            await wait(()=>get('title').textContent === 'iOS recording' && audio.readyState > 0);
            get('play').click();
            await wait(()=>!audio.paused && audio.currentTime > 0.05);
            get('play').click();
            const s=get('seek');
            s.value='21.3';s.dispatchEvent(new Event('change'));
            await wait(()=>Math.abs(audio.currentTime-21.3)<0.05);
            get('drop').click();
            s.value='0';s.dispatchEvent(new Event('change'));
            await wait(()=>audio.currentTime<0.05);
            get('next').click();
            await wait(()=>Math.abs(audio.currentTime-21)<0.05);
            window.beforeReload=true;
            return get('cues').textContent;
            """)
        XCTAssertTrue(result.contains("0:21.0"), result)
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
    }

    // The overload with two 'in:' labels has a default completion handler.
    // Pass an explicit one so Swift never picks the synchronous Void result.
    @MainActor
    private func run(_ browser: WKWebView, _ script: String) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            browser.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
                continuation.resume(with: result.map { $0 as? String ?? "Not a string" })
            }
        }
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
                    typeof document.getElementById('drop')?.onclick === 'function' &&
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
