import fs from "node:fs/promises";
import Module from "node:module";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

type ModuleLoader = {
  new (id: string, parent?: unknown): { filename?: string; exports: { default?: unknown }; _compile(code: string, filename: string): void };
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  _resolveFilename: (request: string, ...args: unknown[]) => string;
};

class Plugin {
  app: unknown;
  manifest: unknown;
  constructor(app: unknown, manifest: unknown) {
    this.app = app;
    this.manifest = manifest;
  }
  async loadData(): Promise<null> {
    return null;
  }
  async saveData(): Promise<void> {}
  addSettingTab(): void {}
  addRibbonIcon(): void {}
  addCommand(): void {}
  addStatusBarItem(): { setText(): void } {
    return { setText() {} };
  }
  registerEvent(): void {}
  registerInterval(): void {}
}
class PluginSettingTab {}
class Modal {
  constructor(_app: unknown) {}
}
class FileSystemAdapter {}
class Notice {
  constructor(message: string) {
    notices.push(String(message));
  }
}
class Setting {}
class App {}
class ButtonComponent {}
function addIcon(): void {}
function setIcon(): void {}
async function requestUrl(): Promise<never> {
  throw new Error("no network in this test");
}

const notices: string[] = [];
const obsidianApi = {
  Plugin,
  PluginSettingTab,
  Modal,
  FileSystemAdapter,
  Notice,
  Setting,
  App,
  ButtonComponent,
  addIcon,
  setIcon,
  requestUrl,
  Platform: { isDesktopApp: true, isMobile: false, isAndroidApp: false, isIosApp: false, isMobileApp: false },
};

describe("embedded desktop runtime", () => {
  const moduleApi = Module as unknown as ModuleLoader;
  const originalLoad = moduleApi._load;

  afterEach(() => {
    moduleApi._load = originalLoad;
    notices.length = 0;
  });

  it("loads the desktop implementation from main.js when no desktop.js file exists", async () => {
    let requestedDesktopFile = false;
    const originalResolve = moduleApi._resolveFilename;
    moduleApi._resolveFilename = function (this: unknown, request: string, ...args: unknown[]): string {
      if (request.endsWith("desktop.js")) requestedDesktopFile = true;
      return originalResolve.call(this, request, ...args);
    };
    moduleApi._load = function (request: string, parent: unknown, isMain: boolean): unknown {
      if (request === "obsidian") return obsidianApi;
      return originalLoad.call(this, request, parent, isMain);
    };

    try {
      const source = await fs.readFile(new URL("../main.js", import.meta.url), "utf8");
      const filename = path.join(os.tmpdir(), "snapvault-embedded-desktop-test.js");
      const instance = new moduleApi(filename);
      instance.filename = filename;
      instance._compile(source, filename);
      const Bootstrap = instance.exports.default as new (app: unknown, manifest: unknown) => Plugin & {
        onload(): Promise<void>;
        desktopImpl?: unknown;
      };
      const app = {
        vault: {
          adapter: {
            getBasePath: () => "C:/definitely-not-a-real-vault",
          },
        },
        secretStorage: {},
      };
      const bootstrap = new Bootstrap(app, {
        id: "snapvault-backup",
        dir: ".obsidian/plugins/snapvault-backup",
        version: "test",
      });
      await bootstrap.onload();

      expect(bootstrap.desktopImpl).toBeDefined();
      expect(requestedDesktopFile).toBe(false);
    } finally {
      moduleApi._resolveFilename = originalResolve;
    }
  });
});
