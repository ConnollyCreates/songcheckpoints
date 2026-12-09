# Decisions

- Apple Music comes first, using MediaPlayer's `applicationQueuePlayer` for the current library-based test harness.
- Spotify comes later and requires a separate decision from JGC before implementation.
- No auto-jump mode: the user stays in control of every skip.
- No paid Apple Developer Program yet; defer MusicKit entitlements, signing, TestFlight, and App Store work.
- The owner has no Mac; compile iOS only in GitHub Actions on macOS and deliver an unsigned IPA for Sideloadly.
- Keep trigger modes A (remote-command handlers), B (clone queue + skip detection), and A+B (current default) until the parked-car test selects the approach; Siri/Shortcuts remain available for testing.
- Remote handlers may not fire while the system music player plays, and iOS may suspend the app when locked; `docs/TEST_PLAN.md` supplies the real-device evidence, not a passing build.
- A one-time Pro unlock is planned; no ads and no subscription. This is a product decision, not a claim that purchasing is implemented.
