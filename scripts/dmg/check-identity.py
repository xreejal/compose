"""Check both launch paths before distributing the macOS app."""

import json
import plistlib
import sys
from pathlib import Path

app = Path(sys.argv[1])
root = Path(__file__).resolve().parents[2]
tauri = json.loads((root / "apps/desktop-rust/tauri.conf.json").read_text())
with (app / "Contents/Info.plist").open("rb") as stream:
    bundle = plistlib.load(stream)

for source, metadata, expected in [
    ("Tauri", tauri, {"productName": "compose", "identifier": "com.xreejal.compose"}),
    ("Info.plist", bundle, {
        "CFBundleName": "compose",
        "CFBundleDisplayName": "compose",
        "CFBundleExecutable": "compose",
        "CFBundleIdentifier": "com.xreejal.compose",
    }),
]:
    for key, value in expected.items():
        if metadata.get(key) != value:
            sys.exit(f"{source} {key} must be {value!r}, got {metadata.get(key)!r}")
