import { describe, expect, it } from "vitest";
import { deriveSetId } from "../src/core/codec";
import {
  createMobileBackupPlan,
  defaultMobileSchedule,
  normalizeMobileBackupPlan,
  sameMobileTarget,
  validateMobileBackupPlan,
  validateMobileTargetConfig,
} from "../src/core/mobile-plan";
import {
  createEmptyMobileBackupState,
  ensureMobileRuntime,
  MobileBackupStore,
  normalizeMobileBackupState,
} from "../src/core/mobile-state";
import { SnapVaultError } from "../src/core/errors";
import type { OssTargetConfig } from "../src/core/types";
import { MemoryStorage } from "./mobile-helpers";

const S3_TARGET: OssTargetConfig = {
  kind: "oss",
  provider: "s3",
  region: "us-east-1",
  bucket: "vault-backups",
  prefix: "snapvault",
  endpoint: "https://s3.example.com",
};

function expectCode(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(SnapVaultError);
    expect((error as SnapVaultError).code).toBe(code);
    return;
  }
  throw new Error(`expected SnapVaultError(${code}) but nothing was thrown`);
}

describe("mobile plan validation", () => {
  it("rejects local folders and normalizes OSS/S3 cloud targets", () => {
    expectCode(() => validateMobileTargetConfig({ kind: "local", path: "C:\\backup" }), "BAD_TARGET_CONFIG");
    expect(validateMobileTargetConfig(S3_TARGET)).toEqual(S3_TARGET);
    expect(validateMobileTargetConfig({ kind: "oss", region: "cn-hangzhou", bucket: "vault-backups", prefix: "/snapvault/" })).toEqual({
      kind: "oss",
      region: "cn-hangzhou",
      bucket: "vault-backups",
      prefix: "snapvault",
    });
    expectCode(
      () => validateMobileTargetConfig({ ...S3_TARGET, endpoint: "http://s3.example.com" }),
      "BAD_TARGET_CONFIG",
    );
    expectCode(
      () => validateMobileTargetConfig({ ...S3_TARGET, endpoint: "https://s3.example.com/prefix" }),
      "BAD_TARGET_CONFIG",
    );
  });

  it("creates a mobile plan with cloud-only defaults", () => {
    const now = new Date("2026-12-30T08:00:00.000Z");
    const plan = createMobileBackupPlan({
      name: "  手机备份  ",
      target: S3_TARGET,
      profile: "notes",
      readableBackups: "markdown",
      now,
    });
    expect(plan.name).toBe("手机备份");
    expect(plan.enabled).toBe(true);
    expect(plan.target).toEqual(S3_TARGET);
    expect(plan.schedule).toEqual(defaultMobileSchedule());
    expect(plan.schedule.fullMode).toBe("interval");
    expect(plan.retention).toEqual({ days: 30, minPoints: 3, graceDays: 7 });
    expect(plan.createdAt).toBe(now.toISOString());
    expect(plan.id).toMatch(/^plan-[a-f0-9]{16}$/);
    expect(normalizeMobileBackupPlan(plan)).toEqual(plan);
  });

  it("rejects invalid schedules and local plans", () => {
    const plan = createMobileBackupPlan({
      name: "Phone",
      target: S3_TARGET,
      profile: "notes",
      readableBackups: "off",
    });
    expectCode(
      () => validateMobileBackupPlan({
        ...plan,
        schedule: { ...plan.schedule, fullEvery: { value: 1, unit: "hour" }, incrementalEvery: { value: 2, unit: "hour" } },
      }),
      "INVALID_PLAN",
    );
    expectCode(
      () => validateMobileBackupPlan({ ...plan, target: { kind: "local", path: "C:\\backup" } }),
      "BAD_TARGET_CONFIG",
    );
    const fullOnly = validateMobileBackupPlan({
      ...plan,
      schedule: { ...plan.schedule, strategy: "full-only", incrementalEvery: { value: 1, unit: "hour" } },
    });
    expect(fullOnly.schedule.strategy).toBe("full-only");
    expect(fullOnly.schedule.incrementalEvery).toBeUndefined();
  });

  it("treats the storage protocol as part of the target identity", () => {
    expect(sameMobileTarget(S3_TARGET, { ...S3_TARGET })).toBe(true);
    expect(sameMobileTarget(S3_TARGET, { ...S3_TARGET, provider: "aliyun" })).toBe(false);
    expect(sameMobileTarget(S3_TARGET, { ...S3_TARGET, bucket: "other-bucket" })).toBe(false);
  });
});

describe("mobile local state", () => {
  it("drops invalid plans and repairs runtime metadata without inventing credentials", () => {
    const plan = createMobileBackupPlan({
      name: "Phone",
      target: S3_TARGET,
      profile: "notes",
      readableBackups: "markdown",
    });
    const state = normalizeMobileBackupState({
      version: 1,
      deviceId: "device-0123456789abcdef",
      deviceName: "Pixel",
      language: "en",
      plans: [plan, { ...plan, id: "not-a-plan", name: "" }],
      runtime: {
        [plan.id]: { backupSetId: "not-a-set", consecutiveFailures: -5, lastSuccessAt: "2026-12-30T08:00:00.000Z" },
        "plan-ffffffffffffffff": { backupSetId: deriveSetId(), consecutiveFailures: 0 },
      },
      accessKeySecret: "MUST_NOT_SURVIVE",
    });
    expect(state.deviceId).toBe("device-0123456789abcdef");
    expect(state.deviceName).toBe("Pixel");
    expect(state.language).toBe("en");
    expect(state.plans).toHaveLength(1);
    expect(state.runtime[plan.id]?.backupSetId).toMatch(/^vs-[a-f0-9]{24}$/);
    expect(state.runtime[plan.id]?.consecutiveFailures).toBe(0);
    expect(state.runtime[plan.id]?.lastSuccessAt).toBe("2026-12-30T08:00:00.000Z");
    expect(Object.keys(state.runtime)).toEqual([plan.id]);
    expect(JSON.stringify(state)).not.toContain("MUST_NOT_SURVIVE");
    expect(JSON.stringify(state)).not.toContain("accessKeySecret");
  });

  it("round-trips through StorageLike and recovers from corrupt JSON", () => {
    const storage = new MemoryStorage();
    const store = new MobileBackupStore(storage, "test-key");
    const empty = createEmptyMobileBackupState();
    expect(store.load().plans).toEqual([]);
    const runtime = ensureMobileRuntime(empty, "plan-0123456789abcdef");
    expect(runtime.backupSetId).toMatch(/^vs-[a-f0-9]{24}$/);
    store.save(empty);
    expect(store.load().deviceId).toBe(empty.deviceId);
    storage.setItem("test-key", "{ not json");
    expect(store.load().plans).toEqual([]);
  });
});
