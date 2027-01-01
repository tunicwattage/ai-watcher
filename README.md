# AI Watcher

Get a terminal warning when a command requests a destination outside your approved domains. AI Watcher runs a temporary local HTTP proxy and launches the agent with proxy settings. Traffic continues after a warning.

**Early MVP.** Only clients that use the proxy are visible. Silence cannot establish that an agent stayed in scope. A warning records an attempt, even if DNS, TLS or the connection fails.

## Try it

Use Node.js 22 or newer (24.5+ recommended for Node clients with environment proxy support). Run npm ci once to install the TOML parser. Run from the checkout on a machine without an existing upstream proxy.

```sh
npm ci
node --test
node watch.mjs --allow example.txt -- curl --max-time 3 http://127.0.0.1:1/
```

On Windows use `curl.exe`. Expect an alert containing `"host":"127.0.0.1"` and usually an HTTP 502 since port 1 is normally closed. Add `127.0.0.1` to your own list and repeat with that file to verify the alert disappears.

### Watch an agent

```sh
node watch.mjs --allow domains.local.txt -- claude
node watch.mjs --claude .claude/settings.json -- claude
```

Use a real executable on PATH. For Windows batch shims, use the underlying executable or run the CLI entry script with node. Arguments after the command pass through directly. Stop the agent to close the proxy. Check each client's proxy support with a known unapproved test destination before relying on alerts.

Pick one policy per run. Restart after edits.

* **Text** accepts one hostname or IP per line. Blank lines and comments starting with # are ignored. An empty list warns on every destination.
* **Claude Code** reads the explicit `sandbox.network.allowedDomains` array from one JSON settings file. Example below. It does not resolve merged settings, WebFetch permissions, managed policies or deny rules. Export the effective approved names to text if the tool uses other settings. Other agents can use the text option.

```json
{"sandbox":{"network":{"allowedDomains":["api.anthropic.com","*.example.org"]}}}
```

Exact names cover only that host. A leading `*.` covers one or more subdomain labels and excludes the apex. Matching ignores case and a trailing dot, normalizes international names and applies across ports. URLs, paths, CIDRs and port rules are unsupported. Missing or malformed policy input stops startup.

## Privacy and operating limits

* Warnings go to stderr with UTC time, host, port and HTTP or CONNECT. No telemetry or file logging. Redirected stderr also contains the agent's own output. Protect it accordingly.
* HTTPS passes through as an opaque tunnel. Plain HTTP passes through in cleartext. The watcher does not install a CA. A tunnel can carry other traffic, and remote browsing services can fetch sites the local machine never contacts.
* The child gets fresh HTTP and HTTPS proxy variables, NODE_USE_ENV_PROXY=1 and no NO_PROXY exemptions. Existing HTTP_PROXY, HTTPS_PROXY or ALL_PROXY settings stop startup. Keep required network controls in place.
* Use on a trusted single-user machine. Other local clients can connect to the temporary unauthenticated listener. Alerts cannot prove which process sent a request. The watcher can reach local services. It provides no sandbox or enforcement.
* Direct sockets, DNS, QUIC, proxy-ignoring SDKs and detached agents can escape observation. HTTP upgrades and proxy chaining are unsupported.

See [architecture, validation and roadmap](ARCHITECTURE.md). Licensed under [Apache 2.0](LICENSE) for permissive reuse with an explicit patent grant.

## Codex managed domains

```sh
node watch.mjs --notify --codex requirements.toml -- codex
```

Supply a trusted local TOML file using the [Codex managed configuration format](https://developers.openai.com/codex/enterprise/managed-configuration/).

```toml
[experimental_network.domains]
"api.openai.com" = "allow"
"**.example.org" = "allow"
"private.example.org" = "deny"
```

A matching deny wins. For Codex, ** followed by a dot includes the apex and subdomains. A single star followed by a dot excludes the apex. Legacy `allowed_domains` and optional `denied_domains` arrays under `[experimental_network]` work separately. Mixing formats is rejected.

This compares requests with the supplied domain list only. It ignores enablement flags and does not merge profiles, remote admin policies, runtime approvals or local network exceptions. Unlisted destinations trigger warnings even when Codex permits them. Opening the file does not change Codex settings. Keep policy files containing private configuration out of Git.

## Desktop warnings

Put `--notify` before any policy option. Warnings show the destination host and port, potentially in notification history or on the lock screen. Terminal alerts remain enabled for every mismatch. Desktop alerts are limited to once per host per minute (512 recent hosts), with at most three helpers running. Excess desktop alerts are dropped. A helper error disables desktop alerts for the rest of the session.

| Platform | Requirement |
| --- | --- |
| Linux | Install notify-send (libnotify-bin on Debian/Ubuntu) and run in a desktop session with a notification service |
| macOS | Allow notifications from Script Editor for the osascript helper |
| Windows 10/11 | Windows PowerShell 5.1 with WinRT toast support and PowerShell notifications enabled |

Run `node scripts/check-notification.mjs` on each desktop. Expect one notification for two identical events. Check notification history and Focus settings if the helper exits successfully without a banner. The OS can silently suppress delivery.

## Agent integration check

On Linux with Codex CLI on PATH, run `node scripts/check-codex.mjs` from the checkout. This uses a temporary home, no inherited credentials or proxy configuration, and a local streaming model fixture. Only run on networks that permit direct connections. Codex may independently attempt background connections. The check verifies one allowed and one denied scenario against the fixture port. It does not exercise a hosted model or sandbox tool traffic.
