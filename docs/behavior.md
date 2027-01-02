# Agent baselines and security summaries

Available on [main](https://github.com/tunicwattage/ai-watcher/tree/main) after v0.6.0-beta.2. Use a trusted checkout and run `npm ci --ignore-scripts` once. These checks are informational. Familiar destinations still need approval and new ones do not change the policy.

## See a summary without an agent

```sh
node watch.mjs --review examples/demo.ndjson --summary --limit 5
```

Expect 67 Claude Code events and 53 Codex events. The sample has eight unlisted TCP observations for Claude Code. Codex has four unblocked warnings and ten blocked attempts. The first report has no earlier history because the entire sample is selected. A first sighting in that report establishes a starting point.

## Get live notices

Choose a dedicated private directory and a reviewed text policy. Replace the paths and agent as appropriate.

```sh
node watch.mjs --behavior --journal ../watcher-private --allow domains.local.txt -- codex
```

The watcher reads retained history for the agent at startup, then tracks the current session in memory. Use the same journal on subsequent launches. Add `--notify` for desktop notices or `--block` to reject unapproved proxy traffic. The default is monitoring. Desktop notices can reveal destinations on the lock screen.

| Signal | What to check |
| --- | --- |
| FIRST-SEEN | This agent label has no earlier observation of the host or IP. Confirm the destination fits the task, even if a wildcard approved it. |
| NEW-SERVICE | A familiar host appeared with a different protocol or port. Check whether the agent started a new tool or switched transport. |
| POLICY DRIFT | A previously observed host now has a different decision. Check the active file, profile and exact overrides. |
| POLICY FILE CHANGED | The base policy or explicit override file changed on disk. Inspect it before restarting. The running session keeps the rules it already loaded. |

The file check polls metadata about every two seconds. It can flag a harmless edit or miss a short-lived change. Live dashboard edits are evaluated on subsequent requests. A blocked attempt counts as an observation. Repeating it will still trigger enforcement. A one-time approval does not become a standing rule. Older journals that omitted the one-time marker may show apparent drift.

## Compare a time window

```sh
node watch.mjs --review ../watcher-private --since 24h --summary --agent Codex
node watch.mjs --review ../watcher-private --digest weekly --allow domains.local.txt
node watch.mjs --review ../watcher-private --summary --since-last-review --json
```

* For a 24-hour review, earlier retained records form each agent’s baseline. The five busiest earlier hosts show previous and current counts. The activity increase signal compares only the preceding 24 hours, requiring at least five earlier events and four times that volume now. Uneven monitoring coverage can distort this comparison.
* Daily and weekly digests include summaries automatically. Scheduled background reports compare recorded IPs with the configured text file as it exists at report time. The background sampler is passive and cannot establish which domain an IP served.
* Incremental summaries compare the displayed page with already reviewed records. Ordinary summaries cover the selected window even with a shorter event list. With `--alerts`, summary totals include approved activity while the event list shows exceptions.
* To check a file against recorded decisions, supply one of `--allow FILE`, `--claude FILE` or `--codex FILE` after `--review DIR`. The comparison includes previously seen hosts that were quiet this period. It evaluates the file alone. A live launch also accounts for profile and session overrides. No check can infer changes to unobserved domains from history alone.
* Text lists up to five examples per category. JSON includes the full tracked lists under `summary.agents`. Keep reports private.

## Interpret the limits

Agent names are labels. Separate projects, profiles or unrecognized commands sharing a label can produce apparent changes. Use separate journals for unrelated scopes. IPs and DNS names are distinct. Protocol and port identify a service, and listing decisions apply across ports.

No extra host history is saved. Rotation and expiration can make a destination appear new again on the next launch or review. An active session retains its in-memory observations until exit. The model tracks at most 128 agent labels, 32,768 agent-host pairs and 65,536 services overall, with up to 64 per pair. Check incomplete-baseline warnings, invalid record counts and monitoring gaps before drawing conclusions. Quiet reports cannot prove an agent stayed in scope.
