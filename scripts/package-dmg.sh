#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_BUNDLE="$ROOT_DIR/release/TinyTerrarium.app"
VERSION="$(node -p "require('$ROOT_DIR/package.json').version")"
DMG_NAME="TinyTerrarium-v${VERSION}-macOS-Universal.dmg"
DMG_OUT="$ROOT_DIR/release/${DMG_NAME}"

if [[ "${1:-}" == "--rebuild" || ! -d "$APP_BUNDLE" ]]; then
  bash "$ROOT_DIR/scripts/build-mac-app.sh"
fi

# A wallpaper launched from a versioned path keeps that path until it quits.
if [[ ! -d "$APP_BUNDLE" ]]; then
  for build in "$ROOT_DIR"/release/TinyTerrarium-*.app; do
    [[ -d "$build" && ! -L "$build" ]] || continue
    if [[ "$(plutil -extract CFBundleIdentifier raw "$build/Contents/Info.plist" 2>/dev/null)" == com.asura.tiny-terrarium ]]; then
      APP_BUNDLE="$build"
      break
    fi
  done
fi

echo "==> Verifying app bundle signature & architectures..."
codesign --verify --deep --strict "$APP_BUNDLE"
file "$APP_BUNDLE/Contents/MacOS/TinyTerrarium"

STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/terrarium-dmg.XXXXXX")"
trap 'rm -rf "$STAGE_DIR"' EXIT

# Preserve bundle permissions, symlinks, and extended attributes cleanly
ditto "$APP_BUNDLE" "$STAGE_DIR/TinyTerrarium.app"
if [[ -f "$STAGE_DIR/TinyTerrarium.app/Contents/Resources/live-assets.json" ]]; then
  node "$ROOT_DIR/scripts/live-assets.mjs" "$STAGE_DIR/TinyTerrarium.app"
  codesign --force --deep --sign - "$STAGE_DIR/TinyTerrarium.app"
  codesign --verify --deep --strict "$STAGE_DIR/TinyTerrarium.app"
fi
ln -s /Applications "$STAGE_DIR/Applications"

cat > "$STAGE_DIR/首次安装与打开说明.txt" << 'EOF'
微境生态缸 · Tiny Terrarium
适用于 macOS 13 或更高版本，支持 Apple 芯片和 Intel 芯片的 Mac。

安装
1. 如果已运行旧版，请先从菜单栏选择“保存并退出微境”。
2. 把 TinyTerrarium.app 拖入 Applications（应用程序）文件夹。
3. 从“应用程序”打开 TinyTerrarium。壁纸会出现在桌面上，菜单栏会出现叶子图标。

首次打开
此分享版仅在本地签名，未经 Apple 公证。如果 macOS 提示无法验证开发者，请先向发送者确认文件来源。只有在确认来源可信且文件完整后，才可以在尝试打开后前往“系统设置”里的“隐私与安全性”，查看是否有“仍要打开”选项。

如果系统提示应用已损坏或会危害电脑，请停止安装，联系发送者核对文件。
Apple 官方说明 https://support.apple.com/zh-cn/102445

使用
• 按 Option + Shift + T 进入互动模式。也可以点菜单栏的叶子图标，选择“进入互动模式”。
• 按 Esc 关闭当前面板，回到场景后再按一次就能返回壁纸模式。
• 进度保存在这台 Mac 上。退出时请选择“保存并退出微境”。
EOF

echo "==> Creating compressed DMG at $DMG_OUT ..."
rm -f "$DMG_OUT"
hdiutil create \
  -volname "微境生态缸 Tiny Terrarium" \
  -srcfolder "$STAGE_DIR" \
  -ov \
  -format UDZO \
  -imagekey zlib-level=9 \
  "$DMG_OUT"

echo "==> Verifying DMG integrity..."
hdiutil verify "$DMG_OUT"
ls -lh "$DMG_OUT"
echo "==> Done! Ready to share: $DMG_OUT"
