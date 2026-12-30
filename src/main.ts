import { Notice, Platform, Plugin } from "obsidian";
import { mountMobileBackup } from "./ui/mobile-backup-ui";

/**
 * Universal entry point. It only imports pure Web modules; the desktop runtime
 * lives in a separate desktop.js bundle that is required dynamically on desktop
 * only. This keeps node:fs/node:path/node:crypto out of the mobile bundle.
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
        const candidates = [
          meta.dir,
          base ? `${base.replace(/[\\/]+$/, "")}/.obsidian/plugins/${meta.id}` : undefined,
        ]
          .filter((value): value is string => typeof value === "string" && value.length > 0)
          .map((value) => `${value.replace(/[\\/]+$/, "").replace(/\\/g, "/")}/desktop.js`);
        if (candidates.length === 0) {
          throw new Error("Cannot resolve plugin directory (manifest.dir / adapter.getBasePath missing)");
        }
        let loaded: { default: new (app: unknown, manifest: unknown) => Plugin } | undefined;
        let firstError: unknown;
        // A plain require works for sibling plugins in most Electron builds.
        // Some Obsidian versions isolate the virtual "obsidian" module, so as a
        // fallback temporarily route Module._load("obsidian") to Obsidian's own
        // require while loading desktop.js. Node modules never load on mobile.
        for (const candidate of candidates) {
          try {
            loaded = require(candidate) as typeof loaded;
            if (loaded?.default) break;
          } catch (error) {
            firstError ??= error;
          }
          try {
            const moduleApi = require("node:module") as {
              _load: (request: string, parent: unknown, isMain: boolean) => unknown;
            };
            const original = moduleApi._load;
            const obsidianApi = require("obsidian");
            moduleApi._load = function (this: unknown, request: string, parent: unknown, isMain: boolean): unknown {
              if (request === "obsidian") return obsidianApi;
              return original.call(this, request, parent, isMain);
            };
            try {
              loaded = require(candidate) as typeof loaded;
            } finally {
              moduleApi._load = original;
            }
            if (loaded?.default) break;
          } catch (error) {
            firstError ??= error;
          }
        }
        if (!loaded?.default) {
          throw firstError instanceof Error ? firstError : new Error(String(firstError ?? "desktop runtime unavailable"));
        }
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
