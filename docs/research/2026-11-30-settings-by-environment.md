# 按环境组织设置：清单、信息架构、流程和切片（#4198）

日期：2026-11-30 · 读者：Vain、协调者 · 状态：设计已定（D1–D6 由 Vain 于 2026-11-30 按推荐决定），尚未实现
关联：#4198、#4201（M2、M4、U1–U4）、spec #5483（Team 工作台权限）、hub #4138、[UI design](../agents/ui-design.md)、[CLI parity](../agents/cli-ui-coverage.md)、[Bot Settings ADR](../decisions/desktop-ui.md)

## 0. 摘要

- #4198 前几片已经合入（#4279、#4310、#4312、#4314、#4328、#4364）：侧栏分为「常用 / 此设备 / 当前 Host」三组；配对远程 Host 后，右上角出现环境切换；远程 Host 有 10 个分区。本文从这个现状出发，不从零设计。
- 现状有四类问题：
  1. **环境标错**：有 13 项设置，侧栏分组和真实存储位置不一致。例如「聊天」里的发送键和显示项其实存在 Host 上、对所有人共用；窗口缩放和主机外观存在本设备，却列在 Host 分组。
  2. **Team 权限没有接上**：本机靠静态白名单 `MEMBER_SETTINGS_SECTIONS`，远程只区分是不是成员（`MEMBER_REMOTE_SECTIONS`）。只有两个分区真正读了角色权限。
  3. **环境选择器不总在**：只有一台 Host 时不显示；选中靠下的分区时，分组标题会滚出视野。
  4. **入口重复**：HostDetails 出现在 3 处，角色编辑出现在 2 处。
- 提案：
  - 设置弹窗分为「常用 → 环境（带常驻选择器）→ 此设备」三段。每个条目在一张描述表里声明「环境 + 读写权限 + CLI」，侧栏、搜索、保存位置提示和 CLI 都从这张表派生。
  - Bot 的设置继续留在 Bot 自己的设置里，与 Host 级默认值互相链接。
- 共 12 个曳光弹切片（§5），其中包含 M2、M4、U1–U4。§6 列出的 6 个决定已由 Vain 于 2026-11-30 按推荐确定。

截图：[§1](#1-今天的样子带标注的截图)（本地文件，未上传）。

---

## 1. 今天的样子（带标注的截图）

截图来自隔离的 Host（`verify-deepseekbot`，实例 `settings-env`，`claude/settings-by-environment-4198` 分支，Web，1440×900，zh，浅色）。原图在 `.humanlayer/verify/settings-env/evidence/`，标注图在 `.humanlayer/settings-env/annotated/`。`.humanlayer/` 不进 Git，这些图片没有上传。

| 标注图                                                         | 看什么                                                         |
| -------------------------------------------------------------- | -------------------------------------------------------------- |
| `.humanlayer/settings-env/annotated/a01-settings-home.png`     | 常用页；「此设备」和 Host 两组；只有一台 Host 时没有环境选择器 |
| `.humanlayer/settings-env/annotated/a02-appearance.png`        | 「仅这台设备」页里有一项写 Host 的「Bot 图标」                 |
| `.humanlayer/settings-env/annotated/a04-general.png`           | 语言、动效存在 Host；窗口缩放存在本设备，却同列在 Host 分组    |
| `.humanlayer/settings-env/annotated/a06-bot-runtime.png`       | 三个模型入口；长说明；只看 `viewer.owner`                      |
| `.humanlayer/settings-env/annotated/a07-chat.png`              | 同一页混了个人显示偏好和真正的 Host 行为                       |
| `.humanlayer/settings-env/annotated/a09-team.png`              | 角色编辑与 Team 工作台重复；侧栏滚动后环境上下文丢失           |
| `.humanlayer/settings-env/annotated/a10-connections.png`       | 连接页范围很大，HostDetails 出现 3 次（U4）                    |
| `.humanlayer/settings-env/annotated/a14-environment-panel.png` | 环境面板「更多 → 设置」总是落在模型页（U1）                    |
| `.humanlayer/settings-env/annotated/a15-team-workbench.png`    | Team 工作台的分组；IM 连接重复                                 |
| `.humanlayer/settings-env/annotated/a18-bot-settings.png`      | Bot 自己的设置；与全局同名但没有互相链接；不显示所属 Host      |

**没截到的**：远程 Host 视图（右上角环境切换器和远程侧栏）。要截这一屏，需要第二台 Host，并在浏览器里走一遍配对流程。`verify-app shot` 不能预置远程 Host 状态，所以本次没有截这一屏。远程视图的内容按代码记录在 §2.3。窄屏（390 宽）的截图在进入 Bot 模式这一步超时，也没有截到。

---

## 2. 设置清单

**列说明**

- **环境**：`设备` = 只存在本浏览器或本桌面端（localStorage、IndexedDB、Electron userData）；`本 Host` = 存在当前所连的 Host；`Profile` = Host 的 Profile 或账号范围（配对、隧道、Connect、备份）；`远程 Host` = 写到所选的远程 Host；`Bot` = 某一个 Bot。
- **存储**：bridge 方法名，或原生设置字段 `botharness-client.<field>`（DSH `configForms`，存在 Host 上），或 localStorage 键。
- **权限**：`Owner` = 只有 Host Owner；`无` = 所有能打开的人；括号内是 #5483 的 Host 能力。「今天」指现在的代码实际怎么拦。「应为」是本文的建议。
- **CLI**：`deepseekbot` 命令。**缺**表示没有命令，括号里是跟踪 issue。所有 Host 命令都用 `--host <origin> --token-file <file>` 指定目标 Host；设备命令用 `--client-id` 指定目标客户端。

**两道通用的拦截**

- UI 侧：成员只看得到 `member-settings.ts` 里列出的分区（`bot-settings.tsx:367-372`）。唯一例外是「模型提供商」，它看 `modelSources.manage`。
- Host 侧：成员调用不在 `MEMBER_METHODS` 里的 bridge 方法时，一律返回 `permission-required`（`packages/core/src/features/team/bridge-access.ts:274`）。例外是显式检查的 `models.configure`（模型预设和路由组）、`modelSources.manage`、`im.bind` 和 `team.settings`（Team 模式开关、成员设置、HTTP 登录）。

### 2.1 Bot 设置弹窗：此设备分组

| 设置                                        | 分区       | 真实环境    | 存储                                                            | 权限（今天） | CLI                                                |
| ------------------------------------------- | ---------- | ----------- | --------------------------------------------------------------- | ------------ | -------------------------------------------------- |
| 主题、风格、主色和预设                      | 界面设置   | 设备        | localStorage `botharness:appearance:v1`                         | 无           | `appearance-set`                                   |
| 壁纸库、裁剪、自动切换、随机                | 界面设置   | 设备        | IndexedDB `botharness-wallpaper-v1`                             | 无           | `wallpaper-import/-crop/-select/-remove/-rotation` |
| 面板标题栏 / 内容底层：底色、不透明度、模糊 | 界面设置   | 设备        | `botharness:appearance:v1`                                      | 无           | `appearance-set`                                   |
| 布局模式、面板间距                          | 界面设置   | 设备        | `botharness.bot-mode-layout-mode`、`botharness.bot-mode-layout` | 无           | `client-layout-set`                                |
| 重置布局                                    | 界面设置   | 设备        | 删除 `botharness.bot-mode-layout`                               | 无           | **缺（#4832）**                                    |
| 清除面板单独设置；重置全部外观和壁纸        | 界面设置   | 设备        | appearance、wallpaper 存储                                      | 无           | `appearance-clear-panels`、`appearance-reset`      |
| **Bot 图标**（页内「本机」小节）            | 界面设置   | **本 Host** | `botharness-client.botIcon`                                     | 无           | `settings-set`                                     |
| 桌面通知                                    | 通知       | 设备        | `botharness.desktopNotifications` 和浏览器通知权限              | 无           | `client-preferences-set`                           |
| DSH 原生快捷键                              | 键盘快捷键 | 设备        | Web `dsh.keybindings.v1`；桌面端 `userData/keybindings.json`    | 无           | `client-shortcuts-set`                             |
| BotHarness 快捷键                           | 键盘快捷键 | 设备        | `botharness.shortcuts`                                          | 无           | `client-shortcuts-set`                             |
| 伙伴音效、每个伙伴保留数量                  | 窗口伙伴   | 设备        | `botharness/companions/v2/<profileId>`                          | 无           | **缺（#2095）**                                    |

### 2.2 Bot 设置弹窗：当前 Host 分组（本机 Host）

| 设置                                                       | 分区（侧栏名）          | 真实环境              | 存储                                                                                                   | 权限（今天）                                            | 权限（应为）                                            | CLI                                                                                          |
| ---------------------------------------------------------- | ----------------------- | --------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 头像、我的默认名字                                         | 个人资料                | 本 Host（我的身份）   | `humanAvatarSet`、`humanNameSet`                                                                       | 无                                                      | 无（本人）                                              | `human-avatar-set`、`human-name-set`                                                         |
| Tobs 账号：登录、头像、名字                                | 个人资料                | Profile 账号          | `/devices/connect`、`marketplaceAuthorSave`、`marketplaceAuthorAvatarSet`                              | UI 无；Host 拒绝成员（方法不在白名单）                  | Owner                                                   | `connect-sign-in`、`marketplace-author`、`marketplace-author-avatar`                         |
| 我的上传                                                   | 个人资料                | Profile 账号          | `marketplaceMine`、`marketplaceDelete`                                                                 | 同上                                                    | Owner                                                   | `marketplace-mine`、`marketplace-delete`                                                     |
| **主机名称和图标**（Host look）                            | 个人资料（页尾追加）    | **设备**              | localStorage `botharness.hostLooks.v1`                                                                 | 成员和远程视图下隐藏                                    | 无                                                      | `host-look`                                                                                  |
| 界面语言                                                   | 通用                    | 本 Host               | DSH `locale.preference`（`cordis.patch.yml`）                                                          | 无；成员能不能写，未核实                                | 无，改存此设备（D1）                                    | `client-preferences-set`                                                                     |
| **窗口缩放**（当前、默认；仅桌面端）                       | 通用                    | **设备**              | `botharness:window-zoom:v1`                                                                            | 无                                                      | 无                                                      | `window-zoom-get/-set/-reset`                                                                |
| 启用窗口缩放（安装 DSH 主题）                              | 通用                    | 本 Host               | `/api/botharness/window-zoom-setup`                                                                    | 路由侧没看到检查（未核实）                              | Owner                                                   | `window-zoom-setup-*`                                                                        |
| 界面动效                                                   | 通用                    | 本 Host               | `botharness-client.motionPreference`                                                                   | 无                                                      | 无，改存此设备（D1）                                    | `settings-set`                                                                               |
| 新手教程                                                   | 通用                    | 本 Host               | `onboarding`                                                                                           | 无                                                      | 无                                                      | `onboarding`                                                                                 |
| 添加提供商（API key）、订阅账号                            | 模型提供商              | 本 Host               | `modelProvider*`、`engineAccount*`                                                                     | Owner 或 `modelSources.manage` ✓                        | 同左                                                    | `model-providers`、`model-provider-add/edit/remove`、`engine-account-*`                      |
| 默认配装、配装模板                                         | Bot 运行（id `models`） | 本 Host               | `botModeDefaultSet`、`botModeTemplateSave/Delete`                                                      | 只看 `viewer.owner`；Host 也只许 Owner                  | `models.configure`                                      | `bot-modes`、`bot-mode-default-set`、`bot-mode-template-*`                                   |
| 空闲提前压缩、窗口比例、余量                               | Bot 运行                | 本 Host               | `idleCompactionSet`、`compactionThresholdSet`                                                          | 同上                                                    | `models.configure`                                      | `idle-compaction(-set)`、`compaction-threshold-set`                                          |
| Assignment 并发上限                                        | Bot 运行                | 本 Host               | `botharness-client.assignmentConcurrencyLimit`                                                         | 同上                                                    | `models.configure`                                      | `settings-set`                                                                               |
| 默认预设、预设增删改、路由组                               | 模型配置                | 本 Host               | `modelPreset*`、`modelGroup*`                                                                          | 读：所有人；写：`models.configure` ✓                    | 同左                                                    | `model-presets`、`model-preset-*`、`model-group*`                                            |
| 审批员模型、全局默认模板、审批模板                         | 自动审批                | 本 Host               | `approvalReviewerModelSet`、`approvalTemplate*`                                                        | 成员看不到；Host 只许 Owner                             | Owner（审批员模型以后有自己的权限，Vain 2026-11-30）    | `approval-reviewer-model(-set)`、`approval-template(-set)`、`approval-template-global-set`   |
| 全局提示词预设、预设增删改                                 | 提示词                  | 本 Host               | `promptGlobalSet`、`promptPreset*`                                                                     | 同上                                                    | Owner（以后可开放给 `models.configure`）                | `prompt-presets`、`prompt-preset-*`、`prompt-global-set`                                     |
| TTS / ASR 提供商、全局默认、说话阈值                       | 语音                    | 本 Host               | `voiceProvider*`、`voiceDefaultSet`、`voiceSpeechThresholdSet`                                         | 同上                                                    | 提供商：`modelSources.manage`；默认：`models.configure` | `voice-providers`、`voice-provider-*`、`voice-default-set`、`voice-vad-set`                  |
| Composio key、Google 客户端、已连接账号、账号到 Bot 的授权 | 应用连接                | 本 Host               | `connectorKey*`、`connectorGoogleSetup`、`connector*`、`connectorGrantSet`                             | Owner                                                   | Owner；授权给 Bot：`bots.manageGrants`                  | `connector-*`、`connector-grant`                                                             |
| **发送键**                                                 | 聊天                    | 本 Host（个人习惯）   | `botharness-client.sendKey`                                                                            | 成员看不到                                              | 无，改存此设备（D1）                                    | `settings-set`                                                                               |
| **自动折叠、DM 头像、自己的头像、收件已读、逐字显示**      | 聊天                    | 本 Host（只影响显示） | `botharness-client.autoCollapseMessages/showDmAvatar/showOwnAvatar/showDeliveryReceipts/streamReplies` | 同上                                                    | 无，改存此设备（D1）                                    | `settings-set`                                                                               |
| **显示详细程度、何时折叠、折叠后显示的回复**               | 聊天                    | 本 Host（只影响显示） | `botharness-client.sessionDetailLevel/sessionCollapse/sessionFoldedReplies`                            | 同上                                                    | 无，改存此设备（D1）                                    | `settings-set`                                                                               |
| 自动接受入群邀请、Bot 间跳数上限                           | 聊天                    | 本 Host（Host 行为）  | `botharness-client.autoAcceptGroupInvites/botHopLimit`                                                 | 同上                                                    | `team.settings`                                         | `settings-set`                                                                               |
| IM 应用：新建、绑定、解绑                                  | IM 应用                 | 本 Host               | `appSetup*`、`messagingIdentity`                                                                       | 成员看不到；Host 绑定需要 `im.bind` 并且是 Bot 负责人   | 绑定：`im.bind`；新建应用：`team.settings`              | `im-apps`、`im-app-add/remove`、`im-bind`、`im-unbind`                                       |
| 外部平台默认行为                                           | IM 应用                 | 本 Host               | `messagingDefaultsSet`                                                                                 | Owner                                                   | `team.settings`                                         | `messaging-defaults(-set)`                                                                   |
| 电脑 / 浏览器操作目标、自动允许、导出目录、空闲停止、驱动  | 电脑与浏览器            | 本 Host               | `botharness-computer.*`、`botharness-browser.*`、`/api/computer/*`                                     | Owner                                                   | Owner                                                   | `computer-target`、`settings-set`、`computer-*`                                              |
| 内部成员模式（跳到工作台）、你的密码、地址、允许 HTTP 登录 | 团队                    | 本 Host / Profile     | `teamMode`、`teamOwnerPasswordSet`、`teamInsecureHttpSet`                                              | 按 `viewer.kind`；Host 对开关和 HTTP 看 `team.settings` | `team.settings`；密码：Owner 本人                       | `team-mode`、`team-mode owner-password`、`team-mode insecure-http`                           |
| 角色列表和编辑                                             | 团队                    | 本 Host               | `roles*`                                                                                               | `roles.manage` ✓                                        | 同左（但与工作台重复，见 U1）                           | `roles`                                                                                      |
| 成员本人：改密码、我的设备、退出登录                       | 团队（成员视图）        | 本 Host / 设备        | `memberPasswordChange`、`memberDevices`、cookie 退出登录                                               | 本人                                                    | 本人                                                    | `devices`；退出登录：豁免（`team-member-browser-sign-out`）                                  |
| 连接方式、配对手机、待批准请求                             | 连接（id `devices`）    | Profile               | `/api/botharness/devices*`                                                                             | Owner                                                   | Owner                                                   | `devices`、`device-offer(-status)`、`device-approve-key`、`device-requests`、`device-revoke` |
| 私有连接、LAN 入口、Docker 中继、自己的域名                | 连接                    | Profile               | `/devices/private-tunnel`、`/devices/private`                                                          | Owner                                                   | Owner                                                   | `private-tunnel-*`、`private-ingress-*`、`private-connect`、`private-route`                  |
| 账号中的电脑（Tobs Connect）                               | 连接                    | Profile 账号          | `/devices/account-hosts`、`/devices/connect`                                                           | Owner                                                   | Owner                                                   | `connect-account-hosts`、`connect-account-revoke`、`connect-enable/disable`                  |
| 线路偏好、地址（HostDetails）                              | 连接                    | **设备**              | 浏览器保存的线路                                                                                       | 无                                                      | 无                                                      | `connection-hosts`、`connection-host`                                                        |
| 电脑之间的连接、附近电脑的 Bot                             | 连接                    | 本 Host               | `/api/botharness/relationships`、`/devices/lan-bots`                                                   | Owner（Host 返回 `owner-required`）                     | Owner                                                   | `relationships`、`bot-lan`、`device-lan`                                                     |
| Owner 密码登录                                             | 连接                    | Profile               | `ownerPasswordSignInSet`                                                                               | Owner                                                   | Owner                                                   | `team-mode`、`device-owner-sign-in`                                                          |
| 环境备份                                                   | 数据与隐私              | Profile               | `/api/botharness/profile-backup*`                                                                      | Owner                                                   | Owner                                                   | `profile-backup-*`                                                                           |
| 匿名使用统计                                               | 数据与隐私              | 本 Host               | `telemetrySet`                                                                                         | Owner                                                   | Owner                                                   | `telemetry-status`、`telemetry-set`                                                          |
| 存储空间和清理                                             | 数据与隐私              | 本 Host               | `storageUsage`、`storage*CleanupPreview/Confirm`                                                       | Owner                                                   | Owner                                                   | `storage-usage`、`storage-cleanup-*`（清单没有关联这一行）                                   |
| 清除全部数据                                               | 数据与隐私              | 本 Host               | `dataResetPreview/Confirm`                                                                             | Owner                                                   | Owner                                                   | `data-reset-preview`、`data-reset-confirm`                                                   |
| 开发者模式、显示 Bot 会话、显示审批复核会话                | 高级                    | 本 Host               | `botharness-client.developerMode/showBotSessions/showApprovalReviewSessions`                           | Owner                                                   | Owner                                                   | `settings-set`                                                                               |
| Git 状态和安装                                             | 高级                    | 本 Host               | `gitStatus`、`gitInstall`                                                                              | Owner                                                   | Owner                                                   | `git-status`、`git-install`                                                                  |
| Tobs 版本：检查、安装、重启                                | 关于                    | 本 Host               | `releaseInfo/Update/Install/Restart`                                                                   | Owner                                                   | Owner                                                   | `release-check`、`release-install`、`release-restart`（清单没有关联这一行）                  |
| 插件更新、重启 DSH                                         | 关于                    | 本 Host               | `pluginUpdates/Install/Restart`                                                                        | Owner                                                   | Owner                                                   | `plugin-check`、`plugin-install`、`plugin-restart`                                           |
| 常用固定项                                                 | 常用                    | 本 Host（共享）       | `botharness-client.settingsPins`                                                                       | 无                                                      | 无，改存此设备（D1）                                    | `settings-set`                                                                               |

### 2.3 Bot 设置弹窗：选中远程 Host 时

来源：`remote-settings-rows.ts`、`settings-environment.tsx`。成员只能看到外观、通知、连接三项（`MEMBER_REMOTE_SECTIONS`）。这个判断只看 `SavedHost.member` 是否存在，那里面没有角色和权限。

| 远程分区       | 设置                                                                     | 真实环境                                          | 存储（经 HostClient）                                                | 成员今天能用的（Host 侧）                       | CLI（`--host --token-file`）                                 |
| -------------- | ------------------------------------------------------------------------ | ------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| 模型           | 预设范围、全局默认模型、新建预设、刷新                                   | 远程 Host                                         | `modelCatalog`、`modelPreset*`、`onboardingModel`、`modelGroup*`     | 读可以；写要 `models.configure`                 | `model-catalog`、`home-model-set`、`model-preset-*`          |
| 自动审批       | 审批员模型、审批模板库                                                   | 远程 Host                                         | `approvalReviewerModel(Set)`、`approvalTemplate*`                    | 只能读模板                                      | `approval-*`                                                 |
| 提示词         | 全局预设、预设、各 Bot 覆盖、数值上限                                    | 远程 Host                                         | `promptPreset*`、`promptGlobalSet`、`botPrompt(Set)`                 | 只能读                                          | `prompt-*`、`bot-prompt(-set)`                               |
| 语音           | TTS / ASR、全局默认、阈值                                                | 远程 Host                                         | `voiceProvider*`、`voiceDefaultSet`、`voiceSpeechThresholdSet`       | 只能读提供商                                    | `voice-*`                                                    |
| 聊天           | 我的默认名字、自动入群、跳数上限、外部平台默认                           | 远程 Host                                         | `humanNameSet`、`settings/update`、`messagingDefaults(Set)`          | 名字可以；外部平台默认不行；`settings/*` 未核实 | `human-name-set`、`settings-set`、`messaging-defaults(-set)` |
| 本应用中的外观 | 名称、符号、Emoji、图标颜色                                              | **设备**（ADR-0243）                              | localStorage `botharness.hostLooks.v1`                               | 总是显示                                        | `host-look`                                                  |
| 通知           | 允许通知；审批、提问、私密输入、回复各一行                               | **设备**                                          | localStorage `REMOTE_NOTIFICATION_KEY`                               | 总是显示                                        | `browser-notifications`、`device-notifications`              |
| 用量           | Token 用量、Memory 活动                                                  | 远程 Host                                         | `overviewUsage`、`overviewMemory`                                    | 用量可以；Memory 不行                           | `overview-usage`、`overview-memory`（清单没有关联）          |
| 存储空间       | 用量、媒体清理、旧消息清理                                               | 远程 Host                                         | `storageUsage`、`storage*Cleanup*`                                   | 不行                                            | `storage-*`                                                  |
| 连接           | 线路、线路选择、测试、已配对设备、Connect 退出、从此浏览器移除、你的密码 | 混合：线路和移除在设备；设备、Connect、密码在远程 | `/api/botharness/devices*`、`saveHostChange`、`teamOwnerPasswordSet` | 总是显示；密码行只给 Owner                      | `connection-hosts`、`connection-host`、`team-mode`           |

远程没有对应分区的本机分区：模型提供商、Bot 运行、IM 应用、应用连接、电脑与浏览器、团队、连接方式、数据与隐私（存储除外）、高级、关于、个人资料（名字除外）。其中提供商、团队、高级、个人资料、IM 的 bridge 方法已经可以远程调用，只缺 UI。

离线时：外观和通知照常显示；模型页保留上次的数据，只读；其他分区整页换成一条红色 Note，没有重连按钮（U2）。#4364 的变更说明写着「Host 拒绝经 Connect 写入设置」，本次没有在代码里找到这条通用拒绝，只找到私密输入（API key）的拒绝，所以记为**未核实**。2026-12-01 核实：`secret-route.ts` 的名单只拦未加密的 Connect，而 Connect 源站对普通 API 路径一律返回 404；加密配对经 Noise 通道，不受这份名单限制（在隔离测试台上用桩 Host 验证过，没有用真实账号或中继）。

### 2.4 Team 工作台

**环境：只有本 Host。** `TeamWorkbench` 拿到的 `call` 是本机 bridge（`index.ts:241,624`），没有接 `HostClient`，远程设置里也没有团队分区。所以现在没有办法从这里管理另一台 Host 的团队。

进入方式：

- 面板菜单里的 `team-workbench`
- 设置 › 团队 →「在 Team 工作台中管理」（只对 Owner 显示）
- 设置 › IM 应用 →「IM 连接」
- Bot 联系人子面板 →「在 Team 里打开…」

侧栏可见性（`team-workbench/sections.ts:58-131`）：

| 分区                          | 显示条件                              |
| ----------------------------- | ------------------------------------- |
| 概览、申请、外部角色、IM 连接 | Owner                                 |
| 内部成员                      | `members.manage`                      |
| 外部联系人                    | `bots.manageAll` 或 `im.bind`         |
| Bot、频道                     | 内部成员模式开启（不看权限）          |
| 内部角色                      | 内部成员模式开启并且有 `roles.manage` |

Bot 和频道两个分区对没有权限的人也显示，改动在行内逐项拦截。所以「侧栏只显示能改的」只做到了一部分。

| 设置                                               | 位置                   | 存储                    | 权限                                                 | CLI                                           |
| -------------------------------------------------- | ---------------------- | ----------------------- | ---------------------------------------------------- | --------------------------------------------- |
| 内部成员模式开关、关闭内部成员模式                 | 内部成员、内部成员设置 | `teamModeSet`           | Owner                                                | `team-mode on/off`                            |
| 允许 HTTP 登录                                     | 内部成员设置           | `teamInsecureHttpSet`   | Owner（Host 也接受 `team.settings`）                 | `team-mode insecure-http`                     |
| 邀请链接有效期、新成员默认角色                     | 内部成员设置           | `teamMemberSettingsSet` | `team.settings`；默认角色还要 `members.manage`       | `team-mode member-settings`                   |
| Owner 密码（开启模式时）                           | 内部成员               | `teamOwnerPasswordSet`  | Owner                                                | `team-mode owner-password`                    |
| 邀请成员、复制邀请链接                             | 内部成员               | `memberCreate`          | `members.manage`                                     | `members create/invite`                       |
| 有效权限（只读）                                   | 内部成员详情           | `memberPermissions`     | `members.manage`                                     | `roles effective`                             |
| 角色能力矩阵（允许 / 未设 / 拒绝）                 | 内部角色               | `roleUpdate`            | `roles.manage` 和委派上限；部分能力只有 Owner 能授予 | `roles update`                                |
| 能访问的 Bot（全部 / 选定）                        | 内部角色               | `roleBotScope(Set)`     | Host 判定                                            | `roles bot-scope-set`                         |
| 角色的频道（只读，可跳转）                         | 内部角色               | 读取                    | `roles.manage`                                       | `roles channels`                              |
| 新建 Bot                                           | Bot                    | 创建流程                | Owner、`bots.createPrivate` 或 `bots.createPublic`   | `create`                                      |
| Bot 的外部联系人：屏蔽、取消屏蔽                   | Bot 详情、外部联系人   | `externalContactBlock`  | `bots.manageAll`，或 `im.bind` 并且是 Bot 负责人     | `external-contact-block/-unblock`             |
| 谁能 @ 它、不回应名单                              | 频道 › Bot             | `channelBotSettings`    | Host 判定（`canSetAudience`）                        | `channels bots <id> --audience/--block-human` |
| 频道权限表、频道审批（谁能看、谁能批、没人处理时） | 频道 › 权限、审批      | `channelPolicySet`      | 频道管理员或 `channels.manageAll`（私有频道除外）    | `channels policy`                             |
| 批准 / 拒绝申请（选外部角色）                      | 申请                   | `pairingReview`         | Owner                                                | `pairing-review`                              |
| 外部角色：新建、改名、范围、配对能力、行为规则     | 外部角色               | `externalRoleChange`    | Owner                                                | `external-role-create/-update`                |
| IM 连接列表（跳到 Bot 的外部身份）                 | IM 连接                | `messagingConnections`  | Owner                                                | `im-connections`、`im-bind`                   |

**只在设置 › 团队里、工作台里没有的**：成员详情表单（分配角色、设备、重置密码、停用、转移、清除、转移 Owner）、共享文件夹、按成员的用量、查看私密内容、审计日志。`usage.view`、`audit.view`、`privateContent.view` 只在 `team-settings.tsx:266-272` 判断。

**两边都有的**：允许 HTTP 登录、Owner 密码（远程「连接」页还有第三处）、添加成员、角色编辑、有效权限。

**只在工作台里的**：内部成员模式开关、邀请有效期、默认角色、角色的 Bot 范围、外部联系人、申请、外部角色。

### 2.5 某个 Bot 的设置（频道设置弹窗）

**环境：这个 Bot 所在的 Host，本机和远程都可以。** 打开远程 Bot 时，`bot-main.tsx:134-149` 换成远程会话的 actions 和设置控制器。Team 相关的行用的是这个会话自己的 `call`（`remote-native-conversation.ts:125-129`）。每个条目在远程下是否都可用，没有逐一核实。

Bot 私聊的设置条目（`channel-sidebar-builtins.tsx:632-776`）如下。别人共享给我的 Bot 只显示前三项（我的昵称、显示 Bot 在别处的动作、使用范围）。

| 设置                                                        | 条目                  | 存储                                                                               | 权限                             | CLI                                                                           |
| ----------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------- |
| 我的昵称                                                    | 我的昵称              | `channelHumanNameSet`                                                              | 本人                             | `channel-human-name-set`                                                      |
| 显示 Bot 在别处的动作、记忆显示                             | 显示 Bot 在别处的动作 | **设备**（客户端偏好）                                                             | 无                               | **缺（#4831）**                                                               |
| 谁可以使用；主动私信、加入频道、知道是谁在说话              | 使用范围              | `botVisibility(Set)`、`botSwitches`                                                | 内部成员模式开启；Host 判定      | `bot-access visibility-set/switches`                                          |
| 允许它主动私信我                                            | 使用范围（非管理者）  | `botProactiveOptOut`                                                               | 任何成员                         | `bot-access proactive-opt-out`                                                |
| 管理 App、管理其他 Bot                                      | 管理权限              | `managementGrantSet`                                                               | `bots.manageGrants`（Host 判定） | `bot-grant`                                                                   |
| 完全访问、访问范围、文件夹授权                              | 工作区授权            | `assignmentAccessSet`、`grantCreate/Revoke`                                        | Host 判定                        | `access-set`、`grant-create`、`grant-revoke`                                  |
| 自动审批模板                                                | 自动审批              | `botApprovalTemplateSet`                                                           | Host 判定                        | `approval-template-set`                                                       |
| 这个 Bot 的提示词                                           | 提示词                | `botPromptSet`                                                                     | Host 判定                        | `bot-prompt-set`                                                              |
| 语音服务、语音识别、音色                                    | 语音                  | `botVoiceSet`、`botAsrSet`                                                         | Host 判定                        | `voice-set`、`voice-asr-set`                                                  |
| 模型方案、预设、子选择                                      | 模型                  | `modelPlan*`、`modelPresetApply`                                                   | Owner 或 `models.use`            | `model-plan-*`、`model-preset-apply`                                          |
| 配装（模式、模板）                                          | 配装                  | `botModeSet`、`botModeTemplateSet`                                                 | Host 判定                        | `bot-mode-set`、`bot-mode-template-set`                                       |
| 各来源的唤醒策略                                            | 唤醒策略              | `botSourcePolicySet/Reset`                                                         | Host 判定                        | `bot-source-policy-set/reset`                                                 |
| 身份、会话、群规则、IM 角色与配对、行为权限、屏蔽、失败通知 | 外部身份              | `messagingIdentity`、`messagingGroupPolicy`、`senderAccess`、`failureAlertsSet` 等 | Host 判定                        | `im-bind`、`messaging-group-policy`、`sender-access`、`failure-alerts-set` 等 |
| 桥接路由、话题跟进、收件方式、汇总                          | 外部连接器            | `channelBridge`、`messaging*`、`messagingThreadPolicy`                             | Host 判定                        | `channel-bridge`、`messaging-*`、`messaging-thread-policy`                    |
| 这个 Bot 能用的应用连接                                     | 应用连接              | `connectorGrantSet`                                                                | Host 判定                        | `connector-grant`、`bot-connectors`                                           |
| 密钥（撤销、私有 MCP）                                      | 密钥                  | `privateAccountRevoke`、`privateMcpServer*`                                        | Host 判定                        | `private-mcp-set/remove`；撤销命令未核实                                      |

群聊频道的设置：

| 设置                               | 存储                                                           | 权限                                     | CLI                                                              |
| ---------------------------------- | -------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------- |
| 我的昵称                           | `channelHumanNameSet`                                          | 本人                                     | `channel-human-name-set`                                         |
| 唤醒策略、外部连接器               | 群唤醒策略、`channelBridge`                                    | Host 判定                                | `group-wake-set`、`channel-bridge`                               |
| 群头像、群名                       | `channelGroupAvatarSet`、`channelRename`                       | 频道管理员                               | `group-avatar-set`（清单还写着 #2090，已过期）、`channel-rename` |
| 谁能找到此频道、频道管理员、权限表 | `channelVisibilitySet`、`channelAdminsSet`、`channelPolicySet` | 频道创建者或管理员、`channels.manageAll` | `channels visibility/admins/policy`                              |
| 解散群聊                           | `channelGroupDelete`                                           | 成员看不到                               | `group-delete`                                                   |

**Bot 级设置放错位置的情况**

- 全局设置里出现了 Bot 级的行：
  - 应用连接页有每个 Bot 的授权行。
  - IM 应用页可以把应用绑定到 Bot（与 Bot 的外部身份重复）。
  - 连接页有「附近电脑与 Bot 协作」，Bot 那边没有对应入口。
  - 提示词页和配装页在全局预设旁列出了每个 Bot 的行。
- 频道的 Bot 设置分散在两处：
  - 「谁能 @ 它」「不回应名单」和频道审批规则只在工作台里，群聊设置里没有。
  - 「谁能找到此频道」「频道管理员」只在群聊设置里，工作台只显示权限表。
- Bot 的「使用范围」只能在 Bot 设置里改，工作台的 Bot 分区只读。

**清单缺口**：`thread-reception-settings`、`sender-block-settings`、`behavior-permission-settings`、`permission-group-settings`、`failure-alert-settings`、`lan-bot-settings`、`wake-policy-entry` 这几个文件的设置行都有命令，但 `cli-ui-inventory.json` 里没有它们的 `setting:` 条目。

### 2.6 清单发现的问题

**环境标错（13 项）**

1. 「界面设置 › Bot 图标」存在 Host，却在「此设备」分组里；所在页的页头还写着「仅这台设备」。
2. 「通用 › 窗口缩放」存在设备，却列在 Host 分组下，页头会把它标成「保存在 <Host>」。
3. 「个人资料 › 主机名称和图标」存在设备，列在 Host 分组下，而且只对本机 Host 出现。远程 Host 的同一功能叫「本应用中的外观」，在另一处。
4. 「聊天」的发送键和 8 项显示偏好只影响这个人的显示，却存在 Host，**所有成员共用一份**。Team 模式下，一个人改了，所有人都变。
5. 「通用」的界面语言和动效、「常用」的固定项，问题同上。
6. 「连接」页大部分是 Profile 范围，但线路偏好存在设备。
7. 远程「连接」页同时有设备项和远程 Host 项。

**Team 权限没有接上**

8. 本机设置靠静态白名单 `MEMBER_SETTINGS_SECTIONS`。只有「模型提供商」（`modelSources.manage`）和「模型配置」（`models.configure`）真正按角色判断。有 `im.bind`、`team.settings`、`bots.manageGrants` 的成员，也打不开对应的分区。
9. 「Bot 运行」只看 `viewer.owner`，Host 侧也没有把 `botModeDefaultSet`、`idleCompactionSet`、`compactionThresholdSet` 放进 `models.configure`。
10. 「团队」页按 `viewer.kind` 分支，Host 侧却允许 `team.settings` 改模式开关和 HTTP 登录。
11. 「个人资料 › Tobs 账号 / 我的上传」对成员显示，但 Host 会拒绝成员的调用。
12. 远程 Host 只区分是不是成员（M2）。读远程 Team 视图时，如果没先调 `isolateTeamIdentity`，会把本机的 viewer 身份覆盖掉。
13. 两处死代码：`ConnectorsSection` 的「仅 Owner」Note，和 `voice-settings.tsx:279` 的成员分支。因为分区已经被白名单隐藏，这两段永远不会显示。

**入口和导航**

14. 只有一台 Host 时，没有环境选择器，也不显示保存位置。选中靠下的分区后，侧栏滚动，分组标题看不见。
15. 从环境面板或 Host 标签打开设置，总是落在「模型」页（`openHost`）。从别处请求一个本机分区时，`localRequest` 会悄悄丢掉已选的远程 Host（`bot-settings.tsx:309-317`）。
16. 「模型提供商 / Bot 运行 / 模型配置」三个入口相邻，名字容易混。
17. HostDetails 在 3 处出现。环境面板菜单和 Host 标签菜单还各有重连、移除（U4）。
18. 角色编辑、添加成员、HTTP 登录、Owner 密码，同时出现在「设置 › 团队」和 Team 工作台里。而成员详情表单、共享文件夹、按成员用量、私密内容和审计只在「设置 › 团队」里。两边各有对方没有的内容。
19. Team 工作台只能管理本机 Host。远程 Team Host 的团队，只能去那台 Host 的浏览器里管。
20. 频道的 Bot 设置分散在两处：谁能 @、不回应名单、审批规则在工作台；可见性和管理员在群聊设置。

**CLI 缺口和清单缺口**

- 没有命令：重置布局（#4832）、伙伴音效和保留数量（#2095）。成员退出登录按豁免处理。
- 有命令，但 `scripts/cli-ui-inventory.json` 没有关联到 UI 行：`release-check/-install/-restart`、`storage-cleanup-*`（该组 `surfaces: []`）、`connect-sign-in`、`voice-settings.tsx` 里的提供商和默认行（`voice` 组只列了 `voice-bot-settings.tsx`）、`overview-usage` 和 `overview-memory`、`appearance-set` 下的主题和风格选择器。
- 清单过期：`group-avatar` 组仍写着 #2090，但 `group-avatar-set` 命令已经存在。
- 搜索索引里有一个过期条目：`appearance.panels` 已不在设置弹窗里渲染。
- 还缺一个按环境列出全部设置的命令。见 §5 的 S10。

---

## 3. 提议的侧栏和信息架构

### 3.1 原则

1. **每个条目只属于一个环境**，在一张描述表（settings catalog）里声明：`id`、图标、标签、`environment: 'device' | 'host' | 'bot'`、读权限、写权限、CLI 命令。侧栏分组、搜索、页头的保存位置、Team 可见性、常用卡片和 `deepseekbot settings-catalog` 都从这张表派生。一个页面里不再混两种环境：做不到的就拆开。
2. **环境段的选择器常驻**：一个 combobox 吸顶在「环境」段的顶部。只有一台 Host 时也显示，最后一项是「连接其他电脑…」。页头的标题旁固定显示「保存到 <Host 名>」芯片（带 Host 符号）。设备段的页头固定显示「仅此设备」。
3. **按目标和频率排序**：先放最常做的（模型、连接、审批、IM），后放少做的（数据、高级、关于）。
4. **Team 模式只显示能改的**：条目的写权限不满足时，整条隐藏。只能读的条目显示只读页，页头写「只读 · 需要 <能力名>」，能力名的解释放进 InfoTip。Owner 通过 Team 工作台的角色编辑决定哪些角色能改什么；设置页不重复做角色编辑。
5. **Bot 自己的设置留在 Bot**：每个 Bot 的「频道设置」页头显示所属 Host；与 Host 默认值同名的页互相链接。

### 3.2 结构图

```
┌ 设置 ───────────────────────────────┐
│ [🔍 搜索设置]                        │
│ ⌂ 常用                               │
│ ── 环境 ──────────────────────────── │
│ [🖥 DoodleBear 的 Mac mini ▾]  ← 常驻 │  选项：本机 Host / 远程 Host… / 连接其他电脑…
│ ⚙︎ 模型              cpu             │  默认模型 · 预设 · 路由组 ｜ 提供商与订阅（标签页）
│ ⛭ Bot 运行           gauge           │  配装 · 上下文压缩 · 并发
│ 🛡 自动审批           shield-check    │
│ 📄 提示词             file-text       │
│ 🔊 语音               audio-lines     │
│ 💬 IM 与协作          message-square-share │  IM 应用 · 外部平台默认 · 自动入群 · 跳数上限
│ 🔌 应用连接           cable           │
│ 🖥 电脑与浏览器       monitor         │
│ 🔗 连接与设备         plug            │  连接方式 · 已配对设备 · 电脑之间 · 附近 Bot · 线路（本 Host 视角）
│ 👥 团队               users           │  状态摘要 + 「在 Team 工作台中管理」
│ 📊 用量               gauge→bar-chart │  Token 用量 · Memory 活动
│ 🗄 数据与存储         hard-drive      │  存储空间 · 备份 · 使用统计 · 清除数据
│ 👤 我在这台 Host      user            │  头像 · 名字 · Tobs 账号 · 我的上传
│ ⚙︎ 高级               sliders-horizontal │
│ ⓘ 关于                info            │
│ ── 此设备 ────────────────────────── │
│ 🎨 外观               palette         │  主题 · 壁纸 · 面板 · 布局 · Bot 图标* · 窗口缩放
│ 💬 聊天显示           message-square  │  发送键 · 显示 · Session 详情 · 语言* · 动效*（*见 D1）
│ 🔔 通知               bell            │  桌面通知 + 每台远程 Host 的通知
│ 🏷 环境外观           paintbrush      │  每台 Host 在本设备上的名称和图标（合并两处）
│ ⌨ 键盘快捷键          keyboard        │
│ 🤖 窗口伙伴           bot             │
└──────────────────────────────────────┘
```

「环境」段对本机 Host 和远程 Host 显示同一份列表、同一套组件。不同的只有一点：`call` 来自本机 bridge 还是所选 Host 的 `HostClient`。远程 bridge 暂时不支持的条目，在远程视图里隐藏，并在 S6 中逐项补上。

### 3.3 Team 模式可见性（本机和远程用同一张表）

| 条目          | 读                                 | 写                                                                          | 需要 Host 侧改动                                                        |
| ------------- | ---------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 模型          | `models.use`                       | 默认、预设、路由组：`models.configure`；提供商与订阅：`modelSources.manage` | 无                                                                      |
| Bot 运行      | `models.configure`                 | `models.configure`                                                          | 把 `botModeDefaultSet`、模板、压缩方法、并发字段加入 `models.configure` |
| 自动审批      | 成员可读模板                       | Owner（审批员模型以后有自己的权限，Vain 2026-11-30）                        | 无                                                                      |
| 提示词        | 成员可读                           | Owner                                                                       | 无                                                                      |
| 语音          | 成员可读提供商                     | 提供商：`modelSources.manage`；默认：`models.configure`                     | 两组方法都要加                                                          |
| IM 与协作     | `im.bind`                          | 绑定：`im.bind`；应用、外部默认、协作字段：`team.settings`                  | `messagingDefaultsSet` 和两个协作字段加入 `team.settings`               |
| 应用连接      | Owner                              | Owner；Bot 授权：`bots.manageGrants`                                        | 无（授权部分以后再做）                                                  |
| 电脑与浏览器  | Owner                              | Owner                                                                       | 无                                                                      |
| 连接与设备    | Owner                              | Owner                                                                       | 无                                                                      |
| 团队          | 所有成员（本人视图）               | 跳到工作台，按 `members.manage`、`roles.manage`、`team.settings`            | 无                                                                      |
| 用量          | `usage.view`（本人用量：所有成员） | 无写操作                                                                    | 核实 `overviewMemory` 对成员的范围                                      |
| 数据与存储    | Owner                              | Owner                                                                       | 无                                                                      |
| 我在这台 Host | 本人                               | 本人；Tobs 账号和上传：Owner                                                | 无（只是 UI 侧隐藏 Tobs 账号）                                          |
| 高级、关于    | Owner                              | Owner                                                                       | 无                                                                      |
| 此设备各项    | 所有人                             | 所有人                                                                      | 无                                                                      |

还要核实：DSH `configForms` 写入 `botharness-client.*` 时，Host 是否拦截成员（§2 标了未核实）。如果不拦，任何成员都能改共享的 Host 设置。S3 先核实，必要时补上拦截。

### 3.4 前后对照（每个条目）

| 今天（分组 › 条目）                   | 之后（段 › 条目）                                                       | 说明                                                             |
| ------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 常用                                  | 常用                                                                    | 不变；卡片 id 继续走 `PIN_ALIASES`                               |
| 此设备 › 界面设置                     | 此设备 › 外观                                                           | 新增窗口缩放；Bot 图标随 D1 移到此设备 › 外观                    |
| 此设备 › 通知                         | 此设备 › 通知                                                           | 合入远程 Host 的通知（今天在远程视图里）                         |
| 此设备 › 键盘快捷键                   | 此设备 › 键盘快捷键                                                     | 不变                                                             |
| 此设备 › 窗口伙伴                     | 此设备 › 窗口伙伴                                                       | 不变                                                             |
| Host › 个人资料（含主机名称和图标）   | 环境 › 我在这台 Host；主机外观 → 此设备 › 环境外观                      | 拆开设备项                                                       |
| Host › 通用（语言、缩放、动效、教程） | 缩放 → 此设备 › 外观；语言和动效 → 此设备 › 聊天显示（D1）；教程 → 关于 | 「通用」条目取消                                                 |
| Host › 模型提供商                     | 环境 › 模型（「提供商与订阅」标签页）                                   | 合并（D3）                                                       |
| Host › Bot 运行                       | 环境 › Bot 运行                                                         | 位置不变；权限改为 `models.configure`                            |
| Host › 模型配置                       | 环境 › 模型                                                             | 合并（D3）                                                       |
| Host › 自动审批                       | 环境 › 自动审批                                                         | 不变                                                             |
| Host › 提示词                         | 环境 › 提示词                                                           | 不变                                                             |
| Host › 语音                           | 环境 › 语音                                                             | 不变                                                             |
| Host › 应用连接                       | 环境 › 应用连接                                                         | 不变                                                             |
| Host › 聊天                           | 显示项 → 此设备 › 聊天显示（D1）；协作 → 环境 › IM 与协作               | 按环境拆开                                                       |
| Host › IM 应用                        | 环境 › IM 与协作                                                        | 合入外部默认和协作                                               |
| Host › 电脑与浏览器                   | 环境 › 电脑与浏览器                                                     | 不变                                                             |
| Host › 团队                           | 环境 › 团队                                                             | 内容先搬进工作台（S5a），再只留状态摘要和跳转（U1，D4）          |
| Host › 连接（id `devices`）           | 环境 › 连接与设备                                                       | 图标改为 plug；收拢 HostDetails（U4）                            |
| Host › 数据与隐私                     | 环境 › 数据与存储                                                       | 改名                                                             |
| Host › 高级                           | 环境 › 高级                                                             | 不变                                                             |
| Host › 关于                           | 环境 › 关于                                                             | 新增教程入口                                                     |
| 远程 › 模型                           | 环境(远程) › 模型                                                       | 同一组件                                                         |
| 远程 › 自动审批、提示词、语音         | 环境(远程) › 同名条目                                                   | 同一组件                                                         |
| 远程 › 聊天                           | 环境(远程) › IM 与协作；名字 → 我在这台 Host                            | 同本机                                                           |
| 远程 › 本应用中的外观                 | 此设备 › 环境外观                                                       | 是设备项，不该跟着环境切换                                       |
| 远程 › 通知                           | 此设备 › 通知                                                           | 同上                                                             |
| 远程 › 用量                           | 环境(远程) › 用量                                                       | 本机也新增这个条目                                               |
| 远程 › 存储空间                       | 环境(远程) › 数据与存储                                                 | 同本机                                                           |
| 远程 › 连接                           | 环境(远程) › 连接与设备                                                 | 「从此浏览器移除」「线路偏好」放在同页的「本设备」小节，并标出来 |
| 右上角环境切换器                      | 环境段顶部常驻选择器                                                    | 只有一台 Host 时也显示（D2）                                     |

---

## 4. 主要任务的用户流程

每个流程写出：从哪里进、选环境、到达、确认。「步数」是点击次数。

**F1 给另一台 Host 换默认模型（最常见）**

1. 侧栏（或 Host 标签）→ 设置。弹窗记得上次的环境和条目；第一次打开时落在「常用」。
2. 环境选择器 → 选「工作站」。条目保持在「模型」：切换环境时，留在同名条目，不跳回首页。
3. 「默认模型」→ 选模型 → 立即保存。行内显示保存中和已保存；页头芯片写「保存到 工作站」。
4. 如果远程 Host 离线：页内显示 Note，并带「重连」按钮（U2），不是整页红字。

共 3 步。今天如果当前在「此设备」的条目上，切换后要多点一次，而且从环境面板进入时总是落在模型页。

**F2 连接手机或另一台电脑**

1. 常用 →「连接手机」卡片，或环境选择器 →「连接其他电脑…」。
2. 进入连接与设备的分步流程（已有的 stepper）。每一步都有「复制给 Bot 的提示词」。
3. 完成后，新电脑出现在环境选择器里，并自动选中它。

**F3 Team 成员在远程 Team Host 上改模型预设**

1. 设置 → 环境选择器 → 选「公司 Host」。
2. 弹窗用 `loadTeamMode`（先 `isolateTeamIdentity`）读到成员的权限 `models.use`、`models.configure`，侧栏只显示：模型、Bot 运行、用量（本人）、我在这台 Host，以及此设备的各项。
3. 模型 → 预设 → 编辑 → 保存。Host 侧用同一个能力检查。
4. 没有 `models.configure` 的成员，「模型」页只读，页头写「只读 · 需要 模型配置」，InfoTip 说明找谁开通。

**F4 接入 IM 并设外部默认行为**

1. 设置 → 环境 → IM 与协作 → 新建应用（向导）→ 绑定 Bot。
2. 同页设「外部平台默认」：触发条件、阈值、新对话。
3. 「谁能和 Bot 说话」放在 Team 工作台 → 外部角色。IM 与协作页的空状态和页尾，给出一个跳转按钮。
4. CLI：`im-app-add`、`im-bind`、`messaging-defaults-set`，都带 `--host`。

**F5 改自己的显示偏好（主题、发送键）**

1. 设置 → 此设备 → 外观，或聊天显示 → 改。页头写「仅此设备」，不受当前环境影响。
2. 切换环境不影响这些项，在别的设备上也不会被改。
3. CLI：`client-preferences-set --client-id <id>`、`appearance-set`。

---

## 5. 实现切片

先后顺序：S1 → S2 → S3（M2）→ S4（M4）→ S5a → S5 → S6 → S7 → S8（U3、U4）→ S9 → S10 → S11。S5a、S5 依赖 D3 和 D4，S7 依赖 D1，S11 依赖 D6。每一片都是可以单独合入的完整垂直路径，自带测试、CLI 和文档。可见的改动都带 `verify-deepseekbot` 截图。

**S1 设置描述表（settings catalog）**

- 内容：新增一个模块，每个条目声明 `id`、图标、标签键、`environment`、`read`、`write` 和 CLI 命令列表。`DEVICE_SETTINGS_SECTIONS`、`SECTION_ICONS`、`REMOTE_SECTION_ICONS`、`CLIENT_SETTINGS_INDEX` 的分组部分、页头的保存位置提示，都改为从这张表读。
- 先修三个错标：窗口缩放移到此设备；Host 外观移到此设备 › 环境外观（合并两处）；Bot 图标先从「仅这台设备」页面挪走，再按 D1 在 S7 中改存此设备。
- 验收：
  - 测试遍历所有注册的分区，没有描述的条目让测试失败。
  - `environment: 'device'` 的条目组件里不出现 bridge `call`（静态检查，或渲染时注入一个调用即失败的 `call`）。
  - 截图里每个页头的保存位置都和表一致。
  - 在 `docs/decisions/desktop-ui.md` 记一条 ADR。

**S2 常驻环境选择器（U1、U2）**

- 内容：选择器移到环境段顶部，并吸顶。只有一台 Host 时也显示，最后一项是「连接其他电脑…」。切换环境时保留同名条目。`openHost` 带上目标条目，环境面板和 Host 标签进入时不再强制落在模型页。去掉 `localRequest` 悄悄丢掉远程 Host 的分支：请求一个本机条目时，明确切回本机，并更新选择器。
- 离线 Note 加「重连」按钮，复用环境面板的重连动作。
- 验收：
  - 单 Host 截图里有选择器，菜单里有「连接其他电脑…」。
  - 在远程 Host 的「自动审批」上切换到本机，仍停在「自动审批」。
  - 从环境面板打开远程设置，落在上次的条目。
  - 离线时显示「重连」，点了以后恢复内容。
  - 侧栏滚到底，选择器仍然可见。

**S2 的移动端后续（Mobile follow-ups，单独排期）**

手机的设置页已经有自己的环境行（`settings-environment`），选中的环境会显示在设置首页。S2 在 Web 和桌面端做的两件事，手机上还没有：

- 环境行的选择器里加「连接其他电脑」：放在最后一项，直接进入已有的连接流程。iOS 用 pull-down menu，Android 用 exposed dropdown menu，与现有的环境选择器一致。
- 切换 Host 时停在同一页：在某个设置页里切换环境，如果另一台 Host 也有这一页，就留在这一页；没有就回到「模型」。对应关系读同一份 `settings-catalog`（`twin`、`sectionForHost`），不在手机端另写一份。
- 验收：iOS 和 Android 各录一段从「自动审批」切到另一台 Host、仍停在「自动审批」的操作；从环境行进入「连接其他电脑」并回到设置。按 [device QA](../agents/device-qa.md) 排队，在模拟器和真机上分别记录。

**S3 Team 可见性跟随权限（M2）**

- 内容：
  - 删除 `MEMBER_SETTINGS_SECTIONS` 和 `MEMBER_REMOTE_SECTIONS`。可见性改为从描述表的 `read`、`write` 和所选环境的 viewer 计算。
  - 远程环境的 viewer 来自 `loadTeamMode(remoteHostSettings(client).call)`，先调 `isolateTeamIdentity`，避免覆盖本机身份。
  - Host 侧按 §3.3 对齐：把 Bot 运行的方法加入 `models.configure`（审批员模型保持只有 Owner，以后单独给权限）；把外部平台默认和两个协作字段加入 `team.settings`。核实成员写 `configForms` 时是否被拦截，没拦就补上。
  - 删除两处死代码。
- 验收：
  - 在 fast-check 的 `*.property.test.ts` 里断言：对任意角色组合，侧栏可见集合 ⊆ Host 实际允许的方法集合（UI 显示的写操作，Host 都接受）。
  - 本机和远程用同一组用例。
  - 跑 Team mode head-bound security suite。
  - 两个成员角色的截图：只有 `models.configure` 的、有 `im.bind` 的。
  - 在远程设置里打开过 Team 视图后，本机 `useTeamMember()` 不变。

**S4 拆分 `remote-hosts.ts`（M4）**

- 内容：纯重构，不改行为。这个文件 956 行，被 38 个源文件和 37 个测试文件引用。保留约 250 行的门面（接口、组合、subscribe/select/open、单例），其余移到 `features/environments/` 下：
  - `remote-host-saved.ts`：读取已保存的 Host 和自动选择（183-238 行）
  - `remote-host-entries.ts`：条目注册、启停、凭据保存、跨标签同步、custody 重新封存（383-583 行）
  - `remote-host-relationships.ts`：对账、退役、学习线路、E6 enrollment（274-353 行和 617-824 行）
  - `remote-host-removal.ts`：forget 和 remove（517-524 行和 857-888 行）
- 验收：
  - 外部 import 路径不变（门面重新导出）。
  - `pnpm test:changed` 全绿（经 `heavy`）。
  - `file-length` 守卫通过。
  - 没有用户可见的变化，所以不需要截图。H3（凭据存在 localStorage）不在这一片里处理。

**S5a 团队管理搬进 Team 工作台（U1 的前置）**

- 内容：把只在「设置 › 团队」里的成员详情表单（分配角色、设备、重置密码、停用、转移、清除、转移 Owner）、共享文件夹、按成员用量、查看私密内容和审计，搬进工作台。工作台侧栏增加「监督」组（用量、审计、私密内容），按 `usage.view`、`audit.view`、`privateContent.view` 显示。工作台里 Bot 和频道两个分区，改为只对有相应管理能力的人显示。
- 验收：
  - 设置 › 团队原有的每个动作，在工作台里都有对应入口（逐项对照表放进 PR）。
  - 三种能力各给一个角色，截图核对侧栏。
  - 对应的 CLI 命令（`members …`、`spaces …`、`usage members`、`audit …`、`private open`）不变。
  - 本片只新增，不删除。删除设置里的重复内容放在 S5。

**S5 重排侧栏和合并条目**

- 内容：按 §3.2 改标签、图标和顺序。合并「模型提供商 + 模型配置」为「模型」（D3）。「IM 应用」加上外部默认和协作，改名「IM 与协作」。「数据与隐私」改名「数据与存储」。本机新增「用量」。取消「通用」。「团队」只留摘要和跳转（D4）。`PIN_ALIASES` 和搜索别名一起迁移，旧的 id 继续能用。
- 验收：
  - 旧深链接（`openBotSettings('model-providers')` 等）落到新条目的对应标签页。
  - 用户已固定的旧卡片仍然显示。
  - 搜索旧名字能找到新条目。
  - 中英文截图。
  - 更新 `GLOSSARY` 里的设置分区词条。

**S6 远程 Host 功能对齐**

- 内容：在远程视图里补上 bridge 已经支持的条目：模型的提供商与订阅、Bot 运行、IM 与协作、团队摘要、我在这台 Host、高级。都用本机同一个组件，只换 `call`。密钥和登录码按 `client.secretInputAllowed()` 开放，规则与私密输入卡片相同；不允许时不显示输入框，并说明原因。
- 验收：
  - 两台隔离 Host 配对，每个新条目都截一张远程的图。
  - 每个条目都用 `--host --token-file` 的 CLI 读回，结果和 UI 一致。
  - 在 `docs/bot-cli.md` 的远程设置段落里列出新增命令。

**S7 个人显示偏好离开共享 Host 存储（依赖 D1）**

- 内容：
  - 发送键、5 项显示、3 项 Session 详情、逐字显示，以及（按 D1）语言、动效、Bot 图标和常用固定项，改存到本设备的 client-preferences。这套机制已有 `client-preferences-get/set --client-id`（#4831）。
  - 第一次读取时，把 Host 上的旧值复制过来，只做一次。
  - Host 上的旧字段保留为只读，过一个版本后删除，按 schema migration 规则处理。
  - 「此设备 › 键盘快捷键」今天要读 Host 上的 `botharness-client.sendKey`，在快捷键列表里显示发送键（只读）。S1 的 `settings-catalog.test.ts` 为它在 `HOST_READS_UNTIL_DEVICE_PREFS` 里留了一个例外。发送键改存此设备后，删除这个例外。
- 验收：
  - 两个浏览器分别改发送键，互不影响。
  - `settings-catalog.test.ts` 里不再有 Shortcuts 例外：所有此设备分区都拿不到 Host 读写入口。
  - 升级后，第一次打开保留原来的值。
  - `client-preferences-get` 能读回。
  - 「聊天」页不再出现在环境段。
  - 记一条 ADR，修订 ADR-0028 一带的设置所有权说明。

**S8 长说明改为 InfoTip，收拢连接入口（U3、U4）**

- 内容：
  - U3：把长说明改成 `SettingsRow info=`。范围包括 `defaults.lead`、`prompts.description`、`autoApproval.*.description`、`connections.hosts.*`、`remoteHosts.notifications.hint`、`connections.remote.signOutScope`、`humanName.description`，以及默认配装的说明。`SettingsSection` 增加 `info` 槽。
  - U4：HostDetails 只保留在「连接与设备」里。环境面板菜单和 Host 标签菜单的「移除」「退出 Connect」改为打开这一页的对应行，不再各自实现。
- 验收：
  - 页面里没有超过两行的 description（UI 规则 11 的检查扩展到这一点）。
  - `HostDetails` 只有一处渲染（测试断言）。
  - 从三个入口移除 Host 都走同一个 `remoteHosts.remove()`。
  - 大字号截图里 InfoTip 可以读到。

**S9 Bot 设置和 Host 默认值互相链接**

- 内容：
  - Bot 设置弹窗的页头，在 Bot 名下显示所属 Host（`TargetName`）。
  - 自动审批、提示词、语音、应用连接、配装这几页，加一行「全局默认：<值> · 在设置中修改」，点了以后打开设置，选中那台 Host 和对应条目。
  - Host 级页面列出「单独设置的 Bot：N 个」，点开是 Bot 列表。
- 验收：
  - 远程 Bot 的设置打开的是远程 Host 的全局页，不会回落到本机。
  - 读回值和 `bot-prompt`、`approval-template list --bot` 一致。

**S10 CLI：按环境列出设置，补齐缺口**

- 内容：
  - 新命令 `deepseekbot settings-catalog [--host … --token-file …] [--client-id …] [--as <member>]`。它输出描述表里的每一项：环境、当前值的读取命令、写入命令、这个身份能不能改。
  - 补上缺失的命令：重置布局（#4832）、伙伴音效和保留数量（#2095）。
  - 把 §2.4–§2.6 列出的清单关联补进 `scripts/cli-ui-inventory.json`（release、storage-cleanup、connect-sign-in、voice-settings、overview、外部身份的 7 个文件），并更新已过期的 `group-avatar` 条目。
  - 「显示 Bot 在别处的动作」的设备偏好命令随 #4831 一起补上。
- 验收：
  - `scripts/check-cli-parity.mjs` 增加一条检查：描述表里的每个条目都有命令或跟踪 issue。
  - `settings-catalog --as` 的结果和 S3 的 UI 可见集合一致（共享同一个计算函数，测试比较两边的输出）。
  - 更新 `docs/bot-cli.md` 和 `docs/bot-cli.zh.md`。

**S11 Team 工作台管理远程 Team Host（依赖 D6）**

- 内容：`TeamWorkbench` 和各分区改为接收注入的 `call` 和 viewer，与 S6 同一个模式。工作台顶部也放环境选择器，和设置里的选择器共用一个「当前环境」状态。
- 验收：
  - 两台隔离 Host，用 Owner 身份在远程 Host 上邀请成员、改角色，然后用 `--host` 的 `members`、`roles` 读回。
  - 用远程 Host 的成员身份打开时，侧栏与远程 viewer 的权限一致。
  - 跑 Team mode security suite。

**没有 CLI 的设置**（本文写作时）

| 设置                                        | 状态                                        |
| ------------------------------------------- | ------------------------------------------- |
| 重置布局                                    | 缺，#4832，S10                              |
| 伙伴音效、每个伙伴保留数量                  | 缺，#2095，S10                              |
| 成员浏览器退出登录                          | 豁免（只结束一个浏览器的 cookie，不是设置） |
| 显示 Bot 在别处的动作、记忆显示（Bot 设置） | 缺，#4831，S10                              |

---

## 6. 决定（Vain，2026-11-30，全部按推荐）

下表六项都已决定，结论见「决定」一列。各切片按这些结论实施。

| #   | 问题                                                                                                                          | 决定（按推荐）                                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| D1  | 发送键、显示项、语言、动效、Bot 图标、常用固定项，今天存在 Host、所有人共用。改存到「此设备」，还是「这台 Host 上的这个人」？ | **此设备**。已有 client-preferences 和 CLI，跟 #4198「设备本地单独成段」的目标一致；每台设备各设一次的代价小。 |
| D2  | 环境选择器放在哪里：环境段顶部吸顶，还是保留右上角？                                                                          | **环境段顶部**。它直接标出下面这些条目属于哪台 Host；右上角离侧栏远，而且单 Host 时不显示。                    |
| D3  | 「模型提供商」和「模型配置」合并成「模型」（标签页）吗？                                                                      | **合并**。三个模型入口是今天最混乱的地方；提供商仍按 `modelSources.manage` 单独控制可见。                      |
| D4  | 「设置 › 团队」最终只留状态摘要和跳转，所有团队管理（成员详情、共享文件夹、用量、私密内容、审计）都搬进 Team 工作台吗？       | **是**，按 #5483「一个工作台」的方向。先搬（S5a），再删设置里的重复，避免中间有功能找不到。                    |
| D5  | 成员不能改的条目：隐藏，还是禁用并写原因？                                                                                    | **不能读的隐藏，能读不能写的显示只读**。这符合 #4198 的「只显示能改的」，也不让成员找不到自己能看的信息。      |
| D6  | Team 工作台要能管理远程 Team Host 吗（今天只能管本机）？                                                                      | **要，但排在 S6 之后单独做**：工作台组件换成可注入的 `call`，与设置的远程化同一个模式。                        |

---

## 附：方法和来源

- 清单按代码整理：`client-settings-registration.ts`、`bot-settings.tsx`、`bot-settings-sections.tsx`、`settings-environment.tsx`、`remote-settings-rows.ts`、`member-settings.ts`、`team-bridge.ts`、`team-state.ts`、`packages/core/src/team/member-methods.ts`、`packages/core/src/features/team/bridge-access.ts`、`packages/core/src/team-policy/permissions.ts`、`team-workbench/*`、`channel-*-settings.tsx`、`remote-hosts.ts`、`scripts/cli-ui-inventory.json`。
- 标「未核实」的条目，本次没有在代码里确认，交给对应切片先核实。
- 截图只在本地，没有上传，也没有提交。
