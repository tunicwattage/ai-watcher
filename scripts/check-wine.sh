#!/bin/sh
# Use only a dedicated test prefix with a working x64 Wine installation.
set -eu
: "${WINEPREFIX:?Specify an initialized disposable WINEPREFIX}"
: "${1:?Pass a trusted Windows installer}"
wine=${WINELOADER:-wine}
base="$WINEPREFIX/drive_c"
test -d "$base/windows/system32"
user=${AW_WINE_USER:-$(id -un)}
app="$base/users/$user/AppData/Local/Programs/AI Watcher"
if [ -e "$app" ]; then echo 'Use a clean test prefix.' >&2; exit 1; fi
work=$(mktemp -d "$base/aw-check-XXXXXX")
echo "Test records in $work. They may include temporary dashboard links."
cp "$1" "$work/setup.exe"
timeout 60 "$wine" "$work/setup.exe" /S </dev/null >"$work/install.log" 2>&1
test -s "$app/node.exe"
cp watcher.test.mjs "$app/test-source.mjs"
cd "$app"
timeout 20 "$wine" cmd /c ai-watcher.cmd --help </dev/null >"$work/help.log" 2>&1
grep -q 'Usage:' "$work/help.log"
timeout 90 "$wine" node.exe --test --test-isolation=none test-source.mjs </dev/null >"$work/results.log" 2>"$work/diagnostics.log"
tail -8 "$work/results.log"
mv test-source.mjs "$work/"
echo 'retain' >untouched.txt
timeout 30 "$wine" Uninstall.exe /S </dev/null >"$work/remove.log" 2>&1
cd "$base"
sleep 3
test ! -e "$app/node.exe"
test ! -e "$app/ai-watcher.cmd"
grep -q '^retain$' "$app/untouched.txt"
mv "$app/untouched.txt" "$work/"
rmdir "$app"
echo 'Wine install, launch, Windows Node suite, removal and unrelated-file preservation passed.'
