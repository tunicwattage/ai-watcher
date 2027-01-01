# Local installer builds

These unsigned packages include the CLI, dashboard, dependency and licenses. Install Node.js 22+ first. Build from a trusted checkout with `npm ci --ignore-scripts`. All commands run from the repository root and write into `dist/`. Nothing is published.

| Target | Command | Build prerequisite |
| --- | --- | --- |
| Debian / Ubuntu | `node scripts/package.mjs linux` | dpkg-deb |
| Windows | `node scripts/package.mjs windows` | NSIS 3 makensis on Linux |
| macOS per-user ZIP | `node scripts/package.mjs mac` | Unix zip |
| macOS system package | `node scripts/package.mjs pkg` | Apple pkgbuild on macOS |

## Install and remove

* Debian or Ubuntu with a packaged nodejs 22+ dependency can use `sudo apt install ./dist/ai-watcher-0.2.0.deb`. Run `ai-watcher --help`. Remove with `sudo apt remove ai-watcher`.
* Windows users can run the setup executable as their normal account. In PowerShell use `& "$env:LOCALAPPDATA\Programs\AI Watcher\ai-watcher.cmd" --help`. Remove through Installed Apps. The installer leaves PATH unchanged.
* macOS users can extract the ZIP and run Install.command alongside its payload. This installs into ~/.local/lib/ai-watcher and links ~/.local/bin/ai-watcher. Add ~/.local/bin to PATH if needed. Remove the link and that application folder to uninstall. The separate pkgbuild target instead installs under /usr/local/bin and /usr/local/lib/ai-watcher. Remove the launcher and that application folder to uninstall the system copy.

Review source and follow your organization's signing requirements. SmartScreen or Gatekeeper may prevent unsigned packages from running. No signing, notarization or automatic updates are included. Keep audit logs outside installation folders.

## Native acceptance checks

1. Run the installed launcher with --help. From the checkout, run `node scripts/check-install.mjs PATH_TO_INSTALLED_WATCH_MJS`. Use the watch.mjs file inside the application folder, e.g. /usr/lib/ai-watcher/watch.mjs on Debian. The test exercises Codex TOML, dashboard startup, blocked CONNECT and audit output from an isolated working directory.
2. Run `node scripts/check-notification.mjs` and confirm one banner. Run `node scripts/check-tcp.mjs` and verify one descendant event. These two checks exercise checkout code.
3. Run the live dashboard example in the main README with a real agent, open the private link and check search, filters, pause and resume. End the session, verify the dashboard disconnects and reopen the audit file with --history.
4. Uninstall, verify the launcher is gone and confirm external audit files remain. Record OS, architecture, Node version and results in ARCHITECTURE.md.
