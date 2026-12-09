# Build and CI

- Task branches use `sc/<task-id>-<short-name>` from `v1-test-harness`; PRs target `v1-test-harness`.
- Branch pushes and PRs build and upload `SongCheckpoints-unsigned-ipa`; only pushes to `v1-test-harness` publish the `test-build` release.
- Local Linux tests: `swift test --package-path Packages/CheckpointCore`; iOS compilation requires the macOS GitHub Actions job.
- Linux setup uses Swift.org's swiftly 1.1.2: set `SWIFTLY_HOME_DIR` and `SWIFTLY_BIN_DIR` to writable tool directories, run `swiftly init --no-modify-profile --platform ubuntu24.04 --skip-install --assume-yes`, then `swiftly install 6.3.3 --use --assume-yes` (Ubuntu 24.04 toolchain on the Ubuntu 26.04 host).
- If the shared checkout's `.git` is read-only, clone the repository into a writable task directory before creating the branch.
- On this host Swift needs `libncurses6`; without sudo, run `apt-get download libncurses6`, extract with `dpkg-deb -x <downloaded.deb> <tools>/ncurses`, and set `LD_LIBRARY_PATH=<tools>/ncurses/usr/lib/x86_64-linux-gnu` when invoking Swift.
- Swiftly's toolchains default to `~/.local/share/swiftly/toolchains` even with custom home/bin directories; the installed compiler can be invoked directly as `~/.local/share/swiftly/toolchains/6.3.3/usr/bin/swift`.
- Swift 6.3.3's Ubuntu 24.04 test runner also requires `libxml2.so.2` and ICU 74; download `libxml2` and `libicu74` using an isolated Ubuntu noble apt source, extract with `dpkg-deb -x`, and append that extraction's `usr/lib/x86_64-linux-gnu` directory to `LD_LIBRARY_PATH` on Ubuntu 26.04.
- Install the GitHub CLI binary behind the Paperclip `gh` launcher if it reports "requested GitHub command is not installed"; watch CI with `gh run watch <run-id> --repo ConnollyCreates/songcheckpoints --exit-status`.
- 2026-12-09: all 38 CheckpointCore tests passed on Linux with Swift 6.3.3 using the compatibility libraries above.
