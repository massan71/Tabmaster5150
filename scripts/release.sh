#!/usr/bin/env bash
# Builds the native TabMaster5150 app for macOS (Swift, universal: Apple Silicon + Intel), publishes a GitHub release and
# updates the Homebrew cask in massan71/homebrew-tap.
#
# Usage (on the Mac, from the repository root):  ./scripts/release.sh
# Needs: Xcode command line tools (swiftc), node/npm, gh (logged in), git. The tap is looked for in ../homebrew-tap,
# then ~/homebrew-tap (override with TAP_DIR=/path).
set -euo pipefail

cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
TAG="v$VERSION"
ZIP="TabMaster5150-$VERSION.zip"
APP="macos/build/TabMaster5150.app"
REPO="massan71/Tabmaster5150"

TAP_DIR=${TAP_DIR:-}
if [[ -z "$TAP_DIR" ]]; then
  for d in ../homebrew-tap "$HOME/homebrew-tap"; do [[ -d "$d/Casks" ]] && TAP_DIR=$d && break; done
fi
[[ -n "$TAP_DIR" ]] || { echo "homebrew-tap non trovato: imposta TAP_DIR"; exit 1; }

if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  echo "La release $TAG esiste già: aumenta \"version\" in package.json."; exit 1
fi
[[ -z "$(git status --porcelain)" ]] || { echo "Ci sono modifiche non salvate in git: fai prima un commit."; exit 1; }

echo "==> Test"
npm ci
npm test

echo "==> Build $VERSION"
rm -rf dist && mkdir -p dist
# Universal binary, ad-hoc signed (no Apple Developer ID): the cask re-signs it
# locally and removes the quarantine flag.
macos/build.sh
# Verify and zip a copy outside the repo: in a synced folder (iCloud Documents)
# macOS re-adds Finder info to the bundle, which codesign --verify rejects.
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
ditto --norsrc --noextattr "$APP" "$STAGE/TabMaster5150.app"
xattr -cr "$STAGE/TabMaster5150.app"
codesign --verify --deep --strict "$STAGE/TabMaster5150.app"
ditto -c -k --norsrc --noextattr --keepParent "$STAGE/TabMaster5150.app" "dist/$ZIP"
SHA=$(shasum -a 256 "dist/$ZIP" | cut -d' ' -f1)

echo "==> Release $TAG"
git tag -a "$TAG" -m "TabMaster5150 $VERSION" 2>/dev/null || true
git push origin HEAD "$TAG"
gh release create "$TAG" "dist/$ZIP" --repo "$REPO" --title "TabMaster5150 $VERSION" --notes "Installazione: \`brew install --cask massan71/tap/tabmaster5150\`

TabMaster5150 è un tributo a Eddie Van Halen e non è affiliato, sponsorizzato o approvato da Fender, EVH o dagli eredi di Eddie Van Halen."

echo "==> Cask"
mkdir -p "$TAP_DIR/Casks"
sed -e "s/@VERSION@/$VERSION/" -e "s/@SHA256@/$SHA/" packaging/tabmaster5150.rb.in > "$TAP_DIR/Casks/tabmaster5150.rb"
(
  cd "$TAP_DIR"
  git pull --ff-only
  if ! grep -q "## TabMaster5150" README.md; then
    cat >> README.md <<'MD'

## TabMaster5150

[TabMaster5150](https://github.com/massan71/Tabmaster5150) reads guitar tabs and sheet music: Guitar Pro 3-8, MusicXML, MIDI, ASCII tabs, ChordPro and PDF, with playback, track mixer, a theory panel in Italian and English notation, tuner, practice tools, setlists and stage mode. Native macOS app (Apple silicon and Intel, macOS 14 Sonoma or later). A tribute to Eddie Van Halen, not affiliated with Fender or EVH.

```bash
brew install --cask massan71/tap/tabmaster5150
```

Update with `brew upgrade --cask tabmaster5150`, remove with `brew uninstall --cask tabmaster5150` (`--zap` also removes the library, practice diary and settings; a saved Claude API key stays in the login Keychain under "TabMaster5150").

TabMaster5150 has no Apple Developer ID and is not notarized; the cask signs it locally (ad-hoc) after installing and removes the quarantine flag.

## Releasing a new TabMaster5150 version

`scripts/release.sh` in the Tabmaster5150 repository builds and ad-hoc signs the app, publishes the GitHub release and updates `Casks/tabmaster5150.rb` here, as long as this repository is checked out next to it or in `~/homebrew-tap`.
MD
  fi
  git add Casks/tabmaster5150.rb README.md
  git commit -m "Update TabMaster5150 to $VERSION"
  git push
)
echo "Fatto: brew update && brew upgrade --cask tabmaster5150  (prima volta: brew install --cask massan71/tap/tabmaster5150)"
