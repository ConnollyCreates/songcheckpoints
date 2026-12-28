import SwiftUI
import WebKit

struct SoundCloudView: View {
    let incomingLink: String?
    @Environment(\.dismiss) private var dismiss
    @State private var failed = false
    @State private var session = UUID()

    var body: some View {
        ZStack {
            Color(red: 0.03, green: 0.09, blue: 0.11).ignoresSafeArea()
            if failed {
                VStack(spacing: 20) {
                    Text("The player couldn’t open.").font(.headline)
                    Button("Try again") { session = UUID(); failed = false }
                        .buttonStyle(.borderedProminent)
                    Button("Back to Library") { dismiss() }
                }
                .foregroundStyle(.white)
            } else {
                SoundCloudBrowser(incomingLink: incomingLink, close: { dismiss() }, failure: { failed = true })
                    .id(session)
            }
        }
        .preferredColorScheme(.dark)
    }
}

private struct SoundCloudBrowser: UIViewRepresentable {
    let incomingLink: String?
    let close: () -> Void
    let failure: () -> Void

    func makeCoordinator() -> SoundCloudBridge { SoundCloudBridge() }

    func makeUIView(context: Context) -> WKWebView {
        let view = SoundCloudBridge.makeView()
        let bridge = context.coordinator
        bridge.incomingLink = incomingLink
        bridge.onExit = close
        bridge.onFailure = { DispatchQueue.main.async { failure() } }
        bridge.attach(to: view)
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
    static func dismantleUIView(_ uiView: WKWebView, coordinator: SoundCloudBridge) {
        coordinator.detach()
    }
}
