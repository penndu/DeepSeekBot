# BotHarness 产品术语

一个 DeepSeek Harness 插件层，为 LLM Agent 提供持久产品身份：PersonaBot——身份、Git-backed Memory 与执行归属跨越任何 Session、Chat 或 Workspace 的 bot。

## 语言

### 产品命名

**Tobs / 托布**：
原名 DeepSeekBot 的应用产品；英文名为 Tobs，中文名为托布。名称意为 Team of bots，也寓意 Thousands of Bots，与内置 Bot「Tob」区分。
_避免使用_：拖布、Tob（指代产品时）

**BotHarness**：
Tobs 背后的框架；应用采用 Tobs 品牌后，框架仍名为 BotHarness。
_避免使用_：Tobs（指代框架时）

### 产品发布

**Product Release Version**：
电脑端 DeepSeekBot 产品及其同步发布组件共用的唯一发布身份；它与独立版本的 DSH runtime、Provider、工具／Skill 和手机应用不同。
_避免使用_：独立桌面版本、独立 npm 版本、未限定的 Version

**Development Build Identity**：
未发布 DeepSeekBot 构建的身份及源码状态。它不是 Product Release Version，也不证明发布产物已通过资格验证。
_避免使用_：已安装发布版、latest 版本、0.0.0 发布版

### 语音

**Voice Provider**：
Host 配置的语音服务，用于语音合成（TTS）或语音识别（ASR）。每个服务选择一个语音模型，TTS 服务还可以指定默认音色。

**Speech Model**：
供应商用来合成语音或将音频转成文字的模型。

**TTS Voice**：
兼容的语音模型用来朗读的音色。音色可以由供应商内置、由账户使用，或在公开库中共享。

**Speech Catalog**：
供应商可供选择的语音模型和音色。部分公开音色需要先添加到账户才能使用。

**Meeting**：
外部会议平台上的一场会，例如一场 Zoom 或 Google Meet 会议，以会议链接区分。
_避免使用_：通话（通话是 Human 和 Bot 之间的）、会话

**Meeting Attendance**：
一个 Bot 参加一场 Meeting，作为一通远端是会议的通话来运行。状态有等候中、在会、已离开和失败，结束后在 Bot 记忆里留下转写和纪要，不进任何对话。
_避免使用_：会议机器人、会议 Session、录音

### PersonaBot（持久机器人身份）

**Tob**：
每个 Profile 首先创建的内置本地 PersonaBot；名称是 Bot 的倒写，也寓意 Thousands of Bot。它是普通 Bot：Human 可以改名、归档、删除或分享它，其 Soul 与 Memory 可以编辑和迁移。它默认打开 **App 管理授权** 的两个开关，因此由它帮助 Human 配置 App 的其余部分；能管理什么由授权决定，与名字无关（[Tob 决策](docs/decisions/tob.md#app-management-grant)）。
_避免使用_：Home 面板、全局 Orchestrator

**Tob Mode**：
已停用（Tob 决策 §2，#5198）。从 Tob 入口栏打开 Tob DM 的手机入口已由 **Pinned tab** 取代；Tob DM 与其他对话一样，从 Chats 行或 Pinned tab 打开。
_避免使用_：Home、Home 面板、拖布模式、personal agent 模式

**Tob Delegation**：
Tob 委派。Tob 把 Human 的请求交给它判断最合适的同事 PersonaBot：在双方的 Bot-to-Bot DM 中发一条普通消息，再把对方的结果回报到 Human DM。Tob 不先征求 Human 同意，Human 通过每次发送产生的活动提示看到它。委派不带审批权限：同事自己的审批仍交给 Human。
_避免使用_：分发、路由、Assignment（Assignment 是 Bot 自己的 Session，不是另一个 Bot）

**Steward**：
已停用（Tob 决策 §11）。ADR-0365 的单例主管角色已由 **App 管理授权** 取代。
_避免使用_：主管角色、主管转移、Steward Bot、总管

**App management grant**：
App 管理授权。让 Bot 在自己的 Human DM 回合中通过 Human 的 scoped CLI 管理 App 的授权（[Tob decisions §11](docs/decisions/tob.md#app-management-grant)）。分两个开关：「管理 App」（设置、模型、诊断、创建 Bot 等）和「管理其他 Bot」（其他 Bot 的资料与 Memory）。Owner 可以给自己的任意 Bot 打开，可以多个，也可以一个都没有；内置 Tob 默认两个都开。写操作跟随该 Bot 的审批模板。它不等于管理员权限。
_避免使用_：主管、Steward、Admin、管理员

**PersonaBot**：
由 Host 拥有的一等 bot 实体：一种带 Git-backed Memory Repository、跨越 Session、Chat 与 Workspace，并可同时持有多个 Session 的持久身份。它的 Soul 是 Memory 中的 optional 内容，而不是身份本身。
_避免使用_：bot（单独使用）、agent、assistant、robot

**Archived PersonaBot**：
一种 PersonaBot 状态：禁止新的 admission、wake、Session execution 和 external action，同时保留其身份、所有权、历史记录与审计归属。归档时先关闭这些入口，再停止其 Orchestrator、Assignment Session 以及所拥有的 Subagent；只有整个执行树都进入静止状态，归档才算完成。重新激活绝不会自动恢复旧执行。
_避免使用_：deleted bot、paused UI、purged bot

**PersonaBot Deletion**：
由 Human 确认，结束某个 PersonaBot 活跃身份的操作；它保留历史归属及 Memory Repository，除非 Human 显式选择清除记忆。它不同于可恢复的归档，也不同于 Messaging Content Purge。
_避免使用_：archive、hide、automatic Memory purge

**Bot as a Person**：
一项原则：PersonaBot 跨 Session 仍是同一个产品身份，其学习所得的持久连续性来自 Memory Repository，而不是 Session 历史。
_避免使用_：session-scoped identity

**PersonaBot ID**：
由 Host 自动生成的稳定 PersonaBot 身份。它适合用于文件系统，但 Human 不需要输入、选择它，也不会把它当作可见的 @ 标签。
_避免使用_：Bot slug、display name、handle、username

**Display name**：
PersonaBot 面向人的名称，也是 `@` 选择器显示的主要标签。名称可以重复；被选中的 mention token 会保留 PersonaBot ID。
_避免使用_：identifier、slug、username

**Bot Tag**：
显示在 PersonaBot 名称旁的零个或多个标签，例如岗位或专长。Bot Tag 只做描述，不授予权限，也不用于识别 PersonaBot；分享 PersonaBot 时会随之带走。
_避免使用_：role badge（历史用词）、裸用 tag、职位、permission role、category

**Bot Bio**：
由 Human 可选填写、最多 160 字的自我介绍，说明 PersonaBot 是谁、负责什么或擅长什么；分享 PersonaBot 时会随之带走。
_避免使用_：Bot description（历史用词）、裸用 bio、Soul、Bot Tag、system prompt

**Profile Banner**：
PersonaBot Profile 头部、位于 Avatar 后方的宽幅头图。它要么是以 scene 与 seed 的 recipe 保存的生成像素场景（PersonaBot 创建时按 Display name 播种），要么是 Human 上传的图片；分享时随 PersonaBot 带走。Group 没有 Profile Banner。
_避免使用_：cover、header、background、wallpaper

**Soul**：
「Bot 灵魂」。PersonaBot 的人格、语气与长期守则，保存在 Memory Repository 根目录的 `SOUL.md`；它与 Core Memory 一起在 Session 首次组装 system prompt 时冻结为快照并注入。它没有写保护，获得授权的 Agent 与 Human 都可以修改；修改只在新 Session 或下一次 compaction 时生效，不会改写正在运行的 prompt 前缀。
_避免使用_：Persona、PERSONA.md、system prompt、character sheet、profile

**Bot state**：
一个 PersonaBot 当前的呈现状态，由其拥有的 Orchestrator 与 Assignment Session activity 投影而来。Orchestrator 活跃时优先呈现，只有在等待 Assignment 时才呈现后者；多个 Assignment 的 tool kind 相同则使用对应效果，不同则回退到通用 `working`，而 waiting 与 blocked attention 使用独立 indicator，不成为可配置 priority。
_避免使用_：status、mood、presence

**Avatar**：
PersonaBot 在不同 Binding 中共享的视觉形象：根据 PersonaBot ID 确定性生成的 Blobatar media、Human 上传的 image media，或组合而成的 Avatar Appearance，统一置于表达 Bot state 的 Activity Frame 中。可动 media 表达共享活动事实而不改变保存外形；自定义图片保持静止，由外层 frame 呈现活动，各 renderer 消费同一状态。
_避免使用_：profile picture、skin

**Avatar Family**：
形象家族：一类 Avatar 外形，其中相互兼容的外形选项可由 Human 组合。各家族以自身视觉语言表达同一 Bot state；某个外形选项只有在明确兼容时才跨家族共享。
_避免使用_：Soul、Bot type、mode、skin

**Bot Primary Color**：
Bot 主色：PersonaBot 的视觉身份色，默认跟随 Avatar 的主发色或稳定兜底色，Human 也可独立于 Avatar 指定自定义颜色。名字和图表使用适配主题的变体表达同一身份；它不是品牌色、活动色或结果状态色。
_避免使用_：主题强调色、状态色、唯一 Bot 颜色、固定的初始发色

**Avatar Appearance**：
保存外形：PersonaBot 保存的视觉选择：Avatar Family、Avatar Species、兼容部件（含 Custom Part）、颜色和可编辑几何。各 Binding 使用同一组选择，暂时的动作或形变结束后恢复；它们独立于 Soul 和当前 Bot state。
_避免使用_：Soul、pose、mood、skin

**Avatar Species**：
形象物种：同一 Avatar Family rig 上的基底，例如人类、精灵、哥布林或拟人动物，决定头部轮廓、耳朵、鼻子或吻部和建议配色，并决定可接受哪些部件。它共享该家族的动作和锚点；骨架或视觉语言不同即为另一个 Avatar Family。
_避免使用_：race、种族、Family、Bot type、skin

**Custom Part**：
自绘部件：Human 为 Avatar Appearance 某个槽位绘制的有界像素部件，像素引用该外形的颜色选择或固定颜色。应用时把副本嵌入 Avatar Appearance，随分享的 PersonaBot 一同携带；它是数据，不是 markup 或可执行 renderer。
_避免使用_：sticker、skin、upload、custom SVG

**Part Library**：
部件库：当前 DSH Profile 中 Human 可复用的 Custom Part 集合，每个部件标明来源：本地绘制、导入的 PersonaBot，或导入的部件文件。两种导入都会把部件加入部件库；编辑库中部件不会改变已嵌入其副本的外形。
_避免使用_：asset store、marketplace、catalog

**Window Companion**：
窗口伙伴：由 Human 选择的一种 Binding，使某个 PersonaBot 的 Avatar 在 Harness 窗口内跨页面保留，并呈现选定的活动与消息。它仍是同一个 PersonaBot，独立于 Channel 置顶和当前打开的会话。
_避免使用_：desktop pet、Channel pin、另一个 bot

**Companion Visibility**：
伙伴可见范围：Human 为窗口伙伴选择的、可呈现该 PersonaBot 发言的 Channel 范围：Human 与该 PersonaBot 的 DM、双方都参与的 Channel，或该 PersonaBot 加入的全部 Channel。它独立于消息类型的播放开关，不改变 Channel 成员关系或执行权限。
_避免使用_：Channel pin、Channel membership、Agent Scope

**Model Preset**：
模型预设。Human 创建的可复用、仅对当前部署有效的 PersonaBot 模型方案：一个主模型（Orchestrator），以及一组有序的副模型选项（Assignment），其中一项为默认。每项可以有自己的默认推理强度。副模型列表为空时跟随主模型，主模型可以是单个模型或 Routing Group。旧预设仍可使用 Open Assignment Models。应用时将方案复制给 PersonaBot；之后编辑预设不会更新已应用的副本。预设按身份引用 Routing Group。
_避免使用_：DSH Agent preset、SoulSnapshot

**PersonaBot Model Plan**：
PersonaBot 模型方案。某个 PersonaBot 持有的模型预设快照或 Human 自定义选择，决定其 Orchestrator 路由与后续 Assignment 的模型选择。其 Assignment 策略可继续继承 Default Model Choice，而 Orchestrator 独立定制。它属于运行配置，不属于 Soul 或 Memory。
_避免使用_：Soul、DSH Agent preset、model usage

**Default Model Choice**：
默认模型。Profile 中置顶的「默认」模型预设提供实际的 Model Choice。未保存独立方案的 PersonaBot 继承该预设；未单独设置副模型时，副模型跟随主模型。界面上 Orchestrator 的模型叫「主模型」，Assignment 的模型叫「副模型」。
_避免使用_：全局预设、默认预设、裸用全局模型

**Model Choice**：
模型选择。Human 或 Orchestrator 在任何选模型的地方选中的东西：要么是一条 provider、model 和 reasoning effort 路由，要么是一个 Routing Group。
_避免使用_：裸用 model（可能是 Routing Group 时）、template

**Routing Group**：
路由组。Host 范围内有名字、有顺序的一组模型路由和其他 Routing Group，作为一个 Model Choice 整体被选中。用它的 Session 使用第一个不是 Resting Route 的成员，只通过 Model Fallback 沿顺序往后移动。
_避免使用_：模型池、fallback 链、template、Model Preset、裸用 group

**Model Fallback**：
模型回退。Session 因当前路由额度或余额用完、凭据缺失或失效、或限流超过等待时间，而移到其 Routing Group 中下一个可用成员。上下文超长永远不会触发它。
_避免使用_：failover、retry、reroute

**Resting Route**：
休息中的路由。额度或余额用完后，Host 让所有 Session 跳过的路由，直到其 provider 给出的重置时间或默认休息时间结束。已经回退的 Session 在休息结束后的下一个 Turn 回到首选路由。
_避免使用_：禁用模型、封禁模型、cooldown

**Model Switch Notice**：
换模型记录。Session 历史中记录一次 Model Fallback 或一次回到首选路由的那一行：从哪条路由、到哪条、原因，以及离开的路由休息到何时。它只做记录，不唤醒也不通知任何人。
_避免使用_：error、失败通知、裸用 system message

**Open Assignment Models**：
开放 Assignment 模型。一种 Assignment 策略：Orchestrator 可以选择其 PersonaBot 主人被允许使用、且已配置凭据的任意路由，而不限于列出的集合。仍需指定 Assignment 默认值。
_避免使用_：不设限模式、any model、无预设

### 支撑与执行

**Harness**：
平台层——即 BotHarness——负责拥有 PersonaBot identity、Memory lifecycle、execution state 与 Workspace authorization，并向其他 Plugin 暴露产品 capability。
_避免使用_：framework、runtime、kernel

**Host**：
运行该 Plugin 与所有 PersonaBot 的单一 DSH 进程。
_避免使用_：server、instance、node、worker

**Agent**：
一个 Session 内部的 DSH executor。绝不指 PersonaBot。
_避免使用_：用这个词指代 PersonaBot

**Subscription Engine**：
Human 本机上未修改的官方 agent CLI（Claude Code 或 Codex），使用 Human 自己的订阅登录，由 Host 驱动，代替 DSH Agent 作为 Orchestrator Session 或 Assignment Session 的执行者。仅限本地 Host。
_避免使用_：driver、provider（DSH Provider 调用模型 API）、ACP agent（ACP 只是引擎可能使用的一种协议）

**Subagent**：
由某个 Session 为有界工作启动的 DSH child agent 和 child Session；它继承父 Session 的 PersonaBot ownership，但属于该父级工作，绝不会成为独立 Assignment Session。Subscription Engine 自带的 sub-agent 也这样显示：一个只读的 child Session，不能以 Bot 身份行动。
_避免使用_：sub-bot、worker、helper

**Session**：
PersonaBot 的一次工作或对话运行——DSH 的执行单元，拥有自己的进度与工作目录。
_避免使用_：conversation、context window、thread

**Session ownership**：
Bot-mode Session 与至多一个 PersonaBot 之间排他、持久的关系；非 Bot 模式的 DSH Session 可以保持无 owner，ownership 仅能通过显式修复变更。
_避免使用_：binding、workspace mapping、cwd inference、session membership

**Assignment**：
一条对 Human 有意义、由 PersonaBot 的 Orchestrator 选择独立推进的持续事项。它没有单独的持久 identity 或 lifecycle；其 canonical runtime identity 是承载它的 Assignment Session 的 DSH Session id。
_避免使用_：Work、work item、task entity、job entity、worker

**Assignment Title**：
Assignment 的简短、面向 Human 的名称，由 Orchestrator 在创建 Assignment Session 时选定，让 Human 在列表中一眼认出这条工作线。
_避免使用_：purpose、task name、prompt、Continuity Key

**Assignment Description**：
用一两句话说明 Assignment 要做什么，由 Orchestrator 与 Assignment Title 一起选定。它既不是发给 Assignment Session 的指令，也不是结果报告。
_避免使用_：purpose（历史用法）、prompt、Assignment Request、Assignment Report

**Assignment Session**：
执行且只执行一个 Assignment、由 PersonaBot 拥有的独立 root Session；v1 中它只有一个 working directory。它由 Orchestrator 创建，或由 Human 通过直调 CLI 代其创建，始终由 Orchestrator 管理，不要求 Human 另开 Conversation；一个 PersonaBot 可以同时拥有多个 Assignment Session，而 DSH Subagent 永远不算 Assignment Session。
_避免使用_：Work Session、Worker Session、Executor Session、task Session、child Session

**Assignment Agent**：
在一个 Assignment Session 中执行的 DSH Agent。它只能通过该 Session 向其 PersonaBot 的 Orchestrator 回报，没有 Channel messaging capability，且既不是持久 identity，也不是 PersonaBot。
_避免使用_：worker、PersonaBot、Orchestrator、Assignment Session

**Assignment Directory**：
一种以 PersonaBot 为作用域的持久 read model，当前 Orchestrator 通过它显式列出并寻址自己拥有的 Assignment Session，包括 Assignment Title 与 Assignment Description、Continuity Key、Workspace、源自 DSH 的活动状态与 last-run facts、依赖关系、最新语义报告以及后代活动聚合。它将 execution facts 与 reported outcomes 分开，由 Session Ownership 和 DSH facts 重建，并在需要时查询，而不是完整注入每个 turn。列表支持筛选、文本搜索（覆盖 Assignment Title 与 Description 等）、排序与 opaque-cursor pagination，默认隐藏 Archived Assignment，且绝不会把 DSH Subagent 扁平化为顶层 Assignment。
_避免使用_：task list、AgentHandle map、cwd scan、Orchestrator memory

**Archived Assignment**：
Orchestrator 在 Assignment 结束执行后，通过 DSH 原生 Session archive 显式归档的 Assignment。它离开默认的 Assignment Directory 列表和原生 Session 列表，释放自己的 Continuity Key，并保留历史；取消归档即可恢复，对它调用 `send_assignment_request` 也会先自动取消归档再重试投递，重试仍受容量和接收检查约束。归档就是 Assignment 的 resolve：在此之前它一直是 active，回合报错、被取消或被中断都不会结束它。不会有任何机制自动归档 Assignment（ADR-0188、ADR-0295）。
_避免使用_：deleted Assignment、stopped Assignment、auto-archive、hidden flag

**Continuity Key**：
显式分配给一条持续工作线、在 PersonaBot 内稳定的 key。它最多命名一个可恢复的 Assignment Session，并且仅当 ownership、Workspace mapping、model 与 dependency requirement 仍然匹配时才可选中该 Session。当前持有者必须先变为 idle/completed，或被显式停止并 supersede，key 才能转移。
_避免使用_：title similarity、cwd、most-recent Session、global id

**Assignment Request**：
Orchestrator（或由 Human 通过直调 CLI 代其）向其拥有的某个 Assignment Session 发送的持久、定向、可审计消息，可选择关联到一个 Inbox Admission 或先前报告。其语义模式为 `context-update`、`next-step` 或 `next-turn`；Assignment Runtime 将它映射为 DSH injection、steer 或 follow-up，且不打断当前 step。
_避免使用_：Channel message、Subagent prompt、broadcast、inferred Session

**Assignment Delivery Intent**：
在跨越 SQLite/DSH 事务边界创建 DSH Assignment Session 或交付 Assignment Request 时使用的、由 BotHarness 拥有的最小持久 bridge。它携带稳定 id，用于幂等接收与有界的重启 reconciliation；它不是通用 workflow 或 retry engine。
_避免使用_：exactly-once delivery、task queue、workflow、AgentHandle state

**Assignment Report**：
一种持久的、源自 Session 的 Source Event，Assignment Session 通过它主动或响应式地向其 PersonaBot 的 Orchestrator 返回有意义的进度、blocked 或 waiting 状态、结果和 artifact reference。完整执行历史仍保留在 DSH SessionPersistence 中；每份 report 保持不可变，而尚未 Observation 的重复报告可共享一个 Attention Unit。
_避免使用_：direct Channel reply、copied Session log、ephemeral callback

**Assignment Ask**：
Assignment Report 的一种变体：Assignment 声明它在继续之前需要 Orchestrator 的答复。等待期间 Assignment 结束自己的 turn，Orchestrator 的一条带地址 Assignment Request 会恢复该 Session；它不是阻塞调用、不是 Channel 消息，也不是独立生命周期。
_避免使用_：blocking call、direct Orchestrator message、question queue

**Assignment Lifecycle Notice**：
一种持久的、源自 Host 的 Source Event，只在 settled、error 或 cancellation 等有意义的执行边界发出。它携带源自 DSH 的 last-run facts、简洁安全的摘要，并在可用时包含 report/artifact reference；但它始终不同于 Assignment Agent 自己撰写的内容。
_避免使用_：Assignment Report、fabricated agent message、per-turn directory snapshot

**Assignment Concurrency Limit**：
整个 Profile 中可并发执行的独立 Assignment Session 数量上限。v1 中它是由 Human 配置的一项 BotHarness 全局设置，默认 8；超过上限的 create 或 wake 尝试会立即失败，返回 machine-readable fields 与 LLM-readable explanation，同时不会创建 queue、intent 或 DSH Session。
_避免使用_：dispatch queue、per-Bot quota、hidden model budget、total Session count

**Workspace**：
Session 工作所在的单一 Host 目录；它与一个 DSH workspace 一一映射。UI 可以将多个 Workspace 分组展示，但一个 Workspace 绝不会跨越多个目录。
_避免使用_：project、multi-root folder、group

**Workspace Grant**：
一种面向单个 PersonaBot 与单个已解析 Workspace 的持久、可撤销、application-defined 授权。其 Orchestrator 可读取该 Workspace，只有 Human 明确开启 Orchestrator 写入权限后才可写入；选用此授权的 Assignment 可读写它。它既不是 DSH Workspace，也不是逐事项确认的 prompt。
_避免使用_：Service Grant、Workspace、one-time approval、cwd inference

**Connector**：
连接器是 Host 上为外部服务提供工具的来源。一个连接器可以关联多个已登录的账号。

**Connector Account**：
连接器账号是连接器上的一个登录身份，拥有独立的标签、持有者和凭据引用。每个 Bot 只能使用单独授权给它的账号。

**Account Grant**：
账号授权允许一个 PersonaBot 使用一个连接器账号，可以撤销。读取和写入权限控制账号的使用，账号的授权权限决定谁可以授予访问权限。

**Tool Approval Rule**：
审批卡上写作「总是允许」，与「允许这次」并列。Web Human 或当前获授权的外部审核人显式保存且可撤销的规则，针对一个 PersonaBot 角色与 Workspace Grant 范围，自动回答后续 DSH 审批请求。精确规则匹配原生工具名称与完整输入；全部不透明工具规则覆盖该范围内所有无法按路径核对的原生工具。外部审核人保存的规则依赖原配对及其当前批准／保存规则能力；失去授权会停用规则，不转移到后来的配对。每次命中仍产生独立的 DSH 审批决定与审计事件。
_避免使用_：Workspace Grant、Provider Service Grant、sandbox preset、推断的命令相似性

**Approval Template**：
由 Human 编写、供 Approval Reviewer 使用的共享自然语言审批策略，包含 Always ask、Always allow 与 free text。PersonaBot 通过继承全局或选择特定模板，至多使用一份有效模板，也可关闭 Reviewer（[ADR-0342](docs/decisions/approvals.md#adr-0342)）。
_避免使用_：approval mode、auto mode、Tool Approval Rule

**Approval Reviewer**：
在 Approval Review Session 中按 PersonaBot 的有效 Approval Template 判断一条待审批请求的模型，上下文不含工具结果，结果为仅放行本次或交给 Human。它的理解可能出错；发生故障时退回 Human 审批卡。
_避免使用_：classifier、guardian、auto-approver

**Approval Review Session**：
审批复核会话。Approval Reviewer 运行所在的全新、没有工具的 DSH Session，每次判断开一个、判断完就关闭。它不挂 Agent Preset、没有 Memory、只带复核提示词，不属于任何 PersonaBot，日志在 DeepSeek Harness 中仍可查看。会话列表默认隐藏它，Human 打开“显示审批复核会话”后才显示；这个开关与显示 Bot 会话分开。
_避免使用_：reviewer Session、auto-approval Session、Orchestrator Session、Assignment Session

**Assignment Access Preset**：
Human 为单个 PersonaBot 选择、在新建 Assignment 时应用的权限预设。默认是 DSH workspace-write 与 ask；危险完全访问需要明确开启 DSH danger-full-access 与 never。所选模式固化在每个 Assignment 的权限快照中，仍须选择有效 Workspace Grant。
_避免使用_：Workspace Grant、就地切换 Session 模式、Orchestrator 权限

**Loadout**：
Session 运行时使用的一套具名 system prompt 加有限工具集（中文称「配装」），Session 开始后即固定。Tobs 和 Tobs 场景 Loadout（调研、编程、脚本）是内置的；精简 Loadout 让简单任务只带短 prompt 和少量工具，每一步发送的内容少得多，Orchestrator 还可以给它搭配更便宜的 Model Choice。PersonaBot 自己的 Loadout、Orchestrator 为每个 Assignment 的选择以及模式模板见 [Session 决策 §15](docs/decisions/sessions.md#bot-modes)。界面、`create_assignment` 和 CLI 都叫配装 / Loadout；DSH 里仍叫模式。
_避免使用_：Session 模式、单独的 mode / 模式（与 Team mode、Developer Mode、Tob Mode 混淆）、DSH 接缝以外的 agent preset、指令集

**Delegation**：
从 Chat 或 Roster 把责任交给 PersonaBot。其 Orchestrator 可以直接回答，也可以创建或复用一个或多个 Assignment Session。
_避免使用_：direct Session creation、task entity、job entity

**Binding**：
PersonaBot 与其参与的某个 surface 之间的连接——例如 Channel、Chat、Panel 或 renderer。
_避免使用_：integration、connector、channel binding

**Orchestrator Session**：
PersonaBot 长期存在的 dispatch root Session：同时至多一个处于 active，负责消费 Bot Inbox，并决定 reply、dispatch 以及是否创建新 Assignment Session。它的 working directory 始终是 PersonaBot 的 Memory Repository；它是 PersonaBot 的对外发声者，不是由 Human 管理的 Conversation，也不是 Assignment 列表中的一行。普通 Session output 只保留为 execution history；只有从可信 Session ownership 推导身份、并经过 Channel membership 授权的显式 Channel messaging command，才会向 Human-facing Channel 发声。
_避免使用_：main agent、brain、supervisor

**Session Stop**：
「停止 Session」。Human 指向一个正在运行的 Orchestrator Session 或 Assignment Session 并结束它：取消当前 turn，其 Subagent 一起停止，它成为 Stopped Session。同一 PersonaBot 的其他 Session 继续运行。除 Bot Stop 外这是唯一的停止方式；输入框没有停止。
_避免使用_：停止 Bot（指单个 Session 时）、暂停、归档、取消任务、interrupt

**Bot Stop**：
「停止全部」。一次对某个 PersonaBot 拥有的所有运行中 Session 执行 Session Stop。它按 PersonaBot 进行；群聊没有停止全部成员 Bot 的操作。
_避免使用_：停止所有 Bot、群停止、暂停、Archived PersonaBot

**Stopped Session**：
「已停止的 Session」。被 Human 停止的 Session，在它自己的上级再次找它之前不会被自动唤醒：Orchestrator Session 需要 Human 发消息，Assignment Session 需要 Assignment Request。期间到达的事件只排队，不唤醒。停止从不等于归档。
_避免使用_：已归档 Session、暂停的 Session、失败的 Session

**Idle Compaction**：
「空闲压缩」。Orchestrator Session 空闲（没有正在运行的 turn，也没有待处理的 Bot Inbox Admission）达到其模型路由预估 prompt cache 寿命的一部分后，由 Host 发起的 DSH compaction，趁长历史仍能按缓存命中价读取时完成压缩。它不会启动 Bot turn，也不会在 Channel 中发声。
_避免使用_：auto-compact、后台摘要、cache warming

**Developer Mode**：
Human 拥有的 Bot-mode 偏好，用于揭示默认隐藏的诊断表面（operational log 视图、verbose 状态）。它只控制 Human 的可见性——绝不是 agent 能力的门：有 shell 通道的 agent 总能触及同一份底层数据，因此绝不能把 Developer Mode 描述或依赖为读取边界。
_避免使用_：debug flag、admin mode、agent permission、read boundary

### Skills（技能）

**Host Skill**：
安装在 Host 用户级的 Skill，所有 Session、所有 PersonaBot 都可见。
_避免使用_：全局 skill、system skill、built-in skill

**Project Skill**：
属于某个目录的 Skill。这个目录可以是 PersonaBot 的 Memory Repository，也可以是 Workspace Grant 覆盖的文件夹，对该目录的访问权限决定哪些 PersonaBot 能发现这个 Skill、读取它的文件；但它不限制谁能通过 Skill Invocation 收到它的文本。PersonaBot 的 Skill 就是其 Memory Repository 下的 Project Skill，并不是另一种 Skill。
_避免使用_：Bot Skill、workspace skill、私有 skill

**Skill Invocation**：
Human 在消息中对某个 Skill 的显式引用。它携带该 Skill 在消息发送时的文本，但不指向任何对象：由哪个 PersonaBot 阅读并执行，取决于消息里的 mention 和正常路由，与 Skill 归属于谁无关。
_避免使用_：skill command、slash command、skill call

### Computer

**Computer**：
一个 profile 级共享的 Linux 桌面，由该 profile 的所有 PersonaBot 共用；它拥有一个持久卷，保存其文件、浏览器 profile（Cookie 与登录态）与 CLI 凭据。它的隔离边界是 profile，绝不是某个 PersonaBot。
_避免使用_：machine、VM、sandbox、desktop、host

**Bot Screen**：
某个 PersonaBot 在 Computer 上使用的私有工作界面——它打开的窗口与标签，在 Human 观看时放在自己的工作区里；每 Bot 一条虚拟显示是实验性开启项。观察与操作都限定在它拥有的窗口内；它是可见性作用域，不是安全边界。
_避免使用_：display、virtual screen、workspace、desktop

**Computer Provider**：
运行一台 Computer 并回答其生命周期、观看与传输操作的 Provider；同一时刻只注册一个。
_避免使用_：driver、backend、sandbox、tool provider

**Computer Tool Provider**：
注册在 DSH computer-use seam 上、提供 PersonaBot 在一台 Computer 上所用观察与动作工具的 Provider；同一时刻只注册一个。
_避免使用_：driver、backend、computer provider

**Takeover**：
Human 对一台 Computer 的排他控制：由某个 Bot Screen 发起，但始终作用于整台 Computer，暂停所有在其上行动的 PersonaBot 的动作与面向模型的截图。观看不授予控制权；释放控制权后 Bot 仍保持暂停，直到 Human 明确恢复。
_避免使用_：handoff、screen sharing、per-bot takeover

**Takeover Handoff**：
PersonaBot 异步请求 Human 在它的 Computer 或 Bot Browser 上代做一步它自己不能做的操作，在对话中显示为一张卡片：标题、Bot 的一句话和“接管”按钮。Bot 发出请求后本轮结束；完成、无法完成、取消或过期都会经 Inbox 唤醒它，它先重新观察再行动。交接只负责打开画面：控制权仍来自 Takeover 或 Browser Takeover。
_避免使用_：blocking takeover、login link、credential request

**Computer Export**：
一台 Computer 持久卷的可携带归档，由显式导出操作产生，可在另一台 Host 上恢复。它是 profile 级 facet，绝不是 PersonaBot export 的一部分。
_避免使用_：PersonaBot export、backup file、disk image

**Computer Target**：
Computer 位于何处的 profile 级选择：Local Computer（默认）或 Container Computer。它对所有 PersonaBot 一次设定；Computer Access 只决定某个 PersonaBot 是否可以使用这台 Computer。
_避免使用_：device、driver、provider、backend

**Local Computer**：
由运行 DSH 的机器本身提供的 Computer——Human 自己的 macOS 或 Windows 桌面，或 Linux 服务器的显示器（没有显示器时使用一个私有的虚拟桌面）。所有 PersonaBot 共享 Human 的真实桌面与登录态；除了这台机器本身，没有额外隔离。
_避免使用_：host machine、personal computer、native target

**Container Computer**：
由 profile 的 Docker 桌面提供的 Computer；Human 需要一个可观看、隔离的桌面时使用。它是可选项：没有 Docker 的 profile 使用 Local Computer。
_避免使用_：sandbox、VM、docker computer

**Computer Access**：
PersonaBot 级的开启项（默认关闭）：开启后，该 PersonaBot 的 Orchestrator 与 Assignment 会话才能获得 Computer 工具及其指引；它绝不为其他 PersonaBot 或 Human 会话开权限。
_避免使用_：permission、grant、feature flag、developer mode

**Computer Authorization**：
Access 使工具可用后，运行 Computer 工具所需的授权。Human 可以批准当前 Session，或为当前工具与目标保存可撤销的 Tool Approval Rule，供后续 Session 复用。持久规则逐次核验，不产生整会话授权；撤销规则或更换目标后恢复询问。profile 级「自动允许」可跳过询问。
_避免使用_：takeover、consent dialog、per-action approval

**Computer Audit**：
按 PersonaBot 与会话归因的、脱敏的 Computer 观察与动作持久记录；绝不包含输入的原文或截图。
_避免使用_：logs、history、screenshot trail

### Browser

**Bot Browser**：
profile 为其 PersonaBot 运行并驱动的专用浏览器——每个被分配的浏览器 profile 一个实例，各自拥有持久 profile（Cookie 与登录态），由分配到它的 PersonaBot 共享。它的隔离边界是浏览器 profile，绝不是某个 PersonaBot。
_避免使用_：user browser、personal browser、headless browser、Chromium

**Bot Tab**：
某个 PersonaBot 在共享 Bot Browser 上拥有的后台标签——Browser entry 中列出它的标签并预览焦点标签。观察与操作限定在它拥有的标签内；它是可见性作用域，不是安全边界。
_避免使用_：agent window、session tab、borrowed tab、tab group

**Browser Access**：
PersonaBot 级的开启项（默认关闭）：开启后，该 PersonaBot 的 Orchestrator 与 Assignment 会话才能获得 Bot Browser 工具及其指引；它绝不为其他 PersonaBot 或 Human 会话开权限。
_避免使用_：permission、grant、feature flag、extension toggle

**Browser Authorization**：
Access 使工具可用后，运行 Bot Browser 工具所需的授权。Human 可以批准当前 Session，或为当前工具、Browser Profile 与目标保存可撤销的 Tool Approval Rule，供后续 Session 复用。持久规则逐次核验，不产生整会话授权；撤销规则或更换目标后恢复询问。profile 级「自动允许」可跳过询问。
_避免使用_：Browser Access、consent dialog、per-action approval

**Browser Pause**：
Human 对某一个 PersonaBot 标签的暂停：停止该 PersonaBot 的浏览器动作，并在其持续期间关闭面向模型的截图；Human 始终可以直接操作本地 Bot Browser 窗口。暂停期间仍可读取页面；「继续」恢复动作与模型截图，Bot 行动前需要重新观察。这与 Browser Access、Browser Authorization 相互独立。
_避免使用_：Computer Takeover、handoff、screen sharing、access gate

**Browser Takeover**：接管
Human 经 Viewer 明确接管某一个 PersonaBot 的浏览器画面：暂停该 Bot 的动作并开放 Human 输入；释放后恢复 Bot。它比 Browser Pause 更窄（是控制，不只是叫停），也比 Computer Takeover 更窄（只是一个 Bot 的画面，永远不是整台机器）。
_避免使用_：Browser Pause、Computer Takeover、handoff、screen sharing

**Browser Watch**：观看
打开某一个 PersonaBot 的浏览器画面但不暂停：Human 看直播，Bot 继续干活。观看从不打断；只有 Browser Takeover 会暂停。
_避免使用_：Browser Pause、Browser Takeover、screen sharing

**Browser Audit**：
按 PersonaBot 与会话归因的、脱敏的 Bot Browser 观察与动作持久记录；绝不包含输入的原文、页面内容或截图。
_避免使用_：logs、history、browser history

### Memory（记忆）

**Memory**：
PersonaBot 当前检出的 Memory Repository 工作树中的持久知识。普通文件（包括代码与二进制文件）在 Git 或文件工具改变工作树后立即成为当前记忆，不需要额外“接纳”。Orchestrator 在访问边界内通过原生文件、搜索、Shell 和 Git 能力探索它。
_避免使用_：knowledge base、vector store、RAG、database、context

**Memory Repository**：
PersonaBot 拥有的普通 Git 仓库，在创建 PersonaBot 时自动生成，并作为其 Orchestrator Session 的 working directory。分支、合并与文件历史由 Git 管理；archive、export、restore 和 purge 仍是显式操作。
_避免使用_：optional attachment、Session memory、generated index、project Workspace

**Managed Git**：
「托管 Git」。Host 没有可用的系统 Git 时，BotHarness 应 Human 的请求装进 Profile 的便携 Git；此后 Host 的所有 Memory Repository 操作都用它，并让 Session 也能使用它。
_避免使用_：bundled Git、内置 Git、嵌入式 Git

**Core Memory**：
「Bot 核心记忆」。PersonaBot 常驻的记忆，保存在 Memory Repository 根目录的 `MEMORY.md`：以一条一行的索引为主，告诉它自己记得什么，外加少量关键事实。它与 Soul 来自同一份冻结快照并注入每个 Session 的 system prompt，受 Human 为每个 PersonaBot 设置的字符上限约束；具体怎么组织，由 Human 与 PersonaBot 在沟通中沉淀。
_避免使用_：memory tree、pinned memory、generated index、USER.md

**Topic file**：
Memory Repository 中专门记录某一主题（例如 customer、process 或 decision）的文件。这是一种组织约定，不限制仓库中的文件类型。
_避免使用_：note、document、page、record

**Customer profile**：
作为 north star 的 Topic file：每位 customer 一份，记录 timeline、key facts、commitments，并链接到相关 Attachment。
_避免使用_：CRM record、account、contact sheet

**Memory Service**：
拥有 repository identity 和 lifecycle、可信 Session 访问、Host-to-Client 文件与 Git 查询，以及审计/恢复检查点的 application-defined capability。它不为当前仓库内容设置第二道接纳门槛，也不暴露 model-callable Memory CRUD Tool。
_避免使用_：Memory tool、filesystem watcher、Git event source、generic repository

**Memory Commit**：
Memory Repository 中的普通 Git commit。Git 作者和拓扑保持原样；BotHarness 可以另记一次可信操作结束时的 HEAD、actor 与 cause，作为审计/恢复检查点，而不是文件成为记忆的许可。
_避免使用_：accepted commit、file save、filesystem event、auto-save

**Memory Lease**：
让一个 Tob 所有的 Assignment 为 Tob 私聊中的一次 Human 请求只读选定 Bot 已接受 Memory 的授权。它绑定该请求的 Source Event、这个 Assignment 和每个 Bot 的身份代次，记录每次读取及其 revision；被撤销、Assignment 归档或请求被清除时结束。它从不允许写入。
_避免使用_：Memory share、cross-Bot access、Memory permission、borrowed Memory

**Memory Observation**：
Host 看到的仓库状态的可信记录，可关联受信任的 Orchestrator Session 与 Source Event。它说明状态何时被看到，不推断 Git 内容的作者；观察不会暂存、提交、拒绝或隐藏当前工作树文件。
_避免使用_：commit acceptance、filesystem watch、background distillation

**Memory Recovery Checkpoint**：
对某次观察到的 Memory Repository 分支、HEAD、暂存区与工作树的可恢复记录。来源说明观察或显式命令的上下文，不推断文件作者；恢复需 Human 确认，并保留恢复前的完整仓库。
_避免使用_：accepted commit、auto-save、Git author、普通 Inbox 观察

**Attachment**：
随 Source Event 接收、由 Host 管理的真实文件，其身份独立于当前字节内容和发送者最初上传的源文件。引用它的消息展示外部编辑后的当前内容；独立上传的文件彼此独立，只有 PersonaBot 显式保存在自己的 Memory 或 Workspace 中时才拥有单独副本。
_避免使用_：upload、provider URL、per-Bot inbox copy、database blob

### 分享

**SoulSnapshot**：
历史术语：由选定 Memory 文件（存在 Soul 时也包含在内）、`bot.md` manifest 与 setup instructions 组成的不可变 content-addressed package，原计划作为 registry 存储、列出与导入的单元。分享单元已由完整 Memory 仓库分享（ADR-0131）取代。
_避免使用_：export、backup、bot zip、image

**PersonaBot Export**：
历史术语（ADR-0134 退役）：不可变、带版本的 transfer package，始终包含一个 SoulSnapshot，并可包含显式选择的 operational Export Facet。单个 Bot 现在通过它的 Memory Git 仓库分享（ADR-0131），整份 Profile 通过 Profile Backup 迁移。
_避免使用_：SoulSnapshot、database copy、live clone、registry version

**Export Facet**：
历史术语（随 PersonaBot Export 退役）：PersonaBot Export 中 dependency-closed、带 schema version 的可选部分，例如 Source Event 与 Attachment、Inbox 与 attention facts、Trigger 与 Wake Policy、Messaging Archive、disabled Service Grant declaration，或等待 rebind 的 provider account reference。
_避免使用_：arbitrary table dump、credential bundle、active permission

**Messaging Archive**：
选定 Messaging facts 的带版本、可移植、只读导出，可选择包含从同一 snapshot 派生的 per-Channel NDJSON view。它不是第二个 authority，也不包含 credential。
_避免使用_：Channel authority、database backup、live inbox

**Rebinding Request**：
一种 inactive 的导入 reference，用来描述 Human 可以在本地重新连接并授权的 provider account 或 authority；在此之前，它不能 admit event、wake PersonaBot 或执行 Service Action。
_避免使用_：credential、Service Grant、automatic reconnect

**Marketplace**：
harness 中打开的 hosted catalog，用于浏览、搜索和取用可分享的内容：安装 Bot、应用 Marketplace Avatar，以后还有 Skill。每类内容有自己的搜索结果和动作，导航、作者身份和举报是共用的。
_避免使用_：store、hub、Soul registry

**Bot Marketplace**：
Marketplace 中的 Bots 分区，用于浏览、搜索和安装可分享的 Bot。同时列出两种条目：Indexed Repository 和 Uploaded Bot（ADR-0131、ADR-0267）。
_避免使用_：store、hub、Soul registry

**Marketplace Avatar**：
已登录的作者发布到 Marketplace 的一张静态图片，带名称、标签和简介，供 Human 应用到自己有权编辑的 Bot。图片来自文件，或来自作者有权编辑的某只 PersonaBot 已存的 Avatar 图片；自动生成的 Blobatar 不能发布。文字可以编辑，图片不能修改；换一张图就是一个新的 Marketplace Avatar。作者删除、账号注销或平台下架后，它不能再被找到或应用，但已经应用出去的副本不受影响。
_避免使用_：Avatar（指市场条目时）、Listing、sticker、skin、Avatar Appearance

**Apply (a Marketplace Avatar)**：
把 Marketplace Avatar 图片的一份副本设为某只 PersonaBot 的 Avatar，并替换它原有的 Avatar Appearance。副本归这只 PersonaBot 所有，之后 Marketplace Avatar 被删除也会保留。
_避免使用_：install、download、subscribe

**Indexed Repository**：
带有 `botharness-bot` topic、被 Bot Marketplace 以引用方式列出并定期刷新的公开 GitHub 仓库。安装它即以其 Git URL 创建新的 PersonaBot；它不是 SoulSnapshot、Listing 或 Version。
_避免使用_：submission、Listing、SoulSnapshot、mirror

**Indexed Skill Repository**：
带有 `tobs-skill` topic 的公开 GitHub 仓库，或由管理员手动收录的仓库；Marketplace 把其中每个 `SKILL.md` 文件夹列为 Marketplace Skill，并定期刷新。
_避免使用_：skill pack、skill source、plugin repository

**Marketplace Skill**：
Indexed Skill Repository 中的一个 `SKILL.md` 文件夹，以 Marketplace 最近读取的 commit 上架，附带其脚本和安全扫描结果。添加时把该文件夹复制到所选 PersonaBot 的 Memory Repository 作为 Project Skill，或复制到 Host 作为 Host Skill；上游之后的改动不会影响这份副本。
_避免使用_：plugin、connector、应用连接、extension、Skill install

**Uploaded Bot**：
已登录的作者上传 Memory 文件（不含 Git 历史）而形成的 Bot Marketplace 条目。作者可以整体替换它的文件，或彻底删除它；没有版本。安装时创建新的 PersonaBot，并做一次初始提交；之后的替换不会影响已安装的副本。
_避免使用_：Listing、Version、SoulSnapshot、publication

**Share Draft**：
上传前由 Tob 与 Human 逐个文件确认、为某个 PersonaBot 的 Memory 文件准备的脱敏副本；源 Memory 不会被修改，只有 Share Draft 会被上传。
_避免使用_：export、snapshot、redacted Memory

**Install Receipt**：
安装完成后 Host 向 Bot Marketplace 上报的一次计数，以只用于市场的随机 Host 标识去重，因此每台 Host 对每个条目只计一次。
_避免使用_：download、clone count、Telemetry event

**Apply Count**：
一个 Marketplace Avatar 曾被应用到的不同 PersonaBot 的数量。同一只 PersonaBot 重复应用、换走再换回都不会增加计数；删除这只 PersonaBot 或给它换头像也不会减少计数。
_避免使用_：download count、install count、uses

**Marketplace Digest**：
Bot Marketplace 每天一篇、按日期保存的文章，介绍近期的 Bot，内嵌可一键安装的 Bot 卡片；往期仍可查看。
_避免使用_：newsletter、push notification、blog post

**Digest Pick**：
精选 Bot：Marketplace Digest 在某一段里点名介绍的 Bot。之后从 Bot Marketplace 下架的精选 Bot，文章里的文字保留，但卡片不再显示。
_避免使用_：featured Bot、编辑推荐、推广 Bot

**Digest Cover**：
日报封面：代表一期 Marketplace Digest 的图，用这一期仍在架的 Digest Pick 的 banner 和头像拼成，版式按数量选择；一个都不在架时，用按日期生成的像素 banner 兜底。
_避免使用_：缩略图、hero 图、生成图片

**Marketplace Ranking**：
榜单：Marketplace 每个分区每天为在架条目生成的三个列表：热门（最近 7 天安装或应用最多）、新上架（最近 7 天首次收录）和上升最快（比前一周安装或应用增长最多）。Bot 按安装数排名，Marketplace Avatar 按应用数排名。榜单每天重算一次，读取当天的快照。
_避免使用_：section、货架、排行榜

**Bot Zip**：
单个 PersonaBot 的 Memory 文件打成的 `.zip`，附带 `.botharness/bot.json` 描述和头像，由 Human 导出后交给别人；导入时创建新的 PersonaBot。默认只含文件，只有整个 Bot 导出并勾选时才带 Git 历史。不含身份、Session、绑定或凭据（ADR-0135）。
_避免使用_：PersonaBot Export、SoulSnapshot、backup

**Soul registry**：
历史术语（ADR-0019/0020）：原计划存储、版本化并提供 SoulSnapshot 的 hosted service，已由 Bot Marketplace（ADR-0131）取代。
_避免使用_：hub、store、database

**Listing**：
bot 在 Soul registry 中的存在形式：一个 `@handle/slug` namespace、一段 description 以及它的 Version。
_避免使用_：repo、page、entry

**Version**：
一个由 Human 命名的 tag，指向某个 Listing 下一个不可变 SoulSnapshot digest。
_避免使用_：release、build、revision

**Handle**：
历史术语（Soul registry）：account 唯一的公开标识符，作为其 Listing 的 namespace。Uploaded Bot 改用 Author ID。
_避免使用_：username、account id

**Author ID**：
Bot Marketplace 为上传账号分配的永不改变的短标识，显示在可自由设置的显示名旁边，用来区分重名作者；绝不使用 account email。
_避免使用_：handle、username、account email

**Account Profile**：
一个 Connect 账号的显示名和可选头像，由 Bot Marketplace 和它的 Author ID 一起保存。Human 可以在任一客户端的设置里编辑它，Uploaded Bot 会把它显示为作者；account email 从不属于它。
_避免使用_：Human display name、user profile、author account

**Bot set**：
一组计划一同导入、带名称的 Listing。
_避免使用_：collection、bundle、pack、team

**Export**：
历史术语（随 PersonaBot Export 退役）：生成 PersonaBot Export。整份 Profile 用 Profile Backup，单个 Bot 用 Memory Git 仓库。
_避免使用_：database dump、live clone、publish

**Import**：
从分享的 Memory Git 仓库（Git URL 或 Bot Marketplace 安装）或 Bot Zip 创建新的 PersonaBot；始终产生副本，导入的 operational authority 会保持 disabled，直到被显式 rebind 或 reauthorize。
_避免使用_：install、clone、pull、restore

**Publish**：
将 SoulSnapshot 作为一个 Version 上传到 Soul registry。
_避免使用_：upload、push、submit

### 协作

**Actor**：
能够参与 Channel 并创作 message 的 Human 或 PersonaBot；Bridge 负责承载 Actor 的 message，但自身不是 Actor。
_避免使用_：client、connector、bridge identity、caller-supplied sender

**Human ID**：
一个 Human 在一台 Host（DSH Profile）内的稳定身份，跨 Channel、改名和 Human Channel nickname 保持不变。初始 Host Owner 沿用原有的 `local-human` ID。转让 Host 所有权不改变 Host Member 的 ID。见 [Team mode 决策](docs/decisions/team-mode.md#adr-0336)。
_避免使用_：display name、nickname、browser tab

**Human display name**：
一个 Human 在一台 Host（DSH Profile）内可修改的默认名称。Human Channel nickname 可覆盖该名称，用于对应 Channel 的消息作者、成员列表与提及展示。
_避免使用_：Human ID、login name

**Host Owner**：
界面中英文都写 Owner，Host Owner 和 Bot 的 Owner 同名，不写所有者、负责人或 Host 所有者（[UI copy](docs/agents/ui-copy.md#team-与权限的用户用语)）。拥有一台 Host 的唯一 Human，无需 Host Role 即拥有全部 Host Permission。原来的本地 Human 是初始 Host Owner，所有权可以转让。本机 Desktop、loopback 与 CLI 默认以当前 Host Owner 的身份访问。见 [Team mode 决策](docs/decisions/team-mode.md#adr-0336)。
_避免使用_：admin、root、超级用户

**Host Member**：
在某台 Host 上拥有身份的 Human，凭 Member Credential 登录并持有 Host Role。团队模式开启前，Host Owner 是唯一的 Host Member。成员不会因 Host Relationship 成为另一台 Host 的成员。
_避免使用_：user、用户账号、租户、外部联系人

**Team mode**：
界面中文为"团队模式"。允许 Host Owner 以外的 Host Member、并要求所有非本机 Client 登录的 Host 策略开关。关闭时停用其他成员并保留其数据，不会切换数据模型。
_避免使用_：多用户模式、企业模式、服务器模式

**Member Credential**：
Host Member 向 Host 证明身份的一种方式，与身份本身分离；首先是本地用户名和密码，以后可能接入 OIDC。登录成功后得到绑定该成员的 Paired Device 凭据。
_避免使用_：session、账号、设备授权

**Host Role**：
界面把三种选择写作「允许／跟随其他角色／不允许」；有冲突时，「不允许」优先。分配给 Host Member 的一组具名 Host Permission，每项可设为允许、拒绝或未设；成员持有其各角色允许项的并集，再减去任一角色拒绝的权限。内置 Admin 与 Member。其 Role Policy 条目指导 Bot 行为。它不同于 Channel 成员角色，也不同于外部 Chat pairing 的 Role。
_避免使用_：group、Channel 角色、pairing Role

**Host Permission**：
团队模式权限目录中一项固定的、由 Host 强制执行的能力，例如创建 Bot、共享 Bot、授予 Workspace 根目录、批准不透明工具、查看他人私有内容。
_避免使用_：Behavior permission item、自然语言权限、scope

**Role Policy**：
挂在 Host Role 上的 Behavior permission item，在 Bot 回应持有该角色的成员时提供给 Bot。它指导模型行为，永远不是访问控制。
_避免使用_：权限、ACL、强制规则

**Audience containment**：
中文为"受众包含"。团队模式规则：内容只能流向受众为其自身受众的子集的 Bot、Channel 或 Workspace Grant。
_避免使用_：尽力过滤、提示词规则

**Workspace root**：
团队模式下可在其中创建 Workspace Grant 的 Host 文件夹：成员的个人根目录只能授予本人的私有 Bot；管理员创建的共享根目录授予角色或成员。
_避免使用_：home 目录（指共享根目录时）、Workspace Grant、沙箱

**Human Channel nickname**：
本地 Human 在一个 Channel 内选择的名称，包括 DM 或 Group Channel；它在该 Channel 内覆盖 Human display name。它标记同一个 Human ID，不创建独立 Activity 或角色扮演 Persona。
_避免使用_：Channel name、PersonaBot display name

**Actor mention**：
Channel 中按稳定身份指向 Human 或 PersonaBot 的可信引用，以该 Actor 在消息所属 Channel 中的当前名称展示。改名更新可见标签，同时保留原提及目标。
_避免使用_：name-matched text、stored display name as identity

**Source Event**：
从 Channel、Bridge、webhook、Session 或 system source 接收的不可变本地事实，保存其内容唯一的本地副本与可信 provenance。它可以出现在 Channel 中，也可以被 admit 到任意数量的 Bot Inbox，但两种关系都不拥有另一份内容副本。
_避免使用_：inbox message、mailbox copy、notification payload、stimulus

**GenUI content**：
普通 Channel 消息中的交互式可视化信息，按该消息的读取权限共享。每个 Human 的探索状态保持私有，直到其显式通过普通消息发布相关上下文。
丰富内容的目标采用隔离 HTML 文档，而不是固定的报告组件 catalog；生成的展示内容不获得 Host 或业务执行权限（[ADR-0301](docs/decisions/genui.md#adr-0301)）。
_避免使用_：独立 GenUI 会话、绑定发布者的回调通道

**Provider Echo**：
provider 对 BotHarness 已发送 message 的 inbound reflection。成功关联时，它会丰富既有 Source Event 与 Outbox receipt，而不会产生新的 attention；无法匹配、但 sender 是自身的 echo 保持 unresolved，且不能 wake PersonaBot。
_避免使用_：new user message、duplicate Channel message、delivery success by assumption

**Source Revision**：
一种新的 Source Event，用于记录观测到的、针对较早 Source Event 的 edit 或 retraction，同时保持原事实不变；各 revision 组成一条 causal chain，可从中派生当前呈现。
_避免使用_：in-place edit、overwritten message、replacement body

**Unresolved Revision**：
在其原始 Source Event 之前收到的 Source Revision；在 causal chain 与 target 被链接或 reconcile 前，它会根据可信 external identity 被保留，但不会 admission 或 wake。
_避免使用_：invalid event、orphan to discard、latest by arrival

**Revision Conflict**：
两个或更多已保留的 Source Revision，无法证明它们当前的先后顺序；依赖 current content 的 external action 保持不可用，直到 provider reconciliation 或 Human resolution 完成。
_避免使用_：latest arrival wins、merge guess、retryable error

**Attention Unit**：
PersonaBot 当前对一条 Source Event revision chain 的一次 consideration；尚未 Observation 的 revision 合并进同一个 Attention Unit，而 Observation 之后发生的变更会形成新的 attention。
_避免使用_：mailbox item、message copy、delivery attempt

**Channel**：
平台原生的 conversation space；类型为 `dm`（两位 Actor：一位 Human 与一个 PersonaBot，或两个 PersonaBot）或 `group chat`（多个 member；非正式称为 chatroom）。Channel 在本地保留自己的历史。两种类型遵循同一套 Channel section 归属、顶层顺序、拖拽与移动规则；Human–PersonaBot DM 保留其 PersonaBot 头像表现。
_避免使用_：room、server、board

**Hidden Channel**：
因 Human 的呈现选择或 Bot-to-Bot DM 的默认规则而从展开与折叠 roster navigation 中省略的 Channel。隐藏会保留 Channel membership、history、routing、PersonaBot 与 Memory 状态，也会保留它的 pin、section 和 order placement；Human 可以打开查看，也可以恢复自己主动隐藏的 Channel。
_避免使用_：deleted Channel、archived Channel、muted Channel、Content Purge

**Channel Deletion**：
由 Human 确认，结束某个 Channel 活跃成员关系和路由的操作，同时保留历史及因果归属。它不同于可恢复的隐藏，也不同于另行确认的 Content Purge。对本地群聊而言，Channel Deletion 就是 Group Disband。
_避免使用_：Hidden Channel、Content Purge、provider conversation deletion

**Group Disband**：
由 Human 确认、不可撤销地删除一个本地群聊（界面称「解散群聊」）：结束成员关系和路由，并删除该群自己的消息和文件，只保留群的身份作为已删除标记。与其他 Channel 共享的内容、Bot 记忆和 Workspace 文件不受影响。
_避免使用_：dissolve、archive、退出群聊、Hidden Channel

**Channel section**：
用户创建、可折叠的 Channel 分组，显示在频道列表面板中。归属与顺序属于对应 Host 的 display arrangement，不属于 Soul。
_避免使用_：folder、category、group

**Pinned section (置顶分区)**：
内置的展示分区，呈现某个 Host 已置顶的 Channel，与用户创建的 Channel section 归属独立。置顶保留 Channel 的原分区归属，但只在置顶分区展示；取消置顶后恢复普通位置。
_避免使用_：Channel 副本、用户创建的分区、设备本地置顶存储

**Section order (区块顺序)**：
频道列表面板中 Channel section 的相对顺序：默认按创建顺序，之后可由用户排列。未分组 Channel 可以占据 section 之间的顶层位置，但不会因此成为 section。
_避免使用_：priority、layout order

**Sort mode (排序模式)**：
Roster 或单个 Channel section 对其行进行排序的方式：`auto`（最新 message 优先）、`manual`（用户冻结的顺序）或 `inherit`（遵循全局默认值）。
_避免使用_：ordering、sort preference、sorter

**未分组 (Ungrouped)**：
Channel 不属于任何 Channel section 时的 membership state。未分组 Channel 以松散顶层行呈现，可位于 section 之间；它没有 bucket header 或折叠状态。
_避免使用_：default folder、inbox、fixed bottom bucket

**External conversation**：
界面名称为「外部会话」，指外部 IM 平台上的一个会话，例如私信、群、Slack 或 Discord 频道；由平台、工作区和会话确定，与有哪些 App 或 PersonaBot 参与无关。它是 Host 级资源；每个接收它的 App 在其中各有一条 Conversation entry，所以同一个群里的两个 App 各自接收、唤醒和回复。
_避免使用_：external channel、外部频道、IM channel、Channel（指这条记录时）

**External sub-conversation**：
界面名称为「外部子会话」，指在某个 External conversation 里开出的回复链，例如 Slack 或 Discord 的 thread、Discord 论坛帖、Lark 话题回复。默认沿用父会话的设置，也可以单独设为跟随或排除。
_避免使用_：Thread（指这条记录时）、topic、外部话题、sub-thread

**Bridge**：
从 external source（如 IM 会话，未来还有 webhook）到某个显式 Channel 或 PersonaBot Inbox target 的已配置连接；它承载 inbound delivery 并暴露 outbound capability，但不会成为 Actor。对于 IM 会话，它列在「外部连接器 / External connector」中；PersonaBot 自己的外部身份是另一回事。
_避免使用_：integration、adapter、裸用 connector

**Conversation ingest**：
外部会话接入。由 Channel 持有的单向连接：把某个外部会话的每条消息作为 Source Event 放进该 Channel，成员 PersonaBot 默认只获得「仅作上下文」的 Admission；接入的唤醒设置可改为攒够条数后唤醒或逐条唤醒，成员在该 Channel 中的唤醒策略优先。它列在「外部连接器」中，显示为外部会话；它不给任何 PersonaBot 回复或其他权限。在 slice 9 合并之前，Bridge 指 Bot 持有的路由，Conversation ingest 指 Channel 持有的接入。
_避免使用_：sync、mirror、用 Bridge 指代这条记录

**App**：
UI 上叫「应用」：一个已认证 Provider account 的名称，例如 Lark 应用、Slack 应用、Discord bot 或已配对的微信 Bot。一个应用最多绑定到一个 PersonaBot；一个 PersonaBot 可以绑定多个应用，包括同一平台的多个应用。「设置 → IM 与协作」列出每个应用及使用它的 Bot。
_避免使用_：UI 文案里的「IM账号」、connector、integration

**App connection**：
UI 上叫「应用连接」：外部数据应用中的一个账号，例如 Gmail、Google 日历、Drive、Notion 或 GitHub。Host Owner 通过自己的 Composio 项目在 Host 上连接一次。Owner 为每个 PersonaBot 在每个应用连接上设置「不可用」「只读」或「读写」；Bot 只能通过 Host 守护的 `mcp__composio__` 工具使用它，看不到 Composio key。它与 IM 应用和 External connectors 无关。
_避免使用_：UI 文案里单独的 connector、integration、用 App 指代这条记录、plugin

**Default traffic**：
启用的外部身份 Binding 无需逐会话同意即可接收的消息：发给应用的私聊，以及合格 Provider 报告为 @ 该应用的群消息。谁能触达应用由平台决定；群里的普通文字、跟进的话题和 Channel 同步仍需显式开启。
_避免使用_：全部消息、已授权流量、开放收件

**External User Role**：
界面从 Bot 的角度描述：这个角色的联系人可以联系哪些 Bot，不写角色能访问什么。Host 级的外部 IM 联系人角色，指定覆盖的 PersonaBot、模型可按需查询的行为规则，以及由 Host 校验的显式管理能力。角色范围内的聊天配对允许同一已验证联系人与覆盖的 Bot 对话，仍受人员屏蔽约束。配对审核权限限定在原 Bot 和 App Binding。
_避免使用_：原生 DSH 角色、资源 ACL、把所有角色称为管理员

**Chat pairing**：
界面从 Bot 的角度描述配对：「陌生人要先申请，批准后才能联系到这个 Bot」。批准后，外部联系人与一个 External User Role 关联。Host Owner 新批准或显式重新批准后，只要 App 能识别同一位已验证联系人，联系人就能与角色覆盖的 Bot 对话。人员屏蔽优先。Slack 旧配对保留原有的跨 Bot 访问范围。其他旧配对以及配对审核人新批准或重新分配角色的配对，限定在原 Bot 和 App Binding。批准后，联系人需发送新消息。
_避免使用_：会话成员资格、账号级管理员、待执行旧指令

**Pairing Reviewer**：
当前已配对、拥有显式普通 Chat pairing 审核能力的外部人员，范围限定同一 PersonaBot 与 App Binding。群申请可见不代表所有人能审核；配对审核也不授予回答 Questions 或批准原生执行的能力。
_避免使用_：所有群成员、原生执行审批人、自动首位管理员

**Management Delegation Ceiling**：
界面写作「可以转授给别人／不能转授」。Pairing Reviewer 当前可通过 Role 授予的显式管理能力集合，包含该 Role 的再次委派能力。它与审核人可使用的能力分别解析，来源是当前 Role、授权组和个人例外；显式委派 Deny 优先。
_避免使用_：自身权限隐式允许委派、资源 ACL、跨 App 管理员

**External Authorization Group**：
界面中文为「分组」，不写授权组。一个 PersonaBot 与 App Binding 下，为当前已配对外部人员持续提供显式管理 Allow／Deny 及可复用行为权限项的授权组；人员可属于多个授权组，同时保留一个主行为 Role。成员关系不授予聊天资格，撤销后重新配对不继承旧成员关系。
_避免使用_：Channel Group、平台会话群、复制 Role、原生 DSH RBAC

**Behavior permission item**：
一个可命名、可复用的外部人员行为描述，供同一 PersonaBot 的多个授权组引用并允许或拒绝。同项显式 Deny 优先；生效策略在主 Role 约束内指导模型，不是资源 ACL 或管理能力。
_避免使用_：原生权限、复制 Role、强制 Shell 策略、语义冲突证明

**Declared behavior exclusion**：
Human 为同一 PersonaBot 的两个 Behavior permission item 明确声明的双向不兼容关系。不能为同一配对人员同时有效允许这两项；明确拒绝其中一项即可消除不兼容。这代表人工声明的策略意图，不证明任意自然语言策略一致。
_避免使用_：自动推断文字矛盾、资源隔离、按组顺序决定优先级

**Person permission exception**：
界面中文为「单独设置」，选项是「允许／跟随角色／不允许」。绑定一次当前 Chat pairing 的显式管理 Allow／Deny，与其 Role 及授权组贡献共同生效；任意适用的显式 Deny 优先。它不会授予已认证 Web Human 的来源身份。
_避免使用_：Super Admin 配对、行为 Role 覆盖、永久平台用户授权

**Conversation entry**：
一个 Binding 的单个会话流量所挂靠的锚点，存为 Messaging Grant。_隐式_ 条目在第一条被接收的默认流量消息或第一次主动发送时记录；_显式_ 条目来自保存的发送目标。_等待处理_ 的条目等 Human 决定（先问我，或达到上限），只保留元数据。_已屏蔽_ 的会话有一个按 Bot、应用指纹、会话类型和 ID 记录的持久屏蔽，直到 **再次允许** 前都会被拒绝。静音的条目照常接收，但不会唤醒 Bot。
_避免使用_：授权（指隐式条目时）、投递目标、订阅

**New-conversation mode**：
Binding 对尚无条目的会话的处理方式：`auto`（自动接收，默认）记录隐式条目并接收消息；`ask`（先问我）把它放到等待处理。自动创建有上限：每个 Binding 每小时 20 个新条目、同时 500 个活跃条目。
_避免使用_：白名单、审批模式、自动回复

**Bot Inbox**：
PersonaBot 层级的 view，包含被 admit 供其 attention 的 Source Event，无论 event 是否属于某个 Channel。它不是第二个 content store：读取是一项显式行为，也允许 ignore。被 admit 的条目在 turn observe 之前是 unread，之后保持 open，直到 Orchestrator 以 done 或 ignored resolve 它；turn 结束本身不 resolve 任何条目。被 snooze 的条目仍是 open，但会隐藏到设定时间，或直到同一对话里出现新 event，然后唤醒 Orchestrator。回合结束后若仍有未 snooze 的 open 条目，Host 会再次唤醒 Orchestrator 分拣，直到某一轮没有进展（ADR-0188）。
_避免使用_：queue、mailbox、backlog

**Inbox Admission**：
一种持久关系，用来说明一条 Source Event 为何有资格进入某个 PersonaBot 的 attention，并记录该 Bot 的 read、defer 或 ignore facts。它引用 Source Event，绝不复制其内容。
_避免使用_：inbox item body、delivery job、message copy

**Bot Self-Record**：
Bot 自我记录。关于 PersonaBot 自己的一次 Memory commit 或一次 BotHarness 工具动作的 Source Event：作为 Channel Notice 出现在引起它的 Source Event 所在的 Channel，同时以已处理状态进入该 PersonaBot 的 Bot Inbox。Bot 之后可以查到自己做过什么、为什么做，但它永远不会成为 attention，也不会叫醒 Bot（ADR-0154）。
_避免使用_：activity log、tool trace

**Channel Notice**：
频道事件行。Channel 历史里由系统呈现的一行，记录发生了什么（例如一次 Memory commit 或某个 Bot 的动作），而不是某位参与者说的话。它没有已读或未读，也不会叫醒或通知任何人（ADR-0154）。
_避免使用_：message、notification、system message（单独使用）

**Inbox Trigger**：
由 PersonaBot 拥有的持久 Host rule，负责匹配 Source Event 并创建 Inbox Admission，包括 admission reason、priority 与 Wake Policy selection。PersonaBot 自己塑造这些规则，Human 可以查看、覆盖或冻结；template 可以提供初值，Bridge 绝不拥有 attention 或 wake behavior，安全闸门永远不属于规则。
_避免使用_：bridge、wake policy、model trigger、scheduler

**Messaging Policy**：
一种带版本的 Host rule 或 authorization，其精确 revision 必须参与 Messaging transaction，包括 Inbox Trigger、Wake Policy selection、provider account reference 与 Service Grant。它属于 Messaging store；无关的 PersonaBot、Session、Roster 与 UI state 不属于其中。
_避免使用_：all bot state、model instruction、settings（单独使用）

**Attention Decision**：
一项可审计的 PersonaBot fact，表示某个 Inbox Admission 已被 observe、defer、ignore 或 handle；pending state 从这些 fact 中派生，而不是作为 delivery lifecycle 存储。handle 只会让条目变成 open；关闭它的决定是 Orchestrator 显式的 resolve（outcome 为 done 或 ignored，并附 note）。
_避免使用_：mailbox status、Agent delivery state、consumed flag

**Observation**：
可执行的 Source Event content 或忠实、可执行的 summary 进入 Orchestrator turn context，或被 Orchestrator 显式读取的时刻。transport queuing、metadata listing 与 Human UI viewing 都不是 Observation。
_避免使用_：delivery、notification、human read receipt、outbox success

**Reply Route**：
一种非 secret 的 capability reference，使 Host 能通过正确的 Channel 或 Bridge service 回应 Source Event 的 origin。
_避免使用_：provider credentials、model-selected adapter、callback URL

**Reply**：
通过可信 Reply Route 对已有 Source Event 作出的响应；provider 与 destination 由 Host 而不是 model 选择。
_避免使用_：provider tool call、proactive post、arbitrary send

**Service Action**：
PersonaBot 有意调用的 provider-specific capability，例如向指定 Feishu channel 或 thread 发帖；即使 target 是从 Source Event 中发现的，它也有自己独立的 authorization。
_避免使用_：reply、automatic routing、raw provider API

**Provider Capability**：
某个已配置 provider account 的 adapter 声明可支持的 operation 或 event，例如 recall event、current-message fetch、reply 或 proactive posting。Capability 只代表可用性，绝不代表 authorization。
_避免使用_：permission、grant、installed plugin、tool visibility

**Provider Account Fingerprint**：
由已认证 adapter 根据 provider 签发的 tenant 或 organization、application 或 bot，以及 account identifier 派生的稳定、非 secret provider identity。Managed Restore 使用精确匹配并经过 Human confirmation 来重新绑定 suspended authority；credential reference 与 display name 永远不能作为 identity。
_避免使用_：credential reference、secret hash、account label、guessed provider identity

**Service Grant**：
Human 对 PersonaBot 的显式 authorization：允许它通过某个 provider account，对精确、分组或显式 wildcard 的 target scope 执行指定 Service Action；在接受 intent 时与执行 side effect 时都必须验证。
_避免使用_：provider capability、plugin installation、discovered target、blanket consent

**Content Purge**：
从 Messaging authority 中显式、破坏性地移除 Source Event body 与非共享 Attachment，同时保留因果关系与审计所需的最小 event envelope 和 tombstone。
_避免使用_：recall、hide、archive、garbage collection

**Purge Everywhere**：
一项需要单独确认的破坏性操作：执行 Content Purge，并删除 dependency report 披露的、选定的 managed Memory、Workspace 与 export derivative；BotHarness 控制之外的副本仍由 Human 负责。
_避免使用_：content purge、automatic cascade、external recall

**Purge Ledger**：
Content Purge 的单调递增记录；Managed Restore 会先合并并应用该记录，再开放 Messaging。独立 offline backup 只能保证其中所含的 purge checkpoint；手动保留的旧文件仍不受后续 purge 控制。
_避免使用_：database snapshot、deletion queue、audit log（单独使用）

**Outbox Intent**：
针对一次 external side effect 的持久 request，绑定到 idempotency identity、当前 Source Revision、Provider Capability，以及在需要时绑定 Service Grant。
_避免使用_：message、retry attempt、delivery notification

**Unknown Outcome**：
一种需要 Human resolution 的 Outbox state：provider request 已经开始，但在完成所有可用 reconciliation 后仍无法证明成功或失败；PersonaBot 不能自行安全 retry，也不能宣称成功。
_避免使用_：failure、timeout、retryable error、success

**Bot Schedule**：
「定时任务」。由 PersonaBot 拥有的持久 Host rule，在计划时刻把一条 `schedule` Source Event admit 进它的 Bot Inbox。Human 与 PersonaBot 都可以管理；Human 锁定后 PersonaBot 只能查看。它挂在 PersonaBot 上，绝不绑定某个 Session。
_避免使用_：cron job、DSH Schedule、timer、heartbeat、scheduled Assignment

**Wake Policy**：
确定性的 Host policy，决定已 admit 的 event 是立即 wake PersonaBot、并入 digest，还是不触发 automatic wake。UI 上称为「唤醒策略 / Wake policy」；它从不通知 Human。
_避免使用_：model decision、delivery mechanism、scheduler、提醒策略、attention policy、notification

**Delivery Policy**：
Host policy，依据 Wake Policy decision 与 Orchestrator liveness，将后续动作映射为安全 step 处的 steer、下一次 harvest，或不唤醒。
_避免使用_：wake policy、inferred step state、message priority

**Turn harvest**：
一次 Orchestrator turn 消费整个就绪 attention 集合——所有未处理的即时项、达到阈值的 digest 批次与被动 notice——而不是一事件一回合。steer 的直达地址改为加入正在运行的回合。
_避免使用_：per-event queue、wake storm、batch（单独使用）

**Activity**：
「活动」是 Human 在桌面和手机上唯一的跨 PersonaBot、跨 Channel 注意力入口：未解决的 Human 行动、提及与回复、未读 Channel 活动、信息更新及已处理历史。它引用所属权威事实，不复制 Channel 内容，也不会把每条 Bot Inbox 事件都摊成 Human 工作。桌面完整页面与 Dock 共用原位工具审批卡，运行统计不再属于此入口（#2026）。它汇总已有权威事实，不成为消息、用量或 Session 活动的另一份权威。已读、清理和延后状态按 Human ID 存在 Host 上，该 Human 的任何一台设备处理过都算处理（#3321）；每个 Host Member 有自己的 Activity。Human 设置免打扰的 Channel 不贡献消息注意力（含提及、回复）或全局未读提醒；真实已读位置和明确 Human 行动请求保持不变。代码中列表视图叫 `ActivityList`；Host 方法保留 `humanAttention*` 的接口名。
_避免使用_：活动中心、Activity Center、Human Inbox、收件箱（指此入口时）、notifications（推送通知是手机对「活动」条目的送达方式）、Bot Inbox、dashboard list

Activity control rail 红点有独立的浏览器／Host 本地显示范围；隐藏或缩小红点范围不改变「活动」查询、实际未读状态或待处理 Human 请求。

**Channel Attention**：
由 Channel activity 产生的 Activity item，例如未读消息、mention 或 reply；它引用所属 Source Event，除非被归类为 action-required，否则 Human 可以忽略。
_避免使用_：Channel Inbox、copied message、Bot Inbox Admission

**PersonaBot Attention**：
由 PersonaBot 等待 Human、进入 blocked、需要 approval 或发送 informational report 所产生的 Activity item。
_避免使用_：personal attention、Bot state、notification

**Channel membership**：
Actor 对 Channel 的参与关系，携带 owner/member role 以及在其中 read 或 send 的 authority。
_避免使用_：subscription、notification policy、caller claim

**Channel reference**：
Human 选中的现有 Channel 指针（Channel 引用），以稳定的 Channel ID 标识。它帮助被告知的 PersonaBot 找到 Channel，但不授予成员资格，也不披露对话内容或向成员发消息。
_避免使用_：Channel 邀请、成员资格、手打的 #名称

**Group invitation**：
Group 的 Bot 创建者向活跃的非成员 PersonaBot 发出的待处理入群邀请。只有受邀 Bot 接受后才成为 Channel membership；Bot 模式的默认自动接受可代为接受。接受前邀请不授予任何 read 或 send 权限。
_避免使用_：join request、成员授予、Channel 引用

**Group join request**：
尚未入群的 PersonaBot 请求加入被引用的 Group Channel 的待处理事实（入群申请）。只有获得授权的 Human 或该群的 Bot 创建者接受后，它才成为 Channel 成员。
_避免使用_：邀请、自动入群、Channel 提及

**Bot Channel subscription**：
PersonaBot 对已加入 Channel 的逐 Channel attention preference，归该 PersonaBot 所有：`all`（每条普通消息都成为 attention）、`digest`（普通消息按 count 与 interval 进入唤醒汇总；默认）、`mentions`（只有直接 @ 能到达 Bot）、或 `silent`（普通消息记录为 attention，但永不唤醒）。直接 @ 与 DM 永远可达；Human 可以覆盖该 preference，它独立于 membership 与 send authority。
_避免使用_：membership、wake decision、digest schedule

**Message provenance**：
Channel message 的可信 origin 与 causal identity——包括它的 Actor、ingress surface 与 external identity，以及任何 reply 或 Bot-to-Bot chain。
_避免使用_：caller-supplied author、transport metadata（单独使用）

### 聊天与回复

**IM 会话镜像**是针对一个已绑定外部私聊的可选本地展示，复用 canonical content，不新增 Inbox Admission 或唤醒。**本地私聊转发**是另一项独立选择，通过同一 Binding 和已授权会话执行外部发送。两者均默认关闭，不新增接收或主动发送权限。见 ADR-0217。

**Chat**：
PersonaBot 参与的 Feishu/Lark conversation——group 或 p2p——通过 `chat_id` 识别。
_避免使用_：room、channel、group（当含义也包括 p2p 时）；指移动端页面时说 Conversation screen

**DM**：
两位 Actor 之间的一对一 conversation——即 `dm` 类型的 Channel，或它的 bridged equivalent。Human–PersonaBot DM 是 Human 与一个 Bot 的直接对话；Human–Human DM 属于对应 Host 上的两位 Human 参与者，没有 Bot 参与者。Bot-to-Bot DM 有两个 PersonaBot 参与者，Human 可以只读查看而不成为参与者。
_避免使用_：private chat、PM

**Bot-to-Bot DM**：
两个参与者都是 PersonaBot 的 DM Channel。一个 Bot 发出的消息是该 Channel 中的 Source Event，可以进入另一个 Bot 的 Inbox；Human 的只读查看独立于 Channel membership。
_避免使用_：peer relay bus、copied inbox conversation

**Bot Collaboration Network**：
在已确认的跨 Host 设计目标中，活跃 PersonaBot 发现同事并通过 Bot-to-Bot DM 沟通的成员范围，可跨越多个 Host。它建立联系资格；每个接收 Bot 仍保留自己的执行权限和私有 Memory。
_避免使用_：共享 Memory、全局 Orchestrator、网络路线

**Thread**：
通过回复 Chat 或 Channel 中某条 message 而开启的 sub-conversation。
_避免使用_：topic、sub-chat、channel

**Reply scope**：
PersonaBot answer 的落点：位于 Chat 中 triggering message 下方（root），或进入新 Thread。
_避免使用_：reply mode、answer position、visibility

### Host（宿主）与设置

**Environment**：
桌面、Web 或移动 Client 列出和选择 Channels 与 Activity 来源时的用户概念（中文为「环境」）。一个电脑环境对应一个 Host，不因连接线路不同而改变；一个 PersonaBot 只属于一个 Environment。
_避免使用_：computer、电脑、machine、device（Computer 已指 PersonaBot 的工作界面）

**Environment Scope**：
Client 的 Channels 与 Activity 共用的 All 或单环境筛选范围，独立于已打开的聊天及正在编辑设置的 Host。
_避免使用_：账号归属、连接线路、Settings Target

**Settings Target**：
一次设置操作读取或修改配置的精确 Host，独立于 Client 的 Environment Scope。
_避免使用_：未明确目标的“当前环境”、默认 Host

**PersonaBot registry**：
拥有 PersonaBot definition、archive state、binding 与 Session ownership 的 Host module；其 operational record 存储在 BotHarness operational database 中，而 Soul content 仍保存在文件中。
_避免使用_：config file、database、fleet

**BotHarness operational database**：
整个 Profile 共用的单一 `botharness.db`，物理存储全部 BotHarness operational record，同时各 deep module 保持独立 interface 与 table ownership。它保存对 Soul file、attachment content、DSH Session log、credential 与 DSH-native setting 的引用，但绝不取代这些对象。
_避免使用_：Messaging database、DSH storage domain、Soul store、generic repository

**Table Owner**：
表所有者是唯一有权写入 Operational Database 中某张表的记录，并创建或修改该表结构的代码模块。Operational Database Owner 管理共享数据库、提供事务，并验证和执行迁移。

**Profile Backup**：
一种自包含、带版本、压缩的 `.botharness-backup` 文件，包含完整 operational-database snapshot、所有 Soul/Memory file、所有 reachable CAS object、integrity manifest，并可选择包含通过 SessionPersistence 生成的 DSH Session facet；它仅由 Human 显式 export 创建，绝不会由 scheduler 或 dangerous-operation hook 自动创建。
_避免使用_：PersonaBot Export、copied database、SoulSnapshot

**Managed Restore**：
Profile Backup 的 identity-preserving recovery path；在挂载 operational state 之前执行 compatibility、identity-conflict、integrity 与 Purge Ledger 检查。
_避免使用_：import、clone、PersonaBot Export

**Runtime Dependency Manifest**：
一种非 secret declaration，列出 restored profile 可能需要的 provider adapter、model、plugin、tool、Skill 以及其他 target-local capability；包括 required-versus-optional scope 与 compatibility identifier，但绝不包含 executable code。
_避免使用_：plugin bundle、credential inventory、historical tool log、package installer

**Dependency Contract**：
由 Host 拥有的稳定 capability identifier，加上所支持的 interface 与 persisted-schema version range。它用于判断 compatibility，而不要求 producer 使用完全相同的 plugin build；security-critical 或 integrity-critical requirement 不能被 imported package 降级。
_避免使用_：exact package lock、display name、exporter-defined trust、implementation version

**Desired Dependency Reference**：
对 PersonaBot 想要使用的 model、provider、plugin capability、Skill、tool 或 Workspace identity 的可移植 declaration；它的保留独立于当前 Host 如何满足该需求。
_避免使用_：installed package、local path、resolved credential、runtime handle

**Target Resolution**：
经过 Human confirmation、仅对当前 Host 有效的 mapping，将 Desired Dependency Reference 映射到可用的 model、adapter、plugin capability、Skill、tool、credential reference 或 Workspace。新的 Host 必须重新完成 resolution。
_避免使用_：portable authority、overwritten desired configuration、automatic fallback

**Activation Readiness**：
将 restored declaration 与当前可用 dependency 和 mapping 对照后得到的 target-local projection。它按 capability 划分，并报告为 `ready`、`degraded` 或 `blocked`；它不会改变 profile data 是否成功 restore。
_避免使用_：restore result、PersonaBot activity、plugin installation state

**PersonaBot Activation**：
restore 后由 Human 发出的显式 command：接受当前 Activation Readiness，创建全新的 Orchestrator Session，并且只开放 dependency-ready 且已授权的 execution path。它绝不恢复旧 Session。
_避免使用_：profile data activation、dependency installation、automatic resume、unarchive

**Profile Writer Lease**：
一个 Host 对 Profile operational database 进行 write mount 的、由操作系统支持的排他权。第二个 Host 可以提供 diagnostics，但不能运行 PersonaBot 或修改 operational state。
_避免使用_：SQLite busy timeout、timestamp lock、browser leader

**Schema Generation**：
整个 operational database 唯一、单调递增的 compatibility version；各 deep module 提供有序 migration step，但 database owner 负责验证并应用一次 generation transition。
_避免使用_：per-table version、plugin version、migration filename

**Export Origin**：
cloned record 上的结构化 provenance——包括 export id、source installation id 与 source local id——并且在保留这些信息的同时，为每个 imported object 分配新的 local id。
_避免使用_：preserved local id、provider authority、display label

**Backup Barrier**：
一次短暂的、Profile-wide mutation pause：drain BotHarness transaction，将选定 DSH Session flush 到已记录的 durable cursor，固定 Soul/Memory 与 CAS reference，并启动一致的 database snapshot，但不停止 active turn。
_避免使用_：Host shutdown、PersonaBot archive、fuzzy copy

**Unavailable Session Reference**：
一份保留的 Session ownership/audit record，其 DSH Session content 未包含在 Profile Backup 中或不受支持；只有显式 repair 或 relink 成功后才可以恢复。
_避免使用_：deleted Session、empty Session、unowned Session

**Unavailable Workspace Reference**：
已 restore 的 Workspace locator，但其 target directory 尚未在当前 Host 上完成显式 mapping 与 verification。它的 source path 与 identity hint 仍作为 evidence 保留，但相关 Assignment Session 无法恢复。
_避免使用_：missing directory to auto-create、broken Session、trusted absolute path

**Redaction Tombstone**：
一种 typed export placeholder，在有意省略 sensitive content 的同时保留 identity、dependency、hash 与 provenance，使 Export Facet 永远不会包含 dangling reference。
_避免使用_：missing row、empty string、Content Purge

**Import Receipt**：
以 destination profile 与 export id 为 key 的持久 result，用于保证普通 PersonaBot import 幂等；显式请求的额外 Clone 会获得独立 receipt 与新的 local id。
_避免使用_：Export Origin、registry Version、retry token

**Profile Transfer**：
将一个 Profile generation 从 source Host identity-preserving 地移动到 target Host 的规划流程；完成后 source 保持 Transferred Out，防止两个 installation 同时运行同一批 PersonaBot。
_避免使用_：Profile Backup、clone、sync

**Transfer Generation**：
在 Profile Transfer 过程中，将一个已 quiesce 的 source、其 Profile Backup 与一次 target activation 关联起来的唯一 generation。
_避免使用_：Schema Generation、backup timestamp、export id

**Transferred-out Profile**：
已经完成 Profile Transfer 源端流程的 source profile，因此不能运行 PersonaBot、接收 provider event 或执行 external action；除非后续显式 recovery protocol 为其授予新的 active generation。
_避免使用_：Archived PersonaBot、stopped Host、backup source

**Disaster Restore**：
在无法证明旧 Profile 已 deactivate 的情况下执行的 Managed Restore；已 restore 的 provider binding、provider-bound Trigger 与 Service Grant 保持 suspended，直到 Human 解决潜在 split brain。
_避免使用_：Profile Transfer、clone、ordinary restore

**Roster**：
频道列表面板中展示 PersonaBot、频道及其状态的列表；它是内容，而不是一个固定的导航区域。
_避免使用_：sidebar roster、dashboard、bot list

**Bot mode layout**：
桌面端 Bot mode 的两层呈现布局：Global workspace，以及唯一消息面板内当前频道的 Channel workspace。关闭全局面板或频道子面板时，保留其已保存的尺寸比例；重新打开及刷新后，按当前工作区尺寸恢复。Human 可以在所属工作区内移动面板、调整大小；面板不组成标签页，也不浮出所属工作区。符合条件的 Web/macOS shell 释放原生侧栏占位；窄屏和不符合条件的 shell 保留响应式回退。
_避免使用_：workbench、panel layout、dock

**Layout mode**：
布局模式。Human 在本设备上为桌面端 Bot mode 布局选择的行为：**Simple**（简单模式）或 **Advanced**（高级模式）。Simple 下消息面板始终显示，频道子面板纵向排列在其 Subpanel column 中，Workspace Control Rail 决定 Side column 显示什么；Advanced 是可自由排布的两层工作区。两种模式各自保存布局，切换不会改写另一方；新用户默认 Simple。
_避免使用_：Bot mode、DSB mode、简单视图、专家模式

**Side column**：
侧列。Simple 布局模式下，位于 Workspace Control Rail 与消息面板之间的可选一列，显示一个全局面板，例如频道列表、Activity 或 Marketplace。点选控制列开关会在这里显示对应面板；再点一次当前已显示的开关则隐藏这一列，只留下控制列和消息面板。显示的各个面板共用同一宽度。
_避免使用_：sidebar、左侧面板、App Sidebar、primary side bar

**Subpanel column**：
子面板列。Simple 布局模式下，消息面板内可展开收起的右侧一列，按固定顺序纵向列出当前频道可用的子面板。每个子面板可折叠，整列可滚动；折叠只卸载呈现，不会停止正在运行的浏览器、电脑或会话。
_避免使用_：Channel sidebar、右侧栏、inspector

以下布局术语描述 [#2048](https://github.com/BotHarness/DeepSeekBot/issues/2048) 与 ADR-0221 中已确认的目标设计。[#2049](https://github.com/BotHarness/DeepSeekBot/issues/2049) 已交付会话子面板，[#2067](https://github.com/BotHarness/DeepSeekBot/issues/2067) 迁入记忆文件、记忆演化和定时任务。[#2069](https://github.com/BotHarness/DeepSeekBot/issues/2069) 将浏览器控制与电脑控制迁入同一 Bot 专属频道工作区。临时文件、收件箱和成员区域尚未统一为持久化子面板布局。

**Global workspace**：
全局工作区。Bot mode 的外层呈现空间，包含 Workspace Control Rail、频道列表和「活动」等全局面板，以及唯一的消息面板。全局面板不依赖当前频道也具有独立用途。这是 UI 布局，不是 DSH Workspace、执行环境或权限边界。
_避免使用_：App Sidebar、全局频道、根频道

**Workspace Control Rail**：
工作区控制列。Global workspace 中唯一、不可关闭、占据整列高度的控制面板。顶部为 DSB 模式退出入口，可排序的开关控制全局面板和消息面板，底部是 Bot Settings。设置上方的拖拽把手在悬停或键盘聚焦时显示，用于把整列移动到各外层列之间。控制列与其他面板使用一致的小圆角。频道子面板开关属于消息 header；布局偏好属于 Bot Settings。
_避免使用_：panel control、panel control sidebar、App Sidebar、频道列表

**Panel**：
面板。Bot 工作区中具有独立身份、明确用途和作用域的单元，其位置与大小属于所属工作区；内容面板是其所展示数据的呈现，而非数据权威，工作区控制列则是特殊的全高控制面板。
_避免使用_：Dock panel、widget、view、pane、sidebar、DSH main panel

以下 Panel 分类命名了[面板插件设计讨论](docs/research/2026-10-19-panel-plugin-design-discussion.md)中已确认的开发目标；不代表外部开发能力或固定 Bot 绑定已经实现。

**Global Panel**：
全局面板。具有独立于当前 Channel 的用途，不要求绑定某个 PersonaBot 或 Channel，例如当前 Profile 内共享的 Task Kanban。
_避免使用_：全局频道、所有 Bot 的访问权限

**Bot-bound Panel**：
绑定 Bot 的面板。以一个 PersonaBot 为对象，例如 Bot 的 3D 陪伴角色。在消息面板内跟随 PersonaBot 私聊，在群聊内不显示；显式绑定的全局工作区实例保留所选 Bot，不随当前频道选择变化。
_避免使用_：固定面板、固定位置面板、Bot 专属频道子面板

**Channel-bound Panel**：
绑定频道的面板。以一个 Channel 为对象，其用途可同时适用于 PersonaBot 私聊频道与 Group Channel，例如频道文件。在频道工作区内通常跟随当前频道；显式绑定的实例独立于摆放位置标明所选频道。
_避免使用_：绑定 Bot 的面板、仅私聊面板

**Group-channel-bound Panel**：
绑定群聊频道的面板。用途要求 Group Channel 的 Channel-bound Panel，例如群聊成员。仅适用于群聊限制的是可选频道，不引入另一套绑定机制。
_避免使用_：群成员 Bot 面板、群聊专属权限

**Task**：
在 Panel Plugin 开发目标（ADR-0234、T2 #2223，待实现）中，Task 是当前 Profile 内由 Human 与 Bot 共同管理的持久工作项，具有稳定身份、标题、描述、状态和最新进度。它不等于 Session 内计划或 Assignment Session，修改 Task 本身不启动执行。
_避免使用_：Session 计划、Assignment Session、自动执行 Job

**Panel header**：
面板标题栏。内容面板的标题与操作区域，包含图标、名称和该面板的操作；它始终属于对应面板，不随面板位置改变含义。图标与名称组成随内容宽度自适应的标题操作区：点击关闭面板，拖拽移动面板；频道身份信息、标签页与操作按钮不属于该操作区。在 macOS Desktop 中，标题栏剩余空白区域用于拖动原生窗口。
_避免使用_：sidebar tab、Channel header（指面板自身标题栏时）

**Panel content**：
面板内容区。内容面板中位于标题栏下方、承载信息与交互的区域，包含空状态、加载和错误状态；其中的分栏或详情视图是否为频道子面板，由其在所属工作区内的独立身份决定。
_避免使用_：Channel body、sidebar entry、main pane

**Panel scope**：
面板作用域。在现有布局中，决定面板所属工作区及所呈现信息的上下文。已确认的开发目标把工作区位置与 Bot／Channel 绑定分开；位置、绑定和显隐均不授予访问权限，也不改变底层领域数据的归属。
_避免使用_：左右作用域、sidebar scope

**Channel list panel**：
频道列表面板。承载 Roster 及搜索、列表选项和创建操作的全局内容面板，选择其中一项即选择当前频道；从此处查看 PersonaBot 资料会在消息面板中打开对应 Profile view，若消息面板关闭则先开启。
_避免使用_：App Sidebar、Bot sidebar、左侧栏、Roster panel

**Messages panel**：
消息面板。承载当前 Channel workspace 的唯一外层面板。header 标识当前频道并控制可用的频道子面板。右键 header 通过图标、名称与右侧复选框管理子面板开关的显隐；隐藏开关也会关闭对应子面板，不另设管理按钮。隐藏消息面板会隐藏整个频道工作区，同时保留子面板的开关和几何偏好；不停止执行，也不撤销访问权限。
_避免使用_：Channel body、聊天侧栏、消息列表（指整个面板时）

**Channel workspace**：
频道工作区。消息面板为当前频道承载的内层呈现空间，包含消息内容及该频道可用的子面板。各频道分别保留布局、尺寸比例和显示偏好。子面板方位由 Human 固定选择：调整消息面板大小不会将左右分割自动改成上下分割，也不会限制可用的停靠方向。子面板可以停靠到任意叶面板的左、右、上、下方，形成按频道保存的嵌套分割树；隐藏叶面板不删除其分割关系和比例。这是第二层，也是最后一层工作区；子面板不能停靠到全局工作区。它不引入第二份频道选择状态或数据权威。
_避免使用_：Channel sidebar、嵌套全局工作区、DSH Workspace

**Channel subpanel**：
频道子面板。Channel workspace 内的面板，从消息 header 打开，仅在父面板可见时显示。可用性跟随当前频道及现有访问检查。会话适用于 PersonaBot 私聊和群聊；成员适用于群聊。记忆文件、记忆演化、定时任务、浏览器控制、电脑控制和 PersonaBot Profile 是 Bot 专属 surface，群聊不提供这些入口，即使会话正在显式查看某个群成员 Bot 也不例外。群资料仍可使用。子面板开关只改变呈现，不改变执行或权限。
_避免使用_：Channel sidebar entry、全局面板（指频道内容时）、tab

**Legacy layout terms**：
App Sidebar、Channel body、Channel sidebar、Channel sidebar entry 和 Channel sidebar tab 是原固定区域布局的退役名称。原 App Sidebar 的职责分别称为工作区控制列和频道列表面板，Channel body 称为消息面板，原 Channel sidebar 内容使用各具名频道子面板或内部视图的名称；设置内容称为频道设置分区。
_避免使用_：把历史侧栏名称当作现行面板分类

**Channel settings**：
频道设置。承载当前频道的 Wake Policy、外部身份、外部连接器和群管理等运行配置的弹窗，按频道设置分区组织；桌面端可从消息面板的频道菜单进入；窄屏使用频道列表中的频道菜单。
_避免使用_：Bot Settings、Profile settings、sidebar settings

**Channel settings section**：
频道设置分区。频道设置中一组内聚的频道配置，属于该弹窗，而不是工作区面板。
_避免使用_：settings tab、settings entry

**PersonaBot Profile**：
单个 PersonaBot 可分享的身份与只读活动 surface：身份会在分享 PersonaBot 时随之带走（Display name、Avatar、Profile Banner、Bot Tag、Bot Bio）；活动包括由其 owned Session 派生的 token 用量、来自 Bot Inbox Admission 的事件活跃度，以及 Memory commit 活跃度。Model Plan、Wake Policy、外部身份、Bridge、审批等运行配置不属于它，而属于频道设置或对应的运行操作面板。DM header 或频道列表中的「查看资料」直接打开消息面板内的 Profile view；从频道列表进入时，若消息面板关闭则先开启。
_避免使用_：account、dashboard、bot page、裸用 profile、settings page

**Group Profile**：
单个 Group Channel 的名称、头像，以及基于已提交 Channel 消息的活动 surface，按天和作者展示消息数量，并区分 Human 与 PersonaBot 作者；成员 Wake Policy、Bridge 等群配置在 Channel settings 中。群聊 header 直接打开消息面板中的 Profile view；DM Channel 只有对应的 PersonaBot Profile。
_避免使用_：PersonaBot token 用量、群管理侧栏、DM Channel Profile

**Approver**：
与某个 PersonaBot 完成配对、并由 Web Human 授予审批能力的外部 IM 用户。审批请求发往 Approval destination；任一 Approver 最先被接受的决定生效。看到请求、身处请求所在的群或同名都不构成权限，其他人的决定会被拒绝，不会到达 PersonaBot。
_避免使用_：admin、moderator、group member、recipient

**Approval destination**：
从 PersonaBot 的外部连接器中选出的 IM 会话（私聊或群聊），Host 会把每个已提交的审批请求发到这里。收到请求不等于有权决定。
_避免使用_：approver、notification channel、webhook

**Profile popover**：
ADR-0085 中已退役的呈现形态：头像旁的紧凑预览及固定卡片偏好不再使用。「查看资料」直接进入 Profile view（#2017）。
_避免使用_：menu、dropdown、tooltip、card stack

**Profile view**：
PersonaBot 或 Group Profile 在消息面板中的详情视图，暂时替换会话历史和输入区。返回聊天会恢复这些内容，不改变其他面板。
_避免使用_：独立面板、工作区标签页、inspector、settings

**Profile Card**：
PersonaBot 或 Group Profile 中一个已注册的 component，具有稳定 id、label、order、scope、visibility rule，以及 compact 与 full 两种 renderer，可用于展示信息、提供 control，或同时承担两者。可用的卡片直接显示在 Profile view 中，不再固定到独立预览。
_避免使用_：widget、tile、gadget、Panel

**Client bridge**：
Web Client 用于读取 PersonaBot 并调用各自独立 mutation command 的 RPC surface，不与 Client 共享 Host service。
_避免使用_：remote、IPC、gateway

**This Host**：
界面中文为“本机”。为 Human 正在使用的客户端页面提供服务的那台 Host。手机 App 没有 This Host。
_避免使用_：local computer、this computer、本地电脑

**Remote Host**：
界面中文为“远程”。客户端通过设备配对连上、而不是为它提供页面的 Host。手机连的每台 Host 都是 Remote Host；对 Host A 上的浏览器来说，Host B 是 Remote Host。
_避免使用_：Computer、其它电脑、machine、server、peer

**Paired Device**：
持有某台 Host 发放的独立、可撤销凭据的客户端：一个手机 App，或一个 origin 上的一个浏览器 profile。它以唯一一个 Human ID 的身份读取并操作那台 Host，但从不承载 PersonaBot，也不中转其它 Host。
_避免使用_：phone（指所有设备时）、session、Host

**Host sign-in link**：
界面中文为“Host 登录链接”。由 Host 生成的链接或二维码，提供账密登录所需的 Host 线路和身份指纹。Human 使用自己的 Member Credential 登录。
_避免使用_：配对邀请、设备授权

**Host Relationship**：
两个 Host 之间持久且明确授权的双向关系，支持的 Client 据此取得各自独立的设备授权。它不同于账号注册、连接线路、单个设备授权或 Bot Collaboration Network 成员资格。
_避免使用_：共享远程凭据、Host Feed 镜像、Bot 协作准入

**Host Connection Route**：
Client 到达 Host 的一种方式，例如 LAN、Tailscale 或 Tunnel；多条线路保留同一 Host 身份，不授予账号归属或设备权限。
_避免使用_：Environment、以 Host 指代地址、设备授权

**Host Feed**：
一台 Host 向一个已认证客户端提供的全部实时状态：名单、头像、activity、未读、Activity 和会话。每个客户端都通过同一个 Host Feed 读取每一台 Host，包括 This Host；新增要同步的状态，就是给 Host Feed 加一项。
_避免使用_：sync、mirror、replica、bridge state

**Device Notification Preference**：
某个 Paired Device 希望某台 Host 就哪些 Activity 项提醒它。偏好由设备拥有并保存；Host 只保留一份副本，用来决定给这台设备发什么。
_避免使用_：Host 通知设置、push settings、mute（指 Channel 时）

**Bot Settings**：
BotHarness 自有的 modal（Bot 设置），承载 profile 级的 BotHarness 配置，按自己 sidebar 中的 Bot Settings section 组织。单个 PersonaBot 或单个 Channel 的配置不在这里，而属于频道设置或对应的运行操作面板。DSH 自带的设置 modal 称为 DSH settings；其中的 Bot 设置 项只负责指向 Bot Settings，App 凭据仍留在 DSH settings。
_避免使用_：Settings UI、settings page、preferences、admin panel、dashboard、web console

**Bot Settings section**：
Bot Settings 的一个 sidebar 目的地：稳定的 id、label、order，以及渲染一组内聚的 profile 级设置的 renderer。sidebar 的一页可以用标签页放几个 section；每个 section 仍有自己的 id、权限和 deep link。
_避免使用_：page、settings item、Panel

**Prompt Part**：
Bot 的 System Prompt 或每轮模板里一段有名字的行为文字，例如怎样汇报进度，Human 可以改写。它周围的工具、投递和 Inbox 契约不是 Prompt Part，保持固定（ADR-0263）。
_避免使用_：prompt section（DSH 的一个 System Prompt 分段包含多个 part 和固定的契约文字）、template

**Prompt Preset**：
Profile 里一组具名的 Prompt Part 文字。每个 part 按 Bot 依次取自 Bot 自己的改写、它选的预设、全局预设，最后是内置文字。运行中的 Session 一直使用开始时的文字，直到压缩或新的 Session。
_避免使用_：system prompt preset、Model Preset（选择模型的预设）、persona

**Access policy**：
每个 PersonaBot 各自维护、允许访问它的 user 与 Chat 列表。
_避免使用_：whitelist、permissions、ACL

**Credential reference**：
指向 Host 的 DSH Credentials Service 所保存私密信息的不透明引用。拥有该能力的应用定义授权范围：既有应用凭据按 IM 应用，私密输入按 PersonaBot 与账号。Agent 只获得引用和配置状态；受保护的消费者在 Host 内解析原值，不将原值返回 Chat 或模型（Spec #1378）。
_避免使用_：secret、API key、token

### 遥测与推广活动

**Message Feedback**：
依据 ADR-0256，Human 从一条 Channel 消息发起评价；仅好／不好、可选标签、脱敏短评、随机编号与版本发送到 PostHog。对话与执行诊断仅提供本地下载，由 Human 自行决定是否发送，独立于匿名 Telemetry。
_避免使用_：Telemetry、多选消息导出、自动错误上报

**Mobile Telemetry**：
Expo 手机应用内默认开启、可在设置底部关闭的粗粒度统计，独立于 Host 统计。只观察配对、实时连接和首次聊天结果，不拥有产品权威，不包含聊天内容或领域标识（[ADR-0214](docs/decisions/mobile.md#adr-0214)）。

**Mobile Install ID**：
启用统计时保存在手机上的随机统计 UUID，与 Host Install ID、配对设备身份、Human 账号及网站访客均独立。关闭统计会清除标识和待发队列，再开启生成新标识；系统恢复应用数据可能恢复已保存的选择与标识。

**Telemetry**：
Host 发送到项目分析服务的匿名产品使用事件，默认开启，可用插件配置 `telemetry: false`、`DO_NOT_TRACK=1` 或 `BOTHARNESS_TELEMETRY=0` 关闭。从不包含名称、Memory、对话内容、路径或 IP 地址（ADR-0132）。每个事件都登记在 tracking plan 中，命名为 `category:object_action`，`source` 为 `host`（ADR-0270）。
_避免使用_：追踪、分析 SDK、崩溃上报器

**Active Day**：
一次安装被使用的 Host 本地日：当天第一次进入 Bot 模式、Human 发消息或 IM 消息时发送一次 `app:active_day_start`（ADR-0270）。DAU、WAU、MAU 按有 Active Day 的安装计数；只是 Host 在线不算。
_避免使用_：在线日、daily usage

**Install ID**：
插件安装首次启动时随机生成、附在其 Telemetry 上的标识。它标识一次安装而不是某个 Human，也从不与官网访客关联。
_避免使用_：用户 ID、设备 ID、机器 ID

**Campaign**：
一次宣发（例如一次发布），把为它创建的 Campaign Link 归为一组；其 slug 即 `utm_campaign`。
_避免使用_：广告、促销

**Campaign Link**：
`go.botharness.ai` 上对应 Campaign 中某一条帖子或视频的短链，带有平台和媒体类型；访问时重定向到官网并附上 UTM 参数，同时计入点击。
_避免使用_：短网址、UTM 链接、邀请链接

### Sessions panel（会话面板）

查看已有 Session 的唯一会话 surface（`sessions`，TextQuote 图标）；在两层目标布局中，它是消息面板内的 Channel subpanel（ADR-0221）。PersonaBot 私聊固定查看该 Bot；群聊默认查看「当前频道」，即原始 Source Event 属于该群的 Assignment，跨负责 Bot 展示。Human 可以明确选择可访问的群成员 Bot，查看其 Orchestrator 与 Assignment Session，且不改变当前聊天。范围是按频道保存的本地视图偏好，与历史筛选及工作区分组独立。它不创建 Assignment、不发送执行请求；唯一的执行控制是对运行中行的 Session Stop 和 Bot Stop。旧工作面板退役；「活动」仍负责 Human 待处理事项与审批。见 ADR-0220。

会话面板默认跟随当前频道时不重复显示范围标签；群聊范围选择收进视图选项菜单，仅显式指定 Bot 时在标题栏显示 `Bot · 名称`。

### 移动端页面

手机上能导航到的页面。页面按它的职能命名，iOS 和 Android 用同一个名字；各平台怎么画由 `apps/mobile/DESIGN.md` 决定。页面里更深的子页（如 Bot 的 Memory、Settings 的子页）直接用它们的标题，不算术语。上文的 PersonaBot Profile 和 Group Profile 也是移动端页面，从 Conversation screen 的 header 进入。

**Chats**：
列出 DM 和 Channel 的 tab：来自当前 Computer 或云端工作区，选 All 时来自所有在线的已配对 Computer 和可用的云端工作区；Human 从这里打开 Conversation screen。
_避免使用_：首页、会话列表、Chat list

**Activity tab**：
显示 Activity 的 tab。
_避免使用_：通知 tab、收件箱

**Sessions tab**：
手机上可选开启的 Host Session tab。根页面取决于 Session navigation style：Drawer 样式是 New Session screen，已有 Session 列在 Session drawer 里；Stacked 样式是 Session 列表。每台手机的落点设置决定启动时和从其他 tab 回来时打开哪里。
_避免使用_：Session 列表 tab、Sessions 页

**New Session screen**：
Sessions tab 的空白状态：Human 在这里选电脑环境和工作目录，并写下新 Session 的第一句话。第一句话发出之前，这个 Session 并不存在。
_避免使用_：创建 Session 表单、空白 Session

**Session drawer**：
Session 抽屉。Sessions tab 的左侧模态导航抽屉（Android `ModalNavigationDrawer` ↔ iOS 原生复刻），在抽屉式 Session 根页面任意位置右滑或点 header 按钮打开，列出当前 Environment Scope 下的 Session，带搜索、排序和筛选。选中一行会替换 Sessions tab 的当前内容。
_避免使用_：Session 侧边栏、Session 列表页、Host drawer

**Session navigation style**：
Session 导航方式。手机本地偏好，决定 Sessions tab 怎样在 Session 间移动：抽屉式（默认；New Session screen 是根页面，Session drawer 列出 Session，选中后替换内容、没有返回）或列表式（Session 列表是根页面，选中后 push 进入、有返回）。两种方式下进入 Session 后 tab island 都常驻。
_避免使用_：Session 模式、布局模式

**Tob entry bar**：
已停用（Tob 决策 §2，#5198）。Chats 上长得像 Composer 的点击区域已由 **Pinned tab** 取代；Chats 不再有 Composer 形状的栏。
_避免使用_：Tob 输入框、快捷输入框、下拉进 Tob

**Pinned tab**：
固定对话 tab（#5191、#5195）。手机端 tab 栏中的一个位置，每个 Environment 绑定一个对话（Bot DM、Channel 或真人 DM），显示其头像和未读数，点击作为独立 tab 打开。默认绑定内置 Tob 的 DM（没有时用最近的对话），跟随 Environment Scope，取代 Tob 入口栏与 Tob 模式。在 设置 → 标签栏 中可拖动调整 tab 顺序，并为当前 Environment 选择绑定的对话（#5196）。
_避免使用_：Tob tab、收藏、快捷 tab

**Settings**：
手机本地偏好，以及 Human 的账号、模型、用量和存储所在的 tab。
_避免使用_：偏好页、齿轮菜单

**Environment sheet**：
环境选择 sheet。从 Settings 的「环境设定」分组或 Chats header 的环境名打开的底部 sheet，列出 All、已配对的 Computer 和云端工作区，同时为 Chats、Activity 和 Sessions 设置 Environment Scope（ADR-0364）。
_避免使用_：Workspace panel、Workspace drawer、Host drawer、Host chip、侧边栏

**Conversation screen**：
会话页。显示一个 DM 或 Channel 的页面：顶部 header、Conversation Timeline，以及 Human 能发言时的 Composer（只读的 Bot-to-Bot DM 没有）。Tob Mode 打开的也是这个页面。
_避免使用_：Chat、聊天页、聊天详情

**Conversation Timeline**：
会话时间线。Conversation screen 里按顺序滚动显示一个会话的消息和活动行的呈现层。它只显示 Messaging 的事实，只持有可丢弃的缓存，从不是消息存储。
_避免使用_：聊天列表、消息列表（单独使用）、FlatList、Recycler

**Composer**：
输入栏。Conversation screen 底部 Human 写消息、发送消息的输入区域。
_避免使用_：输入框、文本框（单独使用）

**Computer viewer**：
以实时视频显示 Bot 的 Computer，并让 Human 观看或接管的页面。
_避免使用_：远程桌面、屏幕共享

**Browser viewer**：
实时显示 Bot 的 Browser，并让 Human 观看或接管的页面。
_避免使用_：web view、内置浏览器

**Call screen**：
与 Bot 进行语音或视频通话的全屏页面。
_避免使用_：通话页、通话浮层

**Pairing**：
把手机与 Computer 配对，或加入云端工作区的流程。
_避免使用_：登录、设置向导

### 交付与验证

**Authoring Check（编写期检查）**：
编写改动的 agent 在写代码时对自己的改动运行的确定性检查，例如 lint 或 typecheck。它提供快速反馈，但从不被当作改动可以合入的证明。
_避免_：pre-push hook、本地 CI

**Merge Gate（合并门禁）**：
决定一个已入队的 pull request 能否进入 `main` 的唯一权威。只有 Candidate Commit 的 Verification Run 通过才放行。它不评判审查，把 pull request 入队就是批准。GitHub 上显示的结果只是 Merge Gate 的反映，不是门禁本身。
_避免_：required check（指门禁本身时）、CI 绿了

**CI Plan（CI 计划）**：
一次改动需要的 Verification Job 集合，由改动路径确定性地推导出来。
_避免_：测试计划、任务列表

**Verification Job（验证任务）**：
CI Plan 中的一项确定性检查，结果由它自己的退出状态和记录下的输出决定，而不是由 agent 的描述决定。
_避免_：CI 步骤、agent 检查

**Candidate Commit（候选提交）**：
把已入队 pull request 的 head 合并到 `main` 当前 tip 得到的提交。它通过 Merge Gate 后，`main` 就变成这个提交；如果 `main` 先动了，就重新生成并检查新的 Candidate Commit。
_避免_：PR head（指被测对象时）、merge ref

**Verification Run（验证运行）**：
对一个提交执行一次 Verification Job：Merge Gate 针对 Candidate Commit，Post-merge Verification 针对 `main` 的 tip，并为每个选中的任务记录结果。
_避免_：CI run（未指明被测提交时）、本地 CI 评论

**Merge Queue（合并队列）**：
已入队 pull request 的有序列表，Merge Gate 逐个检查它们的 Candidate Commit 并合入 `main`。
_避免_：CI 队列、本地 CI 队列

**Post-merge Verification（合并后验证）**：
对已经在 `main` 上的提交做的验证，覆盖 Merge Gate 之外的所有检查。确定性失败会被定位到引起它的提交并 revert；不确定的失败只告警。它从不挡住合并。
_避免_：nightly CI（当它也在每次合入后运行时）

**Pre-merge Evidence（合并前证据）**：
改动权限的 pull request 入队前必须具备的、来自真实运行环境的记录结果。它绑定已审查的 head，在 Merge Gate 之外运行；不确定的结果不算数。
_避免_：安全门禁、手动 QA 说明

**Gate Identity（门禁身份）**：
Merge Gate 报告结果和推进 `main` 时使用的专用身份，任何人或 agent 都不使用它。
_避免_：管理员绕过、bot token

**Delegated Landing（代为合入）**：
在 Gate Identity 还不能自己推进 `main` 时，由 Vain 代替它推送已检查的 Candidate Commit。Run Ledger 会把它记为代为合入。
_避免_：管理员合并、手动合并

**Flake Event（不稳定事件）**：
同一个 Verification Job 中，某个测试失败后在唯一一次重跑中通过的记录。
_避免_：重试、侥幸通过

**Quarantined Test（隔离测试）**：
通过一次经过审查、写明负责人的改动，从能挡住合并或触发 revert 的检查中移出的测试。它仍然继续运行并报告结果。
_避免_：跳过的测试、禁用的测试

**Capacity Pool（容量池）**：
一台机器的算力槽位，由 CI 与开发工作共用，按规则租出而不是固定划分。
_避免_：CI 机器、heavy 槽（指池本身时）

**Slot Lease（槽位租约）**：
把容量池中的一个槽位在一段时间内授予某个 CI 任务或开发任务。正在运行的工作会一直持有租约直到结束。
_避免_：锁、预留（指算力时）

**Infrastructure Failure（基础设施失败）**：
因为机器杀掉了任务或资源耗尽而结束的 Verification Job，而不是因为改动有问题。它从不计入该 pull request 的失败。
_避免_：不稳定失败、CI 失败（指这种情况时）

**Run Ledger（运行账本）**：
Verification Run 的只追加记录，是结果的事实来源。GitHub 上的 status 和评论都是它的投影。
_避免_：CI 日志、PR 评论（作为记录时）

### 原生 UI 组件

iOS 工作区切换采用应用自定义的常驻导航页面，由 `PagerView` 的显式后端连接原生 UIKit `UIPageViewController`：工作区在左，之后依次为完整聊天列表与底部导航、上次聊天、资料页。Android 保留原导航抽屉。详见 `apps/mobile/DESIGN.md` 的 iOS workspace panel。

讨论界面时说出平台自己的组件名，而不是描述它长什么样。Android 的名称来自 [Material 3 glossary](https://m3.material.io/foundations/glossary) 与 [Material 3 components](https://m3.material.io/components) 索引，代码名来自 [Compose Material 3](https://developer.android.com/reference/kotlin/androidx/compose/material3/package-summary)。Apple 没有单独的 glossary 页面；与之对应的是 [HIG Components](https://developer.apple.com/design/human-interface-guidelines/components) 索引（Content、Layout and organization、Menus and actions、Navigation and search、Presentation、Selection and input、Status、System experiences 八类），代码名来自 [SwiftUI](https://developer.apple.com/documentation/swiftui) 与 [UIKit](https://developer.apple.com/documentation/uikit)，行文拼写以 [Apple Style Guide](https://support.apple.com/guide/applestyleguide/welcome/web) 为准。某个界面用哪个组件、读哪一层 token，由 `apps/mobile/DESIGN.md`、[#3002](https://github.com/BotHarness/DeepSeekBot/issues/3002) 与 [ADR-0266](docs/decisions/mobile-ui.md#adr-0266) 决定。

**Component term**：
平台设计系统给组件起的确切名称：Android 用 Material 3 名称，iOS 用 HIG 名称；中英文术语表里都写英文原名。代码中用 API 名（`ModalBottomSheet`、`.sheet`），行文中用设计名（modal bottom sheet、sheet）。
_避免使用_：弹窗、弹框、浮层、下拉框、抽屉（单独使用）、底部那个、popup、popover（除非确指 iOS popover）、modal、overlay、panel、dropdown（单独使用）

**Counterpart**：
另一个平台上承担相同职能的组件，见下表。对应组件共享的是职能，不是外观或 API：两边各自保持平台默认外观与行为。没有对应组件的职能要明说没有，而不是借用另一个平台的组件。
_避免使用_：等价组件、同一个组件、某某的 iOS 版

**Native component**：
由平台自身工具包（Compose Material 3、SwiftUI 或 UIKit）绘制的组件，经原生导航、`@expo/ui` 或本地 Expo module 接入。
_避免使用_：看起来像原生的 view、RN 仿制品（指原生组件时）

**Look-alike**：
用 React Native view 模仿原生组件画出来的界面。它是待迁移的债务，不是一种选择（#3002）。
_避免使用_：原生组件、自定义组件

**Custom surface**：
没有原生组件能承担其职能、由应用自绘的界面，必须在 `DESIGN.md` 写明理由才保留：消息气泡、流式文本显现、Computer 视频画布及其远程键盘，以及 iOS tab island（[ADR-0235](docs/decisions/mobile-ui.md#adr-0235)）。
_避免使用_：仿制品（指已记录的自定义界面时）

**Navigation bar**：
是两个不同的组件。Android 上，Material 3 navigation bar 是底部的顶级目的地栏（iOS 对应：tab bar）。iOS 上，navigation bar 是顶部带标题、Back 和 toolbar item 的栏（Android 对应：top app bar）。必须说明指哪个平台的 navigation bar。
_避免使用_：底栏、顶栏 / header（平台讨论中）、不带平台的 nav bar、导航栏（不带平台时）

**Expo UI `Host`**：
`@expo/ui` 中把 Compose 或 SwiftUI 内容嵌入 React Native 并承载其主题（`seedColor`、`colorScheme`）的 view。它与产品术语 **Host** 无关；始终写作 Expo UI `Host` 或 `<Host>`。
_避免使用_：单独的 Host（指 Expo UI view 时）

**Platform design language**：
Android 上是 Material 3 及其 Expressive 更新；iOS 26 及以后是 Liquid Glass。它们的 token 词汇就是 [ADR-0266](docs/decisions/mobile-ui.md#adr-0266) 的平台层：Android 的 Material colour roles（`useMaterialRoles()`）与 type styles（`materialType`）；iOS 的 semantic system colours（`systemColors`）、Dynamic Type text styles（`systemType`）与 tint。图标在 Android 用 Material Symbols，在 iOS 用 SF Symbols。
_避免使用_：Material You（动态取色以外）、毛玻璃、玻璃拟态、Android 上的 iOS 风格、iOS 上的 Material 风格

按职能列出的对应组件。Android 列用 Material 3 名称，iOS 列用 HIG 名称，API 列给出代码名。「—」表示该平台没有承担此职能的组件。

| 职能                              | Android (Material 3)                                          | Compose                                                                         | iOS (HIG)                                                                              | SwiftUI · UIKit                                                                                                    |
| --------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 当前内容的上下文筛选              | Modal side sheet                                              | 原生 modal side-sheet 容器                                                      | Inspector（窄屏 iPhone 适配为 Sheet）                                                  | `.inspector(isPresented:content:)`                                                                                 |
| 当前界面的标题与操作              | Top app bar (small, center-aligned, medium/large flexible)    | `TopAppBar`, `CenterAlignedTopAppBar`, `MediumFlexibleTopAppBar`                | Navigation bar (HIG Toolbars)                                                          | `NavigationStack` + `.toolbar`, `.navigationTitle` · `UINavigationBar`                                             |
| 手机上切换顶级目的地              | Navigation bar                                                | `NavigationBar`, `NavigationBarItem`                                            | Tab bar                                                                                | `TabView` · `UITabBarController`                                                                                   |
| 宽窗口上的目的地                  | Navigation rail（M3 Expressive 中 expanded rail 取代 drawer） | `NavigationRail`, `WideNavigationRail`                                          | Sidebar                                                                                | `NavigationSplitView` · `UISplitViewController`                                                                    |
| 在内容旁露出一个面板              | Navigation drawer (dismissible or modal)                      | `DismissibleNavigationDrawer`, `ModalNavigationDrawer`                          | —（Mail 模式：面板是导航栈的根，由 interactive pop 手势露出）                          | `NavigationStack` root · `interactiveContentPopGestureRecognizer`                                                  |
| 当前页面的常用操作                | Toolbar (docked or floating)                                  | `HorizontalFloatingToolbar`, `FlexibleBottomAppBar`                             | Toolbar                                                                                | `ToolbarItem(placement: .bottomBar)` · `UIToolbar`                                                                 |
| 唯一的主创建操作                  | FAB, extended FAB                                             | `FloatingActionButton`, `ExtendedFloatingActionButton`                          | —（用 toolbar item）                                                                   | `ToolbarItem`                                                                                                      |
| 多个相关的创建操作                | FAB menu                                                      | `FloatingActionButtonMenu`                                                      | Pull-down button                                                                       | `Menu`                                                                                                             |
| 在当前上下文之上完成一个限定任务  | Modal bottom sheet                                            | `ModalBottomSheet`                                                              | Sheet (form sheet, page sheet, with detents)                                           | `.sheet` + `.presentationDetents` · `UISheetPresentationController`                                                |
| 与界面内容并存的补充内容          | Standard bottom sheet                                         | `BottomSheetScaffold`                                                           | 不带遮罩的 sheet（最大未变暗 detent）                                                  | `.presentationBackgroundInteraction`                                                                               |
| 全屏任务                          | Full-screen dialog                                            | `Dialog`（全屏属性）                                                            | Full-screen modal                                                                      | `.fullScreenCover` · `UIModalPresentationStyle.fullScreen`                                                         |
| 重要提示或确认                    | Dialog (basic dialog)                                         | `AlertDialog`                                                                   | Alert                                                                                  | `.alert` · `UIAlertController(.alert)`                                                                             |
| 响应用户动作给出的选项            | Menu，或放操作的 modal bottom sheet                           | `DropdownMenu`, `ModalBottomSheet`                                              | Action sheet                                                                           | `.confirmationDialog` · `UIAlertController(.actionSheet)`                                                          |
| 从按钮或 ⋮ / ⋯ 打开的命令         | Menu (dropdown menu)                                          | `DropdownMenu`, `DropdownMenuItem`                                              | Pull-down button (⋯ More)                                                              | `Menu` · `UIButton.menu` + `showsMenuAsPrimaryAction`                                                              |
| 长按某一项时针对它的操作          | 锚定在该项上的 menu                                           | `DropdownMenu`                                                                  | Context menu                                                                           | `.contextMenu` · `UIContextMenuInteraction`                                                                        |
| 就地选择一个值                    | Exposed dropdown menu                                         | `ExposedDropdownMenuBox`                                                        | Pop-up button                                                                          | `Picker` + `.pickerStyle(.menu)` · `UIButton.changesSelectionAsPrimaryAction`                                      |
| 一个主操作加几个相关备选          | Split button                                                  | `SplitButtonLayout`                                                             | 带 primary action 的 pull-down button                                                  | `Menu(primaryAction:)`                                                                                             |
| 在内容中切换 2–5 个并列视图或选项 | Button group（segmented button 为旧版）                       | `ButtonGroup`, `ToggleButton`, `SingleChoiceSegmentedButtonRow`                 | Segmented control                                                                      | `Picker` + `.pickerStyle(.segmented)` · `UISegmentedControl`                                                       |
| 在一个界面内跨视图组织内容        | Tabs (primary, secondary)                                     | `PrimaryTabRow`, `SecondaryTabRow`, `Tab`                                       | Segmented control（tab views 是 macOS 组件）                                           | `Picker` + `.pickerStyle(.segmented)` · `UISegmentedControl`                                                       |
| 一个操作                          | Button: filled, filled tonal, outlined, elevated, text        | `Button`, `FilledTonalButton`, `OutlinedButton`, `ElevatedButton`, `TextButton` | Button: bordered prominent, bordered, borderless；iOS 26 上为 glass prominent 与 glass | `.buttonStyle(.borderedProminent / .bordered / .borderless / .glassProminent / .glass)` · `UIButton.Configuration` |
| 仅图标的操作                      | Icon button (standard, filled, tonal, outlined)               | `IconButton`, `FilledIconButton`, `FilledTonalIconButton`, `OutlinedIconButton` | 带 SF Symbol 的 button（栏中为 toolbar item）                                          | `Button` + `Image(systemName:)` · `UIBarButtonItem`                                                                |
| 带开关状态的仅图标操作            | Icon toggle button (standard, filled, outlined)               | `IconToggleButton`, `FilledIconToggleButton`, `OutlinedIconToggleButton`        | 带 SF Symbol 和 selected trait 的 button                                               | `Button` + `.accessibilityAddTraits(.isSelected)`                                                                  |
| 筛选内容                          | Filter chip                                                   | `FilterChip`                                                                    | Toggle (button style)                                                                  | `Toggle` + `.toggleStyle(.button)`                                                                                 |
| 建议或上下文操作、已输入的值      | Assist, suggestion and input chips                            | `AssistChip`, `SuggestionChip`, `InputChip`                                     | —（搜索范围用 search tokens）                                                          | `.searchable(text:tokens:)`                                                                                        |
| 开关一项设置                      | Switch                                                        | `Switch`                                                                        | Toggle (switch style)                                                                  | `Toggle` · `UISwitch`                                                                                              |
| 在列表中单选                      | Radio button                                                  | `RadioButton`                                                                   | 带 checkmark 的列表行（inline picker）                                                 | `Picker` + `.pickerStyle(.inline)` · `UITableViewCell.accessoryType = .checkmark`                                  |
| 多选                              | Checkbox                                                      | `Checkbox`, `TriStateCheckbox`                                                  | 带 checkmark 的列表行（checkbox 是 macOS 组件）                                        | `List(selection:)` · `.checkmark` accessory                                                                        |
| 在范围内取值                      | Slider                                                        | `Slider`, `RangeSlider`                                                         | Slider                                                                                 | `Slider` · `UISlider`                                                                                              |
| 输入文本                          | Text field (filled, outlined)                                 | `TextField`, `OutlinedTextField`, `SecureTextField`                             | Text field；长篇多行文本用 text view                                                   | `TextField`, `SecureField`, `TextEditor` · `UITextField`, `UITextView`                                             |
| 搜索                              | Search (search bar, search view)                              | `SearchBar`, `DockedSearchBar`, `ExpandedFullScreenSearchBar`                   | Search field                                                                           | `.searchable` · `UISearchController`                                                                               |
| 选择日期或时间                    | Date picker, time picker                                      | `DatePicker`, `DatePickerDialog`, `TimePicker`                                  | Picker (date picker: compact, wheels, graphical)                                       | `DatePicker` · `UIDatePicker`                                                                                      |
| 一组相关内容或设置的行            | List (list items, one- to three-line)                         | `ListItem`, `LazyColumn`                                                        | Lists and tables（设置用 inset grouped）                                               | `List`, `Form`, `Section` · `UICollectionView` list, `UITableView`                                                 |
| 关于单一主题的内容与操作          | Card (elevated, filled, outlined)                             | `Card`, `ElevatedCard`, `OutlinedCard`                                          | —（inset grouped list 的一个 section）                                                 | `Section`                                                                                                          |
| 分隔各组                          | Divider                                                       | `HorizontalDivider`                                                             | Separator                                                                              | `Divider` · 列表行 separator                                                                                       |
| 图标上的计数或状态                | Badge                                                         | `Badge`, `BadgedBox`                                                            | Badge（tab bar item 与 app 图标上）                                                    | `.badge` · `UITabBarItem.badgeValue`                                                                               |
| 短暂等待                          | Loading indicator                                             | `LoadingIndicator`                                                              | Progress indicator (activity indicator, indeterminate)                                 | `ProgressView()` · `UIActivityIndicatorView`                                                                       |
| 已知进度                          | Progress indicator (linear, circular)                         | `LinearProgressIndicator`, `CircularProgressIndicator`                          | Progress indicator (progress bar)                                                      | `ProgressView(value:)` · `UIProgressView`                                                                          |
| 刷新列表                          | Pull to refresh                                               | `PullToRefreshBox`                                                              | Refresh control                                                                        | `.refreshable` · `UIRefreshControl`                                                                                |
| 关于应用过程的简短消息            | Snackbar                                                      | `Snackbar`, `SnackbarHost`                                                      | —                                                                                      | —                                                                                                                  |
| 元素的标签或提示                  | Tooltip                                                       | `TooltipBox`, `PlainTooltip`                                                    | iPhone 上没有（help tag 属于 macOS 与 iPadOS 指针）                                    | —                                                                                                                  |
| 横向滚动浏览一组项目              | Carousel                                                      | `HorizontalMultiBrowseCarousel`                                                 | Collection；有序页面用 page control                                                    | `ScrollView(.horizontal)`, `TabView` + `.tabViewStyle(.page)` · `UICollectionView`, `UIPageControl`                |
| 返回                              | 系统 Back 与 predictive back；top app bar 的 navigation icon  | `BackHandler`, `PredictiveBackHandler`                                          | Back button 与 interactive pop（边缘或内容区滑动）                                     | `NavigationStack` · `UINavigationController`                                                                       |
| 应用外仍在进行的通话              | Ongoing call notification (of a foreground service)           | `Notification.CallStyle.forOngoingCall`                                         | Live Activity (Lock Screen and Dynamic Island)                                         | ActivityKit `Activity` · `expo-widgets`                                                                            |

本应用当前的配对（`apps/mobile/DESIGN.md`、#3002）：

- 按钮：主要 → filled ↔ bordered prominent（iOS 26 为 glass prominent）；次要与 tonal → filled tonal ↔ bordered（glass）；文本 → text button ↔ borderless；危险 → 使用 Material error 颜色的 filled ↔ destructive role。
- Sheet：Android `ModalBottomSheet` ↔ iOS 带 detents 的 form sheet（经 Expo Router 的 `presentation: 'formSheet'`，或 `@expo/ui` 的 SwiftUI `BottomSheet`）。
- 应用外的 Bot 通话：Android ongoing call notification（`Notification.CallStyle`）加上显示在其他应用上层的自定义通话悬浮球 ↔ iOS Live Activity（ADR-0305）。
- Chats 的「-1 屏」：Android `DismissibleNavigationDrawer` ↔ iOS 相邻的常驻导航页面：工作区、完整聊天列表及底部导航、上次聊天与资料页，通过 `PagerView` 的显式 UIKit `UIPageViewController` 后端连接。
- 顶级导航：Android navigation bar 加创建 FAB ↔ iOS tab island 及其 **+**（自定义界面，[ADR-0235](docs/decisions/mobile-ui.md#adr-0235)）。
- 活动与工作区标签页：Android primary tabs（`PrimaryTabRow`）。
- 设置页：Android 分段列表的 list item ↔ iOS inset grouped list（SwiftUI `Form`，配 `Section`、`Label`、`Toggle`、menu 样式 `Picker`、`LabeledContent`），统一经由 `SettingsForm`。
