#!/bin/bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 || ! -f "$1/index.html" || ! ${3:-20} =~ ^[1-9][0-9]{0,3}$ ]]; then
  echo 'Usage: bash scripts/perf/run.sh DIST NEW_OUTPUT_DIR [SECONDS 1..9999]' >&2
  exit 2
fi
here=$(cd "$(dirname "$0")" && pwd -P)
dist=$(cd "$1" && pwd -P)
mkdir "$2"
out=$(cd "$2" && pwd -P)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/terrarium-perf.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
app="$tmp/TerrariumProbe.app"
mkdir -p "$app/Contents/MacOS" "$tmp/web" "$tmp/results"
# The temporary app only needs its own files, even when the project is on the Desktop.
cp -R "$dist/." "$tmp/web/"

if [[ -n "${TT_FIXTURE:-}" ]]; then
  cp "$TT_FIXTURE" "$tmp/fixture.json"
fi

cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>TerrariumProbe</string>
  <key>CFBundleName</key><string>TerrariumProbe</string>
  <key>CFBundleIdentifier</key><string>local.terrarium.renderer-probe</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
swiftc -O "$here/Probe.swift" -o "$app/Contents/MacOS/TerrariumProbe"
codesign --force --sign - "$app"
open -gnW "$app" --args "$tmp/web" "$tmp/results" "${3:-20}" "${TT_PROFILE:-desktop}"
if [[ ! -e "$tmp/results/report.json" ]]; then
  if [[ -f "$tmp/results/error.txt" ]]; then
    cat "$tmp/results/error.txt" >&2
  else
    echo "Probe exited without a report" >&2
  fi
  exit 1
fi
cp "$tmp/results/scene.png" "$tmp/results/report.json" "$out/"
cat "$out/report.json"
echo
