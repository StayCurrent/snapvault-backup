import * as obsidianApi from "obsidian";
import { Notice, Platform, Plugin } from "obsidian";
import desktopBundleSource from "virtual:snapvault-desktop";
import { mountMobileBackup } from "./ui/mobile-backup-ui";

type DesktopPlugin = new (app: unknown, manifest: unknown) => Plugin;
type DesktopModule = { default?: DesktopPlugin };
type NodeModuleInstance = {
  filename?: string;
  exports: unknown;
  _compile: (content: string, filename: string) => void;
};
type NodeModuleApi = new (id: string, parent?: unknown) => NodeModuleInstance;

/**
 * Universal entry point. The desktop implementation is embedded as a source
 * string and compiled only on desktop, so installing the plugin requires only
 * the three standard Obsidian files (main.js, manifest.json, styles.css).
 * Mobile never compiles the desktop program or loads Node built-ins.
 */
export default class SnapVaultBackupBootstrap extends Plugin {
  private desktopImpl?: Plugin;
  private mobileController: ReturnType<typeof mountMobileBackup> | undefined;

  async onload(): Promise<void> {
    if (Platform.isDesktopApp) {
      try {
        const meta = this.manifest as unknown as { dir?: string; id: string };
        const adapter = this.app.vault.adapter as unknown as { getBasePath?: () => string };
        const base = adapter.getBasePath?.();
        const normalize = (value: string): string => value.replace(/\\/g, "/").replace(/\/+$/, "");
        const isAbsolute = (value: string): boolean =>
          /^[A-Za-z]:\//.test(value) || value.startsWith("/") || value.startsWith("//");
        const rawDir = typeof meta.dir === "string" ? normalize(meta.dir) : "";
        let pluginDir = "";
        if (rawDir) {
          if (isAbsolute(rawDir)) {
            pluginDir = rawDir;
          } else if (base) {
            pluginDir = `${normalize(base)}/${rawDir.replace(/^\.?\//, "")}`;
          }
        }
        if (!pluginDir && base) pluginDir = `${normalize(base)}/.obsidian/plugins/${meta.id}`;
        if (!pluginDir) {
          const cwd = normalize(process.cwd());
          pluginDir = isAbsolute(cwd) ? `${cwd}/.obsidian/plugins/${meta.id}` : "snapvault-embedded";
        }
        // The filename is used only for module resolution and stack traces.
        // The desktop source itself is embedded in this file; desktop.js is not
        // read from disk.
        const filename = `${pluginDir}/desktop.js`;

        // The embedded desktop bundle aliases "obsidian" to a shim that reads
        // this global, so it never has to resolve the virtual module itself.
        (globalThis as Record<string, unknown>).__SNAPVAULT_OBSIDIAN__ = obsidianApi;
        const moduleApi = require("node:module") as NodeModuleApi;
        const moduleInstance = new moduleApi(filename);
        moduleInstance.filename = filename;
        moduleInstance._compile(desktopBundleSource, filename);
        const loaded = moduleInstance.exports as DesktopModule;
        if (!loaded?.default) throw new Error("embedded desktop runtime has no default export");

        const impl = new loaded.default(this.app, this.manifest);
        const forward = [
          "loadData",
          "saveData",
          "addSettingTab",
          "addRibbonIcon",
          "addCommand",
          "addStatusBarItem",
          "registerEvent",
          "registerInterval",
        ] as const;
        for (const name of forward) {
          (impl as unknown as Record<string, unknown>)[name] = (this[name] as (...args: unknown[]) => unknown).bind(this);
        }
        this.desktopImpl = impl;
        await impl.onload();
        return;
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        console.error("[SnapVault Backup] desktop bootstrap failed", error);
        new Notice(`SnapVault Backup: ${detail.slice(0, 1000)}`, 0);
        throw error;
      }
    }
    try {
      this.mobileController = mountMobileBackup(this);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error("[SnapVault Backup] mobile bootstrap failed", error);
      new Notice(`SnapVault Backup: ${detail.slice(0, 1000)}`, 0);
      throw error;
    }
  }

  onunload(): void {
    const impl = this.desktopImpl;
    this.desktopImpl = undefined;
    if (impl) {
      try {
        impl.onunload?.();
      } catch (error) {
        console.error("[SnapVault Backup] desktop unload failed", error);
      }
    }
    this.mobileController = undefined;
  }
}
