# Manual release checklist

0.6.0-beta.2 is a source-only prerelease. Keep npm private and defer all binary distribution. See the [beta notes](docs/launch.md). No public release or tag is implied by this document. The repository uses local checks and direct Git commits.

| Target | Evidence available | Outstanding checks |
| --- | --- | --- |
| Linux x64 | Node 24, Chromium history filters, Xvfb with GTK 3 and Trayer, Dunst, CLI and TCP sampling | Debian install with standard ownership and packaged runtime, publisher signature |
| Windows | Wine x64 installer, CLI, tests and removal, PowerShell syntax checks | Native Windows 10/11 install, tray, notification, TCP, uninstall and trusted Authenticode verification |
| macOS | Mach-O and license checks, JXA syntax, simulated dual-architecture launcher and portable ZIP | Native Apple silicon and Intel runs, menu permissions, TCP, pkgbuild, signing, notarization and uninstall |

See the [beta 2 review](docs/beta-2-review.md) for current findings and the [earlier packaging review](docs/preflight.md) for binary limitations.

## Before each source release

1. Confirm the owner wants to publish the repository and review its entire history, author metadata, screenshots, fixtures and license grant. Scan all refs for credentials and private files. A limited pattern scan cannot establish absence of secrets. Establish a private security contact before public issue intake.
2. Use a clean checkout of the proposed commit. Run npm ci --ignore-scripts, npm audit --omit=dev, npm test and git diff --check. Review dependency changes and verify the packaged smol-toml BSD license. Confirm no credentials, profiles, audit files or signing material are staged.
3. Extract a Git archive of the reviewed commit into an empty directory. Repeat the clean install and tests. Run `npm run demo` and verify 120 total and 10 blocked events. Inspect archive contents for private data and generated binaries. Record its SHA-256 digest.
4. After owner approval of visibility and history, tag the reviewed commit and publish the source beta with its digest and known limitations. Verify private vulnerability reporting before inviting feedback.

## Additional gates for future installers

1. Follow [installer instructions](installers/README.md). On each native target record the exact Git SHA, OS build, CPU, Node version, package digest and installed entry point. Run the [native checks](CONTRIBUTING.md) including --desktop. Record failures and skipped checks explicitly. Verify uninstall leaves external profile and audit files intact.
2. Create a test profile, edit and restart it. Confirm an agent mismatch fails, blocked requests do not reach the origin, a failed upstream never falls back to direct access, and a new imported deny cannot be overridden. Inspect a multi-agent history with a gap and test filters, tray hide, browser disconnect and denied notification permissions.
3. Review [SECURITY.md](SECURITY.md) and the [changelog](CHANGELOG.md). Use trusted publisher identities to sign the final artifacts. Verify platform signatures, timestamps and macOS notarization on clean machines. Compute checksums after signing. Do not distribute test keys as trust anchors.
4. With explicit release authorization, tag the reviewed commit and publish only verified artifacts, checksums, verification instructions and known limitations. Keep the prior verified build for rollback. Do not publish the npm package by default.
