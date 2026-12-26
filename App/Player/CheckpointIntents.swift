import AppIntents
import Foundation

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

struct CheckpointShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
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
