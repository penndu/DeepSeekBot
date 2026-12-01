# 团队模式：一台 Host，多位 Host Member

这份设计记录包含 Human 于 2026-11-13 确认的 Q1–Q35 及后续交付修订。[Team mode 决策](../decisions/team-mode.md#adr-0336)说明当前 Host 实现和验证方式。[环境面板设计](environment-panel.zh.md)涵盖一个 Human 使用多台 Host 的场景。[English](team-mode.md)。

## 为什么

一台 Tobs Host（办公电脑或 VPS）可以被同事远程使用，每人都是独立的 Host Member：拥有自己的私有 Bot，在公开 Channel 与其他 Human 和 Bot 协作，让共享 Bot 沉淀团队上下文。小团队在自己掌控的机器上获得基础 IM（消息、文件）和"Bot 同事"；同一台 Host 可做权限隔离，共享 AI 算力与知识库。

## 决定摘要

- **模型**：数据结构始终多成员，`local-human` 即 Host Owner；团队模式只是策略开关。关闭时停用其他成员，保留数据。
- **身份**：Host 是身份权威，身份与凭据分离；首个凭据类型为本地用户名密码（argon2id），以后可接 OIDC，不做跨 Host 目录同步。设备凭据 = 设备 × Host × Human ID。
- **访问**：本机 Desktop、loopback 与 CLI 以 Owner 身份进入（可选要求密码）；内网浏览器无需安装即可登录；非本机密码登录必须走 HTTPS 或加密网关；API Gateway 对成员默认拒绝 DSH 原生接口。邀请链接或二维码含 Host 指纹，初始密码线下转交，首次登录强制改密。
- **权限**：Owner 唯一；其余为"角色 → 固定权限目录"（内置 Admin、Member）。角色策略复用 Behavior permission item（Allow/Deny，Deny 优先），只是指引，不是访问控制。Owner 可查看私有内容，每次都会审计并告知成员。
- **受众包含**：Bot 可见性 `private`/`roles`/`shared`；Channel 可见性 `public`/`roles`/`private`，并有飞书式群管理；新增 Human–Human DM；Workspace 分个人根目录和共享根目录，拒绝落在他人根目录、任何 Memory 仓库或 Host 数据目录之内或之上的授权；Bot–Bot DM 仅参与 Bot 的 Owner 和经审计的私有内容查看者可读。
- **审批**：卡片留在原处，对非审批人遮罩；无人可批时转入 Bot Owner 的 Activity。不透明工具需持有不透明工具权限（默认 Owner/Admin）才能审批，dangerous preset 仅 Owner 可开。
- **按人拆分**：Activity、已读、推送按 Human ID；每个成员有自己的私有 Tob；用量按人与 Bot 计量；角色可限制可用模型。
- **离职**：停用 → 移交 → 单独确认后永久删除。
- **Host Relationship** 在团队模式下仅授权 Owner 的 Client。

## 执行隔离（2026-11-14 修订）

[调研](../research/2026-11-14-team-mode-execution-isolation.md)发现，DSH 自带的沙箱只限制写，不限制读和网络。按 ADR-0205，`workspace-write` 下成员 Bot 的 Shell 不弹审批，所以它能读到其他 Bot 的 Memory、数据库、凭据和其他空间。DSH 只提供本机执行后端；DSH 里也没有单一的 "Execution World Provider"，`ctx.sandbox`、`ctx.fs`、`ctx.subprocess` 和 `ctx.shell` 是各自可以替换的提供者。

敲定的范围：

- M12 之前，Team mode 以轻量**试用**形态开放：只显示一句告知"成员的 Bot 技术上能读到这台 Host 上其他 Bot 的数据"，不对 Shell 做逐次审批；成员 Bot 不能升级，也不能用 `danger-full-access`（M5）。
- **M12**：Linux 执行隔离。BotHarness 包装 `ctx.sandbox.confine`，而不是设置 `runnerCommand`，因为只有 `confine` 能拿到调用方的 `sessionId`。成员 Bot 的命令运行在 bwrap 里：隐藏 `DSH_HOME`、Host 用户主目录、`/home`、`/root`、`/run`、`/mnt`、`/media`、`/srv`、其他 Bot 的 Memory 和这个 Session 之外的所有 Workspace，再只挂回 Session 有权访问的目录（`sessionRoots`，与 `currentRoots(session, kind)` 同一套计算），以及 Bot Memory 旁边的私有 `HOME`。Shell 能触达什么，由一个与平台无关的 module——Shell reach policy（`execution/shell-reach.ts`）——根据 Host 输入（环境变量、Node 路径、主目录和文件系统查询）统一推导：它返回要隐藏的根（含 `/tmp`）、要挂回的工具路径、命令最终的环境变量和网络档位。工具路径是 `PATH` 与 `NODE_PATH` 各项的真实目录，加上 `PATH` 目录里每个单文件链接的目标文件，但绝不落在 Host 数据、Host 主目录或其他空间之内或之上。`PATH` 和 `NODE_PATH` 改写成这些真实路径；其他指向被隐藏根的继承变量（SSH agent socket、`XDG_RUNTIME_DIR`、D-Bus 地址等）一律删除，看起来像密钥的变量也会移除。目前唯一的 adapter 是 bwrap（`execution/linux-confinement.ts`），负责把 policy 渲染成参数；macOS 与 Windows 的 adapter 见 #5314。用户和网络命名空间配合 slirp4netns 与 nftables：允许公网和 DNS，拒绝 Host 本机、链路本地、RFC1918、`100.64.0.0/10` 和组播地址。Team mode 开启时，没有调用方 Session 的命令一律拒绝；归属已知但 Bot 或目录解析不到的 Session 也拒绝，绝不放宽。只有探测到 bwrap 和网络命名空间都可用时 `isolation` 才变为 `enforced`；否则继续显示试用告知，Owner 的 `team-mode status` 会在 `confinement.missing` 里列出缺少的组件。机密放在 Host 上，所以结束试用之前必须完成 M12。订阅引擎进程不在这层隔离内：它们以运行 Host 的账号的权限运行，能读取和改动其他成员的数据，也能读取订阅账号的登录信息。在强制隔离的 Host 上，除非 Owner 打开 Host 开关，成员的 Bot 不能使用订阅引擎；隔离状态、角色授权和引擎选择都会写明这一点。
- 账号空间（`spaces/<humanId>`）和按受众划分的共享空间（如 `shared/team`、`shared/finance`）；每个空间里，Bot 的 Memory（`bots/<slug>/memory`）和可以授权的 `files/` 目录分开存放。
- 不在范围内：账号配额，macOS 和 Windows 的隔离（macOS 上的 Team Host 一直显示试用告知），部署检查脚本，microVM，每个成员一个 OS 用户或容器。高敏感数据建议放在单独的 Host 上。

## 交付切片

M0 去硬编码 → **M1 首个端到端 tracer**（开启团队模式、创建成员、内网 HTTPS 登录、加入公开 Channel 互发消息、CLI）→ M2 私有 Bot、Tob 与 Activity（M11 之前 Owner 不能查看成员私有内容）→ M3 角色与成员管理 → M4 Channel 可见性与 Human DM → M5 审批 → M6 Workspace → M7 Bot 可见性与角色策略 → M8 移动端 → M9 密码与离职 → M10 用量 → M11 审计 → M12 Linux 执行隔离（结束试用告知）。依赖关系见[英文版](team-mode.md#delivery)。M1 完成后先取得 Human 反馈，再扩展。

## 自动加入 Channel（#4222）

没有浏览和加入这一步。每个活跃的人自动成为所有公开 Channel 以及其角色可见的角色 Channel 的成员。Host 在授予访问的同一事务里写入这些 `role` 成员关系：创建或恢复成员、修改其角色、删除角色（回落到 `member`）、移交 Owner、重新开启团队模式，以及把 Channel 设为公开或角色可见。同样这些事务会结束已失去访问的 `role` 成员关系；把 Channel 设为私有会结束它的全部 `role` 成员关系，因此它立刻从列表消失，已打开的 Channel 也立即失去读取权限。姓名邀请（`invited`）不变。成员不能退出自动加入的 Channel，只能静音或隐藏。`channel-auto-join` 迁移对已有 Host 按同一规则执行一次。`browsableChannels`、`channelJoin`、`publicChannels`、`publicChannelJoin` 方法，`channels browse`、`channels join`、`channels browse-public`、`channels join-public` CLI 以及“浏览频道”对话框均已移除。

## M14 运行时：邀请与成员访问依据

规格 #4137 在 2026-11-15 的修订取代上文旧的 Bot 受众包含限制：邀请 Human 不因 Channel 里有 Bot 而拒绝；Bot 继承其 principal 访问的实现由 M7 单独交付。

`channel_human_members.membership_basis` 按 Channel/Human 保存访问依据。自动加入（见下文）记为 `role`；按姓名通过 `channelHumanAdd` 添加记为 `invited`，也可将已有角色加入提升为姓名邀请。角色变化不会降低有效邀请。无论 private、roles 或 public，可添加成员的人都能直接授予访问，不比较被邀请者的角色或 Host 权限高低。撤销角色后，不再符合任何允许角色的 `role` 成员在同一事务中退出，流立即关闭，列表和搜索不再显示；恢复角色会自动重新加入。可见性变更、删除角色和移交 Owner 时的角色重置沿用此规则。姓名邀请一直有效，直到离开或被移除；`channelHumanRemove` 在私有 Channel 中移出某人并记录 `removed_at`：在有移出权限的人再次邀请之前，任何自动规则都不会恢复此人，其 Bot 在同一事务中离开该 Channel；创建 Channel 和显式移交所有权也授予姓名访问，移交不自动删除原所有者仍有效的姓名成员关系。

应用定义的 Host 方法从受信任的显式 `HumanContext` 取得调用者。`channelHumanAdd { channelId, humanId }` 接受 Human ID 或用户名，返回 `null`。`channelMemberCandidates { channelId, query?: string }` 按显示名和 Human ID 排序，最多返回 100 条 `{ humanId, displayName, username: string | null }`；搜索默认为空，最多 200 字符，匹配显示名和用户名，排除非活跃者与现有成员。两者允许 Host Owner、`channels.manageAll`、已加入的 Channel owner/admin，或 `addMembers: 'everyone'` 时已加入的普通成员。缺权返回 `permission-required`，带 `details.permission: 'addMembers'`；未知或非群组 Channel 返回 `channel-not-found`，未知或非活跃目标返回 `member-not-found`，无效输入返回 `invalid-input`。

追加的具名迁移为 `channel-membership-basis`（位于 `migration-ledger` 之后）。历史记录无法区分邀请来源，因此 roles 群组的普通成员归为 `role`，已不符合角色的记录标记退出；Host Owner、Channel owner/admin、DM 与 public/private 群组旧成员归为 `invited`。这样保留原角色撤销边界及所有 Owner 数据，但无法还原旧角色群组里哪些普通成员曾按姓名邀请；重新按姓名添加即可建立持久邀请。Channel、消息、已读位置与成员历史不会删除，重启保留分类。

列表、流、搜索和未读统一使用既有 SQL 受众检查。邀请沿用成员变更日志；角色撤销刷新流并使列表游标失效。没有新增缓存、计时器、轮询、依赖或 Bot 执行路径。依据检查使用成员主键，按 Human 查询角色成员使用部分索引。回归守卫保持受众/浏览单次数据库读取、候选查询读取次数及最多 100 条结果，并验证搜索、列表和流关闭。结构守卫不代表端到端性能提升。

## 共用的授权解析（#5324）

外部 IM 人员和 Host Member 通过同一个函数 [`resolveGrants`](../../packages/core/src/authorization/grants.ts) 计算权限。调用方收集一个主体的全部授权来源，解析器返回已授予、被拒绝和可委派的能力，并保留每个来源用于解释。每个来源带有允许、拒绝、可委派和禁止委派四个列表：允许取并集，任何一处拒绝都优先，委派与能力本身分开计算。可选的目录用来固定顺序并丢弃未知能力。

- 外部 IM：一个平台账号的角色、授权组、管理配对和个人例外都是来源。不同平台的账号是各自独立的主体，不会合并。
- 团队模式：Host Member 的每个 Host Role 是一个只有允许的来源，目录是 Host 权限目录。Owner 仍然直接拥有全部权限，不经过解析。

以后给 Host Member 加更细的 Bot 级权限时，只需在同一次调用里加来源（例如带拒绝的单 Bot 成员例外），不再写第二套合并规则。
