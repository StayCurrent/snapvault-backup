# Changelog

## 1.3.15 — 2027-01-02 (SnapVault Backup)

- **Mobile visual refresh:** the mobile settings page now has a dedicated hero with the SnapVault logo, an eyebrow, title, version tag, language switch, subtitle, feature chips and a framed gradient surface. The status panel gained a separate header strip, accent border and progress area; the disclaimer remains a standalone warning, while Scope, Privacy, Backup & restore and Data & credentials share one bordered information panel. The sponsorship card now uses the coffee icon.
- **Restore merges into the current vault:** mobile no longer creates a `SnapVault Restored/...` folder. After downloading and SHA-256-verifying every object in hidden staging, files are written at their original relative paths. Missing files are restored, identical files are skipped, and files that exist only in the current vault are left untouched. A differing file at the same path is kept and the restored version is saved beside it as `name (恢复冲突 recovery-point-time).ext`; existing folder/file collisions produce marked conflict directories or files without replacing the existing entry.
- **Overwrite option:** the restore confirmation now offers “用恢复版本覆盖现有同名文件 / Overwrite existing files with the restored version”. It is off by default. When enabled, differing existing files are replaced by the restored version; identical files are still skipped, and directories are still never deleted or replaced. The restore notice reports restored files plus overwritten, conflict-copy, conflict-directory and skipped counts.
- **File-level backup reporting:** live progress and the completion notice now include added, modified and deleted file counts alongside the total backed-up file count. A newly added file is reported as added even when its content reuses an existing object and the uploaded-object count is zero; this fixes the misleading “no new uploads” case for duplicate or empty-content new files.
- **Readable backup folder names:** new folders use local date + timestamp with milliseconds + origin + mode, for example `2027-01-02_204500123_移动端_全量` or `2027-01-02_204500456_桌面端_增量`. Historical compact and dashed folder names remain readable and restorable.
- **README:** the bilingual introduction now states that desktop and Android/iOS mobile apps are both available; the interface section adds mobile overview and information-panel previews rendered at 390px width from the current plugin styles, including the new restore rules and app notes.
- **Tests:** 20 test files / 116 tests pass; typecheck and production build pass. Added coverage for in-place merge, identical-file skipping, default conflict copies, numbered conflicts, explicit overwrite, directory/file conflicts, legacy folder names, the duplicate-content new-file report and README mobile screenshots. Published as GitHub Release 1.3.15 on 2027-01-02; the 1.3.14 Release entry was removed while its Git tag was retained.

## 1.3.14 — 2027-01-02 (SnapVault Backup)

- **File counts in the primary messages:** the mobile live status now labels its counter “已处理 X / Y 个文件 / X / Y files processed”, and the backup completion notice leads with “已备份 N 个文件 / N file(s) backed up” using the committed snapshot's manifest. Uploaded objects and reused files remain secondary details, so the number of backed-up files is always explicit.
- **Restore result reports its count:** the success notice after a mobile restore now states how many files were restored and which recovery point time supplied them, together with the new folder destination.
- **Choosing the right recovery point:** the restore dialog now explains that restore reproduces only the chosen time point. If a file was deleted after an earlier backup, the user must choose a point created before that deletion; a newer point made after the deletion correctly does not contain it. Each recovery point now shows its source device and can expand a “文件变化 / File changes” list of files added or deleted relative to the previous available recovery point. This makes a newly backed-up file visible in the earlier point and visible as deleted in the later point.
- **Always list all backup sets:** `listRecoveryPoints` previously scanned other backup sets only when the current plan had zero local points. Because of that, recovery points created by another phone, install or backup series could be hidden whenever the current plan already had points of its own. It now always discovers readable backup sets and merges their points, sorted by creation time. Restoring a point from another set through the current plan is covered by a regression test.
- **Restore behaviour:** no merge or resurrection is performed. Restore remains point-in-time and still creates a new folder without overwriting current notes. The deleted-file recovery path is covered by a regression test: a new file enters an incremental point, is deleted from the live vault, a later incremental point records the deletion, restoring the earlier point brings the file back, and restoring the later point does not.
- **Tests:** 20 test files / 110 tests pass; typecheck and production build pass. Published as GitHub Release 1.3.14 on 2027-01-02; the 1.3.13 Release entry was removed while its Git tag was retained.

## 1.3.13 — 2027-01-02 (SnapVault Backup)

- **Clearer upload progress wording:** mobile no longer displays the ambiguous “已上传 0 个对象 / 0 object(s) uploaded” during common incremental runs. The live status panel and the completion notice now say “没有新增对象需要上传 / no new objects needed uploading” when no new content objects were uploaded, and add “复用已有内容 N 个文件 / N file(s) reused from existing backup data” when files reused content already at the target. When new objects are uploaded, the label is “新增上传 N 个对象 / N new object(s) uploaded”; uploaded bytes are labelled “新增数据 / new data”.
- **Why zero is valid:** SnapVault deduplicates content by SHA-256, and incremental backups reuse unchanged files. A run can therefore record every scanned file in a new recovery point while uploading zero new data objects. The file progress still shows processed/total files, and the completion notice includes the full snapshot file count.
- **Progress plumbing:** backup progress events now carry the engine's existing `reusedObjects` count so the mobile status area can explain reuse without adding extra work or changing backup, verification, restore or retention behaviour.
- **Tests:** 20 test files / 108 tests pass; typecheck and production build pass. Extended live-progress coverage to assert an unchanged incremental run reports zero new objects while reusing both files. Published as GitHub Release 1.3.13 on 2027-01-02; the 1.3.12 Release entry was removed while its Git tag was retained.

## 1.3.12 — 2027-01-02 (SnapVault Backup)

- **Live mobile status area:** the mobile settings page now has a status panel that stays visible above the plans. While a backup, verification or restore runs, it shows the plan name, phase, processed/total files, uploaded objects and bytes, current path and a progress bar. While idle it summarises enabled plans, the latest success, unfinished attempts and plans with errors. Progress is painted in place, so per-file upload events no longer rebuild the whole settings page or every plan card.
- **Flatter backup-plan cards:** plan entries no longer use the heavy raised-card shadow. They now use a low-contrast background, subtle border and smaller corner radius, so the plan list sits inside the page instead of protruding from it.
- **Delete requires entering Edit:** the destructive Delete action was removed from each plan card's primary/manage action row. It now appears only in the footer of the Edit plan dialog (only for an existing plan), still behind a danger confirmation that explains that saved cloud backups and readable folders are kept while local credentials are cleared.
- **One restore vocabulary:** “恢复到知识库 / Restore into vault” has been replaced by “从备份恢复… / Restore from backup…”. The recovery-point dialog and its confirmation now use the same “从备份恢复 / Restore from backup” wording as desktop.
- **Desktop-aligned explanatory content:** mobile now shows the same disclaimer, backup-and-restore explanation, data/credential privacy notes and optional Afdian support card as desktop. The explanatory cards explicitly state that mobile supports only Alibaba Cloud OSS and S3-compatible storage (no local folders/NAS), and the page points users who need end-to-end encrypted multi-device sync to the SnapVault Sync plugin.
- **Tag-style identifiers:** the loaded version is shown as a compact tag chip with a tag icon, and OSS / S3 targets use the same tag treatment instead of an undifferentiated badge. The target tag still names the bucket/prefix/region beside it.
- **Recovery-point polish:** refresh is ignored while a per-point verification is running, preventing the list from being reloaded mid-action.
- **Tests:** 20 test files / 108 tests pass; typecheck and production build pass. Added coverage for live backup/verification/restore progress and updated the static UI assertions. Published as GitHub Release 1.3.12 on 2027-01-02; the 1.3.11 Release entry was removed while its Git tag was retained.

## 1.3.11 — 2027-01-02 (SnapVault Backup)

- **Mobile interface refresh:** the page heading now carries the version and the always-visible `简体中文 / English` switch in one compact header. After a plan exists, the large full-width “New backup plan” call-to-action is no longer pinned at the top; the action moves below the plan cards, while an empty-state card still offers it prominently.
- **Grouped, compact plan editor:** plan name, object-storage connection settings and backup/schedule/retention settings are separated into visual groups. The connection group is expanded for new plans and collapsed for existing plans; the backup group has a native heading and the action row is a sticky, compact footer. Native `Setting` rows remain in use for the connection toggle and all inputs.
- **Confirmations everywhere they matter:** “Back up now”, “Restore into vault” (specific recovery point), expired-backup cleanup and plan deletion now open a confirmation modal. Restore confirmation names the exact recovery-point time, file count and size and states that files go into a new vault folder without overwriting existing notes.
- **Recovery-point center:** the old “Verify” action is now “验证恢复点 / Verify recovery points”. It opens a modal that lists cloud recovery points (time, full/incremental mode, file count, size, readable folder when present, and last verification result), with per-point Verify and Restore actions. Recovery points can now be verified and restored individually through new controller methods.
- **Dismissible error alerts and clearer labelling:** a failed backup is shown as a titled red alert with a close button; dismissing it hides that specific error while leaving the incomplete-backup safety warning. Starting a new backup attempt clears the previous error immediately. The error text now includes the failing HTTP method and underlying exception.
- **Transient DNS/network retry:** the mobile transport retries DNS failures such as `UnknownHostException / Unable to resolve host / No address associated with hostname` with 800 ms, 2 s and 4 s backoff; read-only GET/HEAD requests also retry generic network failures. The screenshot's error was a DNS resolution failure for the correct OSS endpoint, not a credential or configuration error. A full-only plan now forces a full run when “Back up now” is pressed.
- **Tests:** 20 test files / 107 tests pass; typecheck and production build pass. Added transport retry tests, recovery-point verification/restore coverage and static UI assertions. Published as GitHub Release 1.3.11 on 2027-01-02; the 1.3.10 Release entry was removed while its Git tag was retained.

## 1.3.10 — 2027-01-01 (SnapVault Backup)

- **Mobile backup HEAD workaround:** verification passed with GETs while the first backup failed with the generic OSS network error. Backup performs remote object existence/size checks with HEAD before uploading; mobile `requestUrl` bridges can mishandle HEAD's empty response body. Mobile OSS targets now use a one-byte ranged GET (`Range: bytes=0-0`) for `head()` metadata instead of HEAD, parsing size from `Content-Range` (or `Content-Length` when the server returns 200) and treating 404 as missing. Desktop keeps HEAD.
- **Saved credentials on edit/test:** opening an existing plan no longer requires re-entering credentials just to test a target. If all credential inputs are left blank, “Test connection” uses the plan's saved SecretStorage credential; the fields show saved-status descriptions/placeholders, and partially filled credentials still require both ID and Secret. Secrets are still never echoed into the UI.
- **Clearer errors:** transport exceptions now include the request method and the underlying error message (`无法连接阿里云 OSS（METHOD）... 错误：...`) so a future failure identifies the exact failing request instead of only saying “check network and Endpoint”. A failed backup's card error is labelled “上次备份错误” to distinguish it from a successful verification result.
- **Tests:** added ranged-GET head coverage (verifies no HEAD requests are issued in mobile mode), saved-credential lookup coverage, and static assertions for the new mobile options and UI fallback. 20 test files / 103 tests pass; typecheck and production build pass. Published as GitHub Release 1.3.10 on 2027-01-01.

## 1.3.9 — 2027-01-01 (SnapVault Backup)

- **Single-file desktop runtime:** `src/desktop-main.ts` is built with Node platform and embedded into `main.js` as a source string through the esbuild virtual module `virtual:snapvault-desktop`. On desktop, `main.js` publishes the Obsidian API and compiles the embedded CommonJS program with Node's `Module._compile`; mobile never compiles it and requests no Node built-ins. `desktop.js` is no longer read or required at runtime, so installing or updating only needs the three standard Obsidian files: `main.js`, `manifest.json`, `styles.css`. `desktop.js` is still emitted as an optional build/debug artifact.
- **Why this was necessary:** the user's desktop vault contained only the three standard plugin files produced by Obsidian's normal install/update flow. The split `main.js` + `desktop.js` design therefore failed with “desktop runtime unavailable” even after the absolute-path loader fix in 1.3.6. Embedding the desktop runtime removes the extra-file dependency for good.
- **Mobile OSS DELETE signature fix:** the 1.3.8 diagnostic StringToSign showed that the mobile Obsidian bridge adds `Content-Type: application/x-www-form-urlencoded` to bodyless DELETE requests after the plugin signs them. Bucket listing, PUT and GET had already succeeded; only the probe DELETE failed with `SignatureDoesNotMatch`. The mobile OSS target now explicitly sets and signs that Content-Type for bodyless non-GET/HEAD requests (including DELETE), keeping the wire headers aligned with the OSS V1 signature.
- **Tests:** added `tests/embedded-desktop.test.ts`, which loads the built `main.js` in a CJS module context with no `desktop.js` file and verifies that the desktop implementation is instantiated without resolving an external desktop file. Added an in-memory mobile bridge test that injects the default DELETE Content-Type; without the compatibility header the DELETE fails with `OSS_SIGNATURE`, and with it the connection test succeeds. 20 test files / 102 tests pass; typecheck and production build pass. A mobile-entry smoke test confirms no Node built-ins are requested. Published as GitHub Release 1.3.9 on 2027-01-01.

## 1.3.8 — 2027-01-01 (SnapVault Backup)

- **Mobile OSS header-mode fallback:** 1.3.7 stopped sending the separate `contentType` option, but the mobile OSS connection still failed on the user's device. 1.3.8 now starts with headers-only as before; if a body request receives an OSS `403 SignatureDoesNotMatch`, the transport retries once with the `contentType` option set and the duplicate `Content-Type` header removed, then remembers the mode that worked for later requests. If the remembered mode starts failing it falls back to headers-only again. Non-signature 403 responses are not retried.
- **Diagnostics for the remaining failure:** the test-connection error now names the failing stage (`列举 Bucket`, `写入测试对象（PUT）`, `读回测试对象（GET）`, `删除测试对象（DELETE）`). For `SignatureDoesNotMatch`, the message includes the OSS `RequestId` and the server's `StringToSign` when the response contains it, otherwise the locally signed `StringToSign`, so the exact header/resource difference can be identified. Any `x-oss-security-token` line is redacted.
- **Why the 1.3.7 comparison was incomplete:** SnapVault Sync's connection test only performs a read-only ListObjects request; it does not exercise the body-bearing PUT path that Backup's connection test does. A Sync test-connection success therefore does not prove that Backup's upload signature can succeed.
- **Tests:** transport tests now cover headers-only, signature-triggered parameter-mode retry, mode reuse and non-signature 403 behavior; OSS tests cover the named connection stage and diagnostic string. 19 test files / 100 tests pass; typecheck and production build pass. Published as GitHub Release 1.3.8 on 2027-01-01.

## 1.3.7 — 2027-01-01 (SnapVault Backup；已发布，未解决移动端 OSS 签名失败)

- **Mobile OSS signature fix:** `ObsidianHttpTransport` no longer passes the separate `requestUrl` `contentType` option while also sending a `Content-Type` header. On mobile the native bridge can add or normalize a second content type, so the headers OSS receives no longer match the headers signed for OSS Signature V1. The transport now passes only `headers` and `body`, matching the working SnapVault Sync mobile OSS transport. The mobile OSS path continues to omit `Content-MD5`.
- **Why Sync could pass while Backup failed:** Sync's “test connection” is a read-only ListObjects request. Backup's test connection first lists, then writes a temporary probe object, reads it back and deletes it; the upload path is the request that carries a body and the problematic content-type combination. Backup also labels `SignatureDoesNotMatch` as “请检查 AccessKey Secret 是否正确”, which makes a wire-header mismatch look like a credential problem.
- **Tests:** added `tests/obsidian-http.test.ts`, which captures the `requestUrl` parameters and verifies that `Content-Type` is sent only in `headers`, never as a separate `contentType` option, and that bodyless requests do not gain a content type. 19 test files / 97 tests pass; typecheck and production build pass. Published as GitHub Release 1.3.7 on 2027-01-01; it did not resolve the user's mobile OSS signature failure.

## 1.3.6 — 2027-01-01 (SnapVault Backup)

- **Desktop runtime loader fix:** desktop previously tried `manifest.dir` (for example `.obsidian/plugins/snapvault-backup`, which is relative to the vault) directly with `require()`. Electron's renderer require is not anchored to the vault, so that failed with “Cannot find module '.obsidian/plugins/snapvault-backup/desktop.js'”. main.js now resolves the plugin directory against `adapter.getBasePath()` / `adapter.getFullPath()` and only requires absolute paths, with `createRequire` and a direct CommonJS compile as fallbacks. desktop.js also reads the Obsidian API from a global supplied by main.js (build-time alias `src/platform/obsidian-runtime.ts`) instead of resolving the virtual `obsidian` module from a Node module scope, and failures list every attempted path and loader.
- **Native Settings row for OSS/S3 connection parameters:** the mobile plan editor and desktop plan editor no longer render a custom accordion header. Instead, the connection group is a standard Obsidian `Setting` row (“OSS / S3 连接参数” with a connection summary) plus a native button labelled “展开 / Expand” that toggles to “收起 / Collapse”. The input fields sit in a hidden container below the row; `aria-expanded` / `aria-controls` are still set. This targets the iOS rendering issue where the custom accordion header was not visible in 1.3.5 even though 1.3.5 was confirmed loaded (version heading and language buttons visible), while the plan name and backup-scope rows rendered normally.
- **Same behaviour as before:** the mobile connection row remains directly below “计划名称” and above “备份内容”; the desktop row sits under “目标类型” and the Local/NAS selection stays outside the group. Fields start collapsed. 1.3.2's mobile OSS request-header compatibility is unchanged.
- **Tests:** static assertions now cover the native `Setting` row, the hidden container and the toggle button instead of the removed custom accordion. 18 test files / 95 tests pass; typecheck and production build pass. Published as GitHub Release 1.3.6 on 2027-01-01.

## 1.3.5 — 2026-12-31 (SnapVault Backup)

- **Visible language switch on mobile:** the mobile settings page now shows both language choices as always-visible “简体中文 / English” buttons with an active state and `aria-pressed`. Switching re-renders the page immediately and persists the choice; opening a dropdown is no longer required.
- **Visible version number:** the mobile settings heading shows the loaded version, for example “备份概览 · v1.3.5”.
- **Includes the local-only 1.3.3 and 1.3.4 changes:** connection accordion on both mobile and desktop entries, mobile row placed below Plan name, explicit Expand/Collapse labels, and the 1.3.2 mobile OSS request-header compatibility. 1.3.3 and 1.3.4 were not separately published.
- **Verification:** 18 test files / 95 tests pass; typecheck and production build pass; version metadata and built bundles align on 1.3.5. Published as GitHub Release 1.3.5 on 2026-12-31.

## 1.3.4 — 2026-12-31 (SnapVault Backup；包含在 1.3.5 发布)

- **Loaded-version indicator:** the mobile settings page heading now appends the loaded manifest version, for example “备份概览 · v1.3.4”. If a device still shows only “备份概览” without a version, or still shows “SnapVault Backup”, the running `main.js` is older than 1.3.4. This makes copy-path and plugin-restart issues visible without inspecting files.
- **No functional change:** the 1.3.3 accordion placement and Expand/Collapse labels, and the 1.3.2 mobile OSS request-header compatibility stay unchanged.
- **Verification:** 18 test files / 95 tests pass; typecheck and production build pass; version metadata and built bundles align on 1.3.4. Not published separately; included in GitHub Release 1.3.5 on 2026-12-31.

## 1.3.3 — 2026-12-31 (SnapVault Backup；包含在 1.3.5 发布)

- **Connection accordion on both entries:** the collapsible OSS/S3 connection group is now also available in the desktop plan editor. Target type / Local-NAS selection remains outside the group, so desktop users can still switch destinations; OSS/S3 fields start collapsed.
- **Mobile row placement and affordance:** the mobile accordion row now sits directly below “Plan name” instead of being the first content element before it. Both desktop and mobile show an explicit “展开 / Expand” label that changes to “收起 / Collapse” and an aria-expanded state. This removes dependence on which Obsidian entry a HarmonyOS-compatible wrapper reports (mobile vs desktop).
- **OSS header compatibility:** the mobile entry keeps the 1.3.2 Android-safe OSS request path (no Content-MD5, explicit Content-Type); the desktop entry keeps its existing OSS behavior.
- **Verification:** 18 test files / 95 tests pass; typecheck and production build pass; version metadata and built bundles align on 1.3.3. Not published separately; included in GitHub Release 1.3.5 on 2026-12-31.

## 1.3.2 — 2026-12-31 (SnapVault Backup)

- **Mobile OSS connection fix:** mobile Alibaba Cloud OSS requests now omit `Content-MD5` and pass the signed `Content-Type` explicitly to Obsidian's `requestUrl`. On Android the request bridge can drop `Content-MD5`, which made the V1 signature differ from the request OSS received. Desktop keeps `Content-MD5` and its existing behavior. Regression tests now verify signatures with a strict in-memory OSS and simulate a bridge dropping `Content-MD5`: the desktop/default path is rejected while mobile mode passes.
- **Mobile OSS/S3 connection parameters:** the mobile plan editor now places only the cloud connection fields in an accordion that is collapsed by default. Clicking the header (or Enter/Space) expands protocol, region, bucket, prefix, endpoint, AccessKey ID, AccessKey Secret and optional Security Token; backup scope, readable folders, schedule and retention remain visible outside the group.
- **Mobile connection errors:** test-connection and save error messages now appear at the bottom of the mobile plan editor, immediately above the Cancel / Test connection / Save row. Empty error containers are hidden.
- **Verification:** 18 test files / 95 tests pass; typecheck and production build pass; version metadata and built bundles align on 1.3.2. Published as GitHub Release 1.3.2 on 2026-12-31.

## 1.3.1 — 2026-12-30 (SnapVault Backup)

- **Settings headings:** removed the plugin name from settings headings on desktop and mobile. The desktop hero title and the mobile settings page heading now use the neutral localized heading "备份概览 / Backup overview"; Obsidian's settings tab and sidebar still show the plugin name normally.
- **Regression coverage:** added static assertions that the desktop and mobile settings headings do not contain SnapVault.
- **Verification:** 18 test files / 93 tests pass; typecheck and production build pass; version metadata and built bundles align on 1.3.1. Published as GitHub Release 1.3.1 on 2026-12-30.

## 1.3.0 — 2026-12-30 (SnapVault Backup)

- **Unified desktop/mobile entry:** `main.js` is now the universal, pure-Web entry (browser platform) and `desktop.js` is the desktop implementation (Node platform). On desktop, `main.js` dynamically requires `desktop.js` with a `Module._load` fallback for isolated `obsidian` modules; mobile never loads Node file/path/crypto modules. `manifest.json` now sets `isDesktopOnly: false`.
- **Mobile OSS/S3 backup:** the Android/iOS entry supports only Alibaba Cloud OSS and S3-compatible targets; desktop keeps local/NAS, OSS and S3. Mobile settings provide a plan editor, language switch, Back up now, Verify, Restore into vault, Clean up expired, pause/enable, edit and delete. Plans/runtime live in per-vault localStorage; credentials stay in Obsidian SecretStorage and never enter localStorage. The first mobile run is full; later runs are incremental; the scheduler checks every 60 s while Obsidian is open; an interrupted `activeBackup` becomes an incomplete warning on the next startup.
- **Mobile verify/restore and discovery:** mobile reuses `BackupEngine`, `BackupRepository`, `materializeReadableBackup`, `applyRetention`, `verifySnapshotDeep` and `discoverBackupSets`. When the local plan has no snapshots yet (new device or lost state), verify/restore discover the newest recovery point at the target. Restore downloads and verifies every object into a hidden `.snapvault-restore-*` staging folder inside the vault, refuses hidden or existing destinations, then renames into a new visible folder (default `SnapVault Restored/<timestamp>-<id>`), cleaning staging on failure.
- **Hero single-language introduction:** Chinese mode no longer renders the extra English paragraph. The hero lead uses `tr()` exactly once; subtitle, companion note and chips follow the current language. Removed `.snapvault-hero-lead.is-english` CSS and added regression assertions.
- **Portable core:** replaced Node crypto in codec/signers with `@noble/hashes` (pure Web SHA-256/MD5/HMAC) and `globalThis.crypto` random bytes; split pure storage-path validation into `src/core/storage-paths.ts`; injected a `VaultSource` into `BackupEngine` (`createFsBackupSource` on desktop, `MobileVaultSource` on mobile with stable-read retries).
- **Mobile UI styles:** added theme-aware responsive styles for mobile settings, cards, warnings, actions and editor; S3 targets now display an S3-specific label.
- **Verification:** 18 test files / 92 tests pass; typecheck and production build pass; version metadata and built bundles align on 1.3.0 (`main.js`, `desktop.js`). Desktop local/NAS, OSS and S3 behavior is unchanged. Live OSS/S3 acceptance on real mobile devices and real accounts remains pending. Published as GitHub Release 1.3.0 on 2026-12-30.

## 1.2.1 — 2026-12-30 (SnapVault Backup)

- **Settings hero cross-promotion:** added one localized note after the Backup introduction explaining that SnapVault Backup handles scheduled backups and recovery points while SnapVault Sync is the companion plugin for end-to-end encrypted multi-device sync. The note uses existing `tr()` localization and appears once in each language mode.
- **Hero title polish:** the settings hero title uses the more restrained `1.55rem` size already present in the working tree, with matching responsive wrapping for the new companion note.
- **README family positioning:** preserved and released the bilingual SnapVault family block and SnapVault Sync links in both README languages; repo roadmap now records the confirmed next-version requirements.
- **Release consistency:** version metadata (`manifest.json`, `package.json`, `package-lock.json`, `versions.json`) and the committed `main.js` banner now align on 1.2.1. Added regression assertions so a stale committed bundle or mismatched version metadata fails the suite.
- **Documentation calibration:** updated the roadmap, privacy/security/architecture notes, usage-guide edition/scope notes, and added an explicit historical note for older 1.1.0 upload guides.
- 13 test files / 66 tests pass; typecheck and production build pass. Desktop local/NAS, Alibaba Cloud OSS and S3 Beta behavior is unchanged. Mobile Backup remains a later-version direction, not part of 1.2.1.

## 1.2.0 — 2026-12-25 (SnapVault Backup)

- Display name changed from SnapVault to **SnapVault Backup**; stable plugin `id` remains `snapvault-backup`, so existing installs, plans, credentials and recovery points update in place.
- Fixed legacy Aliyun OSS plans showing an empty Target type after the S3 target-type refactor. Option values now consistently use `local / aliyun / s3`; plans without `provider` normalize to `aliyun`, and saving/reopening keeps the correct selection.
- Includes the unified 1.1.2 feature set: stop/rollback backup, persistent incomplete-attempt recovery and warning, cleanup confirmation counts, single-run completion notice, S3-compatible Beta target type, and OS-mounted NAS path recognition.
- 13 test files / 64 tests pass; formal artifact name SnapVault Backup 1.2.0.

## 1.1.2 — 2026-12-23 (clickable overlay stop button)

- Fixed the progress-overlay **Stop backup** button appearing clickable but letting clicks pass through: the overlay root intentionally uses `pointer-events: none`, and the button did not override it. `.snapvault-progress-cancel` now sets `pointer-events: auto`, so clicking it reaches `cancelActiveBackup()` and aborts pre-commit upload work. The main-card Stop button was already outside the overlay and unaffected.
- Added a static regression assertion; 63 tests pass, typecheck/build pass. Cancellation still stops between files/uploads: the in-flight HTTP request may run until its own timeout before rollback completes.
- Added an experimental **S3-compatible object storage (Beta)** choice directly beside Local/NAS and Alibaba Cloud OSS in Target type. It uses AWS Signature V4; the existing Alibaba OSS native driver remains the default for old plans. Beta is explicitly labelled and must be tested on a non-critical bucket; real-provider validation and broader compatibility tests are still pending.
- Expanded the local target label to **Local folder / external drive / mounted NAS**. Windows UNC shares (`\\server\share\folder`) and OS-mounted SMB/NFS paths are recognized; OS/NAS client manages credentials. Direct SMB/WebDAV and real reconnect/performance acceptance remain separate future work.
- Added mounted-network-path unit coverage; 13 test files / 64 tests pass. No standalone Delete all backups action is planned: retention days + minimum recovery points + Clean up expired backups now cover the intended lifecycle.

## 1.1.1 — 2026-12-23 (backup cancellation, rollback and incomplete recovery)

- Backup progress overlay and expanded plan card now offer **Stop backup** during preparing/scanning/uploading. Cancellation stops further work, rolls back objects newly uploaded by that attempt when unreferenced by active or trashed manifests, and never deletes committed recovery points or shared objects.
- Runtime persists an `activeBackup` marker. Manual stop and ordinary failure record an incomplete attempt; an Obsidian exit/crash leaves the marker and the next startup warns that the previous backup is incomplete and asks for another backup soon. A successful commit clears the marker immediately and the main page clears the incomplete banner.
- Completed-task progress banners are announced once per run; language changes or other UI refreshes no longer replay “incremental backup complete”.
- Renewed retention wording: **Clean up expired backups now**. The confirmation dynamically reads current snapshots and shows expired-eligible vs protected recovery-point counts; completion reports removed count, freed bytes and protected count. It still only removes expired, non-minimum-count-protected data.
- Existing test suite: 63 tests across twelve files pass; typecheck/build pass. Generic S3-compatible storage, official mounted-NAS validation and their UI/docs changes remain planned for a later 1.2.0 milestone and are not included here.

## 1.1.0 — 2026-12-21 (plan import/export, transparent retention, bilingual README)

### Added — backup plan import / export

- Added **Import** and **Export** buttons beside **New backup plan**. Export opens a selection dialog with all plans checked by default, Select all / Clear all, live selected count and disabled-empty export.
- Versioned portable JSON (`snapvault-plan-export`, version 2) contains name, target config, backup profile, readable-folder mode, schedule and retention. `includesSecrets` is false by default and no credential provider is called. Opt-in `includeSecrets: true` adds `credentials` only to selected OSS plans and includes AccessKey ID, AccessKey Secret and optional Security Token as plain text with explicit UI warnings. Backup bytes, snapshot history, runtime history and backup-set IDs are never included. Legacy version-1 no-secret exports remain importable.
- Import uses the native local file picker (`.json`), then validates the whole document before changing anything. Malformed JSON, wrong format/version, malformed included credentials, empty/oversized lists, and any invalid plan reject the whole file. Valid imports preview each plan/target with checkboxes: all are selected by default and the user may select all, none, or any subset, including only one plan. Only selected plans are created with fresh IDs as **paused** plans; existing plans are never overwritten. Without included credentials OSS plans still require Edit + AccessKey before enabling; files that explicitly included credentials mark those OSS rows and save credentials to local SecretStorage only for checked plans the user confirms. `setPlanEnabled` still blocks OSS without stored credentials.
- Added `src/core/plan-transfer.ts`, `src/ui/plan-transfer-modal.ts`, core tests for export/import safety and static UI checks.

### Added — retention transparency and explicit purge

- `applyRetention` now reports pending trash recovery points, pending GC objects/bytes and trash manifests purged. Runtime records pending trash, pending GC and their bytes after each cleanup.
- Each expanded plan card shows `cleanupLine`: waiting-for-trash recovery points, objects waiting for GC, bytes they occupy, and last cleanup time. A clean result explicitly says nothing is waiting.
- Plan editor retention copy now states the real two-stage behavior: default 7-day trash grace + 7-day GC grace, only later successful backups (or manual purge) advance it; applies equally to local folders and Alibaba Cloud OSS; shared objects remain protected.
- Added danger-confirmed **Purge expired backups now / 立即彻底清理** (`purgeExpiredNow`, `applyRetention(..., { purgeAll: true })`). It skips both grace periods only for already-expired, non-minimum-count-protected recovery points, removes their readable folders, deletes unique hidden objects immediately, cleans orphan objects/markers, and keeps all retained/shared objects. It does not bypass OSS bucket versioning/WORM. Normal scheduled/manual backups keep the safety grace behavior.
- Expanded tests cover grace-stage statistics and force-purge retention of shared/retained data; OSS uses the same shared cleanup path and OSS object deletion/list timestamps (no live OSS credential test was available).

### Changed — README and UI

- README now separates **中文介绍** and an English introduction placed directly after it, with an English-interface screenshot and Chinese/English feature descriptions. Added the 1.1.0 import/export, pending-cleanup status and manual deep-purge explanations.
- Added `assets/screenshots/settings-overview-en.png` and refreshed the Chinese overview with 1.1.0 Import/Export toolbar. Homepage images are rendered previews using the actual 1.1.0 stylesheet and interface copy; plan editor/sponsor images remain Obsidian captures. Paths are demo values.
- English mode no longer repeats the long description: the English-only secondary paragraph is rendered only for Chinese/bilingual mode.
- 63 tests across twelve files; package/manifest/lockfile/docs version 1.1.0.

### Fixed — Import button did not open the file picker in Obsidian

- Root cause: the toolbar Import button was a `<button>` whose click handler created a `display:none` `<input type="file">` with `document.body.createEl()` and called a programmatic click. Obsidian/Electron did not grant file-picker activation to that detached hidden input, so clicking Import appeared to do nothing.
- Fix (same version 1.1.0): the visible Import control is now a `<label>` with a real native `<input type="file" accept=".json,application/json">` directly overlaid across the button area (`position:absolute; inset:0; opacity:0; cursor:pointer`). The user's click lands on the native file input itself, so Electron opens the file picker without a programmatic click.
- The mounted input is reused and its `value` is reset after each selection, allowing the same export file to be selected again. Existing validation/preview/modal flow is unchanged. Focus feedback is provided with `:focus-within`; keyboard activation works on the native file input.
- Static compliance tests updated to require the native label/input overlay and forbid the old programmatic click; 60 tests still pass. No version bump beyond 1.1.0.

### Updated — choose which plans to import, and opt-in sensitive credentials (same version 1.1.0)

- Import preview is now a selection dialog with checkboxes, Select all / Clear all, live selected count and a disabled-empty confirm button. All detected plans are checked initially but only checked plans are passed to `importPlanConfigurations`; the user can import just one plan. Unselected plans and their credentials are never stored.
- OSS rows in the import preview are labelled `含凭据 / Credentials included` or `需填写凭据 / Credentials required`; when included credentials exist, the notice warns that the file contains plain-text sensitive data and states that only checked confirmed plans store them in local Obsidian SecretStorage. Imported OSS plans with stored credentials can then be reviewed and enabled; every import still starts paused.
- Export dialog adds a **default-off** sensitive option: “Also export OSS access credentials (sensitive, off by default) / 同时导出 OSS 访问凭据（敏感，默认关闭）”. When off, no credential store is read and `includesSecrets:false`; when on, selected OSS plans with saved credentials include AccessKey ID, AccessKey Secret and Security Token (if any) as plain text. UI shows how many stored OSS credentials will be included and turns warning red; notice reminds user to store/delete the file securely. Local plans never include credentials.
- Core `buildPlanExport/serializePlanExport` accept optional `{ includeSecrets, getCredential }`; `parsePlanExport` accepts v2 boolean includesSecrets plus legacy v1 (must be false), validates included credential shape and target kind, maps credentials to new plan IDs, and returns them separately from normalized `BackupPlan` data. `SnapVaultPlugin.importPlanConfigurations(selectedPlans, credentialsByPlanId)` validates selected plans, stores only matching selected OSS credentials via `setOssCredential`, then persists paused plans.
- Added tests for default-off provider not being called, explicit opt-in credentials (including STS token), legacy v1 compatibility, malformed/misplaced credential rejection, selected-only runtime import and SecretStorage persistence. 63 tests across twelve files; manifest/package still 1.1.0.
- README, Privacy, usage guide, architecture, release checklist and submission guide updated to explain selective import and opt-in plaintext credential export. No version bump beyond 1.1.0.

## 1.0.2 — 2026-12-20 (author identity)

- **Public author is now StayCurrent:** `manifest.json` `author` changed from the generic placeholder “SnapVault Contributors” to `StayCurrent`, with `"authorUrl": "https://github.com/StayCurrent"`. `package.json` adds matching `author` and homepage; version/lockfile/versions/docs synchronized to 1.0.2.
- The plugin behavior/UI and funding configuration are unchanged from 1.0.1: Afdian fundingUrl remains configured, sponsor card remains an external link only, neutral homepage and compact accordion plans remain.
- Tests assert manifest author/authorUrl and package author at 1.0.2; 54 tests across eleven files.
- After publishing the new GitHub Release, the Obsidian listing may still show Owner/Attribution from the community directory profile. Set Profile → Display name to StayCurrent if it differs, and wait for the directory to scan the new release.
- README refreshed for public users: shortened from 236 lines / ~31 KB of engineering notes to 85 lines / ~7 KB focused on features, screenshots, quick start and key limits. Added three real Obsidian 1.16.1 / SnapVault 1.0.2 screenshots under `assets/screenshots/` (main settings, local-target plan editor, sponsor/info section); disclosed local demo paths were replaced with illustrative values. Long-form details remain linked in docs.

## 1.0.1 — 2026-12-20 (homepage palette, form visibility, sponsor area)

### Fixed

- **Language selector no longer wraps in English:** visible English label shortened from “Interface language” to “Language”; picker is non-shrinking (`flex: 0 0 auto`), label/select/options are `white-space: nowrap`, and the native select min-width increased to 112px. The optgroup option contrast fix from 0.6.5 remains.
- **Local target no longer shows OSS fields:** 0.6.7 changed target/schedule visibility to `.is-collapsed` classes, but the CSS only covered `.snapvault-form-subgroup`, not the target `.snapvault-form-group`. Added `.snapvault-form-group.is-collapsed { display:none }`; Local now shows only destination folder, OSS shows only its region/bucket/prefix/endpoint/credentials, and unselected schedule groups stay hidden too.

### Changed

- **No more deep-green homepage:** hero uses a neutral theme-aware light surface via Obsidian `--background-primary/--background-secondary` with a subtle cool-blue tint/border; removed all fixed dark-green background colors. Text/subtitle use theme variables, brand medallion is a small brand-colored tile, chips/toggles use theme surfaces.
- **New backup plan CTA color separated:** `.snapvault-btn.is-primary.is-add-plan` (both normal and empty-state creation buttons) uses a vivid cobalt-blue gradient `#2563eb → #1d4ed8` instead of teal, clearly distinct from teal info/plan icons and existing teal primary actions.
- **Main settings sponsor area:** `renderSponsorCard(page)` at the bottom of the main page renders a warm, clearly labelled optional “Buy the author a coffee / 请作者喝一杯咖啡” card only if manifest `fundingUrl` is a valid HTTPS URL. The button is an ordinary `<a target="_blank" rel="noopener noreferrer">` to the configured Afdian URL, with a “Voluntary · no features unlocked · no payment inside the plugin” note. No image/QR, iframe, payment form or payment data handling. README/Privacy/funding guide disclose this in-plugin static support link.
- Version 1.0.1 across metadata/build/docs. Tests: 54 across eleven files, including no-wrap language picker, local/OSS collapse rule, blue CTA/neutral hero tokens, and compliant sponsor-card external-link checks.

## 1.0.0 — 2026-12-20 (first stable release candidate)

### Added

- **Optional public support page:** `manifest.json` now includes `"fundingUrl": "https://afdian.com/a/staycurrent"`. Added `.github/FUNDING.yml` with the same Afdian custom URL, package `funding`, README support link/disclosure, Privacy disclosure, and a Chinese funding guide covering mainland-friendly options and configuration.
- Funding remains entirely voluntary and outside the plugin: no QR code, donate button, payment form, paid tier, feature lock, or payment-data handling is embedded. Obsidian Community listing/GitHub show the external link; users can choose to visit Afdian. The author still needs to add the same URL under community Profile → Funding links.
- Version promoted to **1.0.0** across manifest/package/package-lock/versions/docs/build banner. `minAppVersion` remains 1.11.4. Full bilingual descriptions/keywords stay in README/hero; manifest keeps the approved 217-character English description without the redundant word “Obsidian”.
- Tests updated to assert manifest/package/funding metadata exact URL and version 1.0.0; 53 tests across eleven files.

### Release notes

- This is the first stable release candidate intended for the Obsidian Community directory. Automated typecheck/build/tests pass; real OSS round-trip and a manual desktop UI smoke test remain maintainer release checks and must not be represented as completed by the author unless actually done.

## 0.6.8 — 2026-12-20 (calmer homepage, emphasized plans, funding guidance)

### Changed

- **Simpler deep-green hero:** removed the bright multi-radial mint glow and dotted overlay; the hero now uses one restrained deep forest-green gradient (`#173d3c → #1b4c47 → #1d5750`) with a subtle low-contrast border/shadow. Padding and muted English lead text were reduced slightly. The brand medallion and logo remain.
- **Backup plans are now the primary workspace:** moved the plan section directly below the hero (ahead of stats/disclaimer/info). Added a dedicated `snapvault-plans-section` highlighted panel, teal gradient archive icon, larger/tighter section title, and a live plan-count pill. The tinted background moved from the inner list to the outer section to avoid nested panels; card accent stripes, compact summary rows and click/keyboard accordion behavior remain. Mobile header becomes a two-column icon/copy grid with full-width New plan button.
- Added a Chinese funding guide (historical 1.1.0 documentation, later removed from the current tree) covering compliant ways for a mainland developer to accept voluntary tips: 爱发电 as a mainland-friendly public support page, GitHub Sponsors if eligible, or Ko-fi/BMC where payment rails work. No in-app QR/payment UI was restored; manifest currently has no fundingUrl until a real public URL exists. Once provided: add `fundingUrl` in manifest, add same URL under community Profile → Funding links, optionally link in README, bump version and publish new GitHub Release.
- Documentation version references synced. Typecheck/build pass; 53 tests across eleven files still pass.

## 0.6.7 — 2026-12-20 (Obsidian automated-review errors fixed)

### Fixed — blocking automated checks

- **`obsidianmd/no-static-styles-assignment`:** removed every direct `.style.*` assignment from plugin source. Progress overlay visibility now uses `.is-visible`; progress bar width uses `setCssStyles`; plan-editor/settings visibility uses semantic classes. Regression scan asserts zero `.style.` usages under `src/`.
- **`obsidianmd/settings-heading` (Setting.setHeading):** all six direct `<h2>/<h3>/<h4>` creations in the settings tab now use `new Setting(containerEl).setName(text).setHeading()` through `renderSettingHeading`, with dedicated classes and overrides to preserve the brand, disclaimer, plan section, empty state, info-card, and privacy styling.
- **`obsidianmd/description-no-obsidian`:** manifest description shortened to 217 ASCII characters and removes the redundant word “Obsidian”: “Back up your vault on a schedule. Choose full-only or full plus timed incremental backups, local folders or Alibaba Cloud OSS storage, and automatic cleanup of old recovery points to protect your notes from data loss.” README/hero retain the full supplied bilingual descriptions.

### Also cleaned (non-blocking warnings/recommendations)

- Progress overlay constructs DOM exclusively with Obsidian `createDiv` helpers, not `document.createElement`.
- Restore filename validation uses a code-point control-character check instead of a regex containing `\u0000-\u001f`.
- Scheduler/source retry timers prefer `window.setTimeout`/`window.clearTimeout` in Obsidian with a Node-test fallback.
- Removed four CSS `!important` declarations in favour of specificity; removed one unnecessary runtime type assertion.
- Removed deprecated legacy schedule inputs (`incrementalMinutes`, `dailyFull`, `fullEveryDays`, `runFullOnStartup`) from the public `createBackupPlan` API and updated test callers to explicit `BackupSchedule` objects. Raw saved-data migration in `validateBackupPlan` still accepts old data.json fields safely.
- Remaining non-blocking findings: Node `fs` use is inherent to writing destinations outside the vault (documented in README/Privacy); GitHub artifact attestations are an optional provenance recommendation for the release workflow, not a submission error.

- Tests: 53 across eleven files (updated description/compliance assertions + new static-review regression test).

## 0.6.6 — 2026-12-20 (ribbon icon root cause + compact accordion plans)

### Fixed

- **Ribbon icon washed-out/transparent root cause:** Obsidian assigns a custom icon's ID (`snapvault-logo`) as a CSS class on the generated SVG. Our hero container used the same `.snapvault-logo` class, so its mint color, border, background, fixed 52px size and shadow were applied directly to the ribbon glyph. Renamed the hero container to `.snapvault-brand-logo`; no CSS targets the custom icon class now, so the filled upward-arrow-in-shield inherits Obsidian's normal theme-aware ribbon color and 16px icon sizing. The hero mark now sits in a coordinated 58px glass medallion with a 36px glyph, soft gradient and inset highlight matching the teal hero.

### Changed

- **Backup plans are visually distinct and compact.** The plan list now sits in a tinted, bordered teal-accent panel; each plan card has a teal left accent, stronger border/shadow and compact 60px summary row showing icon, name, status badge, target and a Details chevron.
- **Accordion details:** chips, full status/runtime lines, verification/retention info, errors and all action buttons are hidden by default. Click the plan header or focus it and press Enter/Space to expand/collapse; only one plan stays open at a time. Keyboard focus outline and `aria-expanded`/`aria-controls` are provided. Live progress/status updates continue to target the existing elements while collapsed; active state remains visible via the status badge.
- Updated English/Chinese section hint. Tests: 52 across eleven files (two new settings layout tests for CSS class isolation and collapsed/expanded behavior).

## 0.6.5 — 2026-12-20 (logo visibility + language picker fixes)

### Fixed

- **Ribbon/hero logo could appear blank or transparent.** The custom monochrome SVG previously depended on stroke-only outline attributes. It now uses solid filled geometry with explicit `fill="currentColor"` (shield ring via even-odd, filled upward arrow head and rounded shaft). This renders in Obsidian custom-icon consumers that ignore/reset stroke presentation attributes, while still adapting to light/dark themes. Brand PNG/SVG artwork is unchanged.
- **Chinese/English switch showed a white blank native dropdown.** The dark hero select inherited pale text into the system-white option popup. Options now set explicit dark text on white and a mint checked state; the select blurs before the asynchronous language persist + re-render so the native popup closes cleanly.
- Regression assertions updated for filled logo geometry and explicit language-option contrast. Version 0.6.5; still 50 tests across ten files.

## 0.6.4 — 2026-12-20 (brand mark + ribbon shortcut)

### Added

- **SnapVault logo:** a bright upward backup arrow protected inside a shield, set on a deep teal rounded tile with transparent corners. Brand artwork lives in `assets/`: `snapvault-logo.svg` (editable 512 unit vector master), `snapvault-logo-1024.png`, `snapvault-logo-512.png`, and canonical `snapvault-logo.png`; README displays the mark.
- **Left ribbon access:** `onload` registers a theme-aware monochrome `snapvault-logo` via Obsidian `addIcon` and adds it with `addRibbonIcon`; clicking opens SnapVault settings. The settings hero now uses the same custom mark instead of the generic Lucide shield. Ribbon lifecycle is plugin-managed; users may reorder/hide it through Obsidian and still use Settings/commands.
- Added English/Chinese ribbon tooltip and fallback notice. Community-directory listing artwork is uploaded separately under Manage entry → Edit listing (not a manifest field).
- Tests: 50 across ten files, adding logo asset dimensions/RGBA format, custom `currentColor` SVG, and ribbon registration checks.

## 0.6.3 — 2026-12-19 (storage-saving readable modes)

### Added

- **Optional changed-files-only readable folders for incrementals:** `delta-markdown` (“仅本次变化的 Markdown”) and `delta-all` (“仅本次变化的全部文件”). They are separate choices; existing `markdown` and `all` plans keep their complete-copy-per-recovery-point behavior and no existing plan is silently changed.
- In a delta mode, a **full** backup folder still contains the complete eligible file tree. An **incremental** folder publishes only files added at a new path or whose content hash/size differs from the immediately previous snapshot. This includes attachments only in `delta-all`; `delta-markdown` limits changes to `.md` files.
- Deletions and renames remain authoritative in the checksummed hidden snapshots: a renamed/new path appears as added, while deleted paths are absent and recorded in manifest stats/previous chain. A delta incremental with nothing eligible to publish creates no empty folder; settings shows a dedicated status instead of a nonexistent folder name.
- Tests cover full delta folders staying complete, modified/added/deleted/renamed behavior, attachment filtering, zero-change delta incrementals, and unchanged older folders/internal versions. 49 tests across ten files.
- Version 0.6.3; metadata/guide synced. Choose the new option in Edit plan → Readable backup folders. Existing OSS plan configured as `all` continues complete copies until the user changes it.

## 0.6.2 — 2026-12-19 (compatibility fix)

### Fixed

- **Existing recovery points from 0.3–0.5 are readable again.** v0.6.1 tightened `backupFolderName` validation to only the new compact form (`20261219172820123_全量`) but historical checksummed manifests still contain the earlier readable-folder names (`2026-12-19_17-28-20.123_全量`). Reading such a manifest failed with “恢复点清单缺少有效的备份文件夹名称。”, blocking incremental backups, verification, restore, and retention for older plans. The validator now accepts both formats; new folders and new manifests still always use the compact format. Legacy names remain unchanged so manifest checksums and old readable folders stay valid, and retention can remove matched legacy folders.
- Added regression coverage for accepting a checksummed legacy manifest, rejecting unsafe/traversal names, and rejecting type mismatches. Version 0.6.2; 48 tests across ten files.

## 0.6.1 — 2026-12-19 (community-directory submission candidate)

### Marketplace compliance

- **Manifest description shortened to 226 ASCII characters**, a single English line ending with a period, within Obsidian's 250-character submission limit. The complete supplied Chinese and English descriptions and keywords remain in README, the settings hero, and package metadata.
- **Removed the in-plugin WeChat Pay QR donation card** and its embedded PNG/source module/CSS/translation strings from the community-directory build. 0.6.1 has no payment flow, funding button, advertising, sponsorship or in-app donation solicitation; manifest has no `fundingUrl`. The production `main.js` no longer contains donation markers or the old bundled QR image.
- Updated README, privacy statement, Chinese guide, release checklist and submission guide to describe the free, no-solicitation build accurately. Historical changelog entries for older versions are left intact.
- Rebuilt release artifacts for 0.6.1 and added marketplace compliance tests (description length/format, version, no fundingUrl/donation assets/strings/CSS).

## 0.6.0 — 2026-12-19 (MVP candidate, unreleased)

### Scheduling model

- **Two strategies sharing one full schedule:** `仅全量备份` (full-only) and `全量 + 定时增量` (full + scheduled incremental). Both expose the same full backup method fields. Hybrid adds an incremental interval; full-only hides it and manual backup only offers full.
- **Two full methods:** 
  - `interval`: every N minutes/hours/days on a fixed grid anchored to the first startup/enable. Missed periods coalesce to one full; the grid does not drift. Anchor is stored in runtime `scheduleAnchorAt`.
  - `startup-catchup`: at each Obsidian/plugin start, if `fullEvery` has elapsed since the last successful full (or none), schedule one full after `startupDelaySeconds`. With 1 day this means “if no full has run today, catch it up after startup delay”; today's completed full makes a later same-day restart skip. Startup-driven only; pending timer is in-memory and cancelled by pause.
- **Incrementals counted from each full:** `incrementalEvery` uses minute/hour/day unit values; due slots are `lastFullSuccessAt + k × incrementalEvery`, not previous incremental completion time. The next full takes priority. Validation rejects incremental interval greater than full interval.
- **Unit dropdowns:** all full/incremental intervals are numeric input + minute/hour/day list. Startup delay remains seconds as previously requested.
- **Migration:** v0.5 schedules normalize to the new shape (`dailyFull`/`runFullOnStartup`/`fullEveryDays`/`incrementalMinutes`), with runtime `scheduleModelVersion=2` and one fresh grace/anchor. Saving never starts a backup.

### Chinese / English interface

- Added persisted `language: "zh" | "en"` in plugin settings. Settings hero has an interface-language selector (简体中文 / English) and re-renders immediately.
- English dictionary/localizer covers dashboard, plan editor, backup and restore dialogs, progress overlay, status and schedule formatting; dynamic messages use `tr(zh,en)`.
- The important disclaimer now has a complete English version, plus English profile/status/time descriptions and major notices.
- Manifest description remains bilingual as supplied earlier; README includes Chinese/English descriptions and keywords.

### Tests

- 47 tests across ten files: anchored interval grid/catch-up, startup-check due only after elapsed interval, incremental anchored to each full, invalid incremental>full, migration defaults, i18n/English disclaimer/language persistence.

## 0.5.0 — 2026-12-19 (MVP candidate, unreleased)

### Added / Changed

- **Compact numeric backup folder names:** `YYYYMMDDHHmmssSSS_全量` / `_增量`, e.g. `20261219172820123_全量`. This follows the supplied example `20261219172820XX_全量` (20261219 = 19 Dec 2026) and keeps the previously required full millisecond precision in place of the XX placeholder. The compact `YYYYMMDD` date convention is also applied to the default plan name (`知识库备份 20261219`), UI date-time display (`YYYYMMDD HH:mm:ss`), verification notices, and default restore-folder suffix (`YYYYMMDDHHmmss`). Note: the messages wrote “YYYYDDMM”, but that would contradict the concrete example and produce 20261912 for 19 Dec 2026; implementation uses the example’s year-month-day order. If year-day-month is truly intended, change `formatDateYmd`/`makeBackupFolderName` only.
- **Top-right floating progress percentage:** during backup, verify, or restore, `BackupProgressOverlay` appends a compact fixed card to `document.body` showing task title, large percent, progress bar, phase, processed/total count, and current path. It remains visible after closing SnapVault settings or switching views; shows 100% briefly on success then hides, hides on failure/cancel, and is removed on unload. Phase-weighted 0–100 mapping (preparing 2, scanning/uploading 5–84, sealing 88, readable publishing 90–97, cleaning 98, done 100; verify/restore ratio×100).
- **Full-only strategy with configurable days.** Plan schedule now supports `strategy: "full-only"` with `fullEveryDays` 1–3650. It never schedules increments, and manual backup shows only the full option. Hybrid daily-full+increment remains default. Post-save grace uses days for full-only, minutes otherwise.
- **Startup full backup option.** `runFullOnStartup` + `startupDelaySeconds` (1–86400, default 10) per plan: after every Obsidian app start/plugin load, an enabled plan runs one full backup X seconds later, even if post-save grace is active. In-memory one-shot scheduler wakes early for it; disabling the plan before due cancels that session’s startup task. It is not queued repeatedly.
- **Add/Edit plan dialog redesigned for breathing room:** wider modal (860px/96vw, max 90vh scroll), single-column label-above-control rows, full-width inputs/dropdowns, explicit overflow/white-space overrides so long Chinese descriptions and placeholders never clip, grouped card sections and new schedule visibility controls. Changed target wording to “备份到的目标文件夹”.
- **Bilingual plugin description** in manifest (plain-text Chinese + English) and README. Package keywords include 备份、全量、自定义、本地目录、远程OSS目录 plus English terms. Settings hero shows both descriptions.
- Full-only/startup scheduler tests, date-format assertions, progress mapping tests, description/keyword tests. 44 tests across nine files.

## 0.4.0 — 2026-12-19 (MVP candidate, unreleased)

### Fixed / Changed

- **Saving never runs or prompts a backup.** Removed the automatic “立即备份” dialog after saving a new plan. Saving/editing any plan (including an already-overdue plan with history) postpones its next automatic run to at least one interval from save time. The user must explicitly press “立即备份…” on the card and confirm the mode picker. One-time `saveGraceVersion=2` migration protects upgraded overdue runtime states.
- **Backup editor redesigned.** The Add/Edit plan dialog now has a branded header and six grouped card sections (Basic info, Backup destination, Backup content, Schedule, Retention & cleanup), iconography, concise hints, compact warning, status/footer and consistent buttons.
- **Exact wording change:** “本地文件夹” / earlier “备份到的目标目录” → **“备份到的目标文件夹”** in the plan editor, target display, validation messages, local target description and docs.
- **Prevents old bundled copies from writing back into backups.** The settings profile now excludes `.obsidian/plugins/snapvault-backup/**` and legacy `.obsidian/plugins/snapvault/**` (own plugin code/config) so opening an old backup copy as a vault cannot run SnapVault from inside the backup and overwrite the real backup target.
- Guidance added for the earlier symptom “no .md files saved”: it was caused by working in a backup copy (`…\MyObsidian-backups\tmp`) that still contained SnapVault 0.1.0, not the real `MyObsidian` vault running 0.3.0; the old copy kept writing legacy `vs-*` objects. Use the real vault with an empty/new destination folder and verify timestamp folders appear under the new version.

## 0.3.0 — 2026-12-19 (MVP candidate, unreleased)

### Added / Changed

- **Commercial-grade settings dashboard.** New gradient brand hero, version badge, three live summary tiles (enabled plans, latest successful backup, running health), structured plan cards with icons/status pills/metadata chips/state panel, grouped primary/secondary/ghost/danger actions, redesigned empty state, three informational cards, privacy block and refined donation card.
- **Prominent disclaimer.** A clearly visible “严正声明” card states that SnapVault is not an official Obsidian backup plugin, that version differences may cause backup errors, and that users must maintain their own backups and verify restores. Mirrored in README/Chinese guide.
- **Default plan name** is now `知识库备份 YYYY-MM-DD` using the local date.
- **Label changed** from “本地文件夹” to “备份到的目标文件夹” in the plan editor, target display, validation wording, and connected-target description.
- **Timestamped readable backup folders.** Every successful backup publishes a complete readable folder directly under the chosen destination, named local time with milliseconds + type, e.g. `2026-12-19_16-58-03.427_全量` or `_增量`. Older folders are immutable point-in-time copies. Default contains the complete original `.md` source tree; `all` copies every selected file; `off` disables new visible folders. Visible folders contain only user files — no manifests, hashes, state or other internal files.
- **Internal namespace.** Checksummed manifests, objects and trash now live under dot-prefixed `.snapvault/<backup-set-id>/`, never mixed into readable folders or shown in SnapVault lists. Retention deletes expired snapshots' readable folders too (idempotent retry), while internal trash/GC grace rules remain. Publish failures remove only the partial new folder and never invalidate the committed checksummed recovery point.
- **Manual backup flow de-confused.** Plan cards no longer expose direct “全量备份/增量备份” action buttons. **立即备份…** opens a mode picker where Full and Incremental are radio-style options with descriptions; nothing starts until “确定并立即备份”. A successful new-plan save opens that prompt only after confirmation. Saving a new/enabled plan no longer auto-runs instantly: first automatic run waits at least one interval (`firstBackupAfter`), while manual backup remains available immediately; success clears the grace.
- Manifest v1 now includes a validated `backupFolderName`; 0.2 `readableMirror` config migrates to `readableBackups` on load. This is an unreleased test-build layout change: old internal `vs-*` folders from 0.1/0.2 are not migrated automatically.
- 40 automated tests across eight files.

## 0.2.0 — 2026-12-19 (MVP candidate, unreleased)

### Added

- **Readable Markdown source mirror.** An optional extra copy below `<backup-set>/mirror/latest/` keeps the latest snapshot's original `.md` files with their original relative paths and `.md` extension, so notes can be opened/copied directly from OSS or a local folder without restoring first. Default: Markdown notes only; `all` also mirrors attachments; `off` disables updates.
- Mirror reconciliation after each successful backup: changed/new `.md` files are written from verified snapshot objects, unchanged files are reused, deleted/renamed-away paths are removed, and stale mode leftovers/orphans are cleaned only inside SnapVault's own mirror prefix. `mirror/state.json` is written last; lost state or damaged mirror content self-heals on the next successful backup.
- Separate mirror status/error reporting and a deep progress phase (`mirroring`). Mirror failures are warnings and never invalidate an already committed recovery point; the next backup retries reconciliation.

### Clarified

- Versioned objects have always stored each file's complete original bytes, one object per file; Markdown was never cut into chunks or converted. The hash/extension-less object names are a content-addressed storage layer. The readable mirror is an additional convenience layer; snapshots remain the authoritative versioned backup and restore source.
- 38 automated tests (one new end-to-end readable-mirror test covering source paths/bytes, changed/deleted/renamed notes, mode switches, damaged mirror and lost state).

## 0.1.0 — 2026-12-19 (MVP candidate, unreleased)

Initial implementation from the confirmed 1.0 scope.

### Added

- Desktop-only Obsidian plugin with settings UI, plan editor, restore dialog, confirmations, and command-palette “back up all enabled plans”.
- Complete snapshot manifests with canonical checksum, content-addressed SHA-256 objects, deduplication, full/incremental modes, and manifest-last commits.
- Local directory target with atomic writes and put-if-absent semantics.
- Native Alibaba Cloud OSS target (Signature V1, Content-MD5, pagination, prefix discovery, conditional put, error mapping) using Obsidian `requestUrl`.
- Obsidian `SecretStorage` credentials per plan; local device state stored outside the vault.
- Serialized scheduler: daily full, configurable incremental interval, catch-up coalescing, bounded retry backoff, pause/resume.
- Safe retention with minimum kept points, trash manifests, reference-protected objects, GC tombstones, grace period, and corrupt-manifest abort.
- Restore to a new/empty folder outside the vault, selected-path restore, staging, SHA-256/size verification, no overwrite of non-empty destinations.
- Deep verification that downloads and hashes every unique object.
- Plugin identity renamed from the working title to **SnapVault** (`snapvault-backup`), including manifest/UI text, local state directories, SecretStorage IDs, compact format identifiers and CSS class names. There was no released data to migrate.
- Free-forever positioning; optional static “请作者喝杯咖啡 ☕” WeChat Pay QR card at the bottom of the settings page. The supplied PNG is embedded unchanged, requires no network or payment integration, and unlocks nothing.
- Privacy, security, architecture, OSS policy, Chinese user guide, release checklist.
- 37 automated tests covering engine, local integration, failure injection, retention, OSS signer/transport, schedule, settings, credential wrapper, local state, plugin runtime orchestration, and donation-image integrity.

### Explicit limitations

- No end-to-end encryption in 1.0.
- No Baidu Netdisk adapter yet.
- Desktop only; automatic backups only while Obsidian is open.
- No in-place restore, no mobile, no standalone CLI restore.
- Whole-file memory upload; no multipart yet.
- Not yet live-tested against a real OSS bucket or inside an Obsidian GUI session.
