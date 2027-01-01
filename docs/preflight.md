# AI Watcher 0.5.1 pre-publication review

**Recommendation — hold public binary distribution.** This is a maintainer review, not independent certification. The source is prepared for owner review. No tag, public release, notarization upload or visibility change was made.

## What the owner needs to arrange

| Target | Access required | Remaining acceptance |
| --- | --- | --- |
| Windows x64 | Windows 10/11 session, Windows SDK SignTool, a trusted code-signing certificate in the current-user certificate store backed by its hardware or remote key provider, and an HTTPS timestamp service | Verify the final signed installer on a clean host, run the native checks, confirm tray, toast and socket attribution, inspect SmartScreen behavior and uninstall. A valid signature does not guarantee SmartScreen reputation. |
| macOS | Mac with Xcode command line tools, Apple Developer Program membership, Developer ID Installer identity in Keychain, a notarytool Keychain profile and permission to submit to Apple | Verify nested executable signatures and hardened runtime. If re-signing is required, use a Developer ID Application identity and reviewed entitlements. Sign the pkg, notarize, staple, validate Gatekeeper and exercise both architectures. The convenience ZIP is a development artifact. |
| Debian | A release signing key in GnuPG with full fingerprint, a separately published verification key, and a test system with standard package ownership | Verify detached signature on another machine using a trusted fingerprint. Check install, upgrade policy and removal. |
| Repository | Owner choice of private reporting channel and public contact, plus explicit approval to publish | Review commit author metadata and visibility, enable private vulnerability reporting or provide a private alternative, confirm license and third-party notices. |

Use an authorized signing machine or protected signing service. Never upload a private key, PFX, password, token, Apple app-specific password or hardware PIN to chat or Git. The signing helpers expect provider access on the signing host. See the [signing instructions](../installers/README.md).

## Evidence and limits

* **Windows compatibility.** Wine on Linux executed the real packaged Windows Node binary, the x64 NSIS installer, command launcher and test suite. Uninstall removed the launcher and runtime while preserving an unrelated file. The Linux PowerShell parser checked tray, socket and toast scripts. This does not exercise Windows Forms, the Windows certificate store, a real user's execution policy, WinRT, UAC or SmartScreen.
* **Mac layout.** The portable layout check verifies both Mach-O headers and licenses, parses the menu script as JavaScript, simulates Darwin x86_64 and arm64, checks a home path with spaces and rejects unsupported architectures and existing installs. The launcher tests substitute a host runtime. Cocoa, Gatekeeper, pkgbuild, keychain signing and actual Mac execution remain unverified.
* **Supply chain.** Node v24.24.0 archive hashes matched all four pinned entries and the signed upstream SHASUMS256 manifest. GnuPG validated the signature against the Node release-keys repository keyring, fingerprint 5BE8A3F6C8A5C01D106C0AD820B1A390B168D356. The keyring was obtained over HTTPS without an independent trust ceremony. Verify upstream advisories and signer trust again at release time.
* **Repository hygiene.** A limited scan of tracked history found no matches for common private key headers, selected provider token formats or full dashboard token links. npm audit --omit=dev reported no known advisories for the installed dependency. Neither check guarantees absence of secrets or vulnerabilities. npm audit does not cover the bundled interpreter, system helpers or installer tools.
* **Signing.** Windows and Apple signing command orchestration was tested with stand-ins, including negative paths. Linux detached signature creation and verification ran against a disposable test identity. No production identity was present on the Linux host.

## Security findings and disposition

| Priority | Finding | Disposition |
| --- | --- | --- |
| High | Other local processes could consume a credentialed upstream proxy identity or generate interactive requests. | Per-run authentication is automatic for credentialed upstreams and --ask. Unauthorized HTTP and CONNECT receive 407 before policy evaluation. Use --proxy-auth in other modes. Clients with access to the child's environment may still reuse the secret. |
| High | A failed signing step could leave an unsigned or unverified output with a signed filename. | Verify staged output before creating the final name, check the selected identity, refuse overwrites and clean temporary files. Reverify final checksums and signatures before publication. |
| High | Proxy settings are voluntary. A tunnel can carry multiple requests and unrelated local software may share access. | Scope limitation. Never market this as mandatory host-wide enforcement. Use separate OS isolation for untrusted agents. |
| Medium | Dashboard links grant session access, including decisions or persistent edits if enabled. | Loopback, per-session token, origin and Host checks, script hash, bounded input and explicit modes. Keep terminal history and browser access private. |
| Medium | Audit files and profiles are user-controlled. Same-user software may read or change them. | Use trusted private directories, retention limits and restrictive permissions. No tamper-proof guarantees. |
| Medium | Device sampling, chart aggregation and private runtime updates have operational limits. | Record dropped coverage, OS privileges and retention in deployment guidance. Rebuild for runtime security updates. Test sustained traffic before broader rollout. |

Release candidates must be rebuilt from a reviewed commit and checked on the target hosts. Follow [RELEASE.md](../RELEASE.md) and retain the digest of each final artifact and the observed results.
