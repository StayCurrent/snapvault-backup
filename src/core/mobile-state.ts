import { deriveSetId, randomHex } from "./codec";
import { SET_ID_RE } from "./format";
import { normalizeMobileBackupPlan } from "./mobile-plan";
import type { BackupPlan, PlanRuntimeState, UiLanguage } from "./types";

export interface MobileBackupState {
  version: 1;
  deviceId: string;
  deviceName: string;
  language: UiLanguage;
  plans: BackupPlan[];
  runtime: Record<string, PlanRuntimeState>;
}

export interface StateStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function normalizeRuntime(raw: unknown): PlanRuntimeState {
  if (!raw || typeof raw !== "object") return { backupSetId: deriveSetId(), consecutiveFailures: 0 };
  const value = raw as Partial<PlanRuntimeState>;
  return {
    ...(value as PlanRuntimeState),
    backupSetId: typeof value.backupSetId === "string" && SET_ID_RE.test(value.backupSetId) ? value.backupSetId : deriveSetId(),
    consecutiveFailures: Number.isInteger(value.consecutiveFailures) && (value.consecutiveFailures ?? 0) >= 0 ? (value.consecutiveFailures as number) : 0,
  };
}

export function createEmptyMobileBackupState(now: Date = new Date()): MobileBackupState {
  void now;
  return {
    version: 1,
    deviceId: `device-${randomHex(8)}`,
    deviceName: "Obsidian Mobile",
    language: "zh",
    plans: [],
    runtime: {},
  };
}

export function normalizeMobileBackupState(raw: unknown): MobileBackupState {
  const empty = createEmptyMobileBackupState();
  if (!raw || typeof raw !== "object") return empty;
  const value = raw as Partial<MobileBackupState>;
  const plans: BackupPlan[] = [];
  if (Array.isArray(value.plans)) {
    for (const candidate of value.plans) {
      const plan = normalizeMobileBackupPlan(candidate);
      if (plan) plans.push(plan);
    }
  }
  const runtime: Record<string, PlanRuntimeState> = {};
  const rawRuntime = value.runtime && typeof value.runtime === "object" ? value.runtime as Record<string, unknown> : {};
  for (const plan of plans) runtime[plan.id] = normalizeRuntime(rawRuntime[plan.id]);
  return {
    version: 1,
    deviceId: typeof value.deviceId === "string" && /^device-[a-f0-9]{16}$/.test(value.deviceId) ? value.deviceId : empty.deviceId,
    deviceName: typeof value.deviceName === "string" && value.deviceName.trim() ? value.deviceName.slice(0, 80) : empty.deviceName,
    language: value.language === "en" ? "en" : "zh",
    plans,
    runtime,
  };
}

export function ensureMobileRuntime(state: MobileBackupState, planId: string): PlanRuntimeState {
  let runtime = state.runtime[planId];
  if (!runtime) {
    runtime = { backupSetId: deriveSetId(), consecutiveFailures: 0 };
    state.runtime[planId] = runtime;
  }
  return runtime;
}

export class MobileBackupStore {
  constructor(
    private readonly storage: StateStorage,
    private readonly key: string,
  ) {}

  load(): MobileBackupState {
    try {
      const raw = this.storage.getItem(this.key);
      return raw ? normalizeMobileBackupState(JSON.parse(raw) as unknown) : createEmptyMobileBackupState();
    } catch {
      return createEmptyMobileBackupState();
    }
  }

  save(state: MobileBackupState): void {
    this.storage.setItem(this.key, JSON.stringify(state));
  }
}
