import type { Dirent, Stats } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { sha256Hex } from "./codec";
import { describeError, errorCode, throwIfAborted, SnapVaultError } from "./errors";
import { shouldIncludeVaultPath } from "./source-rules";
import type { BackupSourceFile, VaultSource } from "./source-types";
import { normalizeSlashes } from "./storage-paths";
import type { BackupProfile, SnapshotFileEntry } from "./types";

export { shouldIncludeVaultPath } from "./source-rules";

export interface SourceFile extends BackupSourceFile {
  absolutePath: string;
}

export interface SourceTree {
  files: SourceFile[];
  directories: string[];
  warnings: string[];
}

export async function scanVaultTree(
  rootDir: string,
  profile: BackupProfile,
  options?: { signal?: AbortSignal; onFile?: (file: SourceFile) => void },
): Promise<SourceTree> {
  const root = path.resolve(rootDir);
  const files: SourceFile[] = [];
  const directories: string[] = [];
  const warnings: string[] = [];
  let rootStat: Stats;
  try {
    rootStat = await fs.stat(root);
  } catch (error) {
    throw new SnapVaultError("SOURCE_READ", `无法访问知识库文件夹：${describeError(error)}`, { cause: error });
  }
  if (!rootStat.isDirectory()) {
    throw new SnapVaultError("SOURCE_READ", "知识库路径不是一个文件夹。");
  }

  const walk = async (absoluteDir: string, relativeDir: string): Promise<void> => {
    throwIfAborted(options?.signal);
    let entries: Dirent[];
    try {
      entries = await fs.readdir(absoluteDir, { withFileTypes: true });
    } catch (error) {
      throw new SnapVaultError("SOURCE_READ", `无法读取知识库文件夹 ${relativeDir || "."}：${describeError(error)}`, {
        cause: error,
      });
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      throwIfAborted(options?.signal);
      const relative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      const absolutePath = path.join(absoluteDir, entry.name);
      if (entry.isSymbolicLink()) {
        warnings.push(`已跳过符号链接或目录联接：${relative}`);
        continue;
      }
      if (entry.isDirectory()) {
        if (!shouldIncludeVaultPath(relative, profile, true)) continue;
        directories.push(relative);
        await walk(absolutePath, relative);
        continue;
      }
      if (!entry.isFile()) {
        warnings.push(`已跳过非普通文件：${relative}`);
        continue;
      }
      if (!shouldIncludeVaultPath(relative, profile, false)) continue;
      let stat: Stats;
      try {
        stat = await fs.lstat(absolutePath);
      } catch (error) {
        if (errorCode(error) === "ENOENT") continue;
        throw new SnapVaultError("SOURCE_READ", `无法读取文件信息 ${relative}：${describeError(error)}`, { cause: error });
      }
      if (!stat.isFile()) continue;
      const file: SourceFile = {
        path: normalizeSlashes(relative),
        absolutePath,
        size: stat.size,
        mtimeMs: Math.trunc(stat.mtimeMs),
      };
      files.push(file);
      options?.onFile?.(file);
    }
  };

  await walk(root, "");
  directories.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return { files, directories, warnings };
}

export async function readSourceFile(
  file: SourceFile,
  signal?: AbortSignal,
): Promise<{ entry: SnapshotFileEntry; data: Uint8Array } | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    throwIfAborted(signal);
    let before: Stats;
    try {
      before = await fs.lstat(file.absolutePath);
    } catch (error) {
      if (errorCode(error) === "ENOENT") return null;
      throw new SnapVaultError("SOURCE_READ", `无法读取文件 ${file.path}：${describeError(error)}`, { cause: error });
    }
    if (!before.isFile()) return null;
    let data: Buffer;
    try {
      data = await fs.readFile(file.absolutePath);
    } catch (error) {
      if (errorCode(error) === "ENOENT") return null;
      throw new SnapVaultError("SOURCE_READ", `无法读取文件 ${file.path}：${describeError(error)}`, { cause: error });
    }
    let after: Stats;
    try {
      after = await fs.lstat(file.absolutePath);
    } catch (error) {
      if (errorCode(error) === "ENOENT") return null;
      throw new SnapVaultError("SOURCE_READ", `无法确认文件状态 ${file.path}：${describeError(error)}`, { cause: error });
    }
    const stable =
      after.isFile() &&
      data.byteLength === before.size &&
      data.byteLength === after.size &&
      Math.trunc(before.mtimeMs) === Math.trunc(after.mtimeMs);
    if (stable) {
      return {
        entry: {
          path: file.path,
          type: "file",
          hash: sha256Hex(data),
          size: data.byteLength,
          mtimeMs: Math.trunc(after.mtimeMs),
        },
        data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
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
  throw new SnapVaultError(
    "UNSTABLE_FILE",
    `文件在备份期间持续变化，无法取得稳定副本：${file.path}。请稍后重试，或将频繁变化的文件排除。`,
  );
}

/** Desktop adapter around the Node filesystem scanner used by the shared backup engine. */
export function createFsBackupSource(rootDir: string): VaultSource {
  return {
    scan: (profile, options) => scanVaultTree(rootDir, profile, options),
    read: (file, signal) => readSourceFile(file as SourceFile, signal),
  };
}
