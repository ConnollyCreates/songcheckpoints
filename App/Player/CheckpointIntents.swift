import AppIntents
import Foundation
import Combine

// Siri and Back Tap can request these App Intents in an active session.
// Lock-screen availability depends on the phone's settings and playback.
private struct NoActiveSong: LocalizedError {
    var errorDescription: String? {
        "Open Checkpoints and start a song before using this shortcut."
    }
}

@MainActor
private func currentPlayer() throws -> PlayerService {
    let player = PlayerService.shared
    player.ensureStarted()
    guard player.canControl else { throw NoActiveSong() }
    return player
}

struct NextCheckpointIntent: AppIntent {
    static let title: LocalizedStringResource = "Next Checkpoint"
    static let description = IntentDescription("Jump to the next checkpoint in the song that's playing.")
    static let openAppWhenRun: Bool = false

    @MainActor
    func perform() async throws -> some IntentResult {
        if let cloud = SoundCloudBridge.active { cloud.command("next", source: "Siri") }
        else { try currentPlayer().nextCheckpoint(source: .siri) }
        return .result()
    }
}

struct PreviousCheckpointIntent: AppIntent {
    static let title: LocalizedStringResource = "Previous Checkpoint"
    static let description = IntentDescription("Jump back to the previous checkpoint in the song that's playing.")
    static let openAppWhenRun: Bool = false

    @MainActor
    func perform() async throws -> some IntentResult {
        if let cloud = SoundCloudBridge.active { cloud.command("previous", source: "Siri") }
        else { try currentPlayer().previousCheckpoint(source: .siri) }
        return .result()
    }
}

struct DropCheckpointIntent: AppIntent {
    static let title: LocalizedStringResource = "Drop Checkpoint"
    static let description = IntentDescription("Save a checkpoint at the current spot in the song that's playing.")
    static let openAppWhenRun: Bool = false

    @MainActor
    func perform() async throws -> some IntentResult {
        if let cloud = SoundCloudBridge.active { cloud.command("drop", source: "Siri") }
        else { try currentPlayer().dropCheckpoint(source: .siri) }
        return .result()
    }
}

/// A user-created Shortcut can pass its Share Sheet input to this action.
/// This target runs in the app, without opening a URL scheme or a second
/// executable. The same strict link validator gates all network requests.
@MainActor
final class SoundCloudInbox: ObservableObject {
    struct Request: Identifiable {
        let id = UUID()
        let link: String?
    }
    static let shared = SoundCloudInbox()
    @Published var request: Request?
}

struct OpenSoundCloudPlaylistIntent: AppIntent {
    static let title: LocalizedStringResource = "Open SoundCloud in Checkpoints"
    static let description = IntentDescription("Find a public profile or import SoundCloud playlist links, then tap a track to play.")
    static let openAppWhenRun = true

    @Parameter(title: "Profile or public links")
    var link: String

    @MainActor
    func perform() async throws -> some IntentResult {
        SoundCloudInbox.shared.request = .init(link: link)
        return .result()
    }
}

struct CheckpointShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: MarkSystemMusic(), phrases: ["Mark Music in \(.applicationName)"],
                    shortTitle: "Mark in Music", systemImageName: "bookmark.fill")
        AppShortcut(intent: NextSystemMusic(), phrases: ["Next Music moment in \(.applicationName)"],
                    shortTitle: "Next in Music", systemImageName: "forward.end.fill")
        AppShortcut(intent: Jump45SystemMusic(), phrases: ["Jump forty five in \(.applicationName)"],
                    shortTitle: "Jump to 45 in Music", systemImageName: "timer")
        AppShortcut(
            intent: NextCheckpointIntent(),
            phrases: [
                "Next drop in \(.applicationName)",
                "Skip ahead in \(.applicationName)",
                "\(.applicationName) next"
            ],
            shortTitle: "Next Drop",
            systemImageName: "forward.end.fill"
        )
        AppShortcut(
            intent: PreviousCheckpointIntent(),
            phrases: [
                "Previous drop in \(.applicationName)",
                "Go back in \(.applicationName)",
                "\(.applicationName) back"
            ],
            shortTitle: "Previous Drop",
            systemImageName: "backward.end.fill"
        )
        AppShortcut(
            intent: DropCheckpointIntent(),
            phrases: [
                "Mark this in \(.applicationName)",
                "Drop a checkpoint in \(.applicationName)"
            ],
            shortTitle: "Drop Checkpoint",
            systemImageName: "mappin.and.ellipse"
        )
    }
}
