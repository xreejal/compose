#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
stage="$1"
app="$2"
volume="$3"
output="$4"
python3 "$here/check-identity.py" "$app"

# The release builder owns and cleans up the temporary stage.
swift "$here/background.swift" "$stage/midnight.tiff"
python3 -m venv "$stage/dmg-tools"
"$stage/dmg-tools/bin/python" -m pip install --disable-pip-version-check --quiet dmgbuild==1.6.7
"$stage/dmg-tools/bin/dmgbuild" -s "$here/settings.py" \
  -D "app=$app" -D "background=$stage/midnight.tiff" "$volume" "$output"
