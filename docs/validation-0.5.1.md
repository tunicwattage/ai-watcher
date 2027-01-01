# 0.5.1 validation record

Development artifacts only. Results are for the Linux build host, not an independent security audit.

| Check | Result |
| --- | --- |
| Linux automated suite | 38 passed, including two publisher orchestration tests with stand-ins |
| Windows x64 compatibility | 36 application tests passed under Wine with the actual installed Windows Node runtime. Both unsigned and test-signed installer runs passed install, CLI help, tests and uninstall. An unrelated file was preserved. |
| PowerShell | 7.4.19 on Linux parsed the Windows notification, TCP and tray helpers. Windows APIs were not invoked. |
| macOS | Both Mach-O architectures and license files present. Simulated uname tests passed for paths with spaces, runtime selection, duplicate install rejection, unsupported CPU rejection and help using host Node. JXA syntax parsed. |
| Authenticated proxy | Real Codex CLI with a local fixture passed allow and deny cases. Chromium approved one request and refused the next. HTTP and CONNECT requests lacking the new required credential returned 407 in tests. |
| Linux standalone | Bundled Node v24.24.0 ran packaged CLI checks and blocked an unapproved request with node absent from PATH. |
| Signatures | Test Windows Authenticode signature and three detached signatures verified with development credentials. Linux GPG signing path also verified on a prior fixture with a disposable key. No publisher identity was used. |

## Repeat on a compatibility host

Use a disposable, already initialized x64 Wine prefix with a graphical session and no existing AI Watcher installation. From the checkout run `WINEPREFIX=/absolute/test/prefix scripts/check-wine.sh dist/ai-watcher-0.5.1-setup.exe`. Set WINELOADER if the executable is not named wine. AW_WINE_USER can select the prefix's Windows username. The script installs and removes a trusted local build. Dispose of the test prefix after recording pass counts, since logs may contain private links. Do not run it on a production prefix.

For Mac layout and PowerShell parser commands see [installers](../installers/README.md). For outstanding native coverage and trust requirements see [preflight](preflight.md).
