#!/usr/bin/env bash
set -euo pipefail

# Build a standalone macOS DMG of compose (default: arm64, version 0.1.0).
# Quit any running dev compose app first so ports/watchers do not contend.
ARCH="${1:-arm64}"
VERSION="${2:-0.1.0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export PATH="$HOME/.local/share/vite-plus/js_runtime/node/26.14.0/bin:$HOME/.local/share/vite-plus/bin:$HOME/.cargo/bin:$PATH"

echo "Building compose ${VERSION} (${ARCH}) DMG..."
node scripts/build-mac-release.ts --arch "$ARCH" --version "$VERSION" --output-dir release

DMG="release/compose-${VERSION}-${ARCH}.dmg"
if [[ -f "$DMG" ]]; then
  echo ""
  echo "Done! Distributable installer:"
  echo "  $ROOT/$DMG"
  echo ""
  echo "If macOS cannot verify this trusted build, click Done, then go to"
  echo "System Settings → Privacy & Security → Open Anyway."
fi
