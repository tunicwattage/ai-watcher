#!/bin/sh
set -eu
app="$(dirname "$0")/../lib/ai-watcher"
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) runtime=node-darwin-arm64 ;;
  Darwin-x86_64) runtime=node-darwin-x64 ;;
  Linux-x86_64) runtime=node-linux-x64 ;;
  *) echo 'Unsupported architecture' >&2; exit 1 ;;
esac
exec "$app/$runtime" "$app/watch.mjs" "$@"
