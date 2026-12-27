"""Make the single-action test portable. Signing uses only Apple's Shortcuts CLI."""
from pathlib import Path
import plistlib, sys, platform, subprocess, tempfile
root = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, str(root / "scripts/test_shortcut.py")], check=True)
dest = Path(sys.argv[1]).resolve()
dest.mkdir(parents=True, exist_ok=True)
raw = plistlib.loads((root / "Shortcuts/Jump 45.plist").read_bytes())
if platform.system() != "Darwin":
    sys.exit("Apple Shortcuts signing requires macOS.")
with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)
    src = tmp / "Jump 45.shortcut"
    src.write_bytes(plistlib.dumps(raw, fmt=plistlib.FMT_BINARY))
    signed = tmp / "Signed.shortcut"
    try:
        subprocess.run(["/usr/bin/shortcuts", "sign", "--mode", "anyone", "--input", str(src), "--output", str(signed)], check=True, timeout=35)
    except (OSError, subprocess.TimeoutExpired, subprocess.CalledProcessError):
        sys.exit("No signing session available. Run on a Mac signed in to iCloud.")
    data = signed.read_bytes()
    if not data.startswith(b"AEA1"):
        sys.exit("Shortcuts did not produce an Apple archive.")
    (dest / src.name).write_bytes(data)
    print("Apple returned a signed Jump 45 file.")
