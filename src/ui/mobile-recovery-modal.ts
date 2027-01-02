import { App, Modal, Notice, setIcon } from "obsidian";
import { describeError } from "../core/errors";
import type { BackupPlan } from "../core/types";
import { localizeText, tr } from "../i18n";
import { ConfirmModal } from "./confirm-modal";
import { formatBytes, formatDateTime, targetLabel } from "./format";
import type { MobileBackupController, MobileRecoveryPoint } from "./mobile-backup-controller";

export type MobileRecoveryIntent = "verify" | "restore";

/**
 * Lists every recovery point the plan can currently read and provides the
 * per-point actions. Verification is read-only; restore always asks for a
 * second confirmation naming the exact point.
 */
export class MobileRecoveryPointsModal extends Modal {
  private points: MobileRecoveryPoint[] = [];
  private listEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private refreshButton!: HTMLButtonElement;
  private loadBusy = false;
  private actionBusy = false;

  constructor(
    app: App,
    private readonly controller: MobileBackupController,
    private readonly plan: BackupPlan,
    private readonly intent: MobileRecoveryIntent,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("snapvault-mobile-recovery-modal");
    this.titleEl.setText(
      this.intent === "restore"
        ? tr("从备份恢复", "Restore from backup")
        : tr("验证恢复点", "Verify recovery points"),
    );
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("p", {
      cls: "snapvault-modal-intro",
      text: tr(
        "恢复点保存在云端。验证只会下载回读校验，不会修改知识库；“从备份恢复”会按原相对路径合并到当前知识库，不存在的文件会补回，内容相同的文件会跳过，当前库中额外存在的文件不会被删除。",
        "Recovery points live in cloud storage. Verification only downloads and checks data without changing the vault; Restore from backup merges files into the current vault at their original relative paths. Missing files are restored, identical files are skipped, and files that exist only in the current vault are left untouched.",
      ),
    });
    contentEl.createDiv({ cls: "snapvault-mobile-recovery-target", text: targetLabel(this.plan.target) });
    if (this.intent === "restore") {
      const hint = contentEl.createDiv({ cls: "snapvault-mobile-recovery-hint" });
      setIcon(hint.createSpan({ cls: "snapvault-mobile-recovery-hint-icon" }), "history");
      hint.createSpan({
        text: tr(
          "恢复只还原所选恢复点当时的文件。如果文件是在某次备份后删除的，请选择删除之前创建的恢复点；删除后的较新恢复点不会包含它。可展开每个恢复点的“文件变化”查看新增与删除的文件。",
          "Restore reproduces only the files present at the chosen recovery point. If a file was deleted after a backup, choose a point created before the deletion; a newer point made after the deletion will not contain it. Expand “File changes” on a point to see files it added or removed.",
        ),
      });
    }

    const toolbar = contentEl.createDiv({ cls: "snapvault-mobile-recovery-toolbar" });
    this.refreshButton = toolbar.createEl("button", { cls: "snapvault-btn is-secondary", text: tr("刷新", "Refresh") });
    this.refreshButton.addEventListener("click", () => void this.load());
    this.statusEl = contentEl.createDiv({ cls: "snapvault-modal-status" });
    this.listEl = contentEl.createDiv({ cls: "snapvault-mobile-recovery-list" });

    const footer = contentEl.createDiv({ cls: "snapvault-modal-buttons" });
    const close = footer.createEl("button", { cls: "snapvault-btn is-ghost", text: tr("关闭", "Close") });
    close.addEventListener("click", () => this.close());
    void this.load();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private setStatus(text: string, tone: "info" | "ok" | "error"): void {
    this.statusEl.setText(localizeText(text));
    this.statusEl.removeClass("is-ok", "is-error", "is-info");
    this.statusEl.addClass(tone === "ok" ? "is-ok" : tone === "error" ? "is-error" : "is-info");
  }

  private async load(): Promise<void> {
    if (this.loadBusy || this.actionBusy) return;
    this.loadBusy = true;
    this.refreshButton.disabled = true;
    this.actionBusy = false;
    this.setStatus(tr("正在读取恢复点…", "Loading recovery points…"), "info");
    this.listEl.empty();
    try {
      this.points = await this.controller.listRecoveryPoints(this.plan.id);
      this.renderPoints();
      if (this.points.length === 0) {
        this.setStatus(tr("还没有可用的恢复点。先完成一次备份。", "There are no recovery points yet. Complete a backup first."), "info");
      } else {
        this.setStatus(tr(`共 ${this.points.length} 个恢复点。`, `${this.points.length} recovery point(s).`), "info");
      }
    } catch (error) {
      this.points = [];
      this.listEl.empty();
      this.setStatus(localizeText(describeError(error)), "error");
    } finally {
      this.loadBusy = false;
      this.refreshButton.disabled = false;
    }
  }

  private renderPoints(): void {
    this.listEl.empty();
    const runtime = this.controller.state.runtime[this.plan.id];
    for (const point of this.points) {
      const card = this.listEl.createDiv({ cls: "snapvault-mobile-recovery-card" });
      const head = card.createDiv({ cls: "snapvault-mobile-recovery-head" });
      const title = head.createDiv({ cls: "snapvault-mobile-recovery-title" });
      title.createEl("strong", { text: formatDateTime(point.createdAt) });
      const badges = head.createDiv({ cls: "snapvault-mobile-recovery-badges" });
      badges.createSpan({
        cls: `snapvault-mobile-badge${point.mode === "full" ? " is-active" : ""}`,
        text: point.mode === "full" ? tr("全量", "Full") : tr("增量", "Incremental"),
      });
      if (runtime?.lastVerifiedSnapshotId === point.id) {
        badges.createSpan({
          cls: `snapvault-mobile-badge ${runtime.lastVerifyOk ? "is-ok" : "is-warning"}`,
          text: runtime.lastVerifyOk ? tr("验证通过", "Verified") : tr("验证未通过", "Verification failed"),
        });
      }
      card.createDiv({
        cls: "snapvault-mobile-recovery-meta",
        text: tr(
          `${point.fileCount} 个文件 · ${formatBytes(point.totalBytes)} · ${point.id.slice(0, 8)}…`,
          `${point.fileCount} files · ${formatBytes(point.totalBytes)} · ${point.id.slice(0, 8)}…`,
        ),
      });
      card.createDiv({
        cls: "snapvault-mobile-recovery-device",
        text: tr(`来源设备：${point.deviceName}`, `Source device: ${point.deviceName}`),
      });
      if (point.backupFolderName) {
        card.createDiv({
          cls: "snapvault-mobile-recovery-folder",
          text: tr(`可读备份文件夹：${point.backupFolderName}`, `Readable backup folder: ${point.backupFolderName}`),
        });
      }
      if (point.addedFiles.length > 0 || point.deletedFiles.length > 0) {
        const changes = card.createEl("details", { cls: "snapvault-mobile-recovery-changes" });
        changes.createEl("summary", {
          text: tr(
            `查看文件变化（新增 ${point.addedFiles.length} · 删除 ${point.deletedFiles.length}）`,
            `View file changes (${point.addedFiles.length} added, ${point.deletedFiles.length} deleted)`,
          ),
        });
        let rendered = false;
        changes.addEventListener("toggle", () => {
          if (!changes.open || rendered) return;
          rendered = true;
          const lines = [
            ...point.addedFiles.map((path) => `+ ${path}`),
            ...point.deletedFiles.map((path) => `- ${path}`),
          ];
          changes.createDiv({
            cls: "snapvault-mobile-recovery-change-list",
            text: tr(
              `相对上一个可用恢复点：\n${lines.join("\n")}`,
              `Compared with the previous available recovery point:\n${lines.join("\n")}`,
            ),
          });
        });
      }

      const actions = card.createDiv({ cls: "snapvault-mobile-recovery-actions" });
      const verify = actions.createEl("button", {
        cls: `snapvault-btn ${this.intent === "verify" ? "is-primary" : "is-secondary"}`,
        text: tr("验证", "Verify"),
      });
      verify.disabled = this.actionBusy;
      verify.addEventListener("click", () => void this.verify(point));
      const restore = actions.createEl("button", {
        cls: `snapvault-btn ${this.intent === "restore" ? "is-primary" : "is-secondary"}`,
        text: tr("恢复…", "Restore…"),
      });
      restore.disabled = this.actionBusy;
      restore.addEventListener("click", () => this.confirmRestore(point));
    }
  }

  private async verify(point: MobileRecoveryPoint): Promise<void> {
    if (this.actionBusy) return;
    this.actionBusy = true;
    this.refreshButton.disabled = true;
    this.renderPoints();
    this.setStatus(tr(`正在验证 ${formatDateTime(point.createdAt)} 的恢复点…`, `Verifying the recovery point from ${formatDateTime(point.createdAt)}…`), "info");
    try {
      const result = await this.controller.verifyRecoveryPoint(this.plan.id, point.id, point.backupSetId);
      this.setStatus(
        result.ok
          ? tr(`验证通过：检查 ${result.checkedFiles} 个文件。`, `Verified: ${result.checkedFiles} file(s) checked.`)
          : tr(
              `验证发现问题：缺失 ${result.missingObjects.length}，损坏 ${result.corruptObjects.length}。`,
              `Verification found issues: missing ${result.missingObjects.length}, corrupt ${result.corruptObjects.length}.`,
            ),
        result.ok ? "ok" : "error",
      );
    } catch (error) {
      this.setStatus(localizeText(describeError(error)), "error");
    } finally {
      this.actionBusy = false;
      this.refreshButton.disabled = false;
      this.renderPoints();
    }
  }

  private confirmRestore(point: MobileRecoveryPoint): void {
    if (this.actionBusy) return;
    let overwrite = false;
    const message = tr(
      `将从恢复点 ${formatDateTime(point.createdAt)} 恢复 ${point.fileCount} 个文件（${formatBytes(point.totalBytes)}）到当前知识库。\n\n恢复会先下载并校验全部对象，再按原相对路径写入。当前库没有的文件会直接补回；内容相同的文件会跳过；当前库中额外存在的文件不会删除。\n\n若遇到同名但内容不同的文件：\n默认关闭下方选项时，保留现有文件，并把恢复版本另存为带“恢复冲突”标记的副本。\n开启下方选项时，用恢复版本覆盖现有文件；当前版本会被替换。\n\n过程中请保持 Obsidian 打开。确认要恢复这个恢复点吗？`,
      `Restore ${point.fileCount} file(s) (${formatBytes(point.totalBytes)}) from the recovery point at ${formatDateTime(point.createdAt)} into the current vault.\n\nAll objects are downloaded and verified first, then written at their original relative paths. Missing files are restored, identical files are skipped, and files that exist only in the current vault are left untouched.\n\nWhen an existing file has the same path but different content:\nWith the option below off, the existing file is kept and the restored version is saved beside it with a “恢复冲突” conflict marker.\nWith the option below on, the existing file is replaced by the restored version; the current version will be replaced.\n\nKeep Obsidian open during the restore. Restore this recovery point?`,
    );
    new ConfirmModal(this.app, {
      title: tr("确认从备份恢复", "Confirm restore from backup"),
      message,
      confirmLabel: tr("开始恢复", "Start restore"),
      toggles: [{
        label: tr("用恢复版本覆盖现有同名文件", "Overwrite existing files with the restored version"),
        description: tr(
          "默认关闭：两个文件都保留，恢复版本保存为“文件名 (恢复冲突 时间).md”。开启后，内容不同的同名现有文件会被恢复版本覆盖，当前版本会被替换。",
          "Off by default: keep both files and save the restored version as “name (恢复冲突 time).md”. When on, existing files with the same path but different content are replaced by the restored version.",
        ),
        checked: false,
        onChange: (checked: boolean) => { overwrite = checked; },
      }],
      onConfirm: () => {
        this.close();
        void this.restore(point, overwrite);
      },
    }).open();
  }

  private async restore(point: MobileRecoveryPoint, overwrite: boolean): Promise<void> {
    try {
      const result = await this.controller.restoreRecoveryPoint(
        this.plan.id,
        point.id,
        point.backupSetId,
        { conflictMode: overwrite ? "overwrite" : "keep-both" },
      );
      const details: string[] = [];
      if (result.overwrittenFiles > 0) {
        details.push(tr(`覆盖 ${result.overwrittenFiles} 个现有文件`, `overwrote ${result.overwrittenFiles} existing file(s)`));
      }
      if (result.conflictFiles.length > 0) {
        details.push(tr(`${result.conflictFiles.length} 个冲突副本`, `${result.conflictFiles.length} conflict copy/copies`));
      }
      if (result.conflictDirectories.length > 0) {
        details.push(tr(`${result.conflictDirectories.length} 个冲突目录`, `${result.conflictDirectories.length} conflict director(ies)`));
      }
      if (result.skippedFiles > 0) {
        details.push(tr(`跳过 ${result.skippedFiles} 个内容相同的文件`, `skipped ${result.skippedFiles} identical file(s)`));
      }
      const detailText = details.length > 0
        ? tr(`；其中${details.join("、")}`, `; ${details.join(", ")}`)
        : "";
      new Notice(tr(
        `已从 ${formatDateTime(point.createdAt)} 的恢复点恢复 ${result.restoredFiles} 个文件到当前知识库${detailText}。`,
        `Restored ${result.restoredFiles} file(s) from the recovery point at ${formatDateTime(point.createdAt)} into the current vault${detailText}.`,
      ), 10000);
    } catch (error) {
      new Notice(`SnapVault Backup：${localizeText(describeError(error))}`, 10000);
    }
  }
}
