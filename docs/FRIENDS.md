# Song Checkpoints friends pilot

[Open in Safari](https://song-checkpoints-listen.vastcarol128.chatgpt.site/). No account, payment, music authorization or installation is required for the web player.

## Start with a playlist

- Paste a public SoundCloud playlist link to open it and save it. Paste several links for a picker. The app reads only public set URLs from a copied selection of links. It never reads your clipboard in the background.
- Search for an exact @username or profile URL. Only playlist URLs in the bio, links you already saved and two labelled NASA samples can appear. Recent uploads have their own row. The full SoundCloud library requires an [authorized developer app](https://developers.soundcloud.com/docs/api/register-app).
- To test the complete picker, tap **Choose from a profile**. Check **Apollo Sounds** and **Mercury Sounds**, import both and open Apollo. Search tracks and pick one. If SoundCloud offers a preview, marking is disabled. Tap **Drop checkpoint** during full playback. Try another song and return to the first. Your own marks take priority.
- **Share playlists** sends selected public links for friends to choose from. **Share playlist & checkpoints** inside a set includes personal times and labels from that set. The recipient reviews the invitation before the player opens.
- Native only, **Library → Apple Music** opens the device library picker. Import any nonempty playlists exposed to this device. Return to the same button to edit your selection. The browser has no Apple Music or Spotify sign-in.
- SoundCloud streams through its official widget. Access, previews, ads and playback availability remain with the provider. No app registration, account linking, developer plan or charge is included in the pilot.

## Play the originals or your own files
1. Choose **Play the originals** and start a track, wait a few seconds and tap **Drop checkpoint**. Edit its label. Tap a saved time. Use the inner arrows for marks and the outer arrows or a cover swipe for tracks.
2. Add several audio files that you have rights to use. The web copy stays in IndexedDB. The recording key is the SHA-256 of the exact file. Pin and filter in Library. In long lists sort by artist or title to see letter shortcuts. Use **Review suggested sections** to confirm unambiguous filename and duration candidates before applying any suggestions.
3. The guides use generic section times from the [SALAMI 2.0 CC0 release](https://github.com/DDMAL/salami-data-public/blob/8e4f95d18a3ab628c53011fa5a43e9d3be27965d/readme.md#license), Smith et al. The 1,092 suggestions contain no source audio. Artist/title/length cannot identify a master by themselves. The local player handles originals and personal files. SoundCloud playback stays in its own widget.
4. Optional offline storage saves the static player, examples and catalog on request. Settings can remove the downloaded copy. Export personal marks and guides before clearing site storage. Open from the Home Screen before importing if that is where you intend to keep your library.
5. A link shares the recording key, duration and text annotations. A guide also shares its song and artist/version. It never embeds audio. Anyone with the link can read it. Restore requires original audio for file-backed entries. No payments, tracking SDKs, account tokens or automatic survey uploads.

## Listen in another app
- [Install both shortcuts](https://song-checkpoints-listen.vastcarol128.chatgpt.site/#install) in Safari. Open the downloaded files in Files. Check that each contains a single Seek action and keep the filenames as the shortcut names.
- Try Jump45 near 0:05 and after 1:10 in a full seekable song longer than two minutes. Confirm whether the same song reaches 0:45 in both directions. Test separately in Music, Spotify and SoundCloud. Access, ads, plan limits and playback stay with the service. Stop during ads and previews.
- In Guides, select the right recording or create one. Sync the estimate manually to the external player or enter a time without starting the clock. Resync after interruptions, seeks and track changes. Tapping a time and choosing Jump passes one integer to CheckpointSeek using [the Apple URL scheme](https://support.apple.com/guide/shortcuts/run-a-shortcut-from-a-url-apd624386f42/ios). A successful launch alone says nothing about whether the active player honored Seek.
- The [Shortcuty signer](https://github.com/Shortcuty/Signing-Server-API-Documentation) received the two generic single-action workflow definitions only, once during development. Inspection of both returned signed-only Apple Archives confirmed one Shortcut.wflow with one Seek action matching the reviewed source. Hashes are pinned in the web tests. iOS checks the signature at import. The app never calls the signing service. To issue fresh archives on a Mac signed in to iCloud use `python3 scripts/package-shortcut.py /path/to/destination`. Review new files and update pinned digests before shipping.
- The native **Follow Music** screen reads the identifiable playing song in the system Music player with permission. It checks the recording and duration again before acting. Its three App Shortcuts are separate from the two downloadable iOS workflows. A weekly reminder is optional and defaults off. The browser offers a single Calendar event.
- Check car buttons only while parked. On the web, change Settings → Media buttons to Checkpoints during demo/file playback. Other players own their controls. Preserve ordinary track navigation for Apple Music in any submission. See [device tests](TEST_PLAN.md).

## Run the pilot
In the local player, use an explicit link to try [one free](https://song-checkpoints-listen.vastcarol128.chatgpt.site/#try=1-once), [two free](https://song-checkpoints-listen.vastcarol128.chatgpt.site/#try=2-once), [unlimited](https://song-checkpoints-listen.vastcarol128.chatgpt.site/#try=0-once) or [two plus the annual offer](https://song-checkpoints-listen.vastcarol128.chatgpt.site/#try=2-year). Existing marks remain accessible. The study gates only new personal marks on originals and personal files. All guides remain free. No transaction is implemented. A tester can complete Settings → Test results, check the exact message, and choose to share it.

The app is a pilot. Publication, App Review approval, licensed commercial distribution, actual subscription entitlements and a physical car test are distinct. Never copy third-party catalogs or recordings. No combined paid third-party controller is implemented.

## Local test
From `web/` run `npm ci`, install Playwright browsers, then `npm run preview` to open `http://127.0.0.1:48226/friends/` or run `npm run test:webkit` on macOS. The preview server reuses the same SignalRun.m4a as the native app. The public site packages that file beside the static web files. Run `node --test web/tests/friends.test.mjs` from the repository root for the pure logic tests.
