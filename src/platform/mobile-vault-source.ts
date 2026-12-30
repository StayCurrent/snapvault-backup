import { sha256Hex } from "../core/codec";
import { describeError, throwIfAborted, SnapVaultError } from "../core/errors";
import { shouldIncludeVaultPath } from "../core/source-rules";
import type { BackupSourceFile, BackupSourceTree, VaultSource } from "../core/source-types";
import { normalizeSlashes } from "../core/storage-paths";
import type { BackupProfile, SnapshotFileEntry } from "../core/types";

export interface MobileVaultAdapter {
  list(path: string): Promise<{ files: string[]; folders: string[] }>;
  stat(path: string): Promise<{ type: "file" | "folder"; size: number; mtime: number } | null>;
  readBinary(path: string): Promise<ArrayBuffer>;
}

function listedPath(item: string, directory: string): string {
  const normalized = normalizeSlashes(item).replace(/^\/+/, "");
  if (!directory) return normalized;
  return normalized === directory || normalized.startsWith(`${directory}/`) ? normalized : `${directory}/${normalized}`;
}

/** Pure-Web Vault source used on mobile. Only cloud backup targets consume its output. */
export class MobileVaultSource implements VaultSource {
  constructor(private readonly adapter: MobileVaultAdapter) {}

  async scan(profile: BackupProfile, options?: { signal?: AbortSignal; onFile?: (file: BackupSourceFile) => void }): Promise<BackupSourceTree> {
    const files: BackupSourceFile[] = [];
    const directories: string[] = [];
    const warnings: string[] = [];
    const walk = async (directory: string): Promise<void> => {
      throwIfAborted(options?.signal);
      let listing: { files: string[]; folders: string[] };
      try {
        listing = await this.adapter.list(directory);
      } catch (error) {
        throw new SnapVaultError("SOURCE_READ", `无法读取知识库文件夹 ${directory || "."}：${describeError(error)}`, { cause: error });
      }
      const childFiles = [...new Set(listing.files.map((file) => listedPath(file, directory)))].sort();
      const childFolders = [...new Set(listing.folders.map((folder) => listedPath(folder, directory)))].sort();
      for (const relative of childFiles) {
        throwIfAborted(options?.signal);
        if (!shouldIncludeVaultPath(relative, profile, false)) continue;
        let stat: { type: "file" | "folder"; size: number; mtime: number } | null;
        try {
          stat = await this.adapter.stat(relative);
        } catch (error) {
          throw new SnapVaultError("SOURCE_READ", `无法读取文件信息 ${relative}：${describeError(error)}`, { cause: error });
        }
        if (!stat || stat.type !== "file") continue;
        const file: BackupSourceFile = { path: relative, size: stat.size, mtimeMs: Math.trunc(stat.mtime) };
        files.push(file);
        options?.onFile?.(file);
      }
      for (const relative of childFolders) {
        throwIfAborted(options?.signal);
        if (!shouldIncludeVaultPath(relative, profile, true)) continue;
        directories.push(relative);
        await walk(relative);
      }
    };
    await walk("");
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    directories.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return { files, directories, warnings };
  }

  async read(file: BackupSourceFile, signal?: AbortSignal): Promise<{ entry: SnapshotFileEntry; data: Uint8Array } | null> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      throwIfAborted(signal);
      let before: { type: "file" | "folder"; size: number; mtime: number } | null;
      try {
        before = await this.adapter.stat(file.path);
      } catch (error) {
        throw new SnapVaultError("SOURCE_READ", `无法读取文件 ${file.path}：${describeError(error)}`, { cause: error });
      }
      if (!before || before.type !== "file") return null;
      let data: Uint8Array;
      try {
        data = new Uint8Array(await this.adapter.readBinary(file.path));
      } catch (error) {
        const after = await this.adapter.stat(file.path).catch(() => null);
        if (!after || after.type !== "file") return null;
        throw new SnapVaultError("SOURCE_READ", `无法读取文件 ${file.path}：${describeError(error)}`, { cause: error });
      }
      let after: { type: "file" | "folder"; size: number; mtime: number } | null;
      try {
        after = await this.adapter.stat(file.path);
      } catch (error) {
        throw new SnapVaultError("SOURCE_READ", `无法确认文件状态 ${file.path}：${describeError(error)}`, { cause: error });
      }
      if (!after || after.type !== "file") return null;
      const stable = data.byteLength === before.size && data.byteLength === after.size && Math.trunc(before.mtime) === Math.trunc(after.mtime);
      if (stable) {
        return {
          entry: { path: file.path, type: "file", hash: sha256Hex(data), size: data.byteLength, mtimeMs: Math.trunc(after.mtime) },
          data,
        };
      }
      if (attempt < 2) {
        await new Promise<void>((resolve) => {
          const delay = 25 * (attempt + 1);
          if (typeof window !== "undefined") window.setTimeout(resolve, delay);
          else globalThis.setTimeout(resolve, delay);
        });
      }
    }
    throw new SnapVaultError("UNSTABLE_FILE", `文件在备份期间持续变化，无法取得稳定副本：${file.path}。`);
  }
}
