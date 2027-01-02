import { describe, expect, it } from "vitest";
import { sha256Hex, utf8ToBytes } from "../src/core/codec";
import { SnapVaultError } from "../src/core/errors";
import { makeBackupFolderName, makeManifest, makeSnapshotId } from "../src/core/format";
import { restoreSnapshotToVault } from "../src/core/mobile-restore";
import type { BackupRepository } from "../src/core/repository";
import type { SnapshotFileEntry, SnapshotManifest } from "../src/core/types";
import { FakeVaultAdapter } from "./mobile-helpers";

const SET_ID = "vs-0123456789abcdef01234567";
const SNAPSHOT_DATE = new Date("2026-12-30T08:00:00.000Z");

function conflictStamp(date: Date): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

const STAMP = conflictStamp(SNAPSHOT_DATE);

function buildManifest(contents: Record<string, string>): { manifest: SnapshotManifest; objects: Map<string, Uint8Array> } {
  const objects = new Map<string, Uint8Array>();
  const files: SnapshotFileEntry[] = [];
  const directories = new Set<string>();
  for (const [path, text] of Object.entries(contents)) {
    const bytes = utf8ToBytes(text);
    objects.set(sha256Hex(bytes), bytes);
    files.push({ path, type: "file", hash: sha256Hex(bytes), size: bytes.byteLength, mtimeMs: 1 });
    const segments = path.split("/");
    for (let index = 1; index < segments.length; index += 1) directories.add(segments.slice(0, index).join("/"));
  }
  const manifest = makeManifest(
    {
      format: "snapvault-snapshot",
      version: 1,
      id: makeSnapshotId(SNAPSHOT_DATE, "full"),
      backupSetId: SET_ID,
      mode: "full",
      createdAt: SNAPSHOT_DATE.toISOString(),
      backupFolderName: makeBackupFolderName(SNAPSHOT_DATE, "full"),
      deviceId: "device-0123456789abcdef",
      deviceName: "Test Phone",
      profile: "notes",
      files: [],
      directories: [...directories].sort(),
      totalBytes: files.reduce((total, file) => total + file.size, 0),
      warnings: [],
      stats: { added: files.length, modified: 0, deleted: 0, unchanged: 0 },
    },
    files,
  );
  return { manifest, objects };
}

function fakeRepository(setId: string, objects: Map<string, Uint8Array>, failHashes: Set<string> = new Set()): BackupRepository {
  return {
    backupSetId: setId,
    async readObject(hash: string, expectedSize?: number): Promise<Uint8Array> {
      if (failHashes.has(hash)) throw new SnapVaultError("CORRUPT_OBJECT", "simulated corrupt object");
      const data = objects.get(hash);
      if (!data || (expectedSize !== undefined && data.byteLength !== expectedSize)) {
        throw new SnapVaultError("OBJECT_MISSING", "simulated missing object");
      }
      return data;
    },
  } as unknown as BackupRepository;
}

describe("restoreSnapshotToVault", () => {
  it("merges a verified recovery point into the current vault at its original paths", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Keep.md", "untouched");
    const { manifest, objects } = buildManifest({ "Note.md": "hello", "folder/A.md": "A" });
    const result = await restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter);
    expect(result).toMatchObject({
      snapshotId: manifest.id,
      restoredFiles: 2,
      restoredDirectories: 1,
      skippedFiles: 0,
      overwrittenFiles: 0,
    });
    expect(result.restoredBytes).toBe(6);
    expect(result.conflictFiles).toEqual([]);
    expect(adapter.fileText("Note.md")).toBe("hello");
    expect(adapter.fileText("folder/A.md")).toBe("A");
    expect(adapter.fileText("Keep.md")).toBe("untouched");
    expect(adapter.filePaths().some((path) => path.startsWith(".snapvault-restore-"))).toBe(false);
    expect(adapter.filePaths().some((path) => path.startsWith("SnapVault Restored/"))).toBe(false);
  });

  it("keeps both differing files and skips identical files by default", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Note.md", "current version");
    adapter.writeFile("Same.md", "same content");
    const { manifest, objects } = buildManifest({
      "Note.md": "backup version",
      "Same.md": "same content",
    });
    const result = await restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter);
    expect(result.restoredFiles).toBe(1);
    expect(result.skippedFiles).toBe(1);
    expect(result.overwrittenFiles).toBe(0);
    expect(result.conflictFiles).toEqual([`Note (恢复冲突 ${STAMP}).md`]);
    expect(adapter.fileText("Note.md")).toBe("current version");
    expect(adapter.fileText(`Note (恢复冲突 ${STAMP}).md`)).toBe("backup version");
    expect(adapter.fileText("Same.md")).toBe("same content");
  });

  it("numbers a second conflict copy instead of overwriting it", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Note.md", "current");
    adapter.writeFile(`Note (恢复冲突 ${STAMP}).md`, "older conflict");
    const { manifest, objects } = buildManifest({ "Note.md": "from backup" });
    const result = await restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter);
    expect(result.conflictFiles).toEqual([`Note (恢复冲突 ${STAMP} 2).md`]);
    expect(adapter.fileText(`Note (恢复冲突 ${STAMP}).md`)).toBe("older conflict");
    expect(adapter.fileText(`Note (恢复冲突 ${STAMP} 2).md`)).toBe("from backup");
  });

  it("overwrites differing files only when explicitly requested and still skips identical files", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Note.md", "current version");
    adapter.writeFile("Same.md", "same content");
    const { manifest, objects } = buildManifest({
      "Note.md": "backup version",
      "Same.md": "same content",
    });
    const result = await restoreSnapshotToVault(
      fakeRepository(SET_ID, objects),
      manifest,
      adapter,
      { conflictMode: "overwrite" },
    );
    expect(result.restoredFiles).toBe(1);
    expect(result.skippedFiles).toBe(1);
    expect(result.overwrittenFiles).toBe(1);
    expect(result.conflictFiles).toEqual([]);
    expect(adapter.fileText("Note.md")).toBe("backup version");
    expect(adapter.fileText("Same.md")).toBe("same content");
    expect(adapter.filePaths().some((path) => path.includes("恢复冲突"))).toBe(false);
  });

  it("restores a deleted file at its original path without deleting extra current files", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("OnlyInVault.md", "local");
    const { manifest, objects } = buildManifest({ "Deleted.md": "restored" });
    const result = await restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter);
    expect(result.restoredFiles).toBe(1);
    expect(adapter.fileText("Deleted.md")).toBe("restored");
    expect(adapter.fileText("OnlyInVault.md")).toBe("local");
  });

  it("moves a restored directory beside an existing file and preserves both", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Projects", "this is a file");
    const { manifest, objects } = buildManifest({ "Projects/Note.md": "project note" });
    const result = await restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter);
    const conflictDirectory = result.conflictDirectories[0];
    expect(conflictDirectory).toBe(`Projects (恢复冲突 ${STAMP})`);
    expect(result.conflictFiles).toEqual([]);
    expect(result.restoredFiles).toBe(1);
    expect(adapter.fileText("Projects")).toBe("this is a file");
    expect(adapter.fileText(`${conflictDirectory}/Note.md`)).toBe("project note");
  });

  it("keeps a directory when the backup has a same-named file, even in overwrite mode", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Note.md/Existing.md", "keep me");
    const { manifest, objects } = buildManifest({ "Note.md": "restored file" });
    const result = await restoreSnapshotToVault(
      fakeRepository(SET_ID, objects),
      manifest,
      adapter,
      { conflictMode: "overwrite" },
    );
    expect(result.overwrittenFiles).toBe(0);
    expect(result.conflictFiles).toHaveLength(1);
    expect(adapter.fileText("Note.md/Existing.md")).toBe("keep me");
    expect(adapter.fileText(result.conflictFiles[0]!)).toBe("restored file");
  });

  it("refuses a mismatched backup set", async () => {
    const adapter = new FakeVaultAdapter();
    const { manifest, objects } = buildManifest({ "Note.md": "new" });
    await expect(
      restoreSnapshotToVault(fakeRepository("vs-ffffffffffffffffffffffff", objects), manifest, adapter),
    ).rejects.toMatchObject({ code: "BAD_MANIFEST" });
    expect(adapter.filePaths()).toEqual([]);
  });

  it("cleans the hidden staging folder and leaves the vault untouched when download verification fails", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Keep.md", "untouched");
    const { manifest, objects } = buildManifest({ "Note.md": "hello", "folder/A.md": "A" });
    const failing = new Set([sha256Hex("A")]);
    await expect(
      restoreSnapshotToVault(fakeRepository(SET_ID, objects, failing), manifest, adapter),
    ).rejects.toMatchObject({ code: "CORRUPT_OBJECT" });
    expect(adapter.filePaths()).toEqual(["Keep.md"]);
    expect(adapter.filePaths().some((path) => path.startsWith(".snapvault-restore-"))).toBe(false);
    expect(adapter.hasFile("Note.md")).toBe(false);
    expect(adapter.hasFile("folder/A.md")).toBe(false);
  });
});
