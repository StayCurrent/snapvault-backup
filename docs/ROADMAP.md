# SnapVault Backup Roadmap

> 记录日期：2026-12-27
>
> 当前本地基线：1.2.1（GitHub 最近已发布版本仍为 1.2.0）
>
> 本文记录已确认需求、实现状态与后续方向；未标记完成的内容不代表已经实现或已经排期发布。

## 1. 下一版本需求记录

### 1.1 主界面介绍末尾增加 SnapVault Sync 分工说明

**状态**：已在 1.2.1 实现。

**用户要求**：在 SnapVault Backup 主界面介绍插件的文字最后，增加一段与 SnapVault Sync 界面类似的插件分工说明，引导需要多设备同步的用户使用 SnapVault Sync。

**插入位置**

- `src/ui/settings-tab.ts` 的 `renderHero()`；
- 放在现有 `.snapvault-hero-lead` 插件介绍段落之后、`.snapvault-hero-chips` 功能标签之前；
- 中文模式目前同时显示中文和英文介绍，应保证新增说明只出现一次并当前语言一致；英文模式不能遗漏或重复。

**建议文案（最终以实现时确认为准）**

- 中文：

  > SnapVault Backup 专注于定时备份与历史恢复点；如果你需要端到端加密的多设备同步，请使用 SnapVault Sync 插件。

- English:

  > SnapVault Backup focuses on scheduled backups and historical recovery points. For end-to-end encrypted multi-device sync, use the SnapVault Sync plugin.

**实现约束**

- 使用现有 `tr()`／i18n 机制，保持中英文对应。
- 说明 Backup 不执行同步、Sync 不替代备份，避免让人误以为 Backup 主界面已经提供同步或恢复点跨设备同步功能。
- 作为主界面介绍的补充段落，不抢过“新建备份计划”等主操作；不需要新增付费、账号或安装流程。
- 检查桌面常规与窄窗口下的换行、间距；后续如加入可点击链接，必须先确认链接目标与交互是否需要。

**验收点**

- 主界面介绍区域的最后出现该说明，位置在介绍文字后、功能标签前。
- 中英文界面文案完整、各出现一次，表述与 SnapVault Sync 的分工一致。
- 不改变现有备份、恢复、导入导出及计划调度行为。

**实现记录（1.2.1）**

- 在 `renderHero()` 的插件介绍段落之后、功能标签之前加入 `.snapvault-hero-companion`。
- 使用 `tr()` 显示中文或英文说明；中文模式只显示当前语言的一条说明，英文模式不遗漏、不重复。
- 新增带主题变量、左侧强调线和自动换行的样式；补充主界面文案、顺序和样式回归断言。

## 2. 已确认的后续方向（尚未实现）

### 2.1 移动端 SnapVault Backup 仅支持 OSS 与 S3

- 用户澄清：仅移动端 Backup 限定为 OSS 与 S3 兼容对象存储；桌面版继续保留本地/NAS、OSS 和 S3。
- 当前 Backup 仍是 `isDesktopOnly: true`，没有移动端入口；这是新增移动端能力，不是 1.2.1 的桌面补丁。
- 移动端首版的恢复范围、调度语义与 S3 Beta 实际服务商验证需在实现前单独确认。

### 2.2 发布一致性与后续功能

- 1.2.1 已完成本地实现与发布物准备：版本元数据、构建 bundle、文档与界面收尾保持一致；移动端和大功能未混入本次补丁。
- 大文件分片/流式传输、定期自动抽样校验、原地恢复、独立恢复 CLI、GFS 保留策略、端到端加密等仍为后续候选，详细范围按版本另定。
- 现有发布检查清单中的历史待办见 [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md)；其中过时状态应在后续发布文档更新时校准。
