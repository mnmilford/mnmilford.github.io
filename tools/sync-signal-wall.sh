#!/usr/bin/env bash
# Copy the wallpaper from a checkout of mnmilford/my-lively-wallpaper into signal-wall/demo/, unchanged.
# Usage: tools/sync-signal-wall.sh path/to/my-lively-wallpaper
set -euo pipefail
src="${1:?path to a my-lively-wallpaper checkout}/wallpaper"
dest="$(cd "$(dirname "$0")/.." && pwd)/signal-wall/demo"
rm -rf "$dest"
mkdir -p "$dest/js"
cp -r "$src/index.html" "$src/css" "$src/assets" "$dest/"
# settings.js only runs with the Mac helper's settings page, so it stays behind.
for f in config color nowplaying scenes hud mac main; do cp "$src/js/$f.js" "$dest/js/"; done
echo "Synced from $(git -C "$src" rev-parse --short HEAD)"
