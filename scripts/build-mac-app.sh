#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="TinyTerrarium"
APP_BUNDLE="$ROOT_DIR/release/${APP_NAME}.app"
CONTENTS_DIR="$APP_BUNDLE/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

echo "==> 1. Building web bundle..."
cd "$ROOT_DIR"
pnpm build

echo "==> 2. Assembling ${APP_NAME}.app bundle..."
rm -rf "$APP_BUNDLE"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR/web"
cp -R "$ROOT_DIR/dist/." "$RESOURCES_DIR/web/"

cat > "$CONTENTS_DIR/Info.plist" << 'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>zh_CN</string>
    <key>CFBundleDisplayName</key>
    <string>微境生态缸</string>
    <key>CFBundleExecutable</key>
    <string>TinyTerrarium</string>
    <key>CFBundleIdentifier</key>
    <string>com.asura.tiny-terrarium</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>TinyTerrarium</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>1.0.0</string>
    <key>CFBundleVersion</key>
    <string>1</string>
    <key>LSMinimumSystemVersion</key>
    <string>13.0</string>
    <key>LSUIElement</key>
    <true/>
    <key>NSHighResolutionCapable</key>
    <true/>
</dict>
</plist>
EOF

echo "==> 3. Compiling native macOS Swift wallpaper shell..."
swiftc -O \
  -framework AppKit \
  -framework WebKit \
  -framework Carbon \
  -framework IOKit \
  -framework ServiceManagement \
  "$ROOT_DIR/macos/TinyTerrariumApp.swift" \
  -o "$MACOS_DIR/$APP_NAME"

echo "==> 4. Ad-hoc signing ${APP_NAME}.app..."
codesign --force --deep --sign - "$APP_BUNDLE" >/dev/null 2>&1 || true

echo "==> Done! App built at: $APP_BUNDLE"
