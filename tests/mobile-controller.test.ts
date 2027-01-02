import fs from "node:fs/promises";
import path from "node:path";
import type { Plugin } from "obsidian";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/core/codec";
import { createMobileBackupPlan } from "../src/core/mobile-plan";
import type { BackupPlan, OssTargetConfig } from "../src/core/types";
import { SecretCredentialStore } from "../src/platform/credential-store";
import { LocalTarget } from "../src/targets/local-target";
import { MobileBackupController } from "../src/ui/mobile-backup-controller";
import { makeTempDir, removeTempDir } from "./helpers";
import { FakeSecretStorage, FakeVaultAdapter, MemoryStorage } from "./mobile-helpers";

const S3_TARGET: OssTargetConfig = {
  kind: "oss",
  provider: "s3",
  region: "us-east-1",
  bucket: "vault-backups",
  prefix: "snapvault",
  endpoint: "https://s3.example.com",
};
const CREDENTIAL = { accessKeyId: "TEST-ACCESS-KEY", accessKeySecret: "super-secret-token" };

interface TestApp {
  vault: { getName(): string; adapter: FakeVaultAdapter };
  secretStorage: FakeSecretStorage;
}

function makeApp(adapter: FakeVaultAdapter): TestApp {
  return {
    vault: { getName: () => "Test Vault", adapter },
    secretStorage: new FakeSecretStorage(),
  };
}

function makePlugin(app: TestApp): Plugin {
  return {
    app,
    manifest: { id: "snapvault-backup", version: "1.3.15" },
  } as unknown as Plugin;
}

function makePlan(name = "Phone backup"): BackupPlan {
  return createMobileBackupPlan({
    name,
    target: S3_TARGET,
    profile: "notes",
    readableBackups: "markdown",
    schedule: {
      strategy: "full-and-incremental",
      fullMode: "interval",
      fullEvery: { value: 1, unit: "day" },
      startupDelaySeconds: 10,
      incrementalEvery: { value: 1, unit: "hour" },
    },
    retention: { days: 30, minPoints: 3, graceDays: 7 },
  });
}

function makeController(app: TestApp, storage: MemoryStorage, targetRoot: string, stateKey = "mobile-test"): MobileBackupController {
  return new MobileBackupController(makePlugin(app), {
    storage,
    stateKey,
    targetFactory: () => new LocalTarget(targetRoot),
  });
}

describe("MobileBackupController", () => {
  let root: string;
  let targetRoot: string;
  let adapter: FakeVaultAdapter;
  let app: TestApp;
  let storage: MemoryStorage;

  beforeEach(async () => {
    root = await makeTempDir("snapvault-mobile-controller");
    targetRoot = path.join(root, "target");
    adapter = new FakeVaultAdapter();
    adapter.writeFile("Note.md", "first version");
    adapter.writeFile("folder/Sub.md", "sub note");
    adapter.writeFile(".obsidian/app.json", '{"safe":true}');
    app = makeApp(adapter);
    storage = new MemoryStorage();
  });

  afterEach(async () => {
    await removeTempDir(root);
  });

  it("saves a cloud plan without credentials in local state and runs backup, verify, cleanup and restore", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await expect(controller.savePlan(makePlan("No credentials"))).rejects.toMatchObject({ code: "CREDENTIALS_MISSING" });
    await expect(
      controller.savePlan(makePlan("Partial credentials"), { accessKeyId: "only-id", accessKeySecret: "" }),
    ).rejects.toMatchObject({ code: "CREDENTIALS_MISSING" });

    await controller.savePlan(plan, CREDENTIAL);
    expect(controller.state.plans).toHaveLength(1);
    expect(controller.hasCredential(plan.id)).toBe(true);
    expect(controller.savedCredential(plan.id)).toEqual(CREDENTIAL);
    const stored = storage.getItem("mobile-test") ?? "";
    expect(stored).toContain(plan.id);
    expect(stored).not.toContain(CREDENTIAL.accessKeySecret);
    expect(stored).not.toContain(CREDENTIAL.accessKeyId);
    expect(controller.state.runtime[plan.id]?.backupSetId).toMatch(/^vs-[a-f0-9]{24}$/);

    const first = await controller.runBackup(plan.id, "incremental");
    expect(first.manifest.mode).toBe("full");
    expect(first.manifest.files.map((file) => file.path)).toEqual(["Note.md", "folder/Sub.md"]);
    expect(first.manifest.backupSetId).toBe(controller.state.runtime[plan.id]?.backupSetId);
    expect(first.runStats.uploadedObjects).toBe(2);
    expect(first.readableBackups?.folderCreated).toBe(true);
    expect(first.readableBackups?.files).toBe(2);
    expect(first.cleanup).toBeDefined();
    expect(first.cleanupError).toBeUndefined();
    expect(controller.state.runtime[plan.id]?.activeBackup).toBeUndefined();
    expect(controller.state.runtime[plan.id]?.lastIncompleteAt).toBeUndefined();
    expect(controller.state.runtime[plan.id]?.lastReadableFolder).toMatch(/_移动端_全量$/);

    const points = await controller.listRecoveryPoints(plan.id);
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({
      id: first.manifest.id,
      backupSetId: first.manifest.backupSetId,
      mode: "full",
      fileCount: 2,
    });
    const pointVerification = await controller.verifyRecoveryPoint(plan.id, points[0]!.id, points[0]!.backupSetId);
    expect(pointVerification.ok).toBe(true);
    expect(pointVerification.snapshotId).toBe(first.manifest.id);

    const verification = await controller.verifyLatest(plan.id);
    expect(verification.ok).toBe(true);
    expect(verification.checkedFiles).toBe(2);
    expect(controller.state.runtime[plan.id]?.lastVerifyOk).toBe(true);

    await controller.cleanupPlan(plan.id);
    expect(controller.state.runtime[plan.id]?.lastCleanupAt).toBeTruthy();

    adapter.writeFile("Note.md", "second version");
    const second = await controller.runBackup(plan.id, "incremental");
    expect(second.manifest.mode).toBe("incremental");
    expect(second.manifest.previousSnapshotId).toBe(first.manifest.id);
    expect(second.manifest.stats.modified).toBe(1);
    expect(second.manifest.files.find((file) => file.path === "Note.md")?.hash).toBe(sha256Hex("second version"));
    expect(controller.state.runtime[plan.id]?.lastSuccessAt).toBe(second.manifest.createdAt);
    expect(controller.state.runtime[plan.id]?.lastSnapshotId).toBe(second.manifest.id);

    const specificRestore = await controller.restoreRecoveryPoint(
      plan.id,
      first.manifest.id,
      first.manifest.backupSetId,
      { conflictMode: "overwrite" },
    );
    expect(specificRestore.snapshotId).toBe(first.manifest.id);
    expect(specificRestore).toMatchObject({ restoredFiles: 1, overwrittenFiles: 1, skippedFiles: 1 });
    expect(adapter.fileText("Note.md")).toBe("first version");

    const restored = await controller.restoreLatest(plan.id, { conflictMode: "overwrite" });
    expect(restored).toMatchObject({ restoredFiles: 1, overwrittenFiles: 1, skippedFiles: 1 });
    expect(restored.conflictFiles).toEqual([]);
    expect(adapter.fileText("Note.md")).toBe("second version");
    expect(adapter.fileText("folder/Sub.md")).toBe("sub note");
    expect(adapter.filePaths().some((file) => file.startsWith(".snapvault-restore-"))).toBe(false);
    expect(controller.busy).toBe(false);
    expect(controller.activeTask).toBeNull();
  });

  it("marks an unfinished backup as interrupted on the next startup", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await controller.savePlan(plan, CREDENTIAL);
    const runtime = controller.state.runtime[plan.id]!;
    runtime.activeBackup = { mode: "full", startedAt: "2026-12-30T07:00:00.000Z", trigger: "manual" };
    storage.setItem("mobile-test", JSON.stringify(controller.state));

    const restarted = makeController(app, storage, targetRoot);
    expect(restarted.startupRecoveredCount).toBe(1);
    expect(restarted.state.runtime[plan.id]?.activeBackup).toBeUndefined();
    expect(restarted.state.runtime[plan.id]?.lastIncompleteReason).toBe("interrupted");
    expect(restarted.state.runtime[plan.id]?.lastIncompleteAt).toBe("2026-12-30T07:00:00.000Z");
    const persisted = JSON.parse(storage.getItem("mobile-test") ?? "{}") as {
      runtime: Record<string, { activeBackup?: unknown; lastIncompleteReason?: string }>;
    };
    expect(persisted.runtime[plan.id]?.activeBackup).toBeUndefined();
    expect(persisted.runtime[plan.id]?.lastIncompleteReason).toBe("interrupted");
  });

  it("reports live progress for backup, verification and restore", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await controller.savePlan(plan, CREDENTIAL);

    const observed: Array<{
      phase: string;
      processed?: number;
      total?: number;
      uploadedObjects?: number;
      reusedObjects?: number;
    }> = [];
    controller.onProgress = () => {
      const task = controller.activeTask;
      if (!task) return;
      observed.push({
        phase: task.phase,
        processed: task.processed,
        total: task.total,
        uploadedObjects: task.uploadedObjects,
        reusedObjects: task.reusedObjects,
      });
    };

    const backup = await controller.runBackup(plan.id, "full");
    expect(observed.some((entry) => entry.phase === "scanning" && entry.processed === 2 && entry.total === 2)).toBe(true);
    expect(observed.some((entry) => entry.phase === "uploading" && entry.processed !== undefined && entry.total === 2)).toBe(true);
    expect(observed.some((entry) => entry.uploadedObjects === 2)).toBe(true);
    expect(controller.activeTask).toBeNull();

    observed.length = 0;
    const unchanged = await controller.runBackup(plan.id, "incremental");
    expect(unchanged.manifest.mode).toBe("incremental");
    expect(unchanged.runStats.uploadedObjects).toBe(0);
    expect(unchanged.runStats.reusedObjects).toBe(2);
    expect(observed.some((entry) =>
      entry.phase === "scanning"
      && entry.uploadedObjects === 0
      && entry.reusedObjects === 2
      && entry.total === 2,
    )).toBe(true);
    expect(controller.activeTask).toBeNull();

    observed.length = 0;
    const verification = await controller.verifyRecoveryPoint(plan.id, backup.manifest.id, backup.manifest.backupSetId);
    expect(verification.ok).toBe(true);
    expect(observed.some((entry) => entry.phase === "verifying" && entry.processed === 2 && entry.total === 2)).toBe(true);
    expect(controller.activeTask).toBeNull();

    observed.length = 0;
    const restored = await controller.restoreRecoveryPoint(plan.id, backup.manifest.id, backup.manifest.backupSetId);
    expect(restored).toMatchObject({ restoredFiles: 0, skippedFiles: 2, conflictFiles: [] });
    expect(observed.some((entry) => entry.phase === "restoring" && entry.processed === 2 && entry.total === 2)).toBe(true);
    expect(controller.activeTask).toBeNull();
  });

  it("discovers existing backup sets from a new device for verify and restore", async () => {
    const controllerA = makeController(app, storage, targetRoot);
    const planA = makePlan("Old phone");
    await controllerA.savePlan(planA, CREDENTIAL);
    const backupA = await controllerA.runBackup(planA.id, "full");

    const storageB = new MemoryStorage();
    const controllerB = makeController(app, storageB, targetRoot, "mobile-test-b");
    const planB = makePlan("New phone");
    await controllerB.savePlan(planB, { accessKeyId: "ANOTHER-KEY", accessKeySecret: "another-secret" });
    expect(controllerB.state.runtime[planB.id]?.backupSetId).not.toBe(controllerA.state.runtime[planA.id]?.backupSetId);

    const verification = await controllerB.verifyLatest(planB.id);
    expect(verification.ok).toBe(true);
    expect(verification.snapshotId).toBe(backupA.manifest.id);
    expect(verification.checkedFiles).toBe(2);

    adapter.deleteFile("Note.md");
    adapter.deleteFile("folder/Sub.md");
    const restored = await controllerB.restoreLatest(planB.id);
    expect(restored.snapshotId).toBe(backupA.manifest.id);
    expect(restored.restoredFiles).toBe(2);
    expect(adapter.fileText("Note.md")).toBe("first version");
    expect(adapter.fileText("folder/Sub.md")).toBe("sub note");
  });

  it("reports a newly added file even when its content reuses an existing object", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await controller.savePlan(plan, CREDENTIAL);
    await controller.runBackup(plan.id, "full");

    const observed: Array<{ addedFiles?: number; modifiedFiles?: number; deletedFiles?: number; uploadedObjects?: number }> = [];
    controller.onProgress = () => {
      const task = controller.activeTask;
      if (!task) return;
      observed.push({
        addedFiles: task.addedFiles,
        modifiedFiles: task.modifiedFiles,
        deletedFiles: task.deletedFiles,
        uploadedObjects: task.uploadedObjects,
      });
    };

    adapter.writeFile("Copy of note.md", "first version");
    const second = await controller.runBackup(plan.id, "incremental");
    expect(second.manifest.files.map((file) => file.path)).toContain("Copy of note.md");
    expect(second.manifest.files).toHaveLength(3);
    expect(second.manifest.stats.added).toBe(1);
    expect(second.runStats.uploadedObjects).toBe(0);
    expect(second.runStats.reusedObjects).toBe(3);
    expect(observed.some((entry) =>
      entry.addedFiles === 1
      && entry.modifiedFiles === 0
      && entry.deletedFiles === 0
      && entry.uploadedObjects === 0,
    )).toBe(true);
  });

  it("restores a newly backed-up file that was deleted before a later snapshot", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await controller.savePlan(plan, CREDENTIAL);

    const initial = await controller.runBackup(plan.id, "full");
    expect(initial.manifest.files.map((file) => file.path)).not.toContain("New note.md");

    adapter.writeFile("New note.md", "new note content");
    const withNewFile = await controller.runBackup(plan.id, "incremental");
    expect(withNewFile.manifest.files.map((file) => file.path)).toContain("New note.md");

    adapter.deleteFile("New note.md");
    const afterDeletion = await controller.runBackup(plan.id, "incremental");
    expect(afterDeletion.manifest.files.map((file) => file.path)).not.toContain("New note.md");

    const points = await controller.listRecoveryPoints(plan.id);
    expect(points.map((point) => point.id)).toEqual([
      afterDeletion.manifest.id,
      withNewFile.manifest.id,
      initial.manifest.id,
    ]);
    expect(points.find((point) => point.id === withNewFile.manifest.id)).toMatchObject({
      deviceName: controller.state.deviceName,
      addedFiles: ["New note.md"],
      deletedFiles: [],
    });
    expect(points.find((point) => point.id === afterDeletion.manifest.id)?.deletedFiles).toContain("New note.md");

    const restoredWithFile = await controller.restoreRecoveryPoint(
      plan.id,
      withNewFile.manifest.id,
      withNewFile.manifest.backupSetId,
    );
    expect(restoredWithFile).toMatchObject({ restoredFiles: 1, skippedFiles: 2, conflictFiles: [] });
    expect(adapter.fileText("New note.md")).toBe("new note content");

    adapter.deleteFile("New note.md");
    const restoredAfterDeletion = await controller.restoreRecoveryPoint(
      plan.id,
      afterDeletion.manifest.id,
      afterDeletion.manifest.backupSetId,
    );
    expect(restoredAfterDeletion).toMatchObject({ restoredFiles: 0, skippedFiles: 2 });
    expect(adapter.hasFile("New note.md")).toBe(false);
  });

  it("lists and restores recovery points from other backup sets even when the current plan has its own points", async () => {
    const controllerA = makeController(app, storage, targetRoot);
    const planA = makePlan("This phone");
    await controllerA.savePlan(planA, CREDENTIAL);
    await controllerA.runBackup(planA.id, "full");

    const storageB = new MemoryStorage();
    const controllerB = makeController(app, storageB, targetRoot, "mobile-test-b");
    const planB = makePlan("Other phone");
    await controllerB.savePlan(planB, CREDENTIAL);
    adapter.writeFile("Other device.md", "from the other device");
    const otherBackup = await controllerB.runBackup(planB.id, "full");

    const points = await controllerA.listRecoveryPoints(planA.id);
    expect(points).toHaveLength(2);
    const otherPoint = points.find((point) => point.backupSetId === otherBackup.manifest.backupSetId);
    expect(otherPoint).toMatchObject({
      id: otherBackup.manifest.id,
      deviceName: controllerB.state.deviceName,
      fileCount: 3,
    });
    expect(otherPoint?.addedFiles).toContain("Other device.md");

    adapter.deleteFile("Other device.md");
    const restored = await controllerA.restoreRecoveryPoint(
      planA.id,
      otherPoint!.id,
      otherPoint!.backupSetId,
    );
    expect(restored).toMatchObject({ restoredFiles: 1, skippedFiles: 2, conflictFiles: [] });
    expect(adapter.fileText("Other device.md")).toBe("from the other device");
  });

  it("runs due plans from the scheduler and skips paused plans", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await controller.savePlan(plan, CREDENTIAL);
    const runtime = controller.state.runtime[plan.id]!;
    runtime.scheduleAnchorAt = "2020-01-01T00:00:00.000Z";
    runtime.firstBackupAfter = "2020-01-01T00:00:00.000Z";
    await controller.setPlanEnabled(plan.id, false);
    await controller.schedulerTick();
    expect(controller.state.runtime[plan.id]?.lastSuccessAt).toBeUndefined();

    await controller.setPlanEnabled(plan.id, true);
    await controller.schedulerTick();
    expect(controller.state.runtime[plan.id]?.lastSuccessAt).toBeTruthy();
    expect(controller.state.runtime[plan.id]?.lastSnapshotId).toBeTruthy();
    expect(controller.state.runtime[plan.id]?.activeBackup).toBeUndefined();
    expect(await fs.readdir(targetRoot)).toContain(".snapvault");
  });

  it("deletes a plan and clears its credential without deleting cloud data", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await controller.savePlan(plan, CREDENTIAL);
    await controller.runBackup(plan.id, "full");
    await controller.deletePlan(plan.id);
    expect(controller.state.plans).toEqual([]);
    expect(controller.hasCredential(plan.id)).toBe(false);
    const target = new LocalTarget(targetRoot);
    expect(await target.listDirs(".snapvault")).toHaveLength(1);
    expect(storage.getItem("mobile-test") ?? "").not.toContain(CREDENTIAL.accessKeySecret);
  });

  it("keeps the schedule anchor on a name-only edit and refuses to enable without a credential", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    await controller.savePlan(plan, CREDENTIAL);
    const runtime = controller.state.runtime[plan.id]!;
    runtime.scheduleAnchorAt = "2026-01-01T00:00:00.000Z";
    await controller.savePlan({ ...plan, name: "Renamed" });
    expect(controller.state.plans[0]?.name).toBe("Renamed");
    expect(controller.state.runtime[plan.id]?.scheduleAnchorAt).toBe("2026-01-01T00:00:00.000Z");

    await controller.setPlanEnabled(plan.id, false);
    app.secretStorage.setSecret(SecretCredentialStore.secretId(plan.id), "");
    await expect(controller.setPlanEnabled(plan.id, true)).rejects.toMatchObject({ code: "CREDENTIALS_MISSING" });
    expect(controller.state.plans[0]?.enabled).toBe(false);
  });

  it("refuses a local target plan even before any network call", async () => {
    const controller = makeController(app, storage, targetRoot);
    const plan = makePlan();
    plan.target = { kind: "local", path: "C:\\backup" };
    await expect(controller.savePlan(plan, CREDENTIAL)).rejects.toMatchObject({ code: "BAD_TARGET_CONFIG" });
    expect(controller.state.plans).toEqual([]);
    expect(controller.hasCredential(plan.id)).toBe(false);
  });
});
