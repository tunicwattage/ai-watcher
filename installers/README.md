# Local installer builds

End users do not need to install Node. Each installer includes the CLI, dashboard, dependency, runtime and licenses. Supported builds target Windows x64, Debian-compatible Linux amd64 and macOS arm64 or x64. Linux needs glibc 2.28+ and compatible system libraries. Optional OS helpers are listed in the main README.

Maintainers need Node.js 22+ to build. Build from a trusted checkout with `npm ci --ignore-scripts`. All commands run from the repository root and write into `dist/`. Nothing is published. Builds use curl to fetch the official Node v24.24.0 archives and verify the pinned SHA-256 digests in runtime.sha256 before extracting the executable and license. For offline packaging after npm ci, set AI_WATCHER_RUNTIME_DIR to a trusted directory containing the named archives. Unix packages require tar with xz support and Windows packaging needs unzip. Rebuild to apply Node security updates.

| Target | Command | Build prerequisite |
| --- | --- | --- |
| Debian / Ubuntu | `node scripts/package.mjs linux` | dpkg-deb |
| Windows | `node scripts/package.mjs windows` | NSIS 3.11 makensis with amd64-unicode stubs on Linux |
| macOS per-user ZIP | `node scripts/package.mjs mac` | Unix zip |
| macOS system package | `node scripts/package.mjs pkg` | Apple pkgbuild on macOS |

## Install and remove

* Debian or Ubuntu amd64 users can use `sudo apt install ./dist/ai-watcher-0.5.1.deb`. Run `ai-watcher --help`. Remove with `sudo apt remove ai-watcher`.
* Windows users can run the setup executable as their normal account. In PowerShell use `& "$env:LOCALAPPDATA\Programs\AI Watcher\ai-watcher.cmd" --help`. Remove through Installed Apps. The installer leaves PATH unchanged.
* macOS users can extract the ZIP and run Install.command alongside launcher.sh and its payload. This installs into ~/.local/lib/ai-watcher and installs ~/.local/bin/ai-watcher. Add ~/.local/bin to PATH if needed. Remove the launcher and that application folder to uninstall. The separate pkgbuild target instead installs under /usr/local/bin and /usr/local/lib/ai-watcher. Remove the launcher and that application folder to uninstall the system copy.

Review source and follow your organization's signing requirements. SmartScreen or Gatekeeper may prevent unsigned packages from running. No signing, notarization or automatic updates are included. Keep audit logs outside installation folders.

## Compatibility checks from Linux

Run `node scripts/check-mac-layout.mjs dist/ai-watcher-0.5.1-mac.zip` with unzip available. Run `pwsh -NoProfile -File scripts/check-powershell.ps1` for syntax validation. Both are partial checks. See [preflight evidence](../docs/preflight.md).

## Native acceptance checks

Run `node scripts/check-standalone.mjs PATH_TO_LAUNCHER` with curl available to validate the installed launcher on a PATH without node. The harness itself requires Node and can use the bundled binary.

Run `npm run check:native -- --desktop PATH_TO_INSTALLED_WATCH_MJS` from the checkout on each target OS. The last argument is optional and defaults to the checkout. Use the installed path for release qualification. The interactive command requires a graphical desktop and records success only after operator confirmation. Run the additional checks below before publishing.

1. Run the installed launcher with --help. From the checkout, run `node scripts/check-install.mjs PATH_TO_INSTALLED_WATCH_MJS`. Use the watch.mjs file inside the application folder, e.g. /usr/lib/ai-watcher/watch.mjs on Debian. The test exercises Codex TOML, dashboard startup, blocked CONNECT and audit output from an isolated working directory.
2. Run `node scripts/check-notification.mjs` and confirm one banner. Run `node scripts/check-tcp.mjs` and verify one descendant event. These two checks exercise checkout code.
3. Run the live dashboard example in the main README with a real agent, open the private link and check search, filters, pause and resume. End the session, verify the dashboard disconnects and reopen the audit file with --history.
4. Uninstall, verify the launcher is gone and confirm external audit files remain. Record OS, architecture, Node version and results in ARCHITECTURE.md.

## Signing and verification

Build from a clean checkout. Never commit credentials. The release commands use identities already available to the OS or local keyring. They do not publish a GitHub release. The notarize command sends the signed package to Apple. The timestamp service also requires network access. Signing failures leave no newly published signed output.

| Command | Required environment and result |
| --- | --- |
| `node scripts/sign.mjs windows` | AI_WATCHER_SIGNTOOL set to the absolute Windows SDK signtool.exe path, AI_WATCHER_CERT_THUMBPRINT for the current user's certificate and AI_WATCHER_TIMESTAMP_URL for the HTTPS timestamp authority. Signs and verifies a separate Authenticode executable. |
| `node scripts/sign.mjs mac` | macOS productsign, pkgutil and AI_WATCHER_INSTALLER_IDENTITY naming a Developer ID Installer certificate. Run against the pkgbuild output. Use the complete Developer ID Installer name with team ID. Check the nested runtime signatures before signing. |
| `node scripts/sign.mjs notarize` | Explicitly uploads the signed pkg to Apple. Only run with release-owner permission. Set AI_WATCHER_NOTARY_PROFILE to the local notarytool Keychain profile and retain AI_WATCHER_INSTALLER_IDENTITY. Waits for Accepted, staples, validates and runs spctl before producing a separate notarized pkg. |
| `node scripts/sign.mjs linux` | GnuPG with AI_WATCHER_GPG_ID set to a trusted signing key fingerprint. Creates and verifies a detached .deb.asc signature. |
| `node scripts/sign.mjs development` | Linux, OpenSSL and osslsigncode after building linux, windows and mac. Creates a new dist/development-VERSION directory and refuses to overwrite it. Test signatures are self-signed and have no publisher trust. |

The development bundle includes the test executable, Debian package, Mac ZIP, public key, certificate, checksums and detached signatures. After extraction run `sha256sum -c SHA256SUMS` and, for each file, `openssl dgst -sha256 -verify public.pem -signature FILE.sig FILE`. This verifies consistency only. Do not trust a key solely because it accompanies the artifact.
