#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.local/node/bin:$PATH"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Atelier Agency OS"
BUNDLE_DIR="$ROOT_DIR/dist/${APP_NAME}.app"
CONTENTS_DIR="$BUNDLE_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

echo "1. Building Next.js standalone production server..."
cd "$ROOT_DIR"
npm run build

echo "2. Preparing .app bundle structure at $BUNDLE_DIR..."
rm -rf "$BUNDLE_DIR"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR/server"

cp "$ROOT_DIR/macos/Info.plist" "$CONTENTS_DIR/Info.plist"

echo "3. Compiling native macOS Swift binary (arm64)..."
swiftc -O -target arm64-apple-macosx13.0 \
  -framework Cocoa -framework WebKit -framework Network \
  "$ROOT_DIR/macos/main.swift" \
  -o "$MACOS_DIR/AtelierAgencyOS"

echo "4. Bundling Node.js runtime & Next.js standalone server..."
cp "$HOME/.local/node/bin/node" "$RESOURCES_DIR/node"
chmod +x "$RESOURCES_DIR/node"

cp -R "$ROOT_DIR/.next/standalone/." "$RESOURCES_DIR/server/"
mkdir -p "$RESOURCES_DIR/server/.next"
cp -R "$ROOT_DIR/.next/static" "$RESOURCES_DIR/server/.next/static"
if [ -d "$ROOT_DIR/public" ]; then
  cp -R "$ROOT_DIR/public" "$RESOURCES_DIR/server/public"
fi

echo "5. Ad-hoc signing .app bundle..."
codesign --force --deep --sign - "$BUNDLE_DIR" || true

echo "Done! Built: $BUNDLE_DIR"
