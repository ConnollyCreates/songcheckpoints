import SwiftUI

enum AppTab: Hashable {
    case nowPlaying, library, log, settings
}

struct RootView: View {
    @EnvironmentObject private var player: PlayerService
    @ObservedObject private var soundCloud = SoundCloudInbox.shared
    @State private var tab: AppTab = .library

    var body: some View {
#if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("-CheckpointPickerFixture") {
            PlaylistSelectionHarness()
        } else {
            mainTabs
        }
#else
        mainTabs
#endif
    }

    private var mainTabs: some View {
        TabView(selection: $tab) {
            NowPlayingView()
                .tabItem { Label("Now Playing", systemImage: "play.circle.fill") }
                .tag(AppTab.nowPlaying)

            LibraryView(onStartPlayback: { tab = .nowPlaying })
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if player.currentSong != nil { MiniPlayer { tab = .nowPlaying } }
                }
                .tabItem { Label("Library", systemImage: "music.note.list") }
                .tag(AppTab.library)

            LogView()
                .tabItem { Label("Test Log", systemImage: "list.bullet.rectangle") }
                .tag(AppTab.log)

            SettingsView()
                .tabItem { Label("Settings", systemImage: "gearshape") }
                .tag(AppTab.settings)
        }
        .sheet(item: $soundCloud.request) { request in
            SoundCloudView(incomingLink: request.link)
                .id(request.id)
                .presentationDragIndicator(.visible)
        }
        .safeAreaInset(edge: .top) {
            if Persistence.isTemporary {
                Text("Storage unavailable. New checkpoints will last until the app closes.")
                    .font(.caption.bold()).padding(8)
                    .frame(maxWidth: .infinity).background(.orange.opacity(0.2))
            }
        }
    }
}
