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

  it("collapses only the OSS/S3 connection fields by default and places connection errors above the action row", async () => {
    // Normalize checkout line endings so the source-order assertions work on Windows and Linux.
    const ui = (await fs.readFile(path.join(root, "src", "ui", "mobile-backup-ui.ts"), "utf8")).replace(/\r\n/g, "\n");
    expect(ui).toContain('const connectionSetting = new Setting(contentEl).setName(tr("OSS / S3 连接参数", "OSS / S3 connection"));');
    expect(ui).toContain('const connectionBody = contentEl.createDiv({ cls: "snapvault-mobile-connection-fields" });');
    expect(ui).toContain("connectionBody.hidden = true;");
    expect(ui).toContain("connectionSetting.addButton((button) => {");
    expect(ui).toContain('button.buttonEl.setAttribute("aria-expanded", "false")');
    expect(ui).toContain('button.buttonEl.setAttribute("aria-controls", connectionBody.id)');
    expect(ui).toContain("let connectionExpanded = false");
    expect(ui).toContain("connectionBody.hidden = !connectionExpanded;");
    expect(ui).toContain('button.setButtonText(connectionExpanded ? tr("收起", "Collapse") : tr("展开", "Expand"));');
    expect(ui).toContain('languageSetting.controlEl.createDiv({ cls: "snapvault-mobile-language-switch" })');
    expect(ui).toContain('"aria-pressed": String(active)');
    expect(ui).toContain("if (this.controller.language === option.value) return;");
    expect(ui).toContain("this.controller.savedCredential(this.existing.id)");
    expect(ui).toContain("const testCredential = typed ?? (this.existing ? this.controller.savedCredential(this.existing.id) : null);");
    // The native settings row must follow the plan-name field; its fields stay in a hidden container until expanded.
    expect(ui.indexOf('textSetting(contentEl, tr("计划名称", "Plan name")')).toBeLessThan(ui.indexOf("const connectionSetting = new Setting(contentEl)"));
    expect(ui).toMatch(/new Setting\(connectionBody\)\.setName\(tr\("目标类型", "Target type"\)\)/);
    expect(ui).toContain('connectionText("Bucket"');
    expect(ui).toMatch(/connectionText\(\s*"AccessKey ID"/);
    // Backup content, schedule and retention settings remain outside the collapsible connection group.
    expect(ui).toContain('new Setting(contentEl).setName(tr("备份内容", "Backup scope"))');
    expect(ui).toContain('new Setting(contentEl).setName(tr("备份策略", "Backup strategy"))');

    const errorPosition = ui.indexOf('const errorEl = contentEl.createEl("p", { cls: "snapvault-mobile-error" })');
    const gracePosition = ui.indexOf('numberSetting(tr("回收宽限天数"');
    const actionPosition = ui.indexOf('new Setting(contentEl)\n      .addButton', errorPosition);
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
});
