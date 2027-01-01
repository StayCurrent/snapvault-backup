# SnapVault Backup Roadmap

> 记录日期：2026-12-27（2026-12-30 追加）
>
> 当前本地基线：1.3.9（本地完成，待发布）；GitHub 最近已发布版本为 1.3.8
>
> 本文记录已确认需求、实现状态与后续方向；未标记完成的内容不代表已经实现或已经排期发布。

## 0. 1.3.9 本地完成（待发布）

- **单文件桌面运行时：** `src/desktop-main.ts` 以 Node 平台构建后通过 esbuild 虚拟模块 `virtual:snapvault-desktop` 内嵌到 `main.js` 字符串中；桌面端通过 Node `Module._compile` 编译内嵌 CJS 程序，移动端不编译也不会请求 Node 内置模块。`desktop.js` 仍作为可选构建/调试产物生成，但运行时不再读取或要求该文件。
- **原因：** 用户的桌面知识库按 Obsidian 正常安装/更新流程只得到 `main.js`、`manifest.json`、`styles.css` 三个标准文件，拆分方案因此报“desktop runtime unavailable”。1.3.9 从运行时移除对额外 `desktop.js` 文件的依赖。
- **移动端 OSS DELETE 签名修复：** 1.3.8 的诊断 `StringToSign` 显示，移动端 Obsidian 桥接会在无请求体的 DELETE 上自动添加 `Content-Type: application/x-www-form-urlencoded`，而插件签名时未包含该请求头；Bucket 列举、PUT 和 GET 均已成功，只有探针 DELETE 返回 `SignatureDoesNotMatch`。移动端 OSS 目标现在对无请求体的非 GET/HEAD 请求（包括 DELETE）显式设置并签署该 Content-Type，使实际请求头与 OSS V1 签名一致。
- **验证：** 新增 `tests/embedded-desktop.test.ts`，在没有 `desktop.js` 文件的 CJS 上下文中加载构建后的 `main.js`，确认可实例化桌面实现且不解析外部桌面文件；新增移动端桥接模拟测试，验证注入默认 DELETE Content-Type 时旧逻辑失败、加入兼容头后连接测试成功。移动端冒烟测试确认不请求 Node 内置模块。20 个测试文件、102 项测试通过；类型检查与生产构建通过。尚未推送或发布。

## 0.1 1.3.8 已发布

- **移动端 OSS 请求头模式自动回退：** 1.3.7 改为仅传 `headers` 后，用户设备仍报 `SignatureDoesNotMatch`。1.3.8 先按 headers-only 发送；若带请求体的请求收到 OSS `403 SignatureDoesNotMatch`，自动改用独立 `contentType` 参数并移除重复的 `Content-Type` 请求头重试，记住成功模式；若该模式后续失败则切回 headers-only。非签名类 403 不重试。
- **签名诊断：** 测试连接错误会标明失败阶段（列举 Bucket / 写入测试对象 PUT / 读回 GET / 删除 DELETE）。`SignatureDoesNotMatch` 会附带 OSS `RequestId` 以及服务端返回的 `StringToSign`（没有时使用本地签名串），并对 `x-oss-security-token` 值脱敏，用于确认实际请求头与签名依据的差异。
- **Sync 对比结论修正：** Sync 的“测试连接”只做只读 ListObjects，不覆盖 Backup 测试连接中的 PUT 路径，因此其连接成功不能证明移动端上传签名可用。
- **验证：** 19 个测试文件、100 项测试通过；类型检查与生产构建通过。已发布到 GitHub。

## 0.2 1.3.7 已发布

- **移动端 OSS 签名修复：** `ObsidianHttpTransport` 不再在已有 `Content-Type` 请求头的同时再向 `requestUrl` 传独立的 `contentType` 参数。移动端原生桥接可能额外添加或标准化 Content-Type，导致 OSS 实际收到的请求头与 OSS V1 签名使用的请求头不一致，返回 `SignatureDoesNotMatch`。现在只传 `headers` 与 `body`，与已在移动端使用的 SnapVault Sync OSS 传输保持一致；移动端仍不发送 `Content-MD5`。
- **与 Sync 的差异：** Sync 的“测试连接”只做只读 ListObjects；Backup 的测试连接还会写入临时探针对象、读回并删除，因此带请求体的 PUT 才会暴露该差异。Backup 把 `SignatureDoesNotMatch` 映射为“请检查 AccessKey Secret 是否正确”，容易误判为凭据错误。
- **验证：** 新增 `tests/obsidian-http.test.ts`，断言 `Content-Type` 仅出现在 `headers`、不出现独立 `contentType` 参数，且无请求体的请求不会增加内容类型。19 个测试文件、97 项测试通过；类型检查与生产构建通过。已发布到 GitHub，但并未解决用户设备的移动端 OSS 签名失败。

## 0.3 1.3.6 已发布

- **桌面端加载修复：** `main.js` 不再直接 `require` 相对路径的 `manifest.dir`。现在先通过 `adapter.getBasePath()` / `getFullPath()` 解析出插件目录的绝对路径，再依次尝试 `require`、`createRequire` 与直接按 CommonJS 编译；`desktop.js` 通过 `main.js` 提供的全局 Obsidian API 运行，不再从 Node 模块作用域解析虚拟 `obsidian` 模块。失败时会列出所有尝试路径与原因。修复了桌面端 `Cannot find module '.obsidian/plugins/snapvault-backup/desktop.js'` 报错。
- **原生设置行替代自定义折叠标题：** 移动端和桌面端计划编辑器的 OSS/S3 连接参数改为 Obsidian 原生 `Setting` 行（名称、连接摘要、原生按钮）。按钮文字为“展开 / Expand”，点击后切换为“收起 / Collapse”并显示下方输入字段容器；不再依赖自定义 `div` 折叠标题。该修复针对 iPhone 上已确认加载 1.3.5（版本号与语言按钮可见）却看不到折叠标题的问题。
- **位置保持不变：** 移动端连接参数行仍在“计划名称”下方、“备份内容”上方；桌面端在“目标类型”下方，本地/NAS 选择留在外侧；字段默认折叠。
- **验证：** 18 个测试文件、95 项测试通过；类型检查与生产构建通过；版本统一为 1.3.6。已发布到 GitHub。

## 0.4 1.3.5 已发布

- **移动端可见语言切换：** 移动端设置页改为始终显示“简体中文 / English”两个按钮，并带当前选中状态与 `aria-pressed`；点击后立即重绘并保存语言选择，不再需要展开下拉框。
- **移动端版本号：** 设置页标题旁显示当前加载版本，例如“备份概览 · v1.3.5”。
- **合并 1.3.3 / 1.3.4：** 桌面与移动端都提供默认折叠的 OSS/S3 连接参数；移动端折叠行位于计划名称下方并带“展开/收起”；1.3.2 的移动端 OSS 请求头兼容继续保留。1.3.3 与 1.3.4 未单独发布，一并包含在 1.3.5。
- **验证：** 18 个测试文件、95 项测试通过；类型检查与生产构建通过；版本统一为 1.3.5，并已发布到 GitHub。

## 0.5 1.3.4 已包含于 1.3.5

- **移动端运行版本可见化：** 移动端设置页标题旁显示当前加载的版本号（如“备份概览 · v1.3.4”）。若设备上仍只显示“备份概览”或“SnapVault Backup”，说明运行的 `main.js` 不是 1.3.4。
- **无功能变化：** 1.3.3 的折叠行位置与“展开/收起”文字、1.3.2 的移动端 OSS 请求头兼容保持不变。
- **验证：** 18 个测试文件、95 项测试通过；类型检查与生产构建通过；版本统一为 1.3.4。未单独发布，包含在 1.3.5。

## 0.6 1.3.3 已包含于 1.3.5

- **连接参数折叠覆盖双入口：** 桌面计划编辑器也加入同样的 OSS/S3 连接参数折叠区；目标类型（含本地/NAS 选择）仍在外侧，OSS/S3 输入项默认折叠。
- **移动端折叠行位置与可发现性：** 折叠行从弹窗最顶部（计划名称之前）移到“计划名称”下方，并增加明确的“展开 / Expand ↔ 收起 / Collapse”文字和 `aria-expanded` 状态。这样无论鸿蒙上的 Obsidian 兼容层向插件报告移动端还是桌面端，都能看到并使用折叠行。
- **OSS 请求头兼容：** 移动端入口继续使用 1.3.2 的 Android 安全路径（不含 Content-MD5、显式传递 Content-Type）；桌面入口保持既有 OSS 行为。
- **验证：** 18 个测试文件、95 项测试通过；类型检查与生产构建通过；版本统一为 1.3.3。真实鸿蒙/Android 设备与真实 OSS 账号复验仍需完成。
- 1.3.3 未单独发布，包含在 1.3.5 中。

## 0.7 1.3.2 已发布

- **移动端 OSS 连接：** 移动端 OSS 原生请求不再发送 Android `requestUrl` 桥接可能丢弃的 `Content-MD5`，并将参与签名的 `Content-Type` 显式传给 `requestUrl`；桌面端继续包含 `Content-MD5`。新增严格验签内存 OSS 与“模拟桥接丢弃 Content-MD5”回归测试，旧路径被拒绝、移动端路径通过。
- **移动端配置折叠：** 只把 OSS/S3 连接参数放入默认折叠的手风琴分组（协议、地域、Bucket、Prefix、Endpoint、AccessKey ID、Secret、可选安全令牌）；备份内容、可读文件夹、策略与保留规则保持可见。点击标题或按 Enter/空格展开。
- **移动端错误提示位置：** 测试连接与保存的错误提示移动到弹窗底部、操作按钮行正上方；空错误区域隐藏。
- **验证：** 18 个测试文件、95 项测试通过；类型检查与生产构建通过；版本统一为 1.3.2。真实 Android 与真实 OSS 账号复验仍需完成。
- 1.3.2 已发布到 GitHub；1.3.1 保持为之前的历史版本。

## 0.8 1.3.1 已发布

- **设置标题去插件名：** 桌面 Hero 标题和移动端设置页标题统一改为“备份概览 / Backup overview”，不再通过 `setHeading()` 显示 SnapVault / SnapVault Backup；Obsidian 设置标签页与侧边栏仍正常显示插件名。
- **验证：** 新增静态回归断言；18 个测试文件、93 项测试通过；类型检查与生产构建通过；版本统一为 1.3.1。
- 1.3.1 已发布到 GitHub；1.3.0 保持为之前的历史版本。

## 0.9 1.3.0 已发布

- **统一入口：** `src/main.ts` 是纯 Web 通用入口（构建为 `main.js`），桌面实现拆到 `src/desktop-main.ts`（构建为 `desktop.js`）；桌面只在 `Platform.isDesktopApp` 时动态加载桌面实现，移动端不会加载 Node 文件/路径/加密模块。`manifest.json` 的 `isDesktopOnly` 已改为 `false`。
- **移动端 OSS/S3 Backup：** Android/iOS 统一入口仅支持阿里云 OSS 与 S3 兼容对象存储；桌面端继续支持本地/NAS、OSS 与 S3，现有行为与测试保持。移动端可创建/编辑云计划、立即备份、验证、清理过期备份、暂停/启用、删除，并把最新恢复点恢复到当前知识库的新文件夹。
- **移动端持久化与安全：** 计划与运行状态保存在按知识库区分的设备 localStorage，不含凭据；凭据保存在本机 Obsidian SecretStorage。启动时把上次未完成的 `activeBackup` 标记为不完整；新设备或本地状态丢失时可从目标发现最新恢复点进行验证和恢复。恢复先在知识库内隐藏暂存目录下载并校验每个对象，再重命名为新可见文件夹，不覆盖已有目标。
- **主页单语言介绍：** 移除中文模式额外的英文介绍段，只渲染当前语言的一段介绍；语言切换立即重绘，同步分工说明、副标题与功能标签随当前语言。
- **验证：** 18 个测试文件、92 项测试通过；类型检查与生产构建通过；版本统一为 1.3.0，构建产物为 `main.js` 与 `desktop.js`。
- **发布后仍需：** 在真实 Android/iOS 设备上手工验证插件加载、扫描、备份、恢复、前后台切换；使用真实 OSS 与 S3 服务商账号验证签名、分页、删除和恢复；移动端首版暂不支持计划导入/导出、历史时间点选择、部分路径恢复、启动后检查（startup-catchup）模式，也不支持应用关闭后的后台调度。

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

### 1.2 主页介绍只显示当前所选语言

**状态**：已在 1.3.0 实现。

**用户要求**：主界面介绍不再中英文一起显示，应根据用户在界面语言选择器中选择的语言，只显示该语言对应的介绍文本。

**当前行为与问题**

- `src/ui/settings-tab.ts` 的 `renderHero()` 当前在中文模式会先创建中文介绍 `.snapvault-hero-lead`，再额外创建英文介绍 `.snapvault-hero-lead.is-english`。
- 因此中文界面会同时出现中文和英文两段介绍；用户希望改为只显示中文。
- 英文模式应只显示对应的英文介绍，不出现重复或残留的中文段落。

**实现要求**

- 在 `renderHero()` 中用当前语言决定唯一一段插件介绍：中文模式只渲染中文文本，英文模式只渲染英文文本。
- 移除中文模式下额外的 `.snapvault-hero-lead.is-english` 段落或使其不再渲染。
- 主界面其他文字（副标题、Sync 分工说明、功能标签、按钮）同步遵循当前语言；切换语言后重新渲染且无需刷新整个应用。
- 保留现有主界面布局、字号、间距与窄窗口换行，不改变备份、恢复、导入导出、S3/NAS 支持或计划调度行为。
- 更新静态/回归测试，覆盖中文只有一段中文介绍、英文只有一段英文介绍，且不残留另一语言介绍段落。

**验收点**

- 选择简体中文：主页介绍只显示中文文本，不显示英文介绍。
- 选择 English：主页介绍只显示英文文本，不显示中文介绍。
- 切换语言后立即应用，只显示当前语言内容，无重复、无缺失、无布局溢出。

**实现记录（1.3.0）**

- `renderHero()` 中只保留一个 `.snapvault-hero-lead`，其文本通过 `tr(中文, English)` 生成；删除 `getUiLanguage() === "zh"` 判断和额外的 `.snapvault-hero-lead.is-english` 段落。
- 删除不再使用的 `.snapvault-hero-lead.is-english` 样式；保留原副标题、Sync 分工说明、功能标签与窄窗口布局。
- 测试改为检查只创建一个 hero lead 元素、不存在 `is-english` 类、不使用 `getUiLanguage()` 分支，并保留中英文文本。

## 2. 已确认的后续方向（尚未实现）

### 2.1 移动端 SnapVault Backup 仅支持 OSS 与 S3（已纳入 1.3.0）

- 用户澄清：仅移动端 Backup 限定为 OSS 与 S3 兼容对象存储；桌面版继续保留本地/NAS、OSS 和 S3。
- 1.3.0 已实现统一移动端入口：`isDesktopOnly` 为 `false`，`main.js` 为纯 Web 入口，桌面 Node 实现仅在桌面动态加载 `desktop.js`；移动端只显示 OSS/S3 计划，桌面端保留本地/NAS、OSS 与 S3。
- 移动端首版恢复范围为“最新恢复点整库恢复到当前知识库的新可见文件夹”，包含隐藏暂存、逐对象校验与失败清理；新设备可从目标发现最新恢复点。移动端计划编辑器只提供固定间隔（interval）排程，未提供 startup-catchup 模式。
- 移动端暂不支持：计划导入/导出、历史时间点或部分路径选择、取消进行中任务、进度浮窗、应用关闭后的后台调度、Android/iOS 真机自动化验证。
- 仍需用真实 OSS 与 S3 服务商账号在真机验证签名、分页、删除、恢复与前后台切换；移动端仍沿用 S3 Beta，未改变其 Beta 定位。

### 2.2 发布一致性与后续功能

- 1.2.1 已完成本地实现与发布物准备：版本元数据、构建 bundle、文档与界面收尾保持一致；移动端和大功能未混入该补丁。
- 1.3.0 完成移动端 OSS/S3 首版与主页单语言介绍；移动端高级能力与桌面后续功能分开评估。
- 大文件分片/流式传输、定期自动抽样校验、原地恢复、独立恢复 CLI、GFS 保留策略、端到端加密等仍为后续候选，详细范围按版本另定。
