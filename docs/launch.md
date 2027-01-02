# AI Watcher v0.6.0-beta.2

Review AI coding agent traffic in a terminal, or run a local dashboard when you need interactive approvals. This is a source-only prerelease for Node.js 22 or newer. No installer, npm publication or automatic startup is included by default.

## Try it without connecting an agent

Extract the source ZIP or tar.gz and run these commands from the directory containing `package.json`.

```sh
npm ci --ignore-scripts
npm test
node watch.mjs --review examples/demo.ndjson --alerts --limit 5
```

The synthetic data contains 22 alerts across 120 records. Expect 10 blocked attempts, 4 warnings and 8 unlisted TCP peers. To explore the same data visually, run `npm run demo`, open the private terminal link and press Ctrl+C when finished.

## What changed since beta 1

* **Local journals** carry history across launches. The default foreground journal holds up to 4 MiB of events. Opt into age expiration or change the storage budget.
* **Terminal review** supports daily and weekly digests, JSON output and paged `--since-last-review` results. Scheduled reports leave the review position unchanged.
* **Background monitoring** can start at user login. Run `node background.mjs setup` to preview the schedule, storage and desktop notification choices. Installation requires confirmation.
* **Coverage checks** track recent successful scans, including quiet periods. Run `node background.mjs health` after setup. Monitoring gaps appear in saved reports.
* **Reliability fixes** preserve previous history when segment creation fails, check file identity during expiration and recover from interrupted metadata updates.

## Upgrade and boundaries

Extract into a fresh trusted folder. If you installed preview background jobs from main, remove them using the old checkout before moving it, then run setup from the new location. Removal keeps local data. Lowering retention can permanently remove older records.

Background sampling observes TCP peer IPs for recognized processes. It can miss activity and cannot block direct connections. For domain blocking or interactive approval, launch the agent through the proxy. HTTPS stays encrypted. Keep existing network controls in place.

Linux workers and desktop notifications were exercised locally. Real sign-in, scheduled firing and removal still need desktop validation on all three platforms. Windows and macOS native validation remains incomplete. Production installers remain deferred.

[Getting started](https://github.com/tunicwattage/ai-watcher/wiki/Getting-Started) · [Terminal review](https://github.com/tunicwattage/ai-watcher/wiki/Terminal-Review) · [Background jobs](https://github.com/tunicwattage/ai-watcher/wiki/Background-Monitoring) · [Security and reporting](https://github.com/tunicwattage/ai-watcher/blob/v0.6.0-beta.2/SECURITY.md)
