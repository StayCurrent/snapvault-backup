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
  it("writes a verified recovery point into a brand-new visible vault folder", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Keep.md", "untouched");
    const { manifest, objects } = buildManifest({ "Note.md": "hello", "folder/A.md": "A" });
    const result = await restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter, "Recovered");
    expect(result).toMatchObject({
      snapshotId: manifest.id,
      destination: "Recovered",
      restoredFiles: 2,
      restoredDirectories: 1,
      skippedFiles: 0,
    });
    expect(result.restoredBytes).toBe(6);
    expect(adapter.fileText("Recovered/Note.md")).toBe("hello");
    expect(adapter.fileText("Recovered/folder/A.md")).toBe("A");
    expect(adapter.fileText("Keep.md")).toBe("untouched");
    expect(adapter.filePaths().some((path) => path.startsWith(".snapvault-restore-"))).toBe(false);
    expect(adapter.filePaths().some((path) => path.startsWith("Recovered/") && path.includes(".."))).toBe(false);
  });

  it("refuses to overwrite an existing folder and never downloads into it", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Existing/Note.md", "old");
    const { manifest, objects } = buildManifest({ "Note.md": "new" });
    await expect(restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter, "Existing")).rejects.toMatchObject({
      code: "BAD_DESTINATION",
    });
    expect(adapter.fileText("Existing/Note.md")).toBe("old");
    expect(adapter.filePaths()).toEqual(["Existing/Note.md"]);
  });

  it("refuses hidden destinations and mismatched backup sets", async () => {
    const adapter = new FakeVaultAdapter();
    const { manifest, objects } = buildManifest({ "Note.md": "new" });
    await expect(restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter, ".hidden-restore")).rejects.toMatchObject({
      code: "BAD_DESTINATION",
    });
    const other = buildManifest({ "Note.md": "new" });
    await expect(
      restoreSnapshotToVault(fakeRepository("vs-ffffffffffffffffffffffff", other.objects), other.manifest, adapter, "Other"),
    ).rejects.toMatchObject({ code: "BAD_MANIFEST" });
  });

  it("cleans the hidden staging folder and leaves the vault untouched when download verification fails", async () => {
    const adapter = new FakeVaultAdapter();
    adapter.writeFile("Keep.md", "untouched");
    const { manifest, objects } = buildManifest({ "Note.md": "hello", "folder/A.md": "A" });
    const failing = new Set([sha256Hex("A")]);
    await expect(
      restoreSnapshotToVault(fakeRepository(SET_ID, objects, failing), manifest, adapter, "Recovered"),
    ).rejects.toMatchObject({ code: "CORRUPT_OBJECT" });
    expect(adapter.filePaths()).toEqual(["Keep.md"]);
    expect(adapter.filePaths().some((path) => path.startsWith(".snapvault-restore-"))).toBe(false);
    expect(adapter.filePaths().some((path) => path.startsWith("Recovered/"))).toBe(false);
    await expect(adapter.exists("Recovered")).resolves.toBe(false);
  });

  it("supports nested visible destinations and keeps the exact file bytes", async () => {
    const adapter = new FakeVaultAdapter();
    const { manifest, objects } = buildManifest({ "binary.bin": "abc" });
    const result = await restoreSnapshotToVault(fakeRepository(SET_ID, objects), manifest, adapter, "SnapVault Restored/2026-12-30");
    expect(result.destination).toBe("SnapVault Restored/2026-12-30");
    expect(adapter.fileText("SnapVault Restored/2026-12-30/binary.bin")).toBe("abc");
    await expect(adapter.exists("SnapVault Restored")).resolves.toBe(true);
  });
});
