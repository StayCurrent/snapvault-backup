import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const MOBILE_CLASSES = [
  "snapvault-mobile-settings",
  "snapvault-mobile-page",
  "snapvault-mobile-heading",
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
    expect(css).not.toContain(".snapvault-hero-lead.is-english");
  });
});
