#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.local/node/bin:$PATH"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Folio"
BUNDLE_DIR="$ROOT_DIR/dist/${APP_NAME}.app"
CONTENTS_DIR="$BUNDLE_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

echo "1. Building Folio unified Supabase SPA..."
cd "$ROOT_DIR"
npx vite build --config vite.config.spa.ts

echo "2. Preparing .app bundle at $BUNDLE_DIR..."
rm -rf "$BUNDLE_DIR"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR/www"

cp "$ROOT_DIR/macos/Info.plist" "$CONTENTS_DIR/Info.plist"
cp "$ROOT_DIR/macos/AppIcon.icns" "$RESOURCES_DIR/AppIcon.icns"
cp -R "$ROOT_DIR/dist-spa/." "$RESOURCES_DIR/www/"

echo "3. Compiling native macOS Swift binary (arm64)..."
swiftc -O -target arm64-apple-macosx13.0 \
  -framework Cocoa -framework WebKit -framework UserNotifications \
  "$ROOT_DIR/macos/main.swift" \
  -o "$MACOS_DIR/Folio"

echo "4. Ad-hoc signing .app bundle..."
codesign --force --deep --sign - "$BUNDLE_DIR" || true

echo "Done! Built: $BUNDLE_DIR"
