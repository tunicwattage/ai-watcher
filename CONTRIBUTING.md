# Contributing to AI Watcher

Use Node.js 22 or later and a clean checkout. Run `npm ci --ignore-scripts`, then `npm test`. No GitHub Actions are required. Keep changes in focused commits and include a regression test for policy, proxy or privacy changes.

## Test locally

* `npm run check:native` runs the test suite, CLI smoke test and a live loopback descendant TCP check. The socket test needs the OS utilities listed in the README.
* `npm run check:native -- --desktop` adds visual checks for notifications and the tray. Confirm only what you observe. To check an installation, append its absolute watch.mjs path. The suite, notification and TCP checks run from the checkout. The CLI and tray checks use that entry point.
* `node scripts/check-codex.mjs` is optional and uses a real Codex CLI with a local test endpoint. Read the network caveat in the README first.

Use reserved example domains, temporary policy files and local fixtures. Never commit real profiles, links containing dashboard tokens, secrets or network logs. Keep test output out of public reports until you have redacted local paths and identifiers.

## Reporting and review

For a bug, include OS, architecture, Node version, exact reproduction with fake data, expected behavior and actual behavior. For a change, explain its effect on permissions, metadata retention and compatibility. Identify the platforms actually tested and distinguish mock results from native runs. For security concerns, follow [SECURITY.md](SECURITY.md).

Contributions are licensed under [Apache-2.0](LICENSE). Preserve third-party notices. See [RELEASE.md](RELEASE.md) for the manual release procedure.
