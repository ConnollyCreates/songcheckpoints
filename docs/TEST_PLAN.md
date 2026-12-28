# Parked iPhone test

Stay parked for setup and every check. Start with the bundled recording so a subscription, a network problem and a car button problem can be distinguished. Set a comfortable volume before playback.

## The first minute

1. Connect the phone to the car. Select it as the media source. Record whether it is Bluetooth, USB or CarPlay.
2. Open **Checkpoints → Library → Play offline example**. Check that the sound comes from the car and note the output shown at the top. Music permission is optional.
3. In the first few seconds press **wheel Next** twice, then **Previous** within two seconds. Expect **0:16 Drums → 0:32 Marimba → 0:16 Drums**. The title should stay **Signal Run**. Previous after two seconds returns to the beginning of the current section.
4. Confirm a **remote** message and a rising **Jumps received** number. If nothing arrived, repeat with **Control Center → Now Playing**, then the app’s own buttons. Start the recording again from Library to reset it to zero.
5. Try the top-left expand button for larger controls. Tap **Drop Checkpoint**. Edit using the sliders, then close and reopen the app to check the saved time. The menu can restore missing test cues.

| Observation | Next check |
| --- | --- |
| The screen works and Control Center works, but the wheel does nothing | Check the car’s media source. Try a short press, keep the song playing, and compare plain Bluetooth with the connected USB route if available. |
| Another app receives the buttons | Start Signal Run again and confirm its title appears in Now Playing. |
| The wheel works with Signal Run but skips a whole Music song | Test an unprotected file. Then try the Music modes below with the app visible. |
| No sound | Confirm the media volume and output. Resume after unplugging a headset or ending a call. Try the phone speaker. |
| The IPA cannot be signed in time | Open the web player in Safari. Tap Play and use its on-screen controls. A Remote entry in the web test log confirms a browser media event. |

## Test a SoundCloud recording

Use the native app first. Keep it visible and connected to the internet. If installing is impractical, open [Your playlists in Safari](https://song-checkpoints-listen.vastcarol128.chatgpt.site/). Checkpoints saved in one stay in that app or browser.

- [ ] Open **Library → SoundCloud**. Tap **Choose from a profile**, select **Apollo Sounds** and tap **Import 1 playlist**. If you already have saved playlists, tap **+** and search for **@nasa**. Open Apollo Sounds and choose track 2 in **Tracks**. Confirm the three example marks, then tap **Play** or **Listen in browser**.
- [ ] Start at zero, press wheel Next before the first cue, then Next again and Previous promptly. With the default cues you should hear **Countdown at 2.5 s → Liftoff at 11.7 s → Countdown at 2.5 s**. If needed, pause and drag the slider to zero to repeat. After two seconds, Previous returns to the current cue.
- [ ] Look for the **Remote** jump message. Check that both the displayed time and the sound change. Compare the phone’s Control Center and the on-screen Next button. Record any difference between this result and Signal Run. The native Test Log reports the command and the requested destination.
- [ ] Tap **Playlists**. In the SoundCloud app open a public track and choose **Share → Copy Link**. Return to Checkpoints, tap **+** if needed and tap **Paste**. If pasting directly into the field, use **Open & save**. Play the track. If the short link fails, copy the final track address from Safari. Check whether the creator permits the full track to play.
- [ ] Drop two checkpoints. Pause, rename one with its sliders and tap **Save**. Close this player, reopen SoundCloud and select the track in **Marked tracks**. Tap your renamed cue and confirm playback resumes from it.
- [ ] While parked, compare screen-on and locked playback. iOS or the embedded player may take over media buttons or suspend the web view. If that happens, reopen the screen to use the phone controls. For predictable offline playback, use Signal Run or an unprotected file.

## Repeat with the app in the background

Use the **Test Log** flag before each test to number your observations. The demo repeats every 80 seconds. At the final cue Next takes it back to the beginning.

- [ ] While playing, lock the phone and wait 30 seconds. Press Next and then Previous.
- [ ] Double-press Next quickly. Check for two distinct jumps.
- [ ] Leave the phone locked and playing for ten minutes, then press Next. Check whether the app was still responding.
- [ ] Invite Siri from the wheel, say “Next drop in Checkpoints”, then try the wheel again. Note any unlock prompt.
- [ ] Disconnect the audio output. Confirm the app pauses and playback can resume on the selected output.
- [ ] Import two unprotected files together. Let the first finish. Check that the next starts without a checkpoint jump.

## Test Apple Music separately

1. Play two songs that are already in your library using Music first. In Checkpoints allow library access and select a song or playlist. Mark three places on each recording, about 30 seconds apart.
2. Start with **A+B** and **Activate audio session** off. Note whether Now Playing says **Direct audio** or **Apple Music**. The queue experiments only apply to the latter.
3. With Checkpoints visible, repeat the single, double and previous presses. Apple’s player can advance the queue before the app can act. If you see **Retry with Apple Music IDs**, try it once and compare.
4. Compare **A** and **B** in Settings, and optionally A with audio session activation on. Each change reloads the current Music song. Restore the default when finished.
5. Repeat with the phone locked to learn whether playback or detection stops. Return to the foreground and use large controls if necessary. Let a song finish in the playlist to test natural advance.

## Read the evidence

| Test Log entry | Meaning |
| --- | --- |
| `REMOTE` followed by `JUMP` | An iOS command reached a handler and a jump was requested. Listen and verify the playhead. |
| `DETECT` followed by `JUMP` | The app inferred a system skip from the queue. |
| `JUMP` ending with `screen` or `Siri / Shortcut` | An app button or intent initiated the jump. |
| `QUEUE` reporting one entry after asking for multiple | iOS kept one copy. Multiple-copy detection is limited. |
| `HEART` warning about a gap | Possible suspension. Compare the reported playheads before and after the gap. |
| `AUDIO` | An audio route changed or the session was interrupted. |

Use **Test Log → Share → Save to Files** for a copy. Only share a reviewed log if you choose to. Record the iPhone model, iOS version, connection type, song source, screen state, marker number and perceived delay alongside it. The simulator can test the app’s handlers and media playback. Actual account permissions, wheel routing and locked-device behavior require this test.

## Check a playlist while parked

- [ ] Open **Apollo Sounds** in SoundCloud after the import above. Choose track 1 if it resumed elsewhere. Look for **Goodnight** at 2.3 seconds. Tap it and check that you hear the next part.
- [ ] Use **Tracks** to choose the next recording. Track 2 should offer **Liftoff** at 11.7 seconds. Tap it and leave the set running. Track 3 should load its own **Houston replies** cue. Track 4 is a shorter cut and must have no such cue.
- [ ] On track 3, open the cue editor then let the song change. Verify that the editor closes and the new recording keeps its own marks. Reopen the playlist from the library and check the same recording is selected, paused.
- [ ] Try **Next** between checkpoints and at the last cue, then compare the actual playhead with the requested time in the native Test Log. Screen, headset, wheel and lock-screen results must be recorded separately.
- [ ] Mark two songs. Copy a playlist invitation and open it in a second installation. Check that declining leaves the device unchanged. Accept it, try an unmarked track and edit one cue. Reopening the original invitation must preserve the listener’s edit.
- [ ] In **Library → Packs**, review the included example, inspect its times, approve once and tap **Play included file**. Confirm the shared four cues and the 0:32 landing. Verify the Apollo set shows the same pack as its source. Clear each provider’s approvals separately, retaining saved shortcuts and personal marks.
- [ ] Run the [Music and Files pack test](PLAYLISTS.md). For Apple Music use two existing playlists containing the same Music ID. Test an alternate recording with the same name and a device-only song. Record any unavailability separately from missing cues.
- [ ] If using the Share Sheet, run the optional shortcut with a public set. It should open the player without starting audio. A private link should be refused.
