import Foundation
import WebKit
import UIKit
import AVFoundation
import MediaPlayer
import CheckpointCore

/// One isolated SoundCloud widget. Never place an external stream in the
/// device or Music queue. This bridge only handles the bundled top-level page.
@MainActor
final class SoundCloudBridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    static private(set) weak var active: SoundCloudBridge?
    static let collectionKey = "soundcloud.collection.v1"
    static let savedKey = "soundcloud.cues.v1"
    static let playlistsKey = "soundcloud.playlists.v1"
    private static let handler = "checkpointHost"
    private let page = Bundle.main.url(forResource: "index", withExtension: "html")
    private weak var browser: WKWebView?
    private var playing = false
    private var ownsCommands = false
    private var observers: [NSObjectProtocol] = []
    private var idleBefore: Bool?
    let remote = RemoteControls()
    var incomingLink: String?
    var onExit: (() -> Void)?
    var onFailure: (() -> Void)?

    static func makeView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        // Loading a link never starts playback. The visible controls ask
        // SoundCloud to play asynchronously in response to a user gesture.
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = false
        view.backgroundColor = UIColor(red: 0.03, green: 0.09, blue: 0.11, alpha: 1)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.allowsBackForwardNavigationGestures = false
        return view
    }

    func attach(to view: WKWebView) {
        browser = view
        guard let page else { onFailure?(); return }
        let controller = view.configuration.userContentController
        controller.add(self, name: Self.handler)
        // Serialize as a quoted string so a cue name can never become script.
        let collection = UserDefaults.standard.string(forKey: Self.collectionKey) ?? "{}"
        let collectionLiteral = (try? JSONEncoder().encode(collection)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"{}\""
        controller.addUserScript(WKUserScript(source: "window.checkpointCollection = \(collectionLiteral);",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let saved = UserDefaults.standard.string(forKey: Self.savedKey) ?? "{}"
        let literal = (try? JSONEncoder().encode(saved)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"{}\""
        controller.addUserScript(WKUserScript(source: "window.checkpointSaved = \(literal);",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        // The widget runs in a non-persistent data store. Only the user's
        // explicit playlist choices cross from the local page to the app.
        if let rows = UserDefaults.standard.string(forKey: Self.playlistsKey),
           let bytes = try? JSONEncoder().encode(rows),
           let literal = String(data: bytes, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: "window.checkpointPlaylists = \(literal);",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if let incomingLink, let bytes = try? JSONEncoder().encode(incomingLink),
           let literal = String(data: bytes, encoding: .utf8) {
            controller.addUserScript(WKUserScript(source: "window.checkpointIncoming = \(literal);",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        view.navigationDelegate = self
        view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: AVAudioSession.routeChangeNotification,
                                              object: nil, queue: .main) { [weak self] note in
            let reason = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
            if reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                MainActor.assumeIsolated { self?.pauseForInterruption() }
            }
        })
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification,
                                              object: nil, queue: .main) { [weak self] note in
            let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            if type == AVAudioSession.InterruptionType.began.rawValue {
                MainActor.assumeIsolated { self?.pauseForInterruption() }
            }
        })
    }

    private func pauseForInterruption() {
        if playing { command("pause", source: "Audio route") }
    }

    func detach() {
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
        observers.removeAll()
        if let browser {
            browser.configuration.userContentController.removeScriptMessageHandler(forName: Self.handler)
            browser.configuration.userContentController.removeAllUserScripts()
            browser.navigationDelegate = nil
            browser.stopLoading()
            browser.pauseAllMediaPlayback(completionHandler: nil)
            browser.loadHTMLString("", baseURL: nil)
        }
        browser = nil
        release()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.handler, message.frameInfo.isMainFrame,
              let browser, message.webView === browser, let page,
              browser.url?.standardizedFileURL == page.standardizedFileURL,
              let body = message.body as? [String: Any], let kind = body["kind"] as? String else { return }
        switch kind {
        case "exit":
            release()
            onExit?()
        case "closed": release()
        case "playlists":
            guard let data = body["data"] as? String, data.utf8.count <= SoundCloudPackStorage.maxBytes,
                  let rows = try? JSONSerialization.jsonObject(with: Data(data.utf8)) as? [[String: Any]],
                  rows.allSatisfy({ row in
                      guard let kind = row["kind"] as? String, ["users", "tracks", "playlists"].contains(kind),
                            let id = row["id"] as? String, id.range(of: "^[1-9][0-9]{0,19}$", options: .regularExpression) != nil,
                            let raw = row["link"] as? String, let url = URLComponents(string: raw),
                            let host = url.host, ["soundcloud.com", "on.soundcloud.com", "soundcloud.app.goo.gl"].contains(host),
                            url.scheme == "https", url.user == nil, url.password == nil,
                            url.query == nil, url.fragment == nil, url.port == nil else { return false }
                      return row["key"] as? String == kind + ":" + id
                  }) else {
                browser.evaluateJavaScript("window.checkpointStorageFailure?.()")
                return
            }
            UserDefaults.standard.set(data, forKey: Self.playlistsKey)
        case "marks", "collection":
            guard let data = body["data"] as? String, data.utf8.count <= SoundCloudPackStorage.maxBytes,
                  let object = try? JSONSerialization.jsonObject(with: Data(data.utf8)),
                  object is [String: Any] else {
                browser.evaluateJavaScript("window.checkpointStorageFailure?.()")
                return
            }
            UserDefaults.standard.set(data, forKey: kind == "collection" ? Self.collectionKey : Self.savedKey)
        case "state":
            guard let title = body["title"] as? String, let artist = body["artist"] as? String,
                  let duration = body["duration"] as? Double, let position = body["position"] as? Double,
                  let nowPlaying = body["playing"] as? Bool,
                  duration.isFinite, duration > 0, position.isFinite, (0...duration).contains(position) else { return }
            update(title: String(title.prefix(180)), artist: String(artist.prefix(100)),
                   duration: duration, position: position, nowPlaying: nowPlaying)
        case "jump":
            guard Self.active === self, let direction = body["direction"] as? String,
                  ["next", "previous"].contains(direction), let target = body["target"] as? Double,
                  target.isFinite else { return }
            DiagnosticsLog.shared.log("JUMP", "SoundCloud \(direction) requested at \(target)s · remote")
        default: break
        }
    }

    private func update(title: String, artist: String, duration: Double, position: Double, nowPlaying: Bool) {
        if Self.active !== self {
            Self.active?.release()
            if PlayerService.shared.currentSong != nil { PlayerService.shared.stopSession() }
            Self.active = self
            DiagnosticsLog.shared.log("PLAYER", "SoundCloud widget ready")
        }
        if nowPlaying && !playing {
            // The audible widget is the only source. Do not use a silent
            // player to claim media controls or prevent suspension.
            do {
                let audio = AVAudioSession.sharedInstance()
                try audio.setCategory(.playback, mode: .default)
                try audio.setActive(true)
            } catch {
                DiagnosticsLog.shared.log("AUDIO", "SoundCloud route: \(error.localizedDescription)")
            }
            if !ownsCommands {
                remote.install(direct: true) { [weak self] command in self?.handle(command) }
                ownsCommands = true
            }
        }
        playing = nowPlaying
        if playing && idleBefore == nil {
            idleBefore = UIApplication.shared.isIdleTimerDisabled
            UIApplication.shared.isIdleTimerDisabled = true
        } else if !playing { restoreIdle() }
        guard ownsCommands else { return }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: title, MPMediaItemPropertyArtist: artist,
            MPMediaItemPropertyAlbumTitle: "SoundCloud", MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: nowPlaying ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue
        ]
    }

    private func restoreIdle() {
        if let idleBefore { UIApplication.shared.isIdleTimerDisabled = idleBefore }
        idleBefore = nil
    }

    private func release() {
        restoreIdle()
        playing = false
        if Self.active === self { Self.active = nil }
        guard ownsCommands else { return }
        ownsCommands = false
        remote.remove()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func handle(_ value: PlaybackCommand) {
        guard Self.active === self else { return }
        DiagnosticsLog.shared.log("REMOTE", "\(value) · SoundCloud")
        switch value {
        case .next: command("next")
        case .previous: command("previous")
        case .play: command("play")
        case .pause, .stop: command("pause")
        case .toggle: command("toggle")
        case .scrub(let at): command("scrub", position: at)
        }
    }

    func command(_ action: String, source: String = "Remote", position: Double = 0) {
        guard Self.active === self, let browser, position.isFinite else { return }
        browser.callAsyncJavaScript(
            "return window.checkpointCommand(action, source, position)",
            arguments: ["action": action, "source": source, "position": position],
            in: nil, in: .page
        ) { result in
            if case .failure = result {
                DiagnosticsLog.shared.log("ERROR", "SoundCloud control unavailable. Reopen the track.")
            }
        }
    }

    // Allow only the local document to own the native bridge. SoundCloud
    // itself stays inside its HTTPS iframe. Open user-tapped links externally.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.targetFrame?.isMainFrame == false {
            decisionHandler(url.scheme == "https" || url.absoluteString == "about:blank" ? .allow : .cancel)
            return
        }
        if url.isFileURL, url.standardizedFileURL == page?.standardizedFileURL {
            decisionHandler(.allow)
            return
        }
        if navigationAction.navigationType == .linkActivated, url.scheme == "https", let name = url.host?.lowercased(),
           name == "soundcloud.com" || name.hasSuffix(".soundcloud.com") || name == "soundcloud.app.goo.gl" {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        release()
        onFailure?()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        release()
        onFailure?()
    }
}
