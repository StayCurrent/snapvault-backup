import esbuild from "esbuild";
import { readFileSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

const prod = process.argv[2] === "production";
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const banner = { js: `/* SnapVault ${pkg.version} — MIT licensed. Built from source. */` };
const obsidianRuntimeShim = fileURLToPath(new URL("./src/platform/obsidian-runtime.ts", import.meta.url));
const shared = {
  bundle: true,
  format: "cjs",
  target: "es2022",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  minify: prod,
  banner,
};

// Universal entry: pure Web modules only. `require` of desktop.js and the
// node:module fallback are runtime calls guarded by Platform.isDesktopApp.
const mobileContext = await esbuild.context({
  ...shared,
  entryPoints: ["src/main.ts"],
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", "node:module", "./desktop.js"],
  platform: "browser",
  outfile: "main.js",
});

// Desktop implementation: may use Node APIs (fs/path/crypto). Loaded only by
// main.js on desktop through a dynamic require.
const desktopContext = await esbuild.context({
  ...shared,
  entryPoints: ["src/desktop-main.ts"],
  // main.js supplies the Obsidian API on globalThis before requiring desktop.js,
  // so the desktop bundle never resolves the virtual "obsidian" module itself.
  alias: { obsidian: obsidianRuntimeShim },
  external: ["electron", "@codemirror/*", "@lezer/*"],
  platform: "node",
  outfile: "desktop.js",
});

if (prod) {
  await Promise.all([mobileContext.rebuild(), desktopContext.rebuild()]);
  await Promise.all([mobileContext.dispose(), desktopContext.dispose()]);
} else {
  await Promise.all([mobileContext.watch(), desktopContext.watch()]);
}
