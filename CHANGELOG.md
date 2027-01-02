# Changelog

## Unreleased

* Added per-agent journal baselines, live first-seen and service notices, observed policy drift and file change warnings. Terminal and scheduled digests now include human-readable security summaries.
* Journals now retain the approval outcome to distinguish one-time exceptions from persistent decisions.

## 0.6.0-beta.2 — source beta

* Improved rotation failure handling, expiration file checks and recovery of interrupted journal and health metadata. See the [review](docs/beta-2-review.md).

* Added guided background setup, successful-scan health checks, monitoring gap history and opt-in desktop notifications for saved reports.

* Added opt-in user login monitoring and daily or Monday report jobs with preview, status and removal commands. Native desktop validation is pending.

* Added repeating daily and weekly terminal digests, saved storage and expiration limits, and paged `--since-last-review` reports.

* Added an opt-in rolling journal (4 MiB by default) across launches and terminal review of journals and audit files with time, alert and agent filters plus JSON output.

## 0.6.0-beta.1 — source beta

* Try the local dashboard with `npm run demo` using synthetic history without connecting an agent.
* Added a source quickstart, demo regression test and [beta notes](docs/launch.md). Production installers remain deferred.

## 0.5.1 — pre-release

* Local proxy authentication is now required for approval mode and credentialed parent proxies. Other sessions can opt in with --proxy-auth. Clients lacking proxy URL credential support may receive 407.
* Windows installer now runs as an x64 executable. Added Mac layout and PowerShell syntax checks.
* Publisher signing verifies temporary artifacts before naming them as signed. Apple notarization is a separate explicit step. No trusted production signatures have been issued here.

## 0.5.0 — development build

* Added one-time, pre-forwarding proxy prompts with expiry and explicit-deny precedence.
* Added observation of existing and newly detected agent trees, plus separately enabled all-process TCP monitoring.
* Added configurable review priority, repeated-attempt signals, destination counts and rolling volume comparisons.
* Bundled a pinned private runtime in each installer. Existing agent dependencies and desktop helpers remain separate.
* Preserved 0.4.0 profiles and saved logs. No public launch or trusted publisher signing has occurred.

## 0.4.0 — development build

* Added persistent profiles for recognized agents. A profile remembers its base policy path, blocking default and exact overrides. Existing commands keep their previous session-only behavior.
* Added historical traffic charts, per-agent filtering and separate counts for blocked requests, unblocked warnings and unlisted TCP peers. Older audit files remain readable.
* Added an optional tray companion and local desktop acceptance checks. GTK tray delivery was tested on Linux. Windows and macOS require native qualification.
* No migration is needed. Keep using the current CLI or create a new profile with --profile and an explicit policy. Upgrades should preserve logs and profiles outside installation directories.

## 0.3.0

Added interactive approvals, agent discovery, automatic policy selection, dashboard controls and local signing scripts.

## 0.2.0

Added the local activity dashboard, searchable history, proxy blocking, log rotation and installer builds.

## 0.1.0

Introduced proxy observation, policy import, upstream routing, optional TCP sampling, desktop alerts and local audit logs.
