#!/usr/bin/env python3
"""Fail packaging if the device build, offline recording or shortcuts are absent."""
import hashlib
import json
from pathlib import Path
import plistlib
import struct
import sys
import zipfile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(path):
    app = "Payload/SongCheckpoints.app/"
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        require(z.testzip() is None, "corrupt ZIP member")
        require(len(names) == len(set(names)), "duplicate ZIP members")
        require(all((n == "Payload/" or n.startswith(app)) and ".." not in n.split("/") for n in names),
                "invalid IPA hierarchy")
        p = plistlib.loads(z.read(app + "Info.plist"))
        require(p["CFBundleSupportedPlatforms"] == ["iPhoneOS"], "simulator build")
        require(p["UIDeviceFamily"] == [1], "unexpected device family")
        require(p["MinimumOSVersion"] == "17.0", "unexpected deployment target")
        require(p["CFBundleIdentifier"] == "com.connollycreates.songcheckpoints", "unexpected bundle")
        require("audio" in p["UIBackgroundModes"], "missing background playback")
        require(p.get("UIFileSharingEnabled") and p.get("LSSupportsOpeningDocumentsInPlace"),
                "USB / Files sharing is missing")
        require(p["NSAppleMusicUsageDescription"].strip(), "missing permission description")
        require(p.get("CFBundleIcons") and app + "Assets.car" in names, "missing app icon")
        require(app + "NowPlaying.png" in names, "missing Now Playing artwork")
        require(not any(n.endswith("SignalSample.mp3") or ".xctest/" in n for n in names),
                "test-only fixture or bundle in device app")
        require(app + "embedded.mobileprovision" not in names, "expected an unsigned build")
        exe = z.getinfo(app + p["CFBundleExecutable"])
        require((exe.external_attr >> 16) & 0o111, "lost executable mode")
        data = z.read(exe)
        magic, cpu, _, kind, commands = struct.unpack_from("<5I", data)
        require((magic, cpu, kind) == (0xFEEDFACF, 0x0100000C, 2), "not arm64 Mach-O executable")
        offset, target = 32, None
        for _ in range(commands):
            cmd, size = struct.unpack_from("<2I", data, offset)
            require(8 <= size <= len(data)-offset, "bad load command")
            if cmd == 0x32:
                target = struct.unpack_from("<2I", data, offset+8)
            offset += size
        require(target == (2, 17 << 16), "unexpected Mach-O platform or minimum system")
        source = Path(__file__).resolve().parents[1] / "App/Resources/SignalRun.m4a"
        require(z.read(app + "SignalRun.m4a") == source.read_bytes(), "missing or stale audio")
        starter = json.loads(z.read(app + "PlaylistStarter.json"))
        require(starter == json.loads(source.with_name("PlaylistStarter.json").read_bytes()),
                "missing or stale starter pack")
        require(len(starter["tracks"]) == 12 and sum(len(t["points"]) for t in starter["tracks"]) == 36,
                "starter pack incomplete")
        web = source.parents[2] / "web" / "friends"
        # Xcode can rewrite the PNG using Apple's CgBI encoding.
        icon = z.read(app + "icon-192.png")
        header = icon.find(b"IHDR")
        require(icon.startswith(b"\x89PNG\r\n\x1a\n") and header > 0 and
                struct.unpack_from(">II", icon, header + 4) == (192, 192), "missing SoundCloud page icon")
        for filename in ("index.html", "profiles.js", "collections.js", "playlists.css", "cloud.js", "catalog.js", "cloud-library.js", "sc-track.js", "rules.js", "player.css", "cloud.css"):
            require(z.read(app + filename) == (web / filename).read_bytes(),
                    f"missing or stale SoundCloud resource {filename}")
        actions = json.loads(z.read(app + "Metadata.appintents/extract.actionsdata"))["actions"]
        require({"MarkSystemMusic", "NextSystemMusic", "Jump45SystemMusic",
                 "NextCheckpointIntent", "PreviousCheckpointIntent", "DropCheckpointIntent", "OpenSoundCloudPlaylistIntent"} <= set(actions),
                "missing shortcut metadata")
        print(f"{p['CFBundleDisplayName']} {p['CFBundleShortVersionString']} ({p['CFBundleVersion']})")
        print(f"arm64 device, iOS {p['MinimumOSVersion']}+, {p['DTSDKName']}, {len(actions)} shortcuts")
        print("IPA SHA-256", hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
