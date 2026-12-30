import type { BackupProfile } from "./types";

const SYSTEM_JUNK = new Set(["Thumbs.db", "desktop.ini", ".DS_Store", "._.DS_Store"]);
const EPHEMERAL_OBSIDIAN_TOP_LEVEL = new Set(["cache", "logs", "tmp", "workspace.json", "workspace-mobile.json"]);

/** Decides whether a vault-relative path belongs to the selected backup profile. */
export function shouldIncludeVaultPath(relative: string, profile: BackupProfile, isDirectory = false): boolean {
  if (!relative) return true;
  const segments = relative.split("/");
  const name = segments[segments.length - 1] ?? "";
  if (!isDirectory && SYSTEM_JUNK.has(name)) return false;
  if (segments[0] === ".trash") return false;
  if (profile === "notes") {
    return !segments.some((segment) => segment.startsWith("."));
  }
  if (segments[0] !== ".obsidian") {
    return !segments.some((segment) => segment.startsWith("."));
  }
  const rest = segments.slice(1);
  if (rest.some((segment) => segment.startsWith("."))) return false;
  if (rest.length === 0) return isDirectory;
  const top = rest[0];
  if (!top || EPHEMERAL_OBSIDIAN_TOP_LEVEL.has(top)) return false;
  if (top === "plugins") {
    if (rest.length >= 2 && (rest[1] === "snapvault-backup" || rest[1] === "snapvault")) return false;
    if (rest.length === 3 && rest[2] === "data.json") return false;
    if (rest.slice(1).some((segment) => segment === "cache" || segment === "tmp" || segment === "node_modules")) return false;
  }
  return true;
}
