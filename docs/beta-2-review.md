# Beta 2 security and reliability review

This maintainer review covers the source release and changes since beta 1. It does not constitute independent certification.

| Area | Evidence and decision |
| --- | --- |
| Proxy and dashboard | Regression tests cover HTTP and CONNECT denials, upstream isolation, authentication and dashboard permissions. Keep loopback links private. A same-user process can still bypass proxy settings. |
| Data retention | Fixed rotation ordering so an occupied next filename cannot discard the prior segment. Expiration rechecks file identity before refreshing data and reopening the active file. Tests cover mixed-age records, private directories, bounded storage and checkpoints. |
| Recovery | Reserved scratch files left by interrupted updates are cleared under their respective locks after file checks. Never remove a live lock. Invalid derived health data now yields unknown and a fresh heartbeat restores tracking. A damaged history of gaps cannot be reconstructed. |
| Health and notifications | Linux smoke checks used a detached sampler, local TCP fixture and isolated Dunst desktop. The report alert reveals the report period and whether coverage needs attention. Other desktop warnings may reveal hosts. |
| Scheduling | Linux registration lifecycle tested with a simulated scheduler. Offline systemd verification, macOS plist parsing and PowerShell syntax checks cover configuration only. Confirm native login, report timing, notification delivery and removal on real desktops before broader deployment. |
| Supply chain | The npm package stays private. The single runtime dependency is locked with integrity metadata. Use a clean install with scripts disabled and repeat npm audit before distribution. |

## Operating assumptions

Use a trusted single-user machine. Treat the source checkout as executable whenever login jobs are installed. Keep policy files, the checkout and Node executable outside shared writable locations. A malicious same-user process can change files or race filesystem checks. A private journal is not a tamper-proof audit trail.

Directory expiration runs at writer startup and hourly while running. Stopped journals, exported data, reports and health metadata have separate lifetimes. Review copies before sharing. Keep vulnerability details out of public issues and follow [the reporting guidance](../SECURITY.md).

## Next validation

Record exact OS build, architecture, Node version and commit for the [desktop acceptance checklist](background.md#native-validation-checklist). Exercise sign-in, sleep and resume, denied notification permission, recovery after failed writes and removal. Use synthetic records. Production binaries, signing and notarization remain outside this source release.
