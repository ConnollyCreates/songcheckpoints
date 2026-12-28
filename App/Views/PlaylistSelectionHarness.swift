#if DEBUG && targetEnvironment(simulator)
import SwiftUI
import CheckpointCore

/// A simulator doesn't ship with an Apple Music account. Drive the production
/// selection sheet with opaque local IDs, separate from all listener settings.
struct PlaylistSelectionHarness: View {
    let choices = [
        PlaylistChoice(id: 42, name: "Morning run", count: 16),
        PlaylistChoice(id: 46, name: "Night drive", count: 37),
        PlaylistChoice(id: 48, name: "After hours", count: 75),
        PlaylistChoice(id: 51, name: "Empty list", count: 0)
    ]
    @State private var opening = false
    @State private var picked = PlaylistShelf()

    var body: some View {
        VStack {
            Button("Choose lists") { opening = true }
            Text("Imported \(picked.ids.count)")
            ForEach(picked.shown(in: choices)) { row in Text(row.name) }
        }.sheet(isPresented: $opening) {
            PlaylistPicker(choices: choices, shelf: picked) { picked = $0 }
        }
    }
}
#endif
