# Commands and verification

Run repository commands from the repo root. Replace `<branch>` and `<run-id>` with the task branch and the matching commit's run ID.

## Verified during ROM-1

- `swift test --package-path Packages/CheckpointCore --build-system native` — Swift 6.4.3 on Linux: package built and all 38 XCTest tests passed with zero failures (2026-12-09), after the environment setup below.

- `git clone --branch v1-test-harness https://github.com/ConnollyCreates/songcheckpoints.git /tmp/rom-1-songcheckpoints` then `git -C /tmp/rom-1-songcheckpoints switch -c sc/ROM-1-agent-context` — created an isolated writable checkout because the supplied checkout's `.git` was read-only.
- `cmp AGENTS.md CLAUDE.md` and `git diff --check` — confirm identical agent context and clean whitespace.
- `gh run list --repo ConnollyCreates/songcheckpoints --branch v1-test-harness --limit 3 --json databaseId,conclusion,status,headSha,url` — successfully inspected baseline CI history.
- `gh api repos/ConnollyCreates/songcheckpoints/actions/runs/43321997733/jobs --jq '.jobs[] | {id,name,conclusion,started_at,completed_at,runner_name,steps}'` — baseline jobs failed in 2–4 seconds with no runner or steps.
- `gh api repos/ConnollyCreates/songcheckpoints/check-runs/132519511843/annotations --jq '.[] | {annotation_level,message}'` — GitHub confirmed the account is locked due to a billing issue; do not retry CI until JGC resolves it.
- `gh run watch 43321997733 --repo ConnollyCreates/songcheckpoints --exit-status` — correctly returned exit 1 for the already-failed baseline run; no rerun was requested.

## Swift installation

- Downloaded swiftly 1.1.2 using `curl -fL https://download.swift.org/swiftly/linux/swiftly-1.1.2-x86_64.tar.gz -o /tmp/rom-1-swiftly/swiftly.tar.gz`, then extracted with `tar -xzf /tmp/rom-1-swiftly/swiftly.tar.gz -C /tmp/rom-1-swiftly` (create that directory first).
- Installation command: `SWIFTLY_HOME_DIR=/tmp/rom-1-swiftly/home SWIFTLY_BIN_DIR=/tmp/rom-1-swiftly/bin /tmp/rom-1-swiftly/swiftly init --no-modify-profile --platform ubuntu24.04 --assume-yes`; installed Swift 6.4.3 with configuration/binaries in `/tmp`, toolchains under `~/.local/share/swiftly/toolchains`, and the Ubuntu 24.04 toolchain on this Ubuntu 26.04 host. Reuse with `. /tmp/rom-1-swiftly/home/env.sh`. Follow [Swift's swiftly guide](https://www.swift.org/install/linux/swiftly/) for other hosts.
- Ubuntu 26.04 compatibility: unpacked `libncurses6` (Resolute), `libxml2`, and `libicu74` (Noble) with `apt-get download` and `dpkg-deb -x <package.deb> /tmp/rom-1-swift-deps/root`; tests use `export LD_LIBRARY_PATH=/tmp/rom-1-swift-deps/root/usr/lib/x86_64-linux-gnu`. No system packages were changed. Noble packages came from a temporary apt source/list directory under `/tmp/rom-1-swift-deps`, leaving system sources unchanged.

- Swift 6.4.3's default `swiftbuild` engine failed at linking because its `swiftc` subprocess could not find the temporary ncurses library; `--build-system native` passed. This option is deprecated; use it only for this environment workaround, not as a required CI change.

## Cloud build and CI procedure

After JGC confirmed billing recovery, manual run [48401981351](https://github.com/ConnollyCreates/songcheckpoints/actions/runs/48401981351) passed both jobs on 2026-12-09: CheckpointCore tests and the unsigned iPhone build, including IPA artifact upload. `gh run watch` returned exit 0; the push-only release step was skipped.

- Local logic tests: `swift test --package-path Packages/CheckpointCore`.
- `.github/workflows/build.yml` (`Build`) runs on push, pull request, and manual dispatch; both jobs use `macos-latest`.
- Cloud project generation: `brew install xcodegen` then `xcodegen generate`; `project.yml` is the source of truth.
- Cloud unsigned device build: `xcodebuild build -project SongCheckpoints.xcodeproj -scheme SongCheckpoints -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`.
- The workflow packages `build/Build/Products/Release-iphoneos/SongCheckpoints.app` under `Payload/` into `SongCheckpoints-unsigned.ipa` and uploads `SongCheckpoints-unsigned-ipa` plus `xcodebuild-log` artifacts for Sideloadly/testing.
- Every push currently deletes/recreates the public `test-build` release; ROM-1 uses a `[skip ci]` commit to avoid that publication and the original CI block. Automatic push/PR workflows are skipped.
- After billing is fixed, run `gh workflow run build.yml --repo ConnollyCreates/songcheckpoints --ref <branch>`, find that commit's manual run with `gh run list --repo ConnollyCreates/songcheckpoints --branch <branch> --event workflow_dispatch`, then `gh run watch <run-id> --repo ConnollyCreates/songcheckpoints --exit-status` in the same agent run; manual dispatch does not execute the push-only release step.
- Retrieve a successful build with `gh run download <run-id> --repo ConnollyCreates/songcheckpoints --name SongCheckpoints-unsigned-ipa` (not yet verified in ROM-1).

- Billing recovery (2026-12-09): JGC confirmed the lock cleared; `gh workflow run build.yml --repo ConnollyCreates/songcheckpoints --ref sc/ROM-1-agent-context` started run `48401981351`, and `gh run watch 48401981351 --repo ConnollyCreates/songcheckpoints --exit-status` returned exit 0 after both macOS jobs succeeded.
- Runtime recovery: the prior checkout remains at `/tmp/rom-1-songcheckpoints`; GitHub no longer listed its branch, so `git push origin HEAD:refs/heads/sc/ROM-1-agent-context` restored commit `4e3945f` without force. Use `PATH="$PATH:/tmp/rom-1-gh/bin" gh ...` to expose the previously installed CLI while preserving the managed GitHub launcher.
