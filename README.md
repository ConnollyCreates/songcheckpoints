# Song Checkpoints

Save moments inside a song and return to them with Next and Previous. The iPhone test build (0.6.4, iOS 17+) and [public web pilot](https://song-checkpoints-listen.vastcarol128.chatgpt.site/) open with playlists. Test car controls while parked.

## Import your playlists

1. **Apple Music on iPhone** — In Library, tap Apple Music and allow access. Choose one or more playlists already available to this iPhone, then tap Import. The app uses the Music account on the device. It never asks for your Apple Account password.
2. **SoundCloud on iPhone or the web** — Paste a public playlist link to open and save it, or paste a list of links to choose several. An @username or public profile URL finds saved sets and playlist URLs from the profile bio. You can add more links before you finish choosing.
3. Open a playlist, choose a song and tap Drop checkpoint. Your times load when the same recording appears in other playlists. Removing a playlist keeps those times.

## Parked test with the included recording

1. Open **Checkpoints → Library → Play offline example**. This original 80-second recording starts immediately without a subscription, network or Music permission.
2. While it plays, press **Next** twice within the opening seconds. Listen for drums at **0:16** and marimba at **0:32**. Press **Previous** within two seconds to return to **0:16**. The other cues are at **0:48** and **1:04**. The recording repeats.
3. Try the same sequence with the phone’s Now Playing controls and then with the steering wheel. Look for **remote** in Now Playing and a rising **Jumps received** count. The [parked test](docs/TEST_PLAN.md) explains what to check if there is no jump.
4. Tap **Drop Checkpoint** to mark a new spot. The default saves 0.3 seconds before the tap. Tap a row to play it, or its sliders to edit the name and timing. The top-left expand button opens larger controls and keeps the display awake while playing.

## Install from a Windows PC

1. **Get the right IPA.** For branch testing, open the matching [Build workflow](https://github.com/ConnollyCreates/songcheckpoints/actions/workflows/build.yml), download the **SongCheckpoints-unsigned-ipa** artifact and extract the outer ZIP. Keep the IPA intact. The [test-build release](https://github.com/ConnollyCreates/songcheckpoints/releases/tag/test-build) only changes on a push to `v1-test-harness` and can be older.
2. **Prepare the PC.** Review the [Sideloadly Windows instructions](https://sideloadly.io/) and its [FAQ](https://sideloadly.io/faq). Sideloadly calls for desktop [iTunes for Windows x64](https://www.apple.com/itunes/download/win64) and iCloud. Its older iCloud link differs from [Apple’s current Windows instructions](https://support.apple.com/en-us/103232). Verify compatibility before changing a working installation. Use third-party signing software only if you trust it.
3. **Connect by USB.** Unlock the iPhone, tap **Trust** on your own computer’s prompt and confirm that iTunes sees it. Select the phone in Sideloadly, drag the IPA into the window and use Apple ID signing. Click **Start**. Enter Apple Account details and verification codes locally only.
4. **Allow the build.** On the phone enable [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device) under **Settings → Privacy & Security** after the install attempt. Restart and confirm when asked. Under **Settings → General → VPN & Device Management**, trust only the developer profile matching your own Apple Account. Retry installation if needed. Keep internet access for verification.
5. A free [personal team](https://developer.apple.com/help/account/basics/about-your-developer-account) signature lasts seven days. Re-sign with the same account and bundle ID. Removing the app removes its local data. If needed, [AltServer for Windows](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) offers a [Shift-click Sideload .ipa command](https://faq.altstore.io/release-notes/altserver).

## Use your own recording

- **Music library** — Open Songs or Playlists, allow Media & Apple Music access and choose a song already in your library. Confirm it can play in Music first. Protected songs use Apple’s application queue player. Keep Checkpoints on screen for this test. Playable unprotected assets may use direct audio.
- **Files** — Open **Library → Files → Import from Files**. Choose an unprotected MP3, M4A or WAV. For a wired transfer, put the file in the app’s Documents folder via [Apple file sharing](https://support.apple.com/en-us/120403), then browse to **On My iPhone → Checkpoints** in the picker. Importing creates a private copy. Removing it leaves the original and saved times intact. Import the same recording again to recover its marks.
- **Safari** — [Open Your playlists](https://song-checkpoints-listen.vastcarol128.chatgpt.site/) to import public SoundCloud links. Choose **Play the originals** for the local player, or **Music files on this device** for files. Use normal browsing. The browser and installed app have separate libraries.

## Play a SoundCloud link

1. Choose **Share → Copy Link** on a public SoundCloud set or track, then **Paste** on the web home screen or in **Library → SoundCloud**. If you have already saved playlists, use **+** first. To try it without your own playlist, select **Choose from a profile**, select **Apollo Sounds** and **Mercury Sounds**, then tap **Import 2 playlists**. Open Apollo Sounds for 11 recordings with example checkpoints.
2. Tap **Play**. On an iPhone, you may need to tap **Listen in browser** inside the player. Keep the SoundCloud screen visible. Tap **Drop checkpoint** to mark a moment, then use the sliders next to the row to name or adjust it. Tap the row to listen from that time. If Safari selects the time and stays paused, tap **Play** to continue.
3. Use **Next** and **Previous**. Next moves ahead 15 seconds until you add checkpoints. After the last checkpoint, Next advances to the next available song in this playlist. On a single track or the last song it wraps to the beginning. Previous goes back one cue if pressed within two seconds of a jump. Use the Tracks tab for a different recording.
4. For the parked wheel test, start playback in the native app. Check the **Remote** message and the native Test Log for the requested jump. Confirm the actual audio moved too. A car, iOS or the embedded player may take over the controls, especially when locked. The on-screen controls still work while this page is active. Close the SoundCloud screen to return to your library.

The [official SoundCloud player](https://developers.soundcloud.com/docs/api/html5-widget) streams a public track or existing public set with internet access. The public lookup uses [oEmbed](https://developers.soundcloud.com/docs/oembed). It cannot enumerate every set, sign in, or unlock private or subscription recordings. NASA has two explicitly selected examples. Rights holders may disable embeds or allow only a preview. If a short link fails, open it in Safari and paste its full `soundcloud.com/artist/track` address. The sample uses [NASA’s public launch recording](https://soundcloud.com/nasa/sts-131-sound-of-launch).

The player keeps public links, titles and your checkpoint times and labels on this device. Reopen a marked track in **SoundCloud → Marked tracks**. Use **×** there to forget a track even if its link has expired. The native app and Safari use separate stores. Leaving the player ends playback. No stream is copied into Files or mixed with the Music queue.

## Get a whole playlist ready

- **Music** — Tap Apple Music, allow library access and choose one or more playlists. Tap Import and open a playlist to choose a song. **Play again** is a shortcut to the last Music playlist. It starts from the first track and reads the current playlist instead of a saved copy.
- **SoundCloud** — The arrows above the player change songs. The controls below jump through checkpoints. On longer sets, tap **Marked tracks** to narrow the list or **Current track** to find the playing recording. The playlist shortcut reopens the last recording by ID when available, even after a reorder. It starts paused and does not seek to an old time.
- **Share once** — While a SoundCloud playlist is open, mark one or more tracks. Choose **Share playlist & checkpoints**. This prepares only your marked recordings from this set. Send the invitation to a friend. It opens the web pilot or can be pasted in the native SoundCloud field. Review the displayed source and accept only from someone you trust. Personal marks win over accepted suggestions.
- **Try a collection** — Go to **Library → Packs → Review example pack**. Approve the 12 recordings. Use **Play included file** for the four Signal Run cues. Return to **Library → SoundCloud → Choose from a profile → Apollo Sounds** for the other 11 recordings. The iPhone needs no file transfer or Music permission for this demonstration.
- **Larger collections** — On iPhone use **Library → Packs** for one approval across Music, Files and SoundCloud. Each player gets only its own entries. In the standalone SoundCloud page, **Share or add checkpoints** handles SoundCloud rows only. The player checks the recording and length on every play, including across different playlists. The [pack format and test guide](docs/PLAYLISTS.md) includes a demo and optional [iOS Share Sheet](https://support.apple.com/guide/shortcuts/apd163eb9f95/ios) setup.
- **Compare designs** — Open `/playlist-lab.html` on the local preview. The lab simulates provider screens and uses the bundled original demo. It never signs into a music account or sends listener results.

## What to test

[Apple’s external event guidance](https://developer.apple.com/documentation/mediaplayer/handling-external-player-events-notifications) explains how Now Playing dispatches controls. The direct player uses AVPlayer, a playback audio session, background audio and registered media commands. A steering-wheel press must reach the phone’s active media player. This build has no separate CarPlay dashboard app.

For the [Apple Music application queue](https://developer.apple.com/documentation/mediaplayer/mpmusicplayercontroller/applicationqueueplayer), iOS may process the skip itself. **Settings → Apple Music wheel test** offers three experiments.

| Mode | Behavior | Evidence |
| --- | --- | --- |
| A | Register for remote commands with one queue entry | `REMOTE` followed by `JUMP` |
| B | Queue identical copies and detect system transitions | `DETECT` followed by `JUMP` |
| A+B | Try both methods, the default | Inspect which entry precedes `JUMP` |

The direct player always uses its own handlers. Apple Music queue changes can be audible. iOS can coalesce presses, collapse repeated entries or suspend the app. With an active session, try **“Next drop in Checkpoints”**, **“Previous drop in Checkpoints”** or **“Mark this in Checkpoints”** through Siri. Checkpoints never jumps to a saved cue on a timer.

## Development

- Run `swift test --package-path Packages/CheckpointCore` on Linux or macOS.
- On a Mac with Xcode, XcodeGen and Node, run `xcodegen generate` and `bash scripts/test-iphone.sh`. Set `SC_LONG_TEST=1` for the additional ten-minute background test. Set `SC_LIVE_TEST=1` to exercise the real SoundCloud widget with NASA’s launch recording and Apollo playlist. Otherwise the SoundCloud checks stay local. The script serves the web assets on loopback for the iOS WebKit test.
- For a local browser preview, run `cd web` then `npm run preview`. For browser tests run `npm ci --ignore-scripts`, `npx playwright install webkit chromium`, then `npm test`. The CI WebKit job uses macOS media decoders.
- The static site consists of the files in `web/site` and a copy of `App/Resources/SignalRun.m4a` in the same output directory. The site makes no audio upload requests.
- [Build](.github/workflows/build.yml) tests the core, WebKit, the iPhone simulator and a separate arm64 release binary. `python3 scripts/verify-ipa.py SongCheckpoints-unsigned.ipa` checks the payload. See [build notes](notes/commands.md). Simulator results cannot certify a physical steering wheel, an Apple Music account or device signing.
