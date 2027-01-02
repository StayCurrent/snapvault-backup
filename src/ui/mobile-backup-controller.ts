import { Plugin, type App } from "obsidian";
import { BackupEngine } from "../core/backup-engine";
import { deriveSetId } from "../core/codec";
import { describeError, errorCode, SnapVaultError } from "../core/errors";
import { restoreSnapshotToVault } from "../core/mobile-restore";
import {
  sameMobileTarget,
  validateMobileBackupPlan,
  validateMobileTargetConfig,
} from "../core/mobile-plan";
import {
  ensureMobileRuntime,
  MobileBackupStore,
  type MobileBackupState,
  type StateStorage,
} from "../core/mobile-state";
import { BackupRepository, discoverBackupSets } from "../core/repository";
import { materializeReadableBackup } from "../core/readable-backup";
import { applyRetention } from "../core/retention";
import { chooseDueMode, nextRetryAt, postSaveGraceMs } from "../core/schedule";
import type { BackupMode, BackupPlan, BackupProgress, BackupRunResult, OssCredential, RestoreResult, SnapshotManifest, TargetConfig, UiLanguage, VerificationResult } from "../core/types";
import { verifySnapshotDeep } from "../core/verification";
import { getUiLanguage, localizeText, setUiLanguage, tr } from "../i18n";
import { SecretCredentialStore } from "../platform/credential-store";
import { ObsidianHttpTransport } from "../platform/obsidian-http";
import { MobileVaultSource, type MobileVaultAdapter } from "../platform/mobile-vault-source";
import { OssTarget } from "../targets/oss-target";
import type { StorageTarget } from "../targets/target";

export interface MobileActiveOperation {
  kind: "backup" | "verify" | "restore" | "cleanup";
  planId: string;
  planName: string;
  phase: BackupProgress["phase"];
  startedAt: number;
  processed?: number;
  total?: number;
  currentPath?: string;
  uploadedObjects?: number;
  uploadedBytes?: number;
  reusedObjects?: number;
}

export interface MobileRecoveryPoint {
  id: string;
  createdAt: string;
  mode: BackupMode;
  fileCount: number;
  totalBytes: number;
  backupSetId: string;
  backupFolderName?: string;
  deviceName: string;
  addedFiles: string[];
  deletedFiles: string[];
}

function restoreFolderName(now: Date, snapshotId: string): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `SnapVault Restored/${stamp}-${snapshotId.slice(0, 8)}`;
}

/**
 * Cloud-only mobile controller. All credentials stay in Obsidian SecretStorage;
 * plans/runtime state use browser localStorage on the mobile device.
 */
export class MobileBackupController {
  private readonly store: MobileBackupStore;
  private readonly secrets: SecretCredentialStore;
  private readonly source: MobileVaultSource;
  private readonly targetFactory: (plan: BackupPlan, credential: OssCredential) => StorageTarget;
  private backupState: MobileBackupState;
  private busyPlanId: string | null = null;
  private operation: MobileActiveOperation | null = null;
  private readonly dismissedErrorKeys = new Map<string, string>();
  activeTask: MobileActiveOperation | null = null;
  onChanged: (() => void) | undefined;
  onProgress: (() => void) | undefined;
  startupRecoveredCount = 0;

  constructor(
    private readonly plugin: Plugin,
    options: {
      storage?: StateStorage;
      stateKey?: string;
      targetFactory?: (plan: BackupPlan, credential: OssCredential) => StorageTarget;
    } = {},
  ) {
    const storage = options.storage ?? window.localStorage;
    const vaultKey = encodeURIComponent(this.app.vault.getName());
    this.store = new MobileBackupStore(storage, options.stateKey ?? `snapvault-backup:mobile:v1:${vaultKey}`);
    this.backupState = this.store.load();
    setUiLanguage(this.backupState.language);
    this.secrets = new SecretCredentialStore(this.app.secretStorage);
    this.source = new MobileVaultSource(this.app.vault.adapter as unknown as MobileVaultAdapter);
    this.targetFactory = options.targetFactory ?? ((plan, credential) => {
      return new OssTarget(validateMobileTargetConfig(plan.target), credential, new ObsidianHttpTransport(), undefined, {
        contentMd5: false,
        bodylessContentType: "application/x-www-form-urlencoded",
        headViaRange: true,
      });
    });
    for (const runtime of Object.values(this.backupState.runtime)) {
      if (runtime.activeBackup) {
        runtime.lastIncompleteAt = runtime.activeBackup.startedAt;
        runtime.lastIncompleteMode = runtime.activeBackup.mode;
        runtime.lastIncompleteReason = "interrupted";
        delete runtime.activeBackup;
        this.startupRecoveredCount += 1;
      }
    }
    if (this.startupRecoveredCount > 0) this.saveState();
  }

  get app(): App {
    return this.plugin.app;
  }

  get state(): MobileBackupState {
    return this.backupState;
  }

  get busy(): boolean {
    return this.busyPlanId !== null;
  }

  get progress(): BackupProgress | null {
    return this.operation ? { phase: this.operation.phase } : null;
  }

  get language(): UiLanguage {
    return getUiLanguage();
  }

  private notify(): void {
    try {
      this.onChanged?.();
    } catch {
      // A view refresh must never break a backup/verify/restore operation.
    }
  }

  private updateOperationProgress(progress: BackupProgress): void {
    if (!this.operation) return;
    const phaseChanged = progress.phase !== this.operation.phase;
    this.operation = {
      ...this.operation,
      phase: progress.phase,
      ...(phaseChanged ? { processed: undefined, total: undefined, currentPath: undefined } : {}),
      ...(progress.processed !== undefined ? { processed: progress.processed } : {}),
      ...(progress.total !== undefined ? { total: progress.total } : {}),
      ...(progress.currentPath !== undefined ? { currentPath: progress.currentPath } : {}),
      ...(progress.uploadedObjects !== undefined ? { uploadedObjects: progress.uploadedObjects } : {}),
      ...(progress.uploadedBytes !== undefined ? { uploadedBytes: progress.uploadedBytes } : {}),
      ...(progress.reusedObjects !== undefined ? { reusedObjects: progress.reusedObjects } : {}),
    };
    this.activeTask = this.operation;
    try {
      this.onProgress?.();
    } catch {
      // Progress painting must never break the operation.
    }
  }

  private saveState(): void {
    this.store.save(this.backupState);
  }

  private plan(planId: string): BackupPlan {
    const plan = this.backupState.plans.find((candidate) => candidate.id === planId);
    if (!plan) throw new SnapVaultError("INVALID_PLAN", tr("找不到备份计划。", "Backup plan not found."));
    return plan;
  }

  private explain(error: unknown): string {
    return localizeText(describeError(error));
  }

  private ensureIdle(): void {
    if (this.busy) throw new SnapVaultError("ALREADY_RUNNING", tr("有备份任务正在运行，请稍后再试。", "A backup task is already running. Please wait."));
  }

  private credentialForPlan(planId: string): OssCredential {
    const credential = this.secrets.getOssCredential(planId);
    if (!credential) throw new SnapVaultError("CREDENTIALS_MISSING", tr("该计划缺少访问凭据，请先编辑计划填写。", "This plan has no saved credential. Edit the plan to enter it."));
    return credential;
  }

  private targetForPlan(plan: BackupPlan, credential: OssCredential): StorageTarget {
    return this.targetFactory(plan, credential);
  }

  private repositoryForPlan(plan: BackupPlan, credential: OssCredential): BackupRepository {
    const runtime = ensureMobileRuntime(this.backupState, plan.id);
    return new BackupRepository(this.targetForPlan(plan, credential), runtime.backupSetId);
  }

  /**
   * Finds the newest recovery point for a plan. The plan's own backup set is
   * preferred; on a new device (or after local state loss) the target itself
   * is scanned so existing backups can still be verified and restored.
   */
  private async latestSnapshot(
    plan: BackupPlan,
    credential: OssCredential,
  ): Promise<{ repository: BackupRepository; manifest: SnapshotManifest } | null> {
    const target = this.targetForPlan(plan, credential);
    const own = new BackupRepository(target, ensureMobileRuntime(this.backupState, plan.id).backupSetId);
    const ownLatest = await own.getLatestSnapshot();
    if (ownLatest) return { repository: own, manifest: ownLatest };
    const discovered = await discoverBackupSets(target);
    let newest: { repository: BackupRepository; manifest: SnapshotManifest } | null = null;
    for (const set of discovered.sets) {
      const snapshotId = set.snapshotIds[0];
      if (!snapshotId) continue;
      const repository = new BackupRepository(target, set.marker.backupSetId);
      const manifest = await repository.getSnapshot(snapshotId);
      if (!newest || manifest.createdAt > newest.manifest.createdAt) {
        newest = { repository, manifest };
      }
    }
    return newest;
  }

  async setLanguage(language: UiLanguage): Promise<void> {
    this.backupState.language = language;
    setUiLanguage(language);
    this.saveState();
    this.notify();
  }

  hasCredential(planId: string): boolean {
    return this.secrets.getOssCredential(planId) !== null;
  }

  savedCredential(planId: string): OssCredential | null {
    return this.secrets.getOssCredential(planId);
  }

  dismissError(planId: string, errorKey: string): void {
    this.dismissedErrorKeys.set(planId, errorKey);
  }

  isErrorDismissed(planId: string, errorKey: string): boolean {
    return this.dismissedErrorKeys.get(planId) === errorKey;
  }

  async savePlan(planInput: BackupPlan, credentialInput?: OssCredential | null): Promise<BackupPlan> {
    this.ensureIdle();
    const now = new Date();
    const validated = validateMobileBackupPlan({ ...planInput, updatedAt: now.toISOString() });
    const existingIndex = this.backupState.plans.findIndex((plan) => plan.id === validated.id);
    const existing = existingIndex >= 0 ? this.backupState.plans[existingIndex] : undefined;
    const existingCredential = existing ? this.secrets.getOssCredential(existing.id) : null;
    const hasCredentialInput = Boolean(
      credentialInput
      && (credentialInput.accessKeyId?.trim() || credentialInput.accessKeySecret || credentialInput.securityToken),
    );
    if (hasCredentialInput && credentialInput) {
      if (!credentialInput.accessKeyId?.trim() || !credentialInput.accessKeySecret) {
        throw new SnapVaultError("CREDENTIALS_MISSING", tr("请同时填写 AccessKey ID 与 Secret。", "Enter both the access key ID and secret."));
      }
      this.secrets.setOssCredential(validated.id, credentialInput);
    } else if (!existingCredential) {
      throw new SnapVaultError("CREDENTIALS_MISSING", tr("请填写对象存储访问凭据。", "Enter object-storage credentials."));
    }
    const plan: BackupPlan = {
      ...validated,
      createdAt: existing?.createdAt ?? now.toISOString(),
      updatedAt: now.toISOString(),
    };
    if (existingIndex >= 0) this.backupState.plans[existingIndex] = plan;
    else this.backupState.plans.push(plan);
    const previousRuntime = this.backupState.runtime[plan.id];
    const targetChanged = existing ? !sameMobileTarget(existing.target, plan.target) : false;
    const scheduleChanged = !existing || JSON.stringify(existing.schedule) !== JSON.stringify(plan.schedule);
    const runtime = targetChanged || !previousRuntime
      ? { backupSetId: deriveSetId(), consecutiveFailures: 0 }
      : previousRuntime;
    if (!runtime.scheduleAnchorAt || scheduleChanged) runtime.scheduleAnchorAt = now.toISOString();
    runtime.firstBackupAfter = new Date(now.getTime() + postSaveGraceMs(plan)).toISOString();
    delete runtime.nextRetryAt;
    this.backupState.runtime[plan.id] = runtime;
    this.saveState();
    this.notify();
    return plan;
  }

  async setPlanEnabled(planId: string, enabled: boolean): Promise<void> {
    this.ensureIdle();
    const plan = this.plan(planId);
    if (enabled && !this.hasCredential(planId)) {
      throw new SnapVaultError(
        "CREDENTIALS_MISSING",
        tr("这个计划还没有保存凭据。请先编辑计划填写 AccessKey ID 与 Secret，再启用。", "This plan has no saved credential. Edit the plan to enter its access key ID and secret before enabling it."),
      );
    }
    plan.enabled = enabled;
    plan.updatedAt = new Date().toISOString();
    if (!enabled) {
      const runtime = this.backupState.runtime[planId];
      if (runtime) delete runtime.nextRetryAt;
    }
    this.saveState();
    this.notify();
  }

  async deletePlan(planId: string): Promise<void> {
    this.ensureIdle();
    this.plan(planId);
    this.backupState.plans = this.backupState.plans.filter((plan) => plan.id !== planId);
    delete this.backupState.runtime[planId];
    this.secrets.clearOssCredential(planId);
    this.saveState();
    this.notify();
  }

  async testTarget(config: TargetConfig, credential: OssCredential): Promise<void> {
    const target = new OssTarget(validateMobileTargetConfig(config), credential, new ObsidianHttpTransport(), undefined, {
      contentMd5: false,
      bodylessContentType: "application/x-www-form-urlencoded",
      headViaRange: true,
    });
    await target.testConnection();
  }

  async runBackup(planId: string, requestedMode: BackupMode, trigger: "manual" | "schedule" = "manual"): Promise<BackupRunResult> {
    this.ensureIdle();
    const plan = this.plan(planId);
    const credential = this.credentialForPlan(planId);
    const runtime = ensureMobileRuntime(this.backupState, planId);
    const startedAt = Date.now();
    const startedIso = new Date(startedAt).toISOString();
    const advertisedMode: BackupMode = requestedMode === "incremental" && runtime.lastSuccessAt ? "incremental" : "full";
    this.busyPlanId = planId;
    this.operation = { kind: "backup", planId, planName: plan.name, phase: "preparing", startedAt };
    this.activeTask = this.operation;
    runtime.lastAttemptAt = startedIso;
    runtime.lastAttemptMode = requestedMode;
    runtime.activeBackup = { mode: requestedMode, startedAt: startedIso, trigger };
    delete runtime.lastError;
    delete runtime.lastErrorCode;
    delete runtime.nextRetryAt;
    this.saveState();
    this.notify();
    try {
      const target = this.targetForPlan(plan, credential);
      const engine = new BackupEngine({
        target,
        backupSetId: runtime.backupSetId,
        source: this.source,
        profile: plan.profile,
        deviceId: this.backupState.deviceId,
        deviceName: this.backupState.deviceName,
        // Per-file progress is painted by the status area only. Notifying the
        // whole page here would rebuild every plan card whenever the engine
        // alternates between scanning and uploading one file.
        onProgress: (progress) => this.updateOperationProgress(progress),
      });
      const result = await engine.run(advertisedMode);
      const manifest = result.manifest;
      runtime.lastSuccessAt = manifest.createdAt;
      runtime.lastSuccessMode = manifest.mode;
      runtime.lastSnapshotId = manifest.id;
      if (manifest.mode === "full") runtime.lastFullSuccessAt = manifest.createdAt;
      runtime.lastDurationMs = Date.now() - startedAt;
      runtime.lastUploadedObjects = result.runStats.uploadedObjects;
      runtime.lastUploadedBytes = result.runStats.uploadedBytes;
      runtime.consecutiveFailures = 0;
      delete runtime.activeBackup;
      delete runtime.firstBackupAfter;
      delete runtime.lastIncompleteAt;
      delete runtime.lastIncompleteMode;
      delete runtime.lastIncompleteReason;
      delete runtime.lastError;
      delete runtime.lastErrorCode;
      delete runtime.nextRetryAt;
      this.saveState();

      const repository = new BackupRepository(target, runtime.backupSetId);
      if (plan.readableBackups !== "off") {
        this.operation = { ...this.operation!, phase: "publishing" };
        this.activeTask = this.operation;
        this.notify();
        try {
          const readable = await materializeReadableBackup(repository, manifest, plan.readableBackups);
          result.readableBackups = readable;
          runtime.lastReadableAt = readable.createdAt;
          runtime.lastReadableFiles = readable.files;
          if (readable.folderCreated) {
            runtime.lastReadableFolder = readable.folderName;
            delete runtime.lastReadableEmpty;
          } else {
            delete runtime.lastReadableFolder;
            runtime.lastReadableEmpty = true;
          }
          delete runtime.lastReadableError;
        } catch (error) {
          runtime.lastReadableError = this.explain(error);
          result.readableBackupsError = runtime.lastReadableError;
        }
      } else {
        runtime.lastReadableFiles = 0;
        delete runtime.lastReadableFolder;
        delete runtime.lastReadableEmpty;
        delete runtime.lastReadableError;
      }
      this.saveState();
      try {
        this.operation = { ...this.operation!, phase: "cleaning" };
        this.activeTask = this.operation;
        this.notify();
        const cleanup = await applyRetention(repository, new Date(), plan.retention);
        result.cleanup = cleanup;
        runtime.lastCleanupAt = new Date().toISOString();
        runtime.lastCleanupPendingTrash = cleanup.pendingTrashSnapshots;
        runtime.lastCleanupPendingGc = cleanup.pendingGcHashes.length;
        runtime.lastCleanupPendingGcBytes = cleanup.pendingGcBytes;
        delete runtime.lastCleanupError;
      } catch (error) {
        runtime.lastCleanupError = this.explain(error);
        result.cleanupError = runtime.lastCleanupError;
      }
      this.saveState();
      return result;
    } catch (error) {
      const failedAt = new Date();
      runtime.consecutiveFailures += 1;
      runtime.lastError = this.explain(error);
      runtime.lastErrorCode = errorCode(error);
      runtime.nextRetryAt = nextRetryAt(failedAt, runtime.consecutiveFailures);
      if (runtime.activeBackup) {
        runtime.lastIncompleteAt = failedAt.toISOString();
        runtime.lastIncompleteMode = runtime.activeBackup.mode;
        runtime.lastIncompleteReason = "failed";
        delete runtime.activeBackup;
      }
      this.saveState();
      throw error;
    } finally {
      this.busyPlanId = null;
      this.operation = null;
      this.activeTask = null;
      this.notify();
    }
  }

  async verifyLatest(planId: string): Promise<VerificationResult> {
    this.ensureIdle();
    const plan = this.plan(planId);
    const credential = this.credentialForPlan(planId);
    const runtime = ensureMobileRuntime(this.backupState, planId);
    this.busyPlanId = planId;
    this.operation = { kind: "verify", planId, planName: plan.name, phase: "verifying", startedAt: Date.now() };
    this.activeTask = this.operation;
    this.notify();
    try {
      const found = await this.latestSnapshot(plan, credential);
      if (!found) throw new SnapVaultError("BAD_MANIFEST", tr("还没有可验证的恢复点。", "There is no recovery point to verify yet."));
      const latest = found.manifest;
      const result = await verifySnapshotDeep(found.repository, latest, {
        onProgress: (progress) => this.updateOperationProgress(progress),
      });
      runtime.lastVerifiedAt = new Date().toISOString();
      runtime.lastVerifiedSnapshotId = latest.id;
      runtime.lastVerifyOk = result.ok;
      runtime.lastVerifySummary = result.ok
        ? tr(`验证通过：${result.checkedFiles} 个文件`, `Verified: ${result.checkedFiles} files`)
        : tr(`发现问题：缺失 ${result.missingObjects.length}，损坏 ${result.corruptObjects.length}`, `Issues: missing ${result.missingObjects.length}, corrupt ${result.corruptObjects.length}`);
      this.saveState();
      return result;
    } catch (error) {
      runtime.lastVerifiedAt = new Date().toISOString();
      runtime.lastVerifyOk = false;
      runtime.lastVerifySummary = this.explain(error);
      this.saveState();
      throw error;
    } finally {
      this.busyPlanId = null;
      this.operation = null;
      this.activeTask = null;
      this.notify();
    }
  }

  async listRecoveryPoints(planId: string): Promise<MobileRecoveryPoint[]> {
    const plan = this.plan(planId);
    const credential = this.credentialForPlan(planId);
    const target = this.targetForPlan(plan, credential);
    const ownSetId = ensureMobileRuntime(this.backupState, planId).backupSetId;
    const load = async (backupSetId: string): Promise<MobileRecoveryPoint[]> => {
      const repository = new BackupRepository(target, backupSetId);
      const snapshots = await repository.getAllSnapshots();
      const ordered = [...snapshots].sort((a, b) => {
        if (a.createdAt === b.createdAt) return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        return a.createdAt < b.createdAt ? -1 : 1;
      });
      const points: MobileRecoveryPoint[] = [];
      let previous: SnapshotManifest | undefined;
      for (const snapshot of ordered) {
        const previousPaths = new Set((previous?.files ?? []).map((file) => file.path));
        const currentPaths = new Set(snapshot.files.map((file) => file.path));
        points.push({
          id: snapshot.id,
          createdAt: snapshot.createdAt,
          mode: snapshot.mode,
          fileCount: snapshot.files.length,
          totalBytes: snapshot.totalBytes,
          backupSetId,
          deviceName: snapshot.deviceName,
          addedFiles: [...currentPaths].filter((path) => !previousPaths.has(path)).sort(),
          deletedFiles: [...previousPaths].filter((path) => !currentPaths.has(path)).sort(),
          ...(snapshot.backupFolderName ? { backupFolderName: snapshot.backupFolderName } : {}),
        });
        previous = snapshot;
      }
      return points;
    };
    let points = await load(ownSetId);
    try {
      const discovered = await discoverBackupSets(target);
      for (const set of discovered.sets) {
        if (set.marker.backupSetId === ownSetId) continue;
        try {
          points = points.concat(await load(set.marker.backupSetId));
        } catch {
          // Keep showing other readable backup sets.
        }
      }
    } catch {
      // The current plan's own recovery points remain usable if discovery of
      // other backup sets fails on this network request.
    }
    return points.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }

  async verifyRecoveryPoint(planId: string, snapshotId: string, backupSetId: string): Promise<VerificationResult> {
    this.ensureIdle();
    const plan = this.plan(planId);
    const credential = this.credentialForPlan(planId);
    const runtime = ensureMobileRuntime(this.backupState, planId);
    this.busyPlanId = planId;
    this.operation = { kind: "verify", planId, planName: plan.name, phase: "verifying", startedAt: Date.now() };
    this.activeTask = this.operation;
    this.notify();
    try {
      const repository = new BackupRepository(this.targetForPlan(plan, credential), backupSetId);
      const snapshot = await repository.getSnapshot(snapshotId);
      const result = await verifySnapshotDeep(repository, snapshot, {
        onProgress: (progress) => this.updateOperationProgress(progress),
      });
      runtime.lastVerifiedAt = new Date().toISOString();
      runtime.lastVerifiedSnapshotId = snapshot.id;
      runtime.lastVerifyOk = result.ok;
      runtime.lastVerifySummary = result.ok
        ? tr(`验证通过：${result.checkedFiles} 个文件`, `Verified: ${result.checkedFiles} files`)
        : tr(`发现问题：缺失 ${result.missingObjects.length}，损坏 ${result.corruptObjects.length}`, `Issues: missing ${result.missingObjects.length}, corrupt ${result.corruptObjects.length}`);
      this.saveState();
      return result;
    } catch (error) {
      runtime.lastVerifiedAt = new Date().toISOString();
      runtime.lastVerifyOk = false;
      runtime.lastVerifySummary = this.explain(error);
      this.saveState();
      throw error;
    } finally {
      this.busyPlanId = null;
      this.operation = null;
      this.activeTask = null;
      this.notify();
    }
  }

  async cleanupPlan(planId: string): Promise<void> {
    this.ensureIdle();
    const plan = this.plan(planId);
    const credential = this.credentialForPlan(planId);
    const runtime = ensureMobileRuntime(this.backupState, planId);
    this.busyPlanId = planId;
    this.operation = { kind: "cleanup", planId, planName: plan.name, phase: "cleaning", startedAt: Date.now() };
    this.activeTask = this.operation;
    this.notify();
    try {
      const repository = this.repositoryForPlan(plan, credential);
      const cleanup = await applyRetention(repository, new Date(), plan.retention);
      runtime.lastCleanupAt = new Date().toISOString();
      runtime.lastCleanupPendingTrash = cleanup.pendingTrashSnapshots;
      runtime.lastCleanupPendingGc = cleanup.pendingGcHashes.length;
      runtime.lastCleanupPendingGcBytes = cleanup.pendingGcBytes;
      delete runtime.lastCleanupError;
      this.saveState();
    } catch (error) {
      runtime.lastCleanupError = this.explain(error);
      this.saveState();
      throw error;
    } finally {
      this.busyPlanId = null;
      this.operation = null;
      this.activeTask = null;
      this.notify();
    }
  }

  async restoreLatest(planId: string, destination?: string): Promise<RestoreResult> {
    this.ensureIdle();
    const plan = this.plan(planId);
    const credential = this.credentialForPlan(planId);
    this.busyPlanId = planId;
    this.operation = { kind: "restore", planId, planName: plan.name, phase: "restoring", startedAt: Date.now() };
    this.activeTask = this.operation;
    this.notify();
    try {
      const found = await this.latestSnapshot(plan, credential);
      if (!found) throw new SnapVaultError("BAD_MANIFEST", tr("还没有可恢复的恢复点。", "There is no recovery point to restore yet."));
      const latest = found.manifest;
      const adapter = this.app.vault.adapter;
      const defaultName = restoreFolderName(new Date(), latest.id);
      let targetPath = destination?.trim() || defaultName;
      if (!destination) {
        for (let suffix = 2; suffix < 100 && await adapter.exists(targetPath); suffix += 1) {
          targetPath = `${defaultName}-${suffix}`;
        }
      }
      return await restoreSnapshotToVault(found.repository, latest, adapter, targetPath, {
        onProgress: (progress) => this.updateOperationProgress(progress),
      });
    } finally {
      this.busyPlanId = null;
      this.operation = null;
      this.activeTask = null;
      this.notify();
    }
  }

  async restoreRecoveryPoint(planId: string, snapshotId: string, backupSetId: string, destination?: string): Promise<RestoreResult> {
    this.ensureIdle();
    const plan = this.plan(planId);
    const credential = this.credentialForPlan(planId);
    this.busyPlanId = planId;
    this.operation = { kind: "restore", planId, planName: plan.name, phase: "restoring", startedAt: Date.now() };
    this.activeTask = this.operation;
    this.notify();
    try {
      const repository = new BackupRepository(this.targetForPlan(plan, credential), backupSetId);
      const snapshot = await repository.getSnapshot(snapshotId);
      const adapter = this.app.vault.adapter;
      const defaultName = restoreFolderName(new Date(), snapshot.id);
      let targetPath = destination?.trim() || defaultName;
      if (!destination) {
        for (let suffix = 2; suffix < 100 && await adapter.exists(targetPath); suffix += 1) {
          targetPath = `${defaultName}-${suffix}`;
        }
      }
      return await restoreSnapshotToVault(repository, snapshot, adapter, targetPath, {
        onProgress: (progress) => this.updateOperationProgress(progress),
      });
    } finally {
      this.busyPlanId = null;
      this.operation = null;
      this.activeTask = null;
      this.notify();
    }
  }

  async schedulerTick(): Promise<void> {
    if (this.busy) return;
    const now = new Date();
    for (const plan of this.backupState.plans) {
      if (!plan.enabled) continue;
      let runtime = ensureMobileRuntime(this.backupState, plan.id);
      if (plan.schedule.fullMode === "interval" && !runtime.scheduleAnchorAt) {
        runtime.scheduleAnchorAt = now.toISOString();
        runtime.firstBackupAfter = new Date(now.getTime() + postSaveGraceMs(plan)).toISOString();
        this.saveState();
      }
      const due = chooseDueMode(plan, runtime, now);
      if (due) {
        try {
          await this.runBackup(plan.id, due, "schedule");
          return;
        } catch {
          return;
        }
      }
    }
  }
}
