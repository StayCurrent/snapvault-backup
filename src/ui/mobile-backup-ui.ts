import { Modal, Notice, Plugin, PluginSettingTab, Setting, addIcon, setIcon, type App } from "obsidian";
import { describeError } from "../core/errors";
import {
  createMobileBackupPlan,
  defaultMobilePlanName,
  validateMobileBackupPlan,
} from "../core/mobile-plan";
import type { BackupPlan, BackupProfile, OssCredential, ReadableBackupMode, TargetConfig, TimeUnit } from "../core/types";
import { localizeText, tr } from "../i18n";
import { ConfirmModal } from "./confirm-modal";
import { MobileBackupController } from "./mobile-backup-controller";
import { MobileRecoveryPointsModal, type MobileRecoveryIntent } from "./mobile-recovery-modal";
import { SNAPVAULT_ICON_ID, SNAPVAULT_ICON_SVG } from "./logo";
import { cleanupLine, formatDateTime, phaseLabel, readableModeLabel, readableSummary, scheduleSummary, targetLabel, verificationLine } from "./format";

function notifyError(error: unknown): void {
  new Notice(`SnapVault Backup：${localizeText(describeError(error))}`, 10000);
}

export class MobileBackupSettingsTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: Plugin, private readonly controller: MobileBackupController) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("snapvault-settings", "snapvault-mobile-settings");
    const page = containerEl.createDiv({ cls: "snapvault-mobile-page" });
    const version = (this.plugin.manifest as { version?: string } | undefined)?.version;
    const headingText = version
      ? `${tr("备份概览", "Backup overview")} · v${version}`
      : tr("备份概览", "Backup overview");
    const heading = new Setting(page).setName(headingText).setHeading();
    heading.settingEl.addClass("snapvault-mobile-heading");
    const languageSwitch = heading.controlEl.createDiv({ cls: "snapvault-mobile-language-switch" });
    languageSwitch.setAttribute("role", "group");
    languageSwitch.setAttribute("aria-label", tr("界面语言", "Language"));
    for (const option of [
      { value: "zh", label: "简体中文" },
      { value: "en", label: "English" },
    ] as const) {
      const active = this.controller.language === option.value;
      const button = languageSwitch.createEl("button", {
        cls: `snapvault-mobile-language-option${active ? " is-active" : ""}`,
        text: option.label,
        attr: { type: "button", "aria-pressed": String(active) },
      });
      button.addEventListener("click", () => {
        if (this.controller.language === option.value) return;
        void this.controller.setLanguage(option.value).then(() => this.display());
      });
    }
    page.createEl("p", {
      cls: "snapvault-mobile-lead",
      text: tr(
        "仅备份到阿里云 OSS 或 S3；仅在 Obsidian 打开时运行。",
        "Back up to Alibaba Cloud OSS or S3; runs only while Obsidian is open.",
      ),
    });

    const incompleteCount = Object.values(this.controller.state.runtime).filter((runtime) => runtime.lastIncompleteAt).length;
    if (incompleteCount > 0) {
      const warning = page.createDiv({ cls: "snapvault-mobile-warning" });
      setIcon(warning.createSpan({ cls: "snapvault-mobile-warning-icon" }), "triangle-alert");
      warning.createSpan({ text: tr(`检测到 ${incompleteCount} 次未完成的备份。请验证恢复点或重新执行备份。`, `${incompleteCount} unfinished backup attempt(s) detected. Verify or run another backup soon.`) });
    }
    const planSection = page.createDiv({ cls: "snapvault-mobile-section" });
    const sectionHead = planSection.createDiv({ cls: "snapvault-mobile-section-head" });
    sectionHead.createEl("strong", { cls: "snapvault-mobile-section-title", text: tr("备份计划", "Backup plans") });
    sectionHead.createSpan({ cls: "snapvault-mobile-count", text: String(this.controller.state.plans.length) });
    const openEditor = (plan?: BackupPlan): void => {
      new MobilePlanEditorModal(this.app, this.controller, () => this.display(), plan).open();
    };
    if (this.controller.state.plans.length === 0) {
      const empty = planSection.createDiv({ cls: "snapvault-mobile-empty" });
      empty.createDiv({ cls: "snapvault-mobile-empty-title", text: tr("还没有备份计划", "No backup plans yet") });
      empty.createDiv({
        cls: "snapvault-mobile-empty-desc",
        text: tr("创建计划并填写 OSS / S3 连接参数后即可备份。", "Create a plan and enter OSS / S3 connection settings to start backing up."),
      });
      const create = empty.createEl("button", { cls: "snapvault-btn is-primary", text: tr("新建备份计划", "New backup plan") });
      create.addEventListener("click", () => openEditor());
      return;
    }
    for (const plan of this.controller.state.plans) this.renderPlan(planSection, plan);
    const addWrap = planSection.createDiv({ cls: "snapvault-mobile-add-plan" });
    const addButton = addWrap.createEl("button", { cls: "snapvault-btn is-secondary", text: tr("＋ 新建备份计划", "＋ New backup plan") });
    addButton.addEventListener("click", () => openEditor());
  }

  private renderPlan(parent: HTMLElement, plan: BackupPlan): void {
    const runtime = this.controller.state.runtime[plan.id];
    const busy = this.controller.busy;
    const active = this.controller.activeTask?.planId === plan.id ? this.controller.activeTask : null;
    const card = parent.createDiv({ cls: "snapvault-mobile-card" });
    const head = card.createDiv({ cls: "snapvault-mobile-card-head" });
    const title = head.createDiv({ cls: "snapvault-mobile-card-title" });
    title.createEl("strong", { text: plan.name });
    const status = active
      ? phaseLabel(active.phase)
      : !plan.enabled
        ? tr("已暂停", "Paused")
        : runtime?.lastIncompleteAt
          ? tr("上次备份不完整", "Last backup incomplete")
          : runtime?.lastError
            ? tr("上次失败", "Last run failed")
            : !runtime?.lastSuccessAt
              ? tr("等待首次备份", "Waiting for first backup")
              : tr("已保护", "Protected");
    title.createEl("small", { text: status });
    head.createSpan({ cls: `snapvault-mobile-badge${active ? " is-active" : runtime?.lastError || runtime?.lastIncompleteAt ? " is-warning" : " is-ok"}`, text: targetLabel(plan.target) });

    const meta = card.createDiv({ cls: "snapvault-mobile-meta" });
    meta.createDiv({ text: tr(`上次成功：${formatDateTime(runtime?.lastSuccessAt)}`, `Last success: ${formatDateTime(runtime?.lastSuccessAt)}`) });
    meta.createDiv({ text: scheduleSummary(plan) });
    meta.createDiv({ text: readableSummary(plan) });
    if (runtime?.lastReadableFolder) meta.createDiv({ text: tr(`最近可读文件夹：${runtime.lastReadableFolder}`, `Latest readable folder: ${runtime.lastReadableFolder}`) });
    if (runtime?.lastIncompleteAt) {
      const warning = card.createDiv({ cls: "snapvault-mobile-warning" });
      setIcon(warning.createSpan({ cls: "snapvault-mobile-warning-icon" }), "triangle-alert");
      warning.createSpan({
        text: tr(
          `上次备份在 ${formatDateTime(runtime.lastIncompleteAt)} 未完成（${runtime.lastIncompleteReason ?? "interrupted"}）。请尽快重新运行并检查恢复点。`,
          `The last backup at ${formatDateTime(runtime.lastIncompleteAt)} did not complete (${runtime.lastIncompleteReason ?? "interrupted"}). Run it again and verify a recovery point soon.`,
        ),
      });
    }
    if (runtime?.lastError) {
      const errorKey = `${runtime.lastAttemptAt ?? runtime.lastIncompleteAt ?? ""}|${runtime.lastError}`;
      if (!this.controller.isErrorDismissed(plan.id, errorKey)) {
        const alert = card.createDiv({ cls: "snapvault-mobile-alert is-error", attr: { role: "alert" } });
        const alertMain = alert.createDiv({ cls: "snapvault-mobile-alert-main" });
        alertMain.createDiv({ cls: "snapvault-mobile-alert-title", text: tr("上次备份错误", "Last backup error") });
        alertMain.createDiv({ cls: "snapvault-mobile-alert-text", text: runtime.lastError });
        const close = alert.createEl("button", {
          cls: "snapvault-mobile-alert-close",
          attr: { type: "button", "aria-label": tr("关闭错误提示", "Dismiss error") },
        });
        setIcon(close, "x");
        close.addEventListener("click", () => {
          this.controller.dismissError(plan.id, errorKey);
          this.display();
        });
      }
    }
    if (verificationLine(runtime)) card.createDiv({ cls: "snapvault-mobile-muted", text: verificationLine(runtime) });
    if (cleanupLine(runtime)) card.createDiv({ cls: "snapvault-mobile-muted", text: cleanupLine(runtime) });
    if (!this.controller.hasCredential(plan.id)) {
      card.createDiv({ cls: "snapvault-mobile-muted", text: tr("尚未保存访问凭据，请点击“编辑”填写。", "No saved credential. Select Edit to enter it.") });
    }
    if (active) card.createDiv({ cls: "snapvault-mobile-muted", text: tr("任务进行中，请保持 Obsidian 在前台。", "A task is running; keep Obsidian in the foreground.") });

    const credentialAvailable = this.controller.hasCredential(plan.id);
    const actions = card.createDiv({ cls: "snapvault-mobile-card-actions" });
    const addAction = (
      parent: HTMLElement,
      label: string,
      variant: "primary" | "secondary" | "ghost" | "danger",
      handler: () => void,
      disabled: boolean,
    ): void => {
      const button = parent.createEl("button", { cls: `snapvault-btn is-${variant} snapvault-mobile-action`, text: label });
      button.disabled = disabled;
      button.addEventListener("click", handler);
    };
    const primary = actions.createDiv({ cls: "snapvault-mobile-primary-actions" });
    addAction(primary, tr("立即备份", "Back up now"), "primary", () => this.confirmBackup(plan), busy || !credentialAvailable);
    const secondary = actions.createDiv({ cls: "snapvault-mobile-secondary-actions" });
    addAction(secondary, tr("验证恢复点", "Verify recovery points"), "secondary", () => this.openRecoveryPoints(plan, "verify"), busy || !credentialAvailable);
    addAction(secondary, tr("恢复到知识库", "Restore into vault"), "secondary", () => this.openRecoveryPoints(plan, "restore"), busy || !credentialAvailable);
    const manage = actions.createDiv({ cls: "snapvault-mobile-manage-actions" });
    addAction(manage, tr("清理过期备份", "Clean up expired"), "ghost", () => this.confirmCleanup(plan), busy || !credentialAvailable);
    addAction(manage, plan.enabled ? tr("暂停", "Pause") : tr("启用", "Enable"), "ghost", () => {
      void (async () => {
        try {
          await this.controller.setPlanEnabled(plan.id, !plan.enabled);
          this.display();
        } catch (error) {
          notifyError(error);
        }
      })();
    }, busy);
    addAction(manage, tr("编辑", "Edit"), "ghost", () => {
      new MobilePlanEditorModal(this.app, this.controller, () => this.display(), plan).open();
    }, busy);
    addAction(manage, tr("删除", "Delete"), "danger", () => this.confirmDelete(plan), busy);
  }

  private async backup(plan: BackupPlan): Promise<void> {
    try {
      const result = await this.controller.runBackup(plan.id, plan.schedule.strategy === "full-only" ? "full" : "incremental");
      new Notice(tr(
        `“${plan.name}”备份完成：${result.manifest.mode === "full" ? "全量" : "增量"}，${result.manifest.files.length} 个文件，上传 ${result.runStats.uploadedObjects} 个对象。`,
        `“${plan.name}” backup complete: ${result.manifest.mode === "full" ? "full" : "incremental"}, ${result.manifest.files.length} files, ${result.runStats.uploadedObjects} object(s) uploaded.`,
      ), 9000);
    } catch (error) {
      notifyError(error);
    }
  }

  private confirmBackup(plan: BackupPlan): void {
    if (this.controller.busy) return;
    new ConfirmModal(this.app, {
      title: tr("确认备份", "Confirm backup"),
      message: tr(
        `将为“${plan.name}”执行一次${plan.schedule.strategy === "full-only" ? "全量" : "备份"}。\n\n目标：${targetLabel(plan.target)}\n\n备份期间请保持 Obsidian 打开；如果中断，不会破坏已有恢复点。\n\n确认开始吗？`,
        `Run a ${plan.schedule.strategy === "full-only" ? "full " : ""}backup for “${plan.name}”.\n\nTarget: ${targetLabel(plan.target)}\n\nKeep Obsidian open during the backup; an interruption does not damage existing recovery points.\n\nStart now?`,
      ),
      confirmLabel: tr("开始备份", "Start backup"),
      onConfirm: () => { void this.backup(plan); },
    }).open();
  }

  private openRecoveryPoints(plan: BackupPlan, intent: MobileRecoveryIntent): void {
    if (this.controller.busy) return;
    new MobileRecoveryPointsModal(this.app, this.controller, plan, intent).open();
  }

  private confirmCleanup(plan: BackupPlan): void {
    if (this.controller.busy) return;
    new ConfirmModal(this.app, {
      title: tr("确认清理过期备份", "Confirm cleanup"),
      message: tr(
        `将检查并清理“${plan.name}”中已经过期的恢复点，可能移除不再受保留策略保护的恢复点。\n\n当前知识库和未过期的恢复点不会被修改。\n\n是否继续？`,
        `Check and clean up expired recovery points for “${plan.name}”. This may remove recovery points no longer protected by retention.\n\nYour vault and non-expired recovery points are not changed.\n\nContinue?`,
      ),
      confirmLabel: tr("开始清理", "Start cleanup"),
      onConfirm: () => { void this.cleanup(plan); },
    }).open();
  }

  private confirmDelete(plan: BackupPlan): void {
    if (this.controller.busy) return;
    new ConfirmModal(this.app, {
      title: tr("删除备份计划", "Delete backup plan"),
      message: tr(
        `删除“${plan.name}”这个移动端备份计划？\n\n目标上已有的备份和可读文件夹不会被删除，但本机已保存的凭据会被清除。`,
        `Delete the mobile backup plan “${plan.name}”?\n\nExisting backups and readable folders at the target are kept, but saved credentials on this device are cleared.`,
      ),
      confirmLabel: tr("删除计划", "Delete plan"),
      danger: true,
      onConfirm: async () => {
        await this.controller.deletePlan(plan.id);
        this.display();
      },
    }).open();
  }

  private async cleanup(plan: BackupPlan): Promise<void> {
    try {
      await this.controller.cleanupPlan(plan.id);
      new Notice(tr("已完成过期恢复点检查和保留清理。", "Expired recovery-point checks and retention cleanup completed."), 8000);
    } catch (error) {
      notifyError(error);
    }
  }
}

class MobilePlanEditorModal extends Modal {
  constructor(
    app: App,
    private readonly controller: MobileBackupController,
    private readonly onSaved: () => void,
    private readonly existing?: BackupPlan,
  ) {
    super(app);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("snapvault-settings", "snapvault-mobile-editor");
    this.titleEl.setText(this.existing ? tr("编辑移动端备份计划", "Edit mobile backup plan") : tr("新建移动端备份计划", "New mobile backup plan"));
    const existingTarget = this.existing?.target.kind === "oss" ? this.existing.target : undefined;
    const savedCredential = this.existing ? this.controller.savedCredential(this.existing.id) : null;
    let name = this.existing?.name ?? defaultMobilePlanName();
    let provider: "aliyun" | "s3" = existingTarget?.provider === "s3" ? "s3" : "aliyun";
    let region = existingTarget?.region ?? "cn-hangzhou";
    let bucket = existingTarget?.bucket ?? "";
    let prefix = existingTarget?.prefix ?? "snapvault";
    let endpoint = existingTarget?.endpoint ?? "";
    let accessKeyId = "";
    let accessKeySecret = "";
    let securityToken = "";
    let profile: BackupProfile = this.existing?.profile ?? "notes";
    let readable: ReadableBackupMode = this.existing?.readableBackups ?? "markdown";
    let strategy = this.existing?.schedule.strategy ?? "full-and-incremental";
    let fullValue = this.existing?.schedule.fullEvery.value ?? 1;
    let fullUnit: TimeUnit = this.existing?.schedule.fullEvery.unit ?? "day";
    let incrementalValue = this.existing?.schedule.incrementalEvery?.value ?? 1;
    let incrementalUnit: TimeUnit = this.existing?.schedule.incrementalEvery?.unit ?? "hour";
    let retentionDays = this.existing?.retention.days ?? 30;
    let minPoints = this.existing?.retention.minPoints ?? 3;
    let graceDays = this.existing?.retention.graceDays ?? 7;
    const textSetting = (parent: HTMLElement, label: string, description: string, value: string, onChange: (value: string) => void, placeholder = "", password = false): void => {
      new Setting(parent).setName(label).setDesc(description).addText((text) => {
        text.setPlaceholder(placeholder).setValue(value).onChange(onChange);
        if (password) text.inputEl.type = "password";
      });
    };
    const numberSetting = (parent: HTMLElement, label: string, value: number, onChange: (value: number) => void, description = ""): void => {
      const setting = new Setting(parent).setName(label);
      if (description) setting.setDesc(description);
      setting.addText((text) => {
        text.inputEl.type = "number";
        text.setValue(String(value)).onChange((next) => onChange(Number(next)));
      });
    };
    const unitDropdown = (setting: Setting, value: TimeUnit, onChange: (value: TimeUnit) => void): void => {
      setting.addDropdown((dropdown) => dropdown
        .addOption("minute", tr("分钟", "minutes"))
        .addOption("hour", tr("小时", "hours"))
        .addOption("day", tr("天", "days"))
        .setValue(value)
        .onChange((next) => onChange(next === "day" ? "day" : next === "hour" ? "hour" : "minute")));
    };

    const basicGroup = contentEl.createDiv({ cls: "snapvault-mobile-editor-group snapvault-mobile-editor-basic" });
    textSetting(basicGroup, tr("计划名称", "Plan name"), tr("用于识别这个知识库的备份计划", "A name for this backup plan"), name, (value) => { name = value; });

    const connectionSection = contentEl.createDiv({ cls: "snapvault-mobile-editor-group snapvault-mobile-connection-group" });
    const connectionSetting = new Setting(connectionSection).setName(tr("OSS / S3 连接参数", "OSS / S3 connection"));
    const connectionBody = connectionSection.createDiv({ cls: "snapvault-mobile-connection-fields" });
    connectionBody.id = "snapvault-mobile-connection-fields";
    let connectionExpanded = !this.existing;
    connectionBody.hidden = !connectionExpanded;
    connectionSetting.addButton((button) => {
      button.setButtonText(connectionExpanded ? tr("收起", "Collapse") : tr("展开", "Expand"));
      button.buttonEl.setAttribute("aria-expanded", String(connectionExpanded));
      button.buttonEl.setAttribute("aria-controls", connectionBody.id);
      button.onClick(() => {
        connectionExpanded = !connectionExpanded;
        connectionBody.hidden = !connectionExpanded;
        button.setButtonText(connectionExpanded ? tr("收起", "Collapse") : tr("展开", "Expand"));
        button.buttonEl.setAttribute("aria-expanded", String(connectionExpanded));
      });
    });
    const updateConnectionSummary = (): void => {
      const providerName = provider === "s3" ? "S3" : tr("阿里云 OSS", "Alibaba Cloud OSS");
      const prefixText = prefix.trim().replace(/^\/+|\/+$/g, "");
      const bucketPath = bucket.trim() ? `${bucket.trim()}${prefixText ? `/${prefixText}` : ""}` : "";
      const summary = [providerName, bucketPath, region.trim()].filter(Boolean).join(" · ");
      connectionSetting.setDesc(summary || tr("点击展开填写连接参数", "Expand to enter connection details"));
    };
    updateConnectionSummary();
    const connectionText = (label: string, description: string, value: string, onChange: (value: string) => void, placeholder = "", password = false): void => {
      textSetting(connectionBody, label, description, value, onChange, placeholder, password);
    };
    new Setting(connectionBody).setName(tr("目标类型", "Target type")).addDropdown((dropdown) => dropdown
      .addOption("aliyun", "阿里云 OSS / Alibaba Cloud OSS")
      .addOption("s3", tr("S3 兼容对象存储（Beta）", "S3-compatible storage (Beta)"))
      .setValue(provider)
      .onChange((value) => { provider = value === "s3" ? "s3" : "aliyun"; updateConnectionSummary(); }));
    connectionText(tr("地域 / Region", "Region"), provider === "s3" ? tr("例如 us-east-1 或服务商地域", "e.g. us-east-1 or the provider region") : tr("例如 cn-hangzhou", "e.g. cn-hangzhou"), region, (value) => { region = value; updateConnectionSummary(); }, "cn-hangzhou");
    connectionText("Bucket", tr("私有 Bucket 名称", "Private bucket name"), bucket, (value) => { bucket = value; updateConnectionSummary(); });
    connectionText("Prefix", tr("可选的对象前缀", "Optional object prefix"), prefix, (value) => { prefix = value; updateConnectionSummary(); }, "snapvault");
    connectionText("Endpoint", tr("留空使用默认地址；自定义时必须为 HTTPS 主机", "Leave empty for the default endpoint; a custom endpoint must be an HTTPS origin"), endpoint, (value) => { endpoint = value; }, provider === "s3" ? "https://s3.example.com" : "https://oss-cn-hangzhou.aliyuncs.com");
    connectionText(
      "AccessKey ID",
      savedCredential
        ? tr("已保存；留空保持不变，填写则替换", "Saved; leave blank to keep it, fill both to replace")
        : this.existing
          ? tr("尚未保存可用凭据；请填写", "No saved usable credential; enter one")
          : tr("仅保存在本机 SecretStorage", "Stored only in local SecretStorage"),
      "",
      (value) => { accessKeyId = value; },
      savedCredential ? tr("已保存", "Saved") : "",
      false,
    );
    connectionText(
      tr("AccessKey Secret", "AccessKey Secret"),
      savedCredential ? tr("已保存；留空保持不变", "Saved; leave blank to keep it") : "",
      "",
      (value) => { accessKeySecret = value; },
      savedCredential ? tr("已保存", "Saved") : "",
      true,
    );
    connectionText(
      tr("安全令牌（可选）", "Security token (optional)"),
      savedCredential?.securityToken ? tr("已保存；留空保持不变", "Saved; leave blank to keep it") : "",
      "",
      (value) => { securityToken = value; },
      savedCredential?.securityToken ? tr("已保存", "Saved") : "",
      true,
    );
    const backupGroup = contentEl.createDiv({ cls: "snapvault-mobile-editor-group snapvault-mobile-backup-group" });
    const backupHeading = new Setting(backupGroup).setName(tr("备份与调度", "Backup & schedule")).setHeading();
    backupHeading.settingEl.addClass("snapvault-mobile-group-heading");
    new Setting(backupGroup).setName(tr("备份内容", "Backup scope")).addDropdown((dropdown) => dropdown
      .addOption("notes", tr("笔记与附件", "Notes and attachments"))
      .addOption("notes-and-settings", tr("笔记、附件与安全配置", "Notes, attachments and safe configuration"))
      .setValue(profile)
      .onChange((value) => { profile = value === "notes-and-settings" ? "notes-and-settings" : "notes"; }));
    new Setting(backupGroup).setName(tr("可读备份文件夹", "Readable backup folders")).addDropdown((dropdown) => dropdown
      .addOption("markdown", tr("完整 Markdown", "Complete Markdown"))
      .addOption("delta-markdown", tr("仅变化的 Markdown", "Changed Markdown only"))
      .addOption("all", tr("完整全部文件", "Complete all files"))
      .addOption("delta-all", tr("仅变化的全部文件", "Changed files only"))
      .addOption("off", tr("关闭", "Off"))
      .setValue(readable)
      .onChange((value) => { readable = value as ReadableBackupMode; }));
    new Setting(backupGroup).setName(tr("备份策略", "Backup strategy")).addDropdown((dropdown) => dropdown
      .addOption("full-and-incremental", tr("全量 + 定时增量", "Full + scheduled incremental"))
      .addOption("full-only", tr("仅全量", "Full only"))
      .setValue(strategy)
      .onChange((value) => { strategy = value === "full-only" ? "full-only" : "full-and-incremental"; }));
    const fullSetting = new Setting(backupGroup).setName(tr("全量间隔", "Full interval"));
    fullSetting.addText((text) => { text.inputEl.type = "number"; text.setValue(String(fullValue)).onChange((value) => { fullValue = Number(value); }); });
    unitDropdown(fullSetting, fullUnit, (value) => { fullUnit = value; });
    const incrementalSetting = new Setting(backupGroup).setName(tr("增量间隔（仅混合策略）", "Incremental interval (hybrid only)")).setDesc(tr("不能大于全量间隔", "Must not exceed the full interval"));
    incrementalSetting.addText((text) => { text.inputEl.type = "number"; text.setValue(String(incrementalValue)).onChange((value) => { incrementalValue = Number(value); }); });
    unitDropdown(incrementalSetting, incrementalUnit, (value) => { incrementalUnit = value; });
    backupGroup.createDiv({ cls: "snapvault-mobile-subheading", text: tr("保留与清理", "Retention & cleanup") });
    numberSetting(backupGroup, tr("保留天数", "Retention days"), retentionDays, (value) => { retentionDays = value; });
    numberSetting(backupGroup, tr("至少保留恢复点", "Minimum recovery points"), minPoints, (value) => { minPoints = value; });
    numberSetting(backupGroup, tr("回收宽限天数", "Grace days after expiry"), graceDays, (value) => { graceDays = value; });

    // Connection results and save errors stay next to the action row at the bottom.
    const errorEl = contentEl.createEl("p", { cls: "snapvault-mobile-error" });
    errorEl.setAttribute("aria-live", "polite");

    const target = (): TargetConfig => ({
      kind: "oss",
      ...(provider === "s3" ? { provider: "s3" as const } : {}),
      region,
      bucket,
      prefix,
      ...(endpoint.trim() ? { endpoint: endpoint.trim() } : {}),
    });
    const credential = (): OssCredential | undefined => {
      if (!accessKeyId.trim() && !accessKeySecret && !securityToken) return undefined;
      return { accessKeyId: accessKeyId.trim(), accessKeySecret, ...(securityToken ? { securityToken } : {}) };
    };
    const footer = contentEl.createDiv({ cls: "snapvault-mobile-editor-actions" });
    const cancel = footer.createEl("button", { cls: "snapvault-btn is-ghost", text: tr("取消", "Cancel") });
    cancel.addEventListener("click", () => this.close());
    const testButton = footer.createEl("button", { cls: "snapvault-btn is-secondary", text: tr("测试连接", "Test connection") });
    testButton.addEventListener("click", async () => {
        errorEl.setText("");
        const typed = credential();
        const testCredential = typed ?? (this.existing ? this.controller.savedCredential(this.existing.id) : null);
        if (!testCredential || !testCredential.accessKeyId || !testCredential.accessKeySecret) {
          errorEl.setText(tr("测试连接需要填写完整的 AccessKey ID 与 Secret。", "Enter a complete AccessKey ID and Secret to test this connection."));
          return;
        }
        try {
          await this.controller.testTarget(target(), testCredential);
          new Notice(tr("对象存储连接测试通过。", "Object-storage connection test passed."), 6000);
        } catch (error) {
          errorEl.setText(localizeText(describeError(error)));
        }
      });
    const saveButton = footer.createEl("button", { cls: "snapvault-btn is-primary", text: tr("保存", "Save") });
    saveButton.addEventListener("click", async () => {
        errorEl.setText("");
        try {
          const now = new Date();
          const schedule = {
            strategy,
            fullMode: "interval" as const,
            fullEvery: { value: fullValue, unit: fullUnit },
            startupDelaySeconds: 10,
            ...(strategy === "full-and-incremental" ? { incrementalEvery: { value: incrementalValue, unit: incrementalUnit } } : {}),
          };
          const retention = { days: retentionDays, minPoints, graceDays };
          const plan = this.existing
            ? validateMobileBackupPlan({ ...this.existing, name, target: target(), profile, readableBackups: readable, schedule, retention, updatedAt: now.toISOString() })
            : createMobileBackupPlan({ name, target: target(), profile, readableBackups: readable, schedule, retention, now });
          await this.controller.savePlan(plan, credential() ?? null);
          this.onSaved();
          this.close();
        } catch (error) {
          errorEl.setText(localizeText(describeError(error)));
        }
      });
  }
}

function openBackupSettings(app: App, plugin: Plugin): void {
  const setting = (app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
  setting?.open();
  setting?.openTabById(plugin.manifest.id);
}

/** Mobile entry: no Node modules and only OSS/S3 backup targets. */
export function mountMobileBackup(plugin: Plugin): MobileBackupController {
  addIcon(SNAPVAULT_ICON_ID, SNAPVAULT_ICON_SVG);
  const controller = new MobileBackupController(plugin);
  const tab = new MobileBackupSettingsTab(plugin.app, plugin, controller);
  controller.onChanged = () => {
    // Obsidian may only assign/attach containerEl while the settings page is open.
    const container = (tab as unknown as { containerEl?: HTMLElement }).containerEl;
    if (container?.isConnected) tab.display();
  };
  plugin.addSettingTab(tab);
  plugin.addRibbonIcon(SNAPVAULT_ICON_ID, "SnapVault Backup", () => openBackupSettings(plugin.app, plugin));
  plugin.addCommand({ id: "open-snapvault-backup-mobile", name: "Open SnapVault Backup", callback: () => openBackupSettings(plugin.app, plugin) });
  const interval = window.setInterval(() => void controller.schedulerTick(), 60_000);
  plugin.registerInterval(interval);
  void controller.schedulerTick();
  return controller;
}
