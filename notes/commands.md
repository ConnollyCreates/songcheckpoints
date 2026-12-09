# Commands and verification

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
- `.github/workflows/build.yml` (`Build`) runs on push, pull request, and manual dispatch; both jobs use `macos-latest`.
- Cloud project generation: `brew install xcodegen` then `xcodegen generate`; `project.yml` is the source of truth.
- Cloud unsigned device build: `xcodebuild build -project SongCheckpoints.xcodeproj -scheme SongCheckpoints -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`.
- The workflow packages `build/Build/Products/Release-iphoneos/SongCheckpoints.app` under `Payload/` into `SongCheckpoints-unsigned.ipa` and uploads `SongCheckpoints-unsigned-ipa` plus `xcodebuild-log` artifacts for Sideloadly/testing.
- Only pushes to `v1-test-harness` publish (delete and recreate) the public `test-build` release; task branches and PRs just build and upload artifacts (see build.md). Use `[skip ci]` only for docs-only commits.
- To run CI manually: `gh workflow run build.yml --repo ConnollyCreates/songcheckpoints --ref <branch>`, find that commit's manual run with `gh run list --repo ConnollyCreates/songcheckpoints --branch <branch> --event workflow_dispatch`, then `gh run watch <run-id> --repo ConnollyCreates/songcheckpoints --exit-status` in the same agent run; manual dispatch does not execute the push-only release step.
- Retrieve a successful build with `gh run download <run-id> --repo ConnollyCreates/songcheckpoints --name SongCheckpoints-unsigned-ipa` (verified in ROM-2).
- If `gh` is missing in an agent run, a copy installed during ROM-1 may still be at `/tmp/rom-1-gh/bin` (use `PATH="$PATH:/tmp/rom-1-gh/bin" gh ...`); `/tmp` is cleared when WSL restarts.
