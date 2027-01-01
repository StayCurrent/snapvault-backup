/**
 * Build-time alias for the desktop bundle only (see esbuild.config.mjs).
 *
 * main.js captures the Obsidian API and publishes it on globalThis before
 * compiling the embedded desktop program. This keeps the desktop bundle from
 * having to resolve the virtual "obsidian" module from a Node module scope,
 * which is unreliable across Obsidian/Electron versions.
 *
 * Every named member imported from "obsidian" anywhere in src/ must be listed
 * here so esbuild can bind the named imports statically.
 */
const runtime = (globalThis as Record<string, unknown>).__SNAPVAULT_OBSIDIAN__ as Record<string, unknown>;
if (runtime === undefined || runtime === null) {
  throw new Error("SnapVault Obsidian runtime is not initialized");
}

export const addIcon = runtime.addIcon;
export const App = runtime.App;
export const ButtonComponent = runtime.ButtonComponent;
export const FileSystemAdapter = runtime.FileSystemAdapter;
export const Modal = runtime.Modal;
export const Notice = runtime.Notice;
export const Platform = runtime.Platform;
export const Plugin = runtime.Plugin;
export const PluginSettingTab = runtime.PluginSettingTab;
export const requestUrl = runtime.requestUrl;
export const setIcon = runtime.setIcon;
export const Setting = runtime.Setting;
