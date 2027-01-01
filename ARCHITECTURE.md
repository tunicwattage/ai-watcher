# Architecture and delivery plan

## Implemented in 0.1.0

```text
Text, Claude or Codex -> policy.mjs -> exact and wildcard sets
                                           |
watch.mjs -> child -> 127.0.0.1 proxy -> compare destination -> forward
                      ephemeral port           |
                                        outside policy
                                               v
                                        stderr + optional desktop
```

1. The launcher loads one policy before opening a socket. Each launch gets an independent listener and policy snapshot. Child processes can inherit the proxy settings. The parent environment stays unchanged.
2. The proxy identifies plain HTTP destinations from the absolute request URL, rebuilds Host and strips proxy credentials and hop-by-hop headers. CONNECT uses the requested authority. The comparison runs before opening the outbound socket. HTTP redirects create another observation when the client follows them through the proxy.
3. Each mismatch emits a warning. Desktop warnings have a 60-second per-host cooldown. Terminal warnings are never deduplicated. The proxy streams HTTP or relays TCP for CONNECT. Tunnel reuse means several HTTPS requests may produce one observation. DNS answers, certificate identity and URL paths are outside the policy model.
4. On child exit the launcher closes the listener and active client sockets and returns the child's numeric exit code. Signal handling and process trees need platform testing.

## Evidence and release gates

| Environment | Result |
| --- | --- |
| Linux, Node 24 | Twelve automated tests passed, including mocked desktop helpers for all three OS targets. Headless Linux fallback verified. Separate curl smoke test through CONNECT to a local HTTPS server with a test CA certificate returned TLS OK and an alert. |
| Managed outbound network | External HTTPS attempt returned 502 when direct egress was tried. Startup now refuses existing upstream proxy settings. External forwarding remains unverified. |
| macOS and Windows | Portable Node APIs used. Native runs pending. |
| Live agent sessions | Linux Codex CLI 0.172.0-alpha.2 completed two turns with a local Responses fixture. One request each, warning only for the denied fixture. Background CONNECT attempts observed for github.com and ab.chatgpt.com during initial validation. Hosted inference, agent tools and Claude remain unverified. |

## Next steps in order

1. **Qualify platforms and clients.** Run node --test on macOS arm64, Windows x64 and Linux. On each, exercise curl and a real agent against controlled approved and unapproved origins. Include redirects, streaming responses, child tools, Ctrl+C, closed ports and invalid configuration. Record OS and client versions, observed attempts and missed traffic here. Confirm no listener survives exit. Use local tests and Git commits only.
2. **Support upstream proxies.** Route HTTP and CONNECT through a configured parent, honor required exclusions explicitly, isolate credentials and test authenticated and failed connections. Verify there is no direct fallback when a parent fails.
3. **Extend policy imports.** Collect versioned fixtures for additional agents, including multi-source Codex profiles. Model precedence, exclusions and wildcard semantics per tool. Reject unsupported combinations with a specific diagnostic. Compare decisions against each tool before claiming parity.
4. **Improve notifications.** Run scripts/check-notification.mjs on macOS, Windows and graphical Linux. Verify actual banner delivery, denied permissions and Focus mode. Keep persistent logs opt-in.
5. **Measure blind spots.** Compare proxy events against controlled origin logs. If direct traffic coverage is required, evaluate OS-specific process and connection telemetry (Linux eBPF, Windows WFP, macOS Network Extension). Budget for privileges, signing, entitlements and PID reuse. Shared IPs and encrypted DNS can make hostname attribution impossible. Report unknown destinations separately.
6. **Prepare public release.** Review privacy defaults, proxy resource limits, malformed traffic, license notices and repository history. Publish a compatibility matrix with reproducible checks before tagging a release. Repository visibility is an owner decision.
