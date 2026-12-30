import type { BackupProfile, SnapshotFileEntry } from "./types";

export interface BackupSourceFile {
  path: string;
  size: number;
  mtimeMs: number;
}

export interface BackupSourceTree {
  files: BackupSourceFile[];
  directories: string[];
  warnings: string[];
}

export interface VaultSource {
  scan(profile: BackupProfile, options?: { signal?: AbortSignal; onFile?: (file: BackupSourceFile) => void }): Promise<BackupSourceTree>;
  read(file: BackupSourceFile, signal?: AbortSignal): Promise<{ entry: SnapshotFileEntry; data: Uint8Array } | null>;
}
