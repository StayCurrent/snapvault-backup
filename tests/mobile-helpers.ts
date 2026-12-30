/** Browser-style doubles used by the mobile tests (no Node modules are needed). */

function normalize(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

export class MemoryStorage {
  readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

export class FakeSecretStorage {
  readonly values = new Map<string, string>();
  getSecret(id: string): string | null {
    return this.values.get(id) ?? null;
  }
  setSecret(id: string, value: string): void {
    if (value) this.values.set(id, value);
    else this.values.delete(id);
  }
}

/**
 * In-memory DataAdapter with Obsidian's mobile semantics: list() returns
 * vault-absolute paths, stat() reports unix timestamps and rename() moves
 * folders recursively. Used for scan, backup and restore tests.
 */
export class FakeVaultAdapter {
  private readonly files = new Map<string, Uint8Array>();
  private readonly dirs = new Set<string>([""]);
  private readonly mtimes = new Map<string, number>();
  private clock = 1_700_000_000_000;

  writeFile(path: string, content: string | Uint8Array): void {
    const target = normalize(path);
    this.addParents(target);
    const bytes = typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);
    this.files.set(target, bytes);
    this.mtimes.set(target, ++this.clock);
  }

  deleteFile(path: string): void {
    const target = normalize(path);
    this.files.delete(target);
    this.mtimes.delete(target);
  }

  fileText(path: string): string | undefined {
    const data = this.files.get(normalize(path));
    return data ? new TextDecoder().decode(data) : undefined;
  }

  fileBytes(path: string): Uint8Array | undefined {
    const data = this.files.get(normalize(path));
    return data ? new Uint8Array(data) : undefined;
  }

  filePaths(): string[] {
    return [...this.files.keys()].sort();
  }

  hasFile(path: string): boolean {
    return this.files.has(normalize(path));
  }

  private addParents(path: string): void {
    const segments = path.split("/");
    for (let index = 1; index < segments.length; index += 1) {
      this.dirs.add(segments.slice(0, index).join("/"));
    }
  }

  async list(path: string): Promise<{ files: string[]; folders: string[] }> {
    const base = normalize(path);
    if (base && !this.dirs.has(base)) return { files: [], folders: [] };
    const prefix = base ? `${base}/` : "";
    const files: string[] = [];
    const folders: string[] = [];
    for (const file of this.files.keys()) {
      if (!file.startsWith(prefix)) continue;
      if (!file.slice(prefix.length).includes("/")) files.push(file);
    }
    for (const dir of this.dirs) {
      if (!dir || !dir.startsWith(prefix)) continue;
      if (!dir.slice(prefix.length).includes("/")) folders.push(dir);
    }
    return { files: files.sort(), folders: folders.sort() };
  }

  async stat(path: string): Promise<{ type: "file" | "folder"; size: number; mtime: number } | null> {
    const target = normalize(path);
    if (this.files.has(target)) {
      return { type: "file", size: this.files.get(target)!.byteLength, mtime: this.mtimes.get(target) ?? 0 };
    }
    if (this.dirs.has(target)) return { type: "folder", size: 0, mtime: 0 };
    return null;
  }

  async readBinary(path: string): Promise<ArrayBuffer> {
    const data = this.files.get(normalize(path));
    if (!data) throw new Error(`ENOENT: ${path}`);
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    return copy.buffer;
  }

  async exists(path: string): Promise<boolean> {
    const target = normalize(path);
    return target === "" || this.files.has(target) || this.dirs.has(target);
  }

  async mkdir(path: string): Promise<void> {
    const target = normalize(path);
    if (!target) return;
    this.addParents(target);
    this.dirs.add(target);
  }

  async writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    this.writeFile(path, new Uint8Array(data));
  }

  async rename(oldPath: string, newPath: string): Promise<void> {
    const from = normalize(oldPath);
    const to = normalize(newPath);
    if (!from || !to) throw new Error("cannot rename the vault root");
    if (this.files.has(from)) {
      const data = this.files.get(from)!;
      const mtime = this.mtimes.get(from) ?? this.clock;
      this.files.delete(from);
      this.mtimes.delete(from);
      this.addParents(to);
      this.files.set(to, data);
      this.mtimes.set(to, mtime);
      return;
    }
    if (!this.dirs.has(from)) throw new Error(`ENOENT: ${from}`);
    const oldPrefix = `${from}/`;
    const movingFiles = [...this.files.entries()]
      .filter(([file]) => file.startsWith(oldPrefix))
      .map(([file, data]) => ({ file, data, mtime: this.mtimes.get(file) ?? this.clock }));
    const movingDirs = [...this.dirs].filter((dir) => dir === from || dir.startsWith(oldPrefix));
    for (const item of movingFiles) {
      this.files.delete(item.file);
      this.mtimes.delete(item.file);
    }
    for (const dir of movingDirs) this.dirs.delete(dir);
    this.addParents(to);
    this.dirs.add(to);
    for (const item of movingFiles) {
      const destination = `${to}${item.file.slice(from.length)}`;
      this.files.set(destination, item.data);
      this.mtimes.set(destination, item.mtime);
    }
    for (const dir of movingDirs) {
      if (dir === from) continue;
      this.dirs.add(`${to}${dir.slice(from.length)}`);
    }
  }

  async rmdir(path: string, recursive: boolean): Promise<void> {
    const target = normalize(path);
    if (!this.dirs.has(target)) throw new Error(`ENOENT: ${target}`);
    const prefix = `${target}/`;
    const containedFiles = [...this.files.keys()].filter((file) => file.startsWith(prefix));
    const containedDirs = [...this.dirs].filter((dir) => dir.startsWith(prefix));
    if (!recursive && (containedFiles.length > 0 || containedDirs.length > 0)) throw new Error("ENOTEMPTY");
    for (const file of containedFiles) {
      this.files.delete(file);
      this.mtimes.delete(file);
    }
    for (const dir of containedDirs) this.dirs.delete(dir);
    this.dirs.delete(target);
  }
}
