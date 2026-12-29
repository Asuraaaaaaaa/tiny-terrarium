#!/usr/bin/env bash
set -euo pipefail

# Publish only complete bundles. Stage on the release volume for RENAME_SWAP.
source_app="$1"
release="$2"
name=TinyTerrarium
normal="$release/$name.app"
target="$normal"
live="$(ps -Aww -o comm=)"
is_running() { grep -Fxq "$1/Contents/MacOS/$name" <<<"$live"; }
is_ours() {
  [[ -d "$1" && ! -L "$1" ]] &&
    [[ "$(plutil -extract CFBundleIdentifier raw "$1/Contents/Info.plist" 2>/dev/null)" == com.asura.tiny-terrarium ]]
}

codesign --verify --deep --strict "$source_app"
is_ours "$source_app" || exit 1
mkdir -p "$release"
for old in "$release/$name"-*.app; do
  if is_ours "$old" && is_running "$old"; then
    target="$old"
    break
  fi
done
if [[ -e "$target" || -L "$target" ]] && ! is_ours "$target"; then
  echo "Unrecognized release path, left untouched: $target" >&2
  exit 1
fi

stage="$(mktemp -d "$release/.build.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
candidate="$stage/$name.app"
ditto "$source_app" "$candidate"
if is_running "$target"; then
  # WebKit loads the workshop lazily, using the hashed URLs of the running page.
  assets=Contents/Resources/web/assets
  for file in "$target/$assets/"*.js "$target/$assets/"*.css; do
    if [[ -f "$file" && ! -L "$file" && ! -e "$candidate/$assets/${file##*/}" ]]; then
      cp "$file" "$candidate/$assets/"
    fi
  done
  codesign --force --deep --sign - "$candidate"
fi
codesign --verify --deep --strict "$candidate"

# FileManager.trashItem is available even on macOS versions without /usr/bin/trash.
cat > "$stage/publish.swift" <<'SWIFT'
import Darwin
import Foundation

let args = CommandLine.arguments
let fm = FileManager.default
if fm.fileExists(atPath: args[2]) {
    guard renamex_np(args[1], args[2], UInt32(RENAME_SWAP)) == 0 else {
        perror("Could not replace application")
        exit(1)
    }
    try fm.trashItem(at: URL(fileURLWithPath: args[1]), resultingItemURL: nil)
} else {
    try fm.moveItem(atPath: args[1], toPath: args[2])
}
for old in args.dropFirst(3) {
    try fm.trashItem(at: URL(fileURLWithPath: old), resultingItemURL: nil)
}
SWIFT
set -- "$candidate" "$target"
for old in "$normal" "$release/$name"-*.app; do
  if [[ "$old" != "$target" ]] && is_ours "$old" && ! is_running "$old"; then
    set -- "$@" "$old"
  fi
done
swift "$stage/publish.swift" "$@"
echo "==> Done! App built at: $target"
