# Background monitoring and scheduled reports

Available from [main](https://github.com/tunicwattage/ai-watcher/tree/main) after v0.6.0-beta.1. This opt-in feature starts the existing `--device` sampler at sign-in as your desktop user. You can close the terminal after installation. The jobs require a user session and do not need a web dashboard.

**Scope.** The sampler observes established TCP peers of recognized agent processes and their descendants. It compares literal IP addresses with your list. Domain-only policies can produce many unlisted IPs. Process names are hints, short connections can be missed, and TCP observations cannot establish who initiated a connection. For domain approvals and blocking, launch your agent through the [proxy](https://github.com/tunicwattage/ai-watcher#monitor-your-first-command).

## Preview and install

Use Node.js 22+ in a stable, trusted checkout. Run `npm ci --ignore-scripts` there first. Keep the checkout, dependencies, Node executable, policy and home directory protected against changes by other users. Jobs run the code at the saved paths on future sign-ins. Only monitor devices and applications you are authorized to observe.

Create a trusted text file called `peers.local.txt` with one approved IP per line. For example, `127.0.0.1` lists the local IPv4 loopback address. Review your own network before approving any address.

```sh
node background.mjs plan --allow peers.local.txt --reports both --at 08:00
node background.mjs install --allow peers.local.txt --reports both --at 08:00
node background.mjs status
```

Plan validates inputs and prints the configuration without registering jobs. Install starts the monitor now and registers it for future sign-ins. Run it once as your normal user. Use `--reports daily`, `weekly`, `both` (default) or `none`. The default time is 08:00 local time. Weekly jobs run on Monday. Missed runs depend on the OS, sleep state and session availability.

| Platform | Native jobs | Requirements |
| --- | --- | --- |
| Linux | systemd user service and timers | Running user manager, ps and ss from iproute2 |
| macOS | LaunchAgents in ~/Library/LaunchAgents | Graphical login, ps, lsof and a checkout accessible to launchd |
| Windows | Task Scheduler, AI Watcher tasks under your user SID | Interactive login, Windows PowerShell, ScheduledTasks module and permission to run background.ps1 |

If script execution or task registration is restricted, consult your administrator. Keep existing security controls enabled.

## Read reports

The private directory is `.ai-watcher-background` under your home directory. On Windows, look under `%USERPROFILE%` and restrict folder permissions to your account. Test report generation without waiting for a timer.

```sh
node background.mjs report daily
node background.mjs report weekly
```

Each command prints the path to the latest report. Open `daily.txt` or `weekly.txt` locally. Each run replaces the previous report for that period and summarizes the last 24 hours or seven days of retained records. These files contain IPs and timestamps. They remain until replaced or manually deleted, even after journal expiration. A report with zero matches does not prove the monitor is running. Check status separately.

The journal defaults to 4 MiB and 14 days for background jobs. Override these at installation with `--journal-mb 8 --expire-days 30`. A smaller limit can permanently discard older history. To review just new records on Linux or macOS, run the following command. In PowerShell use the same command with `$HOME`.

```sh
node watch.mjs --review "$HOME/.ai-watcher-background/journal" --since-last-review
```

## Stop or change settings

```sh
node background.mjs remove
```

This stops and unregisters jobs. It leaves your journal, reports and original policy in place. Remove before moving the checkout or upgrading Node paths. To change settings, remove and install again. To erase the saved data, inspect the private folder after removal and delete only the files you no longer need.

## Native validation checklist

On a test account, preview the plan and schedule a daily report a few minutes ahead. Check status, close the terminal, and use a recognized agent on a permitted workload. Confirm the report timestamp advances automatically. Sign out and back in, check monitor status, then remove and verify the jobs disappear while the journal remains. Verify Monday scheduling in the OS scheduler. Report OS, architecture, Node version and sanitized outcomes only.

Linux testing covered a detached worker with a local process fixture, both report workers, offline systemd verification and a simulated registration lifecycle. macOS plist parsing and Windows PowerShell syntax checks are complete. Live login, timer firing and native removal remain to be verified on all three desktop platforms.
