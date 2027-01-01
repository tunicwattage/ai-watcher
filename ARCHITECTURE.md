# Architecture and delivery plan

## Implemented through 0.5.0

```text
Text, Claude or Codex -> policy.mjs -> exact and wildcard sets
                                           |
watch.mjs -> child -> 127.0.0.1 proxy -> compare destination -> forward or 403
                      ephemeral port           |
                                        outside policy
                                               v
                                        stderr + optional desktop
```

1. The launcher loads one policy before opening a socket. Each launch gets an independent listener and policy snapshot. Child processes can inherit the proxy settings. The parent environment stays unchanged.
2. The proxy identifies plain HTTP destinations from the absolute request URL, rebuilds Host and strips proxy credentials and hop-by-hop headers. CONNECT uses the requested authority. The comparison runs before opening the outbound socket. HTTP redirects create another observation when the client follows them through the proxy.
3. Each mismatch emits a warning. Desktop warnings have a 60-second per-host cooldown. Terminal warnings are never deduplicated. With --block, an unapproved request ends locally with 403. Otherwise the proxy streams HTTP or relays TCP for CONNECT. Tunnel reuse means several HTTPS requests may produce one observation. DNS answers, certificate identity and URL paths are outside the policy model.
4. On child exit the launcher closes the listener and active client sockets and returns the child's numeric exit code. Signal handling and process trees need platform testing.

The event recorder sends sanitized metadata to independent audit and dashboard outputs. Rotation uses exclusive creation, tracks files from this invocation and checks file identity before retention cleanup. TCP events never trigger blocking. The dashboard serves a static page and a bearer-protected JSON endpoint over loopback. History reads the explicitly supplied files once.

The launcher labels recognized executables and optionally resolves a policy path. A separate --detect command snapshots process names. In --manage mode the dashboard can edit a bounded exact-host override map. Each new request checks the current map, while old rows retain the original decision. A hard Codex deny remains authoritative. State stays in memory unless a profile is selected or changes are exported. Profile writes validate against the current policy, check the prior file under an exclusive lock, replace it atomically and then switch the in-memory rules. Analytics aggregate the same filtered event set used for pagination.

## Evidence and release gates

### 0.5.0 validation

The --ask queue holds up to 32 unapproved requests before route selection. Authenticated same-origin decisions use one-time IDs and a 30-second deadline. Explicit denials, expiry and overflow fail closed. The final decision is recorded with the original request time and an optional approval outcome. A dashboard authorization applies to one proxy transaction.

Device modes refresh the OS process tree for every TCP sample and resolve the nearest recognized agent ancestor. Device-wide samples are observational. Scoring aggregates the current filtered event window by UTC minute and agent label. No external model or telemetry is used.

Linux checks include 35 automated tests, a pre-existing TCP connection outside the watcher process tree, Chromium one-time approval and denial, the real Codex CLI with a local fixture, and the bundled runtime with node absent from PATH. Windows PE x64 and macOS Mach-O arm64 and x64 payload inspection does not establish native compatibility.

### 0.4.0 validation

* Linux x64 with Node 24.22.3 passed 30 tests. Real Codex version commands created and reused a blocking profile. Integration tests persisted an authenticated edit, reloaded it and preserved the historical decision.
* Chromium filtered synthetic traffic across agents and decisions. The summary uses observations only. Live data covers the retained event window and history covers the files selected.
* In an isolated Xvfb session, Trayer displayed the GTK icon and right-click menu. The Open dashboard action reached the expected page via a test URL handler. Hiding the icon left the watcher running.
* Windows Forms and macOS AppKit integrations require native testing. See [release gates](RELEASE.md).

### 0.3.0 validation

* Linux Node 24.22.3 passed 26 tests. Chromium observed HTTP 403, approval, retry with HTTP 200, JSON export, reset and another 403. Codex CLI passed both fixture cases with --auto. Native Dunst and descendant TCP checks passed.
* All three extracted CLI payloads ran under Linux. The sandbox rejected root ownership during Debian installation. A user-owned repack of the payload passed an isolated dpkg install, smoke check and removal using the existing Node runtime, with package dependency checking for nodejs skipped.
* The development Windows executable passed Authenticode verification using its explicit test certificate. Detached SHA-256 signatures verified on all three artifacts. Native publisher verification remains outstanding. See [security review](SECURITY.md).


| Environment | Result |
| --- | --- |
| Linux, Node 24 | Twenty-six automated tests passed, including mocked desktop helpers for all three OS targets. Headless fallback and native Dunst delivery verified on Linux. A live descendant socket was detected once across repeated samples. Separate curl smoke test through CONNECT to a local HTTPS server with a test CA certificate returned TLS OK and an alert. |
| Managed outbound network | HTTPS via the environment HTTP parent returned 200 from example.org. A local parent fixture verified HTTP forwarding, Basic auth, CONNECT tunneling and no direct retry on 407. A local TLS parent relayed CONNECT echo bytes with a trusted IP certificate and returned 502 through the watcher when untrusted. |
| macOS and Windows | Portable Node APIs used. Native runs pending. |
| Live agent sessions | Linux Codex CLI 0.172.0-alpha.2 completed two turns with a local Responses fixture. One request each, warning only for the denied fixture. Background CONNECT attempts observed for github.com and ab.chatgpt.com during initial validation. Hosted inference, agent tools and Claude remain unverified. |

### Installer and dashboard checks for 0.2.0

* Linux x64, Node 24.22.3 and Chromium verified live updates, HTTP 403, search and reopening saved history. Linux TCP descendant sampling passed again.
* Debian package built and extracted in a temporary directory. The extracted CLI blocked a CONNECT request. System-wide installation and removal remain untested.
* NSIS Windows executable cross-built and archive integrity checked on Linux. Native Windows execution and uninstall remain pending.
* macOS ZIP built and the installer script ran in an isolated Linux home. Native Finder, Gatekeeper and pkgbuild require macOS. No signed or notarized builds.
* Follow the [native acceptance checks](installers/README.md) before release.

## Additional observation paths

Proxy requests pass through the policy and optional audit writer before routing. The upstream selector uses the original environment and never copies the parent Authorization header from the child. TCP snapshots run separately, filter by process tree and feed IP decisions through the same audit and alert outputs. The two sources are independent.

Native Linux smoke test used Debian 13, an isolated Xvfb display, a session D-Bus, notify-send and Dunst 1.12.2. Two identical events produced one displayed banner. macOS and Windows have fixture coverage only.

![Linux notification captured on the virtual display](docs/linux-notification.png)

## Next steps in order

1. **Qualify platforms and clients.** Run node --test on macOS arm64, Windows x64 and Linux. On each, exercise curl and a real agent against controlled approved and unapproved origins. Include redirects, streaming responses, child tools, Ctrl+C, closed ports and invalid configuration. Record OS and client versions, observed attempts and missed traffic here. Confirm no listener survives exit. Use local tests and Git commits only.
2. **Expand upstream coverage.** Exercise large streaming transfers and corporate exclusion lists.
3. **Extend policy imports.** Collect versioned fixtures for additional agents, including multi-source Codex profiles. Model precedence, exclusions and wildcard semantics per tool. Reject unsupported combinations with a specific diagnostic. Compare decisions against each tool before claiming parity.
4. **Native validation.** Run node scripts/check-notification.mjs and node scripts/check-tcp.mjs on Windows and macOS. Verify a single visible banner and one descendant record. Check denied permissions and Focus mode.
5. **Measure blind spots.** Compare proxy events against controlled origin logs. For connections shorter than the sampling interval, evaluate OS-specific process and connection telemetry (Linux eBPF, Windows WFP, macOS Network Extension). Budget for privileges, signing, entitlements and PID reuse. Shared IPs and encrypted DNS can make hostname attribution impossible. Report unknown destinations separately.
6. **Prepare public release.** Review privacy defaults, proxy resource limits, malformed traffic, license notices and repository history. Publish a compatibility matrix with reproducible checks before tagging a release. Repository visibility is an owner decision.
