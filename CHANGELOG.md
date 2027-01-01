# Changelog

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
