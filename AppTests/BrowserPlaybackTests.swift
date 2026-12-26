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
        try await waitUntilLoaded(browser)
        let result = try await browser.callAsyncJavaScript("""
            const wait = async (condition) => {
              for(let i=0;i<160;i++){
                if(condition())return;
                await new Promise(resolve=>setTimeout(resolve,100));
              }
              throw Error(document.getElementById('file-status').textContent+' / '+document.getElementById('status').textContent);
            };
            const get = id => document.getElementById(id);
            const audio = document.querySelector('audio');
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
            return get('cues').textContent;
            """, arguments: [:], in: nil, in: .page)
        XCTAssertTrue((result as? String)?.contains("0:21.0") == true)
        browser.reload()
        try await Task.sleep(for: .milliseconds(350))
        try await waitUntilLoaded(browser)
        let saved = try await browser.callAsyncJavaScript("""
            document.getElementById('library').click();
            for(let i=0;i<80;i++){
              const choice=Array.from(document.querySelectorAll('.pick-track')).find(e=>e.textContent.includes('iOS recording'));
              if(choice){choice.click();return document.getElementById('cues').textContent;}
              await new Promise(resolve=>setTimeout(resolve,100));
            }
            return 'Recording missing after reload';
            """, arguments: [:], in: nil, in: .page)
        XCTAssertTrue((saved as? String)?.contains("0:21.0") == true, String(describing: saved))
    }

    @MainActor
    private func waitUntilLoaded(_ browser: WKWebView) async throws {
        for _ in 0..<150 {
            let ready = try? await browser.evaluateJavaScript(
                "typeof document.getElementById('drop')?.onclick === 'function' && document.readyState === 'complete'")
            if ready as? Bool == true { return }
            try await Task.sleep(for: .milliseconds(100))
        }
        let body = try? await browser.evaluateJavaScript("document.body.innerText.slice(0,150)")
        XCTFail("Test page failed to load. \(String(describing: body))")
    }
}
