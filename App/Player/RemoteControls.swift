import Foundation
import MediaPlayer

enum PlaybackCommand: Sendable, Equatable {
    case next, previous, play, pause, toggle, stop, scrub(Double)
}

/// MediaPlayer may call a handler off the main queue. Extract only the event
/// value there, then serialize commands in arrival order on the main queue.
/// An outstanding event cannot start a new song after the session is removed.
@MainActor
final class RemoteControls {
    typealias DispatchCommand = @Sendable (PlaybackCommand) -> Void
    typealias EventHandler = @Sendable (MPRemoteCommandEvent?) -> MPRemoteCommandHandlerStatus
    private var registrations: [(MPRemoteCommand, Any)] = []
    #if DEBUG
    private var handlers: [ObjectIdentifier: EventHandler] = [:]
    func handler(for command: MPRemoteCommand) -> EventHandler? {
        handlers[ObjectIdentifier(command)]
    }
    #endif
    private var generation = 0
    private(set) var dispatch: DispatchCommand?

    func install(direct: Bool, receive: @escaping @MainActor (PlaybackCommand) -> Void) {
        remove()
        let ticket = generation
        let send: DispatchCommand = { [weak self] command in
            DispatchQueue.main.async {
                guard self?.generation == ticket else { return }
                receive(command)
            }
        }
        dispatch = send
        let center = MPRemoteCommandCenter.shared()
        register(center.nextTrackCommand, send) { _ in .next }
        register(center.previousTrackCommand, send) { _ in .previous }
        register(center.playCommand, send) { _ in .play }
        register(center.pauseCommand, send) { _ in .pause }
        register(center.togglePlayPauseCommand, send) { _ in .toggle }
        register(center.stopCommand, send) { _ in .stop }
        register(center.seekForwardCommand, send) { event in
            (event as? MPSeekCommandEvent)?.type == .beginSeeking ? .next : nil
        }
        register(center.seekBackwardCommand, send) { event in
            (event as? MPSeekCommandEvent)?.type == .beginSeeking ? .previous : nil
        }
        if direct {
            register(center.changePlaybackPositionCommand, send) { event in
                guard let event = event as? MPChangePlaybackPositionCommandEvent,
                      event.positionTime.isFinite else { return nil }
                return .scrub(event.positionTime)
            }
        }
    }

    private func register(_ command: MPRemoteCommand, _ send: @escaping DispatchCommand,
                          map: @escaping @Sendable (MPRemoteCommandEvent?) -> PlaybackCommand?) {
        command.isEnabled = true
        let handler: EventHandler = { event in
            if let value = map(event) { send(value) }
            return .success
        }
        #if DEBUG
        handlers[ObjectIdentifier(command)] = handler
        #endif
        registrations.append((command, command.addTarget(handler: handler)))
    }

    func remove() {
        generation += 1
        for (command, token) in registrations { command.removeTarget(token) }
        registrations.removeAll()
        #if DEBUG
        handlers.removeAll()
        #endif
        dispatch = nil
    }
}
