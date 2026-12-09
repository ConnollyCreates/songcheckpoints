# Song Checkpoints — agent context

Swift/SwiftUI iOS 17+ app: save song moments and jump between them using steering-wheel Next/Previous, AirPods, Siri, or app buttons while Apple Music plays. Real-device evidence decides what ships.

## Start here and layout

- Read the assigned task, its comments, and `notes/INDEX.md` first; open other files only as needed. Keep this file and `CLAUDE.md` identical.
- `App/Player/`: MediaPlayer `applicationQueuePlayer`, trigger handling, and Siri App Shortcuts.
- `App/Views/`: SwiftUI screens, checkpoint editing, settings, and Test Log.
- `App/Support/`: SwiftData persistence, library access, settings, and diagnostics.
- `Packages/CheckpointCore/`: Linux-compatible Swift package; JumpEngine, PressPredictor, SkipDetector, TimeFormat, and unit tests.
- `project.yml`: XcodeGen spec; generated Xcode project and build outputs are ignored.
- `.github/workflows/build.yml`: cloud tests/build; `docs/TEST_PLAN.md`: 30-minute parked-car test; `README.md`: installation and usage.

## Build and verify

- Local logic tests: `swift test --package-path Packages/CheckpointCore` (Swift 5.9+). If Swift is absent, install once with swiftly and record the command in `notes/commands.md`.
- The owner has no Mac. Compile iOS in GitHub Actions on macOS: XcodeGen generates the project, `xcodebuild` builds unsigned for iPhone, and the workflow uploads an IPA for Sideloadly. Exact commands/status: `notes/commands.md`.
- Wait for CI in the same run with `gh run watch <run-id> --exit-status`. A failure within seconds with no runner and no steps means an account block (likely billing): stop, comment on the task, mark blocked, and do not retry.
- The workflow replaces public `test-build` on every push. For docs, use `[skip ci]` and manually dispatch `build.yml` on the task branch to build artifacts without publishing. Resolve any account block first.

## Branch and handoff rules

- Branch from `v1-test-harness` as `sc/<task-id>-<short-name>`, push that branch, and open a PR into `v1-test-harness`. Never push to `main` or force-push.
- Never merge PRs, delete branches, change repo settings, spend money, or publish publicly beyond the task's explicitly requested branch/PR. Ask JGC (the board) in a task comment for anything further.
- Split work beyond a few hours. End each run with a task comment: **Done / Next / Blockers or decisions needed / Files changed**, including the PR link. Mark done after tests pass and CI is green; review happens automatically.
- Record lasting commands, gotchas, and decisions as one line per fact in the appropriate `notes/` file; update `notes/INDEX.md`.

## Hard constraints

- Apple Music first; Spotify requires a separate decision from JGC. No auto-jump: the user controls every skip.
- No paid Apple Developer Program yet: no MusicKit entitlements, signing, TestFlight, or App Store work.
- Keep A (remote handlers), B (clone queue + skip detection), and A+B until the car test selects an approach. Handlers may not fire while the system music player plays; iOS may suspend the app when locked. Never assume either works; the car test decides.
- One-time Pro unlock is planned; no ads or subscription. See `notes/decisions.md`.
