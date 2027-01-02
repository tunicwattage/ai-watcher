# Security notes for the source beta

This is a maintainer review of the watcher, dashboard, policy readers, logging and build scripts. It is not an independent audit. Use on a trusted, single-user computer with trusted policies, system utilities and installation directories.

## Behavioral review on main

Baselines include blocked attempts and cannot grant privileges. Agent labels and local records may be incomplete or manipulated. Summaries can disclose prior destinations even when the event list is filtered. Protect report files and notification history. See [baseline limits](docs/behavior.md#interpret-the-limits).

## Beta 2 background jobs and retention

The [beta 2 review](docs/beta-2-review.md) covers recovery fixes and outstanding validation. Protect the executable checkout used by scheduled jobs. Journal limits exclude saved reports, health timestamps and exports. Use a private folder and review retained files after removing jobs. Health tracks scan completion and cannot establish full traffic coverage.

## Controls reviewed

* The listener uses IPv4 loopback. Proxy decisions occur before forwarding. Tests cover HTTP and CONNECT denial without routing, parent rejection without a direct retry, and isolation of upstream credentials from origin headers.
* The dashboard uses an ephemeral loopback port, random bearer secret, Host checks, same-origin checks for edits, and a script hash in Content Security Policy. Read-only and history sessions refuse writes. The UI inserts event values as text. Open the dashboard only in a trusted browser. Keep the private link out of shared terminal logs, screenshots and support bundles.
* The owner must explicitly select --manage. With --profile this grants persistent editing capability to holders of the dashboard token. Protect local profiles, their parent directories, dashboard links and exported files. The tray helper receives the private URL in its environment and hands it to your default browser. Do not enable it on shared desktops. Confirmations affect future requests across all ports for one hostname. Session overrides cannot supersede explicit imported Codex denies. The watcher never rewrites tool configuration. Exported JSON is sensitive and must be reviewed before reuse, especially across different base policies.
* Limits include 512 edits, 1 KiB edit requests, 100,000 retained events, 64 MiB total regular history input and 8,192 characters per history line. A malformed record is skipped. Disk write failures are reported and monitoring continues. A fresh process cannot resume an existing audit file.
* Linux tests covered the real Codex CLI against a local model fixture, native TCP sampling, a Dunst notification, Chromium approval, retry, export and reset, and packaged CLI checks. npm audit --omit=dev reported no known advisories for the locked dependency at review time. Repeat before releasing.
* Development signing uses a temporary key and a self-signed test certificate. The private key is removed on normal completion. Development signatures only check consistency against that test key. They do not establish publisher identity. Never add the test certificate to a system trust store.

## Additional controls in 0.5.0

The --ask dashboard secret permits single-transaction approvals even without --manage. Never share it. A malicious or unrelated local client can generate convincing prompts or consume pending slots. Deny unfamiliar destinations. Approval only governs proxy forwarding. The device modes inspect established sockets passively and cannot enforce policy. Avoid collecting unrelated process metadata without consent. Risk scores are heuristic and rely on visibility, time windows and policy accuracy.

Bundled runtimes must be updated by rebuilding. Verify archive pins against official release metadata before each release. The installed private Node binary is a general-purpose interpreter. Do not grant it elevation or broad executable allowlist exceptions.

## Remaining risks and release gates

1. The proxy requires an ephemeral Basic password when using --ask, a credentialed parent or --proxy-auth. The child receives credentials through the proxy URL. Children, descendants and other processes able to read that environment may reuse them. Ordinary observation and blocking without these options still allow other local clients. Use a trusted single-user machine. See the [pre-publication review](docs/preflight.md).
2. An agent can ignore proxy settings. Approved tunnels, remote browsing, DNS changes and short-lived direct traffic can hide activity. IP samples can include inbound connections. Enforce strict egress with a separately managed sandbox or firewall. A label or PID is not proof of identity.
3. Same-user agents can potentially access terminal output, browser data, policies or log files. A dashboard secret grants the permissions of its session. Avoid --manage with untrusted agents or shared terminals. Keep history and exported rules in a private directory. Logs are neither encrypted nor tamper-evident.
4. Local traffic can consume CPU, sockets and disk. Rotation is opt-in. Dashboard searches scan retained events. Test load, file permissions and disk limits for the intended deployment.
5. Native Windows and macOS validation, publisher signing and macOS notarization remain binary release gates. Check uninstall behavior, helper permissions, packaged dependencies and signing timestamps on each target.

Use GitHub’s private “Report a vulnerability” option if available. Otherwise request a private contact from the owner without posting vulnerability details. Omit secrets, private links, credentials, prompts and raw logs.
