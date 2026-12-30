import { describe, expect, it } from "vitest";
import { sha256Hex } from "../src/core/codec";
import { SnapVaultError } from "../src/core/errors";
import { MobileVaultSource } from "../src/platform/mobile-vault-source";
import { FakeVaultAdapter } from "./mobile-helpers";

function makeAdapter(): FakeVaultAdapter {
  const adapter = new FakeVaultAdapter();
  adapter.writeFile("Note.md", "root note");
  adapter.writeFile("folder/A.md", "A");
  adapter.writeFile("folder/sub/B.md", "B");
  adapter.writeFile(".obsidian/app.json", '{"safe":true}');
  adapter.writeFile(".obsidian/workspace.json", '{"layout":"ephemeral"}');
  adapter.writeFile(".obsidian/plugins/demo/data.json", '{"token":"MUST_NOT_BACKUP"}');
  adapter.writeFile(".obsidian/plugins/snapvault-backup/data.json", '{"self":true}');
  adapter.writeFile(".trash/old.md", "deleted");
  adapter.writeFile(".hidden/secret.md", "hidden");
  adapter.writeFile("Thumbs.db", "junk");
  return adapter;
}

describe("MobileVaultSource", () => {
  it("scans the Vault through the adapter and applies the same profile rules as desktop", async () => {
    const source = new MobileVaultSource(makeAdapter());
    const notes = await source.scan("notes");
    expect(notes.files.map((file) => file.path)).toEqual(["Note.md", "folder/A.md", "folder/sub/B.md"]);
    expect(notes.directories).toContain("folder");
    expect(notes.directories).toContain("folder/sub");
    expect(notes.warnings).toEqual([]);

    const settings = await source.scan("notes-and-settings");
    expect(settings.files.map((file) => file.path)).toEqual([
      ".obsidian/app.json",
      "Note.md",
      "folder/A.md",
      "folder/sub/B.md",
    ]);
    expect(settings.files.map((file) => file.path)).not.toContain(".obsidian/workspace.json");
    expect(settings.files.map((file) => file.path)).not.toContain(".obsidian/plugins/demo/data.json");
    expect(settings.files.map((file) => file.path)).not.toContain(".obsidian/plugins/snapvault-backup/data.json");
    expect(settings.directories).toContain(".obsidian");
    expect(settings.directories).not.toContain(".obsidian/plugins/snapvault-backup");
  });

  it("supports adapters that return folder-relative names in list()", async () => {
    const adapter = makeAdapter();
    adapter.list = async (path: string) => {
      if (path === "") return { files: ["Note.md"], folders: ["folder"] };
      if (path === "folder") return { files: ["A.md"], folders: ["sub"] };
      if (path === "folder/sub") return { files: ["B.md"], folders: [] };
      return { files: [], folders: [] };
    };
    const source = new MobileVaultSource(adapter);
    const scan = await source.scan("notes");
    expect(scan.files.map((file) => file.path)).toEqual(["Note.md", "folder/A.md", "folder/sub/B.md"]);
    expect(scan.directories).toEqual(["folder", "folder/sub"]);
  });

  it("reads a stable file and returns its exact hash, size and timestamp", async () => {
    const adapter = makeAdapter();
    const source = new MobileVaultSource(adapter);
    const scan = await source.scan("notes");
    const file = scan.files.find((candidate) => candidate.path === "folder/A.md")!;
    const stat = await adapter.stat("folder/A.md");
    const read = await source.read(file);
    expect(read).not.toBeNull();
    expect(read!.entry).toEqual({
      path: "folder/A.md",
      type: "file",
      hash: sha256Hex("A"),
      size: 1,
      mtimeMs: Math.trunc(stat!.mtime),
    });
    expect(new TextDecoder().decode(read!.data)).toBe("A");
  });

  it("returns null when a scanned file disappears before it can be read", async () => {
    const adapter = makeAdapter();
    const source = new MobileVaultSource(adapter);
    const scan = await source.scan("notes");
    const file = scan.files.find((candidate) => candidate.path === "Note.md")!;
    adapter.deleteFile("Note.md");
    expect(await source.read(file)).toBeNull();

    const scanAgain = await source.scan("notes");
    const target = scanAgain.files.find((candidate) => candidate.path === "folder/A.md")!;
    adapter.readBinary = async () => {
      adapter.deleteFile("folder/A.md");
      throw new Error("vanished");
    };
    expect(await source.read(target)).toBeNull();
  });

  it("retries changing files and fails with UNSTABLE_FILE after three attempts", async () => {
    const adapter = makeAdapter();
    const source = new MobileVaultSource(adapter);
    const scan = await source.scan("notes");
    const file = scan.files.find((candidate) => candidate.path === "Note.md")!;
    const originalRead = adapter.readBinary.bind(adapter);
    let reads = 0;
    adapter.readBinary = async (path: string) => {
      const buffer = await originalRead(path);
      reads += 1;
      adapter.writeFile(path, `changed-${reads}`);
      return buffer;
    };
    let caught: unknown;
    try {
      await source.read(file);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(SnapVaultError);
    expect((caught as SnapVaultError).code).toBe("UNSTABLE_FILE");
    expect(reads).toBe(3);
  });

  it("wraps adapter list failures with a readable source error", async () => {
    const adapter = makeAdapter();
    adapter.list = async () => {
      throw new Error("permission denied");
    };
    const source = new MobileVaultSource(adapter);
    await expect(source.scan("notes")).rejects.toMatchObject({ code: "SOURCE_READ" });
  });
});
