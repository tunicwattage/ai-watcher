#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  echo 'Install Node.js 22 or newer before installing AI Watcher.'
  exit 1
fi
base="$HOME/.local"
app="$base/lib/ai-watcher"
launcher="$base/bin/ai-watcher"
mkdir -p "$base/lib" "$base/bin"
if [ -e "$launcher" ] || [ -L "$launcher" ] || [ -e "$app" ] || [ -L "$app" ]; then
  echo "Existing installation or path conflict. Check $launcher and $app."
  exit 1
fi
cp -R payload "$app"
chmod 755 "$app/watch.mjs"
ln -s ../lib/ai-watcher/watch.mjs "$launcher"
"$launcher" --help
echo "Installed at $launcher. Add $base/bin to your shell PATH."
