# Playlist checkpoints

A playlist is a route into a recording. The cues live on the recording. Start an existing playlist, load the approved moments for each exact version, and let the listener decide when to jump.

## Choose playlists from the Music account on this iPhone

1. Open Library and tap Apple Music. Approve access once. iOS uses the Music library on this phone. No second login or playlist export is needed.
2. Select any combination of nonempty music playlists, or search and choose Select matches. The selection stays intact when the query changes. Tap Import.
3. Open one of the saved playlists. Choose any track to start there or use Play all. Search by artist, show only marked songs, or tap a checkpoint in Now Playing. The same recording keeps its times across lists.
4. Use Apple Music again to change the selection. Removing a playlist from Checkpoints leaves the playlist in Music and keeps all song marks. Pull to refresh after changes in Music. Library access can be changed in iPhone Settings.

Selections store only local playlist identifiers. The latest order is checked before playback. If a chosen occurrence goes missing, we ask for a new selection. A song in a playlist can still be unavailable for playback because of the plan, region or network.

## Try it

**Start on iPhone without a file transfer.** Open **Library → Packs → Review example pack**. Review 12 recordings with 36 cues, then choose **Add checkpoints → Play included file**. This imports a separate copy of our bundled recording. Look for the shared label, then jump to Marimba at 0:32. Return to Library and open the Apollo playlist in SoundCloud. All 11 of its original recordings have marks in the same [example pack](../App/Resources/PlaylistStarter.json). The project examples remain available in SoundCloud after removing the pack.

1. **Music** — Allow library access once, choose one or more playlists and open an imported playlist. The app requests playback through Apple’s queue for protected items. The most recently chosen playlist gets a shortcut. It plays the current list from the top. Access to the library is separate from permission to stream an item.
2. **SoundCloud** — Copy a public playlist link. In the SoundCloud screen use **Paste & open** or paste into the link field. A set reopens at the last recording when it still exists. Use the upper arrows or track number for songs and **Next** below the widget for cues. The [official player](https://developers.soundcloud.com/docs/api/html5-widget) handles the stream. No per-track export, audio capture or service login is needed for embeddable public sets.
3. **Project example** — Open **Try the Apollo playlist**. Our cues cover the original 11 items of [Apollo Sounds](https://soundcloud.com/nasa/sets/apollo-sounds). These are manually prepared navigation examples for [historical speech](https://www.nasa.gov/historical-sounds/). They carry no NASA endorsement. The test harness never queries personal playlists.
4. **Files** — Import the unmodified [Signal Run](../App/Resources/SignalRun.m4a) into the native app. The imported copy intentionally starts separately from the built-in demo. In Library, open **Packs → Open JSON file**, choose [the example](Signal-Run-Checkpoints.json), review it and tap **Add checkpoints**. Play the imported file. Expect 16, 32, 48 and 64 seconds. Try hiding, showing and keeping a personal copy. A re-encoded file should get no match.
5. **Two devices** — Mark at least two full recordings in a SoundCloud set. **Share playlist & checkpoints** prepares only those personal marks. Copy the invitation into the second device’s SoundCloud link field and review the source before accepting. Verify a recipient can decline, accept, hide or customize it. A web invitation requires site access to open there. Anyone with the text can read its data. Use the pack export for larger collections.

### Optional Share Sheet shortcut

In the Shortcuts app create a shortcut named **Send to Checkpoints**. Enable **Show in Share Sheet** in Details. Choose URLs and Text as accepted input. Add the **Open SoundCloud in Checkpoints** action, then set its link parameter to **Shortcut Input**. Save. In SoundCloud use Share and select that shortcut for a public playlist. This uses an app intent in the installed build. It depends on the phone indexing the action. If it does not appear, launch the app once and use the ordinary link field in the meantime. [Apple’s instructions for the Share Sheet](https://support.apple.com/guide/shortcuts/apd163eb9f95/ios) explain input eligibility.

## Rules for a trusted library

- **Personal** — Personal checkpoints always win. An approved list is separate until a listener keeps or edits a copy. Removing an imported pack leaves personal work untouched.
- **Mixed collections** — Approve Music, Files and SoundCloud entries once in the native Library. The app checks both destinations before saving. The isolated SoundCloud widget receives only SoundCloud entries. Device and SoundCloud approvals can be removed separately without clearing personal marks, muted IDs in SoundCloud, or playlist shortcuts. The standalone SoundCloud page handles only its own entries.
- **Shared** — An explicitly accepted list can provide a first listen. A later accepted list updates overlapping shared entries. A text label cannot grant a verified creator badge. The demo credits in the comparison are simulations.
- **No match** — Play normally. Without checkpoints, Next uses the existing interval rule. Keep the drop control available. Never treat a missing sheet as an invalid song or seek on load.
- **Exact identity** — Use a stable Music store ID or the SHA-256 digest of an imported file. Never exchange a device library persistent ID. SoundCloud uses the numeric ID from its player, playable length and any supplied modification timestamp. There is a 350 ms tolerance for player duration rounding. Previews do not get shared markers. A provider changing audio behind an unchanged identifier, duration and version remains undetectable.
- **Limits** — Each `checkpoints.v1` pack has a name up to 60 UTF-16 units and 1–500 distinct recording entries. Entries carry a key (`store:` and digits, `file:` and 64 lowercase hex digits, or `soundcloud:` and digits), integer `durationMs`, optional SoundCloud `version` and 1–100 `points` with times in seconds and labels up to 70 UTF-16 units. Points are ascending, at least 50 ms apart and at least half a second from the end. Encoded collections are limited to 500 KB. An inline invitation is limited to 16,000 encoded characters. Packs omit audio, listening history, names of playlists and device-only IDs. Check labels for personal details before sharing.
- **Privacy** — Browser and native stores are separate. The browser keeps up to twelve recent SoundCloud sets. Removing a shortcut leaves marks intact. Private links, profiles and non-SoundCloud URLs are rejected by the link parser. Short public redirects depend on SoundCloud oEmbed. Private tokens and private share URLs should never be used. Opening an approved playlist loads the provider’s player and contacts the provider.

## From reviewed packs to community coverage

The working build has project examples and listener-approved exchange. It has no public contribution service or verified creator accounts. For a later hosted directory, authorize curators independently from the content they submit, require immutable revisions, allow corrections and abuse reports, and retire stale versions. Rank personal edits above explicitly selected sheets, then verified creator sheets, then reviewed community versions. Require an explicit reviewed mapping for each service version. A title, an artist string or an ISRC alone cannot establish timing.

Offer a metadata-only catalog snapshot or opt-in batch lookup of unique authorized IDs for the current list. Keep the active recording and the next few matches in memory and apply a response only if its request, recording and version still match. Track eligible coverage and wrong-version reports separately from playback failure. Keep the app usable offline with the last approved data. Seek only on a user command. Any additional service needs a separate policy and distribution decision.

## Reproduce the comparison

In `web`, install the locked test dependencies and Playwright browsers, run `npm run preview` and open `http://127.0.0.1:48226/playlist-lab.html`. Run `node tests/study-bench.cjs > paths.json` in another shell. It drives the visible controls for eight routes and four cue modes, first play and return, in Chromium and WebKit at 320, 390 and 430 CSS pixels. A drag is one gesture. The goal is selecting a 32-second checkpoint on the demo. Sign-in is simulated. Playback availability, real device routing, discovery time and willingness to grant access are separate outcomes.

The matrix contains 384 scripted paths, with 64 route and cue combinations per browser and screen size. For the same saved playlist, automatic loading takes two actions to the target. Asking takes three, and selecting a list or manually scrubbing and adding a marker takes four in this prototype. The scripted counts describe this interface. They cannot establish listener preferences.

Run `node tests/identity-bench.mjs` in `web` to compare title and artist, recording code, provider ID, and guarded lookup against 15 deliberately challenging cases. The guarded rule accepts all six intended recordings and declines the nine mismatches in this fixture. Real-world error rates require separately labeled listening data.

To run a listener comparison, choose a pair, hand over the device while parked, and let the listener attempt both versions. Avoid hints. Give up with **I’m stuck** when appropriate. Rate each attempt, then choose a preference before seeing scores. The first order is randomized and the next completed pair on that device balances the order. Only finished comparisons are stored, with a random per-session ID. Practice is excluded. Use **Results** to export or erase local sessions. Do not pool scripted counts with listener results or infer unique people from session counts.
