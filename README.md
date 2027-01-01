# AI Watcher

Get a terminal warning when a command requests a destination outside your approved domains. AI Watcher runs a temporary local HTTP proxy and launches the agent with proxy settings. Traffic continues after a warning.

**Early MVP.** Only clients that use the proxy are visible. Silence cannot establish that an agent stayed in scope. A warning records an attempt, even if DNS, TLS or the connection fails.

## Try it

Use Node.js 22 or newer (24.5+ recommended for Node clients with environment proxy support). No package installation or administrator rights required. Run from the checkout on a machine without an existing upstream proxy.

```sh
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
