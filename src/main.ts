import * as obsidianApi from "obsidian";
import { Notice, Platform, Plugin } from "obsidian";
import { mountMobileBackup } from "./ui/mobile-backup-ui";

type DesktopPlugin = new (app: unknown, manifest: unknown) => Plugin;
type DesktopModule = { default?: DesktopPlugin };
type NodeModuleInstance = {
  filename?: string;
  exports: unknown;
  _compile: (content: string, filename: string) => void;
};
type NodeModuleApi = {
  new (id: string, parent?: unknown): NodeModuleInstance;
  createRequire?: (filename: string) => (request: string) => unknown;
};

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
        const adapter = this.app.vault.adapter as unknown as {
          getBasePath?: () => string;
          getFullPath?: (normalizedPath: string) => string;
        };
        const base = adapter.getBasePath?.();
        const normalize = (value: string): string => value.replace(/\\/g, "/").replace(/\/+$/, "");
        const isAbsolute = (value: string): boolean =>
          /^[A-Za-z]:\//.test(value) || value.startsWith("/") || value.startsWith("//");
        const rawDir = typeof meta.dir === "string" ? normalize(meta.dir) : "";
        const pluginDirs = new Set<string>();
        if (rawDir) {
          if (isAbsolute(rawDir)) {
            pluginDirs.add(rawDir);
          } else if (base) {
            pluginDirs.add(`${normalize(base)}/${rawDir.replace(/^\.?\//, "")}`);
          }
          if (!isAbsolute(rawDir) && adapter.getFullPath) {
            try {
              const full = adapter.getFullPath(rawDir);
              if (typeof full === "string" && full.length > 0) pluginDirs.add(normalize(full));
            } catch {
              // getFullPath is optional; the base-path candidates below remain.
            }
          }
        }
        if (base) pluginDirs.add(`${normalize(base)}/.obsidian/plugins/${meta.id}`);
        if (pluginDirs.size === 0) {
          throw new Error("Cannot resolve plugin directory (manifest.dir / adapter.getBasePath missing)");
        }

        // Provide the Obsidian API to desktop.js without requiring the virtual
        // "obsidian" module from inside a dynamically loaded Node module. The
        // desktop bundle aliases "obsidian" to src/platform/obsidian-runtime.ts.
        (globalThis as Record<string, unknown>).__SNAPVAULT_OBSIDIAN__ = obsidianApi;

        let nodeModuleApi: NodeModuleApi | undefined;
        let nativeRequire: ((request: string) => unknown) | undefined;
        try {
          nodeModuleApi = require("node:module") as NodeModuleApi;
          nativeRequire = nodeModuleApi.createRequire?.(`${Array.from(pluginDirs)[0]}/desktop.js`);
        } catch {
          // Fall back to the require that Obsidian/Electron provides.
        }
        const compileCommonJs = (candidate: string): unknown => {
          if (!nodeModuleApi || !nativeRequire) return undefined;
          // A vault (or an ancestor folder) may contain package.json with
          // "type": "module". Compile the bundled CJS file directly so it still
          // loads in that case. desktop.js only requires Node built-ins.
          const fsApi = nativeRequire("fs") as { readFileSync: (file: string, encoding: string) => string };
          const moduleInstance = new nodeModuleApi(candidate);
          moduleInstance.filename = candidate;
          moduleInstance._compile(fsApi.readFileSync(candidate, "utf8"), candidate);
          return moduleInstance.exports;
        };

        let loaded: DesktopModule | undefined;
        const failures: string[] = [];
        for (const dir of pluginDirs) {
          const candidate = `${dir}/desktop.js`;
          const loaders: Array<{ label: string; load: () => unknown }> = [
            { label: "require", load: () => require(candidate) },
          ];
          if (nativeRequire) {
            loaders.push({ label: "createRequire", load: () => nativeRequire!(candidate) });
          }
          if (nodeModuleApi && nativeRequire) {
            loaders.push({ label: "compileCommonJs", load: () => compileCommonJs(candidate) });
          }
          for (const loader of loaders) {
            try {
              const result = loader.load() as DesktopModule;
              if (result?.default) {
                loaded = result;
                break;
              }
              failures.push(`${candidate} (${loader.label}): module has no default export`);
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              failures.push(`${candidate} (${loader.label}): ${message}`);
            }
          }
          if (loaded?.default) break;
        }
        if (!loaded?.default) {
          throw new Error(`desktop runtime unavailable. ${failures.join(" | ")}`.slice(0, 1000));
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
