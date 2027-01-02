import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const MOBILE_CLASSES = [
  "snapvault-mobile-settings",
  "snapvault-mobile-page",
  "snapvault-mobile-heading",
  "snapvault-mobile-language-setting",
  "snapvault-mobile-language-switch",
  "snapvault-mobile-language-option",
  "snapvault-mobile-lead",
  "snapvault-mobile-warning",
  "snapvault-mobile-warning-icon",
  "snapvault-mobile-empty",
  "snapvault-mobile-card",
  "snapvault-mobile-card-head",
  "snapvault-mobile-card-title",
  "snapvault-mobile-badge",
  "snapvault-mobile-meta",
  "snapvault-mobile-muted",
  "snapvault-mobile-error",
  "snapvault-mobile-connection-fields",
  "snapvault-mobile-actions",
  "snapvault-mobile-editor",
];

describe("desktop/mobile single-file distribution", () => {
  it("embeds the desktop runtime in main.js without requiring a separate desktop.js file", async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(root, "manifest.json"), "utf8")) as { version: string; isDesktopOnly: boolean };
    expect(manifest.isDesktopOnly).toBe(false);

    const mainSource = await fs.readFile(path.join(root, "src", "main.ts"), "utf8");
    expect(mainSource).toContain("Platform.isDesktopApp");
    expect(mainSource).toContain('import desktopBundleSource from "virtual:snapvault-desktop";');
    expect(mainSource).toContain('require("node:module")');
    expect(mainSource).toContain("getBasePath");
    expect(mainSource).toContain("moduleInstance._compile(desktopBundleSource, filename);");
    expect(mainSource).toContain("__SNAPVAULT_OBSIDIAN__");
    expect(mainSource).not.toContain("createRequire");
    expect(mainSource).not.toContain("readFileSync");
    expect(mainSource).not.toContain("require(candidate)");
    expect(mainSource).toContain("mountMobileBackup(this)");
    expect(mainSource).not.toMatch(/from\s+"(?:\.\/desktop-main|node:)/);

    const buildConfig = await fs.readFile(path.join(root, "esbuild.config.mjs"), "utf8");
    expect(buildConfig).toContain("snapvault-embedded-desktop");
    expect(buildConfig).toContain('contents: `export default ${JSON.stringify(source)};`');

    const desktopSource = await fs.readFile(path.join(root, "src", "desktop-main.ts"), "utf8");
    expect(desktopSource).toMatch(/from "node:path"/);
    expect(desktopSource).toContain("FileSystemAdapter");

    const controllerSource = await fs.readFile(path.join(root, "src", "ui", "mobile-backup-controller.ts"), "utf8");
    expect(controllerSource.match(/contentMd5: false/g)).toHaveLength(2);
    expect(controllerSource.match(/bodylessContentType: "application\/x-www-form-urlencoded"/g)).toHaveLength(2);
    expect(controllerSource.match(/headViaRange: true/g)).toHaveLength(2);
    const transportSource = await fs.readFile(path.join(root, "src", "platform", "obsidian-http.ts"), "utf8");
    expect(transportSource).toContain("private contentTypeAsParameter = false;");
    expect(transportSource).toContain("isSignatureMismatch(first)");
    expect(transportSource).toContain("this.toParams(request, contentType)");
    expect(transportSource).toContain("detail.slice(0, 300)");

    const banner = `/* SnapVault ${manifest.version} — MIT licensed. Built from source. */`;
    const mainBundle = await fs.readFile(path.join(root, "main.js"), "utf8");
    expect(mainBundle.startsWith(banner)).toBe(true);
    // The embedded desktop program is a string payload; it must not be a
    // top-level dependency of the universal bundle.
    expect(mainBundle).toContain("__SNAPVAULT_OBSIDIAN__");
    expect(mainBundle).toContain("embedded desktop runtime has no default export");
    expect(mainBundle.split(`SnapVault ${manifest.version}`).length).toBeGreaterThanOrEqual(3);
    expect(mainBundle).not.toContain("desktop-main");

    const desktopBundle = await fs.readFile(path.join(root, "desktop.js"), "utf8");
    expect(desktopBundle.startsWith(banner)).toBe(true);
    expect(desktopBundle).toContain("node:fs");
    expect(desktopBundle).toContain("node:path");
    expect(desktopBundle).not.toContain('require("obsidian")');
    expect(desktopBundle).toContain("__SNAPVAULT_OBSIDIAN__");
  });

  it("styles every mobile UI hook and no longer ships the bilingual hero CSS", async () => {
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    for (const cls of MOBILE_CLASSES) expect(css).toContain(`.${cls}`);
    for (const variant of [".snapvault-mobile-badge.is-ok", ".snapvault-mobile-badge.is-active", ".snapvault-mobile-badge.is-warning"]) {
      expect(css).toContain(variant);
    }
    expect(css).toMatch(/\.snapvault-mobile-error:empty\s*\{[^}]*display:\s*none/s);
    expect(css).toMatch(/\.snapvault-mobile-connection-fields\[hidden\],\s*\.snapvault-oss-connection-toggle\[hidden\]\s*\{[^}]*display:\s*none/s);
    expect(css).toContain(".snapvault-mobile-language-switch button.snapvault-mobile-language-option.is-active");
    expect(css).not.toContain(".snapvault-hero-lead.is-english");
  });

  it("groups the mobile editor into connection and backup sections with default expansion for new plans", async () => {
    // Normalize checkout line endings so the source-order assertions work on Windows and Linux.
    const ui = (await fs.readFile(path.join(root, "src", "ui", "mobile-backup-ui.ts"), "utf8")).replace(/\r\n/g, "\n");
    expect(ui).toContain('const connectionSetting = new Setting(connectionSection).setName(tr("OSS / S3 连接参数", "OSS / S3 connection"));');
    expect(ui).toContain('const connectionBody = connectionSection.createDiv({ cls: "snapvault-mobile-connection-fields" });');
    expect(ui).toContain("let connectionExpanded = !this.existing;");
    expect(ui).toContain("connectionBody.hidden = !connectionExpanded;");
    expect(ui).toContain("connectionSetting.addButton((button) => {");
    expect(ui).toContain('button.buttonEl.setAttribute("aria-expanded", String(connectionExpanded))');
    expect(ui).toContain('button.buttonEl.setAttribute("aria-controls", connectionBody.id)');
    expect(ui).toContain('button.setButtonText(connectionExpanded ? tr("收起", "Collapse") : tr("展开", "Expand"));');
    expect(ui).toContain('const headerMeta = heading.controlEl.createDiv({ cls: "snapvault-mobile-header-meta" });');
    expect(ui).toContain('const languageSwitch = headerMeta.createDiv({ cls: "snapvault-mobile-language-switch" });');
    expect(ui).toContain('versionTag.createSpan({ text: `v${version}` });');
    expect(ui).toContain('"aria-pressed": String(active)');
    expect(ui).toContain("if (this.controller.language === option.value) return;");
    expect(ui).toContain("this.controller.savedCredential(this.existing.id)");
    expect(ui).toContain("const testCredential = typed ?? (this.existing ? this.controller.savedCredential(this.existing.id) : null);");
    // The native settings row follows the plan-name group; new plans open it, existing plans collapse it.
    expect(ui.indexOf('textSetting(basicGroup, tr("计划名称", "Plan name")')).toBeLessThan(ui.indexOf("const connectionSetting = new Setting(connectionSection)"));
    expect(ui).toMatch(/new Setting\(connectionBody\)\.setName\(tr\("目标类型", "Target type"\)\)/);
    expect(ui).toContain('connectionText("Bucket"');
    expect(ui).toMatch(/connectionText\(\s*"AccessKey ID"/);
    // Backup content, schedule and retention settings live in their own group.
    expect(ui).toContain('new Setting(backupGroup).setName(tr("备份内容", "Backup scope"))');
    expect(ui).toContain('new Setting(backupGroup).setName(tr("备份策略", "Backup strategy"))');
    expect(ui).toContain('new Setting(backupGroup).setName(tr("备份与调度", "Backup & schedule")).setHeading()');
    expect(ui).toContain('numberSetting(backupGroup, tr("回收宽限天数"');
    expect(ui).toContain('new ConfirmModal(this.app');
    expect(ui).toContain('new MobileRecoveryPointsModal(this.app, this.controller, plan, intent).open();');
    expect(ui).toContain('tr("验证恢复点", "Verify recovery points")');
    expect(ui).toContain("this.controller.dismissError(plan.id, errorKey)");
    expect(ui).toContain('const addWrap = planSection.createDiv({ cls: "snapvault-mobile-add-plan" });');
    expect(ui).toContain("this.renderStatusArea(page);");
    expect(ui).toContain("controller.onProgress = () => {");
    expect(ui).not.toContain('addAction(manage, tr("删除", "Delete")');
    expect(ui).toContain('cls: "snapvault-btn is-danger snapvault-mobile-editor-delete"');
    expect(ui).toContain('addAction(secondary, tr("从备份恢复…", "Restore from backup…"), "secondary"');
    expect(ui).toContain('setIcon(targetTagEl.createSpan({ cls: "snapvault-mobile-tag-icon" }), "tag");');
    expect(ui).toContain("SnapVault Sync 插件。");
    expect(ui).toContain("SnapVault Sync plugin.");
    expect(ui).toContain('new Setting(about).setName(tr("说明", "About")).setHeading()');
    expect(ui).toContain('const hero = page.createDiv({ cls: "snapvault-mobile-hero" });');
    expect(ui).toContain('setIcon(logo, SNAPVAULT_ICON_ID);');
    expect(ui).toContain('const panel = about.createDiv({ cls: "snapvault-mobile-info-panel" });');
    expect(ui).toContain('setIcon(sponsorIcon, "coffee");');
    expect(ui).toContain('tr("没有新增对象需要上传", "no new objects needed uploading")');
    expect(ui).toContain("复用已有内容 ${active.reusedObjects} 个文件");
    expect(ui).toContain("复用已有内容 ${result.runStats.reusedObjects} 个文件");
    expect(ui).toContain("已备份 ${result.manifest.files.length} 个文件");
    expect(ui).toContain("已处理 ${active.processed} / ${active.total} 个文件");
    expect(ui).toContain("新增 ${changes.added} 个文件");
    expect(ui).toContain('tr(`新增 ${active.addedFiles} 个文件`');
    expect(ui).toContain("file(s) reused from existing backup data");

    const errorPosition = ui.indexOf('const errorEl = contentEl.createEl("p", { cls: "snapvault-mobile-error" })');
    const gracePosition = ui.indexOf('numberSetting(backupGroup, tr("回收宽限天数"');
    const actionPosition = ui.indexOf('const footer = contentEl.createDiv({ cls: "snapvault-mobile-editor-actions" })', errorPosition);
    expect(errorPosition).toBeGreaterThan(gracePosition);
    expect(actionPosition).toBeGreaterThan(errorPosition);

    const desktopUi = await fs.readFile(path.join(root, "src", "ui", "plan-modal.ts"), "utf8");
    expect(desktopUi).toContain("private ossConnectionSetting!: Setting;");
    expect(desktopUi).toContain("private ossConnectionButton!: ButtonComponent;");
    expect(desktopUi).toContain("this.ossExpanded = false;");
    expect(desktopUi).toContain('this.ossConnectionSetting = new Setting(destination).setName(tr("OSS / S3 连接参数", "OSS / S3 connection"));');
    expect(desktopUi).toContain('this.ossConnectionSetting.settingEl.addClass("snapvault-oss-connection-toggle");');
    expect(desktopUi).toContain("this.ossConnectionSetting.addButton((button) => {");
    expect(desktopUi).toContain("this.ossConnectionButton = button;");
    expect(desktopUi).toContain("this.ossConnectionSetting.settingEl.hidden = !oss;");
    expect(desktopUi).toContain('this.ossGroup.toggleClass("is-collapsed", !oss || !this.ossExpanded);');
    expect(desktopUi).toContain('this.ossConnectionButton.setButtonText(oss && this.ossExpanded ? tr("收起", "Collapse") : tr("展开", "Expand"));');
    expect(desktopUi).toContain('this.ossConnectionButton.buttonEl.setAttribute("aria-expanded", String(oss && this.ossExpanded));');
  });

  it("lists recovery points, requires restore confirmation and styles dismissible mobile alerts", async () => {
    const modal = await fs.readFile(path.join(root, "src", "ui", "mobile-recovery-modal.ts"), "utf8");
    expect(modal).toContain("this.controller.listRecoveryPoints(this.plan.id)");
    expect(modal).toContain("this.controller.verifyRecoveryPoint(this.plan.id, point.id, point.backupSetId)");
    expect(modal).toContain("this.controller.restoreRecoveryPoint(");
    expect(modal).toContain('conflictMode: overwrite ? "overwrite" : "keep-both"');
    expect(modal).toContain('title: tr("确认从备份恢复", "Confirm restore from backup")');
    expect(modal).toContain('confirmLabel: tr("开始恢复", "Start restore")');
    expect(modal).toContain('label: tr("用恢复版本覆盖现有同名文件", "Overwrite existing files with the restored version")');
    expect(modal).toContain("文件名 (恢复冲突 时间).md");
    expect(modal).toContain("删除之前创建的恢复点");
    expect(modal).toContain('point.addedFiles.length > 0 || point.deletedFiles.length > 0');
    expect(modal).toContain("查看文件变化（新增 ${point.addedFiles.length} · 删除 ${point.deletedFiles.length}）");
    expect(modal).toContain("相对上一个可用恢复点");
    expect(modal).toContain("恢复 ${result.restoredFiles} 个文件");
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    for (const cls of [
      ".snapvault-mobile-version-tag",
      ".snapvault-mobile-target-tag",
      ".snapvault-mobile-status",
      ".snapvault-mobile-progress-fill",
      ".snapvault-mobile-section-head",
      ".snapvault-mobile-card-actions",
      ".snapvault-mobile-alert-close",
      ".snapvault-mobile-editor-group",
      ".snapvault-mobile-editor-actions",
      ".snapvault-mobile-recovery-card",
      ".snapvault-mobile-recovery-hint",
      ".snapvault-mobile-recovery-device",
      ".snapvault-mobile-recovery-changes",
      ".snapvault-mobile-recovery-change-list",
      ".snapvault-mobile-hero",
      ".snapvault-mobile-hero-logo",
      ".snapvault-mobile-hero-chip",
      ".snapvault-mobile-info-panel",
      ".snapvault-mobile-info-section",
      ".snapvault-mobile-sponsor-icon",
      ".snapvault-mobile-sponsor",
      ".snapvault-confirm-option",
    ]) {
      expect(css).toContain(cls);
    }
  });
});
