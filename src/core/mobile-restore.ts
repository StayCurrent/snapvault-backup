import { randomHex, sha256Hex, toArrayBuffer } from "./codec";
import { throwIfAborted, SnapVaultError } from "./errors";
import { validateManifestShape } from "./format";
import type { BackupRepository } from "./repository";
import { validateVaultRelativePath } from "./storage-paths";
import type { BackupProgress, SnapshotManifest } from "./types";

export type RestoreConflictMode = "keep-both" | "overwrite";

export interface MobileRestoreAdapter {
  exists(path: string): Promise<boolean>;
  stat(path: string): Promise<{ type: "file" | "folder"; size?: number; mtime?: number } | null>;
  mkdir(path: string): Promise<void>;
  writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  readBinary(path: string): Promise<ArrayBuffer>;
  rmdir(path: string, recursive: boolean): Promise<void>;
}

export interface MobileRestoreOptions {
  signal?: AbortSignal;
  onProgress?: (progress: BackupProgress) => void;
  /** How to handle an existing file at a restored path. Default: keep both. */
  conflictMode?: RestoreConflictMode;
}

export interface MobileRestoreResult {
  snapshotId: string;
  restoredFiles: number;
  restoredBytes: number;
  restoredDirectories: number;
  skippedFiles: number;
  overwrittenFiles: number;
  conflictFiles: string[];
  conflictDirectories: string[];
}

function parentDirectories(path: string): string[] {
  const segments = path.split("/");
  const result: string[] = [];
  for (let i = 1; i < segments.length; i += 1) result.push(segments.slice(0, i).join("/"));
  return result;
}

function conflictStamp(date: Date): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function conflictDirectoryPath(path: string, stamp: string, attempt: number): string {
  return `${path} (恢复冲突 ${stamp}${attempt > 1 ? ` ${attempt}` : ""})`;
}

function conflictFilePath(path: string, stamp: string, attempt: number): string {
  const slash = path.lastIndexOf("/");
  const directory = slash >= 0 ? path.slice(0, slash + 1) : "";
  const name = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = name.lastIndexOf(".");
  const hasExtension = dot > 0 && dot < name.length - 1;
  const stem = hasExtension ? name.slice(0, dot) : name;
  const extension = hasExtension ? name.slice(dot) : "";
  return `${directory}${stem} (恢复冲突 ${stamp}${attempt > 1 ? ` ${attempt}` : ""})${extension}`;
}

async function uniqueConflictPath(
  adapter: MobileRestoreAdapter,
  path: string,
  isDirectory: boolean,
  stamp: string,
): Promise<string> {
  for (let attempt = 1; attempt <= 999; attempt += 1) {
    const candidate = isDirectory
      ? conflictDirectoryPath(path, stamp, attempt)
      : conflictFilePath(path, stamp, attempt);
    if (!(await adapter.exists(candidate))) return candidate;
  }
  throw new SnapVaultError("BAD_DESTINATION", `无法为非覆盖恢复生成不重复的冲突名称：${path}`);
}

function createPathResolver(remaps: Map<string, string>): (path: string) => string {
  return (path: string): string => {
    let matched = "";
    for (const directory of remaps.keys()) {
      if ((path === directory || path.startsWith(`${directory}/`)) && directory.length > matched.length) {
        matched = directory;
      }
    }
    if (!matched) return path;
    return `${remaps.get(matched)}${path.slice(matched.length)}`;
  };
}

/**
 * Restore a recovery point into the current vault root, preserving relative
 * paths. Every object is downloaded and checksum-verified in a hidden staging
 * folder before the vault is changed. Existing files are never overwritten by
 * default: differing files are written next to them with a visible conflict
 * marker. When `conflictMode` is `overwrite`, differing existing files are
 * replaced, while files that are already identical are skipped. Files that
 * exist only in the current vault are left alone.
 */
export async function restoreSnapshotToVault(
  repo: BackupRepository,
  manifestInput: SnapshotManifest,
  adapter: MobileRestoreAdapter,
  options: MobileRestoreOptions = {},
): Promise<MobileRestoreResult> {
  const manifest = validateManifestShape(manifestInput);
  if (manifest.backupSetId !== repo.backupSetId) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点不属于当前备份集，已拒绝恢复。");
  }
  for (const item of [...manifest.files.map((file) => file.path), ...manifest.directories]) {
    validateVaultRelativePath(item);
  }

  let staging = "";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `.snapvault-restore-${randomHex(8)}`;
    if (!(await adapter.exists(candidate))) {
      staging = candidate;
      break;
    }
  }
  if (!staging) throw new SnapVaultError("BAD_DESTINATION", "无法创建恢复暂存文件夹，请稍后重试。");

  const conflictMode = options.conflictMode ?? "keep-both";
  const stamp = conflictStamp(new Date(manifest.createdAt));
  let merging = false;
  try {
    await adapter.mkdir(staging);
    const directories = new Set(manifest.directories);
    for (const file of manifest.files) {
      for (const parent of parentDirectories(file.path)) directories.add(parent);
    }
    for (const directory of [...directories].sort()) {
      const path = `${staging}/${directory}`;
      if (!(await adapter.exists(path))) await adapter.mkdir(path);
    }

    let downloadedFiles = 0;
    for (const file of manifest.files) {
      throwIfAborted(options.signal);
      const data = await repo.readObject(file.hash, file.size);
      await adapter.writeBinary(`${staging}/${file.path}`, toArrayBuffer(data));
      downloadedFiles += 1;
      try {
        options.onProgress?.({
          phase: "restoring",
          processed: downloadedFiles,
          total: manifest.files.length,
          currentPath: file.path,
        });
      } catch {
        // Progress reporting must never break restore.
      }
    }
    throwIfAborted(options.signal);

    // All downloads are complete and verified. From this point on the merge is
    // intentionally non-destructive unless the caller explicitly chose overwrite.
    merging = true;
    const sortedDirectories = [...directories].sort((a, b) => {
      const depth = a.split("/").length - b.split("/").length;
      return depth !== 0 ? depth : a < b ? -1 : a > b ? 1 : 0;
    });
    const remaps = new Map<string, string>();
    const conflictDirectories: string[] = [];
    const hasRemappedAncestor = (path: string): boolean => {
      for (const directory of remaps.keys()) {
        if (path.startsWith(`${directory}/`)) return true;
      }
      return false;
    };
    for (const directory of sortedDirectories) {
      if (hasRemappedAncestor(directory)) continue;
      const state = await adapter.stat(directory);
      if (state?.type === "file") {
        const conflict = await uniqueConflictPath(adapter, directory, true, stamp);
        remaps.set(directory, conflict);
        conflictDirectories.push(conflict);
      }
    }

    const resolvePath = createPathResolver(remaps);
    let restoredDirectories = 0;
    for (const directory of sortedDirectories) {
      const target = resolvePath(directory);
      const state = await adapter.stat(target);
      if (state?.type === "file") {
        throw new SnapVaultError("BAD_DESTINATION", `恢复过程中发现目录位置被文件占用：${target}`);
      }
      if (!state) {
        await adapter.mkdir(target);
        restoredDirectories += 1;
      }
    }

    let restoredFiles = 0;
    let restoredBytes = 0;
    let skippedFiles = 0;
    let overwrittenFiles = 0;
    const conflictFiles: string[] = [];
    for (const file of manifest.files) {
      throwIfAborted(options.signal);
      const staged = new Uint8Array(await adapter.readBinary(`${staging}/${file.path}`));
      if (staged.byteLength !== file.size || sha256Hex(staged) !== file.hash) {
        throw new SnapVaultError("INTEGRITY", `恢复暂存内容校验失败：${file.path}`);
      }
      const target = resolvePath(file.path);
      const state = await adapter.stat(target);
      if (!state) {
        await adapter.writeBinary(target, toArrayBuffer(staged));
        restoredFiles += 1;
        restoredBytes += staged.byteLength;
        continue;
      }
      if (state.type === "folder") {
        const conflict = await uniqueConflictPath(adapter, target, false, stamp);
        await adapter.writeBinary(conflict, toArrayBuffer(staged));
        conflictFiles.push(conflict);
        restoredFiles += 1;
        restoredBytes += staged.byteLength;
        continue;
      }
      let current: Uint8Array;
      try {
        current = new Uint8Array(await adapter.readBinary(target));
      } catch (error) {
        throw new SnapVaultError("SOURCE_READ", `无法读取现有文件以判断冲突：${target}`, { cause: error });
      }
      if (current.byteLength === staged.byteLength && sha256Hex(current) === file.hash) {
        skippedFiles += 1;
        continue;
      }
      if (conflictMode === "overwrite") {
        await adapter.writeBinary(target, toArrayBuffer(staged));
        overwrittenFiles += 1;
        restoredFiles += 1;
        restoredBytes += staged.byteLength;
        continue;
      }
      const conflict = await uniqueConflictPath(adapter, target, false, stamp);
      await adapter.writeBinary(conflict, toArrayBuffer(staged));
      conflictFiles.push(conflict);
      restoredFiles += 1;
      restoredBytes += staged.byteLength;
    }
    return {
      snapshotId: manifest.id,
      restoredFiles,
      restoredBytes,
      restoredDirectories,
      skippedFiles,
      overwrittenFiles,
      conflictFiles,
      conflictDirectories,
    };
  } catch (error) {
    if (error instanceof SnapVaultError && error.code === "ABORTED") throw error;
    if (error instanceof SnapVaultError) {
      if (!merging) throw error;
      throw new SnapVaultError(
        error.code,
        `原地恢复没有完全结束，部分新文件可能已写入当前知识库；未选择覆盖的现有文件保持原样：${error.message}`,
        { cause: error },
      );
    }
    if (!merging) {
      throw new SnapVaultError("BAD_DESTINATION", `恢复下载或校验失败，当前知识库未被修改：${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    throw new SnapVaultError("BAD_DESTINATION", `原地恢复没有完全结束，部分文件可能已写入当前知识库：${error instanceof Error ? error.message : String(error)}`, { cause: error });
  } finally {
    await adapter.rmdir(staging, true).catch(() => undefined);
  }
}
