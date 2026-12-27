import SwiftUI
import AppIntents

struct SettingsView: View {
    @EnvironmentObject private var player: PlayerService
    @AppStorage(SettingsKey.triggerMode) private var mode = TriggerMode.both.rawValue
    @AppStorage(SettingsKey.cloneCount) private var cloneCount = 40
    @AppStorage(SettingsKey.activateAudioSession) private var activateAudioSession = false
    @AppStorage(SettingsKey.skipInterval) private var skipInterval = 15.0
    @AppStorage(SettingsKey.reactionOffset) private var reactionOffset = 0.3

    private var selectedMode: TriggerMode {
        TriggerMode(rawValue: mode) ?? .both
    }

    var body: some View {
        NavigationStack {
            Form {
                ReminderSection()
                Section("Wheel test & files") {
                    LabeledContent("Output", value: player.output)
                    LabeledContent("Wheel and remote jumps", value: "\(player.remoteCount)")
                    if let event = player.lastTrigger { Text(event).font(.footnote.monospacedDigit()) }
                    Text("Start Signal Run or an imported recording. While parked, try Next on your lock screen and then on the wheel. Look for “remote” on Now Playing.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                Section {
                    Picker("Mode", selection: $mode) {
                        ForEach(TriggerMode.allCases) { option in
                            Text(option.title).tag(option.rawValue)
                        }
                    }
                    Text(selectedMode.detail)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    if selectedMode.usesClones {
                        Stepper("Queued copies: \(cloneCount)", value: $cloneCount, in: 10...100, step: 10)
                    }
                    Toggle("Activate audio session", isOn: $activateAudioSession)
                } header: {
                    Text("Apple Music wheel test")
                } footer: {
                    Text("These settings affect the Apple Music queue only. Changing them reloads that song. Keep the app visible during this test.")
                }

                Section("Checkpoints") {
                    Stepper("Next with no checkpoints: +\(Int(skipInterval))s", value: $skipInterval, in: 5...60, step: 5)
                    Stepper("Drop reaction offset: \(String(format: "%.1f", reactionOffset))s", value: $reactionOffset, in: 0...1, step: 0.1)
                }

                Section {
                    SiriTipView(intent: NextCheckpointIntent())
                    Text("With a song open, try “Previous drop in Checkpoints” or “Mark this in Checkpoints”. You can also assign a shortcut in Settings → Accessibility → Touch → Back Tap.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                } header: {
                    Text("Siri & Back Tap")
                }

                Section("About") {
                    LabeledContent("Version", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?")
                    LabeledContent("Player", value: player.currentSong == nil ? "Choose a song" : player.engineLabel)
                }
            }
            .navigationTitle("Settings")
            .onChange(of: mode) { player.applyTriggerMode(reloadSong: true) }
            .onChange(of: cloneCount) { player.applyTriggerMode(reloadSong: true) }
            .onChange(of: activateAudioSession) { player.applyTriggerMode(reloadSong: true) }
        }
    }
}
