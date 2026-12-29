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
ln -s /Applications "$STAGE_DIR/Applications"

cat > "$STAGE_DIR/首次安装与打开说明.txt" << 'EOF'
微境生态缸 · Tiny Terrarium (macOS Universal)
================================================
兼容芯片：Apple Silicon (M1/M2/M3/M4) & Intel Mac
系统要求：macOS 13.0 及以上

【安装步骤】
1. 将「TinyTerrarium.app」拖入右侧的「Applications（应用程序）」文件夹。
2. 前往「应用程序」文件夹双击打开「TinyTerrarium」。

【如果首次打开提示“已损坏”或“无法验证开发者”】
因为本应用为个人独立制作、未购买 Apple 年度公证签名，
macOS 对通过网络/聊天软件下载的应用会自动添加隔离标记。

只需打开系统自带的「终端（Terminal）」，复制粘贴下面这一行按回车即可永久解除拦截并启动：

xattr -cr /Applications/TinyTerrarium.app && open /Applications/TinyTerrarium.app

【使用小贴士】
• 默认以动态桌面壁纸运行，顶部菜单栏会出现一片小叶子图标 🌿。
• 按快捷键 Option + Shift + T（或点菜单栏「进入互动模式」）可随时放大互动、巡游群岛、切换五大部落与晨昏光影。
• 按 Esc 可随时退回桌面壁纸模式。
• 存档自动保存在本机，关闭电脑不会丢失进度。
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
