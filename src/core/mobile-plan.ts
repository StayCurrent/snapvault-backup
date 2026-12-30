import { derivePlanId } from "./codec";
import { SnapVaultError } from "./errors";
import { formatDateYmd, PLAN_ID_RE } from "./format";
import { validateRetentionConfig } from "./retention";
import { validateBucketName, validateOssRegion, sanitizeOssPrefix } from "./storage-paths";
import { durationToMs } from "./schedule";
import type {
  BackupPlan,
  BackupProfile,
  BackupSchedule,
  BackupStrategy,
  FullScheduleMode,
  OssTargetConfig,
  ReadableBackupMode,
  RetentionConfig,
  TimeSpan,
  TimeUnit,
  TargetConfig,
} from "./types";

const READABLE_MODES = new Set<ReadableBackupMode>(["off", "markdown", "all", "delta-markdown", "delta-all"]);
const STRATEGIES = new Set<BackupStrategy>(["full-only", "full-and-incremental"]);
const FULL_MODES = new Set<FullScheduleMode>(["interval", "startup-catchup"]);
const UNITS = new Set<TimeUnit>(["minute", "hour", "day"]);

export function defaultMobilePlanName(now: Date = new Date()): string {
  return `知识库备份 ${formatDateYmd(now)}`;
}

export function defaultMobileSchedule(): BackupSchedule {
  return {
    strategy: "full-and-incremental",
    fullMode: "interval",
    fullEvery: { value: 1, unit: "day" },
    startupDelaySeconds: 10,
    incrementalEvery: { value: 1, unit: "hour" },
  };
}

export function defaultMobileRetention(): RetentionConfig {
  return { days: 30, minPoints: 3, graceDays: 7 };
}

function validateTimeSpan(value: unknown, label: string): TimeSpan {
  if (!value || typeof value !== "object") throw new SnapVaultError("INVALID_PLAN", `${label}设置无效。`);
  const span = value as Partial<TimeSpan>;
  if (!UNITS.has(span.unit as TimeUnit) || !Number.isInteger(span.value) || (span.value ?? 0) < 1 || (span.value ?? 0) > 3650) {
    throw new SnapVaultError("INVALID_PLAN", `${label}应为有效的正数时间。`);
  }
  const milliseconds = durationToMs({ value: span.value as number, unit: span.unit as TimeUnit });
  if (milliseconds > 3650 * 86_400_000) throw new SnapVaultError("INVALID_PLAN", `${label}不能超过 3650 天。`);
  return { value: span.value as number, unit: span.unit as TimeUnit };
}

export function validateMobileTargetConfig(config: TargetConfig): OssTargetConfig {
  if (!config || typeof config !== "object" || config.kind !== "oss") {
    throw new SnapVaultError("BAD_TARGET_CONFIG", "移动端仅支持阿里云 OSS 与 S3 兼容对象存储。");
  }
  const region = validateOssRegion(config.region);
  const bucket = validateBucketName(config.bucket);
  const prefix = sanitizeOssPrefix(config.prefix);
  let endpoint: string | undefined;
  if (config.endpoint && config.endpoint.trim()) {
    endpoint = config.endpoint.trim();
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch (error) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "对象存储 Endpoint 不是有效的网址。", { cause: error });
    }
    if (parsed.protocol !== "https:") {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "对象存储 Endpoint 必须使用 HTTPS。");
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.pathname !== "/" && parsed.pathname !== "")) {
      throw new SnapVaultError("BAD_TARGET_CONFIG", "对象存储 Endpoint 只应包含协议和主机名。");
    }
  }
  return {
    kind: "oss",
    ...(config.provider === "s3" ? { provider: "s3" as const } : {}),
    region,
    bucket,
    prefix,
    ...(endpoint ? { endpoint } : {}),
  };
}

export function validateMobileBackupPlan(plan: BackupPlan): BackupPlan {
  if (!plan || typeof plan !== "object") throw new SnapVaultError("INVALID_PLAN", "备份计划无效。");
  if (!PLAN_ID_RE.test(plan.id)) throw new SnapVaultError("INVALID_PLAN", "备份计划标识无效。");
  const name = typeof plan.name === "string" ? plan.name.trim() : "";
  if (!name || name.length > 80) throw new SnapVaultError("INVALID_PLAN", "备份计划名称应为 1 到 80 个字符。");
  if (plan.profile !== "notes" && plan.profile !== "notes-and-settings") {
    throw new SnapVaultError("INVALID_PLAN", "备份范围无效。");
  }
  const readable = plan.readableBackups ?? "markdown";
  if (!READABLE_MODES.has(readable)) throw new SnapVaultError("INVALID_PLAN", "可读备份文件夹设置无效。");
  if (typeof plan.enabled !== "boolean" || !plan.schedule || typeof plan.schedule !== "object") {
    throw new SnapVaultError("INVALID_PLAN", "备份计划的启用设置无效。");
  }
  const raw = plan.schedule;
  const strategy = raw.strategy ?? "full-and-incremental";
  if (!STRATEGIES.has(strategy)) throw new SnapVaultError("INVALID_PLAN", "备份策略无效。");
  const fullMode = raw.fullMode ?? "interval";
  if (!FULL_MODES.has(fullMode)) throw new SnapVaultError("INVALID_PLAN", "全量备份方式无效。");
  const startupDelaySeconds = Number(raw.startupDelaySeconds ?? 10);
  if (!Number.isInteger(startupDelaySeconds) || startupDelaySeconds < 1 || startupDelaySeconds > 86_400) {
    throw new SnapVaultError("INVALID_PLAN", "启动后延迟秒数应为 1 到 86400 之间的整数。");
  }
  const fullEvery = validateTimeSpan(raw.fullEvery, "全量备份间隔");
  const fullMs = durationToMs(fullEvery);
  let incrementalEvery: TimeSpan | undefined;
  if (strategy === "full-and-incremental") {
    incrementalEvery = validateTimeSpan(raw.incrementalEvery, "定时增量间隔");
    if (durationToMs(incrementalEvery) > fullMs) {
      throw new SnapVaultError("INVALID_PLAN", "定时增量间隔不能超过全量备份的设定间隔。");
    }
  }
  if (Number.isNaN(Date.parse(plan.createdAt)) || Number.isNaN(Date.parse(plan.updatedAt))) {
    throw new SnapVaultError("INVALID_PLAN", "备份计划的时间字段无效。");
  }
  return {
    id: plan.id,
    name,
    enabled: plan.enabled,
    target: validateMobileTargetConfig(plan.target),
    profile: plan.profile as BackupProfile,
    readableBackups: readable as ReadableBackupMode,
    schedule: { strategy, fullMode, fullEvery, startupDelaySeconds, ...(incrementalEvery ? { incrementalEvery } : {}) },
    retention: validateRetentionConfig(plan.retention),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };
}

export interface NewMobilePlanInput {
  name: string;
  target: TargetConfig;
  profile: BackupProfile;
  readableBackups: ReadableBackupMode;
  schedule?: Partial<BackupSchedule>;
  retention?: RetentionConfig;
  enabled?: boolean;
  now?: Date;
}

export function createMobileBackupPlan(input: NewMobilePlanInput): BackupPlan {
  const now = input.now ?? new Date();
  const defaults = defaultMobileSchedule();
  const schedule: BackupSchedule = {
    ...defaults,
    ...input.schedule,
    ...(input.schedule?.strategy === "full-only" ? { incrementalEvery: undefined } : {}),
  };
  return validateMobileBackupPlan({
    id: derivePlanId(),
    name: input.name,
    enabled: input.enabled ?? true,
    target: input.target,
    profile: input.profile,
    readableBackups: input.readableBackups,
    schedule,
    retention: input.retention ?? defaultMobileRetention(),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });
}

export function normalizeMobileBackupPlan(raw: unknown): BackupPlan | null {
  try {
    return validateMobileBackupPlan(raw as BackupPlan);
  } catch {
    return null;
  }
}

export function sameMobileTarget(a: TargetConfig, b: TargetConfig): boolean {
  if (a.kind !== "oss" || b.kind !== "oss") return false;
  return a.region === b.region && a.bucket === b.bucket && a.prefix === b.prefix && (a.endpoint ?? "") === (b.endpoint ?? "") && (a.provider ?? "aliyun") === (b.provider ?? "aliyun");
}
