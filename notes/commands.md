# Commands and verification

- The iPhone Safari test requires the fresh mark’s Edit action to be hittable before scrolling, then swipes to reach the saved row after reopening. In `web/`, run `npx playwright test -c tests/playwright.config.cjs playlists.spec.cjs -g "quick edit|saved checkpoint|earlier remote|short screen"` to check layout and a remote drop during editing.

- Test paused scrubs by observing both the immediate target and the AVPlayer clock at 15.5 seconds before the 650 ms hold. The live Safari test edits a personal mark to one second, reopens it and plays past it in the playlist interface.

- A dialog close event can arrive after the next invitation or removal has opened. Keep the new choice while the dialog is open. Both cases reproduced before the fix and passed in Chromium and WebKit with `npx playwright test -c tests/playwright.config.cjs playlists.spec.cjs -g immediately` from web/.

- On iOS 26.5 Safari exposes the pressed Checkpoints tab as a switch. Match its exact accessibility label across versions. After an initial SoundCloud seek the widget can show Pause while buffering and then return to Play. Follow the prompt once and require measured progress beyond the selected time.
- For the public playlist picker use a push with `[live-soundcloud]` in its message. Pull requests run the offline cases and simulated device library selection. The live suite also checks real SoundCloud metadata, per-recording persistence and playback.

- In iPhone 17 Pro simulator run 52188915316, the in-app SoundCloud picker imported the NASA sets, confirmed a seek on track two, and reported the requested 3 s, 8 s, 3 s and 11 s values to iOS Now Playing. Physical wheel delivery remains untested.

- Test the offline shell with `node --test web/tests/offline.test.cjs`. Sites redirects listen.html to /listen. An offline navigation must use a same-origin HTML response without the cached redirect chain.
- The browser suite tests a 275-track set, a blocked first recording, and a switch before the widget delivers a change event. The optional live Safari test imports the NASA selections and reopens a personal mark.

- Run `node --test web/tests/collections.test.cjs` from the root and `npx playwright test -c tests/playwright.config.cjs playlists.spec.cjs` from web/ for the overlap, reorder, preview, replacement and track-change cases.
- The optional live SoundCloud simulator test imports Apollo and Mercury through the NASA profile and measures an actual seek on track two. The public site uses the same picker as the bridge. Physical Music access and car commands still need the phone.
- Windows WebKit can skip tracks that play in Chromium. Verify the exact ID and playhead with the official widget and recheck on the iOS simulator. Never use a moving slider alone as proof of playback.

- Run the Swift package tests for PlaylistShelf and PlaylistStart. PlaylistPickerUITests exercises selection and cancellation on the simulator with a debug-only in-memory fixture. Verify Music permissions, real playlist availability and playback on a signed iPhone.

Run repository commands from the repo root. Replace `<branch>` and `<run-id>` with the task branch and the matching commit's run ID.

## Verified during ROM-1

- `swift test --package-path Packages/CheckpointCore --build-system native` — Swift 6.4.3 on Linux: package built and all 38 XCTest tests passed with zero failures (2026-12-09), after the environment setup below.

- `git clone --branch v1-test-harness https://github.com/ConnollyCreates/songcheckpoints.git /tmp/rom-1-songcheckpoints` then `git -C /tmp/rom-1-songcheckpoints switch -c sc/ROM-1-agent-context` — created an isolated writable checkout because the supplied checkout's `.git` was read-only.
- `cmp AGENTS.md CLAUDE.md` and `git diff --check` — confirm identical agent context and clean whitespace.
- `gh run list --repo ConnollyCreates/songcheckpoints --branch v1-test-harness --limit 3 --json databaseId,conclusion,status,headSha,url` — successfully inspected baseline CI history.
- `gh api repos/ConnollyCreates/songcheckpoints/actions/runs/43321997733/jobs --jq '.jobs[] | {id,name,conclusion,started_at,completed_at,runner_name,steps}'` — baseline jobs failed in 2–4 seconds with no runner or steps.
- `gh api repos/ConnollyCreates/songcheckpoints/check-runs/132519511843/annotations --jq '.[] | {annotation_level,message}'` — showed the Nov 12 runs failed because the account was billing-locked at that time. That lock is cleared: ROM-2's run 48400598071 (2026-12-09) passed both jobs.
- `gh run watch 43321997733 --repo ConnollyCreates/songcheckpoints --exit-status` — correctly returned exit 1 for the already-failed baseline run; no rerun was requested.

## Swift installation

- Downloaded swiftly 1.1.2 using `curl -fL https://download.swift.org/swiftly/linux/swiftly-1.1.2-x86_64.tar.gz -o /tmp/rom-1-swiftly/swiftly.tar.gz`, then extracted with `tar -xzf /tmp/rom-1-swiftly/swiftly.tar.gz -C /tmp/rom-1-swiftly` (create that directory first).
- Installation command: `SWIFTLY_HOME_DIR=/tmp/rom-1-swiftly/home SWIFTLY_BIN_DIR=/tmp/rom-1-swiftly/bin /tmp/rom-1-swiftly/swiftly init --no-modify-profile --platform ubuntu24.04 --assume-yes`; installed Swift 6.4.3 with configuration/binaries in `/tmp`, toolchains under `~/.local/share/swiftly/toolchains`, and the Ubuntu 24.04 toolchain on this Ubuntu 26.04 host. Reuse with `. /tmp/rom-1-swiftly/home/env.sh`. Follow [Swift's swiftly guide](https://www.swift.org/install/linux/swiftly/) for other hosts.
- Ubuntu 26.04 compatibility: unpacked `libncurses6` (Resolute), `libxml2`, and `libicu74` (Noble) with `apt-get download` and `dpkg-deb -x <package.deb> /tmp/rom-1-swift-deps/root`; tests use `export LD_LIBRARY_PATH=/tmp/rom-1-swift-deps/root/usr/lib/x86_64-linux-gnu`. No system packages were changed. Noble packages came from a temporary apt source/list directory under `/tmp/rom-1-swift-deps`, leaving system sources unchanged.

- Swift 6.4.3's default `swiftbuild` engine failed at linking because its `swiftc` subprocess could not find the temporary ncurses library; `--build-system native` passed. This option is deprecated; use it only for this environment workaround, not as a required CI change.

## Cloud build and CI procedure

These commands come from the workflow. Successful iOS builds were confirmed on 2026-12-09 in ROM-2 (run 48400598071) and on the ROM-1 branch (manual run [48401981351](https://github.com/ConnollyCreates/songcheckpoints/actions/runs/48401981351)), both producing artifact `SongCheckpoints-unsigned-ipa`.

- Local logic tests: `swift test --package-path Packages/CheckpointCore`.
- `.github/workflows/build.yml` (`Build`) runs on push, pull request, and manual dispatch. All four jobs use `macos-latest`.
- Cloud project generation: `brew install xcodegen` then `xcodegen generate`; `project.yml` is the source of truth.
- Cloud unsigned device build: `xcodebuild build -project SongCheckpoints.xcodeproj -scheme SongCheckpoints -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`.
- The workflow packages `build/Build/Products/Release-iphoneos/SongCheckpoints.app` under `Payload/` into `SongCheckpoints-unsigned.ipa` and uploads `SongCheckpoints-unsigned-ipa` plus `xcodebuild-log` artifacts for Sideloadly/testing.
- Only pushes to `v1-test-harness` publish (delete and recreate) the public `test-build` release; task branches and PRs just build and upload artifacts (see build.md). Use `[skip ci]` only for docs-only commits.
- To run CI manually: `gh workflow run build.yml --repo ConnollyCreates/songcheckpoints --ref <branch>`, find that commit's manual run with `gh run list --repo ConnollyCreates/songcheckpoints --branch <branch> --event workflow_dispatch`, then `gh run watch <run-id> --repo ConnollyCreates/songcheckpoints --exit-status` in the same agent run; manual dispatch does not execute the push-only release step.
- Retrieve a successful build with `gh run download <run-id> --repo ConnollyCreates/songcheckpoints --name SongCheckpoints-unsigned-ipa` (verified in ROM-2).
- If `gh` is missing in an agent run, a copy installed during ROM-1 may still be at `/tmp/rom-1-gh/bin` (use `PATH="$PATH:/tmp/rom-1-gh/bin" gh ...`); `/tmp` is cleared when WSL restarts.

## iPhone and browser checks

- On Ubuntu 26.04 under WSL the existing Swift 6.4.3 toolchain, local compatibility libraries above and `swift test --package-path Packages/CheckpointCore --build-system native --scratch-path <scratch>` passed all 52 tests.
- For an unmodified Swift installation, `swift test --package-path Packages/CheckpointCore` is sufficient.
- Run `xcodegen generate` then `bash scripts/test-iphone.sh` on a Mac with an iOS runtime, Node and Xcode. Supply `IPHONE_UDID` to use a specific simulator.
- The script serves the site on Mac loopback port 48227 for Safari and WKWebView. Xcode saves logs and screenshots in the iPhone-simulator artifact.
- The opt-in ten-minute background test uses `SC_LONG_TEST=1 bash scripts/test-iphone.sh` or a push with `[background-test]` in its commit message.
- The alternate simulator run uses `SC_OTHER_IPHONE=1` or a push containing `[second-iphone]` to select an older installed runtime.
- Check a downloaded artifact with `python3 scripts/verify-ipa.py SongCheckpoints-unsigned.ipa` in the corresponding checkout. Compare the printed SHA-256 with the packaging job.
- Preview from the repo with `node web/tests/preview.cjs` and open `http://127.0.0.1:48226/`. The server binds to loopback only.
- In `web`, run `npm ci --ignore-scripts`, `npx playwright install webkit chromium` and `npm test` on a Mac. The Playwright WebKit media backend on Windows can reject even valid Blob URLs. Use Chromium on Windows and WebKit on macOS or iOS for file playback.
- The parity check compiles JumpEngine.swift, TimeFormat.swift and web/tests/parity/main.swift together, then pipes the generator output to `node web/tests/parity/compare.mjs`. All 150,000 comparisons passed locally.
- AppTests/SignalSample.mp3 is the 10-second test-only MP3 excerpt of the bundled original recording starting at 0:16. PlaybackTests creates its WAV variant in a temporary directory.
- The iOS tests use an explicit WKWebView completion handler. The same call with two `in:` labels and no completion selected a synchronous Swift Void overload in Xcode 26.6.
- On hosted simulators with neither a Now Playing panel nor a media control in the controls gallery, report the missing system test as skipped. Never record a simulated callback as a wheel press.
- An overloaded iOS 26.5 runner took 30 seconds for one accessibility lookup. On an XCTest predicate timeout, compare the actual resolved button value and record the delay.
- An iPhone 16e simulator delivered Pause at 0:25.7. Rewind before checking cue order and verify edit labels so a late test tap never renames or deletes a preset.
- Use `SC_LIVE_TEST=1 bash scripts/test-iphone.sh` on macOS or include `[live-soundcloud]` in a task-branch push message to test the real widget with NASA’s nonmusical STS-131 launch recording.
- Run `npx playwright test -c tests/playwright.config.cjs soundcloud.spec.cjs` from web for deterministic tests of the official interface without external audio.
- SoundCloud can emit PLAY, PLAY_PROGRESS and SEEK on the first seek while isPaused() is still true. Check isPaused before updating transport state or registering native remote controls.
- A paused SoundCloud seek can be the last event before the next command. Publish confirmed positions immediately and check the widget and MPNowPlayingInfoCenter clocks separately.
- The live Safari test taps a 0:08 cue on NASA’s launch recording and requires the time label to advance beyond 0:09. The local bridge test reopens a new web view and verifies literal labels, deletion and shortcut routing.
- On a cold iPhone 16e WebKit run, the demo startup exceeded a 16-second test window. Tap enabled Play before requiring metadata, then verify real progress. Include the stage and media state when a browser wait fails.

- Run `npm test` in web after installing Playwright Chromium and WebKit. The new set fixture simulates late previous-track events and the real widget’s non-reentrant getter behavior.
- Serve `npm run preview` in web and run `node tests/study-bench.cjs > paths.json` from another shell there to measure first and repeat routes at three phone widths in both engines.
- The provider may return only IDs for later playlist entries. Re-read the widget’s current item after a change and wait until the identifier and duration are available before enabling edits.
- Never re-enter getCurrentSoundIndex from its own callback. The SDK drops that read. Defer it with queueMicrotask and give the frame its final width before loading its canvas.
- The iPhone live suite also changes Apollo recordings and confirms the second playhead. The native pack test uses an imported copy of Signal Run without seeding personal SwiftData marks.
- Run `node web/tests/identity-bench.mjs` to challenge four matching rules against 15 deterministic recording pairs. Both web test commands run the fixture.
- The private static host returns the example as a whole file. The comparison uses a typed in-memory URL for that bundled file and tests the 32-second seek in WebKit on iOS.
- The iPhone 16e run showed a typed label onscreen but an empty persisted label after immediate termination. Save on Done before dismissal, retain the swipe fallback and keep the immediate relaunch test.
- The iPhone starter-pack UI test accepts all 12 entries and jumps in the included file. The separate bridge test checks identical numeric IDs across Music and SoundCloud, rejects a partial import and preserves existing user choices.
- Use `python3 scripts/test_shortcut.py` for both single-action Seek sources. Reissue archives on a Mac signed in to iCloud. Anonymous CI signing failed for lack of an iCloud identity.
- Run `node --test web/tests/friends.test.mjs` and the macOS WebKit suite. Windows WebKit may reject all media object URLs. Test local-file IndexedDB playback on macOS WebKit and Chromium.
- iPhone Simulator snapshots may stall while audio keeps playing. Verify progress via the slider value and elapsed time after the selected cue. Wait for tab content before tapping a control.
- PR job 52175023246 passed on the first friends integration. Safari played the original, saved a mark and jumped past 0:32. Recheck the physical output and external apps while parked.
