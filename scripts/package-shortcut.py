"""Rebuild both one-action shortcuts on a Mac signed into iCloud."""
from pathlib import Path
import plistlib, sys, platform, subprocess, tempfile
root = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, str(root / "scripts/test_shortcut.py")], check=True)
dest = Path(sys.argv[1]).resolve()
dest.mkdir(parents=True, exist_ok=True)
if platform.system() != "Darwin":
    sys.exit("Apple Shortcuts signing requires macOS.")
def sign(folder, workflow):
    raw = plistlib.loads(workflow.read_bytes())
    tmp = Path(folder)
    src = tmp / (workflow.stem.replace(" ", "") + ".shortcut")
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
    print("Apple returned a signed", src.name)

for name in ("Jump 45.plist", "CheckpointSeek.plist"):
    with tempfile.TemporaryDirectory() as folder:
        sign(folder, root / "Shortcuts" / name)
