#!/usr/bin/env bash
# Builds the native macOS app: macos/build/TabMaster5150.app (universal, ad-hoc signed).
# Needs Xcode command line tools and Node.js (for the shared web UI).
# Usage: macos/build.sh [--arm64-only] [--no-sign]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/macos/build"
APP="$OUT/TabMaster5150.app"
ARCHS=(arm64 x86_64)
SIGN=1
for a in "$@"; do
  case "$a" in
    --arm64-only) ARCHS=(arm64) ;;
    --no-sign) SIGN=0 ;;
  esac
done
VERSION=$(node -p "require('$ROOT/package.json').version")
BUILD=$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null || echo 1)

cd "$ROOT"
[[ -f node_modules/generaluser/GeneralUser.sf2 ]] || npm ci

echo "==> Web UI"
rm -rf "$OUT"
WEB="$APP/Contents/Resources/web"
mkdir -p "$WEB/vendor/alphatab"
for f in index.html app.js style.css theory.js chordpro.js fretboard.js tools.js tuner.js practice.js i18n.js i18n-en.json native-bridge.js icon.png; do
  [[ -f "src/renderer/$f" ]] && cp "src/renderer/$f" "$WEB/"
done
cp src/shared/prompts.json "$WEB/"
npx esbuild src/shared/web-entry.js --bundle --format=iife --platform=browser --target=safari17 --outfile="$WEB/vendor/tm-core.js" --log-level=warning
AT=node_modules/@coderline/alphatab/dist
cp "$AT/alphaTab.mjs" "$AT/alphaTab.core.mjs" "$AT/alphaTab.worker.mjs" "$AT/alphaTab.worklet.mjs" "$WEB/vendor/alphatab/"
cp -R "$AT/font" "$WEB/vendor/alphatab/"
# Realistic instruments: GeneralUser GS soundfont (replaces the tiny Sonivox bank)
mkdir -p "$WEB/vendor/soundfont"
cp node_modules/generaluser/GeneralUser.sf2 "$WEB/vendor/soundfont/"
cp node_modules/generaluser/LICENSE.txt "$WEB/vendor/soundfont/LICENSE-GeneralUser.txt"
# Load the bridge before the app
perl -0pi -e 's#<script type="module" src="app.js"></script>#<script src="vendor/tm-core.js"></script>\n<script src="native-bridge.js"></script>\n<script type="module" src="app.js"></script>#' "$WEB/index.html"

echo "==> Swift (${ARCHS[*]})"
SDK=$(xcrun --sdk macosx --show-sdk-path)
BINS=()
for arch in "${ARCHS[@]}"; do
  mkdir -p "$OUT/obj-$arch"
  xcrun swiftc -O -swift-version 5 -sdk "$SDK" -target "$arch-apple-macos14.0" \
    -module-name TabMaster5150 -o "$OUT/obj-$arch/TabMaster5150" macos/Sources/*.swift
  BINS+=("$OUT/obj-$arch/TabMaster5150")
done
mkdir -p "$APP/Contents/MacOS"
lipo -create "${BINS[@]}" -output "$APP/Contents/MacOS/TabMaster5150"
rm -rf "$OUT"/obj-*

echo "==> Bundle"
sed -e "s/@VERSION@/$VERSION/" -e "s/@BUILD@/$BUILD/" macos/Info.plist.in > "$APP/Contents/Info.plist"
cp build/icon.icns "$APP/Contents/Resources/AppIcon.icns"
printf 'APPL????' > "$APP/Contents/PkgInfo"

if [[ $SIGN == 1 ]]; then
  echo "==> Ad-hoc signature"
  xattr -cr "$APP"
  codesign --force --deep --sign - "$APP"
  xattr -cr "$APP"  # synced folders (iCloud) may re-add Finder info
  codesign --verify --deep --strict "$APP"
fi
echo "Ready: $APP"
