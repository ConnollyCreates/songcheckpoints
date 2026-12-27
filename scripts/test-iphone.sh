#!/usr/bin/env bash
# Use the SDK selected by Xcode. The hosted runners rotate device models.
set -euo pipefail
xcodebuild -version
xcrun simctl list devices available
udid=${IPHONE_UDID:-$(xcrun simctl list -j devices available | python3 -c '
import json,os,sys
runtimes=json.load(sys.stdin)["devices"]
keys=sorted((key for key in runtimes if ".iOS-" in key),
            key=lambda key: [int(n) for n in key.split(".iOS-")[1].split("-")], reverse=True)
phones=[device for key in keys for device in runtimes[key] if device["name"].startswith("iPhone")]
if not phones:
    sys.exit("No available iPhone simulator")
if os.getenv("SC_OTHER_IPHONE") == "1":
    # Exercise the oldest installed runtime on a non-Pro device.
    phones = [p for p in reversed(phones) if "Pro" not in p["name"]] or phones
print(phones[0]["udid"])
')}
echo "Testing iPhone $udid"
# Serve only the bundled app on loopback while iOS WebKit exercises file playback.
SC_PORT=48227 SC_WHOLE_FILE=1 node web/tests/preview.cjs &
preview_pid=$!
trap 'kill "$preview_pid" 2>/dev/null || true' EXIT
curl -fsS --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:48227/ -o /dev/null
mkdir -p evidence
python3 scripts/test_shortcut.py
# An anonymous host may have no iCloud signing identity. Only distribute
# this optional standalone shortcut if Apple's own CLI returns a signed file.
if [[ "${CI:-}" == true ]]; then
  python3 scripts/package-shortcut.py evidence || echo "Standalone shortcut signing unavailable on this runner"
fi
result="$PWD/build/iPhone-$RANDOM.xcresult"
mkdir -p build
selection=()
if [[ "${SC_LONG_TEST:-0}" != 1 ]]; then
  selection=(-skip-testing:SongCheckpointsUITests/BackgroundTests)
fi
if [[ "${SC_LIVE_TEST:-0}" != 1 ]]; then
  selection+=(-skip-testing:SongCheckpointsTests/LiveSoundCloudTests -skip-testing:SongCheckpointsUITests/LiveSoundCloudSafariTests)
fi
xcodebuild test -project SongCheckpoints.xcodeproj -scheme SongCheckpoints \
  ${selection[@]+"${selection[@]}"} \
  -destination "platform=iOS Simulator,id=$udid" -parallel-testing-enabled NO \
  -derivedDataPath build/sim -resultBundlePath "$result" \
  2>&1 | tee simulator.log | grep -E 'Testing started|Test (Case|Suite)|error:|Simulator:|TEST (SUCCEEDED|FAILED)' && status=0 || status=${PIPESTATUS[0]}
grep -E "SOAK:|SOUNDCLOUD:|WEBKIT:|error:|warning:|Test (Case|Suite)|Executed .*tests?|TEST (SUCCEEDED|FAILED)" simulator.log | tail -140 || true
if [ -d "$result" ]; then
  xcrun xcresulttool get test-results summary --path "$result" > evidence/summary.json || true
  xcrun xcresulttool export attachments --path "$result" --output-path evidence/screens || true
fi
if [ "$status" -ne 0 ]; then tail -50 simulator.log; fi
exit "$status"
