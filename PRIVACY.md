# SnapVault Privacy Statement

_Applies to SnapVault Backup 1.3.15. Last updated: 2027-01-02._

SnapVault is a local-first plugin for Obsidian on desktop and mobile. The plugin authors do not operate a server and do not receive your vault, credentials, usage data, or crash reports.

## Data the plugin processes

To create a backup, SnapVault reads the files selected by your backup scope:

- With **Notes and attachments**, ordinary vault files and attachments, excluding hidden paths (`.obsidian`, `.trash`, `.git`, other dot-directories) and system junk files.
- With **Notes, attachments and safe Obsidian configuration**, additionally safe files under `.obsidian`, while skipping `workspace.json`, `workspace-mobile.json`, cache/log/tmp directories, plugin cache/tmp/node_modules, and every `.obsidian/plugins/<id>/data.json`.
- Regardless of scope, symlinks/junctions are skipped and listed as warnings.

Each backup manifest contains file paths relative to the vault, file sizes, integer-modification timestamps, SHA-256 content hashes, a directory list, warnings, a device ID, your device name (OS hostname by default), the backup-set ID, timestamps and backup statistics. The manifest checksum covers these fields.

## Where data goes

- **Local target:** files and manifests are written only under the folder you select. No network call is made for this target.
- **Alibaba Cloud OSS:** the selected files, manifests, object metadata and request authentication are sent over HTTPS only to the endpoint derived from your bucket and region or to the HTTPS endpoint you explicitly configured. The OSS account and Alibaba Cloud handle that copy under their terms. You choose bucket, region and prefix.
- **S3-compatible object storage (Beta):** when you select this target, the selected files, manifests, object metadata and request authentication are sent over HTTPS to the configured bucket endpoint (the AWS S3 regional endpoint by default or your explicit HTTPS endpoint). The storage provider and its account handle that copy under their terms. You choose bucket, region, prefix and endpoint.
- **Mobile (Android/iOS):** mobile targets are limited to Alibaba Cloud OSS and S3-compatible storage; local/NAS targets are desktop-only. On mobile, a restore downloads and verifies the newest recovery point into a hidden staging folder inside the current vault, then publishes it as a new visible folder inside that vault. Backup data still goes only to the configured cloud target.
- **Readable backup folders:** when enabled, each successful snapshot is also published under the same target as a folder named `YYYYMMDDHHmmssSSS_全量/` or `_增量/` (compact local date/time with milliseconds + backup type), e.g. `20261219172820123_全量/`. The existing “complete Markdown”/“complete all files” modes publish a complete `.md` tree (or every selected file) for every recovery point. The 0.6.3 delta choices publish the complete tree for full backups but only added or content-modified files for incrementals relative to the immediately previous snapshot; deletions/renames remain in the hidden checksummed manifest. All copies go to the same target and are not a new destination or recipient. Internal metadata/objects live under `.snapvault/` and are not shown in SnapVault's backup lists.

## Progress display

On desktop, while a backup/verification/restore task is running, SnapVault shows a local progress card fixed in the top-right of the Obsidian window with a percentage, phase, and current file position. It stays visible if you close the SnapVault settings tab. The card is part of the plugin UI and is removed when the plugin unloads. On mobile, task status is shown inside the SnapVault settings page instead of a floating card. No progress data is sent anywhere.
- SnapVault has **no telemetry, analytics, ads, crash reporting, remote code loading, author server, or self-updater**.
- Obsidian's own software update and community-plugin delivery are not part of SnapVault and follow Obsidian's policies.

Backups in 1.3.15 on desktop and mobile are **not end-to-end encrypted**. The target stores note text, attachments, relative paths, device names and other manifest fields in readable form. Transport encryption and private bucket access control do not hide content from the cloud account or anyone who obtains its permissions. Use a local target on desktop if that is not acceptable.

## No payments or embedded advertising

SnapVault is free. Since version 0.6.1, the plugin has not included the earlier in-plugin WeChat Pay QR donation card or bundled image. It contains no payment flow, QR image, payment form, third-party ads, or account requirement. There is nothing to purchase and no payment information is read, uploaded, or stored.

Version 1.0.0 introduced the optional public support page through `manifest.json` (`fundingUrl`: `https://afdian.com/a/staycurrent`) and GitHub's `.github/FUNDING.yml`. The Obsidian community directory may display a funding link from that metadata. Since 1.0.1 the plugin's main settings page also renders a clearly labelled optional “Buy the author a coffee” card containing an ordinary external link back to the same manifest `fundingUrl`; it does not embed Afdian content. Clicking it opens Afdian in the browser; any payment is handled solely by Afdian and its payment providers under their terms. SnapVault does not embed a payment form, receive a payment callback, or know whether a user contributed.

## Credentials and local state

- OSS AccessKey ID, AccessKey Secret and optional STS token are stored as one opaque value in Obsidian's `SecretStorage`, keyed per plan and local vault. The S3-compatible target uses the same credential fields for its Access Key ID, Secret Access Key and optional session token. SnapVault does not put them in `data.json`, manifests, objects, URLs or log messages. Each client sends the access key ID in its authenticated request header and a derived signature; the secret is not transmitted.
- Since 1.1.0, Export backup plans writes a local JSON file containing the selected plan names, destination configuration, backup scope, readable-folder mode, schedule and retention. **Credentials are excluded by default.** Only when the user explicitly enables the sensitive-credentials option does SnapVault read the selected cloud plans' stored AccessKey ID, AccessKey Secret and optional Security Token and write them as plain text into that JSON. A file exported with that option enabled must be protected like a password and deleted after import; SnapVault never uploads it or includes credentials in telemetry/logs. Export never includes backup contents, manifests, recovery history or local runtime state. You choose where your browser downloads the file; treat local filesystem paths and bucket/prefix names in it as private configuration.
- On backup/verify/restore, the plugin reads the configured cloud credential into memory for that operation.
- Because `SecretStorage` has no delete method in the current API, removing a plan or switching it to local writes an empty value for that secret ID.
- On desktop, the runtime state file lives outside the vault (see README for per-OS locations). It contains device ID, device name, vault path, backup-set IDs, timestamps, error/status summaries and counters. It contains no cloud secret. When you uninstall the plugin, Obsidian may leave this state folder behind; you can delete the SnapVault folder under the stated OS location yourself.
- On mobile, plans and runtime history live in device-local localStorage under a key scoped to the vault name. This contains plan names, target configuration (bucket, prefix, region, endpoint, protocol), device ID/name, backup-set IDs, timestamps, counters, error summaries and readable-folder names; it does not contain AccessKey ID, AccessKey Secret, Security Token or note content. SnapVault does not sync this local state. Reinstalling Obsidian or clearing app data removes it, while backups at the target remain. Deleting a plan removes its mobile runtime entry and clears its SecretStorage credential value.
- Backup targets and any copies you make are under your control. Deleting a plan does not delete previous backups.

## Permissions and access

- The plugin reads the current vault through Obsidian's vault/file APIs (desktop filesystem APIs on desktop). On desktop it only writes backup data to targets you configure. On mobile, a restore also writes the verified copy into a new visible folder inside the current vault; it never overwrites an existing destination.
- It does not access the clipboard, microphone, camera, shell, other vaults, or unrelated folders. A local target is restricted to the folder you choose; cloud targets are restricted by the RAM policy or provider permissions you grant.
- The plugin makes no network request to any host other than the configured OSS or S3-compatible endpoint. The connection test creates, reads and removes one probe object under the configured prefix.

## Contact

This repository is the current project home. Report privacy questions through its issue tracker. Do not include vault contents or credentials in reports.
