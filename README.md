# AI Watcher

**Source beta · v0.6.0-beta.2 · Apache-2.0**

See which domains an AI coding agent requests. Compare them with a text allowlist, Claude Code settings or Codex managed rules. Get a warning, block the request or decide before the proxy forwards it. The dashboard runs locally and HTTPS stays encrypted.

**Coverage matters.** An agent can ignore proxy settings. Direct TCP sampling is observational. AI Watcher cannot guarantee that an agent stayed in scope. Use a trusted single-user machine and keep your existing network controls.

[Download beta 2](https://github.com/tunicwattage/ai-watcher/releases/tag/v0.6.0-beta.2) · [Wiki](https://github.com/tunicwattage/ai-watcher/wiki) · [Security](SECURITY.md) · [Beta notes](docs/launch.md) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)

## Try the source beta

Use Node.js 22 or newer and npm. Node 24.5+ is recommended for agents that rely on Node's environment proxy support. This beta ships source only. There is no production installer or npm release.

Download and extract the source, or clone the repository. From its root run the following commands.

```sh
npm ci --ignore-scripts
npm test
npm run demo
```

Open the **private dashboard link** printed in your terminal. The demo loads 120 synthetic events, requires no agent or API key and sends no requests to the example destinations. Select **Blocked** to see ten refused proxy attempts. Press Ctrl+C to stop. Never post a dashboard link or terminal dump in an issue.

![Synthetic traffic in the local dashboard](docs/history.png)

## See what changed for each agent

On `main` after beta 2, try `node watch.mjs --review examples/demo.ndjson --summary --limit 5`. For live first-seen and policy drift notices, add `--behavior` to a launch with `--journal DIR`. Compare a recent window with earlier retained activity using `node watch.mjs --review DIR --since 24h --summary`. See [agent baselines and security summaries](docs/behavior.md) for policy comparisons, background reports and limitations.

## Monitor after closing the terminal

[Background monitoring and scheduled reports](docs/background.md) use systemd user jobs, macOS LaunchAgents or Windows Task Scheduler. Run `node background.mjs setup` for guided setup with optional desktop report notifications. Check recent scans and possible monitoring gaps with `node background.mjs health`. For a machine-readable result add `--json`. Installation is opt-in. It samples recognized agents’ TCP peers and saves local digests. Proxy enforcement still requires launching through the watcher.

## Review traffic in the terminal

Run commands from the source folder after `npm ci --ignore-scripts`.

## Record locally

Use your own reviewed domain list and a dedicated private directory outside the checkout. This example monitors Codex and warns on unlisted requests. Add `--block` before `--allow` to refuse them.

```sh
node watch.mjs --journal ../watcher-private --journal-mb 8 --expire-days 14 --allow domains.local.txt -- codex
```

The journal remembers both limits. Later launches can omit the two settings. Lowering either limit can permanently remove history at startup.

* **Space** — Choose 1–64 MiB with `--journal-mb`. The default is 4. Each segment holds up to 1 MiB. Rotation removes the oldest segment first. Allow extra space for metadata and one temporary segment during cleanup.
* **Age** — Choose 1–3650 days with `--expire-days`. Zero disables expiration and is the default. Journal directory reviews immediately exclude expired records. The writer removes their content at startup and hourly while running, leaving blank lines to preserve review positions. Malformed records may also be removed. Offline journals stay on disk until the next writer starts. Reading an individual file bypasses journal age filtering.
* **Privacy** — Hosts, ports, agent labels, UTC times and decisions can be sensitive. Keep the folder owner-only and restrict Windows ACLs. Use a separate folder for each simultaneous writer. Protect redirected terminal output separately.

## Get a daily or weekly digest

Run either command in a separate terminal. The first report appears immediately. Leave it running to see another report every 24 hours or seven days. Ctrl+C stops it. No service or scheduled task is installed.

```sh
node watch.mjs --review ../watcher-private --digest daily --repeat
node watch.mjs --review ../watcher-private --digest weekly --repeat
```

Each rolling window shows decision totals, up to five hosts with the most warnings, blocks or unlisted TCP observations, and the latest 20 matching events. Rotation can shorten coverage. Omit `--repeat` for one report or use absolute paths with an OS scheduler. Add `--json` for one JSON object per report.

## Pick up where you stopped

```sh
node watch.mjs --review ../watcher-private --since-last-review --limit 50
```

The first run starts at the oldest retained event. Each successful page advances the journal’s shared `.review-position` only through the displayed rows, in recording order. Run again for the next page. Rotation and expiration can remove unread events. Use one journal and omit time, agent, alert and digest filters in this mode. Ordinary reviews and digests leave the position unchanged.

After an abrupt stop, verify the PID in `.writer.lock` or `.review.lock` is no longer active before removing a stale lock. If a review fails during rotation, retry it.

### Other review options

* **Filters** — Omit `--since` for all retained events. Use minutes, hours or days such as `30m`, `24h` or `7d`. Agent labels match exactly. `--alerts` includes warnings, blocked attempts and unlisted TCP peers. Counts cover all matches. Newest events appear first, with 20 shown by default and a `--limit` range of 1–1000. JSON uses the same display limit. Invalid lines are counted separately.
* **Existing logs** — Use `node watch.mjs --review first.jsonl second.jsonl` for older audit files. Choose up to 64 MiB of input and 1,000 displayed rows per report. Use either `--journal` or `--audit` when recording. The existing `--history` command opens a web dashboard.

## Monitor your first command

Create a private `domains.local.txt` with your approved hosts, one per line. Replace the example names with the services your agent needs.

```text
api.example.org
*.docs.example.org
```

Start in monitoring mode. Substitute your installed agent executable for `codex`.

```sh
node watch.mjs --dashboard --allow domains.local.txt -- codex
```

Once you have checked the agent's proxy support, try interactive approval or blocking. Use one mode per run.

```sh
node watch.mjs --ask --allow domains.local.txt -- codex
node watch.mjs --block --allow domains.local.txt -- claude
```

Linux has the strongest test coverage. Windows x64 has Wine compatibility testing. Mac checks cover package layout and simulated launcher selection. Native Windows and macOS feedback is particularly welcome.

## Approval before forwarding

`--ask` opens a private dashboard endpoint. Open its terminal link or use --tray. For an unlisted HTTP request or CONNECT tunnel, choose **Allow once** to continue the held request or **Deny** to refuse it. The client may time out first. The watcher waits up to 30 seconds, holds at most 32 requests and rejects overflow, expiration and explicit restrictions. Approved policy entries continue immediately. --ask and --block are alternative modes. Use --manage as well only if you want to edit future policy decisions.

![One-time approval of a local test request](docs/approvals.png)

One approval covers one HTTP request or the full lifetime of a CONNECT tunnel. It does not authorize future connections or change the list. A tunnel may carry many HTTPS requests. Review the host and port carefully. A local process other than your agent could have generated the prompt. No URL path or request body appears in the prompt. If you create a profile in ask mode, its saved default is blocking. Pass --ask again when reopening to enable interactive decisions.

## Device observation

Use --device without a child command to rescan visible recognized agent processes and descendants approximately every second. Use --device-all only when authorized to observe TCP metadata for other visible applications. Other programs share the label Other process. Neither mode launches a proxy or changes traffic. Both take one explicit policy file. Add --notify, --audit, --dashboard or --tray if desired. Stop with Ctrl+C.

These modes compare literal peer IPs against the supplied rules. A domain-only list will generally produce unlisted IP observations. No hostname or direction is inferred. The OS may hide socket owners, and short-lived connections, UDP and generic interpreter processes can be missed. Use --ask with a launched agent for proxy enforcement.

## Review priority and anomaly signals

The dashboard calculates a 0–100 review score from the filtered records. Any unblocked proxy warning contributes 35 points, any unlisted TCP peer 15 and any blocked attempt 10. Each signal adds 10 points up to four signals. The score is a triage heuristic, not a probability, verdict or blocking rule. A zero score cannot prove safety.

Each agent label is evaluated separately in fixed UTC minutes. Signals are five or more unapproved proxy attempts, eight or more unique destinations, or a volume spike of at least four times the previous five-minute average. A spike requires five prior minutes of coverage, at least five prior events and at least five current events. Empty minutes count as zero. History combines files sharing the same agent label. Open **Anomalies** to see the five most recent signals and point totals. Filters and retention affect the baseline.

To customize, use [risk.example.json](risk.example.json) with --risk as the first option. Omitted keys use defaults. Thresholds accept integers 1–100 and weights accept 0–100. Setting a weight to zero suppresses its score contribution.

## Profiles and tray

For a source checkout use Node.js 22+ and run `npm ci --ignore-scripts` once from the checkout. Put profiles and logs in a trusted private directory outside shared projects. For example, with a local domains.txt file, create a Codex profile and then reuse it on the second launch.

```sh
node watch.mjs --tray --manage --block --profile work.profile.json --allow domains.txt -- codex
node watch.mjs --tray --manage --profile work.profile.json -- codex
```

* A new profile requires a recognized launch command and a source policy. Its JSON stores the agent label, absolute base file path and format, blocking default and overrides. The source file is reread at startup. A missing file, agent mismatch or new Codex deny conflicting with a saved approval stops launch. Use a separate profile for each agent and scope.
* With --manage, dashboard edits persist immediately to the specified profile. Without a profile they remain session-only. Use Reset to remove an override. Reusing a profile never turns its saved blocking setting off. Adding --block to a monitoring profile enables it for that run. Create a new profile to change the saved default. No prompt or command arguments are stored in the profile.
* Creation never overwrites a file. To reopen, omit the policy argument. Use --rules only to seed a new profile. Edits use a short-lived lock, stale-write check and same-directory replacement. Restart after another session edits the file. If a crash leaves a .lock file, first verify no writer is active. Back up the profile before clearing a stale lock.
* --tray starts the dashboard and a companion icon for the lifetime of the command. Open the dashboard from the menu. Hiding the icon leaves monitoring active. Windows uses Windows PowerShell and Forms, macOS uses the AW menu bar item via osascript, and Linux requires /usr/bin/python3, PyGObject, GTK 3 and an XEmbed tray. Wayland-only desktops may lack one. Use the terminal link if the helper is unavailable.

## Traffic history and risk summary

Open retained files with `node watch.mjs --history first.jsonl second.jsonl`. Filter by agent, search term and decision. Bars group events by UTC interval and preserve gaps. Focus a bar for its counts. Older records without an agent label appear under All agents.

The summary highlights unapproved attempts that the proxy did not block, followed by unlisted TCP observations and blocked attempts. It identifies the host with the most unblocked warnings. These counts describe observations. They cannot prove a successful connection, a breach or the absence of activity outside the watcher.

## Agent discovery and interactive approvals

Run `node watch.mjs --detect` for a one-time list of recognized running process names and PIDs. The watcher never attaches to existing sessions. It labels launched Codex, Claude Code, Gemini CLI, Aider, OpenCode, Copilot and Cursor Agent commands automatically. Interpreters and renamed executables can be missed. Labels are hints. No prompt text is used.

```sh
node watch.mjs --manage --block --allow example.txt -- codex
node watch.mjs --manage --block --auto -- claude
node watch.mjs --dashboard --rules ai-watcher-rules.json --allow example.txt -- codex
```

Use a policy you trust. The sample only approves example.com, so a real agent will likely need additional approvals.

* **Approve or restrict** an exact hostname in the activity table. Confirm the change and retry the blocked action. Existing tunnels remain open. All ports for that hostname are affected. Restriction produces a warning unless --block is enabled.
* **Manage rules** lets you enter lowercase ASCII hosts (use punycode for international names), reset an override to the imported policy or export all overrides as JSON. Use --rules with the same base policy next time. The file is a list of changes, not a full policy. Up to 512 exact changes are supported. Explicit Codex deny rules take precedence. Original settings remain untouched.
* **Automatic policy selection** requires --auto. Claude reads settings.json under CLAUDE_CONFIG_DIR or ~/.claude. Codex reads AI_WATCHER_CODEX_REQUIREMENTS if set, otherwise /etc/codex/requirements.toml on Unix or %ProgramData%\OpenAI\Codex\requirements.toml on Windows. Unsupported tools and missing policies stop startup. Specify a file explicitly for other layouts.
* **Analytics** show the five busiest destinations, unique host count and HTTP, CONNECT and TCP counts. Search and decision filters update totals and bars together. A CONNECT event represents a tunnel attempt. TCP observations may overlap proxy activity.

See the [security review](SECURITY.md) before enabling management or distributing a build.

## Live dashboard and audit history

[Validation status](ARCHITECTURE.md)

After installing dependencies with `npm ci --ignore-scripts`, run a command from the checkout. Replace the policy and agent with your own.

```sh
node watch.mjs --dashboard --audit run.jsonl --rotate-mb 10 --keep 5 --allow example.txt -- codex
```

Open the private URL printed to stderr on the same machine. The link contains a secret that can authorize requests under --ask and edit policy under --manage. Keep it out of shared logs and screenshots. Without either option the server is read-only. It binds to 127.0.0.1 and stops with the child. It refreshes every two seconds and retains the most recent 100,000 events in memory. Pause stops automatic refresh while collection continues. Pause is disabled while using --ask.

![Live dashboard with a blocked test request](docs/dashboard.png)

**Blocking.** Add `--block` before the policy to return HTTP 403 for unapproved HTTP and CONNECT attempts before any upstream connection. An empty allowlist blocks all valid proxy requests. Start in monitoring mode to identify required services. Clients can ignore proxy settings. Direct TCP peers are observations only. An approved tunnel can still carry traffic to a different destination.

**Rotation.** The example starts a new file before exceeding 10 MiB, keeping the newest five segments including the active one. The first file is run.jsonl, followed by run.jsonl.000001.jsonl and so on. The original file may be deleted once the limit is reached. Omit --keep to retain all segments. Existing paths are never overwritten. Use a new path per launch. Retention applies only to files created in that run.

**History.** Supply one or more retained files explicitly. Search by hostname, IP, UTC date, port, PID or filename and filter by decision. Counts reflect matching events. Each page shows up to 50 rows. History accepts up to 100,000 valid records and 64 MiB of input per invocation, reports skipped malformed records and runs until Ctrl+C.

```sh
node watch.mjs --history run.jsonl
node watch.mjs --history run.jsonl.000001.jsonl run.jsonl.000002.jsonl
```

## Verify proxy forwarding

Use Node.js 22 or newer (24.5+ recommended for Node clients with environment proxy support). Run npm ci once to install the TOML parser. Run from the checkout.

```sh
npm ci --ignore-scripts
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

## Proxy routing, audit files and direct TCP

```sh
node watch.mjs --notify --tcp --audit session-01.jsonl --allow example.txt -- codex
```

All three flags are optional and precede the policy. Use a fresh audit path each time.

**Upstream routing** reads HTTP_PROXY for plain requests and HTTPS_PROXY for CONNECT. ALL_PROXY supplies missing values. A single configured parent covers both protocols. Lowercase names work. Conflicting values and unsupported proxy schemes stop startup. HTTP and HTTPS parents may include URL-encoded Basic credentials. Prefer TLS to protect credentials on the wire. A credentialed upstream automatically requires per-run local proxy authentication. Keep secrets out of command lines and Git.

NO_PROXY supports comma or space separated exact hosts, IPs, host:port, leading dot or star-dot suffixes (including the apex), and a standalone star for all. Exclusions go direct **through the watcher**. CIDRs and suffixes with ports are unsupported. Review your environment before launching. A failed parent never triggers a direct retry.

**Audit files** contain one JSON object per observed request or new sampled TCP peer, including approved destinations. Fields are UTC time, type, host, port, approved, agent label, blocked for proxy events and PID for TCP. Request paths, headers, credentials and bodies are excluded. Hostnames and IPs may still be sensitive. The watcher creates a new file with mode 0600 on Unix. Use a private folder with restricted ACLs on Windows. Existing paths fail startup. A write error disables file logging with a warning. Rotation and retention are opt-in. Keep them outside shared checkouts and delete them when no longer needed. Agents running as the same user could modify them.

**TCP sampling** uses Linux ps and ss (iproute2), macOS ps and lsof, or Windows PowerShell with Get-CimInstance and Get-NetTCPConnection. Roughly one second after each scan, the watcher samples again. It filters established sockets to the launched PID and currently visible descendants and excludes the watcher listener. A PID, IP and port tuple is reported once until it disappears from a snapshot. An unavailable helper produces a warning and stops sampling.

An unlisted TCP peer means its literal IP was absent from the policy. A hostname rule cannot approve a sampled IP. Samples can include inbound connections, miss short sessions, and misattribute reused PIDs. Unprivileged access may hide ownership. UDP, DNS attribution and packet inspection are outside this feature. Run `node scripts/check-tcp.mjs` for a six-second loopback descendant check.

## Privacy and operating limits

* Warnings go to stderr with UTC time, host, port and HTTP or CONNECT. No telemetry. File logging is opt-in. Redirected stderr also contains the agent's own output. Protect it accordingly.
* HTTPS passes through as an opaque tunnel. Plain HTTP passes through in cleartext. The watcher does not install a CA. A tunnel can carry other traffic, and remote browsing services can fetch sites the local machine never contacts.
* The child gets fresh HTTP and HTTPS proxy variables, NODE_USE_ENV_PROXY=1 and no NO_PROXY exemptions. The watcher applies upstream routing itself. Keep required network controls in place.
* Use on a trusted single-user machine. Use --proxy-auth to require local authentication in ordinary monitoring and blocking modes. --ask and upstream URLs containing credentials always require it. Clients must support Basic credentials in proxy URLs. A client that omits them receives HTTP 407. Do not share child environment dumps. Alerts cannot prove which process sent a request. The watcher can reach local services. Proxy blocking alone cannot sandbox an agent.
* Direct sockets, DNS, QUIC, proxy-ignoring SDKs and detached agents can escape observation. HTTP upgrades are unsupported.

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
