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
  "snapvault-mobile-accordion",
  "snapvault-mobile-accordion-head",
  "snapvault-mobile-accordion-title",
  "snapvault-mobile-accordion-summary",
  "snapvault-mobile-accordion-toggle",
  "snapvault-mobile-accordion-chevron",
  "snapvault-mobile-accordion-body",
  "snapvault-mobile-actions",
  "snapvault-mobile-editor",
];

describe("desktop/mobile bundle split", () => {
  it("keeps Node-only APIs out of the universal mobile bundle and loads desktop.js dynamically", async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(root, "manifest.json"), "utf8")) as { version: string; isDesktopOnly: boolean };
    expect(manifest.isDesktopOnly).toBe(false);

    const mainSource = await fs.readFile(path.join(root, "src", "main.ts"), "utf8");
    expect(mainSource).toContain("Platform.isDesktopApp");
    expect(mainSource).toContain("desktop.js");
    expect(mainSource).toContain('require("node:module")');
    expect(mainSource).toContain("mountMobileBackup(this)");
    expect(mainSource).not.toMatch(/from\s+"(?:\.\/desktop-main|node:)/);

    const desktopSource = await fs.readFile(path.join(root, "src", "desktop-main.ts"), "utf8");
    expect(desktopSource).toMatch(/from "node:path"/);
    expect(desktopSource).toContain("FileSystemAdapter");

    const controllerSource = await fs.readFile(path.join(root, "src", "ui", "mobile-backup-controller.ts"), "utf8");
    expect(controllerSource.match(/contentMd5: false/g)).toHaveLength(2);
    const transportSource = await fs.readFile(path.join(root, "src", "platform", "obsidian-http.ts"), "utf8");
    expect(transportSource).toContain("...(contentType ? { contentType } : {})");

    const banner = `/* SnapVault ${manifest.version} — MIT licensed. Built from source. */`;
    const mainBundle = await fs.readFile(path.join(root, "main.js"), "utf8");
    expect(mainBundle.startsWith(banner)).toBe(true);
    for (const forbidden of ['node:fs', 'node:path', 'node:crypto', 'require("fs")', 'require("path")', 'require("node:crypto")']) {
      expect(mainBundle).not.toContain(forbidden);
    }
    expect(mainBundle).toContain("desktop.js");
    expect(mainBundle).not.toContain("desktop-main");

    const desktopBundle = await fs.readFile(path.join(root, "desktop.js"), "utf8");
    expect(desktopBundle.startsWith(banner)).toBe(true);
    expect(desktopBundle).toContain("node:fs");
    expect(desktopBundle).toContain("node:path");
  });

  it("styles every mobile UI hook and no longer ships the bilingual hero CSS", async () => {
    const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
    for (const cls of MOBILE_CLASSES) expect(css).toContain(`.${cls}`);
    for (const variant of [".snapvault-mobile-badge.is-ok", ".snapvault-mobile-badge.is-active", ".snapvault-mobile-badge.is-warning"]) {
      expect(css).toContain(variant);
    }
    expect(css).toMatch(/\.snapvault-mobile-accordion-body\s*\{[^}]*display:\s*none/s);
    expect(css).toMatch(/\.snapvault-mobile-accordion\.is-expanded \.snapvault-mobile-accordion-body\s*\{[^}]*display:\s*block/s);
    expect(css).toMatch(/\.snapvault-mobile-error:empty\s*\{[^}]*display:\s*none/s);
    expect(css).toMatch(/\.snapvault-connection-accordion\.is-collapsed\s*\{[^}]*display:\s*none/s);
    expect(css).toContain(".snapvault-mobile-language-switch button.snapvault-mobile-language-option.is-active");
    expect(css).not.toContain(".snapvault-hero-lead.is-english");
  });

  it("collapses only the OSS/S3 connection fields by default and places connection errors above the action row", async () => {
    // Normalize checkout line endings so the source-order assertions work on Windows and Linux.
    const ui = (await fs.readFile(path.join(root, "src", "ui", "mobile-backup-ui.ts"), "utf8")).replace(/\r\n/g, "\n");
    expect(ui).toContain('const connectionSection = contentEl.createDiv({ cls: "snapvault-mobile-accordion" })');
    expect(ui).toContain('connectionHeader.setAttribute("aria-expanded", "false")');
    expect(ui).toContain("let connectionExpanded = false");
    expect(ui).toContain('connectionSection.classList.toggle("is-expanded", expanded)');
    expect(ui).toContain('languageSetting.controlEl.createDiv({ cls: "snapvault-mobile-language-switch" })');
    expect(ui).toContain('"aria-pressed": String(active)');
    expect(ui).toContain("if (this.controller.language === option.value) return;");
    expect(ui).toContain('cls: "snapvault-mobile-accordion-toggle"');
    expect(ui).toContain('connectionToggleLabel.setText(expanded ? tr("收起", "Collapse") : tr("展开", "Expand"))');
    // The collapsible row must follow the plan-name field, not be the first hidden block in the modal.
    expect(ui.indexOf('textSetting(contentEl, tr("计划名称", "Plan name")')).toBeLessThan(ui.indexOf("const connectionSection = contentEl.createDiv"));
    expect(ui).toMatch(/new Setting\(connectionBody\)\.setName\(tr\("目标类型", "Target type"\)\)/);
    expect(ui).toContain('connectionText("Bucket"');
    expect(ui).toContain('connectionText("AccessKey ID"');
    // Backup content, schedule and retention settings remain outside the collapsible connection group.
    expect(ui).toContain('new Setting(contentEl).setName(tr("备份内容", "Backup scope"))');
    expect(ui).toContain('new Setting(contentEl).setName(tr("备份策略", "Backup strategy"))');

    const errorPosition = ui.indexOf('const errorEl = contentEl.createEl("p", { cls: "snapvault-mobile-error" })');
    const gracePosition = ui.indexOf('numberSetting(tr("回收宽限天数"');
    const actionPosition = ui.indexOf('new Setting(contentEl)\n      .addButton', errorPosition);
    expect(errorPosition).toBeGreaterThan(gracePosition);
    expect(actionPosition).toBeGreaterThan(errorPosition);

    const desktopUi = await fs.readFile(path.join(root, "src", "ui", "plan-modal.ts"), "utf8");
    expect(desktopUi).toContain("private ossAccordion!: HTMLElement");
    expect(desktopUi).toContain("this.ossExpanded = false");
    expect(desktopUi).toContain('this.ossAccordion = destination.createDiv({ cls: "snapvault-mobile-accordion snapvault-connection-accordion" })');
    expect(desktopUi).toContain('this.ossAccordion.toggleClass("is-expanded", oss && this.ossExpanded)');
    expect(desktopUi).toContain('this.ossAccordionHeader.setAttribute("aria-expanded", String(oss && this.ossExpanded))');
    expect(desktopUi).toContain('this.ossToggleLabel.setText(oss && this.ossExpanded ? tr("收起", "Collapse") : tr("展开", "Expand"))');
    expect(desktopUi).toContain('this.ossGroup.removeClass("is-collapsed")');
  });
});
