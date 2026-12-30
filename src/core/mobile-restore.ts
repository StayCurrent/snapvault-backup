import { randomHex, toArrayBuffer } from "./codec";
import { throwIfAborted, SnapVaultError } from "./errors";
import { validateManifestShape } from "./format";
import type { BackupRepository } from "./repository";
import { validateVaultRelativePath } from "./storage-paths";
import type { BackupProgress, RestoreResult, SnapshotManifest } from "./types";

export interface MobileRestoreAdapter {
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  rename(oldPath: string, newPath: string): Promise<void>;
  rmdir(path: string, recursive: boolean): Promise<void>;
}

export interface MobileRestoreOptions {
  signal?: AbortSignal;
  onProgress?: (progress: BackupProgress) => void;
}

function parentDirectories(path: string): string[] {
  const segments = path.split("/");
  const result: string[] = [];
  for (let i = 1; i < segments.length; i += 1) result.push(segments.slice(0, i).join("/"));
  return result;
}

/**
 * Restore a recovery point into a brand-new folder inside the current vault.
 * All objects are downloaded and verified by the repository into an internal
 * staging folder first; the visible destination appears only after every write succeeds.
 */
export async function restoreSnapshotToVault(
  repo: BackupRepository,
  manifestInput: SnapshotManifest,
  adapter: MobileRestoreAdapter,
  destination: string,
  options: MobileRestoreOptions = {},
): Promise<RestoreResult> {
  const manifest = validateManifestShape(manifestInput);
  if (manifest.backupSetId !== repo.backupSetId) {
    throw new SnapVaultError("BAD_MANIFEST", "恢复点不属于当前备份集，已拒绝恢复。");
  }
  const segments = validateVaultRelativePath(destination.trim());
  if (segments.some((segment) => segment.startsWith("."))) {
    throw new SnapVaultError("BAD_DESTINATION", "恢复位置必须是当前知识库内的可见新文件夹，不能使用隐藏目录。");
  }
  const normalized = segments.join("/");
  if (await adapter.exists(normalized)) {
    throw new SnapVaultError("BAD_DESTINATION", "恢复位置已存在。为保护现有数据，请选择一个新文件夹。");
  }
  for (const item of [...manifest.files.map((file) => file.path), ...manifest.directories]) validateVaultRelativePath(item);

  let staging = "";
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = `.snapvault-restore-${randomHex(8)}`;
    if (!(await adapter.exists(candidate))) {
      staging = candidate;
      break;
    }
  }
  if (!staging) throw new SnapVaultError("BAD_DESTINATION", "无法创建恢复暂存文件夹，请稍后重试。");

  try {
    for (const parent of parentDirectories(normalized)) {
      if (!(await adapter.exists(parent))) await adapter.mkdir(parent);
    }
    await adapter.mkdir(staging);
    const directories = new Set(manifest.directories);
    for (const file of manifest.files) for (const parent of parentDirectories(file.path)) directories.add(parent);
    for (const directory of [...directories].sort()) {
      const path = `${staging}/${directory}`;
      if (!(await adapter.exists(path))) await adapter.mkdir(path);
    }
    let restoredFiles = 0;
    let restoredBytes = 0;
    for (const file of manifest.files) {
      throwIfAborted(options.signal);
      const data = await repo.readObject(file.hash, file.size);
      await adapter.writeBinary(`${staging}/${file.path}`, toArrayBuffer(data));
      restoredFiles += 1;
      restoredBytes += data.byteLength;
      try {
        options.onProgress?.({ phase: "restoring", processed: restoredFiles, total: manifest.files.length, currentPath: file.path });
      } catch {
        // Progress reporting must never break restore.
      }
    }
    throwIfAborted(options.signal);
    if (await adapter.exists(normalized)) {
      throw new SnapVaultError("BAD_DESTINATION", "恢复位置在下载期间出现了其他内容，未覆盖它。请选择新位置。");
    }
    await adapter.rename(staging, normalized);
    return {
      snapshotId: manifest.id,
      destination: normalized,
      restoredFiles,
      restoredBytes,
      restoredDirectories: manifest.directories.length,
      skippedFiles: 0,
    };
  } catch (error) {
    await adapter.rmdir(staging, true).catch(() => undefined);
    if (error instanceof SnapVaultError) throw error;
    throw new SnapVaultError("BAD_DESTINATION", `恢复没有完成，当前知识库未被修改：${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}
