# AI Watcher 0.6.0-beta.1 source beta

AI Watcher helps you review where a local AI agent connects. Launch an agent through the watcher to compare proxy destinations with a text allowlist, Claude Code settings or Codex managed domain rules. Activity stays on your computer. The watcher does not decrypt HTTPS.

## What you can try

* Start in monitoring mode to see which services the agent uses. Compare warnings with the task you asked it to perform.
* Turn on --ask to approve one request or tunnel at a time. Unlisted attempts expire after 30 seconds. Use --block to reject them immediately instead.
* Inspect visible TCP peers from existing agent processes with --device. Review traffic by agent and minute, and open the score breakdown to see which patterns triggered a signal.
* Explore a read-only dashboard with synthetic activity before connecting an agent.

## Try it locally

Install Node.js 22 or newer. Extract the source archive and run these commands from its root.

```sh
npm ci --ignore-scripts
npm test
npm run demo
```

Open the local link. Expect 120 events, including 10 blocked attempts. Stop the demo with Ctrl+C.

For a live session, create a plain text file called domains.txt with your approved hostnames, one per line. Run the watcher with your preferred CLI. This example uses Codex.

```sh
node watch.mjs --ask --allow domains.txt -- codex
```

Open the private link in the terminal. Do not share that link. If a request appears, check the exact destination and port. Deny it if you do not recognize the service. You can keep using the terminal without enabling disk logging.

## Scope and release status

This beta includes source only. No production installers or npm package are distributed. Linux x64 was exercised locally. Windows x64 and Intel and Apple silicon Mac packages require native validation. Development signatures do not establish publisher identity. Production signing, platform acceptance and owner authorization are pending.

Direct connections outside the proxy cannot be blocked by AI Watcher. TCP samples may miss activity or include inbound traffic. One allowed HTTPS tunnel can carry many requests. Scores prioritize review and cannot prove whether an agent is safe.

Please report reproducible issues with OS, architecture, version and synthetic data. Never post real prompts, private dashboard URLs, credentials or raw logs. For security concerns see [SECURITY.md](../SECURITY.md).
