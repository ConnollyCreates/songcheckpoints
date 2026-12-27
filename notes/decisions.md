# Decisions

- The iPhone app and the web pilot share web/friends for SoundCloud. Keep the legacy standalone harness for independent playback checks.
- The public pilot can import available public playlist links. A public profile supplies saved playlists, bio links and a separate uploads row. The two NASA examples are curated. No SoundCloud account enumeration, account tokens, ad avoidance or subscription entitlements.
- Keep personal marks tied to the recording across playlist reorder, alias and removal. A different version or a preview never inherits marks from a full-length recording. Confirm the widget's current recording again when saving.
- Persist selected SoundCloud links in a separate native defaults entry. WKWebView uses a nonpersistent data store. Share links open the public pilot and carry data after the URL fragment separator.

- Apple Music comes first, using MediaPlayer's `applicationQueuePlayer` for the current library-based test harness.
- Spotify comes later and requires a separate decision from JGC before implementation.
- No auto-jump mode: the user stays in control of every skip.
- No paid Apple Developer Program yet; defer MusicKit entitlements, signing, TestFlight, and App Store work.
- The owner has no Mac; compile iOS only in GitHub Actions on macOS and deliver an unsigned IPA for Sideloadly.
- Keep trigger modes A (remote-command handlers), B (clone queue + skip detection), and A+B (current default) until the parked-car test selects the approach; Siri/Shortcuts remain available for testing.
- Remote handlers may not fire while the system music player plays, and iOS may suspend the app when locked; `docs/TEST_PLAN.md` supplies the real-device evidence, not a passing build.
- A one-time Pro unlock is planned; no ads and no subscription. This is a product decision, not a claim that purchasing is implemented.

## iPhone 0.2 testing

- Keep Songs and Playlists as the primary library. Request Media & Apple Music permission only when the user chooses access.
- The bundled Signal Run fixture is an original instrumental test recording with transitions at 16, 32, 48 and 64 seconds. Only this fixture loops by default.
- Use direct AVPlayer playback for the fixture, unprotected imported audio and usable unprotected library assets. Keep protected songs on Apple’s application queue.
- Register remote handlers for direct playback and show the observed route, source and jump count. Try a parked locked-device test before making wheel or background claims.
- Direct files are stored in Application Support using a content identifier. A matching file imported later can recover saved checkpoints. USB file sharing exposes the Documents directory only.
- A Music startup watchdog gets one retry opportunity. Observed playback, a pause, an interruption or a newer request invalidates that opportunity.
- A static browser fallback can play the same fixture and locally imported recordings. Browser storage is separate from SwiftData and cannot read the Apple Music library.
- Fetch the whole small fixture as an audio/mp4 Blob for hosts without byte-range support. Use HTTP playback as the fallback when the browser cannot decode Blob media.
- Rebuild imported audio from IndexedDB bytes after reload. Some WebKit data stores cannot persist File objects directly.
- Count every browser jump immediately and submit the latest target once the current seek settles. Overlapping writes that revisit an unfinished target stalled even a bare audio element in Chromium.
- The owner requested SoundCloud only for the additional streaming integration. Keep Apple Music as the primary library and the official SoundCloud widget on its own screen.
- Resolve public links through SoundCloud oEmbed and check the returned widget track ID. Keep marks keyed to that ID. Never save an audio stream, secret link, embed markup or developer credential.
- The bundled native page uses a main-frame-only WKWebView bridge. UserDefaults stores cues independently from Safari. A new track owns the native media commands only after confirmed playback.
- A received SoundCloud remote command is a request. Confirm the widget playhead moved and test the physical wheel while parked. Playback through WebKit remains sensitive to visibility and iOS audio routing.

## Exact recordings and playlists

- The primary Music flow is a multi-select playlist chooser using the phone’s Music account. Import stores playlist IDs only. A song tap resolves its recording key and occurrence in the current order. Removing a selection never deletes cues.

- The owner prioritized community or creator checkpoints for the exact recording across listening setups. Keep each service in its own playback session and load matching marks without an automatic seek.
- A pack carries metadata, has no verification authority and requires approval. Existing personal marks override it. Public examples are our own notes for historical NASA speech, with no implied endorsement.
- Match Music store IDs or exact file digests locally. Device-only Music IDs never leave the phone. SoundCloud checks numeric IDs, length and any supplied version stamp. Titles, list position and ISRC alone are never sufficient.
- Reread provider playlists instead of maintaining a stale imported copy. Do not add Spotify to a combined product. The trial’s service screens are simulations.
- The lab keeps completed comparison sessions locally with explicit export and deletion. Separate scripted action counts from observed listener behavior. No remote collection.
- One metadata approval can serve multiple players. Only SoundCloud rows enter the widget. Native imports preflight the merged collection sizes, and Music resolves the current playlist order on every start.
- The owner authorized a separate public friends link. Keep the previous private site unchanged. Open approvals and commercial licenses are separate from this test.
- Follow Music uses the system player without replacing the queue. Require a matching identifiable playing song at the moment of each explicit user command.
- Test generic iOS Seek independently on each full track. The web timer is manual, never observes another player and needs a new reference time after interruptions. No provider account is connected.
- Optional survey answers and calendar reminders are local. A weekly native reminder is off by default. One, two and unlimited local marks are research options with no billing. Keep external guide marks free.

## Player redesign

- A song is drawn as colored sections split at its checkpoints, in the player, the mini player and every library row.
- `PlayerService.position` is not published. Anything that moves reads `livePosition` inside a `TimelineView`, so screens redraw on real changes and not five times a second.
- Drive mode replaces the large controls and keeps their identifiers (`Large controls`, `Done`, `jumpForward`, `jumpBack`, `playPause`), so the UI tests cover it unchanged.
- The first-run demo and the one-time unlock from the design prototype are not included. Billing stays out until JGC decides.
