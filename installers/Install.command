#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64|Darwin-x86_64) ;;
  *) echo 'Requires macOS on Apple silicon or Intel.' >&2; exit 1 ;;
esac
base="$HOME/.local"
app="$base/lib/ai-watcher"
launcher="$base/bin/ai-watcher"
mkdir -p "$base/lib" "$base/bin"
if [ -e "$launcher" ] || [ -L "$launcher" ] || [ -e "$app" ] || [ -L "$app" ]; then
  echo "Existing installation or path conflict. Check $launcher and $app."
  exit 1
fi
cp -R payload "$app"
cp launcher.sh "$launcher"
chmod 755 "$app/node-darwin-arm64" "$app/node-darwin-x64" "$launcher"
"$launcher" --help
echo "Installed at $launcher. Add $base/bin to your shell PATH."
