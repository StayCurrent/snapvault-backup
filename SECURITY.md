# Security

SnapVault handles valuable notes and cloud credentials. Please report suspected vulnerabilities privately rather than opening a public issue with exploit details, vault content, or credentials.

Until a dedicated security contact is published with the repository, use the hosting platform's private vulnerability-reporting feature for this repository.

## Security model in 1.3.10

- Obsidian plugin for desktop and mobile (Android/iOS). Mobile supports only Alibaba Cloud OSS and S3-compatible object storage; local/NAS targets remain desktop-only.
- `main.js` is the universal entry. Since 1.3.9 the desktop implementation is embedded in `main.js` as a source string and compiled with `Module._compile` only when `Platform.isDesktopApp`; `desktop.js` is no longer required at runtime. Mobile never compiles the desktop program or executes Node file/path/crypto modules.
- No telemetry, no author server, no remote code, no auto-updater.
- Alibaba Cloud OSS uses HTTPS with Signature V1. Desktop uploads also send `Content-MD5`; mobile uploads sign without it because Android's Obsidian `requestUrl` bridge can drop the header. Since 1.3.8 the mobile transport tries headers-only first and, on an OSS `SignatureDoesNotMatch` for a body request, retries with the dedicated `contentType` option and no duplicate header; the working mode is remembered. S3-compatible storage (Beta) uses HTTPS with AWS Signature V4. Per-plan credentials are stored in Obsidian `SecretStorage`.
- Backups are not end-to-end encrypted. See [PRIVACY.md](PRIVACY.md).
- Manifests are checksummed over canonical JSON. Restore validates the manifest, rejects unsafe relative paths, stages outside the destination, and verifies every selected object's SHA-256 and size before publishing.
- Mobile restore stages every object in a hidden folder inside the current vault, verifies SHA-256 and size, refuses existing or hidden destinations, and only then renames the staging folder to a new visible folder. Failures clean staging and leave existing notes untouched.
- Mobile plans/runtime are stored in per-vault localStorage without credentials; credentials remain in Obsidian SecretStorage. New-device restore discovers recovery points from the target with the configured credentials.
- Retention validates all active manifests before deletion, moves expired manifests to trash first, protects referenced objects, and deletes unreferenced objects only after a second grace period.

## Out of scope

- A compromised desktop or mobile device, a malicious plugin with vault read access, or a compromised Obsidian installation.
- A cloud account or RAM credential that can read/delete the backup prefix. Use least privilege and provider-side versioning/lifecycle controls if you need protection from credential misuse.
- Lost SecretStorage keys or lost device state; backups remain on the target and can be discovered from a new device with target credentials.
- Availability while Obsidian is closed or offline.

## Hardening checklist before public release

Hardening still required: live OSS and S3 verification on desktop and real mobile devices, mobile/desktop UI acceptance testing, independent review of the signers, and dependency/license review.
