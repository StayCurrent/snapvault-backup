import esbuild from "esbuild";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const prod = process.argv[2] === "production";
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const banner = { js: `/* SnapVault ${pkg.version} — MIT licensed. Built from source. */` };
const projectRoot = fileURLToPath(new URL(".", import.meta.url));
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

function collectSourceFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectSourceFiles(fullPath));
    else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) files.push(fullPath);
  }
  return files;
}

const desktopBuildOptions = {
  ...shared,
  entryPoints: ["src/desktop-main.ts"],
  // main.js supplies the Obsidian API on globalThis before compiling the
  // embedded desktop program, so it never resolves the virtual "obsidian"
  // module from a Node module scope.
  alias: { obsidian: obsidianRuntimeShim },
  external: ["electron", "@codemirror/*", "@lezer/*"],
  platform: "node",
  outfile: "desktop.js",
};

// The desktop implementation is kept as a string inside main.js and compiled
// only on desktop. Obsidian's community installer distributes only the three
// standard plugin files (main.js, manifest.json, styles.css), so a separate
// desktop.js file must not be required at runtime.
const embeddedDesktopPlugin = {
  name: "snapvault-embedded-desktop",
  setup(build) {
    build.onResolve({ filter: /^virtual:snapvault-desktop$/ }, () => ({
      path: "desktop-bundle",
      namespace: "snapvault-desktop",
    }));
    build.onLoad({ filter: /.*/, namespace: "snapvault-desktop" }, async () => {
      const result = await esbuild.build({
        ...desktopBuildOptions,
        write: false,
        sourcemap: false,
        logLevel: "silent",
      });
      const source = result.outputFiles?.[0]?.text;
      if (!source) throw new Error("SnapVault desktop bundle was not produced");
      return {
        contents: `export default ${JSON.stringify(source)};`,
        loader: "js",
        watchFiles: collectSourceFiles(path.join(projectRoot, "src")),
      };
    });
  },
};

// Universal entry: pure Web modules plus the embedded desktop source string.
// Node built-ins only run after Platform.isDesktopApp compiles it.
const mobileContext = await esbuild.context({
  ...shared,
  entryPoints: ["src/main.ts"],
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", "node:module"],
  plugins: [embeddedDesktopPlugin],
  platform: "browser",
  outfile: "main.js",
});

// Keep emitting desktop.js as an optional build/debug artifact, but main.js
// does not read it at runtime.
const desktopContext = await esbuild.context(desktopBuildOptions);

if (prod) {
  await Promise.all([mobileContext.rebuild(), desktopContext.rebuild()]);
  await Promise.all([mobileContext.dispose(), desktopContext.dispose()]);
} else {
  await Promise.all([mobileContext.watch(), desktopContext.watch()]);
}
