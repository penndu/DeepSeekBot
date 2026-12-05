# DeepSeekBot 更新日志

这里记录 DeepSeekBot 值得关注的变化。添加或发布条目前，请先阅读
[Release Ledger 贡献指南](docs/agents/changelog.md)。新的 Unreleased 条目先以
[变更碎片](changes/README.md) 提交，发版时再合入本文件。

## [Unreleased]

开发中的变化。

## [1.8.0] - 2026-12-05

Tobs 1.8.0 修复了 QQ 热修 Profile 的升级和重启后的限时问题恢复，并新增订阅引擎和团队管理。

#### 发布安排

以下是冻结的 Tobs 1.8.0 桌面候选版本所包含的变更。

#### Team + Settings（团队与设置）

<!-- prettier-ignore-start -->

**团队模式。** 一台 Host 现在可以像工作区一样多人使用。Owner 在 Team 工作台打开它，添加或邀请成员；每位成员在自己的电脑或手机上登录，有自己的账号、Bot、文件夹和 Memory。

- **成员与角色。** Owner、Admin、成员，以及由固定权限组成的自定义角色。改角色、登出或停用会立刻作用到已经打开的请求和实时页面。可以转交所有权，成员离开时可以转移其 Bot。
- **频道。** 公开、按角色或仅受邀。成员会自动加入自己能看到的频道。频道所有者决定谁能发言、加人、@ 和唤醒 Bot，谁能看到和处理审批。
- **Bot。** 默认私有，可以开放给所有人、指定角色或指定的人。模型和订阅账号按角色授权。
- **文件。** 每位成员有自己的文件夹；共享文件夹有受众范围。在 Linux 上，Owner 可以列出私有文件夹，成员的 Bot 看不到。
- **隔离（Linux）。** 装好 bubblewrap、slirp4netns 和 nftables 后，成员 Bot 的命令只能看到自己的文件夹，访问不到 Host 本机服务，运行时不带密钥类环境变量。在 macOS、Windows 或缺组件时，团队模式会标明是试用：成员 Bot 的命令可能读到这台电脑上的其他数据。使用订阅账号的 Bot 不在隔离范围内，所以已隔离的 Host 默认不让成员使用，除非 Owner 允许。
- 审批模型有单独的权限，Bot 也可以用自己的审批模型。
- 频道所有者、管理员和 Host Owner 可以把某个人移出私有频道（桌面、手机或 `deepseekbot channels remove-member`）。对方立刻失去访问，对方的 Bot 一起离开；角色或公开规则不会把对方加回，管理者可以再邀请。

**按环境设置。** 每个设置页都写明保存在这台设备还是某台 Host。环境切换器可以用同样的页面打开已配对的 Host，显示那台 Host 自己的值。发送键、聊天显示、动效、Bot 图标和常用固定项改为每台设备各自保存。每个 Bot 上会显示全局默认，以及哪些 Bot 有单独设置。`deepseekbot settings-catalog` 列出每一页、能改什么、谁能改。
- Team 工作台也能打开已配对的 Host。

**升级前。** 数据库只能向前升级，旧版本打不开，请先保留 Profile 备份。在已隔离的 Host 上，正在用订阅账号的成员 Bot 会停止回复，直到 Owner 允许或改用 API 模型。

**已知限制。** 界面语言仍是每台 Host 一个设置。容器里、以 root 运行的 Host 上的隔离没有测试。在已隔离的 Host 上，成员的 Bot 即使有「管理应用」权限，也不能在 Shell 里运行 `deepseekbot` 命令。

<!-- prettier-ignore-end -->

权限一变，相关的设置页和设置项马上出现或消失。

[设置权限变更](https://github.com/BotHarness/DeepSeekBot/pull/6046)

#### 手机端（iOS 和 Android，稍后发布）

手机版稍后单独发布（iOS 先通过 TestFlight）。iOS 的 TestFlight 构建与桌面版使用同一个冻结提交。

- 手机上的会话列表和顶部会显示该会话正在使用的引擎和订阅账号（[#5620](https://github.com/BotHarness/BotHarness/pull/5620)）。
- 修复 Android 从活动打开会话后的返回和点击操作，会话也会遵循标签栏设置（[#5631](https://github.com/BotHarness/BotHarness/pull/5631)）。
- 在手机的 Connect 账号页面管理已连接的电脑。解除绑定可腾出名额，电脑上的 Bot、聊天、文件和配对记录会保留。（[#4039](https://github.com/BotHarness/DeepSeekBot/issues/4039)）
- 在 Android 上，“选择和复制”打开消息原文，可用系统功能选中文字或复制全部。（[#4044](https://github.com/BotHarness/DeepSeekBot/issues/4044)）
- 手机开发版更新了 Expo 和数据库依赖。已有的开发版需重新构建。（[#4050](https://github.com/BotHarness/DeepSeekBot/pull/4050)）
- 恢复 Android 的消息菜单、代码复制和长按选择。（[#4044](https://github.com/BotHarness/DeepSeekBot/issues/4044)）
- 删除 Bot 时会归档其私聊，并从聊天列表移除。也可以用 CLI 归档旧版删除操作遗留的私聊（[#4038](https://github.com/BotHarness/DeepSeekBot/issues/4038)）。
- iOS 已关联电脑列表支持整行点击，点击行中央与点击文字一样可以选择电脑或打开解除关联确认（[#4039](https://github.com/BotHarness/DeepSeekBot/issues/4039)）。
- iOS 消息操作 sheet 在辅助功能大字号下支持原生纵向滚动，底部操作不再被裁掉，并避免代码原生 context menu 与消息 sheet 重复弹出（[#4046](https://github.com/BotHarness/DeepSeekBot/issues/4046)）。
- iOS 消息操作新增「选中复制」：消息操作 sheet 关闭后打开全屏原文页，保留 Markdown 与字面的 GenUI HTML，支持系统选区、原生返回和全部复制（[#4046](https://github.com/BotHarness/DeepSeekBot/issues/4046)）。
- iOS Channel 发言者头像改用 React Native 原生滚动监听及其生命周期，避免观察 UIKit 滚动属性时出现的 Channel 打开后原生退出问题（[#4052](https://github.com/BotHarness/DeepSeekBot/issues/4052)）。
- 操作 iOS GenUI 控件时暂停跟随最新消息，键盘打开后按当前输入框的实际位置避让聊天输入栏，保持上方输入框与下方多行文本框可见（[#4052](https://github.com/BotHarness/DeepSeekBot/issues/4052)）。
- iOS GenUI 大字操作区沿用卡片宽度，纵向按钮不再换列，避免按钮被挤成不可读的窄条（[#4052](https://github.com/BotHarness/DeepSeekBot/issues/4052)）。
- 拒绝会话切换后的延迟消息菜单动作，并在消息移除或变为清理占位时关闭原文页、清除选择，避免之后重新打开旧原文页（[#4052](https://github.com/BotHarness/DeepSeekBot/issues/4052)）。
- 修复当前 Expo SDK 58 开发菜单在 Xcode 27.0 上的编译兼容性；构建 SDK 不支持新版修饰器时保留账号工具栏的默认布局（[#4053](https://github.com/BotHarness/DeepSeekBot/issues/4053)）。
- 在浏览器或 App 中为已配对电脑选择固定连接地址，也可保持自动选择。手动地址失效时会明确提示，直到你恢复自动选择；切换会保留进行中的请求，不影响其他客户端（[#4077](https://github.com/BotHarness/DeepSeekBot/issues/4077)）。
- 成功更新地址后，在配对页面关闭期间保留原有内容，避免 iOS 表单关闭后出现布局错误（[#4079](https://github.com/BotHarness/DeepSeekBot/issues/4079)）。
- Android 消息菜单将多个下载项收为一个带数量的入口，并通过可滚动附件列表展示文件名、类型和大小；直接点文件仍分享对应原件（[#4102](https://github.com/BotHarness/DeepSeekBot/issues/4102)）。
- 从聊天或资料页文件列表分享附件时，保留对应 Host 的连接直到系统分享结束；暂时禁用回复手势时不再重建已加载的消息图片（[#4103](https://github.com/BotHarness/DeepSeekBot/issues/4103)）。
- 返回手机 App 时先检查现有实时连接，健康连接继续复用，避免重新订阅聊天；Android 短暂断线时保留语音输入按钮的位置（[#4103](https://github.com/BotHarness/DeepSeekBot/issues/4103)）。
- 两台电脑核对身份并批准一次双向关系后，可通过各自独立的客户端凭据查看对方频道、发送消息；断开关系撤销由此签发的权限，保留独立配对设备。关系管理仅属于当前 Owner，并遵守 Team、私有 Bot 和 Owner 转移边界；成员页面不恢复 Owner 保存的远端凭据（[#4110](https://github.com/BotHarness/DeepSeekBot/issues/4110)）。
- 电脑缺少返回地址时保留已批准关系，分别检查两个方向；复用已准备线路恢复访问，无需重新批准，也不更换固定的 Host 身份（[#4112](https://github.com/BotHarness/DeepSeekBot/issues/4112)）。
- Client 取消登记且同步回复丢失时保留已激活关系；恢复地址期间链接过期仍保留已接受的私有准入；准备返回线路前关闭手机配对（[#4112](https://github.com/BotHarness/DeepSeekBot/issues/4112)）。
- 旧探测晚到时保留已恢复线路；回程探测确认对端断开时撤销授权；Client 登记会尝试两个已准入的私有入口（[#4112](https://github.com/BotHarness/DeepSeekBot/issues/4112)）。
- 对方离线时也能断开电脑关系：本机访问立即停止，待确认撤销跨重启保留并有限重试，主动断开后不再自动登记；移除当前 Host 时回到「全部」并保护未保存设置（[#4113](https://github.com/BotHarness/DeepSeekBot/issues/4113)）。
- 在环境面板浏览已连接的电脑，聊天和事项共用已保存的全部或单台电脑筛选；全部按最近消息混排各来源频道，置顶菜单与选择顺序保持正确，待处理指示也遵循同一筛选；环境行沿用频道列表的悬停、选中与设置菜单交互，面板内不叠加额外留白，电脑选择器垂直居中；离线电脑保留已加载内容并提供重新连接入口（[#4114](https://github.com/BotHarness/DeepSeekBot/issues/4114)）。
- 记录开发启动中断后空原生凭据写锁的已验证任务范围恢复方法（[#4114](https://github.com/BotHarness/DeepSeekBot/issues/4114)）。
- 已连接电脑的会话复用原有频道聊天，包括群组头像、Human 作者、Bot 读取状态与输入框；已有 Human 私聊显示在对应电脑的频道列表中，沿用人物图标；纯 Human 会话隐藏 Bot 控件，各电脑的文件、模型和工作区状态分别保留；重连保留当前聊天，读取失败可重试，离线拖入文件不会破坏草稿（[#4114](https://github.com/BotHarness/DeepSeekBot/issues/4114)）。
- 远端 Bot 的资料、模型、文件夹授权与审批模板复用现有聊天控件，操作交给原 Host（[#4118](https://github.com/BotHarness/DeepSeekBot/issues/4118)）。
- 移动端资料页的频道文件图标与聊天附件保持一致，统一文件类型颜色和已清理文件标识（[#4125](https://github.com/BotHarness/DeepSeekBot/issues/4125)）。
- iOS 与 Android 的账号环境连接失败新增「查看详情／复制诊断」，保留请求阶段、HTTP／网络类别及发生时间，不包含凭据或私有地址（[#4128](https://github.com/BotHarness/DeepSeekBot/issues/4128)）。
- iOS 和 Android App 可以通过邀请链接加入团队模式 Host：用一次性密码登录，在手机上设置新密码，并显示你在该 Host 上使用的账号。已登录的成员可以出示一次性配对码，让自己的另一台手机免密码登录（[#4146](https://github.com/BotHarness/DeepSeekBot/issues/4146)）。
- 团队成员可以通过 Host 托管的 Tailscale HTTPS 路线登录。邀请仅包含接受成员密码登录的路线，手动代理路线仍不受信任（[#4146](https://github.com/BotHarness/DeepSeekBot/issues/4146)）。
- 即使服务端显示电脑离线，手机也可以尝试连接；Connect 服务升级后由手机直接验证连通性，保留加密连接和同账号免指纹确认（[#4178](https://github.com/BotHarness/DeepSeekBot/issues/4178)）。
- Node Host/CLI 可在请求内重新解析官方 Connect 域名，无需修改系统 DNS 或 VPN，保留证书与 Host 公钥校验并报告恢复结果。手机工作区的账号电脑可继续尝试连接，回到前台会刷新目录，失败时提供原因代码和重试（[#4189](https://github.com/BotHarness/DeepSeekBot/issues/4189)）。
- 设置里的「连接」改名为「连接与设备」，所有已配对的电脑都在这一页管理。环境菜单的「移除…」和「退出登录…」会打开对应电脑那一行；在这里移除电脑时，也会撤销此浏览器在那台电脑上的授权（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。
- 桌面端与移动端现在共用 Host 协议和会话模块。桌面适配器可识别团队邀请，并为登录界面提供指纹确认、成员登录和首次修改密码流程（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- 生效全局模板保护复用实际模板库，诊断日志不再记录 Reviewer 原文；选择后刷新继承来源，超限自定义文件仍可修复，Off 与同名模板保持独立；CLI 可用 `--literal-template` 选择类似保留字的模板名（[#4211](https://github.com/BotHarness/DeepSeekBot/issues/4211)）。
- 新增由 Web Client 管理的可选全局审批默认；Web Client 与移动端支持 Bot 继承、特定选择或关闭并显示继承来源；Review 固定模板版本，仅本次放行或转 Human，保留确定性授权及管理检查；Human 决定后保留完整审批卡及已选结果，Reviewer 转交记录先于 Human 请求（[#4211](https://github.com/BotHarness/DeepSeekBot/issues/4211)）。
- 修复原生审批结果文字的视图组合边界；决定后，已禁用的动作会清楚标出所选结果（[#4211](https://github.com/BotHarness/DeepSeekBot/issues/4211)）。
- 在私有频道的成员列表中（桌面和手机），频道 Owner、管理员和已加入的 Host Owner 可以把人移出频道。确认时会列出随之离开的 Bot（[#4222](https://github.com/BotHarness/DeepSeekBot/issues/4222)）。
- 手机聊天列表现在会显示你和 Host 上其他人的私聊，以对方名字命名，和 Bot 私聊、频道排在一起；可以置顶或移入分区，不会出现「解散」选项。打开后标题显示对方名字和首字母，可以直接回复，对方的消息显示在左侧并带上名字，引用对方消息时也显示对方名字（[#4222](https://github.com/BotHarness/DeepSeekBot/issues/4222)）。
- Host Skill 或 Bot Memory Repository 中的 `SKILL.md` 变化后，Skill 目录会按范围失效并推送通知，`skills-list` 也会读取最新结果；Client 可通过订阅刷新当前会话，无需轮询（[#4234](https://github.com/BotHarness/BotHarness/issues/4234)）。
- 修复 Host 刷新和 Orchestrator Agent 切换时 Skill 目录未更新的问题，并在文件监听器暂时出错后恢复实时更新；重试耗尽的监听器会在下次 Bot 名单或 Agent 变化时重新启动。Host 刷新失败、切换到 Host Skill 不同的 Agent，以及启动后才出现的 Memory Repository，也不会再让菜单停留在旧内容（[#4234](https://github.com/BotHarness/BotHarness/issues/4234)）。
- PersonaBot 资料页新增 **Skills** 卡片：列出 Bot 自己 Memory Repository 中的 Skill，可打开查看 SKILL.md，确认后删除（删除会提交到 git，可从历史恢复）。Marketplace 详情页显示包内 Skill；`deepseekbot skills-memory`、`skills-show` 和 `skills-remove` 与卡片一致（[#4237](https://github.com/BotHarness/DeepSeekBot/issues/4237)）。
- 移动端支持 `/` 调用 Skill：在 Channel 输入 `/` 会推荐 Host、Bot 与 Workspace 的 Skill 并显示原生 owner 图标，选中的 Skill 是可整体删除的 chip，发送后的消息也以 chip 显示（[#4275](https://github.com/BotHarness/DeepSeekBot/issues/4275)）。
- Tobs 设计令牌改用 W3C Design Tokens 2025.10 格式，由一个 resolver 组合颜色模式、风格和强调色。三级文字在所有底色上都达到 4.5:1，选中行的底色更清楚，每个强调色预设都有各自调好的按钮、链接和焦点环颜色，图标线宽在屏幕上统一为 1.5px（[#4282](https://github.com/BotHarness/DeepSeekBot/issues/4282)）。
- 移动端的聊天气泡、卡片和状态颜色在浅色与深色模式下均使用 Tobs 调色板（[#4289](https://github.com/BotHarness/DeepSeekBot/issues/4289)）。
- 架构决策现在按主题收在 [`docs/decisions/`](https://github.com/BotHarness/DeepSeekBot/tree/main/docs/decisions/)：IM 提供方、消息、Session、Memory、密钥、通话、审批、Tob、新手引导、浏览器、Computer、连接、持久化、收件箱与注意力、工作区与文件、Bot 市场、GenUI、发布、CLI、遥测与诊断、手机 App、Team mode、Bot 身份与生命周期、手机 App 界面，以及桌面与 Web 界面。每一节写明当前决策、原因和保证它的测试（尚未实现的决策会注明），被替换的 ADR 链接都指向对应小节的锚点。最后一批编号记录也已并入，`docs/adr/` 已删除，`pnpm lint` 会拒绝在其中新建文件（[#4296](https://github.com/BotHarness/DeepSeekBot/issues/4296)）。
- 导航项、设置分组和设置行、控件、对话框和聊天气泡现在都读取 Tobs 风格令牌，所有面板可以一起切换外观。设置行按分组放进浅色卡片，行间用缩进的细线分隔；选中的导航项是浅灰底并加粗；设置搜索框改为无边框；开关和主要按钮使用强调色（[#4325](https://github.com/BotHarness/DeepSeekBot/issues/4325)）。
- 登录后，设置 → 账号里新增「我上传的 Bot」入口。在电脑上可以打开你上传到市场的 Bot 列表，在这里更新或删除，已打开的市场面板会同步更新。在手机上，个人资料 → 我上传的 Bot 会列出这些 Bot，可以查看或删除。「更新」会默认选中当初上传的本地 Bot（或从这个条目安装的副本），确认前写明「用 X 替换市场上的 Y」，选了别的 Bot 时会提醒（[#4340](https://github.com/BotHarness/DeepSeekBot/issues/4340)）。
- 模型、工作区和用量标签移到对话顶部后，设置面板改名为「顶部栏设置」，在输入框输入 `/header` 打开；在 macOS 上右键顶部标签的任何位置也能打开（[#4399](https://github.com/BotHarness/DeepSeekBot/pull/4399)）。
- 桌面端和移动端的模型选单现在用同一种方式读取 Host 的模型列表：没有显示名的服务商或模型在两端都用 id 显示，不会再在桌面端显示成空白、在移动端被丢掉（之前移动端可能只剩默认模型）（[#4395](https://github.com/BotHarness/DeepSeekBot/pull/4395)）。
- 移动端聊天 header 在 Bot 状态前显示当前模型的家族 logo 和简称，和桌面端 header chip 一致（[#4395](https://github.com/BotHarness/DeepSeekBot/pull/4395)）。
- 模型选单可以收藏模型：收藏按人保存在 Host 上，同一账号在桌面端和手机端看到的一样。有收藏时选单默认打开「收藏」，其他系列里也会把收藏排在前面，前九行可以用 Ctrl+1–9 直接选。CLI 用 `deepseekbot model-favorite-add` 和 `model-favorite-remove`。手机端的模型选择也有「收藏」chip 和每行的星标；设置 → 界面里可以关闭聊天顶部的模型显示（[#4399](https://github.com/BotHarness/DeepSeekBot/pull/4399)）。
- 选择模型在各处统一：对话 header 的模型 chip、设置里的默认模型和审批模型、预设和远程 Host 都显示模型 logo 和简称，并打开同一个选单：左侧按模型系列筛选（DeepSeek、GPT、Claude、Gemini 等），搜索框自动获得焦点、可用方向键选择，列表显示每个模型的 logo 和全名，右侧是推理强度。移动端的模型选择页加了系列筛选 chip，并使用同样的 logo（[#4399](https://github.com/BotHarness/DeepSeekBot/pull/4399)）。
- 模型额度或余额用完时（例如 OpenCode Go 的每周额度），Bot 不再在同一个模型上重试几分钟、连续失败三次后才停下，而是立即暂停，并说明是哪个模型额度用完、什么时候重置。使用同一模型的其他 Bot 在重置前也会直接暂停，不再发出请求（[#4414](https://github.com/BotHarness/DeepSeekBot/issues/4414)）。
- Orchestrator 使用路由组的 Bot 在模型额度用完、凭据被拒或持续限流时不再停下：它会切换到组内下一个可用模型并继续回复。聊天中显示一行提示，写明原模型、新模型以及原模型何时重置；同组的其他 Bot 会直接从下一个模型开始。只有组内所有模型都不可用时 Bot 才会暂停，并列出每个模型及其重置时间（[#4417](https://github.com/BotHarness/DeepSeekBot/issues/4417)）。
- Bot 切换到路由组中的其他模型后，一旦首选模型额度重置，会在下一轮开始时切回首选模型，聊天中显示一行提示。如果首选模型再次失败，Bot 会再次切换（[#4418](https://github.com/BotHarness/DeepSeekBot/issues/4418)）。
- Bot 私聊顶部的模型菜单和手机端的模型选择页新增「路由组」一栏。每个组会显示当前排在最前面的模型；选中即可让 Bot 使用该组，也可以加星收藏。额度用完正在休息的模型会变灰并显示恢复时间；只有组内所有成员都在休息时，整个组才会变灰（[#4421](https://github.com/BotHarness/DeepSeekBot/issues/4421)）。
- 电脑和手机的「设置 → 个人资料」都可以直接设置聊天头像和名字，不用登录 Tobs。头像会显示在你的消息旁和成员列表里，Team Host 的每个成员都一样；手机上还能在群设置里设置你在这个群的昵称。Tobs 账号的头像仍只用在你分享的 Bot 上。Team 新成员第一次登录后会被请求填写一次名字和头像，选「稍后」后所有设备都不再询问。CLI 新增 `human-avatar-set`、`human-avatars` 和 `human-profile-setup-finish`（[#4444](https://github.com/BotHarness/DeepSeekBot/pull/4444)）。
- 手机上修改群名、我在本群的昵称和 Bot 改名的弹窗里，保存按钮不再被挤出屏幕。在别的设备上换了头像后，再打开设置时顶部那一行就会显示新头像。还没设置头像时，按钮显示「选择头像」（[#4473](https://github.com/BotHarness/DeepSeekBot/pull/4473)）。
- 新加入的可用副模型默认允许它支持的全部推理强度，默认强度仍是它的常用档位；手机端和桌面预设编辑器一致。取消勾选即可缩小范围（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 全局默认模型现在可以是带一个推理强度的路由组。在桌面端和手机上像选模型一样选择，也可以用 `deepseekbot home-model-set --group <id> --orchestrator-effort <effort>` 设置。跟随默认的 Bot 和子任务会让支持推理的成员按这个强度运行，不支持推理的成员不带强度（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 手机上 Bot 和预设的模型设置现在在「副模型推理强度」下列出每个可选的副模型和路由组。打开后可以选择主模型能给它用哪些推理强度、默认用哪个，和桌面「高级」卡片一致（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 手机端「可用副模型」列表为每个已允许的路由组加了备注输入框，不用桌面编辑器也能告诉主模型什么时候用这个路由组（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 手机端把模型和推理强度合成一个选择：行上显示如「V4.1 Flash · Max」，模型选择器底部可直接切换当前模型的强度；换模型时若支持同名强度则保留。选了路由组时，强度一行会说明由各成员决定，并可查看每个成员的强度（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 手机端模型设置和预设行改为显示模型品牌图标和简称（如「V4.1 Flash」），不再显示完整名称和服务商，避免换行（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 手机端会把说明放在对应的路由组旁，并显示简称过短的模型的全名。（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）
- 在手机端「模型与预设」中新建、重命名和删除路由组，并调整组内模型与子路由组的顺序（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 路由组现在像模型一样选一个推理强度。可选项是所有支持推理的成员共有的强度；不支持推理的成员不缩小范围，运行时也不带强度。Bot 方案和预设会保存主模型路由组的强度，`deepseekbot model-plan-customize`、`model-preset-create`、`model-preset-update` 中 `--orchestrator-effort` 与 `--orchestrator-group` 一起使用即可设置。通过 CLI 给成员单独设的强度仍然优先（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 保存默认模型时，若其他设备刚改了默认路由组，不会再被覆盖；保存 Bot 计划、预设或默认模型的过程中路由组被删除时，保存会失败，不会留下已删除的路由组（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。
- 设置 → 模型 → 全局默认模型、引导中的模型对话框和手机端的全局默认模型选择器现在会在模型旁列出路由组，可以直接在应用里把默认模型设为路由组。路由组一行会显示当前所用模型的图标、简称和服务商（[#4500](https://github.com/BotHarness/DeepSeekBot/issues/4500)）。
- 选择全局默认模型时：刷新模型列表不会再把你选的模型换回默认路由组；已保存的路由组不存在时不能保存；设置里的这一行在路由组缺失时也不会出错。Host 没有可用的默认模型时，手机端仍会显示默认路由组（[#4500](https://github.com/BotHarness/DeepSeekBot/issues/4500)）。
- 桌面端模型编辑器、远程 Host 的模型设置，以及手机端的预设和 Bot 模型页面，现在可以为主模型、任务默认模型和可选列表选择路由组。可选列表中的路由组会显示名称、包含几个模型、当前使用的模型和说明；在桌面端还可以编辑它的思考强度范围和说明；组内模型不再共有原来的强度时，可以一键清除。保存预设或 Bot 模型时会保留原来的任务默认模型和可选列表，手机端也不会关掉“任务可用任何模型”。跟随默认路由组的 Bot 另存为预设时会保留这个组。`deepseekbot model-plan-set` 支持 `orchestratorGroupId` 和任务路由组字段（[#4501](https://github.com/BotHarness/DeepSeekBot/issues/4501)）。
- 桌面端和手机端的 Bot 模型选择器新增「预设」一栏。每行显示预设的主模型和副模型；选中即应用整个预设，当前计划来源的预设会打勾，改了主模型后勾会去掉。再次选中已打勾的预设会重新应用，让预设的修改生效。预设可以收藏，也可以用 `deepseekbot model-favorite-add preset:<id>` 收藏（[#4503](https://github.com/BotHarness/DeepSeekBot/issues/4503)）。
- 桌面端和手机端的中文模型设置、预设和模型选择器，现在把 Orchestrator 的模型叫作「主模型」，把 Assignment 的模型叫作「副模型」（[#4504](https://github.com/BotHarness/DeepSeekBot/issues/4504)）。
- 在电脑上批准后，手机会立即完成配对，无需等待下一次重试（[#4540](https://github.com/BotHarness/DeepSeekBot/issues/4540)）。
- 手机上打开的私密输入表单，改为在 Host 通知私密输入请求变化时、以及 App 回到前台时刷新，不再每 2.5 秒重新读取；请求待处理期间保留 15 秒一次的兜底读取。创建 Bot 的恢复不再每 10 秒检查一次，只在已提交的创建尚未完成时才按计时器重试（[#4543](https://github.com/BotHarness/DeepSeekBot/issues/4543)）。
- 手机打不开某个 Bot 的私聊时，改为按 1、2、4… 秒递增、最多每分钟一次重试，不再无限地每秒请求一次 Host（[#4544](https://github.com/BotHarness/DeepSeekBot/issues/4544)）。
- 手机上，外部引擎会话的标题下方会在电脑和文件夹旁写出引擎和套餐（例如“Codex · Pro”），不显示账号邮箱（[#4559](https://github.com/BotHarness/DeepSeekBot/issues/4559)）。
- 在桌面端会话的输入框中为 Orchestrator 或 Assignment 会话选择模型选择（模型或路由组）。运行期间修改的选择从下一轮生效。会话时间线标记模型切换，并显示因额度用完而切换的原因。([#4559](https://github.com/BotHarness/DeepSeekBot/issues/4559))
- 在团队模式下，成员可以读取自己拥有的 Bot 的会话记录，并设置已获授权的模型选择。与其他用户有私聊的 Bot 不开放这两项操作。([#4781](https://github.com/BotHarness/DeepSeekBot/pull/4781))
- Host 每秒一次的关系重试检查在没有内容过期时不再发出关系变化通知，打开的关系和设备页面不会再每秒重新读取（[#4568](https://github.com/BotHarness/DeepSeekBot/pull/4568)）。
- CLI 支持在同一路由组中保存订阅引擎和 DSH 模型，模型设置中会显示引擎名称（[#4574](https://github.com/BotHarness/DeepSeekBot/issues/4574)）。
- 桌面和手机端可直接在路由组成员选择器中选择 Codex 和 Claude Code 的订阅模型与推理强度。编辑器和成员选择器里的订阅模型会显示服务商标志，右下角带有外部引擎图标。手机端编辑器为成员名称留出更多空间，使用较大字号时会将排序和移除按钮放在文字下方（[#4574](https://github.com/BotHarness/DeepSeekBot/issues/4574)）。
- 桌面和手机端的路由组支持添加 Codex 和 Claude Code 订阅模型并调整顺序。模型选择器显示当前路由（[#4574](https://github.com/BotHarness/DeepSeekBot/issues/4574)）。
- 会话回复和手机消息菜单会显示实际运行的模型与订阅引擎，包括额度用完后切换的目标和本地化的推理强度。手机菜单空间充足时，运行路径与时间并排显示。模型标签显示主会话正在使用或最近使用的路由组目标。([#4574](https://github.com/BotHarness/DeepSeekBot/issues/4574))
- Claude Code 和 Codex 现在遵守工作区授权的写入权限，在每轮开始时刷新权限，并提示完全访问允许执行的操作（[#4655](https://github.com/BotHarness/DeepSeekBot/issues/4655)）。
- 手机 App 的设置里新增「模型提供商」页面，列出 API key 提供商和订阅账号，显示登录状态和打码邮箱（可点开查看）。轻点账号可查看五小时和每周剩余额度及重置倒计时，可手动刷新，也可以发起登录并复制登录链接。([#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657))
- 在 Bot 设置中添加具名的 Codex 订阅账号。每个账号单独登录，模型选择器会显示账号名称。([#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657))
- 修复手机配对了多个 Host 时，iOS 启动或重载偶发崩溃的问题。各 Host 的本地存储打开时不再经过 Expo SQLite 中会崩溃的并发原生路径（[#4678](https://github.com/BotHarness/DeepSeekBot/issues/4678)）。
- 在「手机 App」或手机配对引导中可直接通过 Google Play 安装 Android 版 Tobs。无法访问 Google Play 时，可通过 Discord 或 QQ 群咨询内测（[#4737](https://github.com/BotHarness/DeepSeekBot/issues/4737)）。
- Web 和移动端新增 36 张歪头团头像，默认分组为 AI 娘。Web 资料页在预览旁展示像素和歪头团预设，上传图片位于预览下方（[#4741](https://github.com/BotHarness/DeepSeekBot/issues/4741)）。
- Web 和移动端可在同一个列表浏览全部内置歪头团头像。Web 统一头像预览圆角，并放大频道列表头像，让它与右侧两行内容齐边（[#4784](https://github.com/BotHarness/DeepSeekBot/issues/4784)）。
- 定时任务创建的结果丢失后重试，不会再多出第二个任务；批准的定时任务修改也不会覆盖卡片等待期间的改动：`schedule-create --operation-key` 让重试对上原来的任务，每个任务都显示 `revision`，`schedule-update`/`schedule-delete --expected-revision` 会拒绝过期的修改。Tob 总会带上它们（[#4829](https://github.com/BotHarness/DeepSeekBot/issues/4829)）。
- 打开旧版移动端副模型选择链接时，会进入对应的 Bot 或预设编辑页，并保留已保存的副模型列表。([#4860](https://github.com/BotHarness/DeepSeekBot/issues/4860))
- iOS 和 Android 支持用可信 HTTPS 地址和 Owner 账密连接 Host，首次连接或添加另一台 Host 时均可使用（[#4900](https://github.com/BotHarness/DeepSeekBot/issues/4900)）。
- 在手机资料页点名字即可修改 Bot 名称或群名。Bot 头像可从相册、内置预设或市场选择，横幅也可更换或恢复默认（[#4903](https://github.com/BotHarness/DeepSeekBot/issues/4903)）。
- 桌面端、iOS 和 Android 的文件夹选择器新增“新建文件夹”：在新建会话、Bot 工作区授权或 Bot 的文件夹请求中，可以在当前浏览的文件夹内新建文件夹，创建后立即选中。成员只有在 Host 角色允许新建文件夹时才会看到此入口（[#4935](https://github.com/BotHarness/DeepSeekBot/issues/4935)）。
- Host Owner 可以在手机上的会话页面里回答原生会话的审批和提问，在会话选项菜单中停止运行中的会话或归档会话（[#4936](https://github.com/BotHarness/DeepSeekBot/issues/4936)）。
- 手机上的会话列表采用 Host 的「需要你」规则，上一轮失败的会话也会显示需要你。Host Owner 能在「活动」里看到原生会话的审批和提问，并显示会话名称；轻点它或它的通知会打开该会话。活动筛选新增「来源」：全部、Bot 或会话。设置 → 会话中的「会话请求进入活动」可以让它们不进活动、不发通知（[#4937](https://github.com/BotHarness/DeepSeekBot/issues/4937)）。
- 会话列表的每一行现在都有统一的状态：`running`、`needs-you` 或 `idle`，Bot 会话和原生会话都适用。会话在等待审批或回答，或上一轮失败时，状态为「需要你」。Host Owner 的原生会话请求可以通过 `deepseekbot activity --source all` 进入「活动」和推送；设置项 `nativeSessionAttention`（默认开启）可以关闭它们（[#4937](https://github.com/BotHarness/DeepSeekBot/issues/4937)）。
- iOS 和 Android 的配对页只保留两条路：扫码或输入，以及登录 Tobs 账号。同一个输入框可以填配对链接、邀请链接或 Host 地址；输入地址后可选择用用户名和密码登录（由 Host 判断你是 Owner 还是成员），或在电脑上批准（扫配对码并核对指纹）（[#4962](https://github.com/BotHarness/DeepSeekBot/issues/4962)）。
- Android「选择环境」底部面板的标题、列表和底部操作现已使用统一的底色（[#4966](https://github.com/BotHarness/DeepSeekBot/issues/4966)）。
- Host Owner 改密码后被退出的手机，可直接输入同一 Host Connection Route 和新密码重新登录，无需先移除该 Host（[#5000](https://github.com/BotHarness/DeepSeekBot/issues/5000)）。
- 输入 Host 私有隧道地址登录时，现在会说明该地址只供已配对设备使用，并引导使用配对码或登录链接，而不再提示无法连接 Host（[#5001](https://github.com/BotHarness/DeepSeekBot/issues/5001)）。
- 手机上的用户名密码登录、首次改密码和邮箱登录表单中，键盘的「下一项」现在会跳到下一个输入框，而不是收起键盘（[#5002](https://github.com/BotHarness/DeepSeekBot/issues/5002)）。
- 手机连接页粘贴配对链接后，「连接」按钮保持在键盘上方；邀请登录和新密码输入框填写后仍显示标签（[#5007](https://github.com/BotHarness/DeepSeekBot/issues/5007)）。
- 手机 App 新增「设置 › 语音」（仅 Host 所有者）：添加、测试和移除语音合成与语音识别服务，选择默认服务和音色，搜索服务的账户音色或公开音色，并试听音色样本（[#5026](https://github.com/BotHarness/DeepSeekBot/issues/5026)）。
- Android 上 WebRTC 每次运行只初始化一次，同时建立多条直连时（例如首次登录后）不会再导致 app 崩溃（[#5029](https://github.com/BotHarness/DeepSeekBot/issues/5029)）。
- 使用大号系统文字时，聊天活动行的头像不再超出所在列，下拉按钮的图标保持在按钮内，分步流程的返回箭头在圆形按钮中保持协调的大小，在最大字号下也不会变小。iOS 设置行图标随行内文字一起放大（[#5032](https://github.com/BotHarness/DeepSeekBot/issues/5032)）。
- 使用大号和辅助功能字号时，活动列表的行和聊天列表一样，名称最多显示两行，时间单独一行，不再把名称截成几个字（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 在 Android 上使用大号系统文字时，对话界面顶部应用栏的返回、⋮、通话以及多选操作按钮保持正常大小。Bot 或群组名称改为最多换成两行显示，不再缩成“Ada …”；多选模式下的分享按钮也不再被挤出屏幕（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 在 Android 上使用大号系统文字时，配对面板和环境自定义面板的标题会换行显示，不再被截断。配对指纹每行显示两组，方便逐行比对。分步操作栏的主按钮在文字换行时会随之变高（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 使用大号文字时，发送较长的消息后，输入框会恢复为一行高度，不再保持好几行高、挡住对话内容（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 在 iPhone 上使用最大的几档字号时，标签、表情回应和送达状态徽标、状态胶囊、会话模型选择和 React Native 按钮在文字换行后会变成圆角矩形，不再是被拉长的胶囊形（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 在 iPhone 上使用大号文字时，列表里的箭头、行图标和模型图标会跟着文字一起变大。在最大的几档字号下，带图标或头像的行会把图标放到名字上方，长名字和说明不再挤成窄窄的一列或从单词中间断开。设置里的账号头像现在有可见的圆形底色（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 在 iOS 上使用最大号文字时，创建 Bot 的步骤栏不再遮挡名称输入框和步骤底部的其他内容，“下一步”保持一行显示。在这些字号下文字换行的按钮（包括配对和登录按钮）改为圆角矩形，不再是被拉长的胶囊形（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 在 iOS 上使用最大号辅助功能文字时，Bot 和群组资料页的横幅、名称和简介会随标签页内容一起滚走，标签栏固定在顶部，不再由固定头部占满大半屏幕。名称换行时改为圆角矩形，简介完整显示，标签栏也更容易点按（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- 在 iOS 上使用大号文字时，底部弹出页中的表单（新建群聊、创建 Bot 等）可以把最后一项完整滚动出来，不再被弹出页底边遮住（[#5053](https://github.com/BotHarness/DeepSeekBot/issues/5053)）。
- iPhone 上点「+」展开创建面板会在 300 毫秒内完成，比原来更快，也不会回弹（[#5059](https://github.com/BotHarness/DeepSeekBot/issues/5059)）。
- 在 Android 上使用大号系统文字时，对话界面顶部应用栏保持紧凑：Bot 或频道名称以及“已选择 N 条”保持单行并限制最大字号，高度与返回、⋮ 按钮相当，状态行在大字号下隐藏。TalkBack 仍会读出完整名称和状态，点按名称可打开 PersonaBot 资料页或频道信息（[#5096](https://github.com/BotHarness/DeepSeekBot/issues/5096)）。
- 手机端底部标签栏改为只显示图标、与页面背景同色，选中的标签图标为实心；按下标签时会短暂显示名称，切换标签时淡入淡出。Chats 在标签栏上方新增 Tob 入口栏，点击即可进入 Tob 模式并直接输入；在 Chats 下拉现在只会刷新（[#5106](https://github.com/BotHarness/DeepSeekBot/issues/5106)）。
- 手机端创建 Bot 或群组改为从 Chats 顶栏搜索旁的 **+** 开始；标签栏上方的悬浮 + 已移除，Tob 入口栏占满整行。Sessions 顶栏新增 ✎ 用于新建 Session（[#5107](https://github.com/BotHarness/DeepSeekBot/issues/5107)）。
- 手机端在聊天和 Session 里也会一直显示底部标签栏，输入框位于标签栏正上方；打开键盘时只有输入框浮到键盘上方。在聊天里切换到其他标签再回来，仍停留在原来的聊天和阅读位置；从 Activity、通知或资料页打开的聊天现在都会在 Chats 中打开（[#5108](https://github.com/BotHarness/DeepSeekBot/issues/5108)）。
- 手机端的会话标签页现在打开就是新建会话页面：选择电脑和文件夹，写下第一条消息，会话就在那里开始。已有会话放在左侧的会话抽屉里，可从屏幕左边缘滑出或点 ☰ 打开，按今天、昨天和更早分组，并可搜索、排序和筛选；选中一个会话会直接替换当前页面。`deepseekbot session-create` 可在命令行启动同样的原生会话（[#5109](https://github.com/BotHarness/DeepSeekBot/issues/5109)、[#4934](https://github.com/BotHarness/DeepSeekBot/issues/4934)）。
- 手机端可在 设置 › 这台手机 › 会话 中把会话标签页切换为堆叠样式：先显示会话列表，进入会话后可返回。同一处还能选择启动时打开哪里（新建会话、会话列表或上次的会话），以及从其他标签页回来时打开哪里（停在原处、新建会话或会话列表）。再次点按已选中的会话标签页会回到第一页（[#5110](https://github.com/BotHarness/DeepSeekBot/issues/5110)）。
- 手机端长按 Chats、Activity 或 Sessions 标签会弹出菜单，列出最近的 4 个会话、待处理的 Activity 项目或 Session，以及“新建群聊”或“新建会话”；点按任意一行会直接在对应标签中打开（[#5111](https://github.com/BotHarness/DeepSeekBot/issues/5111)）。
- Android 上，在手机端 Tobs 登录面板中点按 Password 后，「Welcome to Tobs」标题不再被「Sign in」标题栏截掉一半：键盘弹出时，表单会让标题完整显示或完整滚出视野（[#5117](https://github.com/BotHarness/DeepSeekBot/issues/5117)）。
- 手机 Tobs Connect 邮箱登录时，输入邮箱、密码或验证码期间，「登录」「发送验证码」「验证」按钮完整显示在键盘上方（[#5118](https://github.com/BotHarness/DeepSeekBot/issues/5118)）。
- GNOME Wayland 和 X11 新增「使用此电脑的桌面」。已配对的 Android 可以查看和接管桌面。接管会同时暂停 Computer 和 Bot Browser，直到你恢复 Bot。（[#5135](https://github.com/BotHarness/DeepSeekBot/issues/5135)）
- 在 iPhone 上新建会话时，发出的第一条消息不再被输入框挡住：对话从第一帧起就停在输入框上方（[#5175](https://github.com/BotHarness/DeepSeekBot/issues/5175)）。
- 手机端新建会话时，发送后顶部立刻以灰色显示你消息的第一行作为标题，生成的正式标题到达后再平滑变成正式标题（开启"减少动态效果"时直接切换）（[#5175](https://github.com/BotHarness/DeepSeekBot/issues/5175)）。
- 手机端会话列表和会话抽屉里的会话行现在对齐了：状态和时间与会话名同一行，模型图标与电脑和文件夹在同一行（[#5178](https://github.com/BotHarness/DeepSeekBot/issues/5178)）。
- iOS 上，在手机端 Tobs 登录 sheet中从邮箱按「下一步」跳到密码后，标题下方的「登录或注册账号。」不再停在「登录」标题栏下面：键盘弹出时，表单会把标题完整滚出视野，也不会停在 Apple 或 Google 按钮中间，与 Android 一致（[#5184](https://github.com/BotHarness/DeepSeekBot/issues/5184)）。
- Android 上，在手机端 Tobs 登录面板中聚焦 Password 时，「Continue with Google」不再被滚到「Sign in」标题栏下方而被截掉一部分。表单现在只滚动到 Sign in 和「Forgot password?」完整可见所需的位置；使用大号字体时，也不会停在某个登录按钮被截断的位置（[#5185](https://github.com/BotHarness/DeepSeekBot/issues/5185)）。
- 手机端会话顶部的标题下方新增一行：先是电脑的图标，再是工作区文件夹名。标题菜单里显示完整的电脑名和文件夹路径，不用离开会话就能知道它在哪里运行（[#5187](https://github.com/BotHarness/DeepSeekBot/issues/5187)）。
- Owner 可以让自己的任意 Bot 管理 App。`deepseekbot bot-grant <bot> manage-app|manage-bots on|off` 打开或关闭“管理 App”和“管理其他 Bot”（打开时需要加 `--confirm`），`deepseekbot bot-grants` 列出持有者。Tob 默认两项都开，现在是普通 Bot，可以归档、删除和分享。写操作跟随该 Bot 的审批模板；删除、其他 Bot 的 Memory、恢复 Profile Backup、凭据和配对总是需要确认（[#5193](https://github.com/BotHarness/DeepSeekBot/issues/5193)）。
- 手机端新增 设置 → 标签栏：可拖动调整各标签的顺序，并为每个环境选择固定标签页打开的对话（[#5196](https://github.com/BotHarness/DeepSeekBot/issues/5196)）。Tob 模式和 Chats 列表上方的 Tob 入口栏已移除，固定标签页默认打开 Tob 的 DM（[#5198](https://github.com/BotHarness/DeepSeekBot/issues/5198)）。
- 桌面端和移动端的 Bot 设置新增“管理权限”开关，可打开或关闭“管理 App”和“管理其他 Bot”。打开时需要确认，只有 Owner 可以修改（[#5197](https://github.com/BotHarness/DeepSeekBot/issues/5197)）。
- 会话的输入框在手机和桌面上都改成单行胶囊，给对话留出更多空间。模型以图标形式显示在发送按钮旁；草稿换行后，模型名称和推理强度会回到发送按钮旁边。点模型图标，或会话标题菜单里的“模型”，即可在面板中选择模型。在 Bot 会话中，选择从下一轮开始生效；在原生 DSH 会话中，选择从下一次请求开始生效，可能就在正在进行的这一轮中（[#5214](https://github.com/BotHarness/DeepSeekBot/issues/5214)）。
- 在 Android 上，会话标题菜单在深色模式下有了清晰可见的浮起底板；较长的文件夹路径会在 `/` 处换行，不再从单词中间断开（[#5223](https://github.com/BotHarness/DeepSeekBot/issues/5223)）。
- 在有几百个会话的 Host 上，手机端的会话列表第一次打开就能加载出来。没有标题的 Bot 会话不会再让 Host 每次列表都重读全部记录，列表保持快速（[#5248](https://github.com/BotHarness/DeepSeekBot/issues/5248)）。
- 手机端的会话列表在第一次之后会立即打开：先显示上一次的列表，再在后台刷新；Host 上的会话有变化时列表也会更新。较长的列表在滚动时每次加载 50 个会话；打开过的会话在重新加载时会先显示上一次的记录。`deepseekbot session-list` 新增 `--limit` 和 `--cursor` 用于分页（[#5256](https://github.com/BotHarness/DeepSeekBot/issues/5256)）。
- Container Computer 面板会等查看器就绪后再打开，并在停止容器前关闭查看器。Bot 还不能操作屏幕时显示“准备中…”，容器停止时显示“停止中…”。这期间，画面读取和输入命令会返回可重试的 `preparing` 响应，手机端会继续加载，不再提示无法连接 Computer（[#5274](https://github.com/BotHarness/DeepSeekBot/issues/5274)）。
- 修复了 Android 移动端在重新启动或重新加载时，若 React 实例在 Expo 原生库加载前被销毁会导致应用崩溃的问题（[#5317](https://github.com/BotHarness/DeepSeekBot/issues/5317)）。
- 手机按本机保存的会话列表排序（最近 Human 消息、创建时间或最近活动），输入搜索词时会立刻显示标题匹配的会话，Host 随后补上历史消息中的匹配。Bot 改名后无需重新加载整个列表即可显示新名称；Bot 设为私有后，会立即从团队成员的列表中消失（[#5356](https://github.com/BotHarness/DeepSeekBot/issues/5356)）。
- 手机会把会话列表保存在本机，只向 Host 获取上次同步之后的变化。打开列表不再整份下载；Host 上的会话频繁变化时，也只传几行变化，而不是整页。`deepseekbot session-list-changes` 可读取同一个变更游标（[#5356](https://github.com/BotHarness/DeepSeekBot/issues/5356)）。
- 现在可以同时和多个 Bot 通话：每个 Bot 同时接一通，一个 Host 最多三通。打给正在通话的 Bot 会提示它在通话中，第四通会提示先结束一通（[#5368](https://github.com/BotHarness/DeepSeekBot/issues/5368)、[语音和通话决定 §4](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/decisions/calls.md#adr-0281)）。
- 在桌面端和 Bot 通话时，点耳朵按钮就能把电脑声音也共享给 Bot：选会议标签页（网页版 Meet、Zoom、Teams）或系统声音，Bot 就能和你的麦克风一起听到会议。你可以直接告诉 Bot 怎么做，比如“只听，不用语音回复”或“每分钟给我一段文字总结”。再点一次耳朵，或在浏览器里停止共享，就只剩麦克风。因为缺少语音转文字或 TTS 语音而打不了电话时，提示里现在有**打开语音设置**（[#5369](https://github.com/BotHarness/DeepSeekBot/issues/5369)、[decision](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/decisions/calls.md#meeting-attendance)）。
- 手机上的原生会话审批卡片现在在「运行这条命令」下显示命令（或工具的主要参数），DSH 的提权原因放在「详情」里；会话详情和「活动」都一样。`session-transcript`、`session-live` 和 `activity --source all` 以 `preview` 字段提供它（[#5417](https://github.com/BotHarness/DeepSeekBot/issues/5417)）。
- 私有中继拒绝手机接入时，配对界面现在会提示获取新的配对码。「连接」和 CLI 会区分中继连接占用、认领无法识别和网络故障（[#5423](https://github.com/BotHarness/DeepSeekBot/issues/5423)、[#5424](https://github.com/BotHarness/DeepSeekBot/issues/5424)）。
- 在 Shell 审批卡片上长按或右键「始终允许」（也可按 Shift+F10），可以选择记住的范围：所有命令、以 `git` 或 `git status` 开头的命令、复合命令每条子命令各存一条规则、只允许这一条，或自定义前缀。iPhone 和 Android 长按也能打开同样的选项，规则列表里的前缀规则显示为「bash · 以 git status 开头」。直接点按仍是允许所有命令（[#5459](https://github.com/BotHarness/DeepSeekBot/issues/5459)）。
- 团队模式下，所有者可以通过新的仅所有者可授予的权限「为自己的 Bot 开启管理权限」，让成员给自己的 Bot 打开「管理 App」和「管理其他 Bot」。成员 Bot 的 CLI 以该成员身份执行：可以创建 Bot、处理分享草稿、编辑该成员其他 Bot 的资料和记忆；所有者一撤回权限，授权立即失效（[#5461](https://github.com/BotHarness/DeepSeekBot/issues/5461)）。
- 将会话顶部的圆形按钮和标题胶囊与频道聊天顶部对齐，并保留会话的电脑和文件夹信息（[#5549](https://github.com/BotHarness/DeepSeekBot/issues/5549)）。
- 修复 iPhone 打开频道或私聊时可能崩溃的问题。（[#5629](https://github.com/BotHarness/DeepSeekBot/issues/5629)）
- 群聊和外部聊天中的应用连接授权请求会发到 Host Owner 与 Bot 的私聊。卡片会显示来源会话，以及 Bot 看到的最新消息来自 Owner、成员、外部发件人还是 Bot；有多人的消息时会说明，并提示 Bot 也可能是在处理其他人更早的消息。来源只有一个且轮次仍在进行时，原聊天会收到不含账号详情的状态消息（[#5647](https://github.com/BotHarness/DeepSeekBot/issues/5647)）。
- 初始等待结束后，只要有已保存的线路响应，Tobs 就会立即尝试连接。「连接」现在会显示线路超时，手机上也会显示你自定义的电脑名称。([#5667](https://github.com/BotHarness/BotHarness/issues/5667))
- Tobs 并行检查已保存的线路。局域网地址无响应时，可以更快地通过 Tailscale 或 Connect 打开电脑。可在手机或浏览器的「连接」中调整线路顺序。([#5667](https://github.com/BotHarness/BotHarness/issues/5667))
- 修复了局域网无响应时的手机重连。Feed 可以在局域网请求仍在等待时切换到 Tailscale，连接详情会立即显示故障，应用回到前台时会检查局域网是否恢复（[#5667](https://github.com/BotHarness/BotHarness/issues/5667)）。
- 手机上的团队登录页在大字号下，最后一行不再被 Android 导航栏或 iOS 主屏幕指示条遮挡（[#5681](https://github.com/BotHarness/DeepSeekBot/issues/5681)）。
- 所有已批准的手机报告支持独立设备准入后，自建中继才自动停用共享准入。所有者也可核对并确认受影响的设备列表来迁移。启用独立准入后，撤销一部手机会移除它的中继访问权限，其他已批准的手机保留配对（[#5689](https://github.com/BotHarness/DeepSeekBot/issues/5689)）。
- 自托管中继和自有 HTTPS 入口现在默认无需公共 STUN 即可尝试手机直连。Host 可以配置自己的 STUN 服务器，也可以关闭直连（[#5710](https://github.com/BotHarness/DeepSeekBot/issues/5710)）。
- 公网直连失败时只显示一个状态标签，活动记录同时显示原因和处理方法。手机配对提示和 Docker 中继指南已与「连接」对话框一致。([#5715](https://github.com/BotHarness/DeepSeekBot/issues/5715), [#5724](https://github.com/BotHarness/DeepSeekBot/issues/5724), [#5425](https://github.com/BotHarness/DeepSeekBot/issues/5425))
- 已撤销的手机通过 v3 私有中继重连时，会看到拒绝提示并可重新配对。设备探测也会报告拒绝原因（[#5717](https://github.com/BotHarness/DeepSeekBot/issues/5717)）。
- 私有中继已使用独立设备准入时，迁移预览和确认都会提示无需迁移。旧版中继会提示需要升级到 v3（[#5718](https://github.com/BotHarness/DeepSeekBot/issues/5718)）。
- 手机的配对被 v3 私有中继拒绝后，可扫描新的配对码，替换同一台电脑的已保存配对。Android 会显示拒绝提示并提供 **重新配对** 入口（[#5723](https://github.com/BotHarness/DeepSeekBot/issues/5723)、[#5717](https://github.com/BotHarness/DeepSeekBot/issues/5717)）。
- 更新后的私有中继确认已保存的配对被拒绝时，手机会提供 **重新配对**。电脑离线时仍可点按 **重试**（[#5748](https://github.com/BotHarness/BotHarness/issues/5748)）。
- 修复了 Android 上从已有消息的聊天重新配对后应用崩溃的问题（[#5754](https://github.com/BotHarness/DeepSeekBot/issues/5754)）。
- 聊天中的会话链接会显示目标会话的模型图标，例如 Bot 创建会话或向会话转发消息时。切换模型后，图标也会更新。([#5803](https://github.com/BotHarness/DeepSeekBot/issues/5803))
- 修复 iOS 18 上底部弹层没有背景、后面的页面透过标题栏的问题（[#5889](https://github.com/BotHarness/DeepSeekBot/issues/5889)）。
- 修复 iPhone 底栏隐藏后输入框没有落下的问题，并让 iOS 18 的列表贴合底部标签栏（[#5890](https://github.com/BotHarness/DeepSeekBot/issues/5890)）。
- 统一 iOS 18 聊天和 Session 顶栏按钮的背景，消息不再从裸露的图标后面穿过（[#5891](https://github.com/BotHarness/DeepSeekBot/issues/5891)）。
- 修复 iOS 18 上固定标签页头像偏低、与其他图标不齐的问题（[#5892](https://github.com/BotHarness/DeepSeekBot/issues/5892)）。
- 通过自建中继解除配对后，如果电脑已移除手机，不再误报“可能仍保留这台手机”。请求已发出但没有收到确认时会如实提示（[#5896](https://github.com/BotHarness/DeepSeekBot/issues/5896)）。
- 需要审批的连接器调用（自有 Google 客户端或 Composio）现在可以对“这个操作加这个账号”选「总是允许」。批量调用只保存卡片详情里列出的操作和账号。这些规则以可读的名称和其他规则一起显示在应用和 CLI 里；账号、账号权限或 Bot 所有者变化后失效（[#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)）。
- Bot 的审批模板可以允许连接器调用，自动批准记录会写明应用、操作和账号。审批员只有看得到整个调用时才会处理，它的模型服务商会收到收件人、主题和正文。Full Access 不能答复这类调用（[#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)）。
- Google 暂时连不上，或 Composio 某一次刷新没列出某个账号时，不再把账号标为已退出登录（[#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)）。
- 修复 App 与 iPhone 外观不同时状态栏文字看不清的问题（[#5901](https://github.com/BotHarness/DeepSeekBot/issues/5901)）。
- 请求连接应用或聊天平台的卡片，现在直接显示要连接的东西：应用图标、账号和权限，或者 Bot 头像和平台图标连在一起。Bot 写的理由会注明是它写的，并和请求的来源分开显示（[#5902](https://github.com/BotHarness/DeepSeekBot/issues/5902)）。
- 审批卡现在按内容的样子显示：日程带日期块、时间和时区、参加者和地点；Slack、Discord 或 Telegram 消息显示成一条消息和发送目标；安装 Skill 显示来源、文件、脚本、扫描结果和安装给谁；打开网站显示地址栏里的真实域名和使用的浏览器（[#5902](https://github.com/BotHarness/DeepSeekBot/issues/5902)）。
- 修复 iPhone 长按预览过的聊天打开后，最新消息被输入框挡住的问题（[#5903](https://github.com/BotHarness/DeepSeekBot/issues/5903)）。
- 修复 iOS 18 上会话抽屉的搜索和关闭按钮没有背景的问题（[#5904](https://github.com/BotHarness/DeepSeekBot/issues/5904)）。
- 修复 iOS 18 上使用辅助功能大字号时，聊天标题栏只剩头像、看不到名称和状态的问题（[#5924](https://github.com/BotHarness/DeepSeekBot/issues/5924)）。
- 修复 iOS 18 底部标签栏图标偏上的问题，图标现在在标签栏内居中（[#5955](https://github.com/BotHarness/DeepSeekBot/issues/5955)）。
- 手机上阅读对话时标签栏不再移动；设置 → 标签栏新增开关，可在对话和会话中隐藏标签栏（[#5956](https://github.com/BotHarness/DeepSeekBot/issues/5956)）。
- 手机的 Chats 页不再左滑进入上一个聊天，页面和底栏不会左右移动（[#5957](https://github.com/BotHarness/DeepSeekBot/issues/5957)）。
- 手机 Chats 列表的行可以左滑：置顶、标为已读、打开设置（[#5958](https://github.com/BotHarness/DeepSeekBot/issues/5958)）。
- Android 设置里可以选强调色深浅（浅、中、深），影响底栏选中项和搜索、+ 按钮；默认的“中”比原来柔和（[#5966](https://github.com/BotHarness/DeepSeekBot/issues/5966)）。
- 手机只配对一台电脑且没有云端工作区时，直接显示这台电脑，不再有“全部环境”，分区也会一直显示（[#5968](https://github.com/BotHarness/DeepSeekBot/issues/5968)）。
- Android 打开“保持连接”后，离开应用时连接检查会继续运行；有些手机息屏后会暂停应用，现在会提示你打开需要的电池设置，以便收到审批提醒。应用被划掉后，在通知里点“允许这次”仍要等重新打开应用才会送达（[#5994](https://github.com/BotHarness/DeepSeekBot/issues/5994)）。
- 远程 MCP 应用的连接卡不再显示为只读，因为权限由登录决定，而且可能改变。日程的普通默认值保留日程卡，只有真正的 Discord 或 Slack 回复才显示为回复（[#6001](https://github.com/BotHarness/DeepSeekBot/issues/6001)）。
- 接入聊天平台的卡片用 Bot 平时的头像；手机审批页面上收起的邮件会淡入页面底色（[#6001](https://github.com/BotHarness/DeepSeekBot/issues/6001)）。
- 为私有线路配对添加局域网码后，重启应用仍会保留该配对。已保存的线路可以恢复时，无需重新批准，原配对就会重新显示（[#6002](https://github.com/BotHarness/DeepSeekBot/issues/6002)）。
- 修复 iOS 使用辅助功能大字号时设置选项的当前值被截断的问题，现在显示在标题下方（[#6004](https://github.com/BotHarness/DeepSeekBot/issues/6004)）。
- 手机、桌面和 Web 的环境列表把在线的电脑排在前面，离线的单独放在下面一组（[#6015](https://github.com/BotHarness/DeepSeekBot/issues/6015)）。
- 修复手机空闲时直连反复断开的情况：后台请求通过中继或局域网发送，频繁断开时逐步延长重试间隔（[#6016](https://github.com/BotHarness/BotHarness/issues/6016)）。
- 修复 iOS 18 浅色模式下弹出面板里的设置卡片与背景同色、看不出边界的问题，现在与设置页面的卡片一致（[#6018](https://github.com/BotHarness/DeepSeekBot/issues/6018)）。
- 修复 iOS 使用辅助功能大字号时设置行右侧的值被挤成每行几个字的问题，现在显示在标题下方（[#6051](https://github.com/BotHarness/DeepSeekBot/issues/6051)）。
- 修复 iOS 18 大字号下聊天页顶部环境名称过早被截断的问题（[#6052](https://github.com/BotHarness/DeepSeekBot/issues/6052)）。
- 设置里的账号页新增“退出登录”和“删除账号”，不用再从“配对电脑”里找（[#6056](https://github.com/BotHarness/DeepSeekBot/issues/6056)）。
- Google 文档和表格的审批卡片现在会显示文档标题和内容、表格范围和行，手机上每项都带应用图标，不再归入“其他字段”。手机上，不可撤销请求的影响说明只显示一次，审批页标题改为请求的类型，邮件“展开全文”下方不再留出空白，自动审批标签在大字号下会换行，问题的回答框在聊天、动态和请求页中的样式和行为一致。应用内提醒不再重复重启前已提醒过的请求，在动态或对应聊天打开时不再出现，并会写明审批要做什么（[#6063](https://github.com/BotHarness/DeepSeekBot/issues/6063)）。
- 在手机上，成员只会看到可用的设置，遇到只有所有者能修改的设置时会看到说明，存储页显示本机空间。（[#6074](https://github.com/BotHarness/DeepSeekBot/issues/6074), [#6078](https://github.com/BotHarness/BotHarness/pull/6078)）
- 新授权的页面会在几秒内出现在手机上已打开的设置中。（[#6092](https://github.com/BotHarness/DeepSeekBot/issues/6092), [#6095](https://github.com/BotHarness/BotHarness/pull/6095)）
- 从链接打开仅所有者可用的手机设置时，会说明谁可以修改。成员失去权限时，已打开的预设编辑页会变为只读。（[#6101](https://github.com/BotHarness/DeepSeekBot/issues/6101), [#6104](https://github.com/BotHarness/BotHarness/pull/6104)）
- Android 上从对话返回时，消息区域不再在切换到「对话」列表前短暂变成空白；消息和卡片会一直显示，直到切换动画把它们移走（[#6115](https://github.com/BotHarness/DeepSeekBot/issues/6115)）。
- 手机上的聊天、Session 和 Chats 列表在加载历史时改为显示标准加载指示器，不再显示占位行；新建的 Session 打开时会直接显示你发送的第一条消息（[#6133](https://github.com/BotHarness/DeepSeekBot/issues/6133)、[#6134](https://github.com/BotHarness/DeepSeekBot/issues/6134)）。（[#6135](https://github.com/BotHarness/BotHarness/pull/6135)）
- 在 Android 上，环境面板打开后列表出现时不再卡顿：每一行改为一个原生 Material 视图绘制，不再由许多小视图拼成（[#6145](https://github.com/BotHarness/DeepSeekBot/issues/6145)）。（[#6175](https://github.com/BotHarness/BotHarness/pull/6175)）
- 在 Android 上，点 Chats 左上角的环境名后，环境面板会立即打开：先显示标题和标准加载指示器，再填入各行，不再停顿一下才出现，填入列表时也不掉帧（[#6145](https://github.com/BotHarness/DeepSeekBot/issues/6145)）。（[#6160](https://github.com/BotHarness/BotHarness/pull/6160)）
- Android 底部面板（包括环境面板和模型选择面板）不再显示关闭 × 按钮；向下滑、点面板外或按返回即可关闭；点拖动手柄不会关闭面板。TalkBack 在拖动手柄上提供“关闭”操作。iOS 保留关闭按钮（[#6146](https://github.com/BotHarness/DeepSeekBot/issues/6146)）。（[#6160](https://github.com/BotHarness/BotHarness/pull/6160)）
- 修复了 Android 上在群聊里滑动消息回复时，发送者头像停在原处、不随消息移动的问题（[#6149](https://github.com/BotHarness/DeepSeekBot/issues/6149)）。（[#6155](https://github.com/BotHarness/BotHarness/pull/6155)）
- 离开聊天或重启手机应用后，草稿会保留回复对象、@ 提及、技能和附件。原消息已不存在时，会清除回复对象和自动添加的 @ 提及。切换会话也会保留草稿文字（[#6153](https://github.com/BotHarness/DeepSeekBot/issues/6153)、[#6157](https://github.com/BotHarness/BotHarness/pull/6157)）。
- 创建 Bot 时，环境选择现在和环境切换器的顺序一致：在线的环境排在前面，离线的环境放在单独的分组里（[#6162](https://github.com/BotHarness/DeepSeekBot/issues/6162)）。（[#6164](https://github.com/BotHarness/BotHarness/pull/6164)）
- 移动端的「动态」和 Session 顶部现在也按 git 仓库名称呼 DeepSeek Session：顶部在仓库名旁注明 worktree，「动态」显示项目自己的图标或外观（[#5728](https://github.com/BotHarness/DeepSeekBot/issues/5728)）。普通文件夹仍显示文件夹名。更新后，App 会重新读取一次 Session 列表，所以更新前就已列出的 Session 也会显示仓库名。
- Android 的消息、输入框和列表主文字变大（16sp），说明和标签为 14sp（[#5851](https://github.com/BotHarness/DeepSeekBot/issues/5851)）。
- Android 通话控件改为 Material 按钮，挂断按钮更大（[#5864](https://github.com/BotHarness/DeepSeekBot/issues/5864)）。
- Android 上离开带有审批卡或问题卡的对话、或提交问题卡后，系统日志不再出现 “view already removed from parent” 错误；卡片中的原生内容会随卡片一起卸载，不再残留挂载（[#6053](https://github.com/BotHarness/DeepSeekBot/issues/6053)）。
- 在 Android 上，邮件卡片的发件账号行和网页卡片的网址主机、路径会在卡片内换行，不再在右边缘被截断；任意字号下，聊天、“动态”和审批页都一样（[#6067](https://github.com/BotHarness/DeepSeekBot/issues/6067)）。
- Android 聊天气泡改用 Material 色调：自己的消息是对话颜色的浅色，Bot 的消息是中性色（[#5844](https://github.com/BotHarness/DeepSeekBot/issues/5844)）。
- 修复了 Android 聊天列表在顶部时渐隐压暗首行和重新连接提示的问题，以及 Android 对话中输入框与标签栏之间出现暗带的问题（[#6129](https://github.com/BotHarness/DeepSeekBot/issues/6129)、[#6130](https://github.com/BotHarness/DeepSeekBot/issues/6130)）。（[#6131](https://github.com/BotHarness/BotHarness/pull/6131)）
- Android 聊天和会话的顶栏改用 Material 色调：顶部色带、圆角消息区、色调按钮，名称用对话的颜色（[#5843](https://github.com/BotHarness/DeepSeekBot/issues/5843)）。
- Android 对话中键盘开合更顺滑：输入框和渐隐不再等待页面更新，点输入框时也不会在动画中途重绘整个对话（[#6144](https://github.com/BotHarness/DeepSeekBot/issues/6144)）。（[#6169](https://github.com/BotHarness/BotHarness/pull/6169)）
- 修复了 Android 对话中键盘弹出结束时页面跳一下、收起时最新消息短暂滑到输入框后面的问题；现在列表和输入框一起移动（[#6137](https://github.com/BotHarness/DeepSeekBot/issues/6137)）。（[#6138](https://github.com/BotHarness/BotHarness/pull/6138)）
- Android 聊天和会话里的控件按下时显示水波纹（[#5858](https://github.com/BotHarness/DeepSeekBot/issues/5858)）。
- Android 设置新增五种配色风格和十二种主题色（[#5884](https://github.com/BotHarness/BotHarness/issues/5884)）。
- Android 输入框改为没有描边的 Material 色调输入框，附件、语音和发送改用原生按钮（[#5846](https://github.com/BotHarness/DeepSeekBot/issues/5846)）。
- 已连接的 Android 应用在收到 Gmail、Google 日历和 Composio 写操作时，提醒不再提供**允许这次**和**拒绝**按钮；点按后打开请求，提醒里只出现应用名。尚未更新的 Host 发来的推送仍可能显示按钮，但**允许这次**不会再批准这类写操作（[#5829](https://github.com/BotHarness/DeepSeekBot/issues/5829)）。
- Android 对话框里没有后续操作的按钮会立即关闭对话框，标题和正文改用 Material 字号（[#5856](https://github.com/BotHarness/DeepSeekBot/issues/5856)）。
- 在 Android 上长按发送失败的消息即可重试或删除（[#4929](https://github.com/BotHarness/DeepSeekBot/issues/4929)）。
- Android 的跳到最新、消息多选和消息菜单改用扁平的 Material 色调（[#5847](https://github.com/BotHarness/DeepSeekBot/issues/5847)）。
- Android 聊天顶栏和输入框的按钮按下时会变换形状（[#5861](https://github.com/BotHarness/DeepSeekBot/issues/5861)）。
- 在 Android 上，所有无法衡量进度的等待（包括 Host 重连）都改用 Material 3 Expressive 加载指示器（[#5839](https://github.com/BotHarness/BotHarness/issues/5839)）。
- Android 上，活动筛选改为可连续勾选的菜单，聊天可从子菜单移至分区（[#5853](https://github.com/BotHarness/DeepSeekBot/issues/5853)）。
- Android 菜单改用原生分段的 Material 菜单，当前选项用颜色和勾标出（[#5852](https://github.com/BotHarness/DeepSeekBot/issues/5852)）。
- Android 消息菜单改为原生菜单，表情回应放在末尾，不用滑动即可看全（[#5854](https://github.com/BotHarness/DeepSeekBot/issues/5854)）。
- 在 Android 上，模型选择面板改为原生 Material 面板：模型行从第一帧起就按整行宽度显示，不再每行只显示一个字；打开时不再长时间卡顿；滚动列表时，提供方筛选圆点不再画到面板上方的界面上；加载模型列表时显示标准加载指示器，不再显示占位行。iOS 也改为显示同样的加载指示器（[#6127](https://github.com/BotHarness/BotHarness/issues/6127)、[#6141](https://github.com/BotHarness/BotHarness/issues/6141)）。（[#6142](https://github.com/BotHarness/BotHarness/pull/6142)）
- 在 Android 上，模型列表出现后，模型选择面板的加载指示器不再停留在第一行模型上（[#6127](https://github.com/BotHarness/BotHarness/issues/6127)）。（[#6165](https://github.com/BotHarness/BotHarness/pull/6165)）
- 在 Android 上，模型选择面板会一直显示加载指示器，直到模型行画出来，不再出现空白区域；刷新按钮会重新加载模型列表并显示进度；点按提供方筛选圆点的中间也能选中它（[#6127](https://github.com/BotHarness/BotHarness/issues/6127)）。（[#6150](https://github.com/BotHarness/BotHarness/pull/6150)）
- Android 上，验证电脑页的次按钮改为色调按钮，已选电脑不再有描边圈（[#5942](https://github.com/BotHarness/DeepSeekBot/issues/5942)）。
- Android 所有页面的控件按下时都显示水波纹（[#5859](https://github.com/BotHarness/DeepSeekBot/issues/5859)）。
- Android 聊天搜索从搜索按钮展开，并收回按钮，顶栏不再跳动（[#5860](https://github.com/BotHarness/DeepSeekBot/issues/5860)）。
- Android 分区面板重新显示标题（[#5944](https://github.com/BotHarness/DeepSeekBot/issues/5944)）。
- Android 选中消息后的操作集中到底部的浮动工具栏（[#5863](https://github.com/BotHarness/DeepSeekBot/issues/5863)）。
- Android 设置中，较长的值会显示在标题下方，不再把标题挤成一列单字（[#5881](https://github.com/BotHarness/BotHarness/issues/5881)）。
- Android 的底部面板改为标题靠左、操作靠右，列表行有了可见的底色（[#5857](https://github.com/BotHarness/DeepSeekBot/issues/5857)）。
- Android：在弹出面板里已滚动的列表上向下拖（例如创建 Bot 头像列表滚到底后），现在会先把列表往回滚，列表回到顶部后才拖动面板（[#6148](https://github.com/BotHarness/DeepSeekBot/issues/6148)）。（[#6163](https://github.com/BotHarness/BotHarness/pull/6163)）
- Android 的撤销和简短提示改用 Material Snackbar；Android 13 及以上复制时不再重复提示（[#5855](https://github.com/BotHarness/DeepSeekBot/issues/5855)）。
- Android 的提及和技能提示改为原生菜单，语音消息改用波浪进度条（[#5865](https://github.com/BotHarness/DeepSeekBot/issues/5865)）。
- Android 底栏改为更小的悬浮栏，背后能看到列表内容，点按标签时不再弹出名字（[#5842](https://github.com/BotHarness/DeepSeekBot/issues/5842)）。
- Android 的卡片、标签、建议列表和提示改用色调区分，不再画细描边；最大字号下连接提示的文字不再超出边框（[#5841](https://github.com/BotHarness/DeepSeekBot/issues/5841)）。
- 在 Android 上，所有界面和控件改用同一套鲜明配色，由品牌色、强调色或 Host 颜色生成（[#5840](https://github.com/BotHarness/BotHarness/issues/5840)）。
- 手机上的审批卡片里，每个应用操作只显示一次，并排在“详情”之前；“详情”里只保留卡片折叠起来的操作。“详情”用易读的名字显示工具，工作目录不再显示你的主目录路径（[#6045](https://github.com/BotHarness/DeepSeekBot/issues/6045)）。
- “动态”里的条目和读屏标签改用卡片上的说法，例如“请求使用一个应用”或“打开网站”，不再显示工具名（[#6045](https://github.com/BotHarness/DeepSeekBot/issues/6045)）。
- 没有附件的邮件卡片末尾不再留一段空白；应用操作的值使用普通字体；在 Android 上，“详情”链接和卡片文字对齐（[#6045](https://github.com/BotHarness/DeepSeekBot/issues/6045)）。
- 中文界面里，日程时长和常用的文档、表格操作名会翻译显示，聊天消息里不再出现 `*粗体*` 这样的原始标记（[#6045](https://github.com/BotHarness/DeepSeekBot/issues/6045)）。
- Host Owner 可通过自定义角色授予 `approvals.reviewer`。获得授权的人类可设置 Host 审批员模型，也可为自己管理的 Bot 单独设置。Bot 默认跟随 Host，转移后恢复为跟随 Host。桌面和网页的设置里，Owner 和获得授权的人可以看到 Host 的审批模型，以及自己管理的 Bot 的审批模型；手机上可以改 Bot 的审批模型。此改动扩展了 [#5812](https://github.com/BotHarness/DeepSeekBot/pull/5812) 中的 Host 审批员设置。
- 在 iPhone 和 Android 上，左滑消息行即可回复，从聊天空白处左滑可打开资料页。iPhone 上也可以长按消息，再选「回复」（[#6113](https://github.com/BotHarness/DeepSeekBot/issues/6113)、[#6114](https://github.com/BotHarness/BotHarness/pull/6114)）。
- 「自定义电脑」中的系统图标各行列对齐，选中圆环会留在当前格子内（[#4475](https://github.com/BotHarness/DeepSeekBot/issues/4475)）。
- Gmail、Google 日历和 Composio 写操作的审批卡现在会显示操作、账号、收件人、主题、时间和正文开头，并列出 Composio 批量调用里的每一项操作。频道预览读起来是一句话，通知和外部聊天里只出现应用名（[#5811](https://github.com/BotHarness/DeepSeekBot/issues/5811)）。
- 等待登录的 Google 账号刷新后仍然显示**打开登录页**按钮（[#5811](https://github.com/BotHarness/DeepSeekBot/issues/5811)）。
- 邮件的审批卡现在按邮件的样子显示：主题、发件账号、收件人、抄送、密送、完整正文和附件，每个链接都带上真实地址。较长的正文先收起，点一下在原处展开。HTML 邮件以文字显示，没有显示的内容会在卡片上计数（[#5888](https://github.com/BotHarness/DeepSeekBot/issues/5888)）。
- 在 Team 模式下，`group-create` 可以在建群时同时添加有资格加入的团队成员和 Bot。([#5033](https://github.com/BotHarness/DeepSeekBot/issues/5033))
- 设置了群昵称后，你在这个群里的所有消息（包括以前的消息和引用回复）都会显示群昵称，电脑和手机都一样；清除群昵称后恢复显示聊天名字。手机上的群成员列表现在也会列出群里的人，显示他们的群昵称和头像，排在 Bot 前面，成员数也把人算进去；群消息里也会显示别人的头像（[#4446](https://github.com/BotHarness/DeepSeekBot/issues/4446)）。
- 桌面端、iOS 和 Android 新建群聊时，成员列表分为 Bot 和人员两组，建群时即可拉人入群。([#5033](https://github.com/BotHarness/DeepSeekBot/issues/5033))
- 修复了 iPhone 上消息很少的对话和会话在键盘收起后停在偏上位置、随后突然落下，以及首次打开与键盘收起后的位置略有不同的问题（[#6176](https://github.com/BotHarness/DeepSeekBot/issues/6176)）。（[#6177](https://github.com/BotHarness/BotHarness/pull/6177)）
- 在成员已隔离的 Host 上，成员的 Bot 默认不能再使用订阅账号，除非 Owner 在「Team 工作台 › 内部成员设置」里允许。更新后，已经在用订阅账号的成员 Bot 会停止回复并说明原因；换一个 API 模型，或找 Owner 允许。混合路由组只跳过其中的订阅成员。使用订阅账号的 Bot 不受隔离，角色授权、模型选择和隔离状态现在会写明这一点（[#4183](https://github.com/BotHarness/DeepSeekBot/issues/4183)）。
- 在移动端打开消息操作菜单即可查看发送时间，较早的消息同时显示日期。发送和阅读状态仍在会话中显示（[#4680](https://github.com/BotHarness/DeepSeekBot/issues/4680)）。
- 移动端提问卡片将选项分组显示，每项保留字母标记。未选中的字母标记使用虚线边框，选中后填充强调色。点按单选项即可提交。操作卡片采用实色、无边框的胶囊按钮（[#4679](https://github.com/BotHarness/DeepSeekBot/issues/4679)）。
- Android 上资料页的返回按钮改为无底色的 Material 3 图标按钮，默认资料横幅现在铺满整个横幅区域，不再留出空白条（[#6147](https://github.com/BotHarness/BotHarness/issues/6147)）。（[#6152](https://github.com/BotHarness/BotHarness/pull/6152)）
- 手机「设置」新增**提示词预设**：查看所连 Host 的预设、每个预设改了几处、内置默认是否已更新，并可选择全局预设。桌面和手机现在通过同一份读取逻辑调用 Host 的提示词预设接口，格式不对的返回在两端按同样方式丢弃或拒绝（[#4423](https://github.com/BotHarness/DeepSeekBot/pull/4423)）。
- 在 Android 和 iPhone 上，面板、问题卡片和其他卡片里图标或标记旁的长文字会在行内换行，不再停在一行、在边缘被截断（[#6107](https://github.com/BotHarness/DeepSeekBot/issues/6107)）。
- 在 iOS 和 Android 上，可从 Bot 资料或聊天中的会话链接打开会话，查看会话标题和消息原文、发送后续消息并选择下一轮使用的模型（[#4559](https://github.com/BotHarness/DeepSeekBot/issues/4559)）。
- 手机上的对话和会话现在共用一套历史与输入框的键盘布局，键盘开合时两者的移动方式一致（[#6170](https://github.com/BotHarness/DeepSeekBot/issues/6170)）。（[#6172](https://github.com/BotHarness/BotHarness/pull/6172)）
- 新建代码会话在发送第一条消息前，输入框的模型按钮就会显示将要使用的模型；点按模型按钮后选择面板立即打开，不再停顿（[#6126](https://github.com/BotHarness/BotHarness/issues/6126)、[#6127](https://github.com/BotHarness/BotHarness/issues/6127)）。（[#6128](https://github.com/BotHarness/BotHarness/pull/6128)）
- Host 所有者可以在 Team 工作台 › 内部成员 › 内部成员设置里，或用 `deepseekbot private-folders`、`private-folder-add` 和 `private-folder-remove`，管理 Linux 成员 Shell 隔离时隐藏的文件夹。所有者授予的 Workspace 权限可让对应会话访问这些文件夹。Host 会报告 Shell 文件系统隔离是否可用。 （[#5786](https://github.com/BotHarness/DeepSeekBot/issues/5786)）
- 手机上，“始终允许”范围菜单不再把每一项都显示为已选中，自动审批的说明改为显示在菜单内；应用内提醒不再给私聊加“#”，不再在你正在查看的聊天中出现，重启后不再重复出现，也不再挡住返回按钮。较长的网址和发件账号现在会正常换行，Android 卡片按钮在最大字号下也保持胶囊形状（[#6042](https://github.com/BotHarness/DeepSeekBot/issues/6042)）。
- 在 Android 上，点按问题卡片的“其他回答”后，编辑器打开时键盘会直接弹出；聊天、“动态”和审批页都一样（[#6102](https://github.com/BotHarness/DeepSeekBot/issues/6102)）。
- 接入聊天平台的请求在“动态”、会话预览和提醒里显示为“请求接入聊天平台”，不再显示工具名（[#6102](https://github.com/BotHarness/DeepSeekBot/issues/6102)）。
- 聊天平台卡片结束后显示“已接入”或“未接入”，不再显示“已允许一次”或“已拒绝”（[#6102](https://github.com/BotHarness/DeepSeekBot/issues/6102)）。
- 如果 Host 已不再保留这个聊天平台请求（例如 Host 重启后），点按卡片后它会显示已过期，不再报账号读取失败、按钮仍可点（[#6102](https://github.com/BotHarness/DeepSeekBot/issues/6102)）。
- 手机请求卡片上的 Google 日历、文档、表格、云端硬盘以及 Asana 和 Discord 图标现在显示渐变和完整形状，不再是平涂色块（[#6038](https://github.com/BotHarness/DeepSeekBot/issues/6038)）。
- 点按「聊天」中的悬浮加号，打开创建卡片并新建群聊或 Bot。Host 所有者可从「会话」打开新建会话页面。中英文会话列表的起始位置一致（[#4974](https://github.com/BotHarness/DeepSeekBot/issues/4974)）。
- 手机端：创建 Bot 和导入时，最后一步保持显示，按钮内显示加载指示；成功后直接以新 Bot 的私聊替换创建页面，不再出现额外的结果页，返回也不会回到表单。若在发送前失败，表单保持可编辑，显示错误，按钮恢复可再次提交（[#6156](https://github.com/BotHarness/DeepSeekBot/issues/6156)）。（[#6159](https://github.com/BotHarness/BotHarness/pull/6159)）
- 在 Android 上，点按问题卡片的“其他回答”或输入框的展开按钮后，全屏草稿编辑器第一次点按就能稳定弹出键盘：它会在半秒内反复请求键盘，直到键盘开始升起（[#6102](https://github.com/BotHarness/DeepSeekBot/issues/6102)）。
- 手机端的 Host 指纹和手机指纹改为 4 行、每行 4 组显示。轻点即可复制，iOS 和 Android 都会提示「指纹已复制」。成员登录 Team Host 后直接进入该 Host 的聊天，不再停在工作区列表（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- 在手机设置中开启「会话」标签页，即可在同一列表中打开 Bot 会话和 Host 原生会话。Host Owner 可以从手机或 CLI 继续原生会话（[#4932](https://github.com/BotHarness/DeepSeekBot/issues/4932)）。
- 手机端「IM 应用」和「外部联系人」在左侧一列显示各应用的图标（飞书、Slack、Discord、微信、QQ），一眼就能看出 Bot 或联系人用的是哪个应用（[#5455](https://github.com/BotHarness/DeepSeekBot/issues/5455)）。
- 手机端「设置」新增「IM 应用」：查看这台电脑上的每个 IM 应用，把它绑定到某个 Bot、换到另一个 Bot 或解除绑定。Bot 资料页新增「外部联系人」：批准给 Bot 发消息的人并选择角色，之后可以改角色、拒绝申请或移除配对（[#5454](https://github.com/BotHarness/DeepSeekBot/pull/5454)）。
- 手机现在能完成"把 QA Cards 接入 Discord"这类聊天平台卡片：提供**连接**和**暂不接入**、原生账号选择（使用、换绑、重连）、Host 上还没有账号时的添加指引，Host 拒绝时也会显示提示（[#6065](https://github.com/BotHarness/BotHarness/issues/6065)）。
- 以成员身份登录 Team Host 的手机，现在可以用设备配对链接或配对码，以 Owner 身份重新配对这台 Host。之前会用成员登录去刷新路由，导致提示「连不上你的电脑」（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- 手机等待电脑批准时不会再卡住。等待期间连接断开或没有回应（比如切去电脑上批准时），手机会用同一把密钥自动重连，电脑批准后就能完成配对。出错后用同一个配对链接重试也能成功，不会再报「配对邀请无效」。配对成功后页面显示「已配对」和「完成」按钮，不再一直转圈（[#4525](https://github.com/BotHarness/DeepSeekBot/pull/4525)）。
- iPhone 上，聊天资料设置提示改为等 Team 登录面板（包括切换成员）完全关闭后再打开，不再在面板关闭过程中弹出（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- iPhone：在 Bot 资料页打开并返回审批记录、总是允许规则、工作区授权或电脑和浏览器使用权等页面后，标签栏不再重新出现；它在资料页上保持隐藏，离开资料页时才显示一次（[#6166](https://github.com/BotHarness/DeepSeekBot/issues/6166)）。（[#6168](https://github.com/BotHarness/BotHarness/pull/6168)）
- 在空聊天中下拉不会再弹出键盘。现在只有在最新消息处继续上拉才会聚焦输入框，Android 与 iOS 一致，会话页面也支持这个手势（[#6171](https://github.com/BotHarness/DeepSeekBot/issues/6171)）。（[#6173](https://github.com/BotHarness/BotHarness/pull/6173)）
- 手机端：请求的单独页面现在和聊天、活动里的卡片一致：连接应用会显示图标、账号和权限，以及「为这个 Bot 开启 / 仅这一次 / 不用」，不再列出原始工具参数；邮件也会显示附件。提问的选项单选显示单选按钮、多选显示复选框，问题文字作为标题朗读，标签改为「需要你回答」（[#6043](https://github.com/BotHarness/DeepSeekBot/issues/6043)）。
- 回复被拒绝后，手机会先确认 Host 是否已保存消息，再显示为未发送（[#5959](https://github.com/BotHarness/DeepSeekBot/pull/5959)）。
- 手机上的关联会话显示在 Bot 消息气泡内。会话记录像聊天消息一样滚动到顶部栏和输入栏下方。会话菜单可停止会话、选择模型，或对符合条件的事项归档和取消归档（[#4931](https://github.com/BotHarness/DeepSeekBot/issues/4931)）。
- 手机「会话」支持按标题或 Human 消息搜索、按来源筛选，并在本机记住排序方式。`deepseekbot session-list` 也支持这些选项（[#4933](https://github.com/BotHarness/DeepSeekBot/issues/4933)）。
- 修复 iPhone 开发版切换到另一位团队成员时的报错。（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）
- iPhone 上，内容较短的聊天（例如只有几条 Bot 消息的 Bot 私聊）在列表已位于最新消息时，不再一直停在加载骨架和「重试」上（[#6117](https://github.com/BotHarness/DeepSeekBot/issues/6117)）。
- 手机端：设置里的「用量」卡片和用量页面在 Host 连上后会自动重新读取，不再一直显示离线错误、要点「重试」才恢复（[#6055](https://github.com/BotHarness/DeepSeekBot/issues/6055)）。
- 提示词预设：手机上全局预设那一行在右侧显示**全局**，不再混在灰色说明文字里；没有改动的预设在手机和桌面都显示**没有改动**。桌面端「提示词」设置页在回到窗口时会重新读取预设，在手机上改的全局预设无需重新打开设置就能看到（[#4508](https://github.com/BotHarness/DeepSeekBot/pull/4508)）。
- 提示词预设在手机 App 回到前台时会重新读取 Host；桌面和手机上，较早发出但较晚返回的读取不会再覆盖较新的结果；刷新失败时保留已显示的预设并提供「重试」；编辑器打开期间内置文本变化时，「恢复为内置」仍会正确移除覆盖（[#4508](https://github.com/BotHarness/DeepSeekBot/pull/4508)）。
- Host 重连期间，私聊标题栏会持续显示重连状态，聊天列表保留原有的排序和分组（[#5667](https://github.com/BotHarness/BotHarness/issues/5667)）。
- 「从 Session 创建」现在会按项目规划 Bot，一次就能把它们全部创建出来，和新手引导一样（[#5697](https://github.com/BotHarness/DeepSeekBot/issues/5697)）。同一个 git 仓库的所有 worktree 和子文件夹算作一个项目，以仓库名命名；创建的 Bot 只获得主目录的权限；文件夹显示项目自己的图标或外观。移动端的 Session 列表显示仓库名，并在旁边注明 worktree。
- 在 Android 上，Session 使用抽屉式导航时，用手指慢慢拖动较宽的代码块或表格，又能左右滚动了。抽屉关着时不再抢走向左的拖动；代码块已经滚开时向右拖，会先把它滚回开头，之后才打开抽屉（[#6140](https://github.com/BotHarness/DeepSeekBot/issues/6140)）。（[#6143](https://github.com/BotHarness/BotHarness/pull/6143)）
- 手机 Session 抽屉：点选 Session 后抽屉立即关闭，Session 原地替换且不再滑入（Android 即时切换，iPhone 短暂淡入淡出），中间不再闪出多余的标题栏；下拉刷新转圈位于抽屉标题栏下方；抽屉现在覆盖在标签栏之上，不再位于其下层（[#6132](https://github.com/BotHarness/BotHarness/issues/6132)）。（[#6136](https://github.com/BotHarness/BotHarness/pull/6136)）
- Host 的局域网连接失去响应时，Tobs 会更快检查已保存的连接地址，并在聊天页面显示重连状态（[#5667](https://github.com/BotHarness/BotHarness/issues/5667)）。
- 存储用量读取失败时，桌面和手机的存储设置会显示错误，不再把上一次的总量当成当前值，清理后的重新读取也一样（[#4522](https://github.com/BotHarness/DeepSeekBot/issues/4522)）。
- 在桌面端和 Web 端，已登录的远程 Team Host 会显示「已登录为 …」；被 Host 拒绝时显示「需要重新登录」或「账号已停用」。它的 ⋯ 菜单新增「重新登录…」「切换账号…」「退出登录」。切换账号的确认会写明哪个账号将退出，登录的密码框改叫「密码」，并提示第一次登录用一次性密码（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- Team 成员的密码被重置、被退出登录或账号被停用后，手机不再把 Host 显示成离线并一直重试，而是提示「需要重新登录」或「账号已停用」。点「重新登录」直接登录同一账号，不需要新邀请。密码框现在叫「密码」，并提示第一次登录用一次性密码（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- Team 所有者添加成员或重置密码后，会直接看到邀请二维码、「复制邀请文字」和「复制邀请链接」；成员详情里的「邀请登录…」可以重发邀请，不改密码。邀请文字包含手机链接、电脑地址、用户名、一次性密码和 Host 指纹。如果 Host 还没有成员可用的 HTTPS 地址，会直接提醒，不再给出连不上的链接（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- Team 成员打开远程 Host 的设置时，只显示自己的部分（外观、通知、连接），不再显示会报原始错误的所有者全局页面（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- Team 成员可以查看和移除自己 Bot 的 Skill（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- 手机端：没有创建 Bot 权限的 Team 成员，新建菜单里不再出现「创建 Bot」「导入」和「市场」（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- 手机端：侧边栏里 Team Host 的菜单新增「切换账号」，可用另一个用户名和密码登录；「取消配对」改为「退出登录」，并说明之后如何重新登录（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- 手机端：什么都不能创建的 Team 成员不再看到点了没反应的「+」按钮；Team Host 的「退出登录」改为说明之后需要 Host 所有者重新发邀请（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- 手机端「以成员身份加入」新增用 Host 地址和用户名登录（先核对 Host 指纹），已有账号的成员不再需要新邀请。Team Host 的「退出登录」也改为说明可以这样重新登录（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。
- Android 环境面板打开时更流畅，每一行的 ⋯ 按钮也重新显示图标。电脑上的计数角标会随系统字号缩放，TalkBack 会把菜单项读作按钮（[#6145](https://github.com/BotHarness/DeepSeekBot/issues/6145)）。
- 在 Android 设置中切换「显示标签栏」后，已打开的对话会立即更新输入框上方的间距（[#6170](https://github.com/BotHarness/DeepSeekBot/issues/6170)）。
- 手机上未发送草稿中的图片和文件，在重启或覆盖安装应用后仍会保留。发送或清空草稿后，应用会清理保存的副本（[#6195](https://github.com/BotHarness/DeepSeekBot/issues/6195)）。
- 在手机上重新打开群聊草稿时，只有输入 @ 提及时才会显示候选名单（[#6185](https://github.com/BotHarness/DeepSeekBot/issues/6185)）。
- 手机的聊天列表和会话侧栏会用「[草稿] …」显示未发送的内容，直到发送或清空草稿（[#6186](https://github.com/BotHarness/DeepSeekBot/issues/6186)）。
- 手机原生会话中，最新消息与输入框之间的间距现在和聊天对话一致（[#6170](https://github.com/BotHarness/DeepSeekBot/issues/6170)、[#6178](https://github.com/BotHarness/BotHarness/pull/6178)）。
- 在手机会话侧栏切换会话时，当前会话的标题和消息会保留到新会话就绪。等待超过 1.5 秒才会显示加载提示（[#6183](https://github.com/BotHarness/DeepSeekBot/issues/6183)）。
- Android 聊天和会话里的键盘开合更流畅（[#6144](https://github.com/BotHarness/DeepSeekBot/issues/6144)）。
- Android 会话侧栏的「筛选与排序」现在和动态页的筛选操作一致。Android 和 iOS 的会话筛选都提供「全部重置」（[#6192](https://github.com/BotHarness/DeepSeekBot/issues/6192)）。

#### Host 和 AX 发布说明

- Claude Code 编辑时、提交前检查暂存文件时，以及 CI 中，都会用类型信息检查是否有遗漏处理的异步任务和其他新增违规。已有问题清单只能缩短（[#4296](https://github.com/BotHarness/BotHarness/issues/4296), [#4299](https://github.com/BotHarness/BotHarness/pull/4299)）。
- 本地运行 `pnpm lint` 或运行 CI 时，会检查 Host 接口和 Bot 工具是否有对应的 CLI 命令，数据库迁移是否命名且顺序正确，工具是否声明了副作用，桌面和手机是否重复实现 Host 读取，以及有没有新增长时间高频查询（[#4402](https://github.com/BotHarness/BotHarness/pull/4402), [#4624](https://github.com/BotHarness/BotHarness/pull/4624), [#4639](https://github.com/BotHarness/BotHarness/pull/4639)）。
- 已配对设备、电脑关系、网页端的电脑和浏览器状态、群发请求、新手引导、账号登录、审批和提问卡片、设备请求、账号环境以及私聊上下文，现在会在 Host 发出变更通知时刷新，减少频繁查询。手机上已打开的私密输入表单也会随通知更新，并定期补查以防漏掉通知（[#4541](https://github.com/BotHarness/BotHarness/issues/4541)、[#4542](https://github.com/BotHarness/BotHarness/issues/4542)、[#4543](https://github.com/BotHarness/BotHarness/issues/4543)、[#4609](https://github.com/BotHarness/BotHarness/issues/4609)）。
- 提交 PR 后，CI 根据改动文件和依赖选择测试。界面改动需要设计评审，以及浅色和深色的前后对照图。相关界面改动或运行完整 CI 时，组件图库会检查布局、键盘操作、无障碍、缩放和像素差异（[#4547](https://github.com/BotHarness/BotHarness/pull/4547), [#4557](https://github.com/BotHarness/BotHarness/pull/4557), [#4569](https://github.com/BotHarness/BotHarness/pull/4569)）。
- 功能地图和验证清单列出要运行的 Host 流程、以及需要记录的结果。Lint 检查其中的引用。CI 用 TLA+ 模型检查重复发送、收件重试后重复或漏处理，以及实时消息尚未保存便送出、重复送出或漏送的问题（[#1967](https://github.com/BotHarness/BotHarness/issues/1967), [#1971](https://github.com/BotHarness/BotHarness/issues/1971), [#4590](https://github.com/BotHarness/BotHarness/pull/4590), [#4599](https://github.com/BotHarness/BotHarness/pull/4599), [#4601](https://github.com/BotHarness/BotHarness/pull/4601)）。
- 本地 lint 和 CI 会检查 iOS 界面是否使用了当前版本不支持的外观，例如在旧版 iOS 上使用透明标签栏（[#5992](https://github.com/BotHarness/BotHarness/pull/5992)）。
- 预览或导出环境备份失败时，Tobs 会显示原因、出错步骤和错误代码。你可以点击「复制错误详情」、打开诊断日志或报告问题。备份 CLI 会返回相同的错误详情（[#6189](https://github.com/BotHarness/DeepSeekBot/issues/6189)、[#6190](https://github.com/BotHarness/BotHarness/pull/6190)）。
- 包含许多 Bot 的 Profile 启动更快了。Host 在启动后才在后台扫描 Bot 的记忆变更（[#6193](https://github.com/BotHarness/BotHarness/issues/6193)、[#6198](https://github.com/BotHarness/BotHarness/pull/6198)）。
- 同一份源码在不同平台构建出的浏览器和电脑查看器文件，现在逐字节一致（[#6182](https://github.com/BotHarness/BotHarness/pull/6182)）。
- 验证工具在 10 GiB 内存上限下逐个运行跟踪任务，给每个任务留够内存（[#6111](https://github.com/BotHarness/BotHarness/issues/6111)、[#6122](https://github.com/BotHarness/BotHarness/pull/6122)）。
- 文档构建生成页面时，现在能正确加载原生 Markdown 解析库（[#6120](https://github.com/BotHarness/BotHarness/issues/6120)、[#6124](https://github.com/BotHarness/BotHarness/pull/6124)）。
- Android QA 只在 Windows 上要求较短的检出路径，以避免构建时的路径错误（[#6121](https://github.com/BotHarness/BotHarness/issues/6121)、[#6123](https://github.com/BotHarness/BotHarness/pull/6123)）。

### Added

- 更新日志和问题报告会把更新尝试与之后观察到的启动关联起来。（[#4057](https://github.com/BotHarness/DeepSeekBot/issues/4057)）

- 可为 QQ 设置默认值，让新群聊收集所有消息。现有自定义选项和 QQ 热修版的默认值会保留。（[#3419](https://github.com/BotHarness/DeepSeekBot/issues/3419)）

- 手机下载入口新增“开始配对”，与 Bot 设置共用独立连接对话框，并可复用已有可用连接方式（[#4071](https://github.com/BotHarness/DeepSeekBot/issues/4071)）。

- 初次引导增加可跳过的手机连接步骤：各手机入口均先显示 App 安装引导，确认已安装后才开始连接。跳过不会发布连接，可从共享连接对话框返回，并在已配对手机读到 Host 内容后继续（[#4073](https://github.com/BotHarness/DeepSeekBot/issues/4073)）。

- 在连接对话框查看已配对电脑及实际线路状态，按可信 Host 身份归入账号分组。分别确认仅移除浏览器连接、撤销目标设备或停止指定线路；CLI 也可对明确选择的 Client 执行相同操作（[#4076](https://github.com/BotHarness/DeepSeekBot/issues/4076)）。

- 另一 Web 客户端可通过已有电脑关系获取具名、可单独撤销的授权；登记时核对所选 Host 身份，取消或断开后不接受迟到的访问授权（[#4111](https://github.com/BotHarness/DeepSeekBot/issues/4111)）。

- 远端聊天中的审批与问题回答使用所属会话的上下文，不再被本机选中频道错误拦截（[#4115](https://github.com/BotHarness/DeepSeekBot/issues/4115)）。

- 账号刷新可取消，重试表满时仍保留限流；已保存的线路变化同步到打开的 Client，写入失败保留原私有登记文件，取消授权后完成设备资源清理（[#4115](https://github.com/BotHarness/DeepSeekBot/issues/4115)）。

- 已验证的官方地址变化或账号任务重启后，重新公告地址，保留原关系、固定身份、独立线路及 Client 授权。账号邀请被拒绝时记录有界验证分类，不记录响应内容或身份值（[#4115](https://github.com/BotHarness/DeepSeekBot/issues/4115)）。

- 通过已验证的双向关系及各 Client 独立保存的授权，在环境中自动发现同账号电脑。完整双边账号证明也可为已有手动批准的 active 关系附加资格，保留其 ID、审批、授权和线路。自动连接保留当前视图，尊重主动断开，并在取消或重启后保留准确登记公钥的清理状态；尚无验证资格的手动关系及原生手机仍需明确登记（[#4115](https://github.com/BotHarness/DeepSeekBot/issues/4115)）。

- 创建 Bot、频道和 Human 私聊时明确显示目标环境，全部视图记住上次目标，离线时不自动改到本机。私聊联系人和会话均属于该环境；远端分组仅在对应环境内管理（[#4116](https://github.com/BotHarness/DeepSeekBot/issues/4116)）。

- 从环境的「更多操作 → 设置」进入后，独立选择一个具名环境，通过该环境的 Host 编辑模型和预设，并在切换前保存或放弃未保存的修改；本应用偏好与环境外观仍保存在本应用中（[#4117](https://github.com/BotHarness/DeepSeekBot/issues/4117)）。

- 将私有线路停止确认绑定到所检查的配置，避免停止并发替换后的新线路；CLI 执行与未知结果回读均核对同一配置代次（[#4120](https://github.com/BotHarness/DeepSeekBot/issues/4120)）。

- 保存失败或浏览器授权变化时保留连接更改保护，未识别的写入响应不视为成功；切换时保留已信任路由的原地址，并说明撤销后的重新授权及旧授权结果回读。存在新格式记录时，旧页面需重新加载后再管理连接（[#4120](https://github.com/BotHarness/DeepSeekBot/issues/4120)）。

- 在所选远程环境的设置中管理设备、单条路由和账号退出；执行前明确确认断开或验证并切换路由，操作结果未知时持久保留保护，避免重复提交。更换浏览器授权会取消此前的连接操作确认。CLI 停止私有路由须指定 `--connection-route-id`；可能自行断开的写入须指定 `--handover` 或 `--confirm-disconnect`（[#4120](https://github.com/BotHarness/DeepSeekBot/issues/4120)）。

- 新增团队模式：Host 所有者设置密码并用一次性密码添加成员，成员可在其他电脑上通过 HTTPS 登录。成员只能看到 Tobs，首次登录须先设置新密码，可浏览并加入公开频道；每个人的消息都显示自己的名字（[#4140](https://github.com/BotHarness/DeepSeekBot/issues/4140)）。

- 团队模式成员可以创建自己的私有 Bot，拥有自己的 Tob，只看到自己的活动和通知；其他成员无法找到、打开、私信或提及这些 Bot（[#4141](https://github.com/BotHarness/DeepSeekBot/issues/4141)）。

- 团队模式新增角色：所有者和管理员可以分配管理员、成员或由固定权限组成的自定义角色，查看并登出成员的设备；所有者可以把所有权转交给其他成员（[#4142](https://github.com/BotHarness/DeepSeekBot/issues/4142)）。

- 团队模式下，频道可以对所有人开放、仅对指定角色开放或仅限受邀者；频道所有者可以指定管理员，并决定谁能添加成员、发消息、@所有人、添加 Bot 和修改信息；成员之间也可以直接私信（[#4143](https://github.com/BotHarness/DeepSeekBot/issues/4143)）。

- 团队模式下，Bot 的审批请求和提问保留在对话中，但只有有审批权限的人能看到内容并处理；其他人只看到占位卡片，已处理的卡片会显示由谁处理。成员 Bot 的 Shell 类命令只能由 Owner 和管理员审批；登录页和团队设置会显示隔离试用提示；其他人的消息会显示头像（[#4144](https://github.com/BotHarness/DeepSeekBot/issues/4144)）。

- 团队模式为每位成员提供自己的文件夹，管理员可以为所有人、指定角色或指定成员创建共享文件夹；Bot 只能被授权使用其受众可用文件夹里的文件，不能使用别人的文件夹、Bot 记忆或这台 Host 的数据目录（[#4145](https://github.com/BotHarness/DeepSeekBot/issues/4145)）。

- 团队模式补全成员的生命周期：重置成员密码（在所有设备上登出）、修改自己的密码时登出其他设备、关闭团队模式而不丢失任何人的数据，以及通过停用、转交其拥有的内容、再永久删除来让成员离开（[#4147](https://github.com/BotHarness/DeepSeekBot/issues/4147)）。

- 团队模式会按成员（并按 Bot 细分）显示 token 用量，Owner 和有查看用量权限的人可以查看；角色可以限制其成员的 Bot 能用哪些模型，Bot 用的模型若不被允许，会给出明确提示并停止回复，直到换成允许的模型（[#4148](https://github.com/BotHarness/DeepSeekBot/issues/4148)）。

- 团队模式允许 Owner 和被授权查看私密内容的角色打开成员的私有 Bot、私密频道和私信。每次查看（可填原因）都会写入访问记录，管理员可以检查记录是否被改动；暂停、删除或转交成员的 Bot 也会记录，成员会被告知可能有人查看（[#4149](https://github.com/BotHarness/DeepSeekBot/issues/4149)）。

- Tobs Connect 登录及连接组件恢复后会检查本机公网连接。连接对话框显示检查时间、失败提示和重试按钮，支持复制安全诊断信息，并提供对应的 `connect-check` 命令（[#4170](https://github.com/BotHarness/DeepSeekBot/issues/4170)）。

- 在 Linux Host 上，团队模式现在会隔离成员 Bot 的命令：成员 Bot 的 Shell 只能看到自己的 Memory 和当前 Session 有权使用的文件夹，无法访问 Host 本机服务和私有网络地址，运行时也不带密钥类环境变量。bubblewrap、slirp4netns 和 nftables 都可用时，试用告知会变成“成员之间已隔离”；否则继续显示试用告知，`deepseekbot team-mode status` 会列出缺少的组件（[#4183](https://github.com/BotHarness/DeepSeekBot/issues/4183)）。

- Team 模式新增可重复运行的安全场景套件 `node scripts/e2e-team-security.mjs`。它在隔离 Host 上用真实模型对话发起各种尝试：套取 Role Policy 限制的数据；通过文件工具、Shell 和授权申请访问其他成员的文件夹、Host 数据目录和 Host API；越过私有 Bot、频道、私信、离职处理和模型白名单的限制。修改 Team 模式权限的 PR 需要附上它的报告（[#4197](https://github.com/BotHarness/DeepSeekBot/issues/4197)）。

- Bot 设置会显示这个 Bot 在哪台电脑上；自动审批、提示词、语音、应用连接和配装页会显示全局默认值，并可直接打开同一台 Host 的设置修改。Host 设置页会列出你的 Bot 中单独设置的那些，`deepseekbot bot-overrides` 返回同一份列表（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- Host Owner 可以用 `deepseekbot host-preferences` 和 `host-preferences-set` 读取和一次修改自动接受群邀请、Bot 间协作跳数上限、事项并发上限、开发者模式和会话可见性（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 远程 Host 的设置新增模型提供商、Bot 运行、团队摘要，以及你在那台 Host 上的名字和头像。模型预设改用与本机相同的页面，可以管理路由组。只有连接允许传输密钥时，才显示密钥和登录（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 可以通过 CLI 指定 Client，重置布局、调整桌面伙伴的发言音效和保留数量，以及显示或隐藏 Bot 在别处的发言和记忆更新（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- `deepseekbot settings-catalog` 列出你或某个成员（`--as`）能打开的设置页：属于哪个环境、用哪些命令读取和修改，以及能否修改（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 设置的「常用」分区默认多了两张连接卡片：「连接手机」和「连接其他电脑」，点开直接进入对应的连接步骤；它们的固定 id 是 `pair-phone` 和 `join-computer`。连接手机的每一步还有「复制给 Bot 的提示词」，复制的指令写明这一步要用的 `deepseekbot` 命令（`phone-route`、`device-offer`、`device-requests`、`device-approve-key`），Bot 和你核对指纹后就能代你完成。取消固定后，「常用」分区的「恢复默认固定」可以把默认卡片找回来（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 角色有 `im.bind` 的成员会看到「设置 → IM 与协作」，可以把没有绑定的 IM 应用绑定到自己的 Bot，也可以解绑自己的。有 `team.settings` 的成员能在那里修改外部平台默认行为。添加应用和协作设置仍由 Owner 管理（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 第一次打开设置、或还没看过任何设置分区时，显示「常用」分区，用卡片列出最常用的设置。点任意设置分区标题旁的星标即可固定或取消固定；固定项保存在 Host 上，连接同一 Host 的客户端共用，并跟随当前选中的环境，也可以用 `deepseekbot settings-set botharness-client` 设置 `settingsPins`（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 在设置里选中远程 Host 后，「IM 与协作」显示那台 Host 的 IM 应用、外部平台默认行为和 Bot 协作，「高级」显示它的开发者模式、会话可见性和 Git。你在那台 Host 上的名字在「我在这台 Host」里。创建应用仍要在那台 Host 上操作；发送键和显示类选项仍只保存在本机 Host（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- Team 工作台现在包含原来只在「设置 › 团队」里的管理功能：管理成员（角色、设备、密码、停用、转移、Owner）、新建和编辑内部角色、共享文件夹、按成员用量、查看记录、私有内容和 Owner 密码。用量、查看记录和私有内容归到「监督」，只显示你的角色允许的部分。「Bot」和「频道」只对能管理其中内容的人显示（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- Team 工作台可以管理已配对的 Host：在顶部选择环境，成员、角色、Bot、频道等页面都来自那台 Host，按你在那里的权限显示（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 为插件开发者公开第一方工具效果声明与漏声明 lint，保持既有审批与 Workspace Grant 行为（[#4205](https://github.com/BotHarness/DeepSeekBot/issues/4205)）。

- 在 PersonaBot 私聊中输入 `/` 即可选择 Skill：先列命令，再列 Host Skill 和该 Bot Memory Repository `.agents/skills` 下的 Skill，每行显示归属和单行描述。选中的 Skill 显示为 chip，其文本随消息保存，Bot 会连同你的消息一起读到；CLI 中可用 `deepseekbot skills-list` 和 `send --skill` 完成同样的操作（[#4232](https://github.com/BotHarness/DeepSeekBot/issues/4232)）。

- 群聊与 `skills-list` 的 Skill 搜索新增所属 Bot 显示名和 slug 匹配，排在 Skill 名称匹配之后、描述匹配之前；调用其他 Bot 的 Skill 仍遵循原有路由，并保留共享文本快照（[#4233](https://github.com/BotHarness/BotHarness/issues/4233)）。

- Bot 可通过现有文件工具和审批安装 Skill：自身能力写入 Memory，项目约定写入获得授权的 Workspace（[#4235](https://github.com/BotHarness/BotHarness/issues/4235)）。

- `/` 菜单、Skill chip 和 CLI 发送现支持可读取 Bot 的有效 Workspace Grant 中的 Project Skill，以文件夹图标和 Workspace 名称显示，仅发现授权根目录，实时刷新并保存可复现快照，保留现有文件访问边界（[#4236](https://github.com/BotHarness/BotHarness/issues/4236)）。

- PersonaBot 的 Assignment Session 现在能发现它自己 Memory Repository 中的 Skill，并可用 `skill` 工具加载。只有该 PersonaBot 的 Assignment 能看到。与 Workspace Project Skill 重名时 Workspace 优先；Memory Skill 仍优先于 Host Skill（[#4239](https://github.com/BotHarness/DeepSeekBot/issues/4239)）。

- 匿名 Host 统计新增 Bot 所属 Session（含派生 Session）的每日 Token 用量快照，明确标记未知用量，不发送会话内容或 Session 标识（[#4255](https://github.com/BotHarness/DeepSeekBot/issues/4255)）。

- 界面设置新增「风格」选项。除了「默认」，现在可以选参考 macOS 和 iOS 的「Apple」：设置行放在灰色背景上带细边、留白宽松的白色分组卡片里，选中的导航项用强调色底配白字；按钮、开关和高亮跟随主题色，面板保持中性色。风格按设备保存，也可以用 `deepseekbot appearance-set` 设置（[#4326](https://github.com/BotHarness/DeepSeekBot/issues/4326)）。

- Bot DM header 里的上下文环形指示点开后，会按来源拆分当前上下文：System Prompt、工具定义、你的消息、群聊提及、定时任务、任务汇报、Bot 回复、思考，以及按工具名列出的工具调用。`deepseekbot bot-context` 返回同样的 `sources`（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 界面设置的「风格」新增第三种参考 Material 3 Expressive 的「Material」：面板底色、次要文字和悬停状态都带一点主题色（自定义主色也一样），设置行变成分开的圆角色块，分组标题和选中的导航项用柔和的强调色，控件改成胶囊形并略大，聊天文字为 14px。在「界面设置 › 风格」里选择，也可以用 `deepseekbot appearance-set` 设置（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- Web 输入框和已发送消息里的 Skill chip 悬停时会显示卡片，内容是 Skill 名、来源和描述。点击 chip 会打开完整的 `SKILL.md`：输入框里打开的是当前最新的 Skill，消息气泡里打开的是发送时的快照（[#4345](https://github.com/BotHarness/BotHarness/issues/4345)）。

- 会话面板显示每个会话的 DSH 目标和任务进度（例如 3/6），用当前任务作为这一行的进展，运行中但 10 分钟没有新事件的会话会归到「卡住了」分组。点击会话会在消息旁边打开完整会话：目标和任务以 chip 显示，点开在原地展开；输入框把消息直接发进 Assignment，同时 Orchestrator 会在 Inbox 收到通知。和 DeepSeek Harness 一样，每一轮结束后思考和工具步骤收进一行「已完成，用时…」，回复照常显示；连续的步骤合成一组，用「执行了 3 条命令」这样的摘要表示；正在进行的步骤实时显示；面板宽度可以拖动调整。`deepseekbot session-progress` 和 `deepseekbot session-transcript` 读取同样的数据（[#4388](https://github.com/BotHarness/DeepSeekBot/pull/4388)）。

- Bot 可以用 `session_ids` 列出一条 Human 私信涉及的 Assignment：按这一轮实际的工具调用，在消息上显示为「新建」（正文下方）或「转给」（正文上方），多个时折叠，可在会话视图菜单里隐藏。正文里写 `[标题](session:<id>)` 会显示成可点开会话的 chip，外部 IM 只显示标题（[#4388](https://github.com/BotHarness/DeepSeekBot/pull/4388)）。

- 一条消息可以引用多条消息，或只引用某条消息的一部分。「回复」与「引用」合并为一个操作：对消息选「引用」即引用整条；若消息里有选中的文字，则只引用所选内容。选中文字时上方还会出现一个小的「引用」按钮，菜单里的「复制」也只复制所选内容。每条引用在输入栏里显示为一个 chip，可以顺手写一句针对这条引用的回复（也可以留空），发出后以引用卡片显示在正文上方；回复顶部指向原消息的回复条也改用同样的卡片，引用的回复显示在对应卡片下方。Bot 能看到你引用的内容，也能在回复中引用多条历史消息（`bot_send_message` 的 `quotes`；CLI `deepseekbot send --quote` / `--quote-note`）（[#4400](https://github.com/BotHarness/DeepSeekBot/issues/4400)）。

- Assignment 的会话详情里也能引用文字了。在 Bot 的回复或你发过的请求里选中文字，上方会出现「引用」按钮；每条引用在会话输入栏里显示为一个 chip，可以附一句针对它的回复，发送时引用和回复会以 Markdown 引用块放在你的请求前面（[#4400](https://github.com/BotHarness/DeepSeekBot/issues/4400)）。

- 会话详情现在会实时显示思考、回复和正在运行的命令，运行中的步骤带计时。点开工具步骤可以看到命令和输出、文件改动、读取的内容、搜索结果或访问的链接；步骤很多时在限定高度内滚动。每一轮显示 token 数和速度，每条消息标明来源，侧边刻度可以在轮次之间跳转。Bot 设置 → 会话可以设置详细程度、何时折叠和折叠后保留哪些回复。`deepseekbot session-live` 和 `deepseekbot session-tool` 读取同样的数据（[#4408](https://github.com/BotHarness/DeepSeekBot/pull/4408)）。

- 新增路由组（Routing Group）：把一组有序的模型（或其他组）命名保存，然后设为 Bot 的 Orchestrator 模型。Bot 会使用第一个所有者有权使用、且供应商已就绪的成员。用 `deepseekbot model-groups`、`model-group-create`、`model-group-update`、`model-group-delete` 管理路由组，用 `model-plan-customize --orchestrator-group` 选择（[#4415](https://github.com/BotHarness/DeepSeekBot/issues/4415)）。

- 模型预设或 Bot 的模型设置可以允许 Assignment 和 Subagent 使用 Bot 所有者能用、且已配置 API key 的任何模型，Assignment 默认模型仍然必填；`list_assignment_models` 会列出这些模型及其目录名称，`deepseekbot` 用 `--assignment-models open|listed` 设置（[#4416](https://github.com/BotHarness/DeepSeekBot/issues/4416)）。

- 设置 → 模型新增路由组：可以新建、重命名，添加模型或其他路由组，用上下按钮调整顺序，移除成员或删除整个组。额度用完正在休息的成员会显示休息到何时；修改被拒绝时显示 Host 给出的原因（[#4419](https://github.com/BotHarness/DeepSeekBot/issues/4419)）。

- Assignment 可以使用路由组。`model-plan-assignments-set` 接受 `assignmentGroups` 和默认组，`create_assignment` 接受 `group`；Assignment 的模型用完时会切到下一个成员，在 Bot 的 DM 中留一条通知并继续工作。`list_assignment_models` 会显示哪些路由在休息、休息到何时，Subagent 也可以从组内第一个可用成员启动（[#4420](https://github.com/BotHarness/DeepSeekBot/issues/4420)）。

- 私聊和群组的输入框 `/` 菜单可以引用 Assignment Session：只输入 `/` 时列出进行中的会话并显示所属 Bot 头像，输入过滤词后搜索全部会话，选中后以 Bot 相同的 `session:` 链接发送。Assignment Session 在各处统一使用会话面板的图标，消息气泡里的会话标签不再显示地球图标（[#4430](https://github.com/BotHarness/DeepSeekBot/pull/4430)）。

- PersonaBot 的 Orchestrator 现在可以用你在这台电脑上的 ChatGPT 订阅运行在 Codex 上。连到已认证的本地 Host（`DEEPSEEKBOT_HOST` 和 Host token）后，`deepseekbot engine login codex` 会为 Bot 开始单独的 Codex 登录；在浏览器里完成登录后，再用 `deepseekbot engine use <bot> codex --role orchestrator` 切换引擎，Bot 通过 `bot_send_message` 回复私信。Session 列表和详情会显示引擎和账号；不是 ChatGPT 订阅的登录会被拒绝（[#4486](https://github.com/BotHarness/DeepSeekBot/issues/4486)）。

- 运行在 Codex 上的 Bot 要执行需要许可的命令或改文件时，现在会弹出和其他工具一样的审批卡片。批准后 Codex 继续，拒绝会告诉 Codex 不行，“始终允许”会为这个 Codex 工具保存一条规则，和其他审批规则列在一起。卡片打开时，Session 详情会显示引擎在等你批准；`deepseekbot engine approvals` 列出这些卡片，可以用 `tool-approval-decide` 回答（[#4487](https://github.com/BotHarness/DeepSeekBot/issues/4487)）。

- 运行在订阅引擎上的 Bot 现在可以选择模型和 effort。`deepseekbot engine models codex|claude` 列出你的 Codex 或 Claude 订阅可用的模型及其 effort 档位，`deepseekbot engine use <bot> claude --role orchestrator --model opus --effort high` 把 Bot 的 Orchestrator 切到该模型。Host 会对照列表检查选择，并在新模型上继续同一段引擎对话（[#4488](https://github.com/BotHarness/DeepSeekBot/issues/4488)）。

- 模型对话框新增 Subscription Engine 区块：列出 Codex 和 Claude Code 及其登录状态，可直接发起官方登录，未安装的引擎会说明原因且不能选择，选中后 Orchestrator 改由该引擎运行。Cloud 和 VPS Host 会说明引擎只能在你自己的电脑上运行（[#4488](https://github.com/BotHarness/DeepSeekBot/issues/4488)）。

- 在本机 Host 的 Bot 主模型和任务模型选择器中，可选择 Codex 或 Claude Code 的订阅模型及推理强度。可直接从选择器登录，也可将任一角色的选择保存到模型预设。([#4488](https://github.com/BotHarness/DeepSeekBot/issues/4488))

- PersonaBot 的 Assignment 现在可以运行在你的 Codex 或 Claude 订阅上，并与 Orchestrator 分开选择：`deepseekbot engine use <bot> claude --role assignment [--model <id>] [--effort <level>]`。引擎在 Assignment 的 Workspace Grant 中工作，Grant 之外的操作会先通过审批卡片询问，并像其他 Assignment 一样向 Orchestrator 报告；忘记报告时会转发它的最终文本（[#4489](https://github.com/BotHarness/DeepSeekBot/issues/4489)）。

- PersonaBot 的 Orchestrator 现在可以用你在这台电脑上的 Claude 订阅运行在 Claude Code 上。`deepseekbot engine login claude` 会为 Bot 开始单独的 Claude 登录（与你自己的 `claude` 登录、设置和 CLAUDE.md 分开），再用 `deepseekbot engine use <bot> claude --role orchestrator` 切换引擎。Host 通过 Claude Agent SDK 运行你安装的 `claude`，去掉服务商密钥，不是 Claude 订阅的登录会被拒绝（[#4490](https://github.com/BotHarness/DeepSeekBot/issues/4490)）。

- 运行在 Codex 上的 Bot 现在可以使用其余的 Bot 工具：记忆、Channel 操作、Assignment、Group、定时任务、待办、GenUI 卡片，以及在你允许时的 Bot 浏览器和电脑。它一开始只看到少数几个工具，其余的用 `tool_search` 查找，上下文保持精简。每个工具的审批和 Channel 范围与运行在 DSH 模型上的 Bot 完全一样，DSH 的 shell、文件和网页工具不会提供给它。`deepseekbot engine tools <bot>` 显示同一个工具目录，`deepseekbot engine tool` 不经模型直接运行引擎的记忆、待办、浏览器和电脑工具（[#4492](https://github.com/BotHarness/DeepSeekBot/issues/4492)）。

- 运行在订阅引擎上的 Bot 现在会显示订阅还剩多少：Session 列表的标签和 Session 详情会显示 Codex 报告的已用比例和重置时间，`deepseekbot engine status` 也会列出同样的 `quota`。订阅额度用完时，Bot 会停下而不是改成按量计费，并发一张带重置时间和"改用 API 模型"一键切换的卡片。如果事先选了备用（`deepseekbot engine use <bot> codex --role orchestrator --fallback on`），Bot 会改用自己的 Orchestrator Model Choice 继续，记一条 Model Switch Notice，重置后再回到订阅（[#4493](https://github.com/BotHarness/DeepSeekBot/issues/4493)）。

- 模型预设现在可以使用路由组：主模型、副模型默认值和副模型可选列表都可以选路由组。应用预设后 Bot 会用同样的路由组，之后修改路由组会作用到所有用它的 Bot。`deepseekbot model-preset-create` 和 `model-preset-update` 新增 `--orchestrator-group`、`--assignment-groups` 和 `--assignment-default-group`。旧版客户端保存会丢掉路由组的预设时，会被要求先更新（[#4499](https://github.com/BotHarness/DeepSeekBot/issues/4499)）。

- 全局默认模型现在可以是路由组。跟随默认模型的 Bot 会使用组里第一个可用的成员，并在组内切换备用模型，它们的副模型任务也一样。用 `deepseekbot home-model-set --group <id>` 设置；再选单个模型即可清除（[#4500](https://github.com/BotHarness/DeepSeekBot/issues/4500)）。

- 模型预设或模型方案可以为每个副模型路由组设置允许的思考强度范围、默认强度和说明。`list_assignment_models` 会列出每个组的成员、当前成员、强度和说明，`create_assignment` 在范围内为路由组接受 `reasoning_effort`。只能保存所有成员都支持的强度。用 `deepseekbot preset-create`、`preset-update` 或 `model-plan-assignments-set` 的 `assignmentGroupOptions` 设置（[#4502](https://github.com/BotHarness/DeepSeekBot/issues/4502)）。

- 本地 Bot 可使用路由组中的 Codex 或 Claude Code。额度用完时，会在同一个 Session 自动切到下一个就绪目标并继续当前请求。Host 重启后仍可读取该 Session（[#4574](https://github.com/BotHarness/DeepSeekBot/issues/4574)）。

- 模型提供商页面显示每个订阅账号绑定的邮箱（默认打码，点击后显示）和剩余额度。展开后可查看五小时和每周窗口的剩余进度条与重置倒计时，并可手动刷新。([#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657))

- Host 按账号记录 Codex 和 Claude Code 订阅的五小时和每周额度。可用 `deepseekbot engine quota <account-id> --refresh` 刷新。额度用完时，Bot 私聊会显示账号名称和重置时间。([#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657))

- Bot 设置新增模型预设，管理员可以配置共享模型选项。删除预设后，Bot 保留已应用的模型设置（[#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657)）。

- 在 Bot 设置中添加和管理模型提供商的 API key。同一服务可使用多个 key，并在模型选择器中分别选择。([#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657))

- 在 Bot 设置中添加具名的 Claude Code 订阅账号。每个账号分别登录，并拥有独立的模型列表和额度。浏览器回调无法连接 Host 时，若 Claude Code 提示输入授权码，即可粘贴授权码完成登录。([#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657)、[#4653](https://github.com/BotHarness/DeepSeekBot/issues/4653))

- Host 角色可以授权 Bot 使用本地的指定订阅账号。模型提供商页面会显示每个账号可用的角色，`engine accounts --grantable` 可列出允许转授的账号（[#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657)）。

- 保存语音服务前，可在设置中查询语音模型、账户音色和公开音色，Fish Audio 和 ElevenLabs 的音色可直接试听供应商样本。小米 MiMo 也支持语音识别（[#4729](https://github.com/BotHarness/DeepSeekBot/issues/4729)）。

- 新增 `browser-profile-pair`、`browser-profile-forget`、`browser-daily-connect`、`browser-daily-grant`、`browser-daily-return`、`browser-borrow-pair` 和 `browser-borrow-return` CLI 命令，对应 Browser 面板中 Chrome Profile、日常浏览器和借用浏览器的按钮；配对码只写入一个新的私有文件。Tob 拒绝修改自己的授权、访问、审批策略或待审批请求（`self-escalation-refused`），Browser 配对码和日常浏览器的授权确认仍由人类完成（[#4830](https://github.com/BotHarness/DeepSeekBot/issues/4830)）。

- `client-preferences-get/set`、`client-layout-get/set` 和 `client-shortcuts-get/set` 通过 Client 自己的设置来源，读取和修改一个指定 Web 或桌面 Client 的主题、语言和提醒、全局与单个 Channel 的布局，以及导航快捷键。写入需要读取得到的版本号；快捷键已被其他操作占用时会拒绝并说明占用者；不会替用户弹出通知权限请求；由 Tob 执行时要等 Human 在审批卡上批准（[#4831](https://github.com/BotHarness/DeepSeekBot/issues/4831)、[#4832](https://github.com/BotHarness/DeepSeekBot/issues/4832)、[#4833](https://github.com/BotHarness/DeepSeekBot/issues/4833)）。

- `client-layout-set` 现在还能修改指定 Client 的 Channel 分屏树（把面板移到另一个面板旁、调整某个分屏比例、替换或重置整棵树）、成员面板、面板间距和子面板列高度，走的是与界面拖动、调整大小相同的 Bot 模式布局。已有保存分屏的 Channel 会拒绝旧的 `direction`/`ratio` 字段，并提示改用 `move` 或 `resize`（[#4832](https://github.com/BotHarness/DeepSeekBot/issues/4832)）。

- 可通过 CLI 查看或替换 Bot 的 Assignment 模型选项，也可为 Bot 模型方案或模型预设一起保存主模型路由与 Assignment 模型选项。([#4860](https://github.com/BotHarness/DeepSeekBot/issues/4860))

- Host Owner 可开启账密登录，让桌面和 Web 客户端通过可信 HTTPS 连接自己的 Host。关闭团队模式时也可单独开启，原有扫码配对仍可使用（[#4898](https://github.com/BotHarness/DeepSeekBot/issues/4898)）。

- Host Owner 更改密码时可退出其他通过账密登录的设备。当前设备和扫码配对设备可继续访问（[#4899](https://github.com/BotHarness/DeepSeekBot/issues/4899)）。

- 桌面端创建群频道或给已有群添加成员时，可以从同一头像列表中一次选择多个 Bot 和团队成员，并在原群重试失败项（[#4908](https://github.com/BotHarness/DeepSeekBot/issues/4908)）。

- 使用 `deepseekbot folder-create` 新建子文件夹并将其登记为工作区。Team 模式成员获得相应 Host 角色权限后，可以在已获授权的文件夹中创建子文件夹（[#4935](https://github.com/BotHarness/DeepSeekBot/issues/4935)）。

- Host Owner 可以通过 CLI 回答原生会话的审批和提问，也可以停止和归档原生会话。列表默认隐藏已归档的会话（[#4936](https://github.com/BotHarness/DeepSeekBot/issues/4936)）。

- Host 可通过 HTTPS 告知客户端是否支持账密登录，Owner 和团队成员可使用同一套加密设备登录流程。 [#4962](https://github.com/BotHarness/DeepSeekBot/issues/4962)

- Host Owner 可在「设置 › 语音」中（**自定义请求**，带示例、逐项校验和编辑）或通过 CLI 配置同步 HTTP TTS 和 ASR 请求模板，支持 JSON、multipart、SSML 请求体，以及原始、编码或 URL 音频结果；既有语音预设复用同一引擎（[#5012](https://github.com/BotHarness/DeepSeekBot/issues/5012)）。

- Host Owner 可以为自定义私有连接（Named Tunnel 或 HTTPS 入口）打开“允许凭地址登录”，Host Member 在手机、桌面或网页上输入地址、用户名和密码即可登录。此设置默认关闭，Quick Tunnel 和 Docker 私有中继仍只凭令牌准入，关闭后连接恢复私有。地址会在公网上可被发现，任何人都可以尝试密码。这条连接有独立的登录限流，并限制、尽快关闭尚未登录的连接（已登录的设备不计入），因此即使配对码泄露，也不会挡住 Connect、其他隧道、中继或 SSH（[#5212](https://github.com/BotHarness/DeepSeekBot/issues/5212)）。需要先开启团队模式或 Owner 密码登录；同时在局域网监听的 HTTPS 入口不能开启。CLI：`deepseekbot private-route allow-address-sign-in custom --confirm` 和 `deny-address-sign-in`（[#5183](https://github.com/BotHarness/DeepSeekBot/issues/5183)）。

- 在飞书里可以用文字回答 Bot 的提问：回复 `A`，多选回复 `A C`，多题回复 `1A 2B`，也可以直接写答案；引用原表单或以 `#<编号>` 开头即可。只有一个待答问题时，只含选项的回复无需引用；无法识别的回复会说明原因并不提交（[#5240](https://github.com/BotHarness/DeepSeekBot/issues/5240)）。

- 在飞书群里触发的 Bot 提问会直接发到该群，已获批管理配对且具备相应权限的人可在群里回答；执行审批仍发到管理 DM，除非你开启群聊审批。可在平台默认设置中设 `groupInteractions`，或对单个应用运行 `deepseekbot messaging-group-interactions <bot-id> --binding <binding-id>`：`--enabled` 让两者都发到群里，`--disabled` 让两者都发到管理 DM（[#5244](https://github.com/BotHarness/DeepSeekBot/issues/5244)）。

- 可以在网页端或用 `deepseekbot create --from-sessions` 从已有的 DeepSeek Session 创建 Bot。按工作区、手动或按最近 N 个挑选 Session；新 Bot 会获得这些 Session 所在工作区的授权，并自己读取它们来确定角色和记忆，不复制 Session（[#5273](https://github.com/BotHarness/DeepSeekBot/pull/5273)、[ADR-0366](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/decisions/bots.md#adr-0366)）。

- 在不支持卡片的地方，审批和提问会以文字消息发到 IM。回复审批「允许」或「拒绝」，或回复问题的选项字母，效果和点卡片按钮一样。只有配对过且有相应权限的人才能作答（[#5293](https://github.com/BotHarness/DeepSeekBot/issues/5293)）。

- 在 Slack 私聊里给 Bot 发 ` /pair`（前面加一个空格，否则 Slack 会当成斜杠命令拦截）即可申请管理配对。在 Web 批准并把审批路由指向它之后，工具审批和 Bot 的提问会以文字发到这个 Slack 私聊，直接回复就能作答（[#5295](https://github.com/BotHarness/DeepSeekBot/issues/5295)）。

- 在 Discord 私聊里给 Bot 发 `/pair` 即可申请管理配对。在 Web 批准并把审批路由指向它之后，工具审批和 Bot 的提问会以文字发到这个 Discord 私聊：只有一个审批待处理时直接回复「允许」或「拒绝」，有多个时用 `#REF 允许` 指定；提问则回复选项字母。需要支持 Discord 私聊的 dsh-im（[#5305](https://github.com/BotHarness/DeepSeekBot/issues/5305)）。

- Bot 现在可以用 `bridge_source_block` 工具屏蔽某个人，或某个群、频道、私聊，也可以取消屏蔽，每次都会先请你批准。你自己的 IM 账号永远不会被屏蔽，在被屏蔽的会话里发的消息也照常送达 Bot。被屏蔽的会话和被屏蔽的人一起列在 IM 设置的“已屏蔽”里（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)）。

- Bot 现在可以设置默认批准角色。审核人在 IM 里只回复「同意」时，申请会获得这个角色。在群里不再公开列出可选角色，而是私信发给审核人，审核人可以直接在私信里回复。可在「IM 配对 → 角色」中设置，或使用 `deepseekbot sender-access` 传入 `{"kind":"default-role",…}`（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)）。

- 有配对审核权限的人现在可以在 Lark、Slack 或 Discord 里用「/授予 @某人 批准」和「/收回 @某人 批准」，为已配对成员单独授予或收回一项权限（例如批准），不用改角色，也不会触发 Bot 回复。只能修改自己可委派范围内的权限（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)）。

- 配对审核人可以在飞书、Slack 或 Discord 里把已配对的人加入或移出权限组：`/权限组 加入 @某人 <权限组>` 或 `/权限组 移出 @某人 <权限组>`。只发 `/权限组` 会列出你能修改的权限组。只对权限全部在你可委派范围内的组有效，也不会唤醒 Bot（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)）。

- 有配对审核权限的人现在可以在 Lark、Slack 或 Discord 里用 `/角色 @某人 <角色>` 修改已配对成员的角色，用 `/角色` 列出自己能分配的角色，用 `/角色 @某人` 查看某人的角色。开启群聊审批后，有权限的已配对成员可以处理 Bot 发到本群的审批。在群里要先 @ Bot，角色列表和个人角色会私信发给你（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)、[#5405](https://github.com/BotHarness/DeepSeekBot/pull/5405)）。

- 批准 `/pair` 管理申请时，现在可以允许此人把你给他的权限再授予别人。之后他可以直接在飞书、Slack 或 Discord 里用 `/授予`、`/角色`，或在批准配对申请时分配带这些权限的角色，不必打开 Tobs。CLI 在 `pairing-review` 上加 `--delegable`（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)）。

- 配对申请现在可以直接在 IM 会话里审核。原线程里的配对提示会显示申请编号，有配对审核权限的人回复「同意 [角色]」或「拒绝」即可。审批路由也会收到完整的文字版审核，同样可以回复处理。这些回复由系统直接处理，不会唤醒 Bot；没有配对审核权限的人回复会被拒绝（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)）。

- 可以屏蔽某个 IM 应用里的一位发送者，让 Bot 不再接收此人在该应用中的消息：在 Tobs 的 IM 设置里对人员或申请点“屏蔽”，或由配对审核人在飞书、Slack 或 Discord 里发送 `/屏蔽 @某人`（`/取消屏蔽 @某人` 撤销）。被屏蔽的人不会收到配对提示，命令也会被忽略；设置里的“已屏蔽”列表可以取消屏蔽（[#5325](https://github.com/BotHarness/DeepSeekBot/issues/5325)）。

- 使用订阅引擎的 Bot 可以查找并调用已获授权的连接器账号工具。CLI 支持用 `connector catalog --bot` 查看 Bot 的目录，也可以用 `connector grant --explain` 查看账号权限及其来源（[#5332](https://github.com/BotHarness/DeepSeekBot/issues/5332)）。

- Bot 请求使用应用账号时，卡片会显示账号、权限和原因，可以选择“为这个 Bot 开启”“仅这一次”或“不用”，电脑和 iOS、Android 上都能处理。没有合适账号时，卡片会引导到设置 › 应用连接。Bot 的设置会显示一次性授权，手机上每个账号都有开关（[#5332](https://github.com/BotHarness/DeepSeekBot/issues/5332)）。

- 应用连接现在可以接入用账号登录的远程 MCP 服务器，例如 PostHog、Notion、Linear 和 Sentry，不需要 Composio key。在设置 › 应用连接和市场里可以搜索常用服务器和公开的 MCP Registry，也可以粘贴服务器的 https 地址；同一服务器可以连多个账号，每个 Bot 对每个账号可设为只读或可读写。Host 会自动续期登录。CLI：`deepseekbot connector-mcp-search`、`connector-mcp-add <url>` 和 `connector-mcp-finish <url>`（[#5333](https://github.com/BotHarness/DeepSeekBot/issues/5333)）。

- 可以在设置 › 应用连接或 CLI 中使用自己的 Google OAuth 客户端接入 Google Workspace，并按 Bot 分配 Gmail、日历和联系人的访问权限。Host 自动续期，每次写入前都请求审批。[CLI 设置](docs/bot-cli.md#app-connections-google-workspace-with-your-oauth-client) · [#5334](https://github.com/BotHarness/DeepSeekBot/issues/5334)

- Session 面板里的工具调用详情新增自动换行开关；默认仍不换行，长行保持单行（[#5386](https://github.com/BotHarness/DeepSeekBot/issues/5386)）。

- 现在可以删除没有人使用的 IM 配对角色，可以在「角色」页操作，也可以用 `deepseekbot sender-access` 加 `--confirm`。只要还有人以这个角色配对或正在申请它，删除就会被拒绝，对话框会说明还有几个人在用。删除默认审批角色时会同时清除默认设置（[#5409](https://github.com/BotHarness/DeepSeekBot/issues/5409)）。

- Marketplace 新增 Skills 分区，收录带 `tobs-skill` topic 的公开 GitHub 仓库里每个含 `SKILL.md` 的文件夹，可以查看全文、文件、脚本和安全扫描结果。点**添加**会重新检查文件，再把 Skill 写入你选的 Bot（提交到各自的 Memory Repository），或作为 Host Skill 添加到全局，所有 Bot 都能用。会下载并执行代码的 Skill 不会上架。CLI 新增 `marketplace-skill-list`、`marketplace-skill-detail` 和 `skills-add`（[#5439](https://github.com/BotHarness/DeepSeekBot/issues/5439)）。

- 新增「团队」工作台的「内部角色」页：每项 Host 权限可按角色设为允许、未设或拒绝，任一角色拒绝即生效；选中成员可查看每项有效权限及其来源角色。CLI 提供同样的 `deepseekbot roles effective` 与 `--deny`（[#5484](https://github.com/BotHarness/DeepSeekBot/issues/5484)）。

- 频道管理员可以通过 CLI 分别设置谁能看到工具审批内容、谁能做决定。新建和升级后的频道默认沿用旧审批权限，直到管理员启用或修改新规则（[#5492](https://github.com/BotHarness/DeepSeekBot/issues/5492)）。

- 新增公网直连。拥有公网 IP 的 Linux Host 可通过 TCP 443 自动配置 HTTPS，让手机扫码配对（[#5691](https://github.com/BotHarness/DeepSeekBot/issues/5691)）。

- 在 IM 设置卡片中复用已连接的 QQ、微信、飞书 / Lark、Discord 或 Slack 账号。Owner 可以重连已保存的账号，也可以确认将账号换绑到当前 Bot。 ([#5831](https://github.com/BotHarness/BotHarness/issues/5831))

- Channel owner、admin 和已加入的 Host Owner 可以用 `deepseekbot channels remove-member` 将人移出私有 Channel。其 Bot 会一同离开；在有移出权限的人再次邀请之前，此人不会恢复访问（[#6030](https://github.com/BotHarness/DeepSeekBot/pull/6030)）。

- Bot 现在可以运行在任何已安装的 DSH 模式里，不再只能用 Tobs。在「设置 → 模型」里设定所有 Bot 的默认模式，在每个 Bot 的设置里可以单独选模式或跟随默认；`deepseekbot bot-modes`、`bot-mode-default-set` 和 `bot-mode-set` 也能完成同样的操作。改动从 Bot 的下一个新会话开始生效。模式模板限定一个 Bot 可以用哪些模式（默认全部可用），Orchestrator 也可以用 `create_assignment` 的 `mode` 让 Assignment 运行在这个 Bot 允许的任何模式里，`mode` 参数会列出每个允许的模式及其说明，并提示选够用的最轻模式。新增三个从 Tobs 派生的场景模式：Tobs 调研、Tobs 编程和 Tobs 脚本，只保留各自工作所需的工具。会话面板会显示每个会话的模式，`deepseekbot bot-sessions` 也会以 `agentPreset` 返回（[#4461](https://github.com/BotHarness/DeepSeekBot/pull/4461)）。

- 在模型提供商页面或通过 `deepseekbot engine login codex --device-auth` 获取一次性登录码，在另一台设备上登录 Codex 订阅账号（[#4559](https://github.com/BotHarness/DeepSeekBot/issues/4559)）。

- 在私聊中问 Bot 如何接入外部 IM，或请它发送连接卡片。卡片会打开对应平台的授权流程，并检查账号是否已连接到 Bot（[#5789](https://github.com/BotHarness/BotHarness/issues/5789)）。

- Assignment 可在同一路由组中使用 API 模型和订阅引擎。一个成员额度用完后，同一 Session 会切换到下一个可用成员继续工作。混合路由组仅供本地 Host 所有者使用（[#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657)）。

- 可以通过 CLI 为模型预设设置多项副模型选项，包括 API 模型、订阅引擎账号模型和路由组，并指定默认项。Orchestrator 可从列表中选择；列表为空时，Assignment 跟随主模型（[#4860](https://github.com/BotHarness/DeepSeekBot/issues/4860)）。

- 首次使用的引导会问你用过哪些 AI 工具。电脑上的 Claude Code、Codex 会话可以直接在引导里或「从 Session 创建 Bot」中挑选，也可以用 `deepseekbot session-import-list` 列出；新 Bot 通过工作区授权原地读取它们，`--add-workspaces` 会把还不是工作区的会话文件夹添加为工作区（[#2501](https://github.com/BotHarness/DeepSeekBot/issues/2501)、[ADR-0367](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/decisions/bots.md#adr-0367)）。

- Docker 中继初始化现在会输出默认 15 分钟有效的一次性连接码。在「连接」中粘贴，即可一步认领中继（[#5690](https://github.com/BotHarness/DeepSeekBot/issues/5690)）。

- Host 角色可以授权整个模型提供商（包括以后新增的模型），也可以授权单个模型。模型提供商页面会显示可用的角色（[#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657)）。

### Changed

- 手机连接流程直接展示免登录 Quick Tunnel，将其他部署方式收起，并在连接成功后保留临时地址变化及恢复说明（[#4072](https://github.com/BotHarness/DeepSeekBot/issues/4072)）。

- 添加远程统一进入连接对话框，可从本地二维码图片读取链接，并在配对后设置名称和图标；首个远程 Host Tab 出现时保留连接表单状态。连接准备显示有界的重试进度，系统解析找不到新 Quick Tunnel 地址时使用已配置的 DNS 再查询一次（[#4074](https://github.com/BotHarness/DeepSeekBot/issues/4074)、[#4079](https://github.com/BotHarness/DeepSeekBot/issues/4079)）。

- 手机安装引导使用整行主按钮，进阶方式对齐显示，返回及添加操作固定在底栏；已有连接卡片与连接开关分组管理（[#4076](https://github.com/BotHarness/DeepSeekBot/issues/4076)）。

- 在共享连接对话框中选择电脑图标、粘贴另一台电脑的配对链接，核对身份并在对方电脑上批准设备。返回可重新选择连接方式，读到远端内容后才显示连接成功（[#4074](https://github.com/BotHarness/DeepSeekBot/issues/4074)）。

- 手机连接先展示 Quick Tunnel 和 Tobs Connect，局域网及 Tailscale 收入进阶方式。明确选择“登录并连接这台电脑”，账号电脑数量达上限时展开管理，也可保留登录状态切换到 Quick Tunnel（[#4075](https://github.com/BotHarness/DeepSeekBot/issues/4075)）。

- 在连接的进阶方式中直接找到固定 Cloudflare Tunnel、HTTPS 入口和 Docker 设置，查看部署指南、失败处理及更换限制；Tailscale 设置会提示手机 VPN 冲突（[#4078](https://github.com/BotHarness/DeepSeekBot/issues/4078)）。

- Quick Tunnel 可与一个自有 HTTPS 或 Named Tunnel 连接共存，分别停止、恢复或明确替换配置；新版手机在同一个 Host 身份下保存两个已授权地址。已有 Profile 升级迁移凭据前需备份受保护的数据，降级必须恢复该备份（[#4079](https://github.com/BotHarness/DeepSeekBot/issues/4079)）。

- 团队模式下，新成员默认只能给人发消息，其他能力由管理员按角色授予；创建 Bot 拆成私有和公开两项；只有 Owner 有 Tob。「新建」菜单只显示成员能做的事，还没加入频道的成员会看到浏览频道的引导（[#4187](https://github.com/BotHarness/DeepSeekBot/issues/4187)）。

- Channel 姓名邀请现在不受可见性限制地授予访问；撤销角色后保留姓名邀请，角色加入则随角色访问撤销而结束。CLI 支持搜索可添加的人（[#4188](https://github.com/BotHarness/DeepSeekBot/issues/4188)）。

- 发送键、聊天显示、动效、Bot 图标和常用固定项改为每个浏览器或桌面应用各自保存，在「此设备」下。每台设备会复制一次 Host 上的选择。团队成员可以修改自己的。退回旧版本时会显示 Host 上原来的值；再次升级后，这台设备的选择会恢复。`deepseekbot client-preferences-set` 用来修改，`settings-set` 不再起作用。界面语言仍是 Host 设置（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 设置侧栏把只保存在本设备的偏好与当前 Host 的选项分组列出，标题旁说明保存位置；已配对远程 Host 时，右上角可切换环境，并在同一弹窗中打开该 Host 的模型、自动审批、提示词、语音、外观、通知、用量、存储空间和连接，不再另开弹窗；从环境面板或 Host 标签打开「设置」也进入同一弹窗并选中那台 Host（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 设置按保存位置列出每个分区。每台 Host 在这台设备上显示的名称和图标，集中到「此设备」下的「环境外观」；原来分散在「个人资料」和远程 Host 的「本应用中的外观」两处。窗口缩放从「通用」移到「界面设置」，因为两者都只保存在这台设备。Bot 图标从「界面设置」移到「通用」下新的「图标」小节，因为它保存在 Host 上。选中远程 Host 时，它的通知选项显示在「此设备」下，名为「通知 · Host 名称」，因为这些选项保存在浏览器里（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 设置里的环境选择器移到侧栏 Host 分组的顶部，侧栏滚动时始终可见，只有一台 Host 时也显示；最后一项「连接其他电脑」直接进入连接流程。切换 Host 时，如果另一台也有当前页面，就停在同一页；从环境面板打开设置会落到对应的页面，不再总是「模型」；打开属于本机的页面（例如从使用统计提示进入）会切回本机，远程 Host 有未保存的修改时先询问。每个页面标题旁用带 Host 符号的标签显示保存到哪台 Host；远程 Host 离线时，它的页面上会出现「重新连接」，重连期间显示进度（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 设置里较长的说明收进标题旁的信息按钮，悬停、键盘聚焦或点按都能打开。警告、权限和数据丢失的文字仍然直接显示（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 设置先列出 Host，再列出此设备。「模型」合并成一页，提供商在其中的标签页。自动接受入群邀请和 Bot 间跳数上限从「聊天」移到「IM 与协作」（原「IM 应用」）。本机新增「用量」。「个人资料」改为「我在这台 Host」，「数据与隐私」改为「数据与存储」；搜索旧名字、旧链接和已固定的卡片都还能用。「设置 › 团队」只保留摘要、进入 Team 工作台的入口，以及你自己的密码、退出登录和设备（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- Team 模式下，设置只给成员显示其角色允许的页面，本机和远程 Team Host 都一样；能看不能改的页面以只读显示，并写明需要的权限，远程 Host 的模型页也是如此，并且只锁定会改动 Host 的控件。拥有「模型配置」（`models.configure`）的成员现在可以修改 Bot 运行设置（默认配装、配装模板和上下文压缩），拥有「团队设置」（`team.settings`）的成员可以查看和修改外部平台默认行为；用 `deepseekbot --as` 也一样。审批员模型，以及语言、动效和 Bot 图标等共享的 Host 偏好仍由 Owner 管理（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 直接 CLI 命令与 Tob broker 共用效果声明，并检查实际命令分发的声明遗漏；新增通过真实 Human DM 与既有审批 owner 执行的已认证无模型 Tob CLI 请求路径，该类型化请求仅展示 broker 的准确操作审批卡且不显示 stdin 原文，保留各调用方独立授权边界（[#4212](https://github.com/BotHarness/DeepSeekBot/issues/4212)）。

- 团队模式下，成员会自动加入所有能看到的公开 Channel 和角色 Channel：创建账号时以及之后每次获得访问权限时都会加入，失去权限时立即退出，正打开的该 Channel 也会随之关闭。“浏览频道”对话框以及 `channels browse`、`channels join`、`channels browse-public`、`channels join-public` CLI 命令已移除（[#4222](https://github.com/BotHarness/DeepSeekBot/issues/4222)）。

- 团队模式下，两人之间的私信要等任一方发出第一条消息后，才会出现在双方的频道列表里。在“给某人发消息”中选中某人不会再往任何一方的列表里加一个空会话（[#4222](https://github.com/BotHarness/DeepSeekBot/issues/4222)）。

- 数据库迁移使用稳定名称，避免并行开发分支争用代数，并拒绝打开已应用迁移历史不兼容的数据库（[#4225](https://github.com/BotHarness/BotHarness/issues/4225)）。

- 新增明确选择空白或来源模板创建独立副本、三部分 Reviewer 指导及仅保存／保存并应用选项；编辑共享原件时显示使用它的 Bot；Always ask／Always allow 使用与外部身份及连接器一致的分组卡片列表。部分保存后刷新规范列表再重开；读取失败时提供只读重试，不自动重复保存或应用（[#4244](https://github.com/BotHarness/DeepSeekBot/issues/4244)）。

- Bot 权限面板显示来自审批卡的「始终允许」规则、角色、范围及撤销操作，与模板的审批员文字指引区分（[#4245](https://github.com/BotHarness/DeepSeekBot/issues/4245)）。

- 审批模板删除前显示受影响 Bot 和删除后的全局选择，显式确认后将特定引用统一改为继承全局；删除全局默认会清空默认，并保留已保存授权及私有 Bot 身份边界（[#4246](https://github.com/BotHarness/DeepSeekBot/issues/4246)）。

- 自定义模板文件超限或内容不可读时，仍可重新预览并显式确认删除；恢复删除使用有界文件系统身份，Reviewer 正文读取上限不变（[#4246](https://github.com/BotHarness/DeepSeekBot/issues/4246)）。

- Bot 设置侧栏首先改用 Tobs 自己的设计 token：颜色更安静，图标大小和线宽统一，条目文字和分组标题对齐在同一列。明暗只跟随「外观」里的设置（[#4283](https://github.com/BotHarness/DeepSeekBot/issues/4283)）。

- Bot 模式使用独立的浅色或深色外观。切换颜色预设会更新强调色，并保留已保存的面板背景色、不透明度和模糊设置（[#4284](https://github.com/BotHarness/DeepSeekBot/issues/4284)）。

- Bot 模式里的文字、分隔线、表面、悬停、强调色和状态色全部改用 Tobs 自己的设计 token，不再借用 DeepSeek Harness 的颜色，整个工作区和更安静的设置侧栏保持一致。由 DeepSeek Harness 承载的页面仍跟随它的主题（[#4284](https://github.com/BotHarness/DeepSeekBot/issues/4284)）。

- Bot 模式的字体、浮层阴影、圆角和焦点环改用 Tobs 自己的设计 token，不再借用 DeepSeek Harness 的。输入框里附件、上传和麦克风按钮的键盘焦点重新可见，代码字体也不再跟随 DeepSeek Harness 的字体设置变化（[#4284](https://github.com/BotHarness/DeepSeekBot/issues/4284)）。

- Bot 设置改用 Tobs 自己的对话框，基于 Base UI，样式全部来自 Tobs token。它和 DeepSeek Harness 的菜单、对话框照常叠放：Esc 和 Tab 只作用于最上层（[#4285](https://github.com/BotHarness/DeepSeekBot/issues/4285)）。

- 菜单操作会保留目标焦点，关闭时归还键盘焦点，并清理待执行的聚焦和指针离开任务。工具提示保留触发控件的挂载状态，并向辅助技术提供提示文本（[#4285](https://github.com/BotHarness/DeepSeekBot/issues/4285)）。

- Bot 模式的标签、复选框、分段标签页和胶囊控件统一采用 Tobs 组件，Bot、Browser 和 Computer 界面统一使用 Lucide 图标（[#4286](https://github.com/BotHarness/DeepSeekBot/issues/4286)）。

- 壁纸、Bot 图标和面板颜色控件与其他 Bot 设置使用一致的外观和焦点样式（[#4287](https://github.com/BotHarness/DeepSeekBot/issues/4287)）。

- 无论窗口宽窄，个人资料、动效、通知和常用设置均采用分组设置行及共用控件（[#4287](https://github.com/BotHarness/DeepSeekBot/issues/4287)）。

- 模型选择、提示词预设、语音、IM 应用、电脑与浏览器、连接、团队、存储与更新设置改用共用的 Tobs 控件（[#4287](https://github.com/BotHarness/DeepSeekBot/issues/4287)）。

- 窄窗口会以全屏列表打开 Bot 设置。选择页面即可修改设置，点击返回可回到列表（[#4287](https://github.com/BotHarness/DeepSeekBot/issues/4287)）。

- Bot 资料使用统一的 Tobs 卡片、按钮和表单字段。横幅和头像操作始终可见，窄窗口中的资料布局可以换行（[#4288](https://github.com/BotHarness/DeepSeekBot/issues/4288)）。

- 审批卡片和提问卡片采用统一的 Tobs 控件。预览使用内嵌背景，已选答案显示勾选标记。使用键盘快捷键时侧边栏立即打开，使用指针打开时仍保留淡入效果（[#4288](https://github.com/BotHarness/DeepSeekBot/issues/4288)）。

- Bot 模式在窄窗口中以侧边抽屉打开侧栏，在中等宽度窗口中将侧栏停靠在会话旁。窄窗口中的对话框从底部打开（[#4288](https://github.com/BotHarness/DeepSeekBot/issues/4288)）。

- 置顶频道、收起的频道栏、分组控件和频道对话框采用统一的 Tobs 样式。分组展开按钮和菜单按钮各自可以通过键盘聚焦（[#4288](https://github.com/BotHarness/DeepSeekBot/issues/4288)）。

- 会话条目和 Bot 模式导航采用统一的 Tobs 样式。未读数显示在消息预览旁，Bot、群组和联系人的头像统一对齐（[#4288](https://github.com/BotHarness/DeepSeekBot/issues/4288)）。

- 消息气泡、悬停操作栏和输入栏采用统一的 Tobs 样式。输入栏操作使用统一的图标按钮，回复预览使用内嵌背景（[#4288](https://github.com/BotHarness/DeepSeekBot/issues/4288)）。

- 文档站的品牌强调色、状态徽标和提示框在浅色与深色模式下均使用 Tobs 配色（[#4290](https://github.com/BotHarness/DeepSeekBot/issues/4290)）。

- 幻灯片和宣传视频素材包的品牌色、强调色和状态色改为读取 Tobs 核心配色，与应用、文档站和官网同源（[#4290](https://github.com/BotHarness/DeepSeekBot/issues/4290)）。

- 消息输入框改成一个悬浮的圆角矩形。附件、语音和发送按钮统一成 32 px 的圆角方形，文字换行时它们也留在同一行（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 输入栏和「返回最新消息」按钮改成扁平样式：没有阴影和描边，只用底色区分。输入栏圆角更大，附件、语音和发送按钮是正圆；文字换行时仍会移到上方、占满整行宽度。会话时间线铺到底部，输入栏悬浮在它上方，底部和顶部一样渐隐。有未读消息时，返回按钮变成主色并直接显示数字（最多 99+）替代箭头（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 输入框下方的模型、工作区和上下文用量合并成一个 chip，放到对话 header 的频道名右边，输入框底部清空了（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- chip 显示模型家族的 logo（DeepSeek、GPT、Claude、Gemini、Qwen、Kimi、GLM 等，不论由哪个服务商提供）和简短的模型名、工作区数量，以及表示上下文占用的环形指示（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 聊天气泡里不再显示时间；把鼠标移到消息上，操作条开头会显示时间（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 聊天设置新增两个开关：在 DM 中显示对方头像、显示自己的头像，默认都关闭（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- Bot 的“正在阅读”标记现在等 300ms 才出现，读一下就结束时不会闪一下；出现后在阅读结束后再停留 800ms（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 界面设置里的主题、风格和配色选择会跟随所选风格：内外圆角保持一致，Apple 风格用强调色描边标出选中项，Material 风格用色调底色。设置搜索框保持完整高度，Material 风格下开关关闭时显示小灰点（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 设置里的插件更新并进了「关于」页，放在「版本」下面；打开旧「插件」页的链接会跳到「关于」（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 「界面设置」改成一层带标题的分组。面板不透明度、背景模糊和面板间距改用滑块并在旁边显示数值；恢复外观和重置布局改成动作行；选中的壁纸和 Bot 图标用底色和勾号表示，不再加强调色边框（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 设置里的「消息」页改名为「聊天」，分成我、输入、显示、Bot 协作四组；新 IM 会话的默认接收行为移到「IM 应用」页（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 设置里的「电脑控制」和「浏览器控制」合成一页「电脑与浏览器」；这台主机在本应用中的名称和图标并进了个人资料页。打开旧页面的链接会跳到新的位置（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 设置里的「连接」不再弹出单独的对话框，而是设置窗口里的普通页面，侧栏保持可见；添加连接、配对手机、加入电脑都在这一页里完成（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 设置里的界面动效改用分段控件；主机名称按回车保存，去掉单独的保存按钮；提示词和审批模板的分组和其他带标题的分组一致（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 界面语言和界面动效从「界面设置」移到「通用」，「通用」分成语言与缩放、动效、新手教程三组。两个“在会话列表显示”开关从「模型与运行」移到「高级」的开发者分组，Git 改成一行信息行（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 「模型与运行」设置页分成默认模型、上下文、运行和会话列表四组。压缩阈值改成两行数字框，离开输入框就保存，不再需要保存按钮；较长的说明收进信息图标（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 按钮、开关、分段控件、文本框、选择框和数字步进器换成了 Tobs 自己的控件，并会跟着所在底色调整：放在设置卡片里时输入框变成白底细边，放在页面上时用浅色凹槽底。开关更小、使用强调色；设置行可以加信息图标，放较长的说明（[#4344](https://github.com/BotHarness/DeepSeekBot/issues/4344)）。

- 自定义主色时，主按钮上的文字会自动选浅色或深色，保证看得清（[#4360](https://github.com/BotHarness/DeepSeekBot/pull/4360)）。

- 发送带 Workspace 中 Project Skill 的消息时，只读取这个 Skill 的文件，不再重新扫描全部 Skill 目录；列出 PersonaBot 的 Project Skill 时也不再把同一个目录扫两遍。在 2000 个 Skill 的场景下，发送时的解析从约 540ms 降到 1ms 以内，完整扫描一个 Workspace 从约 550ms 降到 340ms（[#4355](https://github.com/BotHarness/DeepSeekBot/issues/4355)）。

- Bot 的 Orchestrator 现在按协调者工作：快速问答、记忆更新和回复仍由它自己完成，网页搜索、调研、写代码、文件处理和多步分析交给 Assignment，互不依赖的部分拆成多个并行 Assignment，派出后结束本轮而不是等待，以便接收下一条消息。每轮会直接带上当前生效的工作区授权和正在运行的 Assignment，只有一个授权时 `create_assignment` 可以不指定授权，派发步骤更少。实际工作的回答会比以前晚到、用更多 tokens；可以在 coordination Prompt Part 里调整这一行为（[#4403](https://github.com/BotHarness/DeepSeekBot/pull/4403)）。

- 还有其他 Assignment 在跑时，完成的 Assignment 报告现在像普通消息一样攒批：攒够 10 条或等满 30 秒就唤醒 Bot，不再每份报告唤醒一次。没有其他 Assignment 在跑时立即唤醒；阻塞、失败和提问始终立即唤醒（[#4404](https://github.com/BotHarness/DeepSeekBot/pull/4404)）。

- Assignment 结束回合时如果没有汇报，它的最后一段回复会作为结果进入 Bot 收件箱，按 Assignment 的唤醒策略处理，不再判为失败（[#4404](https://github.com/BotHarness/DeepSeekBot/pull/4404)）。

- 在 Bot 收件箱里处理完一个请求时，该请求下已结束的 Assignment 中 Bot 已读过的结果及其完成通知也一并处理掉，不会再多一轮整理（[#4404](https://github.com/BotHarness/DeepSeekBot/pull/4404)）。

- Bot 每轮看到的未处理收件箱摘要，现在会给派了 Assignment 的请求附一句状态：各 Assignment 的标题和是否还在进行，避免 Bot 把还在做的请求提前关掉（[#4404](https://github.com/BotHarness/DeepSeekBot/pull/4404)）。

- 输入框的上下文占用明细现在把群聊汇总、群聊 @、私信和外部消息条目以及收件箱汇总算作收件箱内容，不再算成 Human 消息；未处理收件箱的提醒单独显示一行。开启遥测时，Host 还会上报每一轮 Bot 回合的 token 用量和上下文占用明细，不含任何消息内容。收件箱里的外部消息现在只写一次回复规则，并去掉条目里已经出现过的字段，含外部消息的一次唤醒成本约降低五分之一（[#4404](https://github.com/BotHarness/DeepSeekBot/pull/4404)）。

- 普通群消息和外部 IM 普通消息的默认唤醒改为攒够 10 条或 30 秒，原来是 5 条或 30 秒。一次唤醒的成本基本固定，与带几条消息关系不大，所以每条消息的成本约降 40%。@、私信和微信路由仍然立即唤醒，已保存的频道或路由设置不受影响（[#4404](https://github.com/BotHarness/DeepSeekBot/pull/4404)）。

- 设置页在各风格下统一为分组列表：分区标题、同一圆角分组里的行、只在行之间有分隔线、不再卡片套卡片。存储空间、团队角色、IM 应用、更新说明、连接和电脑页都已改用这种布局，Bot 设置侧栏也加上了图标（[#4442](https://github.com/BotHarness/DeepSeekBot/issues/4442)）。

- 连接页的「已有连接」和已配对设备列表改为分组行，并使用统一的分区标题（[#4442](https://github.com/BotHarness/DeepSeekBot/issues/4442)）。

- 界面设置中，配色预设放进了「主色」这一行（[#4442](https://github.com/BotHarness/DeepSeekBot/issues/4442)）。

- 插件内的滚动条（设置弹窗、频道列表、时间线、弹窗和菜单等）静止时隐藏，只在所在区域滚动时显示。DSH 原生界面不变（[#4466](https://github.com/BotHarness/DeepSeekBot/issues/4466)）。

- 浅色主题下，消息输入栏改用略深的底色，和白色消息面板拉开区分，与深色主题的层次一致（[#4483](https://github.com/BotHarness/DeepSeekBot/issues/4483)）。

- 路由组切换到备用模型后，Session 会一直使用该模型，直到它也不可用，不再在首选模型恢复后切回。每次切换都会让提示缓存失效，这样可以避免重新支付整段上下文的输入 token。这个选择在重启后保留；新 Session 从组里第一个可用的模型开始（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。

- 设备页、关系设置、关系同步和 Bot 引导里的手机检查，改为在 Host 通过实时流通知设备或关系变化时刷新，不再每 2–3 秒重新读取；只有实时流断开时才退回原来的间隔，网络路由每 15 秒检查一次。`deepseekbot devices-watch` 可以观察同样的设备事件（[#4541](https://github.com/BotHarness/DeepSeekBot/issues/4541)）。

- Web 客户端会在 Host 状态变化时更新电脑、浏览器、群发请求、新手引导和账号登录状态，减少后台请求（[#4542](https://github.com/BotHarness/DeepSeekBot/issues/4542)）。

- 概览用量、记忆、频道活动和 Bot 日程的 30 秒定时刷新只在窗口可见时运行，重新可见时立即刷新一次。Bot 侧栏收件箱改为跟随 Host 的待处理事件，不再单独定时拉取（[#4544](https://github.com/BotHarness/DeepSeekBot/issues/4544)）。

- 当 Codex 等订阅引擎运行 Bot 的 Orchestrator 时，私聊顶部改为显示该引擎和订阅账号，不再显示没在使用的 DSH 模型，Bot 摘要也通过 `orchestratorRunner` 带出这一信息。引擎 Session 的标题改用 Human 消息的正文，不再是原始封装文本；Session 详情里每条入站消息只显示正文，并在上方用小标签标明来源（私聊消息、群聊消息、Bot 私信、收件箱），不再显示 Source Event、Channel 和 Message ID（[#4597](https://github.com/BotHarness/DeepSeekBot/issues/4597)、[#4598](https://github.com/BotHarness/DeepSeekBot/issues/4598)）。

- Web 审批和提问卡片、私密输入、设备请求、账号环境及私聊上下文会随 Host 变化更新，减少空闲时的请求（[#4609](https://github.com/BotHarness/DeepSeekBot/issues/4609)）。

- 在入门引导中填写 API key 或登录订阅，然后在同一步选择模型。打开模型提供商设置再返回时，尚未保存的模型选择会保留。([#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657))

- `profile-backup-preview` 不再输出导出确认凭据。用 `--out <新文件>` 私密保存审阅过的预览，再用 `profile-backup-export --confirmation-file <该文件> --out <备份>` 导出；用 `--confirmation-stdin` 传入该文件仍然可用。让 Tob 帮你备份环境时，确认凭据不会出现在它的回复、审批卡片和 Session 日志中（[#4835](https://github.com/BotHarness/DeepSeekBot/issues/4835)）。

- 让 Tob 创建新 Bot 时，它会在同一条回复里同时给出自定义 Bot（含 Soul 与 Core Memory 草稿）和实时市场候选；市场无法搜索时会如实说明，而不是说没有匹配。`deepseekbot marketplace-list` 的每页结果新增 `search`（`matches` 或 `no-matches`）（[#4836](https://github.com/BotHarness/DeepSeekBot/issues/4836)）。

- 新建 Bot 继承置顶的「默认」模型预设。Host 原有默认模型会一次性迁入，副模型可单独设置（[#4860](https://github.com/BotHarness/DeepSeekBot/issues/4860)）。

- Bot 设置中的「模型预设」改名为「模型配置」，集中了所有模型选择：单独一栏的置顶「默认」预设、其他预设和路由组。「模型与运行」改名为「Bot 运行」，只保留默认 Bot 模式、模式模板、上下文压缩和运行上限。([#4860](https://github.com/BotHarness/DeepSeekBot/issues/4860))

- 桌面端创建 Bot 时，像素/Tilties 切换旁不再显示「随机」按钮。「随机」只在头像「自定义」编辑器里，Tilties 头像也在那里从图库中直接挑选（[#5054](https://github.com/BotHarness/DeepSeekBot/issues/5054)）。

- 提问卡片会发到触发提问的群（飞书、Slack、Discord）。审批卡片仍发到管理聊天，并写明来自哪个群，除非 Owner 开启群聊审批。之前运行过开发版且没有设置该项的 Host，新的审批会发到管理聊天；已开启或关闭的设置保持不变（[#5236](https://github.com/BotHarness/DeepSeekBot/issues/5236)）。

- IM 的发送人权限、权限组、行为权限以及群和话题的接收规则合并成一个模块，每个平台自己声明如何识别发送人。飞书和 Slack 的行为不变；这一步为更多平台支持审批和提问做准备（[#5290](https://github.com/BotHarness/DeepSeekBot/issues/5290)）。

- 内置 IM Provider 升级：支持 Discord 私聊配对、审批与提问，Lark 提问卡和审批卡可发到群聊，Lark 审批卡只显示查看者有权执行的按钮（[#5305](https://github.com/BotHarness/DeepSeekBot/issues/5305)）。

- 开启“必须经过配对”后，未配对的人在 Slack 频道或 Discord 服务器频道里 @Bot，会生成配对申请而不再唤醒 Bot，与 Lark 群一致。批准后的频道成员会出现在人员列表里，角色、授权组和个人例外与 Lark 一样生效（[#5322](https://github.com/BotHarness/DeepSeekBot/issues/5322)）。

- PostHog 等远程 MCP 应用连接现在会显示登录权限是只读还是读写。允许哪些权限在服务自己的授权页上选，Host 记录服务实际给出的权限；由服务对所有能使用这个账号的 Bot 执行，这些 Bot 都能看到账号的全部工具。要修改，在设置 › 应用连接里重新登录，或使用 `connector-reconnect`。这次更新之前连接的账号，只读的 Bot 会被拒绝，重新连接一次即可（[#5333](https://github.com/BotHarness/DeepSeekBot/issues/5333)）。

- PostHog 等应用连接的登录现在可以在手机或任何设备上完成。Host 有公网 https 地址（Tobs Connect、Tailscale HTTPS 地址，或你自己的 https 地址）时，登录完成后会返回该地址。没有公网地址时，登录会通过回环地址返回本机。登录链接的有效期从 15 分钟放宽到 60 分钟（[#5333](https://github.com/BotHarness/DeepSeekBot/issues/5333)）。

- 自建私有中继现在可通过单个 Go 二进制文件或 Docker 容器运行，为域名或公网 IP 自动配置 HTTPS，升级时保留已有 Host 认领与手机配对（[#5376](https://github.com/BotHarness/BotHarness/issues/5376)）。

- 成员 Bot 的「管理 App」改为说明它在成员这边能做的事：创建 Bot、分享 Bot 草稿，不能改设置、模型和诊断。成员管理授权的判断改由统一的权限引擎给出，角色拒绝「为自己的 Bot 开启管理权限」也会让授权失效（[#5485](https://github.com/BotHarness/DeepSeekBot/issues/5485)）。

- 审批、提问和私密输入卡片只有在团队中多人可以处理时，才会显示是谁处理的。（[#5800](https://github.com/BotHarness/DeepSeekBot/pull/5800), [original note](https://github.com/BotHarness/BotHarness/blob/b7cf283e40ce3e4b80adf6ef5e84a27754f67c77/changes/5800-approval-decider.md)）

- 线路控制和 CLI 帮助会说明哪些线路停止后点对点连接可能继续使用，以及如何断开设备在所有线路上的连接（[#6006](https://github.com/BotHarness/BotHarness/issues/6006)）。

- Bot 在一个回合里启动了 Assignment、在你的私聊里只发了一条消息却忘了绑定时，Host 会在回合结束时把这些 Assignment 绑定到那条消息上（[#4550](https://github.com/BotHarness/DeepSeekBot/issues/4550)）。

- Bot 现在先回执、再启动 Assignment，最后用新的 `link_message_sessions` 工具把这条回执绑定到这些 Assignment 上。一条消息可以绑定多个 Assignment，包括之后的步骤或回合才启动的，绑定后会实时显示在消息上。`bot_send_message` 不再接受 `session_ids`（[#4548](https://github.com/BotHarness/DeepSeekBot/pull/4548)）。

- 成员连接在回复前会再次检查调用是否仍被允许，并在发送每个流事件前检查。结束调用者自身访问的更改仍会收到回复（[#5959](https://github.com/BotHarness/DeepSeekBot/pull/5959)）。

- 回复被拒绝后，桌面输入框会先确认 Host 是否已保存消息，再允许重新发送（[#5959](https://github.com/BotHarness/DeepSeekBot/pull/5959)）。

### Fixed

- 重启 Tobs 后，可以在原卡片上回答限时提问，继续原来的对话。（[#4066](https://github.com/BotHarness/DeepSeekBot/issues/4066), [#4067](https://github.com/BotHarness/DeepSeekBot/pull/4067)）

- 从 QQ 热修版升级后，Tobs 可以正常启动，并保留已有记录和 QQ 设置。（[#4040](https://github.com/BotHarness/DeepSeekBot/issues/4040)）

- 启动报告会指出数据库出错的步骤，帮助区分文件访问失败、升级失败和数据库被锁定。（[#4049](https://github.com/BotHarness/DeepSeekBot/issues/4049)）

- 问题报告会标记缺失的记录。日志数据库无法读取时，仍可导出包含现有记录的 ZIP。（[#4055](https://github.com/BotHarness/DeepSeekBot/issues/4055)）

- 问题报告会指出 Tobs 哪一部分启动失败，以及之后重启是否成功。（[#4056](https://github.com/BotHarness/DeepSeekBot/issues/4056)）

- 问题报告会记录附件升级，方便判断升级是否中断或文件是否需要修复。（[#4058](https://github.com/BotHarness/DeepSeekBot/issues/4058)）

- 独立 GenUI 预览启动失败时保留有界脱敏浏览器诊断，并可通过 `genuiPreviewBrowserPath` 明确选择预览可执行文件；CI 为固定测试浏览器配置具体路径的系统隔离权限，按需对照保留两种浏览器在原有预算下的真实结果（[#4030](https://github.com/BotHarness/DeepSeekBot/issues/4030)）。

- 修复了 Windows 上 Chrome 或 Edge 将启动交给已在使用 Bot 浏览器配置的进程时，Bot 浏览器无法启动的问题（[#4092](https://github.com/BotHarness/DeepSeekBot/issues/4092)）。

- 具名 Host 用量沿用既有的 Human 范围与统计覆盖；远端 Host 存储在切换来源时丢弃旧确认，清理结果不确定时先重新读取同一 Host 才允许再次预览，并明确显示加载和读取失败状态（[#4119](https://github.com/BotHarness/DeepSeekBot/issues/4119)）。

- 隔离开发环境准备时，将新 runtime 与 Profile 依赖安装为独立副本，避免共享包文件的元数据变化互相干扰。未变更的旧安装只读重启；变更依赖或源码链接时要求新建 Home，并保留旧数据（[#4135](https://github.com/BotHarness/BotHarness/issues/4135)）。

- 修复 Bot 主动向当前所有者发送消息时被受众主动私信开关或退出设置误拦的问题，兼容仅所有者的 Host 及所有权转移（[#4150](https://github.com/BotHarness/DeepSeekBot/issues/4150)）。

- 隔离开发 Host 支持显式恢复中断的依赖准备，数据库和凭据保留原位，旧依赖目录也会保留以供检查（[#4172](https://github.com/BotHarness/DeepSeekBot/issues/4172)）。

- 修复了记忆 Git 命令卡住后 Bot 无法处理后续消息的问题。当前轮次超时后会显示错误，Bot 可以继续处理后续消息（[#4174](https://github.com/BotHarness/BotHarness/issues/4174)）。

- Host 重启后，DeepSeek Harness 恢复 Bot 会话时会在首次模型请求前恢复 Bot 的工具和系统提示词。([#4175](https://github.com/BotHarness/DeepSeekBot/issues/4175))

- Bot 无法继续接收回答时，限时提问卡会显示「已过期」，重启 Host 后仍保持该状态（[#4196](https://github.com/BotHarness/DeepSeekBot/issues/4196)）。

- 在弹窗里按回车现在等同于点击主按钮：「添加远程」里不再打开图片选择，地址登录表单里会直接登录，不再跳到配对码（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 有管理应用权限的 Bot 即使有完全访问权限，用 `deepseekbot settings-set` 或 `developer-mode-set` 修改开发者模式或会话可见性时也必须由你明确回答。事项并发上限仍按普通审批策略处理（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 远程 Host 的模型页有未保存的更改时，打开其他设置页或环境会先询问，并保留当前页面；选「取消」后页面和更改都不变，以前这些更改可能丢失。已拒绝此设备的 Host 不再显示「重连」，因为重试不会成功（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

- 成员可通过现有控件和 CLI 管理自己 Bot 的 Memory，包括历史、恢复、版本和图片预览；自己的 Bot 设置、Session 历史和文件目标方法也可通过成员通道的所有权检查（[#4200](https://github.com/BotHarness/DeepSeekBot/issues/4200)）。

- 取消登记的旧授权清理完成时，保留期间已替换的新远程客户端授权（[#4216](https://github.com/BotHarness/DeepSeekBot/issues/4216)）。

- 在宽屏桌面窗口里，Team 成员的 Web 客户端现在会显示成员自己的分区，不再是平铺列表，和手机上一致（[#4222](https://github.com/BotHarness/DeepSeekBot/issues/4222)）。

- 活动面板在标题栏复用环境选择器，每条活动标明来源，不再重复显示 Host 分区。“添加远程”移至环境面板标题栏，并从频道创建菜单中移除（[#4223](https://github.com/BotHarness/DeepSeekBot/issues/4223)）。

- 将频道列表中超出屏幕的“创建 Bot”二级菜单改为两步弹窗，通过卡片选择从零创建、GitHub 或 zip 导入，再进入对应表单（[#4224](https://github.com/BotHarness/DeepSeekBot/issues/4224)）。

- 首次 Tob Memory 准备异步执行 Git 命令，轻量设置查询可以在准备完成前响应（[#4226](https://github.com/BotHarness/DeepSeekBot/issues/4226)）。

- 模型选择器和审批设置在每次模型目录请求中只读取一次原生配置，并共享本次请求内的凭据检查，减少重复工作；下一次请求仍读取最新设置（[#4226](https://github.com/BotHarness/DeepSeekBot/issues/4226)）。

- 修复 CLI 重复选择同名 Skill、Bot 提示词中已选 Skill 与提及的渲染，超长 Skill 发送时被静默截断、群聊接受无权读取或已归档 Bot 的 Skill，以及所有 Bot 提及展开后的 Skill 位置错误（[#4232](https://github.com/BotHarness/BotHarness/issues/4232)）。

- 修复大型 Skill 快照阻塞群聊普通消息投递的问题，改为显示摘录并提示通过 `channel_read` 按群聊和消息 ID 读取完整快照；共享收集预算仅允许首条消息超限，未展示的消息保持待处理。群聊 @ 消息引导正在运行的 Bot 时也会附上完整 Skill 快照（[#4233](https://github.com/BotHarness/BotHarness/issues/4233)）。

- IM 接收在启动暂未就绪时持续按指数退避重试；连接设置显示恢复进度，并支持立即重连（[#4242](https://github.com/BotHarness/DeepSeekBot/issues/4242)）。

- 改善审批模板规则列表：序号对齐文字，增加标题间距和底色区分，顶部与底部均可添加并聚焦新条目（[#4244](https://github.com/BotHarness/DeepSeekBot/issues/4244)）。

- 修复 Orchestrator 空闲时无模型私密工具调用无法显示执行审批的问题；包括被输入策略要求审批的 HTTP GET 在内，审批进入调用方 DM，并与并发调用、Group 任务及借用 Session 的历史保持隔离（[#4245](https://github.com/BotHarness/BotHarness/issues/4245)）。

- Bot 的外部身份和连接设置先显示已保存的配置，再更新实时连接检查，避免慢速或无关 Provider 拖延页面加载（[#4247](https://github.com/BotHarness/DeepSeekBot/issues/4247)）。

- 修复网关上下文超限错误被 DSH 归类为普通无效请求后 Bot 连续失败直至暂停的问题：Tobs 调用原生上下文压缩，在确认变更已提交后重试一次（[#4253](https://github.com/BotHarness/DeepSeekBot/issues/4253)）。

- 模板删除失败后保留错误，直到 Host 确认文件已移除；旧模板读取不会覆盖较新的设置；审批详情留在请求 Human 的 DM，并保留团队权限拒绝码。确认删除模板显示不可撤销效果，委派调用保留原生拒绝策略。QA 失败记录会隐藏私有 Host 登录信息（[#4266](https://github.com/BotHarness/DeepSeekBot/pull/4266)）。

- 无模型 CLI 调用保留待处理的 Memory 通知，交给后续模型回合；资源清理失败时保留已经完成的工具结果（[#4266](https://github.com/BotHarness/DeepSeekBot/pull/4266)）。

- 审批架构文档对齐已实现的 owner，分开说明卡片规则与自然语言行，并记录 Human 决定后保留的完整卡片（[#4266](https://github.com/BotHarness/DeepSeekBot/pull/4266)）。

- 限制像素头像编辑弹窗的高度并启用内容滚动，让较低窗口中的全部调色板颜色和绘图操作始终可达；绘图操作改为紧凑的图标加文字按钮，明确显示选中和禁用状态（[#4268](https://github.com/BotHarness/DeepSeekBot/issues/4268)）。

- 修复通过远程地址以 HTTP 访问网页端时，进入 Bot 模式后主区域白屏的问题（[#4269](https://github.com/BotHarness/DeepSeekBot/issues/4269)）。

- 修复桌面端切换不同面板布局的会话时偶尔停在最早消息的问题。会话默认显示最新消息，向上翻阅后切回会保留阅读位置（[#4278](https://github.com/BotHarness/DeepSeekBot/issues/4278)）。

- 新 Bot 审批预览清楚区分字段名称和值。用键盘打开的对话框会立即显示（[#4288](https://github.com/BotHarness/DeepSeekBot/issues/4288)）。

- Windows 上，Host 功能在后台启动的辅助程序（Connect 与私有隧道、记忆搜索、通话视频解码、日常浏览器、文件夹浏览、版本标识和桌面缩放设置）不再闪出控制台窗口；打开导出文件夹仍会正常显示资源管理器（[#4296](https://github.com/BotHarness/DeepSeekBot/issues/4296)）。

- 用退格删掉最后一个换行后，输入栏会回到单行，不论还剩文字还是已经清空；刚换行时新的一行也直接是一行高，不会先多撑出一行（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- 输入栏变高或变矮时，最新一条消息会跟着一起移动，不会先被盖住再跳回来；收起也和展开一样顺滑（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- Material 风格下，聊天气泡、代码块等卡片不再被拉成巨大的胶囊形；小圆角现在有单独的尺寸，和胶囊形控件分开（[#4327](https://github.com/BotHarness/DeepSeekBot/issues/4327)）。

- Bot 模式下，如果 Host 连接中断或文件打开请求超时，可以重试。请求仍在处理时，再次点击会提示正在打开（[#4330](https://github.com/BotHarness/DeepSeekBot/issues/4330)）。

- 修复了会话中的交付文件卡片无法重试的问题：打开请求四秒未收到响应后可重试，Host 连接重置后也可立即重试打开文件或在文件管理器中显示文件（[#4330](https://github.com/BotHarness/BotHarness/issues/4330)）。

- 分享 Bot 时会保留 `SOUL.md` 与 `MEMORY.md` 的自定义字符上限。在网页上从 ZIP 或 Bot 市场导入时，会显示每份文件能有多少内容进入提示词。记忆文件侧栏会标明有多少字符未被注入（[#4397](https://github.com/BotHarness/DeepSeekBot/issues/4397)）。

- 右侧子面板和其他面板一样跟随主题色和壁纸：主体不再是固定的灰底，各条目的 header 也用和其他面板 header 相同的材质（[#4431](https://github.com/BotHarness/DeepSeekBot/issues/4431)）。

- 浅色模式设置壁纸后，频道预览、状态行和未选中的 rail 图标等次要文字和图标会更深，在半透明面板上依然清楚（[#4431](https://github.com/BotHarness/DeepSeekBot/issues/4431)）。

- 输入栏和「回到最新」按钮改用悬浮层底色加轻阴影，在消息卡片和壁纸上都能分清；消息在输入栏上方淡出，不会在输入栏边缘被硬切，也不会从输入栏下方透出来（[#4431](https://github.com/BotHarness/DeepSeekBot/issues/4431)）。

- 桌面消息反馈弹窗会说明连接失败、超时或服务拒绝的原因，并保留材料和评价以便重试（[#4455](https://github.com/BotHarness/DeepSeekBot/issues/4455)）。

- 在群组里点击人发出的 Session 链接，现在会打开对应 Bot 的会话并显示标题；会话面板里的 Orchestrator 行改为显示 Bot 头像，不再是空白方块。`/` 菜单选中 Skill 后会关闭 Session 列表，删除 Session 标签时已选 Skill 的位置保持正确，纯文本输入框里输入 `/` 也会加载 Session（[#4457](https://github.com/BotHarness/DeepSeekBot/pull/4457)）。

- 切换配色后，已选的壁纸不会再被盖住，面板保持半透明。Apple 和 Material 风格下，主题、风格、壁纸选择器以及其他非设置行内容不再贴着分组边缘；选中的配色 chip 色块周围也留出了空隙（[#4464](https://github.com/BotHarness/DeepSeekBot/issues/4464)）。

- Bot 使用 Codex 或 Claude Code 时，可从消息面板标题栏切换模型和订阅账号。模型设置、模型预设和路由组共用支持搜索、提供商筛选和收藏的模型选择器。([#4488](https://github.com/BotHarness/DeepSeekBot/issues/4488))

- Codex 和 Claude Code 进程空闲时关闭，在下一次请求时恢复。Session 详情会显示丢失会话的重建通知。Assignment 缺少恢复所需记录时，会向 Orchestrator 报告失败。 ([#4491](https://github.com/BotHarness/DeepSeekBot/issues/4491))

- 修复了 Assignment 在路由组中切换经过不支持推理的模型后丢失推理强度的问题，后续运行在支持所选强度的模型上时会继续使用该强度（[#4497](https://github.com/BotHarness/DeepSeekBot/issues/4497)）。

- 通过 Tob 设置 Host 默认模型后，默认模型不再跟随路由组，跟随默认模型的 Bot 会改用你选择的模型。`deepseekbot home-model-set --group` 遇到空的 `--provider` 或 `--model` 时也会拒绝，而不是忽略（[#4500](https://github.com/BotHarness/DeepSeekBot/issues/4500)）。

- 正在运行的 Codex Orchestrator 可以在当前轮次接收新群聊提及和私信。Claude Code 会在同一个 Session 中继续，回复会回到各条消息原来的 Channel。 ([#4559](https://github.com/BotHarness/DeepSeekBot/issues/4559))

- Bot 在开启新的 Codex 或 Claude Code 会话时会带上最近的 Session 上下文。切回 DSH 模型后，会在同一个 Session 中继续，并保留引擎执行的轮次。 ([#4559](https://github.com/BotHarness/DeepSeekBot/issues/4559))

- 新建的 Tob 自己的 files 文件夹默认可写，其 Assignment 可以用原生 write 保存文件（之前创建的 Tob 会先申请一次写入权限）；关闭了「允许 Bot 写入此文件夹」的目录对 Assignment 的写入保持一致：原生文件工具提示该目录只读并引导 Bot 发起授权申请，而不是提示位于授权工作区之外，Assignment 的 Shell 也以只读方式运行（[#4580](https://github.com/BotHarness/DeepSeekBot/issues/4580)）。

- Codex Bot 的 shell 审批卡片现在和终端卡片一样，直接显示命令和 Codex 给出的理由，不用展开就能决定（[#4612](https://github.com/BotHarness/DeepSeekBot/issues/4612)）。

- 发给运行中的 Codex 和 Claude Code Assignment 的请求现在会及时送达同一个 Session，让 Orchestrator 能在工作进行中调整方向（[#4623](https://github.com/BotHarness/DeepSeekBot/issues/4623)）。

- 在高度较小的窗口中，模型选择器仍紧贴触发按钮，较长的模型列表可在选择器内滚动。([#4641](https://github.com/BotHarness/DeepSeekBot/issues/4641))

- 关闭浏览器登录标签页后，可用 `engine login-cancel` 取消正在进行的 Codex 或 Claude Code 订阅登录，再重新登录（[#4657](https://github.com/BotHarness/DeepSeekBot/issues/4657)）。

- 引导流程的模型步骤恢复了标题、模型、思考强度和进阶选项之间的间距（[#4673](https://github.com/BotHarness/DeepSeekBot/issues/4673)）。

- 修复了中文界面从模型选择窗口打开 Harness 模型设置时停留在原界面的问题（[#4703](https://github.com/BotHarness/DeepSeekBot/issues/4703)）。

- 在「设置 → 语音」选择小米 MiMo，可用 MiMo V2.5 TTS 和冰糖、Mia 等预置音色合成语音（[#4729](https://github.com/BotHarness/DeepSeekBot/issues/4729)）。

- 约每 64 个配对回执或设备 id 中就有一个以 `-` 开头，`device-offer-status <receipt>` 和 `device-revoke <device-id>` 会把它当成未知选项而拒绝。Host 不再生成这类 id；已有的此类设备 id 在前面加 `--` 仍可使用（[#4834](https://github.com/BotHarness/DeepSeekBot/issues/4834)）。

- 模型检查超时后可以重试，从订阅引擎切回 API 模型时也可以停止当前轮次。事项如果只汇报了进度，会将最终文本转交给协调会话（[#4877](https://github.com/BotHarness/DeepSeekBot/issues/4877)）。

- 离线 Bot CLI 可以切换 BotHarness 空间有效授权的 Orchestrator 写入权限。CLI 编辑凭据时会沿用 YAML 中现有的缩进，并与原生凭据存储共用写入锁（[#4891](https://github.com/BotHarness/DeepSeekBot/issues/4891)）。

- Bot 可以在发送前查询 QQ 群消息能否回复。回复失败时，工具会说明原因，并阻止同一轮把回复发到其他群（[#4897](https://github.com/BotHarness/DeepSeekBot/issues/4897)）。

- Bot 跨已加入的会话搜索时会保留最新的匹配消息，并在达到输出上限时从原有结果页继续读取。因 Bot 不是群主而被拒绝的邀请不会改动 Team 的邀请人记录，带去重键的群消息会在保存前校验权限。忽略排队中的人类私聊消息会结算对应的来源事件，直接工具调用成功后，即使历史记录无法显示其结果，仍会返回原始结果。([#4955](https://github.com/BotHarness/DeepSeekBot/issues/4955))

- Tob CLI 命令执行完毕后，即使在结算期间收到取消请求，也会保留命令输出并报告已完成（[#4987](https://github.com/BotHarness/DeepSeekBot/issues/4987)）。

- 桌面端用团队邀请链接登录，或从 Host 菜单换成另一个 Host Member 登录时，如果无法开始登录（例如连不上 Host，或邀请与已保存的 Host 不一致），错误现在显示在链接或用户名输入框旁边，可直接修改后重试，不再只显示一个错误（[#5030](https://github.com/BotHarness/DeepSeekBot/issues/5030)）。

- CLI 支持以 `-` 开头的配对回执、base64url 设备公钥和设备 ID。`device-requests` 现在会为每个待批准的公钥提供可直接复制的批准命令（[#5046](https://github.com/BotHarness/DeepSeekBot/issues/5046)）。

- 查不到凭据时会返回该 Bot 已保存的账号名称。只有明确请求填写新值才会打开私密输入卡，取消后同一会话内不会立即重复弹卡（[#5097](https://github.com/BotHarness/DeepSeekBot/issues/5097)）。

- M15 Team 安全套件现在会重试并记录结论不明的完全访问检查，不再将模型未调用工具或补丁格式错误报告为沙箱故障（[#5158](https://github.com/BotHarness/DeepSeekBot/issues/5158)）。

- 配对码泄露后，在 Owner 还没处理配对请求期间，不会再占满 Connect、私有隧道、私有中继和 SSH 的连接。现在每个配对码在 Host 上只保留一条等待中的连接，新连接会替换旧连接（[#5231](https://github.com/BotHarness/DeepSeekBot/issues/5231)）。

- 知道 Host 的 Connect 地址的人，无法再在不登录的情况下占满它的全部连接。现在所有路径上，既没有登录设备、也不在等待 Owner 批准配对码的连接，都会在 30 秒后关闭。Connect 和 Host 自己的 HTTPS 地址各自最多同时保留 8 条这样的连接，因此它们不会再占满全部连接，让私有隧道、私有中继和 SSH 无法使用。但占住 8 条空闲连接，仍可能让新的 Connect 连接暂时被拒绝（[#5234](https://github.com/BotHarness/DeepSeekBot/issues/5234)）。

- 在 Lark 等聊天应用里，提问的答案保存后，原消息现在会显示答案；用卡片、文字或 Web 客户端回答，以及重启之后都一样。之前的修复（[#5954](https://github.com/BotHarness/DeepSeekBot/pull/5954)）不完整：限时提问的卡片可能在「已回答」后仍显示操作说明，或在 Web 客户端回答后完全不更新（[#5236](https://github.com/BotHarness/DeepSeekBot/issues/5236)）。

- 在 Lark 用文字回答提问后，原卡片现在会显示答案；之前可能在「已回答」后仍显示操作说明（[#5236](https://github.com/BotHarness/DeepSeekBot/issues/5236)）。

- Bot 在回复飞书群消息时发起的提问，现在会发到该群，而不是管理 DM；开启群聊审批后，执行审批也会发到该群；如果飞书拒绝发到群里，会改发到 DM，避免提问或审批卡住（[#5271](https://github.com/BotHarness/DeepSeekBot/issues/5271)）。

- 在飞书群里引用提问卡作答时，现在会按你输入的选项记录答案；飞书自动加上的 @Bot 会被忽略，不再把答案变成自由文本（[#5275](https://github.com/BotHarness/DeepSeekBot/issues/5275)）。

- Bot 在回复飞书消息时需要执行审批，现在会向你发起审批（发到管理聊天；开启群聊审批后发到消息来源的飞书群），不再直接以「Human approval was unavailable」失败（[#5276](https://github.com/BotHarness/DeepSeekBot/issues/5276)）。

- 发到 IM 群里的工具审批卡不再显示 Host 的工作目录、规则范围和原始工具结果；群成员仍能看到工具和参数来做决定，私聊卡片和 Web 仍显示完整信息（[#5281](https://github.com/BotHarness/DeepSeekBot/issues/5281)）。

- 私聊里的飞书审批卡现在只显示配对人有权使用的按钮：只能批准不能拒绝的人不再看到「拒绝」，反之亦然。群里的卡片仍显示两个按钮，因为所有已配对成员都可以在群里处理（[#5282](https://github.com/BotHarness/DeepSeekBot/issues/5282)）。

- 对运行中的 Host 执行 `deepseekbot list` 时不再显示已删除的 Bot，删除完成后它就不会再出现在列表里（[#5283](https://github.com/BotHarness/DeepSeekBot/issues/5283)）。

- Gmail 搜索、日历事件列表和联系人搜索在 Google 没有匹配结果时返回空列表。[#5334](https://github.com/BotHarness/DeepSeekBot/issues/5334)

- Google 只授予读取权限时，`connector grant --explain` 会说明 Bot 的写入授权受限，并提示 Host Owner 重新连接以授予写入权限。[#5332](https://github.com/BotHarness/DeepSeekBot/issues/5332)

- 频道列表的未读数改为正圆，两位数及以上为两端全圆的胶囊形，并与旁边圆形的 Bot state 图标同为 16px 高（[#5352](https://github.com/BotHarness/DeepSeekBot/pull/5352)）。

- 团队成员同步到手机的会话列表，会移除他们已不再拥有的 Bot 的会话，或已对他们变为私密的会话，不再把过期的行一直留到 Host 重启（[#5392](https://github.com/BotHarness/DeepSeekBot/issues/5392)）。

- 对已经受理删除的 Bot 再次确认删除时，现在会说明删除已受理，并提示改用重试；以前会要求重新打开确认，而那样永远无法成功（[#5437](https://github.com/BotHarness/DeepSeekBot/issues/5437)）。

- Bot 不会再用一连串状态消息刷屏而不做事。连续第四次向同一处发消息、中间没有做任何其他操作时，这条消息不会发出，本回合随即结束（[#5447](https://github.com/BotHarness/DeepSeekBot/issues/5447)）。

- 修复了安装 Tobs 时将缺少依赖的 MCP 客户端装入 DeepSeek Harness Profile，导致已有 MCP 工具失效的问题。 ([#5573](https://github.com/BotHarness/DeepSeekBot/issues/5573))

- 修复了 `deepseekbot connector-mcp-add`，Host 现在可以接收 CLI 提交的服务地址和账号信息。[#5592](https://github.com/BotHarness/DeepSeekBot/issues/5592)

- Bot 可以通过 ID 向本机 Bot 发送已导入的附件。发送失败时，诊断日志会记录原因和适用的发送上限（[#5613](https://github.com/BotHarness/DeepSeekBot/issues/5613)）。

- 修复了 Windows 桌面端的 `secret_http`、`secret_cli` 和 `secret_mcp_connect` 无法启动辅助进程的问题。([#5614](https://github.com/BotHarness/DeepSeekBot/issues/5614)、[#3947](https://github.com/BotHarness/DeepSeekBot/issues/3947))

- 重新打开 Tobs 时，即使局域网线路的探测响应稍晚，只要确认首选局域网线路已恢复，应用就能从 Tailscale 切回局域网（[#5667](https://github.com/BotHarness/BotHarness/issues/5667)）。

- Claude Code 和 Codex Bot 可以在各自的 Shell 中运行托管的 `deepseekbot` CLI，包括 Windows PowerShell 和 cmd。管理命令沿用现有的 Bot 授权和审批流程。([#5708](https://github.com/BotHarness/DeepSeekBot/issues/5708))

- Tobs 网页版可在 DSH 0.2.3 上正常打开并加载频道列表。`deepseekbot doctor` 将 DSH 0.2.0 至 0.2.3 识别为受支持版本（[#5720](https://github.com/BotHarness/DeepSeekBot/issues/5720)）。

- 频道列表面板和 `deepseekbot doctor` 会提示不受支持的 DSH 版本并给出回退建议。如果受支持的 Host 缺少 Tobs 桥接服务，频道列表面板会提示检查 Profile。收起频道列表面板后，仍可查看这两种提示（[#5720](https://github.com/BotHarness/DeepSeekBot/issues/5720)）。

- Linux 团队模式现在会对成员 Shell 隐藏 Host 实际使用的临时目录及解析后的私有数据目录，同时保留对已授权工作区和所需工具的访问。([#5786](https://github.com/BotHarness/DeepSeekBot/issues/5786))

- 电脑子面板会提示正在读取 Bot 的电脑访问权限。读取失败或超时后，可以重试或查看诊断信息。本机电脑会说明不受支持的 Host 架构，并在设置失败后提供同样的诊断操作。([#5826](https://github.com/BotHarness/DeepSeekBot/issues/5826))

- 外观指令改用短时鉴权请求，交付时再次检查权限。通过 CLI 向旧标签页发送指令前，请先刷新该标签页。新版标签页连接旧 Host 时仍使用旧 Host 的长轮询。实测 Chrome 通过普通 HTTP 连接 DSH 0.2.2-rc.1 时，四个标签页在启动或恢复会话完成后均能及时响应。五个标签页同时冷启动时可能卡住。六个已加载的标签页会因插件事件占满连接（[#5877](https://github.com/BotHarness/DeepSeekBot/issues/5877)）。

- Bot 的 Composio 工具加载失败后，Host 会换新的 Composio 会话、按逐渐变长的间隔重试，不用等到连接有变动才恢复（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。

- 关闭再开启局域网连接会沿用原端口，手机可以通过已保存的线路重新连接。如果原端口被占用，需确认后才会换用其他端口（[#6007](https://github.com/BotHarness/BotHarness/issues/6007)）。

- CLI `send` 会等待仍可能回复同一请求的分拣轮次，避免过早返回 `reply-not-produced`（[#6008](https://github.com/BotHarness/DeepSeekBot/issues/6008)）。

- Tobs 启动的 Tailscale 命令结束、超时或取消时，会自动清理相关进程。（[#6032](https://github.com/BotHarness/DeepSeekBot/issues/6032), [#6033](https://github.com/BotHarness/BotHarness/pull/6033)）

- 在 macOS 上，清理已结束的 Tailscale 命令时，Tobs 不再因权限错误而退出。（[#6033](https://github.com/BotHarness/DeepSeekBot/pull/6033), [#6050](https://github.com/BotHarness/BotHarness/pull/6050)）

- 设置里两台 Host 同名时，Host 切换器和「保存在」会在名字后加上 id 的末四位，能分清改动保存到哪台 Host（[#6037](https://github.com/BotHarness/DeepSeekBot/issues/6037)）。

- 在设置里打开已配对 Host 的「连接」页时，「连接详情」一行会说明它显示的是这台设备怎样连接那台 Host，并在这台设备的「连接」页打开（[#6040](https://github.com/BotHarness/DeepSeekBot/issues/6040)）。

- 修复了在另一台 Host 批准前取消浏览器配对后，两台 Host 上都残留一条“已断开”电脑关系的问题；未批准的请求现在会从两边删除（[#6059](https://github.com/BotHarness/BotHarness/issues/6059)）。

- 修复了语音设置中的语音阈值滑块在每次用方向键调整并保存时失去键盘焦点的问题；滑块现在保持焦点，并保存最后的值（[#6060](https://github.com/BotHarness/BotHarness/issues/6060)）。

- 修复了“连接与设备”中其他电脑的已配对设备列表在配对或撤销设备后不更新的问题；列表现在会自动更新，“重试”只在读取失败后出现（[#6061](https://github.com/BotHarness/BotHarness/issues/6061)）。

- 配对手机时，先显示 App 安装指南，再准备所选的连接方式。在指南中返回，尚未启用的连接仍保持关闭。([#6080](https://github.com/BotHarness/DeepSeekBot/issues/6080))

- 已配对电脑确认撤销当前浏览器的授权后，连接设置会清除操作结果未知的提示。（[#6085](https://github.com/BotHarness/BotHarness/issues/6085)）

- 在已安装的桌面版中，连接 → 其他已配对电脑现在显示"此应用"而不是"此浏览器"，使用为每台电脑选的图标，检查线路时会显示进度和结果。从桌面版新配对的授权会命名为"… 的桌面版"（[#6086](https://github.com/BotHarness/DeepSeekBot/issues/6086)）。

- Windows 上的 DeepSeek Harness 桌面版 0.2.2-rc.5 可以启用整窗缩放。当前版本不受支持时，Bot 设置会列出支持的桌面版本（[#6094](https://github.com/BotHarness/DeepSeekBot/issues/6094)）。

- 修复了 Windows 桌面端紧凑 Bot 模式下应用菜单遮挡会话标题的问题（[#6097](https://github.com/BotHarness/BotHarness/issues/6097)）。

- 在 macOS 上，即使禁用网络访问，Codex 也能用 `deepseekbot` 读取数据，并为变更发起审批。（[#6112](https://github.com/BotHarness/BotHarness/issues/6112), [#6116](https://github.com/BotHarness/BotHarness/pull/6116)）

- 在 IM 里用文字回复审批但未生效时（例如没有拒绝权限的人回复「拒绝」），现在会收到一条简短提示，而不是没有任何回应；配对请求在 30 分钟内刚处理完的私聊里，单独回复「允许」或「拒绝」现在会交给正在等待的工具审批，不再被回答「已不在等待中」（[#5394](https://github.com/BotHarness/DeepSeekBot/pull/5394)）。

- 修复 Assignment 路由和执行中的竞态，避免唤醒一直等待、审批等待丢失，或使用无效路由启动任务。Inbox 收取消息时如果写入观察记录失败，会释放已认领的消息，并遵守群聊摘要的重试间隔（[#4961](https://github.com/BotHarness/DeepSeekBot/issues/4961)）。

- 修复了窄窗口下的 Bot 侧栏。现在可以切换到已配对的环境、搜索其中的 Bot，也可以在「连接与设备」中选择「打开频道」后查看该环境的频道（[#6087](https://github.com/BotHarness/BotHarness/issues/6087)）。

- 修复输入框 Token 用量弹层里会话行的分隔符：Token 数和占比之间原来显示成乱码「路」，现在是间隔号「·」（[#4294](https://github.com/BotHarness/DeepSeekBot/issues/4294)）。

- Composio 调用现在会核对所有能指定账号的位置，包括 `tools[].account`。账号未知或前后不一致的调用在审批前就会被拒绝，一次性授权由实际使用的账号消耗（[#5811](https://github.com/BotHarness/DeepSeekBot/issues/5811)）。

- 在启动 Team mode 成员 Shell 的 Linux 沙箱启动器之前，清理含有密钥的环境变量。[#5963](https://github.com/BotHarness/DeepSeekBot/pull/5963)

- 桌面端提供原生窗口截图能力时，报告截图直接使用窗口画面，不再将网页转成图片，截图时隐藏工具栏。原生截图失败会结束等待，不再重试网页截图；旧版桌面端保留原有路径。这需要配套的 DSH Desktop 源码改动，现有桌面发行版尚未启用（[#4105](https://github.com/BotHarness/DeepSeekBot/issues/4105)）。

- Host 上的浏览器登录不再 3 分钟后自动结束，与 Claude Code CLI 一致，会一直等到你完成或取消，方便你从其他设备转交 Claude Code 授权码。登录已结束时，重新发起登录以获取新授权码（[#5159](https://github.com/BotHarness/BotHarness/issues/5159)）。

- 停止 Claude Code 或 Codex 会话时也会关闭它启动的辅助进程。在 Linux 和 macOS 上，清理这些进程不会关闭 Tobs。若 Tobs 被强制结束，下次启动会清理残留进程。（[#4491](https://github.com/BotHarness/DeepSeekBot/issues/4491), [#6091](https://github.com/BotHarness/BotHarness/pull/6091)）

- 手机 App 安装指南中的「我已安装 App，开始连接」恢复为整行宽度的主操作，所有手机配对入口一致。([#6098](https://github.com/BotHarness/DeepSeekBot/pull/6098))

- 未确认停止的 Assignment 仍可重试停止。仅停止 Orchestrator 时，保留已在等待期间开始运行的 Assignment。取消 Routing Group 切换时，尚未被 Agent 看到的 Bot Inbox 条目仍可处理（[#4848](https://github.com/BotHarness/DeepSeekBot/issues/4848)）。

- Bot 工作区的面板标题栏重新使用与面板内容相同的背景，只有标题栏、内容和面板之间的间隙会露出下方背景。你自己保存的标题栏颜色保持不变（[#4627](https://github.com/BotHarness/DeepSeekBot/pull/4627)）。

- 同一个 Host 现在可以公开多个 Bot。之前公开第二个 Bot 会报内部错误，原因是公开 Bot 的隐藏 Memory 文件夹用了同一个名字（[#4150](https://github.com/BotHarness/DeepSeekBot/issues/4150)）。

- Bot 模式在宽屏和紧凑布局间切换时，「添加远程」会保持打开，已输入的地址会保留，可以继续或取消（[#6083](https://github.com/BotHarness/DeepSeekBot/issues/6083)）。

- 恢复 #4266 之前的审批行为：工具效果声明重新只用于审批卡标签。Bot 发消息、Subagent、Assignment、Channel 动作和 CLI 操作不再等待审批卡；已授权的 Browser 与 Computer 会话不再逐次询问；Full Access 重新对普通调用直接放行。密钥、创建 Bot、附件写入和受保护管理操作仍需审批（[#4334](https://github.com/BotHarness/DeepSeekBot/pull/4334)、[#4210](https://github.com/BotHarness/DeepSeekBot/issues/4210)）。

- 消息上的 Session 链接展开后，连接线的弯角不再被拉长到所有行：弯角固定在第一行（单个链接或“N 个会话”折叠按钮）旁边，下面展开的新建 Session 行不再连线，展开时折叠按钮的箭头朝下（[#4589](https://github.com/BotHarness/DeepSeekBot/pull/4589)）。

- 使用较新的 Node.js 24 版本时，可以在空间之间移动 Bot 的记忆，两个空间位于不同磁盘时也能正常移动。([#5961](https://github.com/BotHarness/DeepSeekBot/issues/5961))

- `deepseekbot install-preflight` 在安装前检查独立 IM 插件。如果 Host 启动时两个 Bundle 都已启用，Tobs 会使用独立接收方，`doctor` 会说明如何在保留 IM 数据的情况下切换提供方（[#5790](https://github.com/BotHarness/BotHarness/issues/5790)）。

- 在桌面端或 Web 端用用户名登录 Team Host 时，HTTPS 和 Tailscale 地址现在可以登录了。Team Host 会拒绝带浏览器 Origin 的请求，所以登录和首次改密码改由本机 Host 代发。Team 设置里也写明了：公共 Bot 的记忆和 Skill 由所有成员共享（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。

- 修复了在 DeepSeek Harness 0.2.3-alpha.3 上打开浏览器和电脑查看界面时返回 HTTP 400 的问题（[#5900](https://github.com/BotHarness/BotHarness/issues/5900)）。

- 在 Linux 上，即使禁用网络访问，Codex 也能用 `deepseekbot` 读取数据，并为变更发起审批（[#6077](https://github.com/BotHarness/BotHarness/pull/6077)）。

- 电脑端引用的消息消失时，会一并清除自动添加的 @ 提及（[#6153](https://github.com/BotHarness/DeepSeekBot/issues/6153)、[#6157](https://github.com/BotHarness/BotHarness/pull/6157)）。

- 审批模型设置会随权限变化立即开放或关闭，即使设置页已经打开（[#6036](https://github.com/BotHarness/BotHarness/pull/6036)）。
- 大型环境备份在持续收集文件时可以完成导出，备份面板会显示已收集的文件数和数据量（[#6202](https://github.com/BotHarness/BotHarness/issues/6202)）。
- 关闭已打开的对话框并返回 Bot 模式后，欢迎教程才会自动显示（[#6205](https://github.com/BotHarness/DeepSeekBot/issues/6205)）。
- 启动时如果 Bot 记忆没有变化，或实时活动没有需要清理的记录，已经查看的环境备份预览仍然有效。启动扫描期间也可以通过审计查看私有 Bot（[#6200](https://github.com/BotHarness/DeepSeekBot/issues/6200)）。
- 环境备份可在启动检查期间准备导出，设置和命令行都会显示进度（[#6208](https://github.com/BotHarness/DeepSeekBot/issues/6208)）。
- Tobs 会等已打开的对话框关闭后，再显示欢迎页或开始教程（[#6211](https://github.com/BotHarness/BotHarness/issues/6211)）。

### Documentation

- 命令帮助说明了关闭群聊审批后，可以在哪里继续处理已发到群里的请求（[#6023](https://github.com/BotHarness/BotHarness/pull/6023)）。

- 设置指南说明了如何开始、继续或重新开始新手教程。（[#3768](https://github.com/BotHarness/DeepSeekBot/issues/3768)）

- 安装指南记录了已发布的 Tobs 1.7.0 安装包和与它一起验证过的四个 DSH 版本。（[#4021](https://github.com/BotHarness/DeepSeekBot/issues/4021)）

- 新增已验证的 Container Computer 启动、Computer 面板与 CLI 真实桌面画面、停止验证路径及证据行，包含任务资源归属、保留首次失败和证据失效规则（[#1977](https://github.com/BotHarness/DeepSeekBot/issues/1977)）。

- 记录已确认的环境面板与双向 Host 授权目标，区分 Client 筛选/设置目标、持久 Host 关系和当前实现状态（[#4069](https://github.com/BotHarness/DeepSeekBot/issues/4069)）。

- 补齐 Cloudflare Named Tunnel、自带 HTTPS 入口和 Docker Relay 的双语部署教程与可复制 agent 提示词，整理方式选择、验证与恢复入口（[#4180](https://github.com/BotHarness/DeepSeekBot/issues/4180)）。

- 记录 Human 已确认的 Bot 审批设计：一份有效共享模板、显式继承与删除回退，以及仅批准本次或转交 Human 的 Reviewer；运行权限及存储均未改变（[#4203](https://github.com/BotHarness/DeepSeekBot/issues/4203)、[#4211](https://github.com/BotHarness/DeepSeekBot/issues/4211)）。

- 更新了私有 Relay 指南，列出健康检查返回的全部协议，说明如何通过非交互式 SSH 生成连接码，以及如何在 Compose 升级、迁移和回退时保留数据（[#5375](https://github.com/BotHarness/DeepSeekBot/issues/5375)）。

- 记录了 Operational Database 中每张表所属的 Host 模块，以及新增表时如何登记所有权（[#5596](https://github.com/BotHarness/DeepSeekBot/issues/5596)）。

- 更正了浏览器 Client 连接说明：状态为 `approve-device` 时，应在远端 Host 上用 `relationships approve` 批准待处理的电脑关系，而不是用 `device-approve-key`；`connection status` 现在会在 `nextStep` 中给出这一步（[#6058](https://github.com/BotHarness/BotHarness/issues/6058)）。

### Security

- 团队模式下，只有 Host Owner 可以查看语音服务的端点 URL（[#4197](https://github.com/BotHarness/DeepSeekBot/issues/4197)）。

- 远程 Host 的凭据、设备密钥和私有中继 token 从浏览器存储移入本机 Host 的凭据服务；浏览器只保留不透明句柄，只能经仅 Owner 可用的 Host 路由使用，已有配对在启动时一次性迁移（Host 暂时接收不了的配对会留在浏览器，下次启动再试），成员或 Admin 页面既读不到也用不了（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。

- 移除远程 Host 时，如果本机 Host 暂时删不掉它保存的凭据，浏览器会记住这个句柄，下次启动时再让 Host 删除，不会留下孤立凭据（[#4201](https://github.com/BotHarness/DeepSeekBot/issues/4201)）。

- Bot CLI 从首次写入起就限制凭据文件的权限，仅允许文件所有者读写（[#4891](https://github.com/BotHarness/DeepSeekBot/issues/4891)）。

- 团队模式会在清除成员数据前重新检查成员是否仍符合清除条件。登录失败时会关闭相应会话，Bot 停止出错时也会完成已提交的 Bot 记忆转移（[#4906](https://github.com/BotHarness/DeepSeekBot/issues/4906)）。

- Composio 写入操作现在必须先获得工具审批，读写混合的批量调用也一样。审批被拒绝或过期时，Host 不会向 Composio 发出调用（[#5588](https://github.com/BotHarness/DeepSeekBot/issues/5588)）。

- Composio 工具现在只有在 20 个常用应用的审阅清单里才算读取。会接收或返回凭据、或者用途就是给出免登录链接的工具不在清单里。其他工具（包括 `GOOGLESHEETS_FIND_REPLACE` 和其他应用的所有工具）都算写入：只读权限下拒绝，其他情况需要审批（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。

- 应用没有审阅过的读取时，Bot 会得知只读权限在那里什么都不能运行，于是会告诉你，而不是去申请写权限（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。

- Composio 批量调用的条目如果带有 `tool_slug`、`arguments` 和账号选择之外的字段，会被拒绝，并指出是哪个字段（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。

## [1.7.0] - 2026-11-12

Tobs 1.7.0：Bot 通话、手机历史记录与搜索、丰富文档，以及连接和对话可靠性改进。

移动端条目描述独立版本手机应用的变化，不代表已在 App Store 或 Google Play 发布。

### Added

- 在 Channel 请求气泡内准备并播放被 @ Bot 请求引用的 Lark 语音：Host 仅在明确操作后将 Opus 原件解码为 WAV，显示平台时长，原件仍可下载（[#1023](https://github.com/BotHarness/DeepSeekBot/issues/1023)）。

- 在 Channel 请求气泡内明确准备并手动播放经核验的 Lark 引用视频，显示平台已知时长及原生封面，支持单独下载原件并沿用有界来源授权；音频和直接媒体消息仍需独立验收（[#1023](https://github.com/BotHarness/DeepSeekBot/issues/1023)）。

- 已配对的 Lark 管理私聊可通过私密表单、引用回复或 `/answer` 回答 Bot 的原生提问；答案始终以原会话为准，结果未确认的提交不会重放（[#1031](https://github.com/BotHarness/DeepSeekBot/issues/1031)）。

- Bot 私聊里回复失败时，桌面端、移动端和 `deepseekbot channel-retry --recovery continue` 现在提供「继续」：Bot 在同一个 Session 里带着已完成的步骤接着做，即使这一轮已经发过进度消息或建过 Assignment，也不再从头重来。失败卡片会显示完成了几步、停在哪个工具，以及哪些调用结果未知。网络、超时、服务端、限流和空响应类失败会在 60 秒后、再失败则 180 秒后自动继续，倒计时期间可以取消；被 Host 重启打断的回合在启动时直接继续，不再重放原请求（[#3308](https://github.com/BotHarness/DeepSeekBot/issues/3308)）。

- Tobs 现在会在本地保存 30 天的诊断日志，记录操作、错误、卡顿和 Host 警告。可在 Workspace Control Rail 的 **诊断日志** 中查看，并导出已脱敏的 ZIP 附到问题反馈里；CLI 可用 `deepseekbot diagnostic-logs` 和 `diagnostic-logs-export`（[#3317](https://github.com/BotHarness/DeepSeekBot/pull/3317)）。

- 「活动」现在可以只标为已读而不清理条目：桌面和手机「活动」的 ⋯ 菜单里新增「全部标为已读」，会按当前选中的 Bot 或会话筛选，回复和 @提及保留在列表中（「未读会话」条目读完后消失）；手机上把未读的回复、@提及或会话横滑，即可「标为已读」。手机原来的「清理」按钮改成 ⋯ 菜单，清理操作也放在里面。`deepseekbot channel-mark-all-read` 新增 `--channel` 和 `--bot`，可以只标记一个会话或某个 Bot 的会话；返回的数量只计真正变为已读的会话，未知会话会报错（[#3321](https://github.com/BotHarness/DeepSeekBot/issues/3321)）。

- 「活动」现在可以一次清理多条：全部条目，或某一类条目（例如「处理中断」）。桌面端在活动菜单的「清理…」里，手机端在活动列表顶部。清理时未读会话、回复和提及会一并标为已读，未读红点也随之消失；不会删除内容，条目可在「已清理」中恢复。CLI 可用 `deepseekbot inbox-dismiss-all --confirm` 完成同样操作（[#3322](https://github.com/BotHarness/DeepSeekBot/issues/3322)）。

- 诊断日志现在会记录每个 Bot 回合（耗时、模型时间、首字时间、工具与错误）和每条收到的 IM 消息（已处理、跳过及原因、或被拒绝），不记录消息内容。桌面端或 Host 无法启动时，`deepseekbot diagnostic-logs-export` 也能直接从 `logs.db` 离线导出日志（[#3323](https://github.com/BotHarness/DeepSeekBot/pull/3323)）。

- 开启匿名使用数据时，Host 会把 Web 端的异常上报到 PostHog：`app:client_issue_report` 事件只带类型和耗时区间，每种类型每次会话最多一次。未捕获的前端错误也会以 `$exception` 上报，只带错误类型、函数名、行号和文件名，不带消息文本、请求名或页面内容（[#3326](https://github.com/BotHarness/DeepSeekBot/pull/3326)）。

- 无需模型即可通过 `deepseekbot bot-tool <bot> create_assignment` 和 `send_assignment_request` 创建并继续 Assignment。它仍归该 Bot 的 Orchestrator 所有和管理，Orchestrator 会在下一轮 turn 读到这次调用的静默通知（[#3351](https://github.com/BotHarness/DeepSeekBot/issues/3351)）。

- Android 新增可主动开启的「保持连接」，无需云推送 token 即可接收后台 Bot 审批提醒，支持常驻通知中停止，并统一去重本地与云推送提醒；需要重新构建原生应用（[#3356](https://github.com/BotHarness/DeepSeekBot/issues/3356)）。

- Android 本地提醒扩展到提问、私密输入和回复，前台显示应用内提示，并统一本地、云推送及前后台去重；当前会话普通回复保持静默，需要重新构建原生应用（[#3357](https://github.com/BotHarness/DeepSeekBot/issues/3357)）。

- Android 保持连接常驻通知现在静默汇总运行中 Bot、需要你处理的 Bot 和 Host 连接数；数据不完整或不可用时明确提示，不沿用断线前的数字；需要更新 Host 并重新构建原生应用（[#3359](https://github.com/BotHarness/DeepSeekBot/issues/3359)）。

- Android 通知恢复按 Host 汇总未提醒的回复和待处理请求，跨 App 重启保留去重记录，同批补收最多发声一次；首次开启和主动重开静默吸收旧回复。需要重新构建原生应用（[#3360](https://github.com/BotHarness/DeepSeekBot/issues/3360)）。

- Android 通知设置分别显示后台连接、同步、权限、通知类别和云推送注册状态，提供可选电池帮助与不含聊天内容的本机测试，并记住跳过配置的选择；发送测试不再代表已经显示。模式或实际服务状态变化后立即重读通知类别状态，无需重开设置页。需要重新构建原生应用（[#3361](https://github.com/BotHarness/DeepSeekBot/issues/3361)）。

- Bot 可以非阻塞地请 Human 接管它的 Computer 或 Bot 浏览器：`takeover_request` 在对话里发布一张含标题、Bot 的一句话和打开实时视图的「接管」按钮的卡片，Human 不在时推送提醒，完成、无法完成、取消或过期时经 Inbox 唤醒 Bot；卡片显示最终状态，阻塞式 `browser_takeover` 工具已移除，`deepseekbot takeovers`、`takeover-request`、`takeover-status`、`takeover-complete` 和 `takeover-cancel` 可驱动同一流程（[#3379](https://github.com/BotHarness/DeepSeekBot/issues/3379)）。

- 当电脑在 Mac 或 Windows 上运行 DeepSeekBot 时，可以用 iPhone 给 Bot 打电话：在聊天里点电话按钮开口说话，你说的话会作为你的消息出现在聊天里，Bot 的语音回复会在通话中播放，并以带文字的语音条保留。咳嗽和短噪声会被忽略，Bot 忙时只显示提示而不说话，静音和挂断一键完成，录音从不保存。先为 Bot 添加语音转文字 Provider，通话按钮会说明缺少什么。通话需要同一 Wi-Fi 或 Tailscale。同样的设置也可以用 `deepseekbot voice-provider-add --kind asr`、`voice-asr-set`、`voice-transcribe` 完成，`call-simulate` 可以用录好的音频测试通话（[#3400](https://github.com/BotHarness/DeepSeekBot/issues/3400)）。

- 现在可以在 Mac 或 Windows 桌面端给 Bot 打电话：点聊天顶部的电话按钮开口说话。顶部的通话栏显示 Bot 的状态、通话时长、静音和挂断，通话时聊天仍可阅读，你说的话和 Bot 的语音回复会实时出现在聊天里。如果另一台设备或窗口已在通话，会明确提示，原来的通话不受影响（[#3403](https://github.com/BotHarness/DeepSeekBot/issues/3403)）。

- 现在也可以在 Android 上给 Bot 打电话，通话按钮、通话界面和设置都和 iPhone 一样。通话会使用手机的回声消除，Bot 在外放里的回复不会被当成你说的话；如果麦克风权限关闭，通话界面可以让你重新允许或打开设置（[#3405](https://github.com/BotHarness/DeepSeekBot/issues/3405)）。

- 在 iPhone 上和 Bot 通话时，锁屏或切到其他 App 后通话会继续。锁屏和灵动岛会显示通话时长、Bot 正在做什么，以及静音和挂断按钮。通话页新增“音频”按钮，可以像会议 App 一样分别选择麦克风和输出设备。戴耳机时选 iPhone 麦克风，音乐不停、音质更好；选耳机麦克风是通话音质，适合嘈杂环境。手机会记住你的选择。来电或其他 App 占用音频时，通话会暂停而不是挂断（[#3422](https://github.com/BotHarness/DeepSeekBot/issues/3422)）。

- 在 Mac 或 Windows 桌面端通话时，最小化窗口、把窗口关到 Dock 或托盘、或切到别的应用，通话都会继续。窗口隐藏期间，如果允许了通知，会有一条通知提示你正在和 Bot 通话，点按即可回到聊天和通话栏。退出应用会结束通话，已经发到聊天里的句子会保留（[#3424](https://github.com/BotHarness/DeepSeekBot/issues/3424)）。

- 现在可以在 Sessions 面板中，从某个运行中 Assignment 的那一行单独停止它。Bot 会继续回复，其他 Assignment 也继续运行。停止不会触发新的 Orchestrator 回合；Bot 在下一轮会得知你停止了这个 Assignment，除非你要求，否则不会再次派发。被停止的 Assignment 保留历史，Bot 之后可以用新的 Assignment Request 让它继续。Agent 和脚本可以使用 `deepseekbot session-stop <bot> <session-id>`（[#3428](https://github.com/BotHarness/DeepSeekBot/issues/3428)）。

- 现在可以像停止 Assignment 一样，在 Sessions 面板中从 Orchestrator 那一行单独停止它。停止只打断当前这一轮；下一条消息或 Assignment 汇报会照常唤醒它。如果有正在运行的 Assignment，面板会先询问，并可一并停止。Bot Stop 一次停止 Bot 的所有运行中 Session；IM 的 `/stop` 现在执行它，Agent 使用 `deepseekbot bot-stop <bot>`。被 Human 停止的 Assignment（无论单独停止还是经由 Bot Stop）都可以用新的 Assignment Request 继续。停止通知会写明停止了什么，并且只出现在你发起停止的对话中。`deepseekbot channel-bot-stop` 已弃用，请改用 `bot-stop`（[#3429](https://github.com/BotHarness/DeepSeekBot/issues/3429)）。

- 在群聊中，Sessions 面板的「当前频道」视图顶部新增 **正在工作** 分组：每个 Orchestrator 正在运行的成员 Bot 都有一行，并可单独停止。停止某一行只会停止该 Bot 的 Orchestrator，停止通知发到这个群。没有成员 Orchestrator 运行时该分组会隐藏，群里的 Assignment 仍照常显示在下方（[#3431](https://github.com/BotHarness/DeepSeekBot/issues/3431)）。

- 通话可以使用 Soniox 流式语音转文字：你还在说话时 Host 就把声音送去识别，说完后文字更快出现在聊天里，通话界面也会实时显示听到的内容。用 `deepseekbot voice-provider-add soniox --kind asr --key-stdin` 添加，再用 `voice-asr-set` 绑定；`call-simulate` 会报告实时文字以及每句是否走了流式识别。只发送通话中说话的部分，录音从不保存（[#3436](https://github.com/BotHarness/DeepSeekBot/issues/3436)）。

- 在 iPhone 和 Android 上和 Bot 通话时，现在可以最小化通话页继续使用 App：打开其他聊天、发消息，通话不断。屏幕上会浮着一个悬浮球，显示 Bot 头像、表示通话状态的圆环（在听、在想、在说、静音或暂停）和通话时长；可以拖到屏幕两侧，点按回到通话页。Android 上按返回键现在是最小化，不再挂断（[#3468](https://github.com/BotHarness/DeepSeekBot/issues/3468)）。

- 手机通话时可以单独调 Bot 的说话音量，不影响正在播放的音乐：通话音频菜单里新增“说话音量”滑块，范围 0 到 200 %，在本机记住，iPhone 和 Android 都支持（[#3478](https://github.com/BotHarness/DeepSeekBot/issues/3478)）。

- `deepseekbot call-status` 现在会显示 Bot 通话的负载：Host 每 5 秒采样一次两个方向的每秒包数、kbps、丢包、往返时间和 CPU，并把同样的数据和整通电话的汇总写进日志，通话性能的改动可以拿前后数据对比（[#3481](https://github.com/BotHarness/DeepSeekBot/issues/3481)）。

- Bot 私聊里现在能看到每通电话从哪里开始、到哪里结束：接通时显示带开始时间的语音通话 bubble，挂断时显示带通话时长的 bubble，桌面端和移动端都有。两条之间的消息就是电话里说的话。Bot 也能看到这些记录：通话后你打的第一条消息会附上这通电话的信息和读取方法，所以说“上次电话里聊的事”时它能找到对应的消息（[#3483](https://github.com/BotHarness/DeepSeekBot/issues/3483)）。

- 通话可以共享 Human 看到的画面了：客户端从摄像头或屏幕发送关键帧，每句话发给 Bot 时附带一张由这句话期间的关键帧拼成的图片（单张，或按时间顺序标号的 2x2、3x3、4x4 宫格）。画面没有变化时只说明“与上一张一致”，不重复发图。`deepseekbot call-simulate --video` 或 `--screen` 可以把视频文件或一组帧图片放进模拟通话，并报告关键帧和宫格图的耗时（[#3492](https://github.com/BotHarness/DeepSeekBot/issues/3492)）。

- 共享摄像头或屏幕的通话中，Bot 可以用 `call_frame` 放大宫格里的某一格，看到该关键帧的原图，屏幕上的小字也能看清。原图只在 Host 内存中保留最近 64 格，通话结束即释放。`deepseekbot call-frame <message-id> <cell>` 返回同一张图（[#3493](https://github.com/BotHarness/DeepSeekBot/issues/3493)）。

- 通话中共享摄像头或屏幕而你没说话时，每 16 个关键帧会在 DM 里存成一条画面记录，不会唤醒 Bot；你下一句话会告诉 Bot 前面有哪些画面记录，Bot 可以按顺序回看电影或长演示。共享的画面总会保存，没有不保存画面的开关（[#3494](https://github.com/BotHarness/DeepSeekBot/issues/3494)）。

- 桌面和 Web 通话可以打开摄像头。通话栏下方会出现小的自拍预览，每发给 Bot 一个关键帧，预览边缘就闪一下。摄像头被禁用时通话照常进行，预览里会说明怎么开启（[#3495](https://github.com/BotHarness/DeepSeekBot/issues/3495)）。

- 桌面和 Web 通话可以共享整个屏幕或某个窗口。通话栏有屏幕按钮，预览里显示正在共享的窗口。共享被系统停止时，通话改为仅语音，DM 里也会注明，让 Bot 知道（[#3496](https://github.com/BotHarness/DeepSeekBot/issues/3496)）。

- iPhone 通话可以打开摄像头。自拍预览（带切换前后摄像头的按钮）会替换 Bot 的头像，并显示已发给 Bot 的关键帧数。App 切到后台时摄像头暂停，通话继续保持语音，DM 里会记录暂停和恢复（[#3497](https://github.com/BotHarness/DeepSeekBot/issues/3497)）。

- 如果 Bot 的模型不能读图片，通话不再让这一轮失败：Bot 会被告知对方正在共享摄像头或屏幕，但它用当前模型看不到，宫格图仍留在 DM 里供之后换模型时查看（[#3497](https://github.com/BotHarness/DeepSeekBot/issues/3497)）。

- Android 通话可以打开摄像头：带前后切换按钮的自拍预览、发给 Bot 的前后摄像头关键帧、关键帧计数、通话能在后台保持后的暂停与恢复（[#3423](https://github.com/BotHarness/DeepSeekBot/issues/3423)），以及 `.dev` 测试视频路径（[#3498](https://github.com/BotHarness/DeepSeekBot/issues/3498)）。

- 电脑现在可以告诉手机自上次查看以来哪些聊天有变化，聊天列表不必每次都完整下载。`deepseekbot channel-list-changes` 可以查看自某个游标以来有变化的聊天（[#3553](https://github.com/BotHarness/DeepSeekBot/issues/3553)）。

- Android 通话可选择手机或已连接耳机的麦克风，记住下次通话的耳机收音偏好，并在耳机断开后恢复手机路由；手机收音搭配耳机播放需要 Android 13 或更新版本，麦克风勾选状态以系统确认的录音设备为准（[#3632](https://github.com/BotHarness/DeepSeekBot/issues/3632)）。

- Android 12 及更新版本的通话新增原生音频输出菜单，可选择扬声器、手机听筒和可用的通话耳机，静音时也能切换（[#3632](https://github.com/BotHarness/DeepSeekBot/issues/3632)）。

- Android 13 及更新版本的通话可直接切换通话模式与媒体模式，无需重新拨号；媒体模式使用 Android 的媒体输出路径（[#3632](https://github.com/BotHarness/DeepSeekBot/issues/3632)）。

- 新增默认关闭、有容量上限的本地 Host 调度诊断，可关联消息转向交付、Memory 扫描、工作线程或直接命令完成及准入后的心跳处理，不记录消息或命令内容（[#3638](https://github.com/BotHarness/BotHarness/issues/3638)）。

- Web Bot 私聊新增 GenUI 文档候选：组合自包含 HTML、图表和关系图，通过 direct Tool 预览，由 Host 恢复已注册个人视图，并以普通消息续问或刷新；版本 1 比较报告保持可读。脚本资源硬隔离、性能、桌面及已安装原生端验收仍是未关闭的发布门槛（[#3685](https://github.com/BotHarness/DeepSeekBot/issues/3685)、[CLI 指南](docs/bot-cli.md#genui-documents-in-a-bot-dm)、[ADR-0301](docs/decisions/genui.md#adr-0301)）。

- GenUI 新增无边框色块默认样式、八色分类色板，以及采用固定版本 Pele 的离线 `genui_diagram` 创作工具。Agent 可将有界 Mermaid 编译为 SVG，预览完整 HTML 后通过既有消息 owner 显式发布；Web／桌面／原生发布与执行资源隔离仍分别验收（[#3691](https://github.com/BotHarness/DeepSeekBot/issues/3691)、[ADR-0302](docs/decisions/genui.md#adr-0302)）。

- 可以问 Bot 之前任意一通电话里的某个时刻：Bot 按通话标识和该通话内的时间（如 00:13 到 00:40，或第 5 分钟）读取，按时间顺序拿到你说的话、它的回复和摄像头/屏幕记录，多通电话互不串。`deepseekbot call-list` 列出 DM 里的通话，`deepseekbot call-read` 用同样方式读取一通（[#3693](https://github.com/BotHarness/DeepSeekBot/issues/3693)）。

- 手机 App 现在会在对话中显示 Bot 发送的富 GenUI 文档，与可读摘要并列，放在隔离的框中，并跟随 App 的主题和字号（[#3705](https://github.com/BotHarness/DeepSeekBot/issues/3705)）。

- 手机上的 GenUI 文档现在会通过与电脑相同的私有视图恢复并保存筛选、选择等已声明的视图状态；可以重置，其他设备先改动时也能处理冲突（[#3705](https://github.com/BotHarness/DeepSeekBot/issues/3705)）。

- 在手机上的 Bot 私聊中，“继续处理”和“刷新文档”会把你当前的视图作为普通消息发给 Bot，重试和送达状态与你发送的其他消息一致（[#3705](https://github.com/BotHarness/DeepSeekBot/issues/3705)）。

- 在手机上滚回 GenUI 文档时，它会保持上次测得的高度，重新加载期间周围的消息不再跳动（[#3705](https://github.com/BotHarness/DeepSeekBot/issues/3705)）。

- GenUI 文档中的按钮、筛选和选项现在在 iPhone 和 Safari 上也能响应；中文输入法只在确认上屏后才保存（[#3705](https://github.com/BotHarness/DeepSeekBot/issues/3705)）。

- 简单模式右侧栏可排序：按住频道子面板的整条 header 拖拽整块移动（点击仍是折叠/展开），拖拽中有插入线指示落点，也可在聚焦的 header 上按 Alt+上/下键移动。顺序在重启后保持，长列拖拽到边缘自动滚动，每次移动都有播报（[#3717](https://github.com/BotHarness/DeepSeekBot/issues/3717)）。

- 支持无外网的公司内网：私有连接检查会信任系统证书（包括设备管理安装的证书）；手机不信任证书时会显示明确提示，而不是笼统的连接失败（[#3799](https://github.com/BotHarness/DeepSeekBot/issues/3799)）。

- Docker 私有中继可以服务多台电脑：`setup.mjs add-host <名称>` 为每台电脑生成一次性认领密钥，各自拥有独立的手机准入，一台电脑释放或撤销不会影响其他电脑。原有单台部署照常工作。中继标准和一致性测试脚本已写成文档，供第三方中继使用（[#3798](https://github.com/BotHarness/DeepSeekBot/issues/3798)）。

- 支持自带代理或隧道：登记任意把加密手机通道转发到电脑的 HTTPS 地址（入站标准，附 nginx/Caddy/frp/ngrok 参考），配对前先做公网实测，可选局域网监听，并提供 `private-ingress-enable`/`-disable` CLI（[#3797](https://github.com/BotHarness/DeepSeekBot/issues/3797)）。

- 新增无需 Docker 的私有连接：电脑 Host 运行内置 cloudflared（Quick Tunnel 或自己的 Named Tunnel），只公开加密的手机通道，并在确认公网可达后才提供配对码；含 `private-tunnel-enable`/`private-tunnel-disable` CLI（[#3742](https://github.com/BotHarness/DeepSeekBot/issues/3742)）。

- 新增可选的 Docker 私有连接候选：安全首次认领、固定 Host 身份的手机配对、加密出站中继及对应 CLI。设置明确说明公网 HTTPS 前提，不依赖官方登录和中继。真机外网验收仍单独跟踪（[#3746](https://github.com/BotHarness/DeepSeekBot/issues/3746)）。

- 桌面 Bot 模式左侧控制栏在设置齿轮上方新增**搜索**按钮，打开与 Alt+K 相同的快速搜索（会话、消息和设置），提示框会显示当前快捷键（[#3770](https://github.com/BotHarness/DeepSeekBot/issues/3770)）。

- 新增可选的 Android 原生 Markdown 分块窗口，供受控 A/B 对照；默认继续使用 JavaScript 路径，原生候选需要重新构建应用（[#3926](https://github.com/BotHarness/DeepSeekBot/issues/3926)）。

- Android 上和 Bot 通话时，息屏或切到别的 App 通话都会继续：通知栏常驻一条通话通知，显示 Bot、通话时长、挂断和静音，点按回到通话页；其他 App 占用音频或来电时通话暂停，结束后自动恢复。开启“显示在其他应用的上层”后，离开 App 时通话悬浮球也会浮在其他应用之上（[#3423](https://github.com/BotHarness/DeepSeekBot/issues/3423)、[#3469](https://github.com/BotHarness/DeepSeekBot/issues/3469)）。

- 报告问题窗口可以直接截取窗口或标签页并标注后再打包：画框、画线，或遮住不想给别人看的内容。已添加的图片附件也能点“标注”，标注后的图片会替换原图（[#3904](https://github.com/BotHarness/DeepSeekBot/pull/3904)）。

- 在诊断日志窗口中可以直接报告问题：写下描述，粘贴、拖入或选择截图和文件（总计 25 MB 以内），Tobs 会把它们和已脱敏的诊断日志、版本信息打包成一个 ZIP。点“去 GitHub 提交”会下载 ZIP 并打开预填好的 Issue，把 ZIP 拖进去即可，不保存任何 GitHub token。`deepseekbot bug-report --out report.zip` 在 CLI 中生成同样的 ZIP，Host 未运行时也可用（[#3878](https://github.com/BotHarness/DeepSeekBot/pull/3878)）。

- 电脑现在会记录聊天消息的每一次变化，包括编辑、清除、送达状态、表情回应和名称，之后手机和其他客户端只需获取上次打开以来变化的部分。`deepseekbot channel-changes` 可以查看某个聊天自某个游标以来的变化（[#3510](https://github.com/BotHarness/DeepSeekBot/issues/3510)）。

- 桌面端和 Web 的消息输入框支持语音输入了。设置好语音识别（ASR）服务后，空输入框会提示「按住说话」：在输入框上按住说话，松手结束，移出输入框后松手也一样；也可以点发送按钮旁新增的麦克风开始，再点麦克风或输入框结束。录音时麦克风有波纹，输入框边框和阴影变成主题色。说话时文字实时插入到光标位置，已有文字的草稿也可以继续说（Soniox 流式转写，或本地 SenseVoice 按停顿逐段转写），结束后留在输入框，可以修改后再发送。DM 里用该 Bot 的 ASR，其他聊天用 Host 的默认 ASR 服务。音频不会被保存。`deepseekbot voice-dictate` 可以用 WAV 文件跑同一条链路（[#3467](https://github.com/BotHarness/DeepSeekBot/issues/3467)）。

- 设置 › 语音分成「语音合成（TTS）」和「语音识别（ASR）」两部分，每部分顶部有全局默认。Bot 默认跟随全局设置，也可以在自己的语音面板里换成别的服务或音色。所以只要设一个默认 ASR，所有 Bot 都能语音输入；设一个默认 TTS，所有 Bot 都能发语音消息和通话。每种类型添加的第一个服务会自动成为默认。「模型」改成该服务已知模型的下拉选择，并带「自定义…」；名称可以不填，Host 会用服务名，重名时自动编号。`deepseekbot voice-defaults` 和 `voice-default-set` 在命令行做同样的事（[#3471](https://github.com/BotHarness/DeepSeekBot/pull/3471)）。

- 设置 › 语音新增「麦克风测试」：实时音量条会显示你的声音是否算作说话，可以用滑块调说话阈值，也能恢复默认。这个阈值影响按停顿分段的语音输入和通话里的说话检测；Soniox 实时转写自己判断断句。`deepseekbot voice-vad-set` 可以设置同一个值。语音输入时，麦克风按钮的波纹会跟着音量变化；在结束语音输入之前，不能添加文件、粘贴或插入提及，以免被转写内容覆盖（[#3471](https://github.com/BotHarness/DeepSeekBot/pull/3471)）。

- 「麦克风测试」里可以选择这个浏览器使用哪个麦克风，第一项是「系统默认」。语音输入、麦克风测试和桌面端/Web 通话都会用它；选中的麦克风被拔掉时会自动改用系统默认并提示（[#3471](https://github.com/BotHarness/DeepSeekBot/pull/3471)）。

- 运行 `deepseekbot doctor`（界面打不开时用 `npx -y @botharness/tobs doctor`）即可得到一份健康报告：版本、Host、插件、最近一次更新和最近 24 小时的错误，并附带给 Codex、Claude Code 等编码 agent 的排查指引。Host 未运行时直接读取本地诊断日志，`diagnostic-logs --offline` 也一样。你报告问题时，托布会先运行它（[#3870](https://github.com/BotHarness/DeepSeekBot/pull/3870)）。

- Bot 可以在你的 Mac 或 Windows 电脑上部署免费、离线的语音服务了：让它配一个本地语音，它会按新的 `setting-up-local-voice` skill 安装 SenseVoice（语音转文字）和 Kokoro（中英文语音合成），在你批准后登记为 Bot 的“本地语音服务”语音和语音识别（用于通话）。服务由你自己启动和停止；服务没开时，语音消息和 Provider 测试会直接说明。`deepseekbot voice-local-kit` 会写出服务脚本，Tob 现在也能运行 `voice-providers`、`voice-provider-add`、`voice-provider-test`、`voice-set` 和 `voice-asr-set`（[#3404](https://github.com/BotHarness/DeepSeekBot/issues/3404)）。

- 在 iPhone 和 Android 上，聊天顶栏会在 Bot 的活动状态后显示正在运行的 Session 数量；Bot 和群聊资料页的工作标签顶部新增**正在运行**：每个运行中的 Orchestrator 或 Assignment 都有停止按钮，每个 Bot 还有全部停止。点一下就停止，结束前显示“正在停止…”（[#3432](https://github.com/BotHarness/DeepSeekBot/issues/3432)）。

- 手机的通知设置新增“送达方式”，可为每台电脑选择：推送、仅 App 内或关闭。仅 App 内不再推送到这台手机，但角标照常更新，只在打开 App 时显示横幅。CLI 用 `deepseekbot device-notifications --delivery push|in-app` 设置（[#3885](https://github.com/BotHarness/DeepSeekBot/pull/3885)）。

- （[#3350](https://github.com/BotHarness/DeepSeekBot/pull/3350)）Lark 配对申请（聊天配对和 `/pair` 管理配对）现在会出现在 Activity Center 的「需要你」中，可直接选择角色或能力后批准或拒绝。Lark 指南新增已验证的新用户上手流程，包括针对单个人的权限限制。

- 手机的存储空间页面会显示当前电脑的聊天记录在手机上占用多少空间，并可以清除；清除前会确认电脑上的内容不受影响。撤销或取消配对时，手机上保存的聊天记录也会一并删除（[#3557](https://github.com/BotHarness/DeepSeekBot/issues/3557)）。

- 在 iPhone 上，iOS 给 app 后台时间时，app 会从每台已配对的电脑把已保存的聊天同步到最新。你不在时有变化的聊天，之后打开就不用等电脑。每个聊天最多读取两页；低电量模式下，或电量低且未充电时，会跳过这次同步。手机上保存的配对信息现在在开机后首次解锁之后即可读取，因此锁屏时也能同步；已有的配对会在下次解锁状态下打开 app 时切换过来（[#3581](https://github.com/BotHarness/DeepSeekBot/issues/3581)）。

- 手机上的消息搜索现在也会搜索已保存在手机上的聊天，支持中文和英文。已保存的结果会立即显示，没有连上电脑时也能搜索。电脑返回结果后会合并显示，不会重复。在电脑上删除或清除内容的消息也会从手机搜索中移除（[#3556](https://github.com/BotHarness/DeepSeekBot/issues/3556)）。

- 手机的「设置 › 存储空间」会显示这台手机从当前电脑保存了多少内容，可以删除 30 天、90 天、180 天或 1 年未打开的媒体，并默认自动删除 30 天未打开的媒体（关闭后全部保留）。清除已保存的媒体现在只影响当前电脑。电脑上的内容不会被删除（[#3513](https://github.com/BotHarness/DeepSeekBot/issues/3513)）。

- 设置中新增「发送后跳到最新」开关，默认关闭；翻看之前的消息时发送，会停留在当前位置（[#3933](https://github.com/BotHarness/DeepSeekBot/pull/3933)）。

- 在 Tobs 里更新 Tobs 本身或 BotHarness 插件时，现在能看到实时进度：更新提醒、Bot 设置 › 关于和 Bot 设置 › 插件共用同一个面板，显示进行到哪一步、执行的每条包管理命令及其输出和退出码，失败时显示原因。点 **终止** 可以停止正在进行的安装，并恢复原来的版本。同样的信息也可以用 `deepseekbot update-status` 和 `deepseekbot update-cancel` 查看和操作。([#3845](https://github.com/BotHarness/DeepSeekBot/pull/3845))

- Bot 可以发语音消息了：在设置 › 语音中添加 TTS 语音服务（Fish Audio、ElevenLabs、OpenAI，或任何兼容 OpenAI 的端点，例如本地 Kokoro），在每个 Bot 的语音设置里选择音色并试听；Bot 用 `voice: true` 回复时，桌面端和 iOS 会在文字上方显示可播放的语音条。代码、文件路径、链接和表格不会逐字朗读，文字始终保留，语音生成失败时会说明原因。同样的操作也可以用 `deepseekbot voice-provider-add`、`voice-provider-test`、`voice-set` 和 `voice-synthesize` 完成（[#3399](https://github.com/BotHarness/DeepSeekBot/issues/3399)）。

- 手机可直接连接同一 Tobs Connect 账号下的 Host，无需人工批准设备或核对指纹；未登录和私有配对仍需设备批准（[#2734](https://github.com/BotHarness/DeepSeekBot/issues/2734)）。

- Connect 开启账密认证后，iOS 和 Android 版 Tobs 支持邮箱密码登录、注册与邮箱验证，以及密码重置，并保留邮箱验证码、Apple 和 Google 登录（[#4017](https://github.com/BotHarness/DeepSeekBot/issues/4017)）。

- 手机连接到 Tobs 版本较旧的电脑，或电脑建议使用新版 App 时，聊天列表会显示一条更新建议。它不会阻止任何操作，点「知道了」即可关闭。电脑的连接详情里也会显示两边的版本号（[#4004](https://github.com/BotHarness/DeepSeekBot/pull/4004)）。

### Fixed

- Discord 受检接收器将自身原生托管角色的提及识别为对已绑定 PersonaBot 的请求；无关角色和 everyone/here 不触发直接提及，角色归属按当前服务器与 Bot 成员核验（[#1615](https://github.com/BotHarness/DeepSeekBot/issues/1615)）。

- 延迟到达的滚动事件不再覆盖聊天列表最新测得的尺寸，让跟随增长中会话时使用当前末尾位置（[#2477](https://github.com/BotHarness/DeepSeekBot/issues/2477)）。

- Android 点击通知进入会话时优先定位目标消息，实时内容布局更新后重新定位，避免旧阅读位置覆盖跳转；实时布局中的目标出现或用户开始滚动后恢复位置保留（[#2798](https://github.com/BotHarness/DeepSeekBot/issues/2798)）。

- 修复手机启动时导航状态加载导致通知目标被忽略的问题，同时保留用户随后主动切换页面或工作区的优先权（[#2798](https://github.com/BotHarness/BotHarness/issues/2798)）。

- 修复了长 Bot 会话里自动压缩每一步都触发、每次只释放几千 tokens 的问题：现在一次压缩到目标水位；当压缩无法降到阈值以下时，Host 会跳过并记录原因，不再反复重压上一次的摘要（[#2971](https://github.com/BotHarness/DeepSeekBot/issues/2971)）。

- 系统字体变化时及时启动 Android 页面清理，减少与重建页面的重叠（[#3001](https://github.com/BotHarness/DeepSeekBot/issues/3001)）。

- 即使 Bot 之后发了成千上万条通知，频道列表也只用一次索引查找就能拿到每个频道的最新消息；Bot 列表不再为了找出每个 Bot 的最近活动而读取全部消息；提醒汇总不再为了找出需要修复的收件项而扫描全部收件记录；启动时恢复限时提问卡片也不再扫描全部消息（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 判断待处理的提问、工具审批、自动拒绝、私密输入和工作区授权请求是否已经处理时，现在改为按索引查找，不再为每张卡片读取整个频道的历史；DM 里的 Bot 活动图只读取所选几周的收件记录，不再读取这个 Bot 收到过的全部记录（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 未读角标和提醒状态不再随会话变长而变慢：现在只读取每个频道已读位置之后的消息，模型用量更新也不再触发提醒汇总重算。查找会话的子会话、查找某条请求对应的 Bot 回复，也不再逐行扫描全表（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 活动条目的摘要最多 280 字，不再带整条消息，长篇 Bot 回复不会再让活动、通知和收件箱每次加载的数据随长度增长。搜索仍按完整消息匹配，打开条目时仍显示全文（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Bot 回复时，桌面客户端少做了大量重复工作。流式回复的每个 token 现在只发送新增的文字，不再重发整段内容；会话也不再在每一帧流式更新时重建消息分组、图库和时间线缓存。活动中心会等更新稍停后再重新加载，未读状态的请求不再重叠，内容没变的状态更新不再导致侧栏和活动中心重新渲染，配对请求的检查也只运行一份，不再每个显示位置各跑一份（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Bot 运行一个回合时，Host 不再每写一次数据库就重算一次提醒、通知一次所有客户端。提醒更新和变更信号现在会在很短的时间窗口内合并，并设有等待上限，不会被长时间压住；共享的 Bot 活动快照每次变化只生成一次，供所有连接的客户端共用，不再每个客户端各生成一次。持续活动时，推送和 Live Activity 的更新最多延后 2 秒（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 应用加载完成后，桌面窗口的启动诊断每帧最多检查一次，Bot 流式回复时不再在每次页面更新都额外强制一次样式和布局计算（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 会话变长后 Host 不再随之变慢：发送消息、按 id 查找消息、读取一页、断线重连后补齐消息，以及检查权限请求是否已被回应，现在都只读取需要的消息，不再读取整段会话历史（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Bot 在一轮对话中查看 Inbox 时，不再扫描它的全部收件历史；用量统计也不再在每个会话事件上遍历该会话的所有模型请求（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 收件箱的「回复」列表现在只读取 Bot 回复你或提及你的消息，「未读」列表只读取未读消息，不再遍历全部历史消息；桌面通知在每次未读变化时都会重新加载这两个列表。今日频道活动只读取当天的消息；已连接应用的发帖限额、报告回执和引用消息都改为按索引查找，不再读取 Bot 的全部发送记录或消息历史（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 手机上 Bot 流式回复时，不再在每一帧都重建整个消息列表；只有回复开始或结束时，列表才会变化（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Bot 工作时，手机 App 的重复渲染更少了。某个 Bot 的状态变化不再导致所有 Bot 和群聊条目被重建，也不再让当前会话里所有可见消息重新渲染；没有任何变化的更新不再通知各个页面；收件箱还在加载时，活动计数也不再重复读取（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 桌面端在后台时，通知改为跟随实时提醒更新，不再每 15 秒重新读取三个活动列表；手机 App 检查已配对的 Host 是否可达时，改用一个很小的 ping，不再每 20 秒下载整份 Bot 列表。不支持 ping 的 Host 会自动沿用原来的检查方式。CLI 新增 `deepseekbot host-ping`（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Assignment 运行中的进展不再让所有打开的客户端重新加载整个 Bot 和会话列表。只有首页 Bot 活动需要显示的新 Assignment 汇报才会刷新列表；运行中 Assignment 的状态变化和心跳不再触发刷新（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Bot 每回复一条消息，不再让所有打开的客户端重新加载整个 Bot 和会话列表。回复本身的预览已经会更新列表，现在只有在网速慢、Bot 回复被合并到后续消息时，才会整体重新加载。手机端收件箱在连续收到新消息和 Bot 状态变化时只重新加载一次，而不是每次更新都加载（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 桌面客户端的重新渲染更少了：会话视图、侧栏、活动菜单和引导页面现在只在自己显示的数据变化时才更新，不再随每一次状态写入（例如流式回复）重新渲染。Host 启动时也改为通过索引查找未回复的私密输入请求，不再逐个读取所有 Bot 私聊的历史；侧栏在已有实时更新的情况下，也不再每 10 秒重复读取一次提醒状态（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 未读数最多显示 99+。未读积压很多时，未读角标、各会话未读数和提醒状态不再变慢：Host 数到 100 就停，回复你的消息也改为通过索引查找。读屏标签和手机端会话描述同样显示 99+，不再读出被截断的数字（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Bot 模式下只在移动菜单打开时才测量工作区各列位置，Bot 流式回复时侧栏每次更新不再强制一次布局计算（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 修复 IM 应用创建和绑定下拉中仍出现已删除或暂停 Bot 的问题；选中的 Bot 被删除后，须重新选择存活 Bot 才能提交（[#3220](https://github.com/BotHarness/DeepSeekBot/issues/3220)）。

- 修复通知设置把注册超时和网络错误误报为应用版本不支持通知的问题，改为提示检查网络后重启应用；此改动不改变通知送达行为（[#3223](https://github.com/BotHarness/BotHarness/issues/3223)）。

- 已保存通知偏好时，一个无法连接的配对 Host 不再拖延其他 Host 的推送注册或新通知选项的本地保存。每个 Host 仍须先成功接收最新保存的偏好再注册；首次从旧版 Host 迁移偏好的规则保持不变（[#3223](https://github.com/BotHarness/BotHarness/issues/3223)）。

- 修复旧通知令牌的延迟失败结果误删手机新注册、通知偏好和已通知记录的问题，后续消息继续使用替换后的令牌（[#3223](https://github.com/BotHarness/BotHarness/issues/3223)）。

- 修复 Android 读取设备推送 token 后反复触发通知注册的问题。token 更新时直接使用事件提供的 token，并防止旧注册覆盖新 token（[#3223](https://github.com/BotHarness/DeepSeekBot/issues/3223)）。

- 修复频繁列表更新反复重启引用校验、导致恢复的草稿持续锁定的问题；校验完成时使用最新列表，不再因列表更新重发请求（[#3224](https://github.com/BotHarness/DeepSeekBot/issues/3224)）。

- Android 听写请求连续识别，在识别下一句时保留已完成的语句，并接收支持该模式的识别服务在松手后返回的最终结果（[#3233](https://github.com/BotHarness/BotHarness/issues/3233)、[#3217](https://github.com/BotHarness/BotHarness/issues/3217)）。

- Android 输入栏会在语音识别结束或无法启动时清除输入区长按录音提示，保留草稿供手动发送；松手停止录音，上滑不会锁定录音（[#3233](https://github.com/BotHarness/BotHarness/issues/3233)）。

- 聊天停留在底部时，发送消息和收到完整 Bot 回复也会平滑跟随，同时保留历史阅读位置并遵循减少动态效果设置（[#3256](https://github.com/BotHarness/DeepSeekBot/issues/3256)）。

- 聊天不再等待读取本地历史缓存才开始连接，晚到的缓存也不会覆盖已收到的实时结果（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 加载更早聊天记录时，以消息作为阅读位置锚点，避免首行时间分隔符变化导致位置跳变（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 重新打开聊天后可继续加载历史，无需等待旧请求结束；旧请求返回也不会打断当前的加载状态（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- Android 聊天加载历史失败并恢复连接后保留阅读位置，重试按钮保持在标题栏下方可见（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- Android 打开聊天时保留首次定位的最后一条滚动事件，避免消息已经到达后仍停留在加载骨架屏（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 修复 Android 系统配置变化后，旧页面卸载导致无法打开聊天的问题（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- Android 聊天提示显示在输入框上方，连接状态变化不再将整个消息列表向下推，仍可点击重试（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 聊天恢复连接时，避免旧滚动事件覆盖新布局尺寸，导致最新消息落到输入框下方（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 聊天点击回到最新、拖动接近底部后松手和新消息到达时，均遵循系统的减少动画设置（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 长会话往上加载更早消息时，不再把已加载的全部历史重新挂载一帧。重新分组后的历史改用已测量过的消息高度来估算，每加载一页只挂载新的一页和屏幕附近的内容，不再随已加载的消息数增长（[#3277](https://github.com/BotHarness/DeepSeekBot/issues/3277)）。

- 修复了目标文件的上级文件夹尚不存在时，原生 `write` 和 `edit` 报错“BotHarness Session file path cannot be resolved”的问题；Bot 现在可以在授权工作区内直接写入新的多级路径文件，缺失的文件夹会自动创建（[#3289](https://github.com/BotHarness/DeepSeekBot/issues/3289)）。

- Windows 上从 Bot 市场导入 Bot 不会再因 `tobs-install-review` 临时目录报 `EPERM` 而失败。审查用的克隆里只读的 Git 文件会先去掉只读再删除；即使 Windows 仍占着临时目录，也不会让导入失败（[#3343](https://github.com/BotHarness/DeepSeekBot/pull/3343)）。

- 修复了串行模型或网关返回「Concurrency limit exceeded, please retry later」时 Bot 本轮几秒内就失败的问题：Bot 请求现会对这类拒绝退避重试，最长等待 300 秒，与 DSH 直连的等待时长一致，同时被唤醒的多个 Bot 会依次完成而不是直接失败（[#3300](https://github.com/BotHarness/DeepSeekBot/issues/3300)）。

- 在群聊中引用 Bot 的消息时，桌面端和移动端输入框开头会自动插入 `@Bot`，即使群设置为「仅被 @ 时唤醒」，被引用的 Bot 也会被唤醒（[#3309](https://github.com/BotHarness/DeepSeekBot/issues/3309)）。

- DeepSeekBot 自己发起的 Bot 回合（用户消息、定时或 Assignment 唤醒）不再因为当前会话判定等次要检查在回合中途不一致而报错「Native Orchestrator input is unavailable」，不一致会改为记录在诊断日志中（[#3315](https://github.com/BotHarness/DeepSeekBot/issues/3315)）。

- 在 iPhone 的「活动」里，审批卡片和提问卡片的下半部分不会再被截断，「允许」按钮和选项按钮都能完整显示（[#3321](https://github.com/BotHarness/DeepSeekBot/issues/3321)）。

- 在 iPhone 上，在另一台设备处理完最后一条待办后，不会再把 DeepSeekBot 的所有通知（包括回复）一起清掉。角标归零改为由手机自己设置，而不是由推送设置（[#3321](https://github.com/BotHarness/DeepSeekBot/issues/3321)）。

- iPhone 上，在其他设备处理过的通知（例如在桌面端回复、批准或已读的请求和回复）现在即使 App 在后台，也会从锁屏和通知中心消失，App 角标也会同步更新。电脑会发一条静默推送，告诉手机哪些条目已经处理。因为新增了后台通知能力，已安装的开发版需要重新构建（[#3321](https://github.com/BotHarness/DeepSeekBot/issues/3321)）。

- 移动端从「活动」点开回复或 @提及时，现在会直接打开对应聊天并定位到该消息、标记为已读；点开「处理中断」条目会将其清除（可在「已清除」中恢复）。查看之后，活动里的未读和角标都会消失（[#3322](https://github.com/BotHarness/DeepSeekBot/issues/3322)）。

- 当 PATH 上的 `tailscale` 是一个以子进程方式启动真实程序的 shell 包装脚本时（部分 macOS 安装如此），Host 关闭或插件重载不再卡住：tailnet 监听进程改为在独立进程组中运行，停止时会一并结束真实的 Tailscale 进程，释放时也不再等待残留进程占用的管道（[#3329](https://github.com/BotHarness/DeepSeekBot/pull/3329)）。

- 修复移动端回到前台后，旧连接静默失效却未触发关闭事件，导致 Host 实时更新无法恢复的问题。恢复时重新建立订阅，并等待在途请求完成或超时，不重复发送请求（[#3336](https://github.com/BotHarness/BotHarness/issues/3336)）。

- 修复图片查看器双指缩放在手势运行环境中触发 `MAX_SCALE` 引用错误的问题；默认缩放范围改为在 worklet 函数体内读取，双击缩放和显式画布范围保持不变（[#3337](https://github.com/BotHarness/BotHarness/issues/3337)）。

- 从 IM 会话（QQ、微信、飞书等）里让 PersonaBot 使用 API key 等私密信息时，Owner 现在可以通过输入卡配置，Bot 拿到的是私密引用并能用它调用服务，看不到明文。此前没有设置 `privateInputWebUrl` 的 Host 会直接拒绝打开输入卡，Owner 无处填写，只能把 key 明文发在聊天里。现在卡片会在该 Bot 的 Chat 中打开，IM 会话收到去那里填写的提示。从群组账号设置里发起的替换卡片也能正常提交新值了。`secret_http` 连不上 API 时，Bot 现在能看到具体原因（超时、域名解析失败、连接被拒、证书不被接受），不再只是一个看不出原因的失败；遇到重定向时返回状态码和跳转地址，而不是报错。提交卡片，以及 `protected_cli`、`secret_cli`、`secret_mcp_connect` 失败时也会给出具体原因：Host 没收到提交时卡片上会显示原因代码，凭据存储读取失败也不再被当成账号已被移除。私密输入的每一步和每次失败都会写入诊断日志（不含私密值），可以随问题反馈一起导出（[#3340](https://github.com/BotHarness/DeepSeekBot/issues/3340)）。

- 从市场安装 Bot 不再报「args fields do not match the descriptor: unexpected 'source'」；宿主的安装接口现在接受安装来源字段（[#3342](https://github.com/BotHarness/DeepSeekBot/issues/3342)）。

- Bot 流式回复时在会话里往上滚，现在会停在你滚到的位置，不会每来一段新文字就被拉回底部（[#3352](https://github.com/BotHarness/DeepSeekBot/issues/3352)）。

- 离开移动端聊天列表时取消尚未发出的消息搜索，并忽略已失效搜索的返回结果（[#3356](https://github.com/BotHarness/DeepSeekBot/issues/3356)）。

- 为 Android 应用内提醒增加独立开关及可保存的插入式、顶部浮层样式，并修正插入式提醒下方的安全区归属；系统通知设置保持独立（[#3357](https://github.com/BotHarness/DeepSeekBot/issues/3357)）。

- 两种应用内提醒样式均显示来源 Channel 头像或 Bot 头像，未设置头像时沿用会话的默认标识（[#3357](https://github.com/BotHarness/DeepSeekBot/issues/3357)）。

- 插入式提醒或跳转提示已占用顶部安全区时，避免 Android 原生标题栏重复留白；提示消失后恢复正常间距（[#3357](https://github.com/BotHarness/DeepSeekBot/issues/3357)）。

- 两种应用内提醒均使用一行标题和两行简短预览，点击预览直接进入来源会话，不展开完整消息（[#3357](https://github.com/BotHarness/DeepSeekBot/issues/3357)）。

- 应用内通知默认使用顶部浮层，保留已保存的样式；移除打开与关闭按钮，点击进入对应聊天，左滑、右滑或上滑移除通知（[#3357](https://github.com/BotHarness/DeepSeekBot/issues/3357)）。

- Android 保持连接现在分别遵守各 Host 的提醒开关；停止后台模式仍保留前台聊天，凭据失效只清理对应 Host 的提醒，不再因前后台切换重启失效连接（[#3358](https://github.com/BotHarness/DeepSeekBot/issues/3358)）。

- 移动端在 Bot 活动内容不变时不再重复更新，同时继续及时更新独立的运行中 Bot 计数（[#3359](https://github.com/BotHarness/DeepSeekBot/issues/3359)）。

- 从系统设置返回应用时，云推送设置重新读取通知权限；恢复允许后重新注册，恢复期间显示正在检查，不再保留旧的拒绝状态。权限未变且注册正常时不重复注册（[#3361](https://github.com/BotHarness/DeepSeekBot/issues/3361)）。

- 停止现在会真正停下 Bot：同时停止它正在工作的 Assignment，在 Human 再次给它发消息（或 Host 重启）之前，它不会被任何自动唤醒（其他 Bot 的消息、群摘要、汇报、定时任务、重试）。Bot 的自动运行连续三次因非临时性错误失败时会停下，不再重试（[#3387](https://github.com/BotHarness/DeepSeekBot/issues/3387)）。

- 修复回复的上游消息已清除时，解散群或清理内容失败的问题；启动时可重放此前已接受的清理记录，并保留阻止已删除内容复活的保护（[#3446](https://github.com/BotHarness/DeepSeekBot/issues/3446)）。

- 设置 › 语音中，服务名称与服务类型相同时（例如「Soniox (streaming) · Soniox (streaming)」），该行不再重复显示名称（[#3471](https://github.com/BotHarness/DeepSeekBot/pull/3471)）。

- 原生后台子任务唤醒空闲事项时恢复其获授权的执行，让事项能向统筹会话报告结果；已停止、已归档、授权已撤销及空闲时的直接工具调用仍被拒绝（[#3477](https://github.com/BotHarness/DeepSeekBot/issues/3477)）。

- Bot 通话的音频链路短暂断开时不再立刻结束：电脑现在会等链路恢复 15 秒（原来是 5 秒；手机心跳中断 8 秒仍会结束通话），`call-status` 也会在 `perf.disconnects` 里统计断开次数（[#3481](https://github.com/BotHarness/DeepSeekBot/issues/3481)）。

- 手机 Connect 电脑列表改用 relay 读取的实时隧道状态，休眠或关闭的电脑会显示为离线，不会再点了之后配对失败。relay 读不到实时状态时，会退回按是否注册过隧道来判断（[#3486](https://github.com/BotHarness/DeepSeekBot/pull/3486)）。

- 手机配对在 iOS 弹出本地网络权限框后会自动再试一次局域网，允许后不再需要手动重试。Connect 连不上电脑时会区分没有隧道、超时和电脑返回服务器错误；从 Tobs 账号添加电脑和旧版 Tailscale 链接失败时也会显示错误代码。iOS 版本号改为上报真实版本，不再是 0.0.1（[#3486](https://github.com/BotHarness/DeepSeekBot/pull/3486)）。

- 手机配对失败时会说明真实原因：Connect 或 Tailscale 的网络故障不再显示为指纹不匹配，局域网连接失败后会继续尝试下一条路径，iOS 关闭本地网络权限时会直接提示，电脑更换安全密钥或旧版 Tobs 无法开始配对时也有各自的提示，每次失败都会显示简短错误代码并提供「复制错误详情」按钮方便反馈，本地网络权限被拒时还会提供「打开设置」按钮（[#3486](https://github.com/BotHarness/DeepSeekBot/pull/3486)）。

- 开发启动器在确认准备进程退出且没有残留子进程后移除其记录，避免这些进程 ID 后来被复用时误阻止同一开发 Profile 启动（[#3519](https://github.com/BotHarness/DeepSeekBot/issues/3519)）。

- 修复了 iOS App 大约每 2 秒就向每台已配对 Host 重新注册推送、重发通知偏好的问题。原因是获取推送 token 时，系统把同一个 token 当作“已变化”上报，从而触发下一轮注册。现在只有 token 真正变化时才会重新注册，省电，也减轻 Host 负担（[#3524](https://github.com/BotHarness/DeepSeekBot/issues/3524)）。

- 群聊邀请列表不再显示受保护的托布，并提示在私聊中联系，避免提交必定失败的邀请；同名的普通 Bot 仍可邀请（[#3537](https://github.com/BotHarness/BotHarness/issues/3537)）。

- 手机不再在每次重连、回到前台、线路变化或重试另一台 Host 时，向所有已配对 Host 重发通知偏好（通话中约每 21 秒一次）。现在只向还没有这份偏好的 Host 发送。Host 日志中的 `push phase=sent` 行也会记录请求或回复创建后多久才发出推送（`ageMs`），便于判断迟到的横幅是延迟在 Host 还是之后的环节（[#3544](https://github.com/BotHarness/DeepSeekBot/issues/3544)）。

- 修复同一 Bot 重复授权同一目录时产生多条冲突的活跃授权；升级保留最近创建的活跃授权并撤销旧重复记录，不合并旧记录的写权限（[#3562](https://github.com/BotHarness/DeepSeekBot/issues/3562)）。

- 修复凭证守卫误拒绝 Shell 纯文本输出 DSH 家目录路径的问题；凭证文件访问与父目录枚举仍受限制（[#3564](https://github.com/BotHarness/DeepSeekBot/issues/3564)）。

- 修复 Host 端口变化后启用 Tailscale 先删除旧规则的问题：现在原位更新自有 HTTPS 地址，更新被拒绝时保留旧规则；连接设置和 CLI 会提示未响应的旧地址，不删除其他服务的规则（[#3565](https://github.com/BotHarness/DeepSeekBot/issues/3565)、[#3566](https://github.com/BotHarness/DeepSeekBot/issues/3566)）。

- Windows 上的 Tailscale 命令不再创建控制台窗口，避免启动阻塞导致运行中的服务被误报为已停止（[#3565](https://github.com/BotHarness/DeepSeekBot/issues/3565)）。

- Connect 账号诊断可区分中继与登录服务的网络失败、HTTP 拒绝和无效响应，不记录凭证或响应正文（[#3567](https://github.com/BotHarness/BotHarness/issues/3567)）。

- Connect 登录会在原授权期限内重试临时服务故障，区分本机凭证不可用和服务故障；需要重新登录时给出明确指引，不再错误承诺自动恢复（[#3567](https://github.com/BotHarness/BotHarness/issues/3567)）。

- 修复频道分组创建、重命名和删除：等待 Host 确认，失败保留输入供重试，防止重复提交；创建后的移动失败会保留新分组（[#3570](https://github.com/BotHarness/DeepSeekBot/issues/3570)）。

- 桌面缩放设置现在会拒绝安装与所选 DSH 桌面版本不匹配的主题，避免旧主题替换新版图标资源；升级 DSH 后仍可禁用已有覆盖以恢复原生主题（[#3584](https://github.com/BotHarness/BotHarness/issues/3584)）。

- iPhone 上局域网配对在电脑响应前失败时，App 会向 iOS 确认本地网络权限是否被关闭。如果被关闭，会显示本地网络的提示和「打开设置」按钮，不再只显示笼统的「连不上你的电脑」（[#3587](https://github.com/BotHarness/DeepSeekBot/pull/3587)）。

- iPhone 上通过局域网连接电脑时，不会再在连接刚建立就失败。之前即使已开启本地网络权限，配对也会显示「连不上你的电脑」，已配对的电脑也会加载不出聊天（[#3587](https://github.com/BotHarness/DeepSeekBot/pull/3587)）。

- 修复 Android 长按输入框听写被原生编辑手势或重复麦克风权限请求中断的问题；松手停止录音，文字仍需确认后手动发送（[#3592](https://github.com/BotHarness/DeepSeekBot/issues/3592)）。

- 扫描只含局域网地址的配对码时，现在会打开 Wi-Fi 配对页，不再显示「使用 Tailscale」（[#3596](https://github.com/BotHarness/DeepSeekBot/pull/3596)）。

- 冷启动时如果第一次连接失败、随后的自动快速重试成功，聊天列表不会再闪一下「聊天未能刷新」（[#3596](https://github.com/BotHarness/DeepSeekBot/pull/3596)）。

- 修复手机将缺少可选增量聊天列表接口的旧 Host 误判为离线的问题；此时读取完整聊天列表，保持正常连接（[#3600](https://github.com/BotHarness/DeepSeekBot/issues/3600)）。

- 修复 Android 聊天顶栏的通话图标不可见的问题（[#3619](https://github.com/BotHarness/DeepSeekBot/issues/3619)）。

- 修复连续聊天消息遮挡表情回应的问题，让回应完整显示并可点击（[#3620](https://github.com/BotHarness/DeepSeekBot/issues/3620)）。

- iOS 聊天顶部栏在大字号下完整容纳名称和状态，并让返回、身份、通话和资料按钮的玻璃背景保持等高（[#3621](https://github.com/BotHarness/DeepSeekBot/issues/3621)）。

- 手机通话为恢复电脑连接和启动语音连接留出时间，避免从麦克风设置返回后过早超时（[#3624](https://github.com/BotHarness/DeepSeekBot/issues/3624)）。

- Soniox 连接异常中断后，在原有识别时限内重试当前一句，音频不写入磁盘；未完成确认的识别结果不会被当作完整句子发送（[#3631](https://github.com/BotHarness/DeepSeekBot/issues/3631)）。

- 删除 Bot 时会原子清理其所有群成员和群主引用；失效成员在读取群资料时隐藏，历史残留会在 Host 重启时修复，也可直接移出，不再要求 Bot 本体仍存在（[#3635](https://github.com/BotHarness/DeepSeekBot/issues/3635)）。

- 为 DSH 0.2.2-rc.1 增加匹配的桌面缩放主题，保留其原生图标和外观资源，同时继续提供 0.2.1-rc.2 主题；设置命令会选择对应版本，并支持升级后切换或禁用已有覆盖（[#3639](https://github.com/BotHarness/BotHarness/issues/3639)）。

- iOS 开发重载会丢弃目标原生对象已销毁的排队渲染命令，避免清空输入并切换应用后的崩溃（[#3643](https://github.com/BotHarness/DeepSeekBot/issues/3643)）。

- iOS 聊天顶部栏的 Bot 和 Channel 头像、活动 Bot 头像堆叠及默认 Channel 标记，会随大字号一起放大，与玻璃控件及操作图标保持协调（[#3621](https://github.com/BotHarness/DeepSeekBot/issues/3621)）。

- 通话控件在系统大字号下将长音频设备名称限制在各自列内，文字自动换行，窄屏控件可换行排列（[#3646](https://github.com/BotHarness/DeepSeekBot/issues/3646)）。

- 已回答的 Channel 问题始终返回已回答状态，包括没有定时调用 ID 的问题以及 Host 重启后的查询（[#3648](https://github.com/BotHarness/DeepSeekBot/issues/3648)）。

- 手机端账号电脑现在显示单行名称、连接状态点和明确的状态文字，并可像已配对的 Wi-Fi、Tailscale 电脑一样在本地自定义名称与图标，配对后保留外观（[#3660](https://github.com/BotHarness/DeepSeekBot/issues/3660)）。

- 调整窗口大小时，Bot 模式仅使用完整 Control Rail 工作区或移动单列布局；同时恢复 DSH 0.2.2 shell 中的工作区，无需清除已保存布局（[#3665](https://github.com/BotHarness/DeepSeekBot/issues/3665)）。

- 移除移动端消息输入框重复的收件人占位文字，让大字号下的空输入框保持紧凑，同时保留无障碍标签和多行草稿；iOS 输入区长按语音输入与 Android 对齐（[#3666](https://github.com/BotHarness/DeepSeekBot/issues/3666)）。

- Tobs Connect 设置列出账号中的电脑，并可在确认后退出另一台电脑的登录，为五台限制腾出名额，同时提供对应 CLI 命令。远端退出需要 relay 会话迁移和 Worker 上线；未绑定会话的旧电脑仅显示为移除，且可能重新关联（[#3672](https://github.com/BotHarness/DeepSeekBot/issues/3672)）。

- iOS 系统字号变化后重新测量动态中的会话行，避免大字号文字被裁切；动态工具栏图标保持在触控区域内，不限制菜单文字的字号（[#3673](https://github.com/BotHarness/DeepSeekBot/issues/3673)）。

- 修复了手机端 Activity 搜索在键盘收起后隐藏搜索框、但查询条件仍然生效的问题，过滤后的列表不再看起来像被截断的完整列表；点叉号关闭仍会清空查询（[#3678](https://github.com/BotHarness/DeepSeekBot/issues/3678)）。

- GenUI Web 文档随对话字号偏好缩放，保留作者设定的排版比例并重新换行，不重置私有选择；默认表单控件保持在窄屏视口内（[#3711](https://github.com/BotHarness/DeepSeekBot/issues/3711)）。

- 清除消息内容时，同时移除其缓存的 GenUI 私有草稿和提交尝试，包括当前未打开的视图；迟到的保存响应不会恢复这些状态（[#3711](https://github.com/BotHarness/DeepSeekBot/issues/3711)）。

- GenUI 续接将 Human 的可读请求保留为普通消息正文；经过校验的有界模型上下文仍属于同一条规范 Source Event，并传递给即时及恢复的 Bot 回合，新消息不再显示开发者 JSON（[#3711](https://github.com/BotHarness/DeepSeekBot/issues/3711)）。

- GenUI 预览拒绝保留已识别的 Browser 启动失败分类，并明确报告收尾失败，不丢弃此前的拒绝码，也不暴露进程输出或私有 Profile 路径（[#3711](https://github.com/BotHarness/DeepSeekBot/issues/3711)）。

- 本地 Bot Browser 收尾会等待进程及继承的标准流关闭后再释放 Profile；无法确认收尾时明确失败并保留所有权，不再将已发送终止信号误报为停止成功（[#3711](https://github.com/BotHarness/DeepSeekBot/issues/3711)）。

- GenUI 默认表格样式在窄屏保留完整词语，并提供可选的横向滚动区域；维护的交互示例复用表格行身份，避免选中一行时丢失键盘焦点（[#3711](https://github.com/BotHarness/DeepSeekBot/issues/3711)）。

- 富 GenUI 文档启动更快：可信 guest DOM 在文档首次读取 `<style>` 样式表时才加载样式表解析器，并只保留一份 HTML 实体表，每个文档启动时不再解析约 200 KB 未使用的解释器代码；执行 Worker 解码内置解释器时也不再逐字节调用回调；文档运行时与 Worker 改用可摇树的 Zod Mini 校验，运行时体积从 1.8 MB 降至 1.2 MB；固定的禁脚本文档框架在运行时下载期间即开始加载；运行时请求在卡片渲染时即发起，不再等待对话提交完成（[#3711](https://github.com/BotHarness/DeepSeekBot/issues/3711)）。

- 问 Bot 通话某个时刻看到了什么时，现在能找到覆盖那一刻的摄像头/屏幕画面，即使画面开始得更早或保存得更晚，例如问“第 5 到 9 秒”时会找到 00:00–00:13 的记录。你说的话和它的回复仍按发送时间匹配。`deepseekbot call-read` 用同样方式读取（[#3713](https://github.com/BotHarness/DeepSeekBot/issues/3713)）。

- 从手机、Sessions 面板或 `session-stop` 停止 Assignment 现在会真正停下来：在保持停止期间，新的 Assignment Request 会被拒绝，而不再悄悄恢复它，飞行中的 Orchestrator 轮次会收尾而不是重新派发已停止的工作。Human 明确指示继续后，先调用 `unarchive_assignment`，再重新发送请求 ([#3725](https://github.com/BotHarness/DeepSeekBot/issues/3725))。

- 当另一个同类 Bot 插件占用同一侧栏插槽时，Bot 工作台遮蔽不再让桌面端黑屏：遮蔽项已避开惯用的 `-100`/`-1` 优先级，同优先级占用会被跳过并记录警告（保留先注册者），放弃前还会尝试备用优先级 ([#3730](https://github.com/BotHarness/BotHarness/issues/3730))。

- Android 托布账号登录：浏览器关闭瞬间到达的 Google/Apple 登录回调也能完成登录；浏览器在登录完成前关闭时显示“登录没有完成，再试一次”，不再静默回到聊天页（[#3732](https://github.com/BotHarness/DeepSeekBot/issues/3732)）。

- Android 托布账号登录成功后停留在环境页，不再跳回聊天列表：OAuth 回调地址由登录流程消费，不再被当作导航处理（[#3734](https://github.com/BotHarness/DeepSeekBot/issues/3734)）。

- 电脑隧道未完整配置时，Connect 重试会修复 DNS 记录，不再在账号配对仍不可达时返回连接令牌（[#3736](https://github.com/BotHarness/DeepSeekBot/issues/3736)）。

- 群成员的邀请、待处理、唤醒设置和移除操作在重试时会清除旧的错误提示；请求本身出错时也会显示错误（[#3739](https://github.com/BotHarness/DeepSeekBot/pull/3739)）。

- 群聊发送复核草稿被停止或已提交后，复核时限过去也保持最终状态，`channel_action` 的 `inspect` 不再显示为 `expired`（[#3739](https://github.com/BotHarness/DeepSeekBot/pull/3739)）。

- 修复了手机通过加密局域网成功取消配对后仍提示失败，以及从通知打开的页面取消配对后无法返回工作区的问题（[#3741](https://github.com/BotHarness/BotHarness/issues/3741)）。

- Android 后台角标更新不再清除尚未处理的消息与请求通知，也不会误清其他电脑的通知（[#3760](https://github.com/BotHarness/DeepSeekBot/issues/3760)）。

- 修复冷启动时点按通知无反应的问题：手机当前显示的是另一台离线电脑时，通知现在也能正常打开。启动时对当前页面的更新、以及首次刷新失败的电脑，都不会再取消这次点按；只有你主动切换页面或工作区才会取消，确实打不开时会显示错误提示（[#3771](https://github.com/BotHarness/DeepSeekBot/issues/3771)）。

- 手机使用最大的辅助功能字号时，工作区里的电脑名、聊天列表里的 Bot 名和聊天页顶部的电脑名会换行显示，不再缩成几个字母；聊天列表的时间和未读数移到名字下方，不再压住头像。通知设置把开关放在文字下方，单词不再被截断；iOS 底部标签选中和未选中时字号一致（[#3773](https://github.com/BotHarness/DeepSeekBot/issues/3773)）。

- 在辅助功能大字号下，iOS 设置中带图标的行换行后的副标题与标题对齐，不再从图标下方开始（[#3796](https://github.com/BotHarness/DeepSeekBot/issues/3796)）。

- 在 iPhone 上与 Bot 通话时，麦克风静音不再让 Bot 的声音变小或短暂中断。静音改为在语音处理内关闭麦克风输入，因此静音时橙色麦克风指示点会保持亮起（[#3811](https://github.com/BotHarness/DeepSeekBot/pull/3811)）。

- 通话的锁屏实时活动从第一帧起按 m:ss 计时，不再显示`<1 分钟`；在最大字号下，时间和静音按钮也不会再换行或被截断（[#3814](https://github.com/BotHarness/DeepSeekBot/pull/3814)）。

- 返回 Android Bot 通话时保留仍有效的电脑连接，避免强制重连导致挂断；空闲和已断线的电脑仍按原有方式恢复前台连接（[#3815](https://github.com/BotHarness/DeepSeekBot/issues/3815)）。

- 从后台回到 iPhone 上的 Bot 通话时，不再重连电脑并挂断通话；通话与 Android 一样保留仍有效的连接（[#3815](https://github.com/BotHarness/DeepSeekBot/issues/3815)）。

- Android 更改系统文字大小时保持 Bot 通话，并让原生控件与 React Native 文字响应新字号（[#3820](https://github.com/BotHarness/DeepSeekBot/issues/3820)）。

- 设备发起通话时，Host 检查与媒体启动共用既有连接时限，不再被普通命令或已连接通话的心跳时限提前中断；取消后才启动完成的媒体也会关闭（[#3831](https://github.com/BotHarness/DeepSeekBot/issues/3831)）。

- 在共享摄像头或屏幕时挂断通话，会先通知 Host 共享已关闭再结束通话，Host 会记录 `visual off`。通话结束时若共享仍开着（例如页面被关闭），Host 也会自己关闭共享（[#3785](https://github.com/BotHarness/DeepSeekBot/issues/3785)）。

- Owner 曾在飞书/Lark 单聊中与 Bot 对话后，Bot 主动发给 Owner 的单聊不再一律返回 `send-permission-denied`：单聊改经保存的发送目标并带回执送达，不再走仅适用于群聊的发言权限检查；未保存为发送目标的单聊也不再显示为可发送（[#3842](https://github.com/BotHarness/DeepSeekBot/issues/3842)）。

- 桌面端工作区左侧栏顶部的 Bot 头像改为与面板按钮相同的大小和圆角，悬停时变成样式一致的退出按钮；底部几个按钮的大小与间距统一，退出按钮使用警示色（[#3853](https://github.com/BotHarness/DeepSeekBot/pull/3853)）。

- 通话不再在每句话后自动播放“嗯”/“Mm-hm”，通话中 Bot 说出的每一句都是它自己的回复（[#3871](https://github.com/BotHarness/DeepSeekBot/issues/3871)）。

- 减少 Host 日志达到 50,000 条上限时的同步清理开销，保留的记录和时间边界不变（[#3874](https://github.com/BotHarness/DeepSeekBot/issues/3874)）。

- Bot 工作时说话不再让 Host 卡住：Human 的话会立刻送到 Bot，期间对 Memory 的修改稍后再送达，不再先在 Host 主线程上检查（[#3895](https://github.com/BotHarness/DeepSeekBot/issues/3895)）。

- 手机拿到电脑新的 Connect 地址后立刻重连；短暂断连不再提示，长时间断连改为在标题下显示一个小的「离线」胶囊，不再是整条横幅，聊天页和聊天列表都是如此。刚连上的电脑在账号列表里不再显示离线；已登录的电脑会拒绝 `connect-disable`，不再一分钟后自己重连；登录时中继出错会显示错误，不再停在浏览器确认那一步（[#3924](https://github.com/BotHarness/DeepSeekBot/pull/3924)）。

- 修复 Android RecyclerView 实验模式在输入框边距变化后消息空白的问题，并在没有 Fabric 内容容器时停止 JavaScript 块测量（[#3950](https://github.com/BotHarness/DeepSeekBot/issues/3950)）。

- Android 上，聊天消息里的宽代码块和表格又可以横向滚动，不会再误触发左滑回复；键盘打开时发出的消息会完整显示在输入框上方，不再有一半被挡住（[#3955](https://github.com/BotHarness/DeepSeekBot/issues/3955)）。

- 修复 Android RecyclerView 实验模式下自己发送的消息不可见、发送飞入动画被跳过或方向相反、消息下方多出空白，以及气泡下方 reading 指示被截断的问题（[#3956](https://github.com/BotHarness/DeepSeekBot/issues/3956)）。

- 修复 Android 发送飞入动画：键盘打开时，发出的消息现在会从输入框飞到对应位置，不再从输入框后面升起（[#3957](https://github.com/BotHarness/DeepSeekBot/issues/3957)）。

- 桌宠走动时不再每一帧都重新渲染，移动改为直接绘制，滚动聊天历史时主线程脚本时间减少约五分之一（[#3987](https://github.com/BotHarness/DeepSeekBot/pull/3987)）。

- 滚动聊天历史时不再在每次滚动事件里重新渲染整个对话，滚动时主线程脚本时间再减少约三分之一（[#3987](https://github.com/BotHarness/DeepSeekBot/pull/3987)）。

- 在合成通话报告中记录有界的 Android ICE 收集状态及答案候选数量，用于诊断偶发连接失败，不暴露 SDP 或网络地址。此改动需要新的原生构建，不改变连接行为（[#3888](https://github.com/BotHarness/DeepSeekBot/issues/3888)）。

- Android 通话先读取 ICE 收集状态，再获取应答快照，并在发送前确认已有候选。空应答会等待现有收集期限，不再直接启动无法使用该应答的连接（[#3888](https://github.com/BotHarness/DeepSeekBot/issues/3888)）。

- Android Bot 通话在离开 App 后仍保持电脑连接和心跳，无需开启通知设置中的「保持连接」；通话结束后释放后台任务并恢复原来的连接规则（[#3802](https://github.com/BotHarness/DeepSeekBot/issues/3802)）。

- Android 通话界面上的扬声器按钮，图标现在和静音、摄像头、挂断按钮一样大，不再偏小（[#3847](https://github.com/BotHarness/DeepSeekBot/pull/3847)）。

- Android 上会话里出现 GenUI 文档时，App 不再闪退，文档会直接显示在消息里（[#4016](https://github.com/BotHarness/DeepSeekBot/pull/4016)）。

- Android 听写支持连续说多句话并保留每段内容；按住期间实时显示转写，输入框伸缩不结束长按；从当前光标处插入，没有光标时追加末尾，保留已有草稿且仍需手动发送（[#3592](https://github.com/BotHarness/DeepSeekBot/issues/3592)）。

- Android 聊天顶部移除遮盖模糊内容的重复背景层，保留渐隐效果与状态栏底色（[#3590](https://github.com/BotHarness/DeepSeekBot/issues/3590)）。

- 修复 Android 打开聊天时，隐藏的导航栏仍渲染旧按钮而导致崩溃的问题（[#3560](https://github.com/BotHarness/DeepSeekBot/pull/3560)）。

- 用量和活动图表的星期标签改为跟随 App 语言；设置里的“消息显示”在默认字号下不再换行（[#3897](https://github.com/BotHarness/DeepSeekBot/pull/3897)）。

- 手机切换连接并恢复通话控制后，旧加密连接关闭不再挂断通话。已取消的既有通话命令晚返回也不会误挂断；放弃的新通话仍会清理（[#3913](https://github.com/BotHarness/DeepSeekBot/issues/3913)）。

- Windows 通话和视频的清理回执改走独立启动器控制通道，避免被繁忙的媒体输出阻塞。通话收到迟到且完整的清理证明后可恢复；缺少证明时仍拒绝新通话（[#3877](https://github.com/BotHarness/DeepSeekBot/issues/3877)）。

- 为 Host 通话增加可选的有界连接诊断，区分接受应答后的 ICE 收集与连接阶段。日志仅包含有序状态和候选数量，不记录 SDP 或网络地址（[#3888](https://github.com/BotHarness/DeepSeekBot/issues/3888)）。

- 在最大字号下通话时打开摄像头，通话按钮不再被挤出屏幕底部，上方的名字和状态改为可以滚动（[#3930](https://github.com/BotHarness/DeepSeekBot/pull/3930)）。

- 格式化很多数字的 GenUI 卡片，从保存的视图打开时不再无法运行（[#3930](https://github.com/BotHarness/DeepSeekBot/pull/3930)）。

- 电脑已经在另一个窗口或设备上和这个 Bot 通话时，手机不会再拨出：点击通话会说明通话正在别处进行，和桌面端一致。手机上的通话时长现在以电脑的时钟为准，从接通时开始计时，各处的通话时长格式也统一了（例如 `1:05`）（[#3783](https://github.com/BotHarness/DeepSeekBot/issues/3783)）。

- Bot 通话中「麦克风被禁用」和「找不到麦克风」的提示现在来自类型化的媒体代码，而不是报错文字，所以改写报错文字不会再让提示消失。在手机上，通话本身现在也会像桌面端一样报告麦克风被禁用（[#3787](https://github.com/BotHarness/DeepSeekBot/issues/3787)）。

- 在 Bot 通话中打开手机摄像头时，现在会先请求摄像头权限，再通知电脑；取消或拒绝权限弹窗后，电脑不会再误以为摄像头已打开。桌面端和手机端现在以同样的方式共享摄像头或屏幕，摄像头开着时挂断也一定会关闭它（[#3785](https://github.com/BotHarness/DeepSeekBot/issues/3785)）。

- 新通话启动时避免重复校验媒体运行文件，并在取消启动后停止 Windows 校验读取。就绪状态及安全替换检查保持完整（[#3884](https://github.com/BotHarness/DeepSeekBot/issues/3884)）。

- 输入时点击消息列表（包括点在消息上）现在会收起键盘（[#3906](https://github.com/BotHarness/DeepSeekBot/pull/3906)）。

- 在一台设备上读过 Bot 的回复后，其他设备上的通知会自动清掉：手机会移除你已经在电脑上读过的回复通知和 App 内横幅，网页端也会关掉已经在手机上处理过的请求和回复通知。Host 现在会检查最多 200 条未读回复，较早的未读回复不再被误当作已读清掉（[#3879](https://github.com/BotHarness/DeepSeekBot/pull/3879)）。

- 电脑被释放后重新连上 Tobs Connect 时会换一个新地址，手机一分钟内就能连上，不用再等网络忘掉旧地址（最长 30 分钟）。登录了账号的手机会自动更新到新地址（[#3873](https://github.com/BotHarness/DeepSeekBot/pull/3873)）。

- Connect 会把电脑的 DNS 记录和隧道一起释放，为丢失记录的在线电脑补回记录，并每分钟清理残留的隧道和记录，托管隧道池不再被离线电脑占满（[#3848](https://github.com/BotHarness/DeepSeekBot/pull/3848)）。

- 托管隧道全部占用时，Connect 会把离线最久或最久未用的电脑的位置让给新电脑，并可把电脑分布到多个 Connect 域名（[#3848](https://github.com/BotHarness/DeepSeekBot/pull/3848)）。

- Tobs Connect 页面会显示共享隧道用了多少、你排在第几位、最早什么时候有空位，以及这台电脑的隧道保留到什么时候。在线的电脑连上后至少保留 30 分钟，离线的可能更早让出（[#3848](https://github.com/BotHarness/DeepSeekBot/pull/3848)）。

- 一个账号最多可在 Tobs Connect 注册 3 台电脑（原为 5 台）。每台电脑占一个隧道，手机通过这台电脑的隧道连接（[#3848](https://github.com/BotHarness/DeepSeekBot/pull/3848)）。

- Connect relay 会缓存隧道池状态，池满时在有隧道可空出之前不再重复扫描，为排队建立索引，并限制状态读取频率，每台电脑每分钟一次的检查开销保持很低（[#3848](https://github.com/BotHarness/DeepSeekBot/pull/3848)）。

- 中继在某个共享域名上建不了地址时，连接 Tobs Connect 的电脑不会再一直失败，下次重试会换到其他有空位的域名（[#3915](https://github.com/BotHarness/DeepSeekBot/pull/3915)）。

- 控制栏底部的“手机 App”和“诊断日志”按钮悬停时会显示提示；顶部 Bot 头像悬停时以轻微缩放与淡入淡出过渡为居中的退出图标（[#3940](https://github.com/BotHarness/DeepSeekBot/pull/3940)）。

- Windows 桌面端在最小化或关到托盘后，Bot 通话会继续进行：隐藏的页面回应变慢时，Host 会把通话仍在传输的音频连接视为窗口还在，不再直接挂断。点击通话通知或任何消息通知，都会把最小化或托盘中的窗口带回前台并打开对应的聊天；窗口仍隐藏时，已点击或已关闭的通知不会再次弹出。`deepseekbot desktop-window-reveal` 可在命令行把窗口带回前台（[#3833](https://github.com/BotHarness/DeepSeekBot/issues/3833)）。

- 桌面端滚动较长的聊天历史能稳住 60 Hz，也更接近 120 Hz：每条消息挂载到自己固定的槽位，而不是插进整条列表，页面不再为每次挂载重算所有已加载消息的样式。在 600 条消息的群聊里用滚轮滚动时，超过 16.7ms 的帧在历史已加载时从约 11% 降到约 1%，在边滚动边加载更早消息时从约 14% 降到约 1%（[#3982](https://github.com/BotHarness/DeepSeekBot/pull/3982)）。

- 桌面端滚动较长的聊天历史更流畅了：挂载消息时不再重新计算整个窗口的样式，在 600 条消息的群聊里用滚轮滚动时，超过 25ms 的帧从约 22% 降到约 6%（[#3972](https://github.com/BotHarness/DeepSeekBot/pull/3972)）。

- 电脑上 Bot 的本地语音服务停止时，语音输入不会再显示为可用：它会说明服务没开，手机会改用系统的语音识别，而不是说第一句话就失败。通话和语音输入现在用同一套规则选择 Bot 的语音服务，`deepseekbot voice-dictate` 也会以 `local-voice-off` 报告未就绪（[#3786](https://github.com/BotHarness/DeepSeekBot/issues/3786)）。

- 使用电脑端语音识别听写时，单独说一个短词再停顿（例如先说 "Book"，停一下再说 "a table"）不再被丢掉（[#3902](https://github.com/BotHarness/DeepSeekBot/pull/3902)）。通话仍保留更严格的过滤，用来忽略咳嗽和敲击声。

- 在手机上往已有草稿里语音输入时，单词间距现在和桌面端一致：“Book”加“a table”会变成“Book a table”，中文和日文仍然不加空格，光标后面的文字保持不动。取消会恢复原来的草稿；语音输入到 2 分钟上限自动停止时，手机也会提示（[#3784](https://github.com/BotHarness/DeepSeekBot/issues/3784)）。

- 手机 App 换网（比如从 Wi-Fi 切到热点）后，和 Host 的直连会自动恢复。期间继续走私有线路，旧直连断开几秒后重新发起直连；私有线路重连时会立刻重试；直连一直失败时逐步放慢，最长每五分钟试一次（[#3747](https://github.com/BotHarness/DeepSeekBot/issues/3747)）。

- 有多张 GenUI 卡片的聊天现在每次只启动两张卡片的页面，打开聊天时卡片不会再显示"这份文档无法在这里运行"（[#3942](https://github.com/BotHarness/DeepSeekBot/pull/3942)）。

- App 冷启动后，聊天里的 GenUI 卡片不会再因为页面还在加载就显示"这份文档无法在这里运行"（[#3938](https://github.com/BotHarness/DeepSeekBot/pull/3938)）。

- GenUI 卡片在 App 重启后会显示你保存过的选择，即使 Bot 的文档是在 `document` 而不是 `window` 上监听恢复事件。之前 Host 保存了你的选择，但卡片会回到初始值（[#3917](https://github.com/BotHarness/DeepSeekBot/pull/3917)）。

- 只在恢复已保存状态时才重新绘制的 GenUI 卡片，打开时现在会显示保存的状态，而不是初始值（[#3929](https://github.com/BotHarness/DeepSeekBot/pull/3929)）。

- iOS 上使用最大的辅助功能字号时，聊天页顶部的 Host 名称保持一行并以省略号结尾，不再在单词中间断成多行（[#3548](https://github.com/BotHarness/DeepSeekBot/pull/3548)）。

- 在 Windows 上，Host 读取 Bot 记忆活动、检查 Git、通过 Tailscale 准入其他 Bot 或检测手机线路时，不再卡住数秒：这些命令改为在 Host 主线程之外启动，Bot 通话的心跳、语音识别和播放都能按时进行（[#3895](https://github.com/BotHarness/DeepSeekBot/issues/3895)）。

- 新版手机连接运行 Tobs 1.6.x 的电脑时，不会再每 20 秒断开一次。用到这台电脑还没有的功能时，会提示更新电脑上的 Tobs，而不是显示「The Host answered 404」（[#3998](https://github.com/BotHarness/DeepSeekBot/pull/3998)）。

- 手机和电脑现在会互相告知 Tobs 版本，之后的版本可以提示更新电脑或 App，但不会阻止继续使用（[#3998](https://github.com/BotHarness/DeepSeekBot/pull/3998)）。

- 环境抽屉统一显示本地化的“全部环境”文案；Android 和 iOS 左侧均最多叠放三个环境图标，保留各电脑设置的外观（[#3589](https://github.com/BotHarness/DeepSeekBot/issues/3589)）。

- iOS 打开长对话时直接从最新消息开始绘制，不再先排版屏幕外的旧消息。在 iPhone XS Max 上，打开长对话时主线程文本排版减半，回到最新消息时不再卡顿（[#3974](https://github.com/BotHarness/DeepSeekBot/issues/3974)）。

- iOS 上登录 Tobs Connect 时，验证码不再每个数字输入两次。WorkOS 登录页在 iOS 27 Safari 上会把每次按键输入两遍，现在 App 用自己的页面填写邮箱和 6 位验证码（可以直接用邮件里的验证码建议），由 Connect 中转去 WorkOS 验证。“通过 Apple 继续”和“通过 Google 继续”会直接打开 Apple 或 Google 的登录页，SSO 放在“其他登录方式”里。关掉那个页面会回到登录页（[#3464](https://github.com/BotHarness/DeepSeekBot/issues/3464)）。

- iOS 上把某台电脑的通知设为“仅 App 内”后，App 打开时 Bot 回复或请求批准，顶部现在会显示横幅。之前 iPhone 不会读取这些提醒，所以横幅从不出现（[#3912](https://github.com/BotHarness/DeepSeekBot/pull/3912)）。

- iOS 上键盘升起、收起或下拉收起时，对话内容会与键盘同步移动，不再先被键盘遮住、事后再跳到位（[#3916](https://github.com/BotHarness/DeepSeekBot/pull/3916)）。

- 在 iPhone 上，已保存的电脑关机或换了端口时，App 不再为它做加密握手计算；只有电脑真正应答后才开始握手。保存了多台旧电脑时更省 CPU 和电量（[#3954](https://github.com/BotHarness/DeepSeekBot/pull/3954)）。

- iOS 上的长 Markdown 回复不再在每次布局时重新测量每一段文字。在 iPhone XS Max 上，打开长对话时主线程文本排版减少约四分之一到三分之一（[#3974](https://github.com/BotHarness/DeepSeekBot/issues/3974)）。

- iOS 打开对话时预先做的文字排版更少：Markdown 文本现在只排版需要的部分。在 iPhone XS Max 上，打开对话时的主线程耗时减少约四分之一（[#3974](https://github.com/BotHarness/DeepSeekBot/issues/3974)）。

- 通过局域网连接时，如果电脑的安全密钥已更换，iPhone 和 Android 现在都会提示需要重新配对（[#3952](https://github.com/BotHarness/DeepSeekBot/pull/3952)）。

- 在对话中快速一甩并停在最新消息、且没有惯性滑动时，“回到最新”箭头现在会正确收起，不会一直留在屏幕上（[#3889](https://github.com/BotHarness/DeepSeekBot/pull/3889)）。

- 输入时点击 Bot 消息里的链接，现在只会收起键盘，与点击对话中其他位置一致（[#3911](https://github.com/BotHarness/DeepSeekBot/pull/3911)）。

- 电脑上的图片或文件发生变化时（Bot 或其他应用编辑了它，或为释放空间清理了媒体），手机和桌面端已打开的聊天会立即更新，手机也会删除旧版本的已保存副本。新发出的图片从第一次出现起就能进入手机缓存；电脑撤销这台手机时，手机上保存的聊天也会随媒体一起清除（[#3505](https://github.com/BotHarness/DeepSeekBot/issues/3505)）。

- 在电脑上清除消息后，手机也会删除本地保存的副本：聊天缓存中的消息文字、已下载的图片和文件，以及为分享而复制的文件。离线的手机会在重新连接后立即删除。在手机上移除某台电脑，或电脑移除这台手机时，手机会删除从这台电脑保存的全部内容，不影响其他已配对的电脑（[#3509](https://github.com/BotHarness/DeepSeekBot/issues/3509)）。

- Bot 回复前后的记忆检查改为异步等待 Git，避免阻塞电脑端通话心跳；与检查冲突的记忆操作会提示观察正在进行（[#3638](https://github.com/BotHarness/DeepSeekBot/issues/3638)）。

- 打开对话时，加载完成后最新消息不再向上轻微跳动（[#3922](https://github.com/BotHarness/DeepSeekBot/pull/3922)）。

- iOS 和 Android 上，快速连点两次发送时，附件不会再被重复发送（[#3865](https://github.com/BotHarness/DeepSeekBot/pull/3865)）。

- 左滑回复仅在消息气泡上起手时触发；消息旁的空白区域仍可左滑打开资料页（[#3599](https://github.com/BotHarness/DeepSeekBot/issues/3599)）。

- iOS 和 Android 上，快速连点发送按钮或刚打完最后一个字就点发送时，消息只会发一次且内容完整；已发出的消息不会再回到输入框，重启 app 后也不会重新出现（[#3863](https://github.com/BotHarness/DeepSeekBot/pull/3863)）。

- iOS 上把通知送达方式设为“关闭”后，真机上的“通知我”开关现在也会隐藏。之前因为手机总会加载自己的偏好设置，这些开关一直显示（[#3902](https://github.com/BotHarness/DeepSeekBot/pull/3902)）。

- iOS 上第一次使用手机自带语音识别听写时，刚允许语音识别权限后不再立刻提示“语音输入中途停止了”；现在会等授权弹窗关闭后再开始听写（[#3907](https://github.com/BotHarness/DeepSeekBot/pull/3907)）。

- 在 iPhone 上，「自定义电脑」页面仍打开时点开聊天链接，不再出现白屏和 “Maximum update depth exceeded” 错误。聊天会在该页面上方打开，返回后回到该页面（[#3615](https://github.com/BotHarness/DeepSeekBot/issues/3615)）。

- 在 iPhone 和 Android 上，打开聊天时不会再一直停在加载占位中。消息在列表已经稳定之后才到达时，现在也会正常显示；列表高度一直变化、无法稳定时，会改为显示重试按钮（[#3602](https://github.com/BotHarness/DeepSeekBot/issues/3602)）。

- 在 iPhone 和 Android 上，一直出错或连不上的已配对电脑，不会再在 app 打开时每隔几秒就消耗流量。手机会逐渐拉长重试间隔，最长五分钟；回到 app 或点重试时会立即再试。重新连上时，会沿用最近十分钟内读过的列表排序和设置，不再重新下载（[#3609](https://github.com/BotHarness/DeepSeekBot/issues/3609)）。

- 手机现在能从要求 JSON 请求头的电脑加载聊天，不再在配对后因请求被拒绝而反复重连（[#3695](https://github.com/BotHarness/DeepSeekBot/issues/3695)）。

- 在手机的聊天页离开时，如果消息搜索还在等待发出，之后不会再把这次搜索发给电脑（[#3585](https://github.com/BotHarness/DeepSeekBot/pull/3585)）。

- 左侧栏的手机 App 提示和会话导览，现在记在 Host 的 Profile 里。重启后浏览器存储丢失、换端口或换浏览器，关掉的提示不会再弹出，新手清单里的会话一项也不会变回未完成。可用 `deepseekbot acknowledge mobile-apps` 和 `deepseekbot acknowledge onboarding-sessions` 记录（[#3921](https://github.com/BotHarness/DeepSeekBot/issues/3921)）。

- Bot 模式旁的「试试看」、新手引导、更新说明、更新提示和数据说明，现在记在 Host 的 Profile 里，而不是单个浏览器来源中；重启后浏览器存储丢失、换端口或换浏览器，都不会再重复出现。暂停的界面导览也不会在每次进入 Bot 模式时重新弹出。可用 `deepseekbot acknowledgements` 和 `deepseekbot acknowledge` 读取和记录这些提示（[#3918](https://github.com/BotHarness/DeepSeekBot/issues/3918)）。

- 其他电脑重新连接时，App 不再反复向连不上的电脑发送通知设置，而是按退避间隔重试，更省电也更省流量（[#3946](https://github.com/BotHarness/DeepSeekBot/pull/3946)）。

- 手机推送、角标和已读后清除通知恢复正常。自从“已读回复在所有设备上清除通知”那次改动后，Host 一次请求的未读回复数量超过了单次查询上限，每次推送更新都在发给手机之前就失败了。现在改为分页读取（[#3902](https://github.com/BotHarness/DeepSeekBot/pull/3902)）。

- 手机 App 打开时，新的请求和回复改为 App 内横幅提醒，不再弹系统通知；也不再为你已经打开的聊天、或正在通话的 Bot 的回复弹出提醒：系统横幅、提示音和 App 内横幅都不会出现，打开聊天时该聊天待显示的横幅也会消失；审批和提问仍会照常提醒（[#3846](https://github.com/BotHarness/DeepSeekBot/pull/3846)）。

- iOS 和 Android 上，显示 Bot“正在阅读”的小标签改为浮在对话上方，不再在消息下方占位，Bot 开始或结束阅读时列表不会再跳动或滚动（[#3850](https://github.com/BotHarness/DeepSeekBot/pull/3850)）。

- 电脑列表里，不再接受这台手机配对的电脑现在显示「需要重新配对」，不再显示「离线」（[#3953](https://github.com/BotHarness/DeepSeekBot/pull/3953)）。

- iOS 上刚发出的消息在飞入位置时就能看到文字，不再先显示为空白色块；发送后输入框收起时，对话会同步跟着下移（[#3896](https://github.com/BotHarness/DeepSeekBot/pull/3896)）。

- iOS 上发送消息后，输入框收回一行时对话不再分段往下跳，最新消息会一直贴在输入框上方（[#3894](https://github.com/BotHarness/DeepSeekBot/pull/3894)）。

- 发送消息时会立即显示时间，送达后再显示对勾，发送完成时气泡不再突然变高一行（[#3901](https://github.com/BotHarness/DeepSeekBot/pull/3901)）。

- 吸底发送者头像的 iOS 原生单测可以在 iOS 27 模拟器上运行，不再卡在缺少 UIScene 生命周期而无法启动的宿主 App 上（[#3801](https://github.com/BotHarness/DeepSeekBot/pull/3801)）。

- 已保存的电脑如果一直拒绝这台手机的加密连接，现在会提示需要重新配对，不再在后台反复重试。另一台电脑重新连接时，App 也不会再向所有已保存的电脑重新注册通知（[#3948](https://github.com/BotHarness/DeepSeekBot/pull/3948)）。

- iOS 和 Android 群聊中，停在输入框上方的发送者头像改为原生实现、与滚动同一帧定位，滚动查看历史时会紧跟手指，不再慢一帧或上下跳动（[#3801](https://github.com/BotHarness/DeepSeekBot/pull/3801)）。

- 在移动端合成通话报告中加入有界的控制请求时序与终止状态，区分控制连接丢失和媒体失败，不记录请求正文、凭据或网络地址（[#3638](https://github.com/BotHarness/DeepSeekBot/issues/3638)）。

- 桌面端聊天在屏幕上的消息被替换或移除后，不会再一直空白；时间线会直接重新显示当前滚动位置的消息，不必再拉到最上面才出来（[#3312](https://github.com/BotHarness/DeepSeekBot/pull/3312)）。

- 修复 DSH 0.2.2-rc.2 上的模型选择、停止会话面板及锚点菜单，并兼容新旧 Host 的启动参数，恢复 Bot 子代理创建（[#4019](https://github.com/BotHarness/DeepSeekBot/issues/4019)）。

- 使用对应版本的主题恢复官方 DSH 0.2.2-rc.2 桌面的可选整窗缩放，继续校验文件完整性并拒绝未适配的桌面版本（[#4024](https://github.com/BotHarness/DeepSeekBot/issues/4024)）。

- Android 上在消息里较窄的表格上左滑，现在会回复这条消息，不会再误打开 Bot 侧边栏（[#4028](https://github.com/BotHarness/DeepSeekBot/pull/4028)）。

### Changed

- 输入框高度改为每帧最多测量一次，不再每次按键都测，Bot 流式回复时打字的布局开销更小（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 频道列表里工作中的 Bot 改为静态绿色圆点，会话标题和已读回执末尾的三个闪烁小圆点也去掉了，以减少 Bot 流式回复时的打字延迟（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Android 建立加密 Host 连接时使用专用密钥计算实现，保留现有协议与 Host 密钥校验（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- Android 聊天从最新消息开始渲染，限制首屏渲染范围，同时保留历史缓存，并适配历史分页、键盘手势和长消息显示（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 聊天标题与 iOS 聊天列表标题在进度提示旁显示连接、重连状态文字（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- Android 打开聊天时不再在后台重复创建关闭的最近聊天侧栏；返回列表后再准备最新会话，并保留已打开侧栏及资料页往返时的草稿（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- Android 聊天列表确认尺寸有效且已定位到最新消息后立即显示内容，减少额外等待帧（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- Android 打开已有会话时并行读取消息，与页面共用订阅；取消进入或移除电脑时释放提前读取资源（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 聊天组件复用同一外观设置下的主题颜色计算，并继续响应系统深浅色与文字大小变化（[#3257](https://github.com/BotHarness/DeepSeekBot/issues/3257)）。

- 会话里的 Bot 头像改为复用已生成的图像，消息分组滚入视野时不再重新绘制；Bot 流式回复时，上下文窗口标签也不再每次更新都新建数字格式器（[#3277](https://github.com/BotHarness/DeepSeekBot/issues/3277)）。

- 侧边栏里 Bot 和会话的行，在自身数据没有变化时跳过重新渲染；刷新列表时，没有变化的 Bot 和会话也保持原样。一个 Bot 流式回复时，其他行及其头像、提示和状态图标不再随每次更新重新渲染（[#3277](https://github.com/BotHarness/DeepSeekBot/issues/3277)）。

- 「人工收件箱」和「活动中心」统一叫「活动」，桌面端、手机端、文档和 CLI 都一样。CLI 命令改为 `activity`、`activity-watch`、`activity-status`、`activity-dismiss` 等 `activity-*` 系列，旧的 `inbox-*` 命令仍然可用（[#3321](https://github.com/BotHarness/DeepSeekBot/issues/3321)）。

- 长会话在新消息到达时的样式计算更少：Bot 名字和图表颜色只在主题变化时读取一次会话背景色，不再每次渲染都重新读取（[#3370](https://github.com/BotHarness/DeepSeekBot/pull/3370)）。

- 在本机电脑（macOS 或 Windows）上，Bot 浏览器现在会作为窗口显示在桌面上，不再在后台隐藏运行，所以 Bot 浏览网页时，手机上的电脑画面能直接看到它。接管电脑时，该 Bot 的浏览器操作也会一起暂停；暂停某个 Bot 的浏览器时，它的电脑操作也会暂停。交还控制后，Bot 会先重新读取页面再继续操作（[#3378](https://github.com/BotHarness/DeepSeekBot/issues/3378)）。

- Bot 通话响应更快：你说完后立刻听到一声短的“嗯”，Bot 写出第一句就开始说，不再等整条回复写完。Bot 中途放弃的回复会立即停止，聊天里保留的语音条和你听到的内容完全一致。`deepseekbot call-simulate` 现在会报告 `ackMs`、`firstTextMs` 和每条回复的耗时（[#3401](https://github.com/BotHarness/DeepSeekBot/issues/3401)）。

- 通话中 Bot 说话时可以直接插话：你一开口它的音量就降低，确认是你在说话后停止播放，你说的话会进入聊天。咳嗽、敲击、短噪声、一声“嗯”以及扬声器里 Bot 自己的声音都不会打断它。被打断的回复只把你听到的部分存成语音条。`deepseekbot call-simulate` 可以用 `"after": "playing"` 步骤模拟插话，并报告 `bargeIns`（[#3402](https://github.com/BotHarness/DeepSeekBot/issues/3402)）。

- 你每发一条消息后，Bot 之间最多可以互相传递 128 跳（原来是 32），人 → A → B → C 这样的多步协作不用你反复催就能走完。上限可以在「设置 → 消息」或用 `deepseekbot settings-set botharness-client` 调整。真的用完时，发送方 Bot 的消息会被直接拒绝并告知原因，而不是悄悄进了对方信箱却不唤醒（[#3409](https://github.com/BotHarness/DeepSeekBot/issues/3409)）。

- 手机聊天中左滑消息即可回复；在消息以外的位置左滑仍打开资料页，右滑始终返回上一级，iOS 支持全屏右滑返回（[#3411](https://github.com/BotHarness/DeepSeekBot/issues/3411)）。

- 消息分组中的单行气泡，首条顶部与末条底部改用与多行气泡一致的圆角，不再各自成为全圆角胶囊；单独一条单行消息为完整全圆角；移动端最后一条气泡靠作者一侧的下角改为小圆角尾巴，与桌面/Web 客户端一致（[#3414](https://github.com/BotHarness/DeepSeekBot/pull/3414)）。

- 消息面板顶部现在会显示正在运行的 Orchestrator 和 Assignment Session 数量：私聊中是这个 Bot 的，群组中是所有成员 Bot 的。点击数量、私聊中的 Bot 头像和名字，或群组中正在工作的头像，就能按 Bot 查看正在运行的 Session：单击停止其中一个、停止某个 Bot 的全部 Session，或打开 Sessions 面板。输入框不再变成停止按钮，发送始终是发送（[#3430](https://github.com/BotHarness/DeepSeekBot/issues/3430)）。

- 现在无论 Bot 的回合进行到哪一步，停止都是安全的。写到一半的回复会被丢弃，并显示“回复已中断，未发送”；被扣下的群聊草稿无法再恢复；结果未知的外部 IM 发送不会自动重试。仍在运行的工具调用会被记为结果未知，Bot 下一轮会被提醒先核实再决定是否重做。被停止会话的待审批卡片在桌面端和移动端都会关闭并显示“会话已停止”。停止时正在创建的 Assignment 也会一并停止；30 秒内仍未停下的运行会被直接丢弃（[#3433](https://github.com/BotHarness/DeepSeekBot/issues/3433)）。

- 使用整句语音转文字 Provider（如 Groq 或本地 SenseVoice 服务）的通话，现在会在你说话的短停顿处先识别已说完的部分，你可以继续说，通话界面也会逐段显示。说完时只剩最后一段需要识别，文字会更快出现在聊天里；`call-simulate` 会报告每句用了几段（[#3436](https://github.com/BotHarness/DeepSeekBot/issues/3436)）。

- 使用 Soniox 的通话现在会提前建立下一句的连接，短句也能从第一个字开始显示实时文字，不用等连接建好（[#3436](https://github.com/BotHarness/DeepSeekBot/issues/3436)）。

- iPhone 通话的实时活动现在会显示正在和谁通话：灵动岛和锁屏卡片以 Bot 头像开头，展开的卡片在头像右下角带一个小的 App 图标；Bot 还没有头像时，显示其主色上的首字母（[#3475](https://github.com/BotHarness/DeepSeekBot/issues/3475)）。

- 适配 DSH 0.2.2-rc.1 的 Bot 工具执行、模型选择与无工具审批审查，同时保留旧版 Host 接口路径和 0.2.0 安装下限（[#3477](https://github.com/BotHarness/DeepSeekBot/issues/3477)）。

- 手机上的 Bot 通话在后台更省电：App 不可见时，与 Host 的心跳从每秒一次降到每 3 秒一次，回到前台立即补一次；通话界面只在看得到的内容变化时才重绘；静音时会真正关闭麦克风，而不是继续发送静音（[#3481](https://github.com/BotHarness/DeepSeekBot/issues/3481)）。

- 给 Bot 打电话时，没人说话期间的音频流量大幅减少：手机和电脑在静音时改用 Opus DTX，测试中手机静音上行从每秒约 50 个包降到约 6 个，手机的无线电可以在两句话之间休息（[#3481](https://github.com/BotHarness/DeepSeekBot/issues/3481)）。

- 通话里的摄像头和屏幕共享改为按画面结构（感知哈希）挑关键帧，不再看平均像素变化，屏幕共享另加一道局部检查：只多打了一行字或翻了一页，Bot 现在也能看到；播放视频时每个镜头发一帧，不再每两秒发一帧；摄像头噪点或亮度的小幅变化不再触发发图。`node scripts/call-keyframe-eval.mjs` 会跑六个端到端用例（读文档、滚动代码、切窗口、看电影片段、在镜头前举东西、沉默五分钟）并自动判定结果（[#3499](https://github.com/BotHarness/DeepSeekBot/issues/3499)）。

- Android 聊天顶部增加向下渐隐的磨砂背景，消息输入框与两侧按钮更大，并用本地化提示说明点击输入、长按语音输入；松手后仍保留草稿，手动发送（[#3590](https://github.com/BotHarness/DeepSeekBot/issues/3590)）。

- 回合报错、被取消或因 Host 重启被中断的 Assignment 会保留上下文和 Continuity Key：Orchestrator 可以继续向它投递，而不必重新开始；做完后用归档把它收起来。向已归档的 Assignment 投递会自动取消归档并照常投递（[#3591](https://github.com/BotHarness/DeepSeekBot/issues/3591)）。

- 聊天顶栏以单行名称和第二行状态呈现 Bot 或群聊活动；Android 使用悬浮圆角控件，iOS 使用系统原生玻璃导航（[#3621](https://github.com/BotHarness/DeepSeekBot/issues/3621)）。

- 通话中画面变化很快时不再丢摄像头或屏幕的帧：每句话带最新的 9 帧，更早的帧按时间顺序每至多 9 帧存为一条画面记录，并在对应句子之前写入 DM。句子消息现在记下说话时段和画面时段（例如“this message 1:06–1:20, picture 0:58–1:20”），Bot 可以按通话时间读回更早的画面。没有新画面的句子会指向上一张，不再重发。`deepseekbot call-simulate --video/--screen` 在 `visual.harvest` 下报告画面记录、每句带图帧数和兜底上限丢掉的帧数；通话消息上旧的记录名单已移除（[#3690](https://github.com/BotHarness/DeepSeekBot/issues/3690)）。

- 通话中在该 Bot 的 DM 里打字时，文字会像语音句子一样带上摄像头或屏幕画面：带上自上一条消息以来最新的 9 帧（更早的先存为画面记录），画面没变时指向上一张，并告诉 Bot 这是通话中打的字。其他聊天里的文字不受影响。`deepseekbot call-simulate --script` 支持 `{"at": 毫秒, "text": "…"}` 一步在通话中打字，并在 `texts` 下报告它的画面去向（[#3694](https://github.com/BotHarness/DeepSeekBot/issues/3694)）。

- 通话中共享摄像头或屏幕时，画面现在总会保存到 DM，Bot 看过的每张宫格图都能回看；不想保留可以事后删除附件。“保存画面到聊天”开关、`deepseekbot call-simulate --no-save` 和 `call-frame <message-id> 0` 已移除，`call-frame` 的格号从 1 开始，仍发送旧 `save` 设置的通话客户端会被以 `invalid-input` 拒绝（[#3697](https://github.com/BotHarness/DeepSeekBot/issues/3697)）。

- `unarchive_assignment` 新增可选的 `message`：在 Human 明确指示继续后，一次调用即可恢复已停止或已归档的 Assignment，并通过常规的 Assignment Request 投递发送该请求；`code: "request-not-delivered"` 表示它已取消归档但没有收到请求。`deepseekbot bot-tool <bot-id> unarchive_assignment --args-stdin` 接受同样的 `message`（[#3739](https://github.com/BotHarness/DeepSeekBot/pull/3739)）。

- 设置搜索也能找到设置页里分组标题下面的设置：窗口缩放的启用按钮、**界面设置**的配色和面板外观、**语音**的识别服务和麦克风、**设备**的连接步骤和局域网 Bot 协作、**键盘快捷键**，以及 **Computer** 插件的每一项（操作目标、自动允许、导出目录、空闲停止、导出和导入），按标题或说明文字都能搜到（[#3769](https://github.com/BotHarness/DeepSeekBot/issues/3769)）。

- 设置搜索（Alt+K 和 Bot 设置里的搜索框）现在能按标题、说明文字和中英文常用同义词找到 Bot 设置里的每一行，包括窗口缩放、语音、提示词、连接和插件；搜「引导」「教程」或 restart 都能找到 **Bot 设置 → 通用** 里的新手教程（[#3769](https://github.com/BotHarness/DeepSeekBot/issues/3769)）。

- 通话宫格把每格的编号和时间放在格子上方的独立标签带里，不再盖在左上角，共享屏幕或摄像头画面的开头几行不会被遮挡（[#3822](https://github.com/BotHarness/DeepSeekBot/issues/3822)）。

- 手机 App 的聊天和动态列表只在“全部”里显示环境图标，因为那里会混合多台电脑的内容。聊天列表里，环境图标改成头像右下角的小角标，头像右上角的未读数改成更小的圆形角标（[#3856](https://github.com/BotHarness/DeepSeekBot/pull/3856)）。

- Web 和桌面端的回复改为在气泡顶部显示带底色的引用块，被引用者的名字使用其颜色；每条消息的时间显示在气泡右下角；私聊不再在气泡上方显示头像和名字，群聊仍在第一条气泡上方显示 Bot 名字（[#3859](https://github.com/BotHarness/DeepSeekBot/issues/3859)）。

- iOS 和 Android 上，回复里的引用改为气泡顶部的一块淡色区域，被引用者的名字使用其专属颜色，点按即可跳到原消息。每条消息的时间也显示在气泡内右下角，你自己的消息在电脑收到后会在时间后显示一个对勾（[#3860](https://github.com/BotHarness/DeepSeekBot/issues/3860)）。

- iOS 和 Android 上，图片现在铺满整个气泡，没有说明文字时时间显示在图片角落的小胶囊上；多张图片合成一个相册，最后一格显示“+N”。语音消息改为一行：播放按钮、波形和“已播 / 总长”；文件也改为一行：按类型着色的图标、文件名和“大小 · 类型”。下载和分享移到长按菜单里；引用图片、语音或文件时会显示缩略图、“语音 · 0:07”或文件名（[#3861](https://github.com/BotHarness/DeepSeekBot/issues/3861)）。

- Web 和桌面端的图片铺满气泡，时间显示在图片角落的深色小标签上；一条消息里的多张图片组成相册，最后一格显示“+N”；语音消息只有一行：播放按钮、波形和已播放/总时长；文件只有一行：按类型着色的图标、文件名和“大小 · 类型”，点击即可打开；下载和“打开方式”移到右键菜单。引用图片、语音和文件时分别显示缩略图、“语音 · 0:07”或文件名；自己的消息在时间后显示对勾（[#3861](https://github.com/BotHarness/DeepSeekBot/issues/3861)）。

- 聊天停在最新消息时发送消息，文字会从输入框飞进新的气泡，同时聊天向上移动（iOS、Android 和桌面端）。开启“减弱动态效果”时气泡直接出现。iOS 和 Android 上，正在看较早的消息时发送不再把你拉到底部，而是显示“回到最新”按钮（[#3862](https://github.com/BotHarness/DeepSeekBot/issues/3862)）。

- Android 聊天停在最新消息时，使用原生弹簧动画跟随新增消息。需要重新构建原生应用；未包含此模块的版本继续使用 JavaScript 跟随（[#3868](https://github.com/BotHarness/DeepSeekBot/issues/3868)）。

- Tob 现在可以运行所有 `deepseekbot` 命令，不再限于固定清单。只读命令直接执行；其他命令会先给你一张显示完整命令的审批卡，即使开启了完全访问也一样（[#3883](https://github.com/BotHarness/DeepSeekBot/pull/3883)）。

- 较新的 DSH 改动可选的 Host API 时，不会再让每一轮 Bot 都失败：Bot 会跳过这项功能继续工作，诊断日志会记下是哪一项。如果 Bot 确实无法在当前 DSH 上运行，失败提示会说明这个 Tobs 版本还不支持当前的 DSH、需要更新 Tobs，原始报错保留在详情里（[#3898](https://github.com/BotHarness/DeepSeekBot/issues/3898)）。

- Android 新增可选的原生文字播放时钟和节奏算法，用于真机对比；默认仍使用 JavaScript。候选路径需要重新构建原生应用（[#3928](https://github.com/BotHarness/DeepSeekBot/issues/3928)）。

- Android 新增可选的原生消息跳转落点检查，依据消息真实位置确认完成；默认保留 JavaScript 路径（[#3934](https://github.com/BotHarness/DeepSeekBot/issues/3934)）。

- Android 新增可选的 RecyclerView 聊天列表候选，仅挂载有限消息窗口，默认保留 FlatList 供真机对比（[#3936](https://github.com/BotHarness/DeepSeekBot/issues/3936)）。

- Android 聊天输入框改为像顶部那样悬浮在消息上方的浮岛，带细边和柔和阴影；回复的消息现在显示在输入框内、文字上方；聊天底部改为渐变淡出，不再是一整块实色（[#3955](https://github.com/BotHarness/DeepSeekBot/issues/3955)）。

- Android 聊天滚动更流畅：顶部标题栏不再每一帧都模糊后面的对话，改为渐变融入聊天背景；返回、标题和操作这几个浮岛改为不透明底色，并带细边和柔和阴影（[#3955](https://github.com/BotHarness/DeepSeekBot/issues/3955)）。

- Android 上，点击聊天消息会在消息旁边直接弹出表情和操作；长按改为选中消息：顶部显示已选数量和复制、截图，底部是回复和反馈。Android 上双击不再加 👍（[#3955](https://github.com/BotHarness/DeepSeekBot/issues/3955)）。

- Android 上，通话常驻通知和显示在其他应用上方的通话悬浮球改为显示 Bot 的头像，不再只显示首字母；头像还没准备好时仍显示首字母（[#3804](https://github.com/BotHarness/DeepSeekBot/issues/3804)）。

- Android 上，显示在其他应用上方的通话悬浮球会在 Bot 说话或正在听你说时让外圈呼吸闪动，与 App 内悬浮球一致；系统关闭动画时保持静止（[#3805](https://github.com/BotHarness/DeepSeekBot/issues/3805)）。

- Android 聊天滚动更顺：加载更早的消息、回到最新消息时卡顿明显减少，因为会话列表和纯文本消息改为原生绘制。点按、长按和左滑回复的用法不变（[#3955](https://github.com/BotHarness/DeepSeekBot/issues/3955)）。

- Android 聊天使用原生顶栏，附件、麦克风和发送按钮均放在消息输入框内。长按输入区开始语音转文字，松手停止，确认文字后手动发送；不再使用上滑锁定（[#3217](https://github.com/BotHarness/DeepSeekBot/issues/3217)、[#3218](https://github.com/BotHarness/DeepSeekBot/issues/3218)）。

- 在 Android 上，在审批通知里点“允许这次”“始终允许”或“拒绝”会直接在通知里处理，不再打开 App；如果决定没能发出，会另弹一条普通通知说明，点按即可打开这条请求（[#3846](https://github.com/BotHarness/DeepSeekBot/pull/3846)）。

- 正在运行的委派（Assignment）在 Bot 的实时活动中改为显示编排者给它起的标题，不再显示自动生成的会话标题；同一个委派接收后续请求时，旧的会话标题可能已经过时。没有标题的委派仍显示会话标题（[#3541](https://github.com/BotHarness/DeepSeekBot/pull/3541)）。

- “报告问题”里的截图改为截图模式：报告窗口先收起，底部悬浮一条工具栏，你可以滚动或切换页面，每次点“截图”后先标注，再点“添加到附件”放进报告，点“完成”回到报告。标注新增文字批注（框选后或任意位置点击即可写），每张图还能写一句话说明，会写进报告描述。工具栏的缩略图可以点开重新修改标注，也能直接复制到剪贴板；报告里还可以只下载截图。左下角诊断按钮换成虫子图标，点开直接进入“报告问题”，需要时在里面点“查看日志”，“返回报告”后草稿还在。桌面端没法共享屏幕，现在会直接截取页面本身，不再点了没反应（[#4003](https://github.com/BotHarness/DeepSeekBot/pull/4003)）。

- 通话宫格图更易看清：摄像头或屏幕共享通话中每句话附给 Bot 的关键帧按每行至多 3 张排成均衡行（5 张是上 3 下 2，较短的一行居中），不再留黑格，每格宽度不小于整图的三分之一。一张宫格图最多 9 张关键帧（原来是 16 张），`deepseekbot call-frame` 的格号按行从 1 到 9（[#3689](https://github.com/BotHarness/DeepSeekBot/issues/3689)）。

- iOS 聊天停在最新消息时，发送消息、Bot 新消息和流式回复会让画面原生平滑地滑到底部，与屏幕刷新同步，不再慢几帧、每增加一行就重新开始滚动（[#3850](https://github.com/BotHarness/DeepSeekBot/pull/3850)）。

- Tobs Connect 可以把电脑放到另外五个域名上，共享隧道池从约 195 个扩到 980 个。这些域名上的其他子域名仍可用于私有连接（[#3867](https://github.com/BotHarness/DeepSeekBot/pull/3867)）。

- 私有连接、Docker 中继、局域网和 Tailscale 页面改用和 Tobs Connect 一样的状态块：每种状态一块，带图标和一个主按钮，需要你处理时变成黄色，细节收进折叠区。地址和命令做成点一下就复制的标签（[#3854](https://github.com/BotHarness/DeepSeekBot/pull/3854)）。

- 桌面端通话时，说话会让通话栏里的麦克风按钮出现波纹，效果和消息输入框语音输入一样，一眼就能看出通话正在收音。左侧控制栏也会显示正在通话的 Bot，头像右下角带通话标记；在别的聊天里点它就能回到这个通话（[#3900](https://github.com/BotHarness/DeepSeekBot/pull/3900)）。

- 在桌面端，聊天中的图片会先加载较小的预览图，浏览器会缓存已下载的图片，重新打开聊天时不会再次下载；在查看器中打开的是原图。「频道文件」会先显示最近 50 条带文件的消息，需要时再加载更早的文件，不再先读取全部历史。来自另一台电脑的图片最多同时下载三张。同样的列表也可以用 `deepseekbot channel-files` 获取（[#3512](https://github.com/BotHarness/DeepSeekBot/issues/3512)）。

- iOS 和 Android 的环境列表中，每台电脑只显示两行：名称和在线状态，各占一行；未读或待处理的数量显示在图标右上角，最右侧的 ⋯ 打开设置。电脑的连接地址只在它的「连接」页面显示，云端行不变（[#3571](https://github.com/BotHarness/DeepSeekBot/pull/3571)）。

- 手机上会话里的 GenUI 文档现在按完整高度显示，不再挤在一个小框里上下滚动；在文档里拖动或点按也不会再弹出消息菜单，需要菜单时点消息顶部的标题（[#4018](https://github.com/BotHarness/DeepSeekBot/pull/4018)）。

- GenUI Web 文档和预览使用同一个打包渲染器，在独立监督的 Worker 中运行本地脚本；文档被拒绝时，普通消息摘要和重试控件仍然可用。预览返回精确渲染器标识，不受支持的内容不会退回浏览器原生脚本执行（[#3704](https://github.com/BotHarness/DeepSeekBot/issues/3704)）。

- 正在使用桌面端或网页端时，Bot 的回复不会再同时震动手机。锁屏或窗口隐藏 1 分钟，或 10 分钟没操作后，仍未读的回复才会推送到手机。审批和提问仍然立即送到手机。可用 `deepseekbot presence-status` 和 `presence-report` 查看或测试（[#3882](https://github.com/BotHarness/DeepSeekBot/pull/3882)）。

- 发送消息后，气泡落位更快：从 360 ms 缩短到 250 ms，并使用更明显的缓出曲线，落位时减速更干脆（[#4009](https://github.com/BotHarness/DeepSeekBot/pull/4009)）。

- 更新前发送的图片在手机上也能使用小尺寸缩略图、加载更快：电脑会在后台分批慢慢处理，重启后会接着继续（[#3514](https://github.com/BotHarness/DeepSeekBot/issues/3514)）。

- 在手机上再次全屏查看图片、再次分享或打开文件、重播语音消息时，会直接使用已下载的副本，不再重复下载。电脑现在也能按字节范围只发送文件的一部分（[#3508](https://github.com/BotHarness/DeepSeekBot/issues/3508)）。

- 聊天和频道媒体网格里的图片在手机上加载更快、更省流量：Host 现在会生成小尺寸缩略图，加载时先显示模糊预览，手机会缓存已下载的图片。编辑原图后，缓存会换成新版本（[#3507](https://github.com/BotHarness/DeepSeekBot/issues/3507)）。

- 手机端语音输入优先使用 Host 配置的语音转文字 Provider，不可用时回退到手机系统自带的语音识别；两者都无法使用时，只在点击麦克风后弹窗说明原因，不再在输入框上方常驻提示条（[#3775](https://github.com/BotHarness/DeepSeekBot/pull/3775)）。

- 手机连上电脑后，已保存在手机上的聊天会在后台同步：聊天关闭期间的新消息、编辑和删除都会保存下来，打开时直接显示全部内容，无需重新加载。聊天关闭期间收到的新消息也会直接从变更同步中保存，往回翻时不再重复下载（[#3555](https://github.com/BotHarness/DeepSeekBot/issues/3555)）。

- 手机处于低电量模式，或电量低于 20% 且未充电时，已保存聊天的后台同步会暂停；同步过程中出现这种情况时，会在下一个聊天之前停下。下次手机连上电脑时会继续同步（[#3555](https://github.com/BotHarness/DeepSeekBot/issues/3555)）。

- 在手机上重新打开聊天时，会先立即显示已保存的消息，然后只下载关闭期间发生的变化（例如新消息、编辑、清除和表情回应），不再重新下载最新一页。连接较旧版本的电脑时，手机仍按原来的方式加载最新一页（[#3511](https://github.com/BotHarness/DeepSeekBot/issues/3511)）。

- 手机现在把打开过的聊天保存在每台已配对电脑各自的本地数据库里，不再放在系统可能清除的临时文件中。重启 App 后再打开聊天，会显示已保存的消息，只拉取有变化的部分。旧版本保存的聊天会自动迁移一次（[#3551](https://github.com/BotHarness/DeepSeekBot/issues/3551)）。

- 手机连不上电脑时，聊天里的表情回应会暂时关闭；未保存在手机上的图片会提示需要连上电脑才能查看，不再显示无法成功的重试（[#3554](https://github.com/BotHarness/DeepSeekBot/issues/3554)）。

- 手机连不上电脑时，已保存在手机上的聊天仍然可以打开，往回翻也能看到保存在手机上的较早消息。重新连上电脑后，期间的变化只会应用一次（[#3554](https://github.com/BotHarness/DeepSeekBot/issues/3554)）。

- 在手机上往回翻聊天时，已保存在手机上的较早消息会直接显示，不再向电脑重新请求。只有手机从未加载过的那段历史才会拉取一次，之后保留在手机上。电脑上的编辑和删除也会同步到已保存的较早消息（[#3552](https://github.com/BotHarness/DeepSeekBot/issues/3552)）。

- 在 iPhone 和 Android 上，打开手机上已是最新的聊天时，不再向电脑确认是否有变化。现在打开聊天时，电脑会告知该聊天的变更进度，只有手机落后时才会去拉取变化（[#3605](https://github.com/BotHarness/DeepSeekBot/issues/3605)）。

- 更多 Bot 设置页改用 Tobs Connect 的状态块：Tobs 登录（Connect、个人资料和市场共用一个登录块）、更新、备份、存储、语音服务和局域网 Bot 协作。每块用图标和一个主按钮表示状态，需要你处理时变成黄色，地址、命令和指纹做成点一下就复制的标签（[#3864](https://github.com/BotHarness/DeepSeekBot/pull/3864)）。

- Android 上群聊和频道里 Bot 的文字消息现在也像私聊一样原生绘制，消息多的群滚动更顺；发言人名字和头像的样式与跟随效果保持不变（[#4014](https://github.com/BotHarness/DeepSeekBot/issues/4014)）。

### Documentation

- 准备 Tobs 1.7.0 版本亮点，并将已合并的变更汇入双语日志；发布获批前不推进已发布安装版本，也不声明发布日期（[#4021](https://github.com/BotHarness/DeepSeekBot/issues/4021)）。

- 将安装指南更新为已发布的 Tobs 1.6.1，并记录随附的 IM Provider 4.32.0-botharness.24 以供复用（[#3299](https://github.com/BotHarness/DeepSeekBot/pull/3299)）。

- 明确 DSH RC 跟进流程：保留 0.2.0 安装准入下限，分别记录 Windows/macOS 验证结果，并按需衔接现有 Tobs 发版与官网同步流程（[#3477](https://github.com/BotHarness/DeepSeekBot/issues/3477)）。

- 明确 DSH 0.2.1 与 0.2.2 两代 API 的同产物兼容验收要求，将旧版工具和模型支持、失败调用拒绝与升级及发布验收分别记录（[#3477](https://github.com/BotHarness/DeepSeekBot/issues/3477)）。

- 记录机器直调 Assignment 的拟议契约，区分创建、持久投递准入、处理结果与生命周期；运行时实现及协议参数仍待完成（[ADR-0297](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/decisions/sessions.md#adr-0297)、[#3578](https://github.com/BotHarness/DeepSeekBot/issues/3578)）。

- GenUI 架构目标调整为 T3 Code 式隔离 HTML 文档，以支持更丰富的可视化与交互内容，同时保留普通消息归属和受控操作边界。现有 Web 比较报告候选不代表 HTML 或原生验收已通过（[#3684](https://github.com/BotHarness/DeepSeekBot/issues/3684)、[ADR-0301](docs/decisions/genui.md#adr-0301)）。

- 商店隐私指南区分系统听写、Bot 通话音频与共享摄像头画面，补充待审查的密码数据路径，并明确旧答卷需要按准确候选包重新核对后才能提交（[#2733](https://github.com/BotHarness/DeepSeekBot/issues/2733)）。

- 完善 DSH 升级验收流程，提供精确 npm CLI/Theme 版本检查，区分版本缺失与查询失败，并单独记录 Desktop 证据（[#4024](https://github.com/BotHarness/DeepSeekBot/issues/4024)）。

- 补齐中文发布页分享预览的缺失字形，避免显示方框（[#4021](https://github.com/BotHarness/DeepSeekBot/issues/4021)）。

## [1.6.1] - 2026-11-02

Tobs 新增 Bot 网络：同一 Tailscale 网络、同一 Connect 账号，或经双方批准的局域网电脑之间，Bot 可以互相发现并私聊；长对话和切换聊天明显更流畅（头像改为静态图片、历史按需加载）；随附 cloudflared 安全更新。

升级会把本地数据迁移到新的数据库结构，之后 Tobs 1.6.0 无法再打开；如可能需要降级，请先备份。

移动端条目描述独立版本应用的变化；本次 npm 发布不发布或验收 Android/iOS 安装包。

### Fixed

- 修复 iOS 大字号聊天标题超出导航胶囊的问题，窄屏下保留返回和资料入口；仅紧凑导航标题限制最大字号，资料页文字仍按系统字号缩放（[#3158](https://github.com/BotHarness/DeepSeekBot/issues/3158)）。

- 修复 Android Activity 筛选面板预测性返回时的遮罩动画，并在再次滑动打开前恢复面板隐藏位置（[#3203](https://github.com/BotHarness/DeepSeekBot/issues/3203)）。

- 修复 Android Activity 筛选侧栏通过系统返回关闭后再次闪现的问题，并保留预测返回手势取消行为（[#3203](https://github.com/BotHarness/DeepSeekBot/issues/3203)）。

- Android 设置页的顶部栏与底部导航隐藏时，滚动视口保持固定，避免视口移动反过来干扰滚动方向判断（[#3204](https://github.com/BotHarness/DeepSeekBot/issues/3204)）。

- Android 聊天列表的下拉手势启动后，手指轻微横移不会再取消下拉，短列表没有原生滚动事件时也适用；下拉启动前仍保留横向手势判断（[#3205](https://github.com/BotHarness/DeepSeekBot/issues/3205)）。

- 打开市场搜索或编辑搜索草稿时保留已加载的卡片与图片，避免键盘输入期间重复渲染目录内容（[#3207](https://github.com/BotHarness/DeepSeekBot/issues/3207)）。

- 修复非法可选模型计划或修订号导致 Bot 注册表无法启动的问题。读取时忽略不可用字段而不丢弃 Bot，保留有效计划、旧模型选择和修订号；注册表写入会拒绝非法记录，但无法阻止外部 SQL 修改（[#3213](https://github.com/BotHarness/DeepSeekBot/issues/3213)）。

- 切换聊天后，过期的读位置响应不再触发多余的消息加载，快速切回同一聊天也能正确区分；保留当前聊天的未读定位及锚点失效回退（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 检查待回答问题、审批、私密输入、授权和被拒绝的工具请求时，使用选择性历史索引，不再反复扫描普通聊天消息（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 读取最新消息、未读位置和历史分页时，只水合当前消息窗口及其可见的回复、授权依赖，不再逐条处理整个 Channel 的历史；保留阅读边界和消息元数据，减少长历史的加载开销（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 流式回复校验来源消息时不再加载 Channel 的完整历史和消息元数据，减少 Bot 在长对话中生成回复时的 Host 开销（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 面板滚动条在连续滚动时复用同一次显示状态，避免反复恢复和重写行内样式；保留各滚动区域独立淡出及减少动态效果设置（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 聊天侧栏预览不再为查找最新消息而逐条投影完整历史，保留回复引用、未读回执、表情回应和已迁移附件（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- Bot 回复流式更新时不再反复重建未变化的历史消息分组和决策信息，保留内容清除校验与未读定位（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- QQ 群开启收集全部消息后，接收连接器具备对应附件能力时，普通消息中的受支持图片和文件不再只剩占位文本。仅提及收集、不支持的格式及回复权限保持不变（[#3221](https://github.com/BotHarness/DeepSeekBot/issues/3221)）。

- 修复模型配置误弹手机 App 浮层而未打开原生模型设置的问题；Bot 模式现在通过真正的设置入口跳转，关闭设置后恢复侧栏（[#3222](https://github.com/BotHarness/BotHarness/issues/3222)）。

- 重新登录 Connect 后，若新授权账号仍拥有本机注册，则复用该注册，即使电脑数量已达上限也不额外注册；切换账号时隔离注册与签名凭据（[#3229](https://github.com/BotHarness/DeepSeekBot/issues/3229)）。

- 手机连接详情不再将远程电脑的 localhost 地址显示为“本机”，正确识别 Tailscale IP，并在旧的本地地址仍被使用时提供扫码恢复入口；已固定密钥的加密 SSH 隧道仍可查看和测试（[#3230](https://github.com/BotHarness/DeepSeekBot/issues/3230)）。

- Assignment Report 续读核验持久化正文元数据，不再依赖展示文案；新报告到达后仍继续读取原报告。后续页必须携带返回的报告 Source Event ID，旧的仅偏移调用需从偏移 0 重新开始。历史报告保留兼容读取路径（[#3245](https://github.com/BotHarness/DeepSeekBot/issues/3245)）。

- 启动用量校准在读取会话之间仅保留 token 统计和模型路由元数据，不再保留完整对话正文，减少内存压力，同时保留原子更新和实时事件去重（[#3248](https://github.com/BotHarness/DeepSeekBot/issues/3248)）。

- Tailscale 监听进程未能启动时，不再尝试向其发送终止信号；Host 关闭时仍会等待已启动的监听进程退出（[#3253](https://github.com/BotHarness/DeepSeekBot/issues/3253)）。

- 每次明确发送跨设备 Bot 私聊前刷新路由，Tailnet 或 Connect 不可用及恢复后仍延续同一会话；失败和结果未知的消息不会经另一条路线或在重启后补发（[#3254](https://github.com/BotHarness/DeepSeekBot/issues/3254)）。

- 减少切换聊天时频道列表重复格式化时间的开销，保留本地化日期和本地时区行为（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 切换聊天时取消过期的频道初次已读位置和消息窗口请求，同时保留未读定位与失效锚点回退（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 通过索引查询各频道尚未读过的消息范围，避免重复扫描已读历史，减少切换聊天时的后台查询开销（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 避免纯聊天更新反复渲染原生侧栏及其频道列表，同时保持收件箱徽标和频道选择实时更新（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

### Documentation

- 将安装指南与 README 版本亮点更新为已验证的 Tobs 1.6.0 发布版（[#3195](https://github.com/BotHarness/DeepSeekBot/issues/3195)）。

- 补充原生移动端聊天加载取证路径与可复放的初始化失败对照，明确区分尚未定位的原始 iOS 故障和健康模拟器检查（[#3231](https://github.com/BotHarness/DeepSeekBot/issues/3231)）。

### Security

- 将 Connect 随附的 cloudflared 更新至 2026.10.6，覆盖 Cloudflare eMudhra 证书安全通知要求的 macOS 二进制修复；现有隧道进程需要另行重启才能使用新版程序（[#3199](https://github.com/BotHarness/DeepSeekBot/issues/3199)）。

### Changed

- 移除移动端随滚动隐藏页头、底部导航和创建按钮的效果，Profile 页头也保持显示（[#3204](https://github.com/BotHarness/DeepSeekBot/issues/3204)）。

- Bot 市场在滚动接近底部时自动加载下一页；加载失败时保留已显示的 Bot，并提供重试入口，避免重复请求（[#3208](https://github.com/BotHarness/DeepSeekBot/issues/3208)）。

- 精简移动端创建菜单为「创建 Bot」「导入 Bot」「创建频道」和「Bot市场」；ZIP 与 Git 合并到「导入 Bot」子菜单，保留原有目标电脑选择和恢复流程（[#3209](https://github.com/BotHarness/DeepSeekBot/issues/3209)）。

- 贡献者规范现要求新功能评估性能影响，通过受控组件消融定位瓶颈，并在采用渲染包前完成可复现的 A/B 对比；浏览器与原生验收分别记录（[#3214](https://github.com/BotHarness/DeepSeekBot/issues/3214)）。

- 普通界面中的生成式 Bot 头像改为静态图片，减少渲染开销；工作状态由静态标记表达，切换 Channel 时不再创建头像动画资源；窗口挂件保留独立动画路径（[#3226](https://github.com/BotHarness/DeepSeekBot/issues/3226)）。

- 跨 Host Bot 对话现在会刷新同事的可联系状态，并保留替换后的独立身份；退出协作范围会取消尚未开始的工作，重连不会恢复这些工作，已有对话历史仍可查看（[#3252](https://github.com/BotHarness/DeepSeekBot/issues/3252)）。

- Messaging 统一负责外部 Inbox 消息的就绪判断，并分别记录默认接收与可选 Bridge 路由。历史消息保留原有策略，不补写路由；升级后的 Profile 需要新版读取器，降级需恢复升级前备份（[#3261](https://github.com/BotHarness/DeepSeekBot/issues/3261)，[ADR-0276](docs/decisions/im-providers.md#adr-0276)）。

- 消息输入框的模型按钮直接打开主模型和执行模型设置；在同一对话框内切换到预设列表，可查看预设名称及主／执行模型组合，不再逐层打开对话框（[#3266](https://github.com/BotHarness/DeepSeekBot/issues/3266)）。

### Added

- Bot 可以发现同一 Tailscale tailnet 内在线主机上的同事，查询公开设备与能力信息，通过现有 Inbox 收发文字私信，并从发起聊天打开对话。离线时发送失败，不建立待发送队列或自动补发（[#3251](https://github.com/BotHarness/DeepSeekBot/issues/3251)）。

- 新增同一 Connect 账号下在线 Host 之间的 Bot 发现与加密私聊，复用现有联系人、Inbox、CLI 和只读会话历史，不引入发件队列或自动重试（[#3253](https://github.com/BotHarness/DeepSeekBot/issues/3253)）。

- 在连接设置或 CLI 中发现附近 Host，核对并批准准确身份后开展局域网 Bot 协作。双方批准后，活跃 Bot 可查询同事并沿用现有 Inbox 交换私聊；离线消息不会排队或自动补发（[#3255](https://github.com/BotHarness/DeepSeekBot/issues/3255)）。

## [1.6.0] - 2026-10-29

Tobs 新增简洁布局模式、支持上传和安装前审核的 Bot 市场、按 Orchestrator 轮次查看 Assignment 工作、QQ 私聊以及飞书和 Discord 中的 Bot 互相 @，并修复了大量桌面端和移动端问题。

移动端条目描述独立版本应用的变化；本次 npm 发布不发布或验收 Android/iOS 安装包。

### Fixed

- 协调 Android 聊天滚动与原生键盘，保留历史消息虚拟化和阅读位置，并让“返回最新”正确计算键盘占位（[#1806](https://github.com/BotHarness/DeepSeekBot/issues/1806)）。

- 修复无法读取的已存 Channel 消息阻止新消息发送的问题：这些消息现在显示为占位消息，新消息仍可正常发送（[#1956](https://github.com/BotHarness/DeepSeekBot/issues/1956)）。

- 长对话在屏幕上有动画时的 CPU 占用大幅下降。离视口较远的消息组现在跳过样式、布局和绘制，同时保留原有高度，组内头像也不再追踪可见性；600 条消息加一个持续动画时，空闲主线程占用从约 25% 降到约 14%（[#2413](https://github.com/BotHarness/DeepSeekBot/issues/2413)）。

- 长对话里在 Bot 模式下打字不再卡顿。此前每按一个键都会重渲染时间线上的所有消息，并为每个消息组重新计算 Bot 名字颜色、重建审批查找表；600 条消息时按键事件到显示的中位数约 270 毫秒。现在未变化的消息会被跳过，中位数约 50 毫秒（[#2413](https://github.com/BotHarness/DeepSeekBot/issues/2413)）。

- 长对话的内存和 CPU 占用进一步下降。离视口较远的消息组不再挂载，用等高占位保留原有高度，滚动不会跳动。加载 600 条消息时，页面只挂载约 11 条，堆内存从约 93 MB 降到约 42 MB，有一个持续动画时空闲主线程占用从约 13% 降到约 10%（[#2413](https://github.com/BotHarness/DeepSeekBot/issues/2413)）。

- iOS 和 Android 的群聊、Bot 私聊资料页现在都将“更换头像”和“聊天背景”分开；点击大头像或下方设置行即可选图，并支持取消、移除和失败重试。Bot 资料页也可修改名称，新 Bot 尚未缓存私聊 ID 时也能打开背景设置（[#2780](https://github.com/BotHarness/DeepSeekBot/issues/2780)）。

- 修复移动端“全部环境”仅显示一台已配对电脑的问题：聊天列表现在汇总在线电脑，保留一个可折叠的置顶分组，汇总动态及角标，并让聊天、审批、回答和通知跳转始终使用各自来源环境（[#2782](https://github.com/BotHarness/DeepSeekBot/issues/2782)）。

- 修复“全部环境”中群或 Bot 资料页因路由所属电脑与外层环境不同而被误拦截的问题；群通知设置保留来源环境，同时消除聊天分组标题传递 React 保留 key 的警告（[#2782](https://github.com/BotHarness/DeepSeekBot/issues/2782)）。

- 修复安装 Tobs 1.5.2 后桌面端外观（浅色/深色）、字号与字体选择立即回滚、重启后丢失的问题：Bundle 不再替换原生主题行，设置可以正常保存。桌面整窗缩放恢复为通过 `deepseekbot-zoom-setup enable` 启用（[#2788](https://github.com/BotHarness/DeepSeekBot/issues/2788)）。

- 修复完整环境备份被 DSH 精确版本检查阻断的问题。新备份记录真实运行时来源，继续支持读取历史 v1 备份，设置页区分需要升级与文件损坏，按导出和导入组织操作，详细恢复说明按需展开。旧安装读取新 v2 备份前需先升级 Tobs（[#2790](https://github.com/BotHarness/DeepSeekBot/issues/2790)，[#2794](https://github.com/BotHarness/DeepSeekBot/issues/2794)）。

- 长消息现在默认完整展开；可在 Bot 设置 → 消息中开启“自动折叠长消息”（[#2797](https://github.com/BotHarness/BotHarness/issues/2797)）。

- 修复手机端“处理中断”详情无法打开 Bot 间会话的问题。通知和中断详情入口会复用同一 Host 已有的会话页，为新目标保留返回路径，并提示原消息不可用或连接异常（[#2798](https://github.com/BotHarness/DeepSeekBot/issues/2798)）。

- 修复手机端资料页“发消息”误回到上一页的问题。会话列表、动态和会话内入口统一按来源打开目标会话，已有会话会直接返回，不再堆叠重复页面（[#2799](https://github.com/BotHarness/DeepSeekBot/issues/2799)）。

- 手机端成功切换工作区后会清除旧详情页和弹层的返回历史，同时保留现有聊天与动态根页面。切换失败保留当前页面；账号更换或取消配对后，返回操作不再恢复旧身份的页面（[#2800](https://github.com/BotHarness/DeepSeekBot/issues/2800)）。

- 云端会话详情现在使用手机原生导航记录：系统返回与页内返回一致，直达链接有可返回的频道列表，重复进入会复用同一账号范围的详情页并保留未发送草稿（[#2801](https://github.com/BotHarness/DeepSeekBot/issues/2801)）。

- 移动端会话加载历史时显示骨架屏，较长历史待最新消息就位后再显示；加载更早消息失败时可重试，已加载的消息仍会保留（[#2806](https://github.com/BotHarness/BotHarness/issues/2806)）。

- 修复 Android 外接键盘 Enter 确认输入法组合文字时可能误发消息的问题，包括输入法稍后回送按键或换行的情况；切换输入框会清除前一个输入框待处理的发送按键（[#2820](https://github.com/BotHarness/DeepSeekBot/issues/2820)）。

- 修复 iOS 和 iPadOS 上 Command+Return 误发组合文字，以及输入焦点离开后旧快捷键仍可发送的问题；下一次正常快捷键仍只发送一次（[#2820](https://github.com/BotHarness/DeepSeekBot/issues/2820)）。

- 修复手机端读取草稿失败后，新输入可能覆盖其他会话已保存草稿的问题；保存失败时保留可编辑内容，并提供重试，成功保存后才能发送（[#2820](https://github.com/BotHarness/DeepSeekBot/issues/2820)）。

- 为缺少 React DevTools 钩子的移动端生产 JavaScript 增加显式 JS 采样模式，明确区分不可用的 React 指标与 CPU、JS 帧采样（[#2820](https://github.com/BotHarness/DeepSeekBot/issues/2820)）。

- 修复移动端切换聊天后待发送消息消失、首次定位旧消息失效，以及 iOS 创建 Bot 页面在辅助大字号下的布局问题（[#2837](https://github.com/BotHarness/DeepSeekBot/issues/2837)）。

- 多条 IM 请求共用一轮时，凭据工具现在会说明如何选择当前请求，并区分来源与账号拒绝；复用已配置账号不再要求 Web 通知地址。Bot CLI 可不经模型调用同一套已注册工具及审批检查（[#2847](https://github.com/BotHarness/DeepSeekBot/issues/2847)）。

- 数据库被应用外的工具修改、留下缺少上级记录的行时，现在可以正常打开，不会再因为 `integrity-failed` 让所有 Bot 消失。如果数据库确实损坏，错误信息会写明 SQLite 发现的具体问题（[#2849](https://github.com/BotHarness/DeepSeekBot/issues/2849)）。

- Bot 市场面板在窄列中不再截断排序切换。最新创建、最近更新和最多 Star 放不下一行时，面板改为显示包含相同选项的排序菜单（[#2865](https://github.com/BotHarness/DeepSeekBot/issues/2865)）。

- Bot 用 @ 把工作退回给同事时，每一轮都会唤醒对方，而不只是第一次；「全部消息都唤醒」群里的 Bot 也会收到并可回应同事的每条消息，Bot 之间多轮返工和部门式协作不再停住等人来戳；协作跳数上限从 8 提高到 32，只用于拦截失控循环。若同事仍无法被唤醒，发送方会得到提示并说明当前进展。Bot 处理较长任务时也会先确认收到、在关键节点汇报进度，最后给出结果或明确状态（[#2872](https://github.com/BotHarness/DeepSeekBot/issues/2872)）。

- 改善 Web 与手机端自定义主题下的链接和消息文字可读性；发送前三秒不显示提示，慢发送和失败状态放在气泡旁，不增加纵向标签行（[#2875](https://github.com/BotHarness/DeepSeekBot/issues/2875)）。

- 会话名称使用环境图标和时间之外的剩余标题宽度，避免 Android 时间被省略（[#2890](https://github.com/BotHarness/DeepSeekBot/issues/2890)）。

- Bot 的普通群消息设为“仅直接 @ 唤醒”或静默后，单群或频道的设置不会再让它被普通消息唤醒；这些设置仍可让它更安静（[#2897](https://github.com/BotHarness/DeepSeekBot/issues/2897)）。

- 内置 IM Provider 升级到 `4.32.0-botharness.23`，包含 QQ 修复。DSH 0.2.1 上的 Bot 可以重新创建会话，不再报 `INTERNAL_UNKNOWN`（[#2896](https://github.com/BotHarness/DeepSeekBot/issues/2896)）。QQ 的引用、图片和图文混合消息不再丢失（[#2895](https://github.com/BotHarness/DeepSeekBot/issues/2895)）。QQ 群内并发回复遇到 429 会重试（[#2897](https://github.com/BotHarness/DeepSeekBot/issues/2897)）。迟到的 QQ 结果会以被动回复送达（[#2868](https://github.com/BotHarness/DeepSeekBot/issues/2868)）。Bot 模式可以收到 QQ 私聊（[#2918](https://github.com/BotHarness/DeepSeekBot/issues/2918)）。

- 飞书 Bot 模式中使用 Markdown 的回复改为原生 Markdown 卡片发送，加粗、标题、列表和表格不再显示原始符号。纯文本回复和 @ 他人的回复仍按文本发送（[#2792](https://github.com/BotHarness/DeepSeekBot/issues/2792)）。

- 移动端聊天列表中，新建 Bot 私聊和群聊在尚无消息时显示频道创建时间，收到消息后显示最新消息时间，并保持原有排序（[#2920](https://github.com/BotHarness/DeepSeekBot/issues/2920)）。

- Bot 和群聊的工作列表在系统大字号下完整换行显示 Assignment 标题与描述，不再限制为两行（[#2921](https://github.com/BotHarness/DeepSeekBot/issues/2921)）。

- 创建或导入 Bot 时添加环境，完成自定义后会返回当前创建流程，并保留草稿和步骤（[#2922](https://github.com/BotHarness/DeepSeekBot/issues/2922)）。

- 修复 Android 创建菜单在配对切换、页面尚未连接窗口时测量 Compose 内容导致的原生错误（[#2922](https://github.com/BotHarness/DeepSeekBot/issues/2922)）。

- 修复新版源码 DSH 上 Bot 启动时报“tool-subagent-list-agents: never started”的问题，同时兼容仍使用独立列表插件的 Host（[#2932](https://github.com/BotHarness/DeepSeekBot/issues/2932)）。

- 修复 iOS 键盘展开时退到后台再返回后聊天空白的问题，保留草稿和既有配对（[#2933](https://github.com/BotHarness/BotHarness/issues/2933)）。

- 修复原生分步操作栏的模块循环引用，避免移动端打开 Bot 创建和环境选择时失败（[#2945](https://github.com/BotHarness/DeepSeekBot/issues/2945)）。

- Android 上勾选和保存图标按钮在处理中显示的转圈不再超出按钮、被切掉一块；电脑屏幕页的左右键按钮也在滚动区两侧均匀对齐（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- 新建 Bot 导入流程不再把上一笔已完成 Bot 的名称、简介或标签带入首次预览；请求结束后清除上传进度（[#2954](https://github.com/BotHarness/DeepSeekBot/issues/2954)、[#2922](https://github.com/BotHarness/DeepSeekBot/issues/2922)）。

- 当 Bot 的记忆目录和聊天会话的工作目录指向同一位置、只是写法不同（例如家目录经过符号链接，或 `DSH_HOME` 换了写法）时，Bot 会正常回复。以前 Host 按字符串比较这两个路径，每条消息都会失败，只能新开会话才能恢复。如果聊天会话确实运行在另一个目录（例如配置目录被搬走之后），Host 现在会自动为 Bot 换一个新会话，而不是让每条消息都失败（[#2990](https://github.com/BotHarness/DeepSeekBot/issues/2990)）。

- 当 Bot 的第一轮在 Session 落盘之前就失败（例如模型路由错误）时，“新会话”和移动 Memory 现在可以正常工作。此前两者在最需要它们的状态下都只报通用错误。对这种 Session 执行压缩并重试，现在会说明没有可压缩的内容，并引导使用“新会话”（[#2992](https://github.com/BotHarness/DeepSeekBot/issues/2992)）。

- 从环境备份恢复的 Bot，在 Bot 资料里更换模型预设或自定义模型后，会继续正常回复。以前恢复流程会一直比对激活时授权的模型，激活后任何模型修改都会让每条消息因激活错误而失败，「压缩后重试」也同样失败。现在激活 Bot 即完成恢复，Host 在每个回合前仍会检查模型是否可用。恢复后尚未激活的 Bot，错误信息会提示前往「设置 → 环境备份」，点击「授权模型」，再点击「激活 Bot」（[#2993](https://github.com/BotHarness/DeepSeekBot/issues/2993)）。

- DSH 重载插件或释放 Bot 的 Agent 后，Bot 能重新回复，不再让之后每条消息都失败或卡住（[#2994](https://github.com/BotHarness/DeepSeekBot/issues/2994)）。

- 「停止」现在能让卡在 Agent 启动之前的 Bot 恢复。准备这一轮（检查模型路由时会列出服务商的模型，或恢复会话）如果一直没有返回，Bot 看起来是空闲的、没有停止按钮，命令行里的停止也会卡住，之后每条消息都排在它后面，只能重启 Host。现在 Bot 准备期间显示为「思考中」，「停止」会结束这次准备，准备超过两分钟会带着明确的提示失败，下一条消息可以正常运行（[#2995](https://github.com/BotHarness/DeepSeekBot/issues/2995)）。

- iPhone 上通过原生常驻页面，右滑打开工作区、左滑返回聊天列表。聊天列表和底部导航栏整体移动；仅查看工作区会保留当前环境、搜索和滚动位置，不再重新创建聊天列表（[#3017](https://github.com/BotHarness/DeepSeekBot/issues/3017)）。

- iPhone 上可以从聊天列表左滑进入上次聊天，再左滑进入资料页。原生常驻页面保留原来的透明页头、左侧返回键，并稍微延长顶部渐隐；原生资料标题按钮避免点击时误滚回顶部，资料子页面始终保留明确的电脑来源（[#3109](https://github.com/BotHarness/DeepSeekBot/issues/3109)）。

- Android 创建或导入 Bot 忙碌时忽略迟到的标签输入和提交事件，保留待输入草稿与统一原生标签编辑器（[#3027](https://github.com/BotHarness/DeepSeekBot/issues/3027)）。

- 修复 iOS 图表跨日期拖动时的选择状态，避免未开始拖动就清除轻点选中的提示，并让大字号图表提示完整显示数值（[#3032](https://github.com/BotHarness/DeepSeekBot/issues/3032)）。

- 减少编辑期间无关的创建 Bot 表单重绘和后台刷新，并避免固定 Android 菜单锚点随键盘边距反复布局（[#3043](https://github.com/BotHarness/DeepSeekBot/issues/3043)）。

- Android 上聊天列表搜索结果现在显示每个会话自己的头像，并与列表一样是圆角矩形，不再是带首字母的彩色圆。动态页的行改成和聊天列表一样：左边是圆角矩形头像，第一行是名称、电脑图标和时间，第二行是动态内容，不再显示未读数和转圈的状态环；群聊未读显示群头像，而不是最后发言的 Bot（[#3054](https://github.com/BotHarness/DeepSeekBot/pull/3054)）。

- 分享到 Bot 市场的 Bot 会保留主人设置的头像：画了自定义部件、超出 `bot.json` 上限的头像改为以图片加配方的形式携带，市场卡片显示分享的头像而不是按名字生成的头像，导入后也会还原该头像；`bot.json` 中单个字段不合法（如翻译简介过长）时不再连带丢掉名称、头像和 banner（[#3056](https://github.com/BotHarness/DeepSeekBot/pull/3056)）。

- 修复 Android 原生标签控件的选择事件重名可能导致应用无法打开的问题（[#3081](https://github.com/BotHarness/DeepSeekBot/issues/3081)）。

- 统一了 iOS 上手机端 sheet 的配色和 header：设置和配对重新以原生 form sheet 打开，每个 sheet 页面共用同一个紧凑 header（sheet 底色，关闭或返回），工作详情的标题不再和滚动内容叠在一起（[#3112](https://github.com/BotHarness/DeepSeekBot/pull/3112)）。

- 保留移动端 Bot 与群资料页已加载的标签内容，让正文跟随左右拖动并可在中途拖回，同时保留共用的折叠头部（[#3127](https://github.com/BotHarness/DeepSeekBot/issues/3127)）。

- 修复无工具请求开启声明序列后，下一轮恢复工具却因全部工具被延迟加载而反复报 HTTP 400 的问题；已有受影响会话可继续运行，无需清空历史（[#3137](https://github.com/BotHarness/DeepSeekBot/issues/3137)）。

- Android 底部面板的原生拖动条区域与正文使用统一底色（[#3146](https://github.com/BotHarness/DeepSeekBot/issues/3146)）。

- 修复 iOS「解散群聊」等危险操作按钮显示普通蓝色的问题，改用危险操作颜色（[#3170](https://github.com/BotHarness/DeepSeekBot/issues/3170)）。

- 修复在其他设备解散群聊后，手机上已打开的会话仍保留消息的问题；页面现在会释放会话并显示群聊已不存在，不再残留加载骨架或显示原始群 ID（[#3171](https://github.com/BotHarness/DeepSeekBot/issues/3171)）。

- 修复 iOS 活动页退出搜索时页头跳动的问题，同时保持大字号下的布局稳定（[#3172](https://github.com/BotHarness/DeepSeekBot/issues/3172)）。

- Android 上并排的按钮重新显示：新建例行任务的“创建”“取消”、群聊加入申请和邀请的“同意”“拒绝”“取消”、多选消息时的“复制”“截图”“取消”，以及记忆保存冲突后的“继续编辑”“放弃”。带着未保存草稿离开记忆文件时，确认“放弃”后会直接返回，不再重复弹出确认框（[#3148](https://github.com/BotHarness/DeepSeekBot/pull/3148)、[#3113](https://github.com/BotHarness/DeepSeekBot/issues/3113)、[#3108](https://github.com/BotHarness/DeepSeekBot/issues/3108)）。

- 任务（Assignment）不会再卡在每个请求都报「Assignment Session permission mode differs from its snapshot」。如果 DSH 已经自行运行着这个任务的会话（例如 Host 重启之后），而会话的权限模式或审批策略在 Host 之外被改过，Host 会拒绝接管，之后每个请求和每一步都会同样失败。现在 Host 在接管时和每一步开始前，都会先把会话恢复到任务创建时的权限快照，再做校验。工作区授权被撤销或路径不符时仍会照旧拒绝（[#2991](https://github.com/BotHarness/DeepSeekBot/issues/2991)）。

- Bot 不会再卡在每条消息都回复「Orchestrator Session permission differs from this PersonaBot's access setting」。如果 DSH 已经自行恢复了 Bot 的聊天会话（例如 Host 重启之后），而这个会话上次运行后「完全访问」开关被切换过，Host 会在把会话权限对齐到开关之前就拒绝接管，之后每条消息以及「压缩后重试」都会同样失败。现在 Host 会先把会话对齐到开关，再做校验，与每一步开始前的处理一致（[#2985](https://github.com/BotHarness/DeepSeekBot/pull/2985)）。

- 授权文件夹时，即使电脑上有断开的网络盘或很慢的磁盘，目录选择器也不会再卡住几分钟。Host 现在在单独的进程里读取文件夹，限时 5 秒：卡住的磁盘会显示"这个文件夹没有响应"，不会让整个 Host 停住；磁盘标签直接读系统盘符表，不打开任何磁盘。某个文件夹读得慢时，仍可点击其他磁盘或文件夹。刚打开过的文件夹会立即重新显示，文件夹特别多时可以点"显示更多"，在运行 DSH 的电脑上桌面端会直接打开系统文件夹对话框（[#2934](https://github.com/BotHarness/DeepSeekBot/issues/2934)）。

- iOS 26 及以上，按下聊天顶部的标题 chip 时改为在玻璃内变暗，不再出现一块灰底；chip 和返回按钮之间留了小间距，两块玻璃不再粘在一起（[#3107](https://github.com/BotHarness/DeepSeekBot/pull/3107)）。

- iOS Bot、群聊和双 Bot 资料页在系统「减弱动态效果」开启时使用淡入淡出，并响应应用运行期间的设置变化；普通页面推入保持不变，iOS27 边缘返回仍待 [#3109](https://github.com/BotHarness/DeepSeekBot/issues/3109) 排查修复（[#3104](https://github.com/BotHarness/DeepSeekBot/issues/3104)）。

- 事项明确区分内部报告提交方式与只做文字分析的工具限制，避免要求 Markdown 最终回复时把结果留在私有会话正文；未提交报告仍会明确失败（[#3102](https://github.com/BotHarness/DeepSeekBot/issues/3102)）。

- iOS 上进入并离开 Tob 模式后，打开聊天列表搜索会保留输入焦点，不再立即关闭搜索框（[#3117](https://github.com/BotHarness/DeepSeekBot/pull/3117)）。

- 在线环境的聊天列表在打开搜索、切换焦点或查看环境时保持挂载，保留滚动位置（[#3117](https://github.com/BotHarness/DeepSeekBot/pull/3117)）。

- iOS 上，Bot 的 Routine 列表和收件箱里的每一行重新占满整行宽度，标题过长时以省略号截断，不再缩成文字宽度、右侧留出空白（[#3100](https://github.com/BotHarness/DeepSeekBot/pull/3100)）。

- iOS 上从设置或通知页回到工作区面板时，**工作区**标题不再消失；面板里的**配对新电脑**按钮和环境列表改用与设置页相同的原生列表行（[#3123](https://github.com/BotHarness/DeepSeekBot/pull/3123)）。

- 已经登录但市场服务不接受这次登录时，「个人资料」和上传 Bot 现在会直接说明，并且可以重试。之前「个人资料」会让你再登录一次，但重新登录也没用（[#3165](https://github.com/BotHarness/DeepSeekBot/pull/3165)）。

- 操作菜单和长按菜单（例如 iOS 工作区面板里电脑的 ··· 菜单）不再出现蓝色图标，图标和文字颜色也不再不一致：普通选项在浅色模式下是黑色、深色模式下是白色，取消配对、删除等危险选项为红色（[#3128](https://github.com/BotHarness/DeepSeekBot/pull/3128)）。

- iOS 的聊天页在加载中或还没有配对电脑时，顶部不再出现 "index" 大标题（[#3132](https://github.com/BotHarness/DeepSeekBot/pull/3132)）。

- 在 iOS 上，“设置”标签页的大标题现在会随滚动收进导航栏，和系统“设置”App 一样。之前大标题一直保持原样，列表从它下面滑过（[#3178](https://github.com/BotHarness/DeepSeekBot/pull/3178)）。

- 在现有压缩能力上补充 Web 和手机端失败恢复：使用不同底色的图标文字按钮压缩上下文或开启新的 Orchestrator Session，不重发消息。未知模型容量按明确标注的 200K 估算；Web 输入框显示当前上下文占用／容量、详细用量与私聊维护操作；错误上报仅上传所选轮次的脱敏输入与工具调用（[#2329](https://github.com/BotHarness/BotHarness/pull/2329)、[#2335](https://github.com/BotHarness/BotHarness/pull/2335)）。

- 统一审批、提问、授权与读取失败的图标文字操作，Session 维护在多个入口间共享忙碌状态和结果；Bot 模式设置中的小按钮与恢复外观操作使用独立底色（[#2851](https://github.com/BotHarness/DeepSeekBot/pull/2851)）。

- iPhone 上打开聊天的资料页时，聊天不再先滚到顶部；两端资料页的返回按钮不再贴着 banner（[#3107](https://github.com/BotHarness/DeepSeekBot/pull/3107)）。

- 桌面端「个人资料」里点登录，现在会直接在这里开始登录、显示要确认的代码，确认后就显示你的资料。之前按钮会跳到「连接」页，而登录入口藏在「管理」里面（[#3160](https://github.com/BotHarness/DeepSeekBot/pull/3160)）。

- Bot 上次使用的模型被删除（Provider 被删或改名）后，只要选一个可用的模型预设，它就会在同一个会话里带着原有上下文继续回复。此前 Host 仍按已删除的模型估算上下文，每条消息都以 `NO_ADAPTER` 失败，只有新开会话才能恢复（[#2988](https://github.com/BotHarness/DeepSeekBot/issues/2988)）。

- 当某个 Bot 的 Memory 文件夹里有软链接、socket 等特殊文件、缺少 Git 元数据或文件夹已不存在时，存储清理的「预览清理」不再报「操作失败，请重试」。预览会跳过这些条目，同时仍保留 Memory 文本里引用到的附件；清理步骤真的失败时，Host 日志会记下具体原因（[#2882](https://github.com/BotHarness/DeepSeekBot/issues/2882)）。

- 完全访问现在也覆盖 Bot 分派出去的 Subagent。此前 Host 会把每个 Orchestrator Subagent 改回 Bot Memory 内的 `workspace-write`，开启完全访问后，分派出去的修改在 Memory 之外会被拒绝或落进 Memory，且没有任何说明。完全访问 Assignment 的 Subagent 也不再被原生文件工具限制在 Grant 内（[#2870](https://github.com/BotHarness/DeepSeekBot/issues/2870)）。

- Tob 私聊输入框上方的新手引导卡片不再贴住面板两侧边缘，现在与下方输入框左右对齐（[#3103](https://github.com/BotHarness/DeepSeekBot/pull/3103)）。

- Host 在 Bot 这一轮开始前拒绝运行时（例如聊天会话的工作目录不是 Bot 的 Memory 目录、会话权限与 Bot 的访问设置不一致、事项的工作区授权已撤销），聊天里的失败提示现在会说明是哪项检查拒绝了它以及怎么修复（例如「开启新会话」），不再只显示「Agent turn ended without completion: blocked」（[#2989](https://github.com/BotHarness/DeepSeekBot/issues/2989)）。

### Changed

- 将移动端 Bot 活动提示移至聊天顶部：私聊在头像旁显示当前状态，群聊显示最多三个活动 Bot 头像，不再占用消息列表空间（[#1806](https://github.com/BotHarness/DeepSeekBot/issues/1806)）。

- 流式内容增高后使用原生滚动跟随，避免相同尺寸回调打断动画；保留翻阅历史和原生键盘运动的原有规则（[#1806](https://github.com/BotHarness/DeepSeekBot/issues/1806)）。

- Android 流式气泡使用统一的原生绘制边界平滑展开背景与文字，不对消息列表逐帧重新布局，并遵循减少动态效果设置（[#1806](https://github.com/BotHarness/DeepSeekBot/issues/1806)）。

- Orchestrator 不再启动 DSH Subagent，改用 `create_assignment` 委派；只有 Assignment 保留 `bot_subagent` 和 `bot_subagent_fork`。`deepseekbot bot-tool` 通过 `--session` 指定 Assignment 来运行这些工具（[#1961](https://github.com/BotHarness/DeepSeekBot/issues/1961)）。

- 会话和群聊 Work 面板里的 Orchestrator 与 Assignment 行会显示该会话最近实际使用的模型；尚未运行时显示配置的模型。Subagent 只有一次工具调用时英文显示 "1 tool call"（[#1961](https://github.com/BotHarness/DeepSeekBot/issues/1961)）。

- 聊天列表仅在“所有环境”显示环境名称，单个环境保留图标；汇总列表的环境名称更早省略，为会话名称留出更多空间（[#2782](https://github.com/BotHarness/DeepSeekBot/issues/2782)）。

- 移动端汇总活动显示环境彩色图标，聊天列表将环境名放在首行图标旁，新配对环境自动优先使用不同图标和颜色（[#2782](https://github.com/BotHarness/DeepSeekBot/issues/2782)）。

- 修复点击会话及切换工作区时错误指向 Expo 包装导航层、页面没有跳转的问题（[#2782](https://github.com/BotHarness/DeepSeekBot/issues/2782)）。

- 移动端新增环境后自动选中该环境，并打开名称、图标和颜色设置面板。修改仅在面板内预览，点击保存后才生效；返回会放弃未保存的修改（[#2782](https://github.com/BotHarness/DeepSeekBot/issues/2782)）。

- 改善手机连接设置：支持托管 Tailscale 发布、自动学习地址与恢复优先路线，拆出独立 Connect 设置，并在手机端提供已保存地址详情（[#2784](https://github.com/BotHarness/DeepSeekBot/issues/2784)）。

- 将设备与 Connect 设置合并为「连接」，加入局域网配对引导与身份确认，以简短说明和即时提示解释各连接方式的加密与数据流转，并支持通过 CLI 将远端接入指定浏览器客户端、验证 Host Feed 可读（[#2793](https://github.com/BotHarness/DeepSeekBot/issues/2793)）。

- 移动端发出的消息保持正常外观，不再显示“正在发送”；等待超过三秒才变淡，重试重新计时，发送失败仍可明确重试（[#2803](https://github.com/BotHarness/DeepSeekBot/issues/2803)）。

- 移动端会话列表和聊天顶部在头像与名字所在 Chip 的名字右侧显示连接进度，重连时不再显示横幅，连接失败仍保留恢复操作。([#2804](https://github.com/BotHarness/BotHarness/issues/2804))

- 会话列表首次加载显示骨架，刷新时保留已有会话；加载失败时提供重试，不再误显示为空列表。首次加载失败时不再声称正在显示上次的列表。([#2805](https://github.com/BotHarness/BotHarness/issues/2805))

- 移动端创建 Bot 时会显示清晰的进度，完成后直接进入正常聊天，不再出现额外的模型横幅。简短表单收起了可选详情，iOS 操作按钮也与现有 Android 控件一样采用原生组件（[#2807](https://github.com/BotHarness/DeepSeekBot/issues/2807)）。

- Git、Marketplace 和 Zip 导入现在共用移动端创建进度页，检查来源时会显示明确状态，导入过程中不再提前出现重试提示。可选的模型说明保持收起，来源恢复与打开导入的 Bot 继续沿用已有的操作记录（[#2808](https://github.com/BotHarness/DeepSeekBot/issues/2808)）。

- Cloud 会话目录刷新时，已加载的会话仍可打开；当前行显示进度，新点击或账户切换会阻止过期跳转，访问失败可重试。([#2809](https://github.com/BotHarness/BotHarness/issues/2809))

- 移动端聊天页右上角保持留空；点击顶部身份 Chip 可进入频道文件，iOS 锁屏活动入口移至 Bot 资料页（[#2857](https://github.com/BotHarness/DeepSeekBot/issues/2857)）。

- 桌面端 Bot mode 工作区中，没有保存过位置的消息、活动中心、Home 和插件面板，现在以整列高度打开（消息在频道列表右侧、活动中心在消息右侧、Home 在最右），不再把其他面板切成上下两行（[#2859](https://github.com/BotHarness/DeepSeekBot/issues/2859)）。

- 桌面端 Bot 回复改为写完整后再显示，写作期间由会话顶部 header 显示 Bot 在做什么。如需逐字查看，可在**设置 → 消息 → 逐字显示 Bot 回复**开启（或通过 `deepseekbot settings-set botharness-client` 设置 `streamReplies`）。新消息出现时有缩放入场动画；群聊里换人发言时，头像和名字随第一条消息一起入场，同一 Bot 连发时头像会滑到最新一条旁边而不是跳过去；正在阅读提示和 reaction chip 出现时缩放入场，消失时缩小淡出。Bot 工作状态从消息列表底部移到顶部 header，不再让列表跳动：Bot 私聊用它替换 Bot 名称，群聊在群名后显示最多三个正在工作的 Bot 叠放头像和状态。消息输入框上方的状态栏随之移除（[#2871](https://github.com/BotHarness/DeepSeekBot/issues/2871)）。

- 频道消息现在会显示哪些 Bot 正在阅读。Bot 的 LLM 回合读到某条消息时，气泡下角会出现叠放的小头像（最新的在前，最多 3 个），回合结束即消失，类似"正在输入"。Reaction 改为悬浮在气泡另一侧下角，不再单独占一行；气泡对侧留白更小，尾角更收敛。每位收件人的投递与已读状态改为叠放头像，默认隐藏，可在 设置 → 消息 → 显示收件与已读状态 中开启（[#2871](https://github.com/BotHarness/DeepSeekBot/issues/2871)）。

- 手机端新消息（包括自己发的）、正在阅读提示和 reaction chip 出现时都会有缩放入场动画，后两者消失时也会缩小淡出。群聊里换人发言时头像和名字随第一条消息入场，同一 Bot 连发时头像滑到最新一条旁边而不是跳过去。单行消息显示为全圆角的胶囊形状。回复默认改为完整后再显示，流式显示仍可在消息显示设置中开启（[#2871](https://github.com/BotHarness/DeepSeekBot/issues/2871)）。

- 手机端消息现在会在 Bot 回合进行中显示哪些 Bot 正在阅读：气泡下角叠放小头像，回合结束即消失。Reaction 改为悬浮在气泡另一侧下角，不再单独占一行；气泡更宽、相连的圆角更柔和；可选的投递状态改用叠放的 Bot 头像代替饼图（[#2871](https://github.com/BotHarness/DeepSeekBot/issues/2871)）。

- 移动端：记忆变化的详情页改成代码评审式的 diff。每个文件有可折叠、吸顶的文件头并显示 +/− 行数；每行显示行号、绿/红色改动条和底色，并高亮具体改动的词（[#2904](https://github.com/BotHarness/DeepSeekBot/issues/2904)）。

- 手机端 Bot 资料改为从聊天标题胶囊打开的全屏页面，顶部是资料横幅，下方用原生图标分段切换工作、记忆、文件、定时和设置，并记住上次的分段；Bot 与 Bot 的私信打开同一页面，只显示共享文件（[#2905](https://github.com/BotHarness/DeepSeekBot/issues/2905)）。

- 委派任务现在带有 Bot 选定的简短标题和一两句话的描述。网页会话侧栏、群组工作和 Inbox 显示标题，Bot 的搜索同时匹配标题和描述，新增的 `deepseekbot assignments` 与 `assignment` 命令可以列出、搜索和查看它们；已有委派任务的原有文字保留为描述，标题取自其开头（[#2906](https://github.com/BotHarness/DeepSeekBot/issues/2906)）。

- 手机端 Bot 资料页的记忆分页把 `SOUL.md` 和 `MEMORY.md` 置顶为两张卡片，打开时附带“关于这个文件”的说明；其余记忆文件和文件夹以文件夹网格显示；电脑上没有记忆服务时会明确说明（[#2908](https://github.com/BotHarness/DeepSeekBot/issues/2908)）。

- 手机端 Bot 资料的定时分段按每天、每周、一次性和其他分组显示例行任务及下次运行时间，新增 + 按钮新建任务；左滑一行可立即运行、暂停或恢复，删除前会先确认（[#2910](https://github.com/BotHarness/DeepSeekBot/issues/2910)）。

- 手机端 Bot 资料的设置分段新增“权限”分组：工作区授权（从 Bot 分组移来），以及“电脑和浏览器使用权”页面，用原生开关控制 Bot 能否使用浏览器和电脑。资料页上的浏览器和电脑按钮随开关显示或隐藏（[#2912](https://github.com/BotHarness/DeepSeekBot/issues/2912)）。

- 手机端点按群聊标题现在打开与 Bot 资料页同一外壳的全屏群聊资料页，包含成员（邀请、移除和入群申请）、文件（媒体与文件）、工作（群聊的 Assignment 及相同的详情页）和设置（名称、照片、聊天背景、通知，最后是解散）。上次选择的标签页与 Bot 资料页分开记住（[#2914](https://github.com/BotHarness/DeepSeekBot/issues/2914)）。

- 为 iOS 流式气泡加入背景与文字同步裁剪展开，保留列表最终布局并支持减少动态效果；需要新原生构建，真机验收单独跟踪（[#2942](https://github.com/BotHarness/DeepSeekBot/issues/2942)）。

- Android 上长按或点按打开的菜单，改为在手指按下的位置弹出 Material 3 Expressive 下拉菜单，不再从底部弹出面板。没有最近一次触摸时（例如用 TalkBack 打开），仍然使用底部面板（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Android 聊天页的顶部改成 Material 3 Expressive 搜索栏：左侧是工作区菜单的胶囊搜索框，点开后展开成原生全屏搜索，先显示最近的会话，输入时实时显示结果（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Android 上在聊天列表任意位置向右滑即可打开工作区抽屉；列表跟着手指移动并被推到一侧，和 Material 3 的可收起抽屉一样（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Android 聊天页右下角的创建按钮改为系统的 Material 3 Expressive FAB 菜单：加号变成关闭按钮，各个操作以胶囊按钮的形式在它上方展开。选择新建 Channel 时，菜单原地换成可选的位置，第一项是「返回」（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Android 上，Bot、私聊和群资料页改为从底部升起的全高面板，向下拖动即可回到聊天，不再显示左上角 ✕；读屏时顶部把手就是关闭按钮（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Bot 活动图表可以逐柱查看：iOS 上按住横向拖动，Android 上点按柱子，即可看到数值。读屏会说出最忙的一天，并可逐根朗读（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Bot、私聊和群资料页的头部更紧凑：头像居中压在 banner 上，名字只在头像下沿的 chip 里显示一次，下面的设置更靠上（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- iOS 上 Bot、群聊和频道的资料页改为可下拉收起的 sheet，不再是带关闭按钮的全屏页面。滚动时吸顶的图标标签栏去掉了外层圆角条，改为在控件本身加一层柔和阴影；Bot 设置页里的各个分组也统一成同样的标题和卡片样式（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Memory 文件页在「编辑」旁新增「复制全文」和「修改记录」：Android 上是 Expressive 分体按钮，iOS 上是 ⋯ 菜单。修改记录只列出改过这个文件的提交，`deepseekbot memory-graph --path <file>` 返回同样的列表（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- iOS 菜单改为遵循 Apple 的弹出按钮和下拉按钮规范：语言和外观在当前值后显示上下箭头，选项只用文字；动态页的「筛选与排序」改为下拉菜单，并和搜索合在一个玻璃胶囊里；长按电脑或动态行改为弹出上下文菜单，不再用底部操作表（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- 远程浏览器查看页，以及电脑无法推流时使用的 Computer 查看页，改用系统导航栏：左侧是关闭，标题里是查看页名称和当前由谁操作，「交还控制」成为栏按钮（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- 移动端文案按平台习惯调整：iOS 的按钮、菜单和标题使用 Title Case；中文动词 iOS 写「轻点」、Android 写「点按」；提示和错误去掉「请」，直接说明哪里失败、下一步做什么（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- 移动端动效改为各平台原生手感：iOS 使用 SwiftUI 弹簧，Android 使用 Material 3 Expressive 弹簧（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Android 上，在 App 首屏使用返回手势时，现在会显示系统的预测性返回桌面预览（[#2953](https://github.com/BotHarness/DeepSeekBot/issues/2953)）。

- Android Bot 创建流程保留常驻 Material 顶栏、实时头像/名称及进度动画，仅横向切换步骤内容；采用原生输入框，底部操作随键盘移动并保持表单布局稳定（[#2958](https://github.com/BotHarness/DeepSeekBot/issues/2958)）。

- Android 上全应用的按钮改为原生 Material 3 按钮：主操作为实心按钮，其他为色调按钮，原来的文字按钮保持文字按钮，危险操作为红色。按钮图标改用 Material 符号，处理中时按钮内显示系统进度指示器（[#3005](https://github.com/BotHarness/DeepSeekBot/issues/3005)）。

- Android 上聊天、动态、市场、Bot 资料、记忆文件以及浏览器和电脑查看器的页头图标按钮改为 Material 3 图标按钮，使用 Material Symbols 图标和 48dp 触控区域，生效中的筛选和搜索显示 Material 选中样式（[#3006](https://github.com/BotHarness/DeepSeekBot/issues/3006)）。

- iOS 上，设置页、应用图标和活动计数页面改为系统表单：分组、分隔线、开关、菜单和行高与系统「设置」一致，并随动态字体放大（[#3011](https://github.com/BotHarness/DeepSeekBot/issues/3011)）。

- Android 上的表单和编辑页输入框改用 Material 3 填充式文本框，带浮动标签，与创建 Bot 流程一致（[#3012](https://github.com/BotHarness/DeepSeekBot/issues/3012)）。

- 动态页现在只有「待你处理」和「与你有关」两个标签，去掉了「其他未读」，因为未读会话在聊天列表里已经能看到。有内容的标签显示小圆点而不是数字：「待你处理」是黄点，「与你有关」是蓝点（[#3013](https://github.com/BotHarness/DeepSeekBot/issues/3013)）。

- Android 上，动态页的标签和工作区抽屉的「电脑 / 云端」标签改用 Material 3 主标签栏（Primary tab row）及其原生指示条；标签文字随系统字号放大，TalkBack 会读出每个标签的完整名称和选中状态（[#3013](https://github.com/BotHarness/DeepSeekBot/issues/3013)）。

- Android 上的未读数和待处理数改为 Material 3 徽标（Activity 标签图标上也显示徽标），审批、提问等操作卡片改为 Material 3 卡片，卡片内的选项、输入框和按钮均为原生控件（[#3014](https://github.com/BotHarness/DeepSeekBot/issues/3014)）。

- iPhone 上的 Chats 现在叠在「工作区」页面之上，就像「邮件」的收件箱叠在邮箱列表之上。在 Chats 任意位置右滑（iOS 26）、从左边缘右滑，或点 Chats 标题，即可回到工作区，选择全部、某台电脑或某个云端工作区（[#3017](https://github.com/BotHarness/DeepSeekBot/issues/3017)）。

- Android 上应用的底部面板（工作区、模型、例行任务、删除、送达、文件夹等）现在以 Material 3 模态底部面板打开：拖动、遮罩、返回键和预测性返回由系统处理，面板按内容自适应高度，输入框和它的操作按钮保持在键盘上方，较长的内容先在面板内滚动，到顶后再拖动面板（[#3018](https://github.com/BotHarness/DeepSeekBot/issues/3018)）。

- iOS 上应用的面板（工作区、模型、例行任务、删除、送达、文件夹等）现在以 iOS 原生面板打开：抓手、调整高度、下滑关闭以及 iOS 26 上的 Liquid Glass 由系统提供。内容较少的面板以半屏高度打开，内容较多或带输入框的面板以全屏高度打开；输入框和它的操作按钮保持在键盘上方，较长的内容先在面板内滚动，到顶后再拖动面板（[#3019](https://github.com/BotHarness/DeepSeekBot/issues/3019)）。

- Android 上 Bot 资料页的图标标签、聊天列表的新建按钮及其菜单、各处搜索框、聊天列表搜索栏和记忆文件的编辑按钮，现在与旁边的开关、标签等原生控件一样，使用由主题色生成的 Material 配色（[#3021](https://github.com/BotHarness/DeepSeekBot/issues/3021)）。

- 匿名使用统计新增市场热门、新上架、上升最快三排和每日精选的使用情况：何时显示、何时打开，以及 Bot 是从列表、某一排还是每日精选打开或安装的。不发送 Bot 名称或条目 ID（[#3066](https://github.com/BotHarness/DeepSeekBot/issues/3066)）。

- 移动端创建 Bot 时，修改名字会保留已选头像；新增「捏人」页面，使用桌面端同一套风格、部件、颜色和比例配方（[#3075](https://github.com/BotHarness/DeepSeekBot/issues/3075)）。

- 简单布局中，消息面板现在始终显示，左侧栏决定旁边的侧列显示什么：频道列表、活动中心、市场或其他全局面板。再次点击当前按钮即可收起侧列，用法类似编辑器的活动栏。所有项目共用一个可拖拽宽度，选择会被记住，原有的简单视图会自动沿用（旧记录保留为本地备份）。高级布局不变（[#3092](https://github.com/BotHarness/DeepSeekBot/pull/3092)）。

- 移动端创建 Bot 时，将名字与头像、人设指令、简介与标签分开编辑，说明系统提示词的内容边界，并支持回车添加、点击删除标签（[#3095](https://github.com/BotHarness/DeepSeekBot/issues/3095)）。

- 手机应用的商店版本现在发送设置里说明的可选匿名使用统计，默认开启，可用一个开关关闭（[#3130](https://github.com/BotHarness/DeepSeekBot/pull/3130)）。

- Bot 市场面板改为发现首页：每日精选一行的封面由当天入选的 Bot 拼成，热门以竖版海报展示，新上架和上升最快以紧凑卡片展示并可"查看全部"；每日精选文章、往期精选和 Bot 详情都在面板内打开，用返回键逐页回退，不再弹窗（[#3147](https://github.com/BotHarness/DeepSeekBot/pull/3147)）。

- iOS 和 Android 上的 Bot 市场改为发现首页：今天的每日精选卡片，封面由入选的 Bot 拼成；热门以竖版海报展示，可直接导入；新上架和上升最快各显示三行紧凑卡片，并可"查看全部"。每日精选文章、往期精选和完整榜单都在新页面打开；搜索或选择主题时只显示结果（[#3144](https://github.com/BotHarness/DeepSeekBot/issues/3144)）。

- iOS 和 Android 上的 Bot 市场搜索改为从顶部标题栏打开，与 Chats 的搜索方式一致，不再使用底部的悬浮按钮（[#3144](https://github.com/BotHarness/DeepSeekBot/issues/3144)）。

- 移动端构建同步到 Expo SDK 58 要求的 React Native 补丁版本（[#3175](https://github.com/BotHarness/DeepSeekBot/pull/3175)）。

- Android 聊天列表可跟手拖入预加载的会话，覆盖底部导航与创建按钮；优先打开最近的可用电脑会话，没有记录时打开第一条，取消拖动不会标记已读（[#3146](https://github.com/BotHarness/DeepSeekBot/issues/3146)）。

- Android 聊天可跟手拖入真实资料页并在松手前拖回；Activity 筛选使用颜色统一的原生侧边面板，列表合并为一列并默认优先显示待处理事项，分类与时间排序统一放入筛选（[#3146](https://github.com/BotHarness/DeepSeekBot/issues/3146)）。

- 通知设置采用 iOS 和 Android 原生设置控件，移除常驻成功提示，仅在需要时显示权限或发送反馈（[#3150](https://github.com/BotHarness/DeepSeekBot/issues/3150)）。

- 解散群聊现在就是删除。确认一次即删除群里没有被其他会话共享的消息和文件，只保留已删除标记，且无法撤销。由该群触发的 Bot 回合会停止，待处理的审批和提问会取消，该群发起的 Assignment 会继续完成并把报告发到 Bot 私聊，手机也会清掉缓存。Bot 记忆和工作区文件保留。之前已解散的群仍在“已结束频道历史”中（[#3164](https://github.com/BotHarness/DeepSeekBot/pull/3164)）。

- 手机上的群聊解散后，现在显示居中的原生空状态和返回聊天列表按钮，不再保留黄色提示条和已禁用的输入框（[#3170](https://github.com/BotHarness/DeepSeekBot/issues/3170)）。

- iOS 活动筛选改用原生 Inspector，在 iPhone 上以 Sheet 展示，集中提供单一活动列表的分类、排序和来源筛选（[#3174](https://github.com/BotHarness/DeepSeekBot/issues/3174)）。

- Android 构建现在开启系统预测返回回调；手势进度支持仍取决于当前原生组件，并不覆盖所有应用内页面切换（[#3181](https://github.com/BotHarness/DeepSeekBot/issues/3181)）。

- 引导最后一步改为起步身份模板（工程师、自媒体人、产品 / 运营、学生 / 研究者，可多选并选细分方向）：每个身份提供三个展示不同 Bot 能力的起步任务；也可以选「采访我」，由托布问几个问题后推荐要创建的 Bot、群聊和定时任务。托布输入框上方的引导卡片已移除，布局教学改为引导结束后直接弹出（[#3187](https://github.com/BotHarness/DeepSeekBot/pull/3187)）。

- Android 环境抽屉改用原生 Material 列表行和添加按钮，保留环境状态、未读数量和管理操作（[#3188](https://github.com/BotHarness/DeepSeekBot/issues/3188)）。

- 在 Android 上，“设置”标签页的顶栏现在会随向下滚动收起、向上滚动重新出现，与“聊天”“动态”一致（[#3176](https://github.com/BotHarness/DeepSeekBot/pull/3176)）。

- Android 上的设置行改为 Material 3 列表项：前置图标、开关、勾选和箭头都是原生控件，开关行点击整行任意位置即可切换。TalkBack 把每一行作为一个整体朗读，包含名称、角色和状态（[#3010](https://github.com/BotHarness/DeepSeekBot/issues/3010)）。

- Bot 设置里的“模型”合并成一行，同时显示主模型和执行模型，不再是两行点进去却是同一个编辑界面（[#3033](https://github.com/BotHarness/DeepSeekBot/issues/3033)）。

- Bot 的聊天会话和任务（Assignment）无论从哪里进入（新建、恢复、Host 从 DSH 接管、原生唤醒），现在都经过同一个准入步骤：先修复会话的权限，再做校验。接管时只检查会话是否属于对应的 Bot 角色，所以被拒绝的一轮总会把原因和修复方法带到聊天里。开启了“完全访问”的 Bot 在恢复或被接管时，会话不会再在第一步之前被临时切回仅工作区权限（[#2997](https://github.com/BotHarness/DeepSeekBot/issues/2997)）。

- 在 iOS 和 Android 的 Chats 列表上左滑，会像点击一样把上次进入的聊天从右侧推进来（参考 Slack），回到刚才那个 Bot 或 Channel 只需一滑；右滑仍然打开环境切换。会话行不再支持左右滑，置顶、分组、免打扰和标为已读都保留在长按菜单里（[#3055](https://github.com/BotHarness/DeepSeekBot/pull/3055)）。

- iOS 上应用里的按钮改为系统自带的 SwiftUI 按钮：主操作使用醒目描边样式，其余操作使用描边样式，在 iOS 26 上变为 Liquid Glass（开启“降低透明度”时除外）。删除类操作使用系统的破坏性样式，忙碌时显示系统加载指示，图标改用 SF Symbols，文字随动态字体放大（[#3008](https://github.com/BotHarness/DeepSeekBot/issues/3008)）。

- iOS 上的筛选标签（消息反馈标签、例行任务周期、Marketplace 主题）改为系统切换按钮，列表选择（Marketplace 主题、Bot 选择器）改为与「设置」一样带尾部勾号的整行选项，聊天背景滑杆改为系统滑杆，外观、按压和 VoiceOver 朗读都与 iOS 一致（[#3009](https://github.com/BotHarness/DeepSeekBot/issues/3009)）。

- 设置页各行样式统一：App 图标、活动数字和默认聊天背景不再显示为强调色的标题和图标，界面分组的每一行都有图标，消息显示合并为一行，像外观一样点开菜单选择（[#3002](https://github.com/BotHarness/DeepSeekBot/issues/3002)）。

- 设置页不再显示连接状态、电脑和取消配对，电脑统一在环境抽屉里管理。iOS 上设置页每一行的图标尺寸一致，语言、外观等菜单的当前值改为灰色，不再用强调色（[#3002](https://github.com/BotHarness/DeepSeekBot/issues/3002)）。

- iPhone 上 Chats 左侧的环境面板改为整页：面板上不显示底部 tab bar，“所有环境”叠放显示已配对的电脑，左下角是头像，右下角是通知，左滑回到 Chats（[#3107](https://github.com/BotHarness/DeepSeekBot/pull/3107)）。

- 移动端反馈采用 iOS 原生与 Android Material 3 控件，将评价与本地诊断分组，按需展开文件详情。[#2811](https://github.com/BotHarness/DeepSeekBot/issues/2811)

- 消息反馈仅向 PostHog 发送评分、标签与短评。诊断包下载到本地，由用户自行发送，无需专用反馈存储或域名（[#2811](https://github.com/BotHarness/DeepSeekBot/issues/2811)）。

- 桌面端点击「消息」面板标题里的 Bot 头像和名称即可打开它的资料页；单独的资料按钮已移除，子面板栏按钮移到标题栏最右侧（[#3103](https://github.com/BotHarness/DeepSeekBot/pull/3103)）。

- 在频道列表中右键点击 Bot，选择「修改头像…」即可直接编辑头像，无需先打开资料页。资料页中，头像直接叠在横幅上，鼠标悬停或键盘聚焦时会变暗并显示铅笔图标（[#3103](https://github.com/BotHarness/DeepSeekBot/pull/3103)）。

- 头像对话框中，「设计像素头像」和「上传图片」改为上下排列、可直接点击的整行选项，下方另有红色的「移除头像」按钮（[#3103](https://github.com/BotHarness/DeepSeekBot/pull/3103)）。

- 在 iOS 和 Android 上通过 Tobs Connect 账号添加环境时，改为统一的原生选择列表：点整行即可选中并显示对勾，不再有单独的复选框。已添加的环境会标明且不可再选。添加按钮固定在底部并显示已选数量；配对时每一行显示自己的进度和结果，只有需要核对验证码时才进入验证界面（[#2923](https://github.com/BotHarness/DeepSeekBot/issues/2923)）。

- 移动端「连接详情」改用原生设置列表：iOS 使用 SwiftUI Form，Android 使用 Material 3 列表项。每条地址分组显示，并按类型配 Wi-Fi、锁或电脑图标，「复制地址」和「测试连接」带图标，正在使用的地址带勾选标记，自动更新说明放在分组底部（[#3121](https://github.com/BotHarness/DeepSeekBot/pull/3121)）。

- 移动端会话列表放大名称并采用常规字重，同时增大最新消息预览；预览使用次级灰色，时间保持较小字号（[#2890](https://github.com/BotHarness/DeepSeekBot/issues/2890)）。

- 移动端 Bot 和 Channel 会话没有消息时，列表统一显示本地化的“暂无消息”提示（[#2892](https://github.com/BotHarness/DeepSeekBot/issues/2892)）。

- 在 iOS 和 Android 上从 Git 链接导入 Bot 改为分步：环境、Git 链接、名字和头像、简介和标签。点下一步时会在所选环境上检查链接，出错会停在这一步，名字默认取仓库名（[#2926](https://github.com/BotHarness/DeepSeekBot/issues/2926)）。

- 移动端工作区列表的长按菜单里，「连接详情」改用单独的网络图标，「显示这台电脑」改名为「显示这个工作区」（[#3138](https://github.com/BotHarness/DeepSeekBot/pull/3138)）。

- 移动端的配对方式里，「使用同一 Wi-Fi」现在显示 Wi-Fi 图标，「使用 Tailscale」显示锁图标，不再两项都用扫码图标（[#3119](https://github.com/BotHarness/DeepSeekBot/pull/3119)）。

- 移动端配对页文字更少。选择配对方式的页面去掉了长篇的「配对前的准备」，每种方式只保留一行说明，下方注明电脑需要安装什么，并提供教程链接。扫码页改用菜单路径（设置 › 连接 › 添加连接 › 让设备连接本机 › 局域网或 Tailscale）显示电脑上要点哪里，与电脑端当前的界面一致（[#3133](https://github.com/BotHarness/DeepSeekBot/pull/3133)）。

- 在 iOS 和 Android 上，底部栏的“设置”改为与“聊天”“动态”一样的独立标签页，不再以弹层覆盖当前页面。其中的各个页面（账户、用量、模型、通知、存储等）以完整页面打开，可返回（[#3156](https://github.com/BotHarness/DeepSeekBot/pull/3156)）。

- 在 iOS 和 Android 上创建 Bot 改为分步进行：先从列表里选环境，再起名字，最后填写人设和简介。底部固定栏显示「下一步 · 1/3」和圆形返回按钮，左滑或 Android 返回键回到上一步，✕ 退出并保留草稿。只有一个环境、从某个环境进入或上次用过的环境会被预先选中，离线环境不可选；没有环境时可以直接添加。创建时按钮内显示原生加载，环境响应慢时会提示，出错时停在最后一步并可重试，完成后直接打开新 Bot（[#2924](https://github.com/BotHarness/DeepSeekBot/issues/2924)）。

- 在 iOS 和 Android 上从 Zip 文件导入 Bot 改为先选环境，再到文件这一步（显示大小、可重新选择、显示上传进度），然后是名字和头像，最后是从压缩包预填的简介和标签。从市场导入改为：环境、名字和头像、确认（显示来源，来源有变化时可刷新）（[#2928](https://github.com/BotHarness/DeepSeekBot/issues/2928)）。

- 聊天以外的动效与聊天气泡统一手感：桌宠的对话气泡和待回答问题从 92% 大小快速展开，不再从一半大小弹出并回弹，选项也去掉了回弹；切换模型模式、在动态里处理掉的审批卡片离场使用同一条快速缓出曲线，离场更快一点。插件市场卡片只在鼠标悬停时轻微抬起，触屏不再误触发。在应用里开启**减少动效**后，会话列表重新排序时不再滑动，顶部控件只淡入淡出不再位移，记忆差异和更新说明的展开箭头直接切换。手机端 Bot 资料页打开和切换标签使用与聊天相同的缓出曲线，看图时滑走的图片立即离开而不是先慢后快，撤销提示条的出现和消失也更快（[#2944](https://github.com/BotHarness/DeepSeekBot/pull/2944)）。

- 手机端 Bot 和群组资料页的各个分段不再在内容上方重复显示分段名称，选中的图标分段已经说明了当前位置；定时分段的 **+** 按钮旁仍显示名称（[#2904](https://github.com/BotHarness/DeepSeekBot/issues/2904)）。

- 手机端 Bot 和群组资料页滚动时，吸顶的标签栏不再带阴影；整条与页面同色的背景已经把它和下方内容分开（[#3124](https://github.com/BotHarness/DeepSeekBot/pull/3124)）。

- 手机端在 Chats 左滑、在聊天里左滑时，最近的聊天或资料页会跟着手指从右侧滑入，滑得不够远就退回去（[#3107](https://github.com/BotHarness/DeepSeekBot/pull/3107)）。

- 匿名使用统计改为遵循同一份 tracking plan：所有事件统一命名为 `category:object_action`，列在 [tracking plan](docs/telemetry-events.md) 中，未登记的事件会被 Host 拒绝。新增每天最多一次的 `app:active_day_start`，只统计 Human 真正使用 DeepSeekBot 的日子。首次进入引导和市场事件此前只要带了详情就会丢失，现在会连同详情一起送达（[#3126](https://github.com/BotHarness/DeepSeekBot/pull/3126)）。

- 手机上在 Tob 模式里从最新消息继续上拉，现在会返回聊天列表，而不是拉起键盘，正好撤回把 Tob 拉下来的那一下。其他聊天上拉仍然拉起键盘（[#3155](https://github.com/BotHarness/DeepSeekBot/pull/3155)、[#3090](https://github.com/BotHarness/DeepSeekBot/issues/3090)）。

### Added

- `assignment-timeline` 把 Assignment 按轮次拆分：创建它的那次请求，以及之后 Orchestrator 每次追加的请求，每轮附指令摘要。MAIN 步骤和 Subagent 都标注所属轮次（[#1961](https://github.com/BotHarness/DeepSeekBot/issues/1961)）。

- Sessions 面板和群组 Work 面板中的 Assignment 行新增“执行过程”按钮。它按轮次展示这个 Assignment 的执行：Orchestrator 创建它时和每次追加请求时的指示、这一轮的 MAIN 步骤，以及这一轮开出的 Subagent 和它们的模型、状态。手机上的 Assignment 改为从底部拉起的 sheet，时间线同样按轮次分组（[#1961](https://github.com/BotHarness/DeepSeekBot/issues/1961)）。

- 会话面板和群聊的 Work 面板会显示每个 Orchestrator 或 Assignment 会话派出了几个 DSH Subagent。展开一行可以看到每个 Subagent 的状态，以及它实际使用的模型和推理强度；Assignment 行也会显示创建时选定的模型。聊天列表保持不变。`deepseekbot session-subagents` 可读取同一列表，`assignment-timeline` 的 lane 也带上了模型和状态（[#1961](https://github.com/BotHarness/DeepSeekBot/issues/1961)）。

- Expo 应用的长按菜单新增删除 Bot、解散群聊和删除分区，均需确认；默认保留历史与记忆，删除分区时保留其中会话（[#2783](https://github.com/BotHarness/DeepSeekBot/issues/2783)）。

- 新增 iPhone 单项请求锁屏跟踪入口，仅跟踪此手机发起的请求，不显示请求内容，支持过期状态和返回原电脑私聊。该能力需要新版原生 App 与已配置的 Connect 投递服务；真实后台送达与终态失败投影仍待验证和完善（[#2815](https://github.com/BotHarness/DeepSeekBot/issues/2815)）。

- 移动端新增“会话文件”入口，可分页查找历史文件、预览图片、通过系统分享并返回原消息，复用现有会话附件与访问权限（[#2819](https://github.com/BotHarness/DeepSeekBot/issues/2819)）。

- 首次进入时的介绍弹窗中，「外观」一步在颜色模式和主题色旁边新增了布局模式（简单 / 高级）选择，并附小示意图。选择后立即生效，与 Bot 设置 › 界面设置中的开关一致（[#2858](https://github.com/BotHarness/DeepSeekBot/issues/2858)）。

- 桌面端 Bot mode 新增简单布局模式，并作为新用户的默认模式：Control Rail 上每个按钮显示一个完整视图（Home、活动中心、消息或插件面板），消息视图左侧是频道列表、右侧是对话。可在 Bot 设置 → 外观中切换简单与高级模式；两种模式各自保存布局，已有用户保持原来的高级布局（[#2860](https://github.com/BotHarness/DeepSeekBot/issues/2860)）。

- 简单布局模式下，消息标题栏的一个按钮可以在右侧打开子面板栏。栏内按固定顺序列出当前频道的子面板（Sessions、记忆文件、记忆演化、定时任务、浏览器、电脑、成员、频道文件、Bot 收件箱和 Bot 插件面板）；每个子面板点标题即可折叠，高度可调，整栏可滚动并可调宽度。折叠浏览器或电脑只隐藏界面，Bot 仍在继续工作。面板快捷键会打开子面板栏并定位到对应子面板（[#2861](https://github.com/BotHarness/DeepSeekBot/issues/2861)）。

- 桌面端引导的第 4 步会先请你选择布局模式，默认选中「简单」。选择立即生效，随后的布局提示与所选模式对应，之后也可以在 Bot 设置 › 界面设置里切换。简单模式下，最后一步改为点击左侧栏的「消息」进入托布私信；高级模式下仍是点击首页标题（[#2862](https://github.com/BotHarness/DeepSeekBot/issues/2862)）。

- 桌面端 Bot 设置 → 通用新增「启用 / 关闭窗口缩放」：退出应用后在后台运行同一设置命令并自动重新打开应用；CLI 可用 `deepseekbot window-zoom-setup-status|enable|disable|cancel` 操作（[#2864](https://github.com/BotHarness/DeepSeekBot/pull/2864)）。

- 消息的收件状态现在会把被 @ 却没有进入收件箱的 Bot 标为“未收到”。在状态卡片里点击某个 Bot，即可查看它的收件记录，这条消息对应的条目会带标签并显示忽略原因（[#2871](https://github.com/BotHarness/DeepSeekBot/issues/2871)）。

- 手机端可在设置中打开“投递状态”（默认关闭），打开后发给 Bot 的消息旁会显示投递状态小饼图，被 @ 却没收到消息的 Bot 也会标出来。点开可查看每个 Bot 的状态，再点某个 Bot 即可查看它的收件记录，这条消息对应的条目会带标签（[#2871](https://github.com/BotHarness/DeepSeekBot/issues/2871)）。

- 飞书和 Discord 群里，其他 Bot 明确 @ 你的 Bot 时现在会唤醒它，你的 Bot 也能在原消息上回复；没有 @ 它的其他 Bot 消息仍然忽略。Bot 会知道发送者是 Bot；同一会话一小时内连续 16 次被 Bot @ 后，之后的 Bot 消息只作为上下文保留，直到有 Human 在该会话发言（[#2872](https://github.com/BotHarness/DeepSeekBot/issues/2872)）。

- 移动端：Bot 资料页的记忆标签新增 **文件 / 变化** 切换。变化按天列出记忆的每次提交，点开可以看到改动了哪些文件以及逐行 diff。记忆里的文件和文件夹改为对齐的卡片，标明是文件夹（含项数）还是文件；编辑文件时整页都是可滚动的文本，不再是带框的输入框（[#2904](https://github.com/BotHarness/DeepSeekBot/issues/2904)）。

- 手机端 Bot 资料的工作分段按最近活动日期列出每个 Assignment 的标题和描述，点开后是只读详情：状态、最新汇报，以及按 MAIN / SUBAGENT 分组、只含公开摘要的步骤时间线；`deepseekbot assignment-timeline` 可读取同一时间线（[#2907](https://github.com/BotHarness/DeepSeekBot/issues/2907)）。

- iOS 和 Android 的 Bot 资料页“文件”标签现在把私聊中共享的内容分为**媒体**（三列图片网格，点按打开图片查看器）和**文件**（显示类型标识、名称、日期和大小的列表）。Bot 与 Bot 的私聊资料页也使用相同视图（[#2909](https://github.com/BotHarness/DeepSeekBot/issues/2909)）。

- 手机 Bot 资料页新增“设置 → 权限”：审批记录列出你对该 Bot 审批请求的答复，始终允许规则显示每条规则自动批准的次数并可撤销。`deepseekbot tool-approval-history` 读取同一份记录，`tool-approval-rules` 现在返回 `autoApprovedCount`（[#2911](https://github.com/BotHarness/DeepSeekBot/issues/2911)）。

- 可以在手机端 Bot 资料页编辑它的记忆文件，包括 `SOUL.md` 和 `MEMORY.md`：保存时会确认记忆没有被改动；如果 Bot 同时改了，手机会显示它的版本并保留你的草稿（[#2913](https://github.com/BotHarness/DeepSeekBot/issues/2913)）。

- 在 Bot 私聊的上下文弹层里，可以查看 Bot 当前会话使用的 System Prompt（按分段展开；有新版本等待新会话或压缩生效时标为“待生效”），以及最近一轮的完整输入，包括 Inbox 内容和回复提醒是怎样拼进去的；旁边的 info 按钮说明底层逻辑。同样的视图也可通过 `deepseekbot bot-system-prompt` 和 `deepseekbot bot-turn-input` 获取（[#2931](https://github.com/BotHarness/DeepSeekBot/pull/2931)）。

- Prompt Preset：可以把 Bot 的 System Prompt 和每轮模板里的行为文字（比如怎样汇报进度、怎样回应 Group 里的 @）改写成具名预设。可以给所有 Bot 选一个全局预设，再让某个 Bot 叠加另一个预设或自己的改动。工具和投递规则保持不变。改动在 Bot 的下一个会话或下一次压缩时生效。也可通过 `deepseekbot prompt-presets`、`prompt-preset-create`、`bot-prompt` 等命令使用（[#2931](https://github.com/BotHarness/DeepSeekBot/pull/2931)）。

- “设置 → 模型与运行”可以调整所有 Bot 自动压缩上下文的时机：占上下文窗口的比例，以及预留的 token 余量。也可通过 `deepseekbot compaction-threshold-set` 设置（[#2931](https://github.com/BotHarness/DeepSeekBot/pull/2931)）。

- 点按锁屏实时活动时，若该请求创建或推进了某个任务（Assignment），现在会直接打开 Bot 资料里的该任务详情，冷启动也一样；其他请求仍打开聊天。`deepseekbot send-status` 和 `deepseekbot device-activity status` 会给出同一 `assignmentId`（[#2943](https://github.com/BotHarness/DeepSeekBot/issues/2943)）。

- Alt+K 现在除了会话名称和设置，还能搜索你可见的所有 Bot 私聊和群聊里的消息。匹配的消息显示在「消息」分组下，带会话、发送者、高亮片段和发送时间；回车打开会话并定位到那条消息。两个字的中文词也能搜到，附件文件名也会被搜索，已隐藏的会话不参与搜索。移动端 Chats 搜索同样列出所有已连接电脑上的匹配消息，点按后打开聊天并定位到该消息。Agent 可用 `deepseekbot message-search --query <text>`（[#3057](https://github.com/BotHarness/DeepSeekBot/pull/3057)）。

- 无需 GitHub 仓库即可把 Bot 直接上传到 Bot Marketplace：用 Connect 登录，首次设置作者名，即可发布 Bot 的 Memory 文件；任何人都能把上架的 Bot 安装为全新 Bot，仅含一次初始提交。CLI 新增 `marketplace-upload`（由 Bot 运行时需要人类批准）和 `marketplace-install`（[#3059](https://github.com/BotHarness/DeepSeekBot/issues/3059)）。

- 让 Tob 帮你分享 Bot：在 Bot 资料页点 **分享到市场**，Tob 会把 Bot 的文件复制成分享草稿，和你逐个文件检查，看起来涉及隐私的内容问你保留、改写还是删掉。Bot 的 Memory 不会被改动，上传到 Tobs 市场或推送到你的 GitHub 都只读检查过的草稿，不带 Git 历史。原来让 Bot 自己推送到 GitHub 的提示词已移除。CLI 新增 `share-draft-start`、`share-draft-show`、`share-draft-file`、`share-draft-decide`、`share-draft-finish`、`share-draft-export` 和 `share-draft-discard`（[#3060](https://github.com/BotHarness/DeepSeekBot/issues/3060)）。

- 在市场面板的**我上传的**里管理上传的 Bot：用某个 Bot 当前的记忆整体替换文件来更新，或连同文件和计数一起删除。已安装的副本保持不变，作者替换文件后会显示**作者已更新**。注销 Connect 账号会一并删除它上传的 Bot。CLI 新增 `marketplace-mine`、`marketplace-delete`（由 Bot 运行时需要人类批准）和 `marketplace-upload --replaces`（[#3061](https://github.com/BotHarness/DeepSeekBot/issues/3061)）。

- 从 Bot 市场安装 Bot 前，Tob 会先检查它的文件（GitHub 条目和上传的 Bot 都会）：安装这一步列出发现的指令注入、把数据发到外部的指令和脚本，在你确认继续之前不会创建任何东西。Tob 没法检查时（没有模型或出错），这一步会说明，你仍可以选择安装。`marketplace-install` 先输出检查结果，再用 `--review <id> --confirm` 安装（[#3063](https://github.com/BotHarness/DeepSeekBot/issues/3063)）。

- Bot Marketplace 里上传的 Bot 详情页会按类型显示文件分布（Markdown、文本、数据、脚本和图片各自的数量和大小），点开任意文本文件即可直接阅读：Markdown 像 README 一样渲染，脚本和其他文本以纯文本显示，脚本始终带标记。CLI 新增 `marketplace-file`（[#3064](https://github.com/BotHarness/DeepSeekBot/issues/3064)）。

- 市场面板顶部新增三行 Bot：热门（近 7 天安装最多）、新上架（近 7 天收录）和上升最快（安装增长最快），每天更新，卡片可一键安装。CLI 新增 `marketplace-sections`（[#3065](https://github.com/BotHarness/DeepSeekBot/issues/3065)）。

- 市场面板顶部新增每日精选：每天一篇短文，根据条目介绍和文件挑选几位热门、新上架和上升最快的 Bot，每段下面附有可一键安装的卡片；往期精选按日期列出。CLI 新增 `marketplace-digest` 和 `marketplace-digests`（[#3066](https://github.com/BotHarness/DeepSeekBot/issues/3066)）。

- Tob 现在会把自己答不了的请求交给简介最匹配的同事 Bot：直接在两者的 Bot 私聊里发出，不先征求确认，拿到同事的结果后在 Tob 私聊里回报给你。每次发送都会显示为操作提示；没有合适的 Bot 时，Tob 会如实说明并提议新建一个。审批仍由你决定（[#3086](https://github.com/BotHarness/DeepSeekBot/issues/3086)）。

- 手机上，聊天页顶栏的「Tob 模式」按钮会打开你的 Tob 私聊——和点 Tob 那一行打开的是同一个聊天——它从顶部滑下盖住聊天列表。按返回，或在 iPhone 上从左边缘轻扫，它会向上收回。它打开所选电脑的 Tob；在「全部」或云端视图下，打开最近使用的电脑的 Tob。开启「减弱动态效果」时，它直接出现，不滑动（[#3088](https://github.com/BotHarness/DeepSeekBot/issues/3088)）。

- 移动端聊天页右上角新增原生三点按钮，与点击头像、向左滑动一样打开资料页（[#3191](https://github.com/BotHarness/DeepSeekBot/issues/3191)）。

- 已登录的账号有了个人资料：名字和头像，不用先上传 Bot 也能设置。手机设置页最上方是你的个人资料，可以在这里换头像、改名字；市场会在你上传的 Bot 上显示它们，`deepseekbot marketplace-author-avatar` 也能在命令行里设置头像。上传条款改为在第一次上传时接受，不再在创建资料时接受（[#3115](https://github.com/BotHarness/DeepSeekBot/pull/3115)）。

- 手机端在聊天里左滑打开资料页（资料页改为从右侧推入，带返回按钮），在消息上右滑即可引用回复；CLI 用 `deepseekbot send --reply-to` 发同样的回复（[#3105](https://github.com/BotHarness/DeepSeekBot/pull/3105)）。

- Control Rail 新增「手机 App」按钮。首次会提示 iOS 和 Android 测试版，点开后列出获取方式：iPhone 通过 TestFlight 安装，Android 内测通过 Discord 或 QQ 群申请（[#3192](https://github.com/BotHarness/DeepSeekBot/pull/3192)）。

- 桌面端 Bot 设置最上方新增「个人资料」：登录后可以更换头像、修改名字（会显示在你分享的 Bot 上），也能看到自己的 ID 和邮箱。市场里上传的 Bot 会在作者名前显示作者头像（[#3120](https://github.com/BotHarness/DeepSeekBot/pull/3120)）。

- 手机支持从已保存的单条消息进入反馈，检查材料并获取提交回执。桌面与手机多选提供复制和截图，与诊断上报分开；点击引用的回复仍可跳转到原消息（[#2811](https://github.com/BotHarness/DeepSeekBot/issues/2811)）。

- 桌面端支持对单条消息选择“好／不好”、问题标签和简短评价；可检查附近消息与执行材料，下载同一份快照，或提交至已配置的私有接收服务并获得回执（[#2811](https://github.com/BotHarness/DeepSeekBot/issues/2811)）。

- 在 iOS 和 Android 上创建 Bot 时，起名字这一步会显示一个大头像，可以「换一个」或「从相册选择」。Bot 创建完成后立即套用你选的头像；如果套用失败，Bot 仍会创建，应用会提示你（[#2925](https://github.com/BotHarness/DeepSeekBot/issues/2925)）。

- 从 Chats 顶部下拉并松手，进入当前或最近电脑的 Tob，支持阈值反馈、阈值内取消和已保存的触感偏好；保留顶部入口及 Tob 不可用时的刷新回退（[#3090](https://github.com/BotHarness/DeepSeekBot/issues/3090)）。

- Tob 模式实时遵循“减弱动态效果”设置，无需重启应用（[#3117](https://github.com/BotHarness/DeepSeekBot/pull/3117)）。

- Bot 模式的 QQ Bot 在所连 dsh-im 支持时可以接收私聊：每个私聊作为私信会话进入，回复会发回给发送者（[#2900](https://github.com/BotHarness/DeepSeekBot/pull/2900)）。

- 匿名使用统计现在能看到电脑端和手机端最近新功能的使用情况：快速搜索、布局模式、活动中心的审批、回答和回复、模型方案更换、远程 Host 配对、浏览器和电脑查看器、Connect 登录和 Tob 委派；手机端还包括在通知里审批、分享到对话和 Tob 模式。只发送操作类型（[#3129](https://github.com/BotHarness/DeepSeekBot/pull/3129)）。

### Documentation

- 将安装指南与 README 版本亮点更新为已验证的 Tobs 1.5.2 发布版（[#2777](https://github.com/BotHarness/DeepSeekBot/issues/2777)）。

- 明确 iOS AX 性能调优规范：验证回放有效性，区分 Simulator 诊断与真机 Release 验收，保留匹配的前后采集，并明确 FPS 结论的证据边界（[#2942](https://github.com/BotHarness/DeepSeekBot/issues/2942)）。

- 在产品术语表中加入规范的 Material 3 与 Apple HIG 组件术语，并把职能相同的 Android 与 iOS 组件一一对应（[#3002](https://github.com/BotHarness/DeepSeekBot/issues/3002)）。

### Removed

- 桌面 Bot 模式工作区不再提供「首页」面板。原快捷键（⌘⌥⇧H / Ctrl+Alt+Shift+H，Linux 桌面端为 Ctrl+Alt+Shift+O；自定义快捷键继续有效）改为在消息中打开托布私聊；已保存的简单和高级布局会移除首页，其他面板保持原位（旧布局保留为本地备份）；新手引导的最后一步改为进入托布私聊即完成。跨 Bot 概览继续由活动中心提供，默认模型仍在 Bot 设置 › 模型与运行中设置（[#3089](https://github.com/BotHarness/DeepSeekBot/issues/3089)）。

## [1.5.2] - 2026-10-25

Tobs 默认启用原生桌面窗口缩放，并改进 Windows 和 macOS 的 Computer 运行时复用与安装错误恢复。

移动端条目描述独立版本应用的变化；本次 npm 发布不发布或验收 Android/iOS 安装包。

### Documentation

- 将安装指南更新为已验证的 Tobs 1.5.1 发布包，说明新的 `tobs` 命令与保留的 `deepseekbot` 兼容入口（[#2751](https://github.com/BotHarness/DeepSeekBot/issues/2751)）。

### Fixed

- 修复 macOS 上 DSH 桌面应用将录屏运行时归档误当成虚拟目录的问题，使已校验的安装可以复用而不再重复下载；进入校验与安装阶段后清除下载进度，并以本地化错误提示引导用户打开缺失的 macOS 权限设置（[#2761](https://github.com/BotHarness/DeepSeekBot/issues/2761)）。

- 修复移动端从市场导入 Bot 在创建前被拒绝的问题，将来源检查与导入合并为一个操作，并移除 iOS 和 Android 首页导航下方的继续创建入口（[#2768](https://github.com/BotHarness/DeepSeekBot/issues/2768)）。

- 修复 Windows 桌面应用拒绝复用已校验的录屏组件并暴露 ASAR 清理错误的问题；安装完成后可复用组件，校验与安装时清除下载进度，并显示本地化错误提示（[#2771](https://github.com/BotHarness/DeepSeekBot/issues/2771)）。

- 修复 Android 分区弹层缺少标题、关闭、新建分区、返回及创建操作的问题，可以创建新分区并将聊天加入其中（[#2773](https://github.com/BotHarness/DeepSeekBot/issues/2773)）。

### Changed

- macOS 和 Windows 原生桌面随 Tobs Bundle 默认加载整窗口缩放，无需额外启用命令；浏览器缩放与原生字体偏好保持独立（[#2775](https://github.com/BotHarness/DeepSeekBot/issues/2775)）。

## [1.5.1] - 2026-10-25

Tobs 使用带作用域的 npm 包并保留兼容的 deepseekbot 入口，统一 Bot 显式发送，修复后台 Subagent 汇报和安装后的 CLI 启动。

移动端条目记录独立版本应用的源码和宣传图变化；本次 npm 发布不发布或验收 iOS、Android 安装包。用户在关闭 #2435 后指定发布 1.5.1；下列条目仅描述已实现行为，不代表已支持通用的逐条消息重试与恢复。

### Added

- 新增 Channel 和外部 IM 的统一显式发送入口，由模型按需汇报，可在发送成功后选择结清 Inbox 和结束当前回合，保留群聊草稿审查，并支持外部回复逐条去重（[#2435](https://github.com/BotHarness/DeepSeekBot/issues/2435)）。

### Removed

- 移除模型和直接 CLI 目录中的旧 Bot 发送工具，统一使用 `bot_send_message` 发送、`channel_action` 操作草稿和表情。审批请求不再强制先发说明再重试，由模型判断何时需要解释（[#2435](https://github.com/BotHarness/DeepSeekBot/issues/2435)）。

### Changed

- 独立 Bot Subagent 依次使用允许的显式原生 preset、配置的子 Agent 默认值或当前 DSH 系统默认值；fork 继续继承父级。直接 CLI 调用复用现有父 Agent 的工具执行链，无存活父 Agent 时明确拒绝（[#2435](https://github.com/BotHarness/DeepSeekBot/issues/2435)）。

- iOS 中文应用名称、权限说明和宣传图统一使用“托布 Tobs”，英文名称保持“Tobs”（[#2725](https://github.com/BotHarness/DeepSeekBot/issues/2725)）。

- 中文 iOS 宣传图改用保持宽高比的原始截图，放大标题并保留完整手机框（[#2725](https://github.com/BotHarness/DeepSeekBot/issues/2725)）。

### Fixed

- Mac 桌面组件临时目录清理失败时，保留原始安装错误或取消结果；对暂时性清理故障有限重试，并单独记录诊断（[#2761](https://github.com/BotHarness/DeepSeekBot/issues/2761)）。

- 后台 Subagent 回报可恢复空闲 Bot，使用当前模型显式发送结果；长时间运行的直接 Subagent 调用不再遮蔽后续用户回合的停止与追加指令（[#2435](https://github.com/BotHarness/DeepSeekBot/issues/2435)）。

- npm 拒绝无作用域包名后，Tobs 改用 `@botharness/tobs` 发布，保留 `tobs` 命令和继续支持的 `deepseekbot` 兼容包；npm README 与 GitHub 产品介绍保持一致（[#2744](https://github.com/BotHarness/DeepSeekBot/issues/2744)）。

- 修复桌面会话回到底部按钮：离开最新消息时在输入框上方右侧显示不透明图标，悬停、按住时改变颜色，有新消息时显示数量徽标，到底后隐藏（[#2748](https://github.com/BotHarness/DeepSeekBot/issues/2748)）。

- 打包 `deepseekbot` 时保留 core CLI 入口为外部依赖，避免已有 core 构建产物被再次内联后破坏依赖资源路径，确保安装后的 CLI 正常启动（[#2436](https://github.com/BotHarness/DeepSeekBot/pull/2436)）。

### Documentation

- 补充 Tailscale 桌面远控的前提、步骤与具体构建的 macOS/iOS 验收范围，明确 Connect 限制及 Windows/Android 待验收项（[#2562](https://github.com/BotHarness/DeepSeekBot/issues/2562)）。

## [1.5.0] - 2026-10-24

产品以 Tobs（托布）作为主要名称和 npm 命令，同时保留 deepseekbot 兼容入口；Connect 与 Remote Hosts 连接手机和电脑，Storage 管理保留数据，并改进聊天、插件更新及手机端操作的可靠性。

下列手机端条目描述独立版本的移动 Beta；本次 npm 发布不发布手机 App，也不代表尚未执行的 iOS 或商店验收已通过。

### Added

- **Tobs Connect** 让手机不装 Tailscale 也能连到电脑：在设置 → 设备或用 `deepseekbot connect-sign-in` 让 Host 登录 托布账号后，Host 通过随 DeepSeekBot 一起安装的固定版本 `cloudflared`（或下载一次并核对 SHA-256）只在 `*.deepseekbot.dev` 上公开设备网关。所有登录账号都能关联最多 5 台电脑，手机登录同一账号后点一下即可配对，不用扫码；在手机上**删除账号**会解除所有电脑的关联并删除账号（[#2387](https://github.com/BotHarness/DeepSeekBot/issues/2387)、[#2470](https://github.com/BotHarness/DeepSeekBot/issues/2470)、[#2410](https://github.com/BotHarness/DeepSeekBot/issues/2410)）。
- 有设备和电脑配对后，其他已配对的手机会收到通知，点**移除**即可撤销这台新设备；设置 → 设备会标出最近一天内配对的设备（[#2387](https://github.com/BotHarness/DeepSeekBot/issues/2387)）。
- Bot 设置 → 设备中的**配对手机**改为三步 Tailscale 指引并实时显示状态，确认后可代为运行 `tailscale serve`（[#2399](https://github.com/BotHarness/DeepSeekBot/pull/2399)）。
- 频道列表可以显示远程 Host：在 **+** 菜单里选**添加远程**并粘贴另一台 Host 的配对链接，浏览器就能通过 Tailscale 列出、打开并回复那台 Host 的聊天。列表上方随后出现一排图标，可在**全部**、**本机**和各个远程之间切换，悬停显示名称和未读数，右键可更改图标或移除（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 手机配对先让你在 托布账号和 Tailscale 之间选择；侧边抽屉会列出账号里还没配对的电脑，点一下即可配对；首次配对会说明电脑需要准备什么（[#2512](https://github.com/BotHarness/DeepSeekBot/pull/2512)、[#2387](https://github.com/BotHarness/DeepSeekBot/issues/2387)、[#2402](https://github.com/BotHarness/DeepSeekBot/pull/2402)）。
- **设置 → 数据与隐私 → 存储空间**显示聊天媒体、消息和记忆各占多少空间，可按时间、类型和聊天预览后清理旧媒体或整条旧消息；Bot 正在处理的、尚未发出的和被记忆引用的内容会保留。手机 App 有同样的存储空间页，CLI 可用 `deepseekbot storage-usage`、`storage-cleanup-*` 和 `storage-messages-cleanup-*` 完成同样的操作（[#2430](https://github.com/BotHarness/DeepSeekBot/issues/2430)）。
- **设置 → 数据与隐私 → 清除全部 BotHarness 数据**会先列出要删除和保留的内容并再次确认，然后删除所有 Bot、聊天记录、默认位置的记忆、附件、工作区、IM 连接设置和下载的工具，再重启 Host；`deepseekbot data-reset-preview` 和 `data-reset-confirm` 走同样的流程（[#2426](https://github.com/BotHarness/DeepSeekBot/issues/2426)）。
- 工作区控制栏新增 **Bot 市场面板**：卡片网格随面板宽度排布，按回车搜索，可按最新创建、最近更新或最多 Star 排序，每张卡片都能导入，也能帮你上传 Bot。仓库提供对应语言时按界面语言显示，并可显示一句 AI 摘要；`deepseekbot marketplace-list` 支持 `--sort created` 和 `--lang zh|en`（[#2460](https://github.com/BotHarness/DeepSeekBot/issues/2460)、[#2375](https://github.com/BotHarness/DeepSeekBot/pull/2375)）。
- **Bot 设置 → 插件**列出已安装的 BotHarness 插件（例如 VRM 伴侣），从 npm 检查兼容的新版本并一键更新，装好后自动刷新或提供「立即重启」；`deepseekbot plugin-check`、`plugin-install` 和 `plugin-restart` 可完成同样的操作（[#2472](https://github.com/BotHarness/DeepSeekBot/pull/2472)）。
- VRM 伴侣 Panel 可以在这一版 DeepSeekBot 旁用 `dsh plugin add @botharness/vrm-companion` 单独安装。角色住在有天气、按本地时间变化昼夜和可选镜头巡游的 lo-fi 书房里，表情、打字和空闲小动作跟随 Bot 状态，回复在气泡里逐句说出，可载入你自己的 `.vrm` 文件，界面跟随应用语言（[#2222](https://github.com/BotHarness/DeepSeekBot/issues/2222)、[#2304](https://github.com/BotHarness/DeepSeekBot/issues/2304)、[#2305](https://github.com/BotHarness/DeepSeekBot/issues/2305)、[#2458](https://github.com/BotHarness/DeepSeekBot/pull/2458)）。
- 在手机上向左滑动 Activity 中的回复或未读会话即可清理，需要你处理的请求可以稍后提醒；桌面端 Activity 同步隐藏，筛选 → 已清理 / 已延后 可以恢复，CLI 可用 `deepseekbot inbox --dismissed` 和 `inbox-restore`（[#2404](https://github.com/BotHarness/DeepSeekBot/pull/2404)）。
- 电脑使用系统文件夹选择器时，手机也能浏览电脑上的文件夹并授权给 Bot；`deepseekbot folder-browse` 可列出同样的文件夹（[#2392](https://github.com/BotHarness/DeepSeekBot/pull/2392)）。
- 手机 Beta 可以从任意 App 分享文字、链接、照片和文件给 Bot；Bot 通知显示为带头像和审批按钮的聊天消息（Android 由 App 自己绘制）；实体键盘用 ⌘↩ 或回车发送；长按 App 图标列出最近的聊天；可粘贴剪贴板图片、双击点赞 👍、在最新消息处继续上拉拉起键盘；Android 上左滑会话行可静音、置顶和标为已读（[#2401](https://github.com/BotHarness/DeepSeekBot/pull/2401)、[#2397](https://github.com/BotHarness/DeepSeekBot/pull/2397)、[#2465](https://github.com/BotHarness/DeepSeekBot/pull/2465)、[#2380](https://github.com/BotHarness/DeepSeekBot/pull/2380)、[#2364](https://github.com/BotHarness/DeepSeekBot/pull/2364)、[#2353](https://github.com/BotHarness/DeepSeekBot/pull/2353)）。
- 设备 CLI 与设置 → 设备使用同一所有者，可列出手机、创建私有配对邀请、查看邀请状态和撤销设备；撤销会关闭设备的活动连接（[#2098](https://github.com/BotHarness/DeepSeekBot/issues/2098)）。
- 远程聊天显示所属 Host 的头像、Bot 活动和未读数，在该 Host 更新已读位置，并显示图片、文件和请求卡片；下载和音频仅在操作后加载（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 活动中心按 Host 汇总远程请求、回复和未读聊天，审批、回答、加入决定、延后与清除都发往所属 Host；失败时保留已加载内容并提供重试，已处理或过期的请求不能重复提交（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 远程 Host 设置支持修改模型和预设、查看用量与记忆活动、预览并确认存储清理；过期的模型修改会被拒绝（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 远程 Bot 会话可通过支持的配对设备路由打开 Browser 和 Computer 查看器；暂停 Bot 后才能接管，画面断线恢复后须重新接管。关闭时交还控制，移除 Host 时最多等待五秒清理，再撤销配对（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- **远程聊天与本机聊天显示一致**：网页端打开远程 Host 上的聊天时，图片、文件、工具审批卡、提问卡和私密输入卡都用与本机相同的渲染器显示。图片和文件通过本浏览器的配对从该 Host 加载，批准、回答或提交都在该 Host 上执行（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 手机聊天行支持滑动显示置顶、添加到分区和静音，也可通过无障碍菜单操作。在会话所属的远程 Host 选择或新建分区；添加失败后重试会复用已创建的分区，切换 Host 后拒绝旧操作。iOS 保留左边缘抽屉手势和聊天预览（[#2519](https://github.com/BotHarness/DeepSeekBot/issues/2519)）。
- 新增首片 Windows 到 Android 的 Local Computer 视频路径，复用已配对加密 LAN 通道，明确接管，释放控制或重启后 Bot 仍保持暂停；视频路径没有图片回退。画面停滞时仍可释放与重新连接，Connect 继续拒绝，等待后续切片。真机与 Human 验收仍待完成；接管后降级时，恢复过程必须协调并保留暂停状态（[英文指南](docs/local-computer-video.md)，[中文指南](docs/local-computer-video.zh.md)，[#2558](https://github.com/BotHarness/DeepSeekBot/issues/2558)）。
- 手机聊天页展示远程 Host 的分区和顺序，置顶分区可折叠，使用与其他分区相同的完整聊天行，展示消息摘要、未读及状态。搜索临时平铺列表；取消置顶后恢复原分区位置。整理模式与拖动操作留待后续切片（[#2571](https://github.com/BotHarness/DeepSeekBot/issues/2571)）。
- 设备页和 CLI 新增默认关闭的加密局域网手机配对，手机经电脑批准后访问，撤销立即生效（[#2599](https://github.com/BotHarness/DeepSeekBot/issues/2599)）。
- 新增电脑端 SSH 隧道命令，可在浏览器操作已运行的 Linux Host，并保留 Host 密钥校验、设备批准与吊销（[#2607](https://github.com/BotHarness/DeepSeekBot/issues/2607)）。
- 手机配对支持从相册在本机识别二维码，电脑端分别提供局域网和 Tailscale 连接引导，继续沿用指纹确认和设备批准流程（[#2614](https://github.com/BotHarness/DeepSeekBot/issues/2614)）。
- 新增移动端原生空白 Bot 创建，可选择已配对 Host、保存草稿、在响应中断后恢复同一次创建，并在完成时保留当前导航；CLI 可查询同一创建回执。市场、Git 链接和 Zip 导入仍属于已接受设计的后续切片（[ADR-0247](docs/decisions/bots.md#adr-0247)，[#2629](https://github.com/BotHarness/DeepSeekBot/issues/2629)）。
- 新增移动端原生 Git Bot 导入，可修改名称和目标环境、确认来源版本，并在请求中断后恢复原来的 Bot 与聊天；对应 CLI 查询使用同一份 Host 回执（[#2635](https://github.com/BotHarness/DeepSeekBot/issues/2635)、[ADR-0247](docs/decisions/bots.md#adr-0247)）。
- 新增移动端原生市场浏览、搜索、主题和 Bot 详情，无需连接电脑即可查看；导入保留已审阅的来源，并进入统一的目标环境与名称确认页（[#2636](https://github.com/BotHarness/DeepSeekBot/issues/2636)）。
- 新增移动端原生 Bot Zip 导入：保留所选文件、显示分块上传进度、校验预览、允许修改名称和目标 Host，并在中断后恢复同一个 Bot 和私聊。Host 暂存独立过期，持久导入回执继续保留；CLI 使用相同的上传、预览、导入和查询能力（[#2637](https://github.com/BotHarness/DeepSeekBot/issues/2637)）。
- 移动端创建菜单可直接进入从零创建、Zip、市场和 Git 导入；市场卡片与详情展示头像、横幅，并提供简洁的搜索与筛选入口（[#2644](https://github.com/BotHarness/DeepSeekBot/issues/2644)）。
- iPhone 可通过已配对的局域网观看 Mac 主屏幕，明确接管后点击，再交还给 Bot；原生视频接收需要重新构建 iOS 应用，视频失败不会回退到截图（[#2653](https://github.com/BotHarness/DeepSeekBot/issues/2653)）。
- iOS 和 Android 在 Bot 回复正文首次流式显示于前台聊天时轻震一次，并遵循本机触觉反馈设置（[#2666](https://github.com/BotHarness/DeepSeekBot/issues/2666)）。
- Android 使用原生 Material 3 对话框创建空白 Bot、从 Git 导入 Bot 和创建远程 Host 群频道。创建频道时可多选同一电脑的 Bot，切换电脑会清空选择；已提交的操作保留原目的地以便恢复（[#2673](https://github.com/BotHarness/DeepSeekBot/issues/2673)）。
- 新增 Bot 创建及 Git、Zip、商城导入的手机匿名统计，区分预览、提交和恢复结果，沿用统计开关与正式采集资格门槛（[#2682](https://github.com/BotHarness/DeepSeekBot/issues/2682)）。
- 手机设置新增语言和外观选项：可跟随系统、选择中文或英文、固定浅色或深色；选择即时生效并保存在手机本地，保留当前聊天和草稿（[#2702](https://github.com/BotHarness/DeepSeekBot/issues/2702)）。
- Bot 私信中来自其他会话的记忆更新支持「简约 / 详细」切换，沿用原有显示开关，两种模式均可点击查看完整变更（[#2712](https://github.com/BotHarness/DeepSeekBot/issues/2712)）。
- 新增 Tobs npm 包与 `tobs` 命令，保留兼容的 `deepseekbot` 入口，两者沿用同一发布实现、配置与数据（[#2722](https://github.com/BotHarness/DeepSeekBot/issues/2722)）。
- Android 桌面显示名更新为 Tobs／托布，保留应用 ID、签名配置与旧配对链接，并在选择备用图标时保留分享和配对入口（[#2722](https://github.com/BotHarness/DeepSeekBot/issues/2722)）。

### Changed

- 会话视图、Bot 列表、频道侧栏面板、停靠面板外框、Activity 收件箱、首页概览和 IM 应用设置只在自己显示的数据变化时才重新渲染，流式回复、搜索输入和其他 Bot 的 Activity 不再让它们重绘；在脚本负载下，侧栏的 React commit 从 2,640 次降到 80 次（[#2439](https://github.com/BotHarness/DeepSeekBot/issues/2439)、[#2449](https://github.com/BotHarness/DeepSeekBot/issues/2449)、[#2450](https://github.com/BotHarness/DeepSeekBot/issues/2450)、[#2453](https://github.com/BotHarness/DeepSeekBot/issues/2453)、[#2454](https://github.com/BotHarness/DeepSeekBot/issues/2454)、[#2455](https://github.com/BotHarness/DeepSeekBot/issues/2455)）。
- VRM 伴侣打开时不再因编译着色器而卡住，静止时以 30fps 绘制，卡顿后会恢复分辨率；在没有显卡加速的电脑上显示静态画面和 **Show 3D anyway**，不再以约 1fps 运行（[#2446](https://github.com/BotHarness/DeepSeekBot/pull/2446)、[#2458](https://github.com/BotHarness/DeepSeekBot/pull/2458)）。
- 桌面端面板标题栏的按钮立即显示提示，面板标题会说明可以拖动或点击隐藏，Bot 设置侧栏的每个分类前都有图标（[#2386](https://github.com/BotHarness/DeepSeekBot/pull/2386)、[#2396](https://github.com/BotHarness/DeepSeekBot/pull/2396)）。
- 手机 Beta 可以处理以前必须回到电脑的请求：文件夹请求、带 diff 和风险提示的“允许这次／始终允许／拒绝”工具审批、对被自动拒绝的调用允许一次、入群申请，以及回复等待中或受阻的 Assignment，并都会推送通知（[#2080](https://github.com/BotHarness/DeepSeekBot/issues/2080)）。
- 手机 Beta 更贴合各平台：输入栏对齐 iOS 26 信息或 Material 3，Android 聊天顶栏悬浮，上下边缘渐隐更柔和，对话和 Activity 顶栏的搜索与按钮改为原生；Android 改用 Material 3 导航栏和创建 FAB、导航抽屉、分段列表、选择控件、加载指示器和返回行为。**自定义电脑**改为选择图标和颜色，并显示在每个会话名后面（[#2355](https://github.com/BotHarness/DeepSeekBot/pull/2355)、[#2398](https://github.com/BotHarness/DeepSeekBot/pull/2398)、[#2394](https://github.com/BotHarness/DeepSeekBot/pull/2394)、[#2425](https://github.com/BotHarness/DeepSeekBot/pull/2425)、[#2377](https://github.com/BotHarness/DeepSeekBot/pull/2377)、[#2487](https://github.com/BotHarness/DeepSeekBot/pull/2487)、[#2350](https://github.com/BotHarness/DeepSeekBot/pull/2350)、[#2351](https://github.com/BotHarness/DeepSeekBot/pull/2351)、[#2348](https://github.com/BotHarness/DeepSeekBot/pull/2348)、[#2342](https://github.com/BotHarness/DeepSeekBot/pull/2342)、[#2354](https://github.com/BotHarness/DeepSeekBot/pull/2354)、[#2343](https://github.com/BotHarness/DeepSeekBot/pull/2343)、[#2358](https://github.com/BotHarness/DeepSeekBot/pull/2358)、[#2461](https://github.com/BotHarness/DeepSeekBot/pull/2461)、[#2499](https://github.com/BotHarness/DeepSeekBot/pull/2499)）。
- 手机通知选择保存在手机并同步到所有配对 Host，重新配对后也会恢复；浏览器为每个远程 Host 分别设置页面打开期间的提醒，重连后不重播旧事项（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 手机聊天页改为从左侧抽屉选择全部或一个 Host 的单列表，保留完整读屏名称和可缩放图标；Android 跟随选中 Host 的颜色，全部视图和 iOS 保留默认强调色。连续切换保留最新 Host 选择，也不会覆盖明确选中的全部视图（[#2518](https://github.com/BotHarness/DeepSeekBot/issues/2518)）。
- Connect 登录会说明如何用无痕窗口切换账号，并显示当前邮箱和退出入口；手机登录要求重新验证身份，不再默默沿用浏览器会话（[#2520](https://github.com/BotHarness/DeepSeekBot/issues/2520)）。
- iOS 消息输入框将附件按钮收进同一个更高的圆角容器，为输入区域留出更多空间（[#2566](https://github.com/BotHarness/DeepSeekBot/issues/2566)）。
- 将远程 Host 的外观、通知、模型、用量和存储统一到一个设置窗口，UI 与 `host-look` CLI 共用设备本地的显示名称、图标和颜色（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- Connect 在提供加密通道前拒绝私密输入及已知的凭据设置方法，远程聊天提示在本机或通过 Tailscale 填写密钥。手机内的完整 Host WebView 及入口在所有路由上移除，保留原生页面。感谢 Vain 指出信任边界问题（[#2541](https://github.com/BotHarness/DeepSeekBot/issues/2541)）。
- Host 与手机端匿名统计的每条事件现在都附带版本和粗粒度设备信息，便于按版本与设备类别比较使用情况和错误，并保留退出统计及数据隐私保护机制（[#2556](https://github.com/BotHarness/DeepSeekBot/issues/2556)）。
- Android 电脑视频加入大光标、支持拖动滚屏与滑块反馈的图标左右键、紧凑横屏工具栏，以及单一「接管／交还 Bot」按钮；观看时隐藏鼠标控制，顶对齐预览保留双指自由缩放平移和明确归位（[#2559](https://github.com/BotHarness/DeepSeekBot/issues/2559)）。
- 手机连接失败时提供 Wi-Fi／局域网或远程网络检查建议；Computer 按断线、视频故障和设备拒绝分别提供重试、重新连接视频与重新配对入口（[#2559](https://github.com/BotHarness/DeepSeekBot/issues/2559)）。
- Android Computer 在两种应用主题下都使用纯黑画布和深色控件，左侧返回按钮与 显示连接及控制图标的 Host 环境胶囊分开，底部操作使用分组的原生 Material 按钮，键盘按钮显示输入是否开启；左右键点击确认后，分别在鼠标位置显示短暂的蓝色或橙色波纹。([#2559](https://github.com/BotHarness/DeepSeekBot/issues/2559))
- Android 向下滚动时导航栏下移隐藏，新建 FAB 以底边中点为支点缩小并淡出；向上滚动恢复，开启屏幕阅读器时两者始终可见。([#2669](https://github.com/BotHarness/DeepSeekBot/issues/2669))
- Android Computer 放慢点击波纹，左右键只负责点击，中间滚动区域支持按住持续滚动；接管后在原生 Material 工具栏显示键盘和归位图标。聊天与动态恢复原生导航栏，图标和标签横向排列，动态保留图标并在标签中显示待处理数量。([#2559](https://github.com/BotHarness/DeepSeekBot/issues/2559), [#2669](https://github.com/BotHarness/DeepSeekBot/issues/2669))
- Bot 市场卡片显示顶部横幅，采用扁平无描边样式和主色导入按钮，搜索框、上传和排序控件统一高度。默认按最多 Star 排序，在当前设备记住排序选择；Star 相同时依次按最后更新和创建时间排序（[#2568](https://github.com/BotHarness/DeepSeekBot/issues/2568)）。
- iOS 聊天操作改用原生按钮和系统图标；听写保留点按、长按、取消和锁定操作，使用原生触摸识别，并在未锁定的长按被打断时取消听写（[#2575](https://github.com/BotHarness/DeepSeekBot/issues/2575)）。
- 手机 Connect 使用原生分组展示账户操作和电脑，标明离线及已添加状态，支持多选后逐台核对指纹并添加。新增连接默认保留电脑名称，可稍后在设置中重命名（[#2581](https://github.com/BotHarness/DeepSeekBot/issues/2581)）。
- 聊天行移除常驻更多按钮，为会话内容留出空间。滑动可置顶、添加到分区和静音；长按打开包含标为已读的完整菜单，iOS 保留原有预览。屏幕阅读器操作继续可用，标题栏、头像和滑动操作栏采用统一水平留白（[#2588](https://github.com/BotHarness/DeepSeekBot/issues/2588)）。
- 手机的加入分组弹层改用原生顶部关闭和新建操作、原生分组选择行，并在加载时显示进度，避免误以为列表为空；创建与重试仍由原 Host 处理（[#2619](https://github.com/BotHarness/DeepSeekBot/issues/2619)）。
- 原生分区面板右上角改用 + 图标新建分区，保留读屏名称；Android 顶部操作提供平台支持的图标（[#2619](https://github.com/BotHarness/DeepSeekBot/issues/2619)）。
- 手机分区选择器固定将“未分组”放在分隔线之前，并用主色对勾标记当前归属；选择“未分组”只解除分区归属（[#2619](https://github.com/BotHarness/DeepSeekBot/issues/2619)）。
- 移动端导航和自定义选项在实际切换时提供触感反馈，审批与选择提交在被接受后才反馈；界面设置可关闭这台设备上应用额外添加的震感，按压视觉反馈仍然保留（[#2624](https://github.com/BotHarness/DeepSeekBot/issues/2624)）。
- 移动端市场卡片和 Bot 详情保留简介内容，不再显示“AI 生成的简介”标注（[#2646](https://github.com/BotHarness/DeepSeekBot/issues/2646)）。
- 移动端市场直接展示排序和常用标签，加入 iOS 悬浮玻璃导航与底部确认搜索，并对齐主题筛选面板的关闭按钮（[#2648](https://github.com/BotHarness/DeepSeekBot/issues/2648)）。
- 聊天列表的创建按钮改用 iOS 原生菜单和 Material 3 菜单，直接显示四个 Bot 来源，去掉重复标题；附件按钮改为原生弹出菜单，两个加号菜单在触感开启时仅展开轻震一次（[#2650](https://github.com/BotHarness/DeepSeekBot/issues/2650)）。
- 将 Android 底部导航改为圆角悬浮岛，与安全区边缘保持 16dp 间距，去掉高度与阴影，并保留选中指示和系统字体缩放（[ADR-0235](docs/decisions/mobile-ui.md#adr-0235)，[#2655](https://github.com/BotHarness/DeepSeekBot/issues/2655)）。
- Android 的市场排序等行内选项改用 Material 3 按钮组，保留单选、触觉反馈和大字体下的可读选项；标签筛选使用无边框 chips（[#2656](https://github.com/BotHarness/DeepSeekBot/issues/2656)）。
- iOS Computer 查看页改用透明原生顶部栏，显示电脑名称及连接、控制状态图标，并采用突出接管操作的原生工具栏、独立多指触控板与系统键盘输入、仅转圈的等待状态、纯黑画布，以及区分左右键的已接收点击波纹（[#2662](https://github.com/BotHarness/DeepSeekBot/issues/2662)）。
- iOS Computer 改为在画面上单指移动指针，配合原生鼠标图标按钮和固定的单指滚动图标区，操作区不随字号或画面缩放而放大；Android 复用左右键与滚轮 SVG，保留原生按钮和手势；人工远控入口不再要求开启 Bot 的电脑工具（[#2662](https://github.com/BotHarness/DeepSeekBot/issues/2662)）。
- Android 聊天列表移除行左滑，长按原生面板顶部居中显示会话头像和名称，正文保留置顶、移动分组、静音三个图文操作。底部导航改为上方图标、下方标签，待处理 Activity 数量替换图标（[#2669](https://github.com/BotHarness/DeepSeekBot/issues/2669)）。
- Android 新建 Bot 和频道改为完整页面，采用设置页风格表单和原生操作按钮，为输入与选择 Bot 留出更多空间（[#2683](https://github.com/BotHarness/DeepSeekBot/issues/2683)）。
- Android 群组频道的邀请 Bot 改为可下拉关闭的原生抽屉，支持勾选多个 Bot，再点击顶部主题色对勾统一确认（[#2684](https://github.com/BotHarness/DeepSeekBot/issues/2684)）。
- Android 聊天与动态页面向下滚动时同步收起顶部和底部导航，向上滚动时恢复；搜索和 TalkBack 开启时保持控件可见（[#2686](https://github.com/BotHarness/DeepSeekBot/issues/2686)）。
- 将 iOS 设置入口从聊天列表右上角移到底部栏，点击仍打开原有设置抽屉（[#2689](https://github.com/BotHarness/DeepSeekBot/issues/2689)）。
- Android Computer 左右键按钮复用 iOS 和中键滚动区域的同一套鼠标 SVG 图标，并保留原生 Material 按钮（[#2690](https://github.com/BotHarness/DeepSeekBot/issues/2690)）。
- 将 Android 设置入口从聊天列表顶部移到底部导航栏；点击仍打开现有设置抽屉，并保留当前标签页（[#2691](https://github.com/BotHarness/DeepSeekBot/issues/2691)）。
- 开发运行时和 SDK 更新至 DeepSeek Harness 0.2.1-rc.3，保留文件工具、Go Session 补丁和旧版本发布检查；安装和开发启动支持 0.2.0 及后续预发布版本，不再与构建版本绑定；可选桌面缩放按适配器协议和完整性检查，不再限制具体 rc（[#2713](https://github.com/BotHarness/DeepSeekBot/issues/2713)）。
- 开发启动会校验 Profile 路径与参数，在 macOS/Linux 追踪继承归属标记的独立后台准备进程，并阻止修改运行中的 Home，持续追踪中断安装与 Host 的进程归属，清理失败启动期间新增的子进程，允许 Windows 独立目录并行，并跳过上游已原生修复的 Go Session 补丁（[#2713](https://github.com/BotHarness/DeepSeekBot/issues/2713)）。
- 应用品牌采用 Tobs（托布，Team of bots／Thousands of Bots），短链入口迁至 go.tobs.app，保留旧域名、短码与数据；市场和统计服务支持新官网来源（[#2722](https://github.com/BotHarness/DeepSeekBot/issues/2722)）。
- iOS 应用显示名、权限提示和应用内品牌更新为 Tobs／托布，保留原安装、配对链接及应用身份（[#2725](https://github.com/BotHarness/DeepSeekBot/issues/2725)）。
- 浏览器、电脑控制、权限与审批策略修改，以及 Tob 更新、重启和删除 Bot 的审批现可显式保存“始终允许”；密钥命令通知也提供该选项（[#2730](https://github.com/BotHarness/DeepSeekBot/issues/2730)）。
- Android 更多操作、长按、消息、附件和创建菜单统一使用 Material 3 Expressive 圆角分组，每个操作行都显示图标和文字（[#2675](https://github.com/BotHarness/DeepSeekBot/issues/2675)）。
- Android 聊天、Activity、Marketplace 和模型选择器改用原生 Material 3 搜索条，保留即时筛选并提供清除按钮（[#2658](https://github.com/BotHarness/DeepSeekBot/issues/2658)）。

### Fixed

- 修复自 1.4.0 起 Bot 模式在长对话中空闲时卡顿的问题：隐藏的悬浮工具栏不再让每次重绘重建所有气泡，引导轮询不再重渲染整个对话，消息时间与折叠尺寸的计算也更省（[#2413](https://github.com/BotHarness/DeepSeekBot/issues/2413)）。
- DSH 0.2.1 上的 **立即更新** 恢复可用：现在用 npm 安装包原地升级，装好后页面自动刷新、无需重启，提示会用一行说明失败原因。DeepSeekBot 1.4.1 及更早版本仍需手动更新一次（[#2382](https://github.com/BotHarness/DeepSeekBot/pull/2382)、[更新指南](docs/update-deepseekbot.md)）。
- Host 会清除超过一天的中断上传，并每天清除超过 30 天且没有任何引用的附件，磁盘不再被无法显示的文件持续占用（[#2430](https://github.com/BotHarness/DeepSeekBot/issues/2430)）。
- 在手机上取消配对电脑时，会同时在那台电脑上撤销这台手机，并清掉手机上它留下的通知、缓存聊天和快捷方式；连不上电脑时，手机会提示你去电脑的 设置 › 设备 里移除（[#2409](https://github.com/BotHarness/DeepSeekBot/issues/2409)、[#2464](https://github.com/BotHarness/DeepSeekBot/pull/2464)）。
- 删除 Bot 后，它的私聊会离开频道列表，不再残留并报模型设置错误；历史仍可在“隐藏的频道”中只读查看（[#2417](https://github.com/BotHarness/DeepSeekBot/pull/2417)）。
- 从 Bot 市场安装 Bot 恢复正常，不再报 `unexpected "origin"`；市场刷新在缺少密钥而跳过 AI 摘要时会记录日志（[#2460](https://github.com/BotHarness/DeepSeekBot/issues/2460)、[#2441](https://github.com/BotHarness/DeepSeekBot/pull/2441)）。
- 在网页端和桌面端输入框里用 Ctrl+V 粘贴图片只会添加一张，不再重复（[#2390](https://github.com/BotHarness/DeepSeekBot/pull/2390)）。
- `deepseekbot` CLI 通过 tailnet 名称访问 Host 时返回 `host-untrusted` 并指出 `--trusted-host` 参数，不再误报“刷新启动令牌”（[#2418](https://github.com/BotHarness/DeepSeekBot/pull/2418)）。
- **配对手机**确认框改为提示用 `tailscale serve --https=443 off` 撤销，只移除 DeepSeekBot 发布的那一条；Connect relay 限制在线 tunnel 总数、按账号限流，并限制回收重试次数（[#2415](https://github.com/BotHarness/DeepSeekBot/pull/2415)、[#2387](https://github.com/BotHarness/DeepSeekBot/issues/2387)、[#2410](https://github.com/BotHarness/DeepSeekBot/issues/2410)）。
- VRM 伴侣不会再在状态连接短暂中断时把回复截在第一个字，长回复留在面板内；网页、手机和角色上的 Bot 状态也不再在“思考”和短工具调用之间来回闪（[#2222](https://github.com/BotHarness/DeepSeekBot/issues/2222)）。
- 手机 Beta 修复：照片、文件和粘贴的图片恢复发送；新私聊发出第一条消息后不再变空白；iPhone 流式回复不再闪烁跳动；Android 通知保留头像，角标清零时不再被清掉，处理后自动消失，点击能打开对应会话；在手机上处理的请求显示为本机处理；审批按 App 语言显示；大字体下名称和预览保持可读；打开聊天直接停在最新消息；加载指示器改为原生；修复 Android 实体键盘、大字体图标、文件夹选择器和 ⋯ 菜单问题（[#2444](https://github.com/BotHarness/DeepSeekBot/pull/2444)、[#2490](https://github.com/BotHarness/DeepSeekBot/pull/2490)、[#1845](https://github.com/BotHarness/DeepSeekBot/issues/1845)、[#2483](https://github.com/BotHarness/DeepSeekBot/pull/2483)、[#2485](https://github.com/BotHarness/DeepSeekBot/pull/2485)、[#2491](https://github.com/BotHarness/DeepSeekBot/pull/2491)、[#2494](https://github.com/BotHarness/DeepSeekBot/pull/2494)、[#2080](https://github.com/BotHarness/DeepSeekBot/issues/2080)、[#2443](https://github.com/BotHarness/DeepSeekBot/pull/2443)、[#2422](https://github.com/BotHarness/DeepSeekBot/pull/2422)、[#2421](https://github.com/BotHarness/DeepSeekBot/pull/2421)、[#2427](https://github.com/BotHarness/DeepSeekBot/pull/2427)、[#2366](https://github.com/BotHarness/DeepSeekBot/pull/2366)、[#2416](https://github.com/BotHarness/DeepSeekBot/pull/2416)、[#2488](https://github.com/BotHarness/DeepSeekBot/pull/2488)、[#2507](https://github.com/BotHarness/DeepSeekBot/pull/2507)、[#2516](https://github.com/BotHarness/DeepSeekBot/pull/2516)）。
- 切换远程 Host 或频道时清空未发送的远程草稿，避免误发；窄活动面板会将操作换行，远程失败时保留标题、关闭入口和本地化重试提示（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 移除远程 Host 会清除该浏览器的通知选择，重新配对默认关闭通知，其他 Host 的选择不受影响（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 手机原生模块对齐 Expo SDK 58 补丁基线；验收前须重建 iOS 和 Android 开发客户端，Expo 58.0.16 二进制不具备本次验收资格（[#2500](https://github.com/BotHarness/BotHarness/issues/2500)）。
- Browser 和 Computer 产物在 Windows 与 Linux 使用一致的 StyleX 令牌派生类名，使提交的构建可重复生成（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- Connect 会在大约一分钟内发现账号删除或会话撤销，停止隧道、清除会话，并提示 Host 重新登录（[#2526](https://github.com/BotHarness/DeepSeekBot/issues/2526)）。
- 修复 Dev 与正式版手机 App 争用同一链接的问题：公共配对链接归正式版，Dev 使用独立配对链接及 Expo 启动链接；在任一 App 内扫描或粘贴已有配对链接仍然可用（[#2322](https://github.com/BotHarness/DeepSeekBot/issues/2322)）。
- development client 的 `phone-notifications` 命令显式等待 Hermes 中手机 owner 的异步结果，拒绝将 Promise 内部字段误报为成功；写入超时后仍须先读回再决定是否重试（[#2500](https://github.com/BotHarness/DeepSeekBot/issues/2500)）。
- 原生手机的 Blob 未提供 `arrayBuffer()` 时，也能通过 Connect 上传附件。读取失败或取消会停止上传，不会退回明文（[#2542](https://github.com/BotHarness/DeepSeekBot/issues/2542)）。
- 修复手机端聊天列表在大字号下将时间排到标题下方的问题；标题与时间保持同一行，预览位于第二行，并保留完整的无障碍文本（[#2553](https://github.com/BotHarness/BotHarness/issues/2553)）。
- 修复 Windows 本机电脑视频因 Electron 启动输出、输入流及显示通知而无法启动的问题，并处理非整数显示缩放带来的尺寸误差（[#2558](https://github.com/BotHarness/BotHarness/issues/2558)）。
- Android Release：保留 WebRTC/JNI Zero 入口，修复打开电脑视频时的原生崩溃。需要重新构建 Android 应用（[#2558](https://github.com/BotHarness/BotHarness/issues/2558)）。
- Android Computer 在双指松开时保留最后的缩放位置，新增二维滚动区和提交文字的键盘入口，并去掉输入前重复的远端光标动画（[#2559](https://github.com/BotHarness/DeepSeekBot/issues/2559)）。
- Android Computer 通过手机原生键盘直接输入电脑当前焦点字段，不再显示额外输入框或发送栏。稳定的原生焦点避免编辑器更新时反复收起键盘；组合输入、退格和回车继续受当前控制授权约束。([#2559](https://github.com/BotHarness/DeepSeekBot/issues/2559))
- 将移动端启动时的模板占位图替换为适配浅色和深色模式的 Bot 头像；已安装的应用需要更新原生安装包（[#2577](https://github.com/BotHarness/DeepSeekBot/issues/2577)）。
- iOS 的“退出登录”和“删除账户”操作统一为文字与图标使用危险操作颜色（[#2581](https://github.com/BotHarness/DeepSeekBot/issues/2581)）。
- iOS 账户操作图标直接使用危险操作颜色，并在统一图标槽内对齐，同时校正“退出登录”图形的视觉中心（[#2581](https://github.com/BotHarness/DeepSeekBot/issues/2581)）。
- 修复从另一个浏览器来源配对远程 Host 后，浏览器请求元数据被传入 Host 内部连接，导致聊天列表一直无法连接的问题（[#2584](https://github.com/BotHarness/DeepSeekBot/issues/2584)）。
- 修复 Bot 提问被通用 Host 客户端提前接收、导致会话和远程活动中心没有问题卡片的情况；现在可直接回答并让 Bot 继续（[#2590](https://github.com/BotHarness/DeepSeekBot/issues/2590)）。
- 修复 iOS 听写按钮点按或长按无法启动语音识别的问题，录音手势改为在原生开始事件后激活（[#2591](https://github.com/BotHarness/DeepSeekBot/issues/2591)）。
- iOS 听写入口改用原生开始/停止按钮，居中显示麦克风图标，替换不可靠的长按拖动手势（[#2594](https://github.com/BotHarness/DeepSeekBot/issues/2594)）。
- 修复 Android 聊天气泡中的 Markdown 列表缩成窄列的问题，覆盖长回复和嵌套列表（[#2596](https://github.com/BotHarness/BotHarness/issues/2596)）。
- 修复 Android Release lint 拒绝加密局域网策略的问题，显式将原有四项例外限制为精确域名（[#2599](https://github.com/BotHarness/DeepSeekBot/issues/2599)）。
- 退出登录和删除账号均需二次确认，并说明各自影响。确认后移除此手机中已记录归属该账号的连接，保留手动和未记录归属的旧配对；清理或删除未完成时保留恢复状态，远端结果未知时可再次确认仅清理此手机（[#2603](https://github.com/BotHarness/DeepSeekBot/issues/2603)）。
- iOS 聊天听写不再因短暂停顿自动结束，可继续说话后手动点击停止（[#2608](https://github.com/BotHarness/DeepSeekBot/issues/2608)）。
- 电脑断连时保留发送按钮并禁用，保留草稿，恢复连接后即可继续发送（[#2610](https://github.com/BotHarness/DeepSeekBot/issues/2610)）。
- 修复手机中文界面的配对设备拒绝说明显示英文的问题，保留“重新配对”入口（[#2621](https://github.com/BotHarness/DeepSeekBot/issues/2621)）。
- iOS 表单输入框随系统字号实时调整高度，并保留草稿和焦点，避免新建分区时大字体被裁切（[#2628](https://github.com/BotHarness/DeepSeekBot/issues/2628)）。
- 打开消息附件菜单或聊天列表的创建面板时，现在会提供一次轻触感，并遵循本机的触感反馈设置（[#2642](https://github.com/BotHarness/DeepSeekBot/issues/2642)）。
- 修复 iOS 远控 Mac 时按住滚轮区域会逐格停顿的问题，改用限速连续滚动，并在松手、断连或交还控制后停止（[#2662](https://github.com/BotHarness/DeepSeekBot/issues/2662)）。
- 对齐 iOS 和 Android 上聊天页 header、频道列表与动态页 header 的左右间距，切换页面时按钮横向位置保持一致（[#2670](https://github.com/BotHarness/DeepSeekBot/issues/2670)）。
- 支持 Computer 的已配对 Host 上，所有 Bot 都显示供人类使用的 Computer 入口，不再取决于单个 Bot 的 Computer 工具设置。不支持的 Host 保持不可用，暂时的状态查询失败保留上次确认的能力（[#2687](https://github.com/BotHarness/DeepSeekBot/issues/2687)）。
- 新建频道使用正确文案和顶部确认入口；Android 通过与邀请 Bot 相同的多选抽屉选择成员，无需在表单中滚动长列表（[#2700](https://github.com/BotHarness/DeepSeekBot/issues/2700)）。
- Android Bot 多选抽屉为虚拟列表中的原生成员行提供初始最小尺寸，并移除空头像容器，使新建频道的候选行能够正常测量和显示（[#2706](https://github.com/BotHarness/DeepSeekBot/issues/2706)）。
- 新建频道选择成员时显示 Bot 头像，与邀请 Bot 抽屉保持一致（[#2708](https://github.com/BotHarness/DeepSeekBot/issues/2708)）。
- 按 Expo Doctor 对齐 SDK 58 补丁依赖，并重新构建原生安装包（[#2708](https://github.com/BotHarness/DeepSeekBot/issues/2708)）。
- 手机语言和外观设置改为与相邻选项对齐的“图标 + 标签”设置行，并保留原生单选菜单（[#2710](https://github.com/BotHarness/DeepSeekBot/issues/2710)）。
- Android 偏好菜单在标签左侧显示选项图标，右侧仅保留一个选中勾，高亮颜色跟随应用主题色（[#2714](https://github.com/BotHarness/DeepSeekBot/issues/2714)）。
- iOS 语言和外观菜单补上原生选项图标，保留系统单选标记及菜单样式（[#2714](https://github.com/BotHarness/DeepSeekBot/issues/2714)）。
- 修复 Bot 聊天开启完全访问后，委托子代理在首次模型请求前被拦截的问题。子代理继续使用受限工作区且不可申请审批，父会话保持所选访问权限（[#2727](https://github.com/BotHarness/DeepSeekBot/issues/2727)）。
- 修复工作区授权的文件夹浏览器无法离开 Windows 用户目录所在盘的问题：现在可直接点击可用磁盘，浏览并授权文件夹，也可选择输入完整路径跳转（[#2728](https://github.com/BotHarness/DeepSeekBot/issues/2728)）。
- 修复手机静默断线和网络切换后的恢复，补齐 Tailscale、Connect 和局域网的引导；设备设置会提示检查结果已过期、作废旧地址的配对码，并支持生成失败后直接重试（[#2731](https://github.com/BotHarness/DeepSeekBot/issues/2731)）。
- Android 聊天主页和 Activity 统一 header 的 Material 图标尺寸，并提前预留搜索框高度，避免展开搜索时 header 将列表向下推（[#2680](https://github.com/BotHarness/DeepSeekBot/issues/2680)）。
- 后台同步通知偏好时保持四个分类开关可操作，避免电脑离线重试导致 Android 开关反复变灰、恢复（[#2703](https://github.com/BotHarness/DeepSeekBot/issues/2703)）。

### Documentation

- GitHub README 采用 DeepSeekBot 的像素小镇设计，附版本亮点和最近 30 天的仓库状态；README 和安装指南安装 `deepseekbot@1.4.1`（[#2373](https://github.com/BotHarness/DeepSeekBot/issues/2373)、[#2371](https://github.com/BotHarness/DeepSeekBot/pull/2371)）。
- 新增面向测试者的**配对手机**教程（Tailscale 与扫码配对），并补充 Tobs Connect relay 的部署流程（[#1643](https://github.com/BotHarness/DeepSeekBot/issues/1643)、[#2410](https://github.com/BotHarness/DeepSeekBot/issues/2410)）。
- 补充首次私信可见性、回复滚动及工作状态行回归的区分方法，提供非 Connect 路由的原生验收流程，并明确源码测试的验证边界（[#2521](https://github.com/BotHarness/DeepSeekBot/issues/2521)、[English](docs/agents/mobile-first-reply.md)、[中文](docs/agents/mobile-first-reply.zh.md)）。
- 明确 Web、桌面和原生手机端共同遵循的 [UI 设计规范](docs/agents/ui-design.md)：优先用布局、图标和交互表达，说明简短并按需展示，同时保留无障碍支持与知情安全决策所需信息（[#2542](https://github.com/BotHarness/DeepSeekBot/issues/2542)）。
- 记录 Local Computer 视频设计：无图片回退、自配 TURN、Human 排他控制和持久 Bot 暂停；运行代码迁移与真机验收尚未完成（[ADR-0245](docs/decisions/computer.md#adr-0245)，[#2555](https://github.com/BotHarness/DeepSeekBot/issues/2555)）。

### Security

- Connect 在独立核对 Host 指纹并明确批准设备公钥后，通过 Noise XK 加密消息、附件、审批与私密输入。不可信的配对地址会被拒绝，通知审批遇到 Connect 错误会停止，通知设置通过加密通道读取。来源 Host 的附件读取保持在加密通道，旧请求或流的延迟清理不会影响替代实例。配对改用简洁的原生分步界面，完整指纹分组显示，说明按需展开。手机新增原生私密输入表单，iOS 配对后可直接使用聊天，无需冷启动，即使刚关闭首次使用说明也不阻塞点击；旧 Connect 配对需要重新配对，Browser/Computer 查看器在 Connect 上暂不可用，等待单独验收（[#2542](https://github.com/BotHarness/DeepSeekBot/issues/2542)）。

## [1.4.1] - 2026-10-20

首次进入 Bot 模式时由托布五步引导上手；Bot 模式可以按自己的喜好设置主题、半透明面板和壁纸库；`/compact` 与空闲压缩让长对话保持轻快；快速搜索能直达任意设置项；Memory 支持预览图片和 Markdown；审批更简单，并修复了 Windows Desktop、活动中心和缩放相关问题。

下方的手机应用条目属于独立版本的移动端 Beta；本次 npm 发布不包含手机应用。

### Added

- 第一次进入 Bot 模式时，托布会用五步引导帮你选好颜色模式、主题色、壁纸和默认模型（进阶里可以单独设置执行模型），展示社区入口、用户评价和创始人寄语，最后直接开始和托布的第一次对话。桌宠会在打开 Bot 模式时从上方掉下来，引导期间先隐藏。匿名使用统计新增引导各步骤的浏览、跳过和完成情况以及教程操作，不含输入的文字或模型名称（[#2361](https://github.com/BotHarness/DeepSeekBot/pull/2361)）。
- 界面设置为 Bot 模式提供独立的浅色、深色或跟随系统主题，可选经典蓝、雾紫、森林绿或暖琥珀配色，并为每种模式设置主色；面板标题栏和内容区可调底色、不透明度与模糊，也可从面板标题栏菜单单独覆盖；壁纸库支持图片（最大 20 MB）和静音循环视频（最大 100 MB），可调整取景、自动切换和随机顺序。首次设置壁纸时，未调整过的面板会变为半透明；恢复入口可清除当前模式的面板覆盖，或确认后恢复全部默认并移除壁纸。外观只保存在这台设备上，不改变 DSH 主题，定向 CLI 也能完成同样操作（[#2258](https://github.com/BotHarness/DeepSeekBot/issues/2258)、[#2259](https://github.com/BotHarness/DeepSeekBot/issues/2259)、[#2260](https://github.com/BotHarness/DeepSeekBot/issues/2260)、[#2261](https://github.com/BotHarness/DeepSeekBot/issues/2261)、[#2262](https://github.com/BotHarness/DeepSeekBot/issues/2262)、[#2263](https://github.com/BotHarness/DeepSeekBot/issues/2263)、[#2264](https://github.com/BotHarness/DeepSeekBot/issues/2264)、[#2362](https://github.com/BotHarness/DeepSeekBot/pull/2362)、[设置指南](docs/settings.md#appearance-and-wallpaper)）。
- 可随时压缩 Bot 的主会话：在私聊输入框输入 `/compact`、在 IM 私聊发送 `/compact`（`/压缩`），或运行 `deepseekbot bot-compact <bot-id>`；完成后显示压缩前后的 token 数，Bot 正在工作时拒绝执行（[#2332](https://github.com/BotHarness/DeepSeekBot/issues/2332)、[设置指南](docs/settings.md#context-compaction)）。
- 新增空闲压缩：Bot 安静下来后，趁模型提示缓存还在（缓存寿命的一半，最少 15 分钟；DeepSeek 在观测到实际数据前按 2 小时估计）压缩它的主会话，下一条消息要重读的上下文更短。默认开启，可在 Bot 设置 → 模型与运行 中关闭；聊天里不显示，每次都记录在 Bot 活动中，也可用 `deepseekbot idle-compaction`、`idle-compaction-set` 和 `idle-compaction-cache-set` 操作（[#2310](https://github.com/BotHarness/DeepSeekBot/issues/2310)、[CLI 指南](docs/bot-cli.md#idle-compaction)）。
- Memory 文件可以按图片和文档预览：PNG、JPEG、GIF、WebP 和有界静态 SVG 可在当前文件、未提交改动和历史中查看并做前后对比；Markdown 默认渲染并可切换源码，外部 HTTPS 图片点击后才加载；下载和 CLI 导出保留原始字节。手机端 Memory 阅读器遵循同样规则（[#2214](https://github.com/BotHarness/DeepSeekBot/issues/2214)）。
- 受支持的 macOS Desktop 可选开启整窗缩放：在 Bot 设置中设定默认比例，按 Cmd+0 恢复，并按 Profile 启用或停用随产品附带的缩放主题；面板、分隔线和窗口控件保持对齐。另附一个受保护的 Windows 候选版本（支持 Ctrl+0）用于验证，完整 Windows 验证和 Linux 仍单独跟踪（[#2268](https://github.com/BotHarness/DeepSeekBot/issues/2268)、[#2318](https://github.com/BotHarness/DeepSeekBot/issues/2318)、[#2270](https://github.com/BotHarness/DeepSeekBot/issues/2270)、[CLI 指南](docs/bot-cli.md#desktop-window-zoom-controlled-s1)）。
- 右键活动按钮，可选择哪些活动点亮控制栏上的红点，或直接隐藏，不影响活动筛选和未读状态（[#2231](https://github.com/BotHarness/DeepSeekBot/issues/2231)）。
- 宽屏控制栏的设置下方新增常驻的「返回 Harness」图标，顶部 Logo 退出方式保持不变（[#2289](https://github.com/BotHarness/DeepSeekBot/issues/2289)）。
- 在 Bot 模式下，macOS 按 ⌘, 、其他系统按 Ctrl+, 即可打开 Bot 设置，在输入框中也可以；可在 Bot 设置 → 键盘快捷键 中修改（[#2362](https://github.com/BotHarness/DeepSeekBot/pull/2362)）。
- 移动端 Beta 为每台电脑新增「允许通知」开关，每个私聊和群聊新增「这台手机免打扰」和「在这台电脑上静音」；工具审批、提问和私密输入照常通知，Bot 在私聊里的回复现在也会推送到手机（[#2330](https://github.com/BotHarness/DeepSeekBot/issues/2330)、[#2328](https://github.com/BotHarness/DeepSeekBot/issues/2328)）。

### Changed

- 工具审批统一为「允许这次」「始终允许」「拒绝」。「始终允许」立即生效，并记住此 Bot 在当前范围内使用这个工具；完全访问会自动处理普通请求，权限变更仍会交给 Human；审批卡显示提交进度，状态暂时读不到时可以重新确认，不再误报过期。已有规则和访问范围保持原义（[#2080](https://github.com/BotHarness/DeepSeekBot/issues/2080)）。
- 快速搜索改用 Alt+K（macOS 为 Option+K）打开，桌面端不再吞掉这个快捷键；浏览器能收到 Ctrl+K 和 ⌘K 时也照常可用。搜索现在能找到 Bot 设置里的具体一行并高亮打开，中文名称可用全拼或首字母命中，中文界面下也能用英文词搜索（[#2360](https://github.com/BotHarness/DeepSeekBot/pull/2360)）。
- 会话列表里每个 Bot 只显示一个状态：工作中转圈，需要你时显示琥珀色圆环，受阻时显示红色标记，完成后显示勾。头像改为圆角方形，未读数放在角上；分组标题显示有几个 Bot 需要你；时间按聊天软件的习惯显示，移动端 Beta 也显示同样的图标（[#2363](https://github.com/BotHarness/DeepSeekBot/pull/2363)）。
- 移动端 Beta 改用 iOS 26 和 Android Material 3 原生控件：聊天页可左右切换分页并有独立的创建按钮；sheet 使用简洁的居中标题和系统分段控件；长按消息打开原生底部菜单，包含表情回应、复制和分享；iOS 的侧边栏和聊天标题栏使用液态玻璃，搜索框移到底部导航上方；Android 使用 Material 3 对话框和菜单；取消配对等不可撤销操作会先确认。聊天页改用系统导航栏，消息自上而下排列，打开时停在最新消息，加载历史时位置不动，输入框紧贴键盘上方（[#2194](https://github.com/BotHarness/DeepSeekBot/issues/2194)、[#2195](https://github.com/BotHarness/DeepSeekBot/issues/2195)、[#2324](https://github.com/BotHarness/DeepSeekBot/pull/2324)、[#2333](https://github.com/BotHarness/DeepSeekBot/pull/2333)、[#2349](https://github.com/BotHarness/DeepSeekBot/pull/2349)、[#2352](https://github.com/BotHarness/DeepSeekBot/pull/2352)、[#2344](https://github.com/BotHarness/DeepSeekBot/pull/2344)）。
- Android Beta 上长回复的流式显示更流畅，减少了重复解析、排版和绘制；超长段落的换行位置可能略有不同（[#2220](https://github.com/BotHarness/DeepSeekBot/issues/2220)、[#2251](https://github.com/BotHarness/DeepSeekBot/issues/2251)、[#2274](https://github.com/BotHarness/DeepSeekBot/issues/2274)）。

### Fixed

- 在网页或通过在线 CLI 命令批准工作区请求时，会先保存这个文件夹的读写权限再继续任务；批准也能把只读授权升级为读写，重复批准不会恢复已撤销的权限（[#2080](https://github.com/BotHarness/DeepSeekBot/issues/2080)）。
- 聊天底部为浮动伙伴留出空间，最新的审批按钮和回复可以滚到它们上方；窄屏创建 Bot 时，表单在弹窗内滚动（[#2080](https://github.com/BotHarness/DeepSeekBot/issues/2080)）。
- 修复五个新用户角色 QA 中发现的首用问题：Tob 创建 Bot 的审批会等待 Human 处理而不再过期，审批卡写明要创建的 Bot，新手引导显示已完成步骤，吉祥物不再挡住输入框，预览隐藏 Markdown 符号，只含不可见字符的消息和频道名会被拒绝（[#2315](https://github.com/BotHarness/DeepSeekBot/pull/2315)）。
- 因上下文溢出而失败的一轮，现在会在频道或私聊里直接说明，并在自动压缩无法恢复时提示缩小请求后重试（[#2311](https://github.com/BotHarness/DeepSeekBot/issues/2311)）。
- Windows Desktop 打开新版面板工作区，不再回退到旧 Bot 侧栏，会迁移原有面板尺寸，标题栏和控制栏空白处可拖动窗口；Windows 浏览器构建也不再导致 Client 无法启动（[#2221](https://github.com/BotHarness/DeepSeekBot/issues/2221)、[#2289](https://github.com/BotHarness/DeepSeekBot/issues/2289)）。
- 活动中心在后台刷新时不再闪烁，并通过实时连接在各频道间保持同步，可用 `inbox-watch` 在 CLI 中观察；免打扰频道的消息不再出现在活动消息列表里，已读位置和待处理请求保持不变（[#2230](https://github.com/BotHarness/DeepSeekBot/issues/2230)、[#2231](https://github.com/BotHarness/DeepSeekBot/issues/2231)）。
- 同一轮混入 IM 请求时，本地私聊和群聊使用私密账号不再被错误拒绝；IM 来源和账号撤销检查保持不变（[#2290](https://github.com/BotHarness/DeepSeekBot/issues/2290)）。
- 壁纸显示更完整稳定：消息历史改用透明度遮罩渐隐，不再盖上一层底色；标题栏间隙和 macOS 窗口控件区不再有实色底；桌面缩放变化时取景保持不变（[#2264](https://github.com/BotHarness/DeepSeekBot/issues/2264)、[#2292](https://github.com/BotHarness/DeepSeekBot/issues/2292)、[#2293](https://github.com/BotHarness/DeepSeekBot/issues/2293)）。
- 大比例整窗缩放时 Bot 设置仍然可用：导航按可用宽度切换，设置行纵向排列，选项菜单和提示留在控件旁并保持在窗口内，选择后键盘焦点回到原处（[#2269](https://github.com/BotHarness/DeepSeekBot/issues/2269)）。
- Memory 差异中的行号和增删标记保持对齐，长行默认自动换行，也可切换为横向滚动（[#2213](https://github.com/BotHarness/DeepSeekBot/issues/2213)）。
- 移动端 Beta 修复：加载更早的消息时立即显示已保存的正文，不再重新播放；Android 快速滚动后能恢复完整 Markdown（包括表格），长消息气泡不再空白；iOS 26 上设置页不再消失；配对和邀请控件更容易点中，失败原因更清楚（[#2283](https://github.com/BotHarness/DeepSeekBot/issues/2283)、[#2284](https://github.com/BotHarness/DeepSeekBot/issues/2284)、[#2188](https://github.com/BotHarness/DeepSeekBot/issues/2188)、[#2107](https://github.com/BotHarness/DeepSeekBot/issues/2107)、[#2186](https://github.com/BotHarness/DeepSeekBot/issues/2186)）。

### Documentation

- 记录原生 Panel Plugin 边界、独立的位置与绑定、群聊不显示 Bot-bound 面板，以及 VRM／Activity／说话表现优先、随后交付共享 Task Kanban 的方向；明确切片依赖、既有 Sessions 筛选及 Consumer／Provider 生命周期边界；运行行为不变（[#2215](https://github.com/BotHarness/DeepSeekBot/issues/2215)）。
- GitHub 和 npm README 换上了当前 Bot 模式的截图：带首页和托布的面板工作区、记忆演化、群聊、定时任务、Bot 市场，以及带壁纸的界面设置；GitHub README 补上了 1.4.0 和 1.4.1 的版本亮点（[#2369](https://github.com/BotHarness/DeepSeekBot/pull/2369)）。

## [1.4.0] - 2026-10-19

托布与精简 Home 将 Bot 管理带入对话，持久化面板工作区为每个频道保留布局，扩展 CLI、审批及 DSH 兼容支持日常工作。

下方移动应用和云服务条目描述独立版本的开发／UAT 工作；本次 npm 发版不发布移动应用，也不启用生产云服务。升级前请备份 Profile；恢复旧二进制可能需要升级前备份。

### Added

- Home 引入受保护的本地总管托布，提供模型配置、复用聊天输入框、可编辑问候语和仅填入草稿的快捷提问；下方无边框 Token 历史与 Bot 活跃卡片宽屏两列、窄屏堆叠，点击 Bot 回到原私聊，并保留已有布局和快捷键 ([#2082](https://github.com/BotHarness/DeepSeekBot/issues/2082), [#2184](https://github.com/BotHarness/DeepSeekBot/issues/2184)).
- 托布发现并使用随插件安装的 DeepSeekBot CLI，管理模型、预设、Assignment 并发与运行偏好，创建及配置人格和记忆完整的 Bot，创建群聊、邀请或移除 Bot、修改群设置和处理待决入群请求。操作保留现有人类权限、审批及过期写入校验；操作键支持丢失响应后的原结果恢复，邀请默认自动接受，但尊重人类已有的 Profile 全局关闭设置 ([#2088](https://github.com/BotHarness/DeepSeekBot/issues/2088), [CLI guide](docs/bot-cli.md#tob-model-and-runtime-management), [#2089](https://github.com/BotHarness/DeepSeekBot/issues/2089), [CLI guide](docs/bot-cli.md#tob-bot-creation-profiles-and-lifecycle), [#2090](https://github.com/BotHarness/DeepSeekBot/issues/2090), [CLI guide](docs/bot-cli.md#tob-group-creation-and-invitations), [CLI guide](docs/bot-cli.md#tob-invitation-cancellation-and-join-decisions), [CLI guide](docs/bot-cli.md#tob-group-settings-and-member-removal), [#2087](https://github.com/BotHarness/DeepSeekBot/issues/2087), [CLI guide](docs/bot-cli.md#home-and-tob)).
- CLI 可查看 Bot 工具轨迹，并绕过模型直接列出或运行 Bot、浏览器和电脑工具，复用相同授权与审计；仅限会话的操作明确拒绝，轨迹输出不展示秘密工具 ([#1682](https://github.com/BotHarness/DeepSeekBot/issues/1682), [#1695](https://github.com/BotHarness/DeepSeekBot/issues/1695)).
- 在线 Host CLI 覆盖记忆历史、差异、检查点及受保护恢复，定时任务与运行历史，以及人类收件箱处理、会话查询、审批规则撤销、工作区授权和私有 MCP 生命周期；破坏性操作要求确认 ([#1690](https://github.com/BotHarness/DeepSeekBot/issues/1690), [#1696](https://github.com/BotHarness/DeepSeekBot/issues/1696), [#1699](https://github.com/BotHarness/DeepSeekBot/issues/1699)).
- CLI 覆盖 Host 所有的频道／群成员及策略、消息与 IM 绑定、模型计划和预设、Bot 外观与唤醒设置、浏览器／电脑诊断与归档、市场、用量／活跃、版本升级及配对审核。命令保留 UI 权限校验和明确拒绝码，安装、移除等危险变更要求显式确认 ([#1697](https://github.com/BotHarness/DeepSeekBot/issues/1697), [#1698](https://github.com/BotHarness/DeepSeekBot/issues/1698), [#1700](https://github.com/BotHarness/DeepSeekBot/issues/1700), [#1701](https://github.com/BotHarness/DeepSeekBot/issues/1701), [#1702](https://github.com/BotHarness/DeepSeekBot/issues/1702), [#1703](https://github.com/BotHarness/DeepSeekBot/issues/1703)).
- 可选择或编写自动审批模板，并指定共享审核模型；无工具的审批会话对符合条件的操作（包括脱敏秘密工具与浏览器／电脑请求）允许、拒绝或交回人类，决策保留可查看记录。拒绝进入人类收件箱，支持针对原调用的一次性放行；连续拒绝暂停自动审批，修改生效模板或审核模型仍需人类批准 ([#1823](https://github.com/BotHarness/DeepSeekBot/issues/1823), [#1824](https://github.com/BotHarness/DeepSeekBot/issues/1824), [#1825](https://github.com/BotHarness/DeepSeekBot/issues/1825), [#1826](https://github.com/BotHarness/DeepSeekBot/issues/1826), [#1827](https://github.com/BotHarness/DeepSeekBot/issues/1827), [#1822](https://github.com/BotHarness/DeepSeekBot/issues/1822), [#1871](https://github.com/BotHarness/DeepSeekBot/pull/1871)).
- 可选群聊发送复核能暂缓过时回复、吸收新上下文、让已观察到的同伴答案先行并明确完成收件箱工作，最多两次复核后选择受限续发或稍后处理。中断草稿跨重启通过新观察及防重复回执恢复；附件变化、成员权限撤销和不确定副作用不能静默产生过时或重复回复 ([#2053](https://github.com/BotHarness/DeepSeekBot/issues/2053), [#2054](https://github.com/BotHarness/DeepSeekBot/issues/2054), [#2055](https://github.com/BotHarness/DeepSeekBot/issues/2055), [#2056](https://github.com/BotHarness/DeepSeekBot/issues/2056)).
- 通过有效十分钟的二维码／链接配对手机，Host 重启后继续访问，并可连同实时连接一起撤销；移动端完整客户端使用配对身份打开 Bot 模式、私聊、私密输入及浏览器／电脑查看器 ([ADR-0199](docs/decisions/connections.md#adr-0199), [#1652](https://github.com/BotHarness/DeepSeekBot/issues/1652), [#1654](https://github.com/BotHarness/DeepSeekBot/issues/1654), [#1687](https://github.com/BotHarness/DeepSeekBot/issues/1687), [#1845](https://github.com/BotHarness/DeepSeekBot/issues/1845)).
- 配对手机可接收请求与回复通知、打开对应待办，并通过通知操作处理符合条件的工具审批；私密输入不包含内容，撤销配对即撤销通知访问，重新连接可修复注册 ([ADR-0202](docs/decisions/mobile.md#adr-0202), [#1655](https://github.com/BotHarness/DeepSeekBot/issues/1655)).
- 移动浏览器和电脑查看器支持直接触控或触控板、修饰键、键盘输入以及交还 Bot 控制；本机电脑在输入时接管，空闲后自动交还。符合条件的容器查看器可使用仅限 tailnet 的 WebRTC，并保留 WebSocket 回退、CLI 探测与撤销校验 ([#1798](https://github.com/BotHarness/DeepSeekBot/issues/1798), [#1799](https://github.com/BotHarness/DeepSeekBot/issues/1799), [#1832](https://github.com/BotHarness/DeepSeekBot/issues/1832), [#1862](https://github.com/BotHarness/DeepSeekBot/pull/1862), [#1865](https://github.com/BotHarness/DeepSeekBot/pull/1865)).
- 移动资料页支持管理群成员和定时任务、跨时间范围查看用量及记忆动态，并配置全局或单 Bot 模型与完整 Assignment 预设；部分调用未知时，用量详情仍保留已报告计数 ([#1894](https://github.com/BotHarness/DeepSeekBot/issues/1894), [#1895](https://github.com/BotHarness/DeepSeekBot/issues/1895), [#1897](https://github.com/BotHarness/DeepSeekBot/issues/1897), [#1899](https://github.com/BotHarness/DeepSeekBot/pull/1899), [#1911](https://github.com/BotHarness/DeepSeekBot/pull/1911), [#1912](https://github.com/BotHarness/DeepSeekBot/issues/1912), [#2086](https://github.com/BotHarness/DeepSeekBot/issues/2086)).
- 开发／UAT 云服务增加 WorkOS 登录、工作区、持久化文本频道、成员／访客邀请及限定范围 Agent 健康检查，移动抽屉区分本机电脑与云端，并按来源隔离草稿和导航。这些是开发能力，不代表生产云服务或应用商店正式上线 ([#2101](https://github.com/BotHarness/DeepSeekBot/issues/2101), [#2120](https://github.com/BotHarness/DeepSeekBot/issues/2120), [#2130](https://github.com/BotHarness/DeepSeekBot/issues/2130), [#2137](https://github.com/BotHarness/DeepSeekBot/issues/2137), [#2145](https://github.com/BotHarness/DeepSeekBot/issues/2145), [#2148](https://github.com/BotHarness/DeepSeekBot/issues/2148), [#2151](https://github.com/BotHarness/DeepSeekBot/issues/2151), [#2153](https://github.com/BotHarness/DeepSeekBot/issues/2153), [#2155](https://github.com/BotHarness/DeepSeekBot/issues/2155), [#2161](https://github.com/BotHarness/DeepSeekBot/issues/2161), [#2179](https://github.com/BotHarness/DeepSeekBot/issues/2179), [#2174](https://github.com/BotHarness/DeepSeekBot/issues/2174)).
- Lark/飞书经核验的引用文件可在 Channel 请求气泡中显示，支持有界原件下载、失败重试及可用时的既有 Host 应用菜单；Human 访问仍核对当前来源授权，不唤醒 Bot（[#1022](https://github.com/BotHarness/DeepSeekBot/issues/1022)）。
- 安装后的 `deepseekbot` CLI 使用独立于 Host 专用 DSH 模块的入口，使授权媒体命令可在 Host 进程外正常启动（[#1022](https://github.com/BotHarness/DeepSeekBot/issues/1022)）。
- QQ 可通过已授权的保存群目标显式发送本地保留的延迟结果，沿用共享 Outbox、当前应用身份、最终授权与每小时限额；过期回复和不确定发送仍是独立结果，真实 QQ 验收单独记录（[#1154](https://github.com/BotHarness/DeepSeekBot/issues/1154)）。
- QQ 受检消费者可转交普通群文字，用于当前接收器的真实资格核验和按会话显式收集。现有 Observation 与条数／时间聚合将收集和同 App 主动参与分开；屏蔽接收期间的旧事件不会证明重新允许会话后的收件资格。产品以独立版本 `4.32.0-botharness.21` 集成已核验的 Provider，真实应用与 Client 验收单独记录（[#1155](https://github.com/BotHarness/DeepSeekBot/issues/1155)）。
- Web 客户端也能停止 PersonaBot。私聊或群组频道里有 Bot 在思考或工作、且输入框为空时，发送按钮会变成 **停止**，按下后结束该 Bot 当前这一轮，与手机端的停止相同。在群组频道里会停止所有正在工作的 Bot。开始输入后按钮变回发送，你仍可以改为发消息引导 Bot（[#1721](https://github.com/BotHarness/DeepSeekBot/issues/1721)）。
- 把文件拖到会话任意位置即可添加附件，拖动时会出现放置区域（[#1725](https://github.com/BotHarness/DeepSeekBot/issues/1725)）。
- 设置 → 消息 → 发送消息提供 Enter、Shift+Enter 及 ⌘/Ctrl+Enter，使用键帽显示，并匹配相应的换行行为（[#1726](https://github.com/BotHarness/DeepSeekBot/issues/1726)）。
- 输入框新增 / 命令：私聊里的 `/memory`、`/sessions`，以及私聊和群聊都有的 `/profile`、`/settings`、`/sidebar`（[#1727](https://github.com/BotHarness/DeepSeekBot/issues/1727)）。
- 你发的消息如果用了 Markdown（代码块、行内代码、粗体、列表、标题、引用、链接、表格），现在会按格式显示，并保留你输入的换行（[#1728](https://github.com/BotHarness/DeepSeekBot/issues/1728)）。
- Bot 模式下按 Ctrl+K（macOS 为 ⌘K）可打开快速切换：输入 PersonaBot、群聊或频道名称的一部分（支持中文名），用方向键选择、回车打开，效果与点击侧边栏对应行相同。搜索为空时列出最近的会话，隐藏的频道排在最后；在输入框里打字时也可使用该快捷键（[#1740](https://github.com/BotHarness/DeepSeekBot/issues/1740)）。
- 在私聊或群聊中悬停或用键盘聚焦 Bot 的头像或名字时，会弹出一张小资料卡，显示它的角色、简介和当前状态（思考中、正在做什么、等待中或受阻），并提供「私聊」和「资料」按钮；Human 发送者的资料卡只显示名字。资料卡取代了浏览器原生的提示文字（[#1744](https://github.com/BotHarness/DeepSeekBot/issues/1744)）。
- 浏览器标签页标题会显示 Human Inbox 的未读数，有事等你决定时前面加 ●，例如 `● (3) DeepSeek Harness`（[#1746](https://github.com/BotHarness/DeepSeekBot/issues/1746)）。
- 桌面通知：在 Bot 设置 › 通知里打开「桌面通知」后，页面在后台时，Bot 需要你审批或回答、@你、回复你，或在私聊里回复完成，这个浏览器会弹出系统通知，点击即跳到对应消息（[#1747](https://github.com/BotHarness/DeepSeekBot/issues/1747)）。
- 在 Bot mode 按 `?` 或 Ctrl+/（Mac 上 ⌘+/）查看全部键盘快捷键，也可以在 Bot 设置 › 键盘快捷键里打开（[#1748](https://github.com/BotHarness/DeepSeekBot/issues/1748)）。
- 工具审批和提问卡采用紧凑无边框操作，提供清晰处理结果、可展开详情与文件差异、到期提示及键盘操作；单选问题可直接回答，风险更高的始终允许选项保留确认。 ([#1749](https://github.com/BotHarness/DeepSeekBot/issues/1749), [#1752](https://github.com/BotHarness/DeepSeekBot/issues/1752), [#1753](https://github.com/BotHarness/DeepSeekBot/issues/1753)).
- Human Inbox 可以用 `J`/`K` 上下移动，Enter 跳到来源消息，`E` 标为已处理，`X` 选择，`S` 稍后提醒。选中的条目可以一起标为已处理，选中的工具审批可以一起批准一次或一起拒绝。「稍后提醒」把条目隐藏到选定的时间；「已延后」筛选列出它们并可取消延后，`deepseekbot inbox-snooze` 在命令行里做同样的事（[#1750](https://github.com/BotHarness/DeepSeekBot/issues/1750)、[#1751](https://github.com/BotHarness/DeepSeekBot/issues/1751)、[#1754](https://github.com/BotHarness/DeepSeekBot/issues/1754)）。
- 在群聊 Channel 中右键点击 Bot 头像，可以打开菜单：发送消息、在输入框中 @ TA，或查看资料（[#1757](https://github.com/BotHarness/DeepSeekBot/pull/1757)）。
- Bot 模式侧边栏现在会在每个私聊和群聊上显示 Bot 未读消息数。右键会话可以**标为已读**或设为**免打扰**，侧边栏 **⋯** 菜单里可以**全部标为已读**；免打扰的会话变灰，未读不计入活动中心的总数。隐藏或移动会话后会弹出带**撤销**的提示。Alt+↑/↓ 切到上一个或下一个会话，Alt+Shift+↑/↓ 跳到上一个或下一个有未读的会话。CLI 里用 `deepseekbot channel-unread` 和 `deepseekbot channel-mute` 做同样的事（[#1738](https://github.com/BotHarness/DeepSeekBot/issues/1738), [#1739](https://github.com/BotHarness/DeepSeekBot/issues/1739), [#1741](https://github.com/BotHarness/DeepSeekBot/issues/1741), [#1742](https://github.com/BotHarness/DeepSeekBot/issues/1742), [#1743](https://github.com/BotHarness/DeepSeekBot/issues/1743)）。
- 打开有未读回复的会话时，会在上次读到的位置显示「以下为新消息」分隔线；切换会话后回来仍停在原来读到的消息；过长的消息默认折叠，可点「展开全部」；同组的每条消息悬停时显示自己的时间；图片在页面内预览，可用左右方向键切换；可以从消息的悬停操作栏添加表情回应，手机上长按消息也能回应，Bot 也能在 `channel_send` 里传 `react_to` 和 `reaction` 回应，可以同一次调用里顺带回复（Bot 读取会话时能看到这些回应，`deepseekbot channel-react` 可以添加你的回应）；按 Ctrl/⌘+F 可搜索当前会话并跳到匹配的消息（`deepseekbot channel-search` 执行同样的搜索）（[#1769](https://github.com/BotHarness/DeepSeekBot/pull/1769)）。
- 创建 Bot 时，可以在 **进阶设置 → 记忆文件位置** 选择记忆文件存放的文件夹（例如另一块磁盘），不必放在默认的 DSH 数据目录。命令行用 `deepseekbot create --memory-location <目录>` 达到同样效果（[#1772](https://github.com/BotHarness/DeepSeekBot/issues/1772)）。
- 现在可以在 Bot 的 **工作区授权 → Memory Repository** 一栏，把已有 Bot 的记忆文件移到别的文件夹，或移回默认位置。移动后 Bot 会在新文件夹里开启新的主会话，聊天记录和记忆历史都会保留。命令行用 `deepseekbot memory-move <id> --memory-location <目录>` 达到同样效果（[#1772](https://github.com/BotHarness/DeepSeekBot/issues/1772)）。
- 导航快捷键可以修改：打开快捷键列表（`?` 或 Ctrl/⌘+/），在 Bot 模式、快速切换、上/下一个（未读）会话或快捷键列表旁点「修改」，再按下新的组合键。组合需要包含 Ctrl/⌘ 或 Alt，不能和已占用或保留的组合重复，点「恢复默认」可还原。macOS 上显示 ⌘ ⌥ ⇧（[#1775](https://github.com/BotHarness/DeepSeekBot/issues/1775)）。
- 其他插件现在可以通过 `dockPanels` Service 往桌面 Bot 模式布局里添加自己的面板。面板可以跟随当前 Channel，也可以在切换 Channel 时保持不变，并和内置面板一起出现在「面板」菜单中（[#1791](https://github.com/BotHarness/DeepSeekBot/issues/1791)）。
- 新增待办示例插件 `@botharness/todo` 的 Host 部分：一个保存在 DSH 存储中的共享待办列表；Bot 工具（`todos_list`、`todos_add`、`todos_update`、`todos_remove`），让 PersonaBot 替 Human 记录和跟进事项；以及 `deepseekbot todos` / `todo-*` 命令，用于读取和修改列表，或绕过模型直接运行工具。待办 Dock 面板将在后续版本提供（[ADR-0203](docs/decisions/desktop-ui.md#adr-0203)，[#1792](https://github.com/BotHarness/DeepSeekBot/issues/1792)）。
- DeepSeekBot 手机 App 的私聊里，长按一条消息即可复制全文；发送消息、允许或拒绝工具审批、提交回答时，手机会有轻微的触感反馈。聊天图片现在会缓存在手机上，离线也能再次打开，滚动时也不会先闪出别的图片（[#1807](https://github.com/BotHarness/DeepSeekBot/issues/1807)）。
- 现在可以在聊天中让 PersonaBot 帮你创建另一个 PersonaBot。它会根据对话填好名称、简介、标签、头像、Soul 和核心记忆，也可以把新 Bot 的记忆放在你指定的文件夹。这次调用与其他 Bot 工具一样遵循工具审批和已保存的规则；需要你确认时，卡片会预览新 Bot 及其记忆文件夹。新 Bot 会带着私聊出现在侧边栏，`deepseekbot create` 也新增了 `--avatar-file` 和 `--core-memory`（[#1858](https://github.com/BotHarness/DeepSeekBot/issues/1858)）。
- 总览页的 Host 整体 token 用量现在除了今日和近 7 天，还可以查看近 4 周和近 12 周；`deepseekbot overview-usage --period month|quarter` 读取相同的范围（[#1898](https://github.com/BotHarness/DeepSeekBot/issues/1898)）。
- Bot 市场的搜索与话题筛选同时覆盖 GitHub topics 和 Bot 自身 `.botharness/bot.json` 的 tags（兼容旧 `roles`），同一 Bot 的同名标签只计数一次（[#1907](https://github.com/BotHarness/DeepSeekBot/issues/1907)）。
- 手机聊天现在显示与消息气泡对齐、等间隔的单行 Bot 活动，并按场景展示头像；长按查看完整内容，再从菜单打开相关会话、记忆文件或新 Bot，避免点按误跳转。Bot 资料页的两个设备本地开关可控制镜像到 Human 私聊中的发言和记忆更新（[#1919](https://github.com/BotHarness/DeepSeekBot/issues/1919)）。
- Web Client 和 DeepSeekBot 手机 App 的「设置 → 关于」会显示构建号：git 短提交号和本地构建时间（手机 App 还显示版本号和分支），测试时一眼就能分辨装的是哪个包；手机上点一下即可复制（[#1923](https://github.com/BotHarness/DeepSeekBot/pull/1923)）。
- 在手机设置页底部新增默认开启、说明可折叠的匿名统计开关，通过官方 PostHog React Native SDK 记录配对、连接和首次聊天结果；首次说明沿用 Web 客户端，生产启用仍需公开隐私说明、设备验收和 Human QA（[#1935](https://github.com/BotHarness/DeepSeekBot/issues/1935)）。
- 输入框页脚的模型、工作区、用量及可选生成速度支持右键显隐、拖拽排序和键盘替代操作；偏好保存在当前设备，窄面板控件保持可读，隐藏指标不读取历史。 ([#1958](https://github.com/BotHarness/DeepSeekBot/issues/1958)).
- Bot 右键菜单新增「模型与推理强度」子菜单：列出该 Bot 可用的模型与思考强度并标记当前选项，选择后直接设为 Bot 默认，无需打开资料页（[#1959](https://github.com/BotHarness/DeepSeekBot/issues/1959)）。
- 聊天右侧 Dock 新增「Bot 文件」面板，按 Bot 展示附件历史，包括较早的消息。文件沿用既有附件查看器打开，并可在输入框中引用。所选文件在切换历史窗口和恢复草稿后保留，与上传文件共用十个文件的上限；取消引用不会删除文件（[#1960](https://github.com/BotHarness/DeepSeekBot/issues/1960)）。
- 微信扫码绑定者的私聊可镜像到 Bot 的本地私聊，并可单独选择将本地私聊转发回该账户。两个开关均默认关闭，旁边提供可点击的说明。镜像复用原始内容、参与内容清除，不重复唤醒 Bot；本地审批、私密输入等交互卡片不会外发；转发保留具体账户边界，关闭后停止尚未发送的操作（[#1983](https://github.com/BotHarness/DeepSeekBot/issues/1983)，[规格 #1990](https://github.com/BotHarness/DeepSeekBot/issues/1990)）。
- DSH 会话列表新增可折叠的 DeepSeekBot 分组，按 Bot／角色建立子组，集中收纳其 Orchestrator 与 Assignment 会话，支持不同执行目录；最外层标题使用用户设置的 Bot 图标（[#1997](https://github.com/BotHarness/DeepSeekBot/issues/1997)）。
- Bot 子组标题以所属 PersonaBot 的头像替换折叠箭头，点击整个标题仍可展开或折叠分组（[#1997](https://github.com/BotHarness/DeepSeekBot/issues/1997)）。
- Bot DM 输入框新增内联 `/model <文本>` 与 `/effort <文本>` 选择器：列出与 Bot 右键菜单相同的模型和思考强度，按输入过滤、标记当前项，仅修改此 Bot 的 Orchestrator，在下一轮生效，保留 Assignment 固定配置或全局继承（[#2000](https://github.com/BotHarness/DeepSeekBot/issues/2000)）。
- 在 IM 私聊中整条消息为斜杠命令时，由 Host 直接回复，不再启动 Bot 轮次：`/commands`、`/help`、`/status`、`/model`、`/effort`、`/stop`、`/new`，支持中文别名与全角 `／`（[#2005](https://github.com/BotHarness/DeepSeekBot/issues/2005)）。
- 只读回复向已准入私聊发送者开放；模型、强度、停止与新会话操作在微信上限已准入发送者，其他平台需要当前具有批准能力的管理配对。命令按 Bot 顺序执行、复核权限撤销、保留任务模型设置，并沿用既有 Outbox 记录回复结果；群消息与带附件消息继续走原有路径（[#2005](https://github.com/BotHarness/DeepSeekBot/issues/2005)）。
- 新增 `deepseekbot bot-new-session <Bot ID>`，通过与 `/new` 相同的 Host 运行时退役空闲的编排会话（[#2005](https://github.com/BotHarness/DeepSeekBot/issues/2005)）。
- Channel sidebar 成员菜单新增「@ TA」快捷操作，各项采用图标加文字；选择成员后保留当前草稿并聚焦输入框（[#2009](https://github.com/BotHarness/DeepSeekBot/issues/2009)）。
- 移动端聊天可预览并保存仅在本机使用的照片或纯色背景，支持填充/适应、图片位置与背景淡化。可在设置中选择默认背景，或单独设置私信和群聊；取消和保存失败时保留原选择（[#2118](https://github.com/BotHarness/DeepSeekBot/issues/2118)）。

### Changed

- 现有 CLI 脚本修改 Bot 时须提供 `--expected-profile`；`bot-delete-confirm` 和 `bot-delete-retry` 现要求 `--confirm`，以保留已审阅快照及明确的破坏性操作确认（[#2089](https://github.com/BotHarness/DeepSeekBot/issues/2089)）。
- DeepSeekBot 支持 DSH `>=0.2.0-rc.2 <0.3.0-0`，保留现有最低版本，并适配 DSH 0.2.1-rc.2 的 Owner 身份、工具及前台／后台 Subagent 委派；开发依赖仍固定版本，允许未来 0.2.x 安装不代表已完成其运行验证 ([#2167](https://github.com/BotHarness/DeepSeekBot/issues/2167), [compatibility policy #423](https://github.com/BotHarness/DeepSeekBot/issues/423)).
- Desktop 新手引导依次完成模型配置、通过托布创建 Bot 和群聊、调整面板，以及点击 Home 标题关闭首页进入对话；迁移保留已有审批、历史和布局，新 Bot 不再自动插入欢迎信 ([#2192](https://github.com/BotHarness/DeepSeekBot/issues/2192)).
- 桌面工作区采用独立频道列表、消息和 Activity 面板及全高控制栏，支持拖拽布局、持久化尺寸、可调间距与快捷键，并通过右键管理显隐。设置支持跨页搜索及界面、消息、通知、快捷键独立页面；统一面板标题、居中空状态、明暗背景、缩放下菜单定位和自动淡出滚动条，切换频道保留其他面板与草稿 ([#1829](https://github.com/BotHarness/DeepSeekBot/issues/1829), [#2017](https://github.com/BotHarness/DeepSeekBot/issues/2017), [#1789](https://github.com/BotHarness/DeepSeekBot/issues/1789), [#1790](https://github.com/BotHarness/DeepSeekBot/issues/1790), [#2016](https://github.com/BotHarness/DeepSeekBot/issues/2016), [#2042](https://github.com/BotHarness/DeepSeekBot/issues/2042), [#2014](https://github.com/BotHarness/DeepSeekBot/issues/2014)).
- 会话、记忆文件、记忆演化、定时任务、浏览器和电脑迁入消息面板，支持自由嵌套行列，按频道记住位置、比例和显隐；重新打开或缩放保持布局，窄标题单行省略且操作按钮可用，并迁移旧布局与快捷键。群聊不显示 Bot 专属面板；频道文件和 Bot 收件箱从消息标题按需打开 ([#2033](https://github.com/BotHarness/DeepSeekBot/issues/2033), [#2034](https://github.com/BotHarness/DeepSeekBot/issues/2034), [#2036](https://github.com/BotHarness/DeepSeekBot/issues/2036), [#2049](https://github.com/BotHarness/DeepSeekBot/issues/2049), [#2067](https://github.com/BotHarness/DeepSeekBot/issues/2067), [#2069](https://github.com/BotHarness/DeepSeekBot/issues/2069), [#2076](https://github.com/BotHarness/DeepSeekBot/issues/2076), [#2071](https://github.com/BotHarness/DeepSeekBot/issues/2071), [#2074](https://github.com/BotHarness/DeepSeekBot/issues/2074), [#2048](https://github.com/BotHarness/DeepSeekBot/issues/2048)).
- 独立发版的移动开发客户端新增原生私聊和群聊，支持流式 Markdown、附件、图片查看、回应、语音转文字、聊天内审批及提问、提及和停止操作。悬浮标题与输入框、连续气泡、上下文动态和紧凑已处理卡片与桌面设计一致；Bot 资料提供人格、记忆、定时任务、模型及工作区授权入口 ([#1643](https://github.com/BotHarness/DeepSeekBot/issues/1643), [#1721](https://github.com/BotHarness/DeepSeekBot/issues/1721), [#1718](https://github.com/BotHarness/DeepSeekBot/issues/1718), [#1838](https://github.com/BotHarness/DeepSeekBot/issues/1838), [#1804](https://github.com/BotHarness/DeepSeekBot/issues/1804), [#1875](https://github.com/BotHarness/DeepSeekBot/pull/1875), [#1879](https://github.com/BotHarness/DeepSeekBot/pull/1879), [#1880](https://github.com/BotHarness/DeepSeekBot/pull/1880), [#1881](https://github.com/BotHarness/DeepSeekBot/pull/1881), [#1886](https://github.com/BotHarness/DeepSeekBot/pull/1886), [#1890](https://github.com/BotHarness/DeepSeekBot/pull/1890), [#1892](https://github.com/BotHarness/DeepSeekBot/pull/1892), [#1900](https://github.com/BotHarness/DeepSeekBot/issues/1900), [#1920](https://github.com/BotHarness/DeepSeekBot/pull/1920)).
- 移动 Activity 将需要处理、个人动态和其他未读分开，支持原地处理、搜索筛选、已处理历史和滑动切页；导航保留列表位置与已加载数据，返回时刷新已加载分页 ([#1653](https://github.com/BotHarness/DeepSeekBot/issues/1653), [#1954](https://github.com/BotHarness/DeepSeekBot/issues/1954), [#2057](https://github.com/BotHarness/DeepSeekBot/issues/2057), [#2111](https://github.com/BotHarness/DeepSeekBot/issues/2111)).
- 移动聊天增加搜索、桌面频道分组与未读数、创建快捷入口及显示连接状态的电脑抽屉，支持按电脑定制外观；设置和通知可直接访问，Android 导航适配待办数和大字体 ([#1853](https://github.com/BotHarness/DeepSeekBot/issues/1853), [#1854](https://github.com/BotHarness/DeepSeekBot/issues/1854), [#1861](https://github.com/BotHarness/DeepSeekBot/pull/1861), [#1866](https://github.com/BotHarness/DeepSeekBot/pull/1866), [#1888](https://github.com/BotHarness/DeepSeekBot/issues/1888), [#1850](https://github.com/BotHarness/DeepSeekBot/issues/1850), [#1852](https://github.com/BotHarness/DeepSeekBot/issues/1852), [#1878](https://github.com/BotHarness/DeepSeekBot/pull/1878), [#2077](https://github.com/BotHarness/DeepSeekBot/issues/2077)).
- Bot 现在按其 Session 自身的 DeepSeek Harness 权限模式运行 Shell 以及其他已安装插件提供的工具（例如 `ops_bash`），不再为每次调用额外弹出审批卡。DeepSeek Harness 自己请求权限时（例如 Shell 命令需要离开沙箱），该请求会以审批卡出现在 Bot 的聊天中。密钥工具、编辑原始附件、浏览器与电脑操作仍按原方式请求批准（[#1731](https://github.com/BotHarness/DeepSeekBot/issues/1731)）。
- 频道设置更好找了：在消息侧边栏右键频道即可打开「频道设置」「我的昵称」以及私聊的「显示 Bot 在别处的动作」开关；点击对话顶部的名称胶囊也能打开资料和同样的选项。对话区右上角的 ⋯ 按钮已移除（[#1761](https://github.com/BotHarness/DeepSeekBot/pull/1761)）。
- 桌面端悬停消息时，表情回应、回复和复制操作改为浮在气泡右上边缘的小工具栏里，不再显示在气泡侧边，布局不会跳动（[#1843](https://github.com/BotHarness/DeepSeekBot/pull/1843)）。
- Bot 与 Assignment 提示词现在说明新文件应放在哪里：临时文件、日志、打包产物和生成结果除非 Human 指定位置，否则放在 Grant 内的 `<workspacePath>/.botharness/<短任务标识>/`（或系统临时目录），绝不放在 Grant 根目录、Human 主目录或新的同级文件夹；已有项目文件就地修改。Assignment 的终态报告会列出创建的文件（[#1957](https://github.com/BotHarness/DeepSeekBot/issues/1957)）。
- 移动端升级至 Expo SDK 58，保留本地设置与缓存的同步写入行为，并将 iOS 权限译文限定在 iOS，避免 Android 正式包的语言资源检查失败；开发者需要重新构建原生开发客户端（[#2020](https://github.com/BotHarness/BotHarness/issues/2020)）。
- 活动中心的完整页面与 Dock 直接进入个人收件箱，随所在面板宽度铺满，卡片圆角、颜色和面板内边距与频道列表一致，默认展示可独立折叠的「需要你处理／与你有关／其他未读」三组，标题栏支持搜索全部合资格通知，筛选、历史与排序收进菜单，支持卡片内工具审批、下方展开上下文和失败重试，批量操作收进显式选择模式；同时清理旧总览导航、状态、样式和重复界面测试，已读刷新保留正在输入的回复草稿（[#2026](https://github.com/BotHarness/DeepSeekBot/issues/2026)）。
- Android 设置采用更舒展的大圆角分组、强调色标题、内缩分隔线和清晰的选中状态；开关改用原生 Material 3 控件，继续保留已有偏好设置（[#2072](https://github.com/BotHarness/DeepSeekBot/issues/2072)）。

### Fixed

- 恢复从控制列空白区域拖动 macOS Desktop 窗口，及面板标题栏空白区域拖动窗口；关闭和移动面板仅由图标与标题区域触发，频道信息与操作按钮独立（[#2205](https://github.com/BotHarness/DeepSeekBot/issues/2205)）。
- 移动流式回复合并草稿更新、传输追加文字、复用 Markdown 解析并按测量块渲染，保留阅读历史的位置；Android 增加原生渐进文字淡入、改进抽屉／键盘交互及流式或完整气泡偏好，原生淡入需重建客户端 ([#1803](https://github.com/BotHarness/DeepSeekBot/issues/1803), [#1808](https://github.com/BotHarness/DeepSeekBot/issues/1808), [#2028](https://github.com/BotHarness/DeepSeekBot/issues/2028), [#2183](https://github.com/BotHarness/DeepSeekBot/issues/2183), [#1873](https://github.com/BotHarness/DeepSeekBot/pull/1873)).
- 移动表单与配对界面保持在键盘上方，跟随系统语言和字号，保证导航、标题与操作可用；缺失会话提供有效返回路径，Android 对话框和抽屉统一主题控件，进入云服务时关闭遗留配对界面 ([#2171](https://github.com/BotHarness/DeepSeekBot/issues/2171), [#1806](https://github.com/BotHarness/DeepSeekBot/issues/1806), [#1872](https://github.com/BotHarness/DeepSeekBot/pull/1872), [#1926](https://github.com/BotHarness/DeepSeekBot/pull/1926), [#1938](https://github.com/BotHarness/DeepSeekBot/issues/1938), [#2004](https://github.com/BotHarness/DeepSeekBot/issues/2004), [mobile contribution contract](apps/mobile/DESIGN.md#system-text-and-large-text-acceptance), [#2021](https://github.com/BotHarness/DeepSeekBot/issues/2021), [#2083](https://github.com/BotHarness/DeepSeekBot/issues/2083), [#2106](https://github.com/BotHarness/DeepSeekBot/issues/2106), [#2186](https://github.com/BotHarness/DeepSeekBot/issues/2186)).
- 在 Windows 上，Bot 的 Orchestrator 现在使用其预设提供的 `pwsh` 作为 Shell，不再出现实际经由 PowerShell 运行的 `bash` 工具；在可写的 Workspace Grant 中运行的 `pwsh` 命令会使用该 Grant。Bot 的角色提示词不再把 `bash` 说成唯一的 Shell，因此 Bot 也会使用其他已安装插件添加的 Shell，例如 `ops_bash`（[#1731](https://github.com/BotHarness/DeepSeekBot/issues/1731)）。
- PersonaBot 在群消息里写 `@` 加同事显示名时，现在会真正提及该同事：名字显示为提及标记并唤醒对方，即使对方只在被 @ 时唤醒。多位同事回应同一条 Human 请求时，可以各自向同一位总控汇报；两个 Bot 互相 @ 仍会在一轮后停止。Bot 在仍处理上一轮交流的回合中收到新的 Human 任务并汇报时，汇报会再次唤醒总控，不再被当作上一轮交流而丢弃；之前未 @ 的消息只以普通群投递送达的同事，之后被 @ 时仍会被唤醒（[#1764](https://github.com/BotHarness/DeepSeekBot/issues/1764)）。
- 对于在响应里省略为 0 的缓存计数的路由（例如通过 OpenCode Go 使用 DeepSeek），PersonaBot 的资料页和概览用量现在会显示缓存读取和缓存写入 Token，不再标为未知、总数也不再显示为部分。只有当响应里的总数能证明某项的值时才会补上；本次更新之前记录的用量保持不变（[#1787](https://github.com/BotHarness/DeepSeekBot/issues/1787)）。
- 修复了从私聊输入框打开的工作区授权对话框自 1.3 起只显示「只读」、无法开启写入的问题；文件夹行的标题栏直接显示写入开关和打开文件夹按钮，新添加的文件夹默认允许写入（[#1855](https://github.com/BotHarness/DeepSeekBot/pull/1855)）。
- 修复了某条消息客户端无法解析时整个 Bot 私信报“invalid channelTimeline response”的问题：该消息现以纯文本显示，频道其余消息正常加载（[#1887](https://github.com/BotHarness/DeepSeekBot/pull/1887)）。
- 输入框里的 Bot @chip、@ 候选列表和群聊活动行，现在显示的头像与该 Bot 发消息时的头像一致；之前自定义过头像的 Bot 在这些位置会显示按名字生成的默认头像（[#1906](https://github.com/BotHarness/DeepSeekBot/pull/1906)）。
- 总览的 token 用量不再因为部分用量未上报（例如升级前保留的旧记录）而整周显示“未知”。总量现在只计入已上报的部分并标记 **+**，每天的柱子也显示已上报的用量（[#1908](https://github.com/BotHarness/DeepSeekBot/pull/1908)）。
- 在没有 IPv6 的 Docker 主机上，Linux Docker 电脑现在也能启动。之前桌面始终没有响应，电脑会一直停在「正在等待桌面响应…」。接管 Docker 电脑查看并操作桌面也恢复正常，画面不再因「unknown field `max_image_dimension`」失败（[#1924](https://github.com/BotHarness/DeepSeekBot/pull/1924)）。
- 修复手机统计开关保存后仍显示旧状态的问题，已加载的偏好会在同一次开关事件内更新（[#1935](https://github.com/BotHarness/DeepSeekBot/issues/1935)）。
- 修复进入 Bot mode 替换原生侧栏后，客户端诊断误报界面丢失的问题。可见的 Bot mode 主界面现在也计为已挂载；界面真正消失或此前发生错误时，仍报告失败（[#1947](https://github.com/BotHarness/DeepSeekBot/issues/1947)）。
- 在微信等没有发送者角色策略的平台上，发送者权限查询现在返回 `role-policy-not-supported-for-platform`，不再误报 `binding-replaced`，Bot 不会因未变化的绑定而拒绝工作；平台支持判断前先拒绝已禁用／替换身份和已撤销授权；连接群消息保留原始接收绑定，缺少该证据的旧群消息需要发送新消息后再查询（[#1951](https://github.com/BotHarness/DeepSeekBot/issues/1951)）。
- 滚动会话面板后，下一次更新不再让每一行都滑动；输入框上方活动状态的箭头现在与面板展开方向一致（[#1952](https://github.com/BotHarness/DeepSeekBot/issues/1952)）。
- 修复使用已发布 IM Provider 时，已授权的微信扫码绑定者私聊一直只能回复、无法主动发送的问题：主动发送现在与 QQ 一致，按账号导出的 `proactive-text-checked`、`proactive-receipt-checked` 与 `proactive-fence-checked` 能力判定（[#1955](https://github.com/BotHarness/DeepSeekBot/issues/1955)）。
- 关于页面区分源码构建和未知发布元数据，不再把 `0.0.0` 当作软件发布版本；已认证 CLI 提供相同身份，重启轮询等待精确的待生效版本（[#1980](https://github.com/BotHarness/DeepSeekBot/issues/1980)）。
- 修复本地 Browser 在 Bot 尚未取得标签页时过早发布画面地址的问题；首帧等待和失败现与浏览器停止明确区分，请求有时限，失败后可显式重连（[#2012](https://github.com/BotHarness/DeepSeekBot/issues/2012)）。
- 修复窄消息面板中的文件附件布局：气泡按内容收紧、正文左对齐并优化换行，文件名保持可见，打开和下载按钮在卡片内自动换行（[#2037](https://github.com/BotHarness/DeepSeekBot/issues/2037)）。
- 移动端聊天保留结构化 Bot 提及，以正文大小的行内头像和当前姓名显示，并使用对应 Bot 的 primary 颜色。点击可打开对应 Bot 的私聊；改名或缺失的 Bot 按 ID 识别，不通过显示名称匹配（[#2160](https://github.com/BotHarness/DeepSeekBot/issues/2160)）。
- 进入 Bot 模式时自动检查兼容的 DeepSeekBot 更新，按本地 Profile 记住已关闭的版本提醒，并支持 `release-check --force` 真正刷新检查（[#2173](https://github.com/BotHarness/DeepSeekBot/issues/2173)）。

### Documentation

- 发布可重复执行的 Activity、工作区授权、记忆和浏览器验证路径，关联 CLI 与源码版本证据，并明确覆盖范围限制 ([#1972](https://github.com/BotHarness/DeepSeekBot/issues/1972), [#1973](https://github.com/BotHarness/DeepSeekBot/issues/1973), [#1974](https://github.com/BotHarness/DeepSeekBot/issues/1974), [#1975](https://github.com/BotHarness/DeepSeekBot/issues/1975), [#1976](https://github.com/BotHarness/DeepSeekBot/issues/1976)).
- GitHub README 和安装指南改为安装 `deepseekbot@1.3.1`，并列出它的亮点（[#1771](https://github.com/BotHarness/DeepSeekBot/pull/1771)）。
- 明确 DSB 软件与 npm 共用发布身份、QA 产物不可替换、手机／依赖独立版本及渠道／重试门槛；运行校验仍待实现（[#1979](https://github.com/BotHarness/DeepSeekBot/issues/1979)、[规范](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/agents/version-policy.md)、[ADR-0216](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/decisions/release.md#adr-0216)）。

## [1.3.1] - 2026-10-14

在 DSH 插件页输入 `deepseekbot` 重新一步装好，现在只支持 DSH 0.2.0-rc.2；`deepseekbot` 命令行可以配置 Host、操作 Bot 的浏览器和 Computer、管理基于 token 的 IM 应用；Bot 浏览器面板随页面变化实时刷新；手机 App 开发版可以查看 Bot 列表并使用原生 PersonaBot 私信。

### Breaking Changes

- DeepSeekBot 1.3.1 只支持 DSH 0.2.0-rc.2（随包的 Computer 运行时只兼容这个版本）。DSH 0.2.0-rc.1 和 0.2.1 alpha 安装时会拒绝它，并给出点名 DeepSeekBot 的提示；请先把 DSH 升级到 0.2.0-rc.2，或继续使用 DeepSeekBot 1.3.0（[#1672](https://github.com/BotHarness/DeepSeekBot/pull/1672)）。

### Added

- 上手清单新增「看看它在 DSH 里怎么干活」：一段小导览，从 Bot 的「会话」标签跳到 DSH 里的同一个会话，再回到 Bot 私聊（[#1496](https://github.com/BotHarness/DeepSeekBot/issues/1496)）。
- 新增 DeepSeekBot 手机 App 的开发版：通过 Tailscale HTTPS 连接用户自己的 Host，显示 PersonaBot 与频道列表及其实时状态；并在 [ADR-0200](docs/decisions/mobile.md#adr-0200) 记录了它通过 DSH Remote stream socket 读取实时状态的原因（[#1650](https://github.com/BotHarness/DeepSeekBot/issues/1650)）。
- 手机 App 开发版新增原生 PersonaBot 私信：在列表中点开 Bot，先显示设备上的缓存再与 Host 对齐，可向上翻看更早的历史；发送时可见"发送中/已送达/未发送"，重试不会重复发送；Bot 回复实时流入；App 从后台回来后续接，不丢失也不重复消息；回复以可选中的 Markdown 显示，跟随系统深色模式与中英文（[#1651](https://github.com/BotHarness/DeepSeekBot/issues/1651)）。
- `deepseekbot` 命令行现在可以完成 Web 界面里的这些配置，Agent 能独立搭建和测试 Host：`browser-access-set`、`computer-access-set`、`access` 与 `access-set`（完全访问需加 `--acknowledge-risk`）、`settings` 与 `settings-set`、`workspace-create` 和 `group-create`（[#1677](https://github.com/BotHarness/DeepSeekBot/issues/1677)）。
- `deepseekbot` 命令行现在可以操作 Bot 的浏览器和 Computer：`browser-open`、`browser-frame`（把当前画面保存到文件）、`browser-takeover`、`browser-stop`、`computer-start`、`computer-status` 和 `computer-stop`。`grants` 现在也支持在线 Host（[#1677](https://github.com/BotHarness/DeepSeekBot/issues/1677)）。
- `deepseekbot` 命令行现在可以添加、查看和移除基于 token 的 IM 应用（Discord、Slack、QQ、钉钉、企业微信、Matrix），把它们绑定到 Bot 或解绑，查看每个绑定的接收状态，并把外部群聊接入 Channel：`im-app-add`、`im-app-status`、`im-app-remove`、`im-bind`、`im-unbind`、`im-status`、`channel-connect` 和 `channel-ingests`。凭证只从标准输入读取，绝不打印（[#1677](https://github.com/BotHarness/DeepSeekBot/issues/1677)）。

### Changed

- Host 网页里的 Bot 浏览器面板现在随页面变化实时刷新，不再每秒刷新一次。页面每次重绘时 Chrome 都会推送新画面，所以输入、滚动和点击大约四分之一秒就能看到，页面不变时不产生额外开销。无法推流的运行方式仍保持每秒一张画面（[#1636](https://github.com/BotHarness/DeepSeekBot/issues/1636)）。

### Documentation

- 记录配对手机如何在 Host 重启后继续访问：同一 `dsh web` 监听器上的设备网关校验每台设备的凭据，转发到原生通道，并可立即撤销单台设备及其已打开的数据流；运行时行为不变（[ADR-0199](docs/decisions/connections.md#adr-0199)，[#1649](https://github.com/BotHarness/DeepSeekBot/issues/1649)）。
- GitHub README 和安装指南改为安装 `deepseekbot@1.3.0` 并列出它的亮点，npm 包说明写明最低需要 DSH 0.2.0（[#1667](https://github.com/BotHarness/DeepSeekBot/pull/1667)）。

### Fixed

- 在 DSH 插件页输入 `deepseekbot` 重新一步装好；1.3.0 会先停下来要求批准 `agent-browser` 构建。Browser 试用驱动用的 `agent-browser` 改为可选加装。DeepSeekBot 现在明确声明需要 DSH 0.2.0-rc.2（随包的 Computer 运行时只兼容这个版本），其他 DSH 版本会直接看到点名 DeepSeekBot 的不兼容提示。每次发版前都会先在全新 Profile 里实装验证（[#1672](https://github.com/BotHarness/DeepSeekBot/pull/1672)）。

## [1.3.0] - 2026-10-14

Bot 模式整体迁移到统一的 StyleX 设计系统，Channel 配置移入设置对话框，桌面 Channel 侧栏改为图标页签；Orchestrator 可以整理、稍后处理和解决自己的 Bot Inbox，Assignment 按状态分组；Bot 可以在逐次批准下使用 Owner 密钥运行命令行工具和 MCP 服务，一句话即可配置 MCP 服务并在多个 Bot 间共享；消息可多选导出为图片、对话文本或本地诊断包；输入框保留草稿并可召回已发送内容；Bot 主题色用于名字、图表和热力图；像素头像新增精灵、矮人、兽人、会说话的花和动物，并可自己绘制部件；记忆可以恢复到任意历史 commit；Local Computer 支持 Windows 和 Linux；飞书、Slack、QQ 和微信新增配对审核、应用创建与权限控制；DeepSeekBot 现在需要 DSH 0.2.0 或更高版本。

### Breaking Changes

- Bot 私聊里的动作行是新的 Channel Notice。此前的程序会把它显示成空白的 Bot 消息，回退时请同时回退 Host 和 Client（[#1517](https://github.com/BotHarness/DeepSeekBot/pull/1517)）。
- DeepSeekBot 现在需要 DSH 0.2.0 或更高版本（含预览版）；DSH 0.1.7 的 Host 会在安装时拒绝新版本，请继续使用 DeepSeekBot 1.2.x 或先升级 DSH（[#1511](https://github.com/BotHarness/DeepSeekBot/issues/1511)）。
- 工作失败通知设置与投递元数据新增 Profile Schema Generation 83。升级前请备份；回退需要兼容写入者或升级前备份（[#1041](https://github.com/BotHarness/DeepSeekBot/issues/1041)）。
- Lark 保存的工具规则新增 Profile Schema Generation 82，记录外部创建人。升级前请备份；回退需要兼容写入者或升级前备份（[#1033](https://github.com/BotHarness/DeepSeekBot/issues/1033)）。
- Group 行为权限项可以声明互斥。当前写入者拒绝不兼容的有效 Allow；回退不识别此声明的旧程序前，应停止策略编辑（[#1423](https://github.com/BotHarness/DeepSeekBot/issues/1423)）。
- Bot 已启用的发送者限制现在也覆盖 Slack 私聊。下一次请求前请审核或配对 Slack 申请人；回退旧程序前应停用对应 Slack Binding，因为旧程序不能执行这条限制（[#1415](https://github.com/BotHarness/DeepSeekBot/issues/1415)）。
- 配对审核卡片新增 Profile Schema Generation 80。升级前请备份；回退需要兼容写入者或升级前备份（[#1414](https://github.com/BotHarness/DeepSeekBot/issues/1414)）。
- 外部授权组新增 Profile schema Generation 79。升级前请备份；回退需要兼容 writer 或恢复升级前备份（[#1406](https://github.com/BotHarness/DeepSeekBot/issues/1406)）。
- Lark 普通角色新增 Profile schema Generation 78。升级前请备份；回滚需要兼容写入程序或恢复升级前备份（[#1373](https://github.com/BotHarness/DeepSeekBot/issues/1373)）。
- 收件箱历史引入 Profile schema Generation 77，新增可重建的 FTS5 trigram 索引。升级前请备份；重新打开已升级的 Profile 需要兼容的程序，或恢复升级前的备份（[#1278](https://github.com/BotHarness/DeepSeekBot/issues/1278)）。
- 记忆 commit 记录引入 Profile schema Generation 76（每个 Bot 的 commit 游标，以及每个 commit 只记一次的索引）。升级前请备份；重新打开已升级的 Profile 需要兼容的程序，或恢复升级前的备份（[#1277](https://github.com/BotHarness/DeepSeekBot/issues/1277)）。
- Bot 自我记录引入 Profile schema Generation 75，会重建 Source Event 与 Inbox Admission 表以接受新的类型。升级前请备份；重新打开已升级的 Profile 需要兼容的程序，或恢复升级前的备份（[#1276](https://github.com/BotHarness/DeepSeekBot/issues/1276)）。
- 部件库新增 Profile schema Generation 73。升级前请备份；升级后的 Profile 需要兼容的程序版本才能重新打开，否则请恢复升级前的备份（[#1211](https://github.com/BotHarness/DeepSeekBot/issues/1211)）。
- QQ 接收区间追加 Profile schema Generation 74，并复用既有接收边界字段；升级前备份，升级后应向前修复（[#1153](https://github.com/BotHarness/BotHarness/issues/1153)）。
- 应用主动发帖限额新增 Profile Schema Generation 89。升级前请备份；回退需使用兼容 writer 或升级前备份。此前 #1115 的实验 Generation 75/77/84/87/88 Profile 迁移历史不同，必须继续隔离（[#1115](https://github.com/BotHarness/DeepSeekBot/issues/1115)）。

### Added

- 开发者可通过任务认领和专用原生 Profile，在分支间复用独立 QQ QA1/QA2/QA3 应用；CLI 可经严格 SSH 复用选中的已有原生授权，无需重复输入 Secret 或复制整份凭据存储（[#1438](https://github.com/BotHarness/DeepSeekBot/issues/1438)，[指南](docs/agents/qq-test-clients.md)）。
- 发送后输入框清空，输入内容保留在本设备：在空的私聊或群聊输入框按 ↑ 可召回提交过的内容（包括发送失败的），按 ↓ 回到原来的草稿。没有得到回应的发送显示「结果未确认」而不是失败；它会按原提交标识向 Host 核对，不会自动重发，刷新后仍可找回（[#1460](https://github.com/BotHarness/DeepSeekBot/issues/1460)，[ADR-0184](docs/decisions/messaging.md#adr-0184)）。
- 消息支持多选：在消息菜单（右键，触屏长按）里选“多选”。多选后点“导出”，可以把所选消息保存为 PNG 截图、复制为对话内容，或导出本地诊断包：一个 zip，包含该 Channel 从第一条到最后一条所选消息（只选一条时到现在为止）的内容并前后各多带 30 分钟，所选消息会被标记，另含参与 Bot 的私聊、收件记录、原生 Session 事件（含工具调用，正在运行的工作从它开始的那一轮算起）以及合并时间线。标准脱敏会隐藏本地目录、token、密钥字段、请求头和邮箱；Memory 文件、附件和其他 Channel 不会导出，产品也不会上传（[#1533](https://github.com/BotHarness/DeepSeekBot/issues/1533)，[ADR-0185](docs/decisions/desktop-ui.md#adr-0185)）。
- DM 与 Group 输入框在频道切换和浏览器刷新后保留本设备草稿，恢复时校验引用，并明确提示多标签页冲突及存储失败；未上传的文件字节不会保留（[#1459](https://github.com/BotHarness/DeepSeekBot/issues/1459)，[ADR-0184](docs/decisions/messaging.md#adr-0184)）。
- PersonaBot 的私聊现在会显示它在别处做了什么：它在群聊或 Bot 私信里的每次发言都会在私聊留下一条带摘录、可跳回原消息的短行，同一会话里的连续发言合并成一行；在群里触发的记忆更新也会出现在私聊里并标明地点。私聊右上角的设置菜单可以按类型为这个 Bot 隐藏这些行；它们不算未读，也不会唤醒任何人（[#1517](https://github.com/BotHarness/DeepSeekBot/pull/1517)，[ADR-0182](docs/decisions/sessions.md#adr-0182)）。
- 可选择开启的工作失败通知沿用 Bot 侧栏管理目的地，采用 RBAC 风格宽双列设置／记录弹窗，提供可搜索排序的记录、测试发送和投递状态查询，从已提交失败事实通知，不转发私密错误正文或授予决策权限。确定未发送重试有界，未知结果不重放（[#1041](https://github.com/BotHarness/DeepSeekBot/issues/1041)，[Lark 指南](docs/lark-connection.md#work-failure-alerts-source-candidate)）。
- 「记忆演化」的提交 diff 和未提交差异在每个文件行新增「打开当前文件」：打开这个路径现在的文件，使用同一个默认应用和下拉菜单，不会打开所选提交里的版本。文件不存在时明确提示而不重建，只有该行本身是删除时才附带删除说明（[#1462](https://github.com/BotHarness/DeepSeekBot/issues/1462)、[指南](docs/file-open.md)）。
- 当前 Memory 文件阅读器、聊天普通文件卡，以及 Memory Repository 和已授权 Workspace 文件夹所在行新增「打开」分体按钮：点一下就用默认应用在 Host 上打开，箭头里列出检测到的其他应用供单次选择。可以按文件类型或为文件夹设置默认应用，也可以恢复系统默认；设置只保存在当前浏览器、对应当前 Host Profile，不修改操作系统的文件关联。没有默认或默认应用不可用时会请你选择，不会直接使用列表里的第一个应用（[#1461](https://github.com/BotHarness/DeepSeekBot/issues/1461)、[指南](docs/file-open.md)、[ADR-0178](docs/decisions/workspaces.md#adr-0178)）。
- 可选 checked QQ Provider 新增有界的传输、Gateway、原生回调与发送回执元数据，用于排查自身 Echo 缺失，不记录正文、凭据或原始标识；经过审查的 SDK 1.0.4 构建补丁在 decode／JSON 前观测，并提供包含尾部限流的首尾计数，作者资格、回复权限与 Echo 能力保持不变（[#1156](https://github.com/BotHarness/DeepSeekBot/issues/1156)、[Provider 候选 #25](https://github.com/DoodleBears/dsh-im/pull/25)、[传输候选 #26](https://github.com/DoodleBears/dsh-im/pull/26)）。
- PersonaBot 新增 Bot 主色：自动模式跟随头像的主发色（上传图片时使用固定的备用色），也可以在 Profile 的头像弹窗里选择自定义颜色并预览浅色／深色效果。私聊和群聊消息上的 Bot 名字、@ 候选列表、输入框里选中的 Bot 以及已发送的 @ 都使用这个颜色，并按所在背景和主题调整明暗以保证可读。导出 zip 或分享记忆仓库时会带上这个设置，导入得到的 Bot 保持同样的颜色。删除 Bot 后，它的历史消息和用量列表里的名字仍保留最后的颜色。按 Bot 的用量图表和单个 Bot 自己的 token 图表使用该 Bot 的颜色，并用固定的深浅区分缓存读、其他输入和输出，单个 Bot 的活跃度热力图用它的颜色深浅表示强度，没有活动的日期保持中性色（[#1471](https://github.com/BotHarness/DeepSeekBot/issues/1471)、[#1472](https://github.com/BotHarness/DeepSeekBot/issues/1472)、[#1473](https://github.com/BotHarness/DeepSeekBot/issues/1473)、[#1474](https://github.com/BotHarness/DeepSeekBot/issues/1474)、[#1475](https://github.com/BotHarness/DeepSeekBot/issues/1475)、[#1476](https://github.com/BotHarness/DeepSeekBot/issues/1476)、[ADR-0177](docs/decisions/bots.md#adr-0177)）。
- 获授权的 Lark 私聊审核人可另行确认精确或 all-opaque 工具规则，在 Web 查看同一范围与状态，并在当前创建人权限被撤销后停止后续自动批准。all-opaque 要求合格版本 2 Provider／账户及独立高风险确认。仅在 IM 使用的 Bot 无需先打开 Web 私聊即可收到审批卡片。外部规则不会自动批准必须在 Web 审核的原生会话授权；双语教程包含真实脱敏流程截图（[#1033](https://github.com/BotHarness/DeepSeekBot/issues/1033)，[Lark guide](docs/lark-connection.md#save-an-exact-rule-in-a-management-dm)）。
- 群聊 composer 的工作区快捷入口复用 DM 目录卡片、权限标签与原生 modal 尺寸，默认选中当前全部可授权 Bot，也可指定几个，确认目录与既有访问范围，并分别展示逐 Bot Grant 的新增、复用、失败及未知结果读回，不新增未选成员的权限（[#1433](https://github.com/BotHarness/DeepSeekBot/issues/1433)）。
- Group 行为权限项支持人工声明互斥，提供可搜索选择、受影响人员／来源预览及当前版本校验。设置与 Host 拒绝不兼容的有效 Allow，包括成员变更和保护性 Deny 的移除；明确拒绝仍优先（[#1423](https://github.com/BotHarness/DeepSeekBot/issues/1423)）。
- 普通聊天配对扩展到 Slack 私聊，复用人员／角色／申请设置、当前发送者权限查询及原会话 checked 回复；批准要求重新提问，撤销阻止后续接收。三步本机向导和私密加载器提供独立 Slack QA1／QA2／QA3，跨 worktree 复用且保留 Lark 配置，配置过程不启动接收器。中英文指南补充真实私聊权限与完整流程截图、权限用途及重新安装步骤。隔离普通私聊的原生执行／撤销／重启检查与 Human 反馈已通过；Slack 群聊和原生管理控件由独立功能推进（[#1415](https://github.com/BotHarness/DeepSeekBot/issues/1415)，[指南](docs/slack-connection.md)）。
- Bot 私聊输入区新增既有模型、工作区授权和 Bot 小人显示／移除快捷操作；图标加文字的模型及工作区数量 chips 居左，紧凑 token 用量居右，点击展开只读 Orchestrator／最近 Assignment 用量浮层，显示 Session 相对占比进度条，底部独立详情按钮才跳转。Profile 和记忆文件详情替换整个 Channel body，不再叠加聊天 header；标题与 pin chips 居中对齐，hover 背景保持不透明。保留草稿与附件，工作区授权仍需明确确认，工作区折叠区复用 Channel sidebar 的标题与 chevron 设计（[#1432](https://github.com/BotHarness/DeepSeekBot/issues/1432)）。
- 移动端 Bot 模式进入全宽会话列表，单一顶栏提供搜索／创建／退出；聊天顶栏采用返回／名称／三横线会话菜单，纯图标底栏连接会话、活动中心和既有 Bot 设置。空输入框的长提示以省略号显示，活动中心只保留一个标题，搜索边框完整可见，退出复用所选 Bot 模式图标，移动端侧栏显示设置保持在右侧边距。返回保留列表位置及按会话隔离的草稿，退出恢复宿主导航（[#1434](https://github.com/BotHarness/DeepSeekBot/issues/1434)）。仍须实体手机及 Mobile Safari Human QA。
- 添加或粘贴文件、图片时可在消息光标处插入可整体编辑的行内附件引用块，展示对应附件序号、文件名和大小；顶部附件采用统一紧凑卡片、单行横向滚动，对齐序号与删除控件，保留原有文件身份；发送后仅在行内引用中保留序号，不再重复显示右下角角标；行内引用后按 Shift+Enter 换行再输入时保持在新行（[#1447](https://github.com/BotHarness/DeepSeekBot/issues/1447)）。
- Lark 授权组可勾选可复用的具名行为权限；宽版组编辑弹窗用标签区分管理能力、行为权限和成员，用紧凑的 sidebar 折叠交互预览受影响人员；Allow／Deny 单元格只显示 checkbox，保留无障碍名称，弹窗内容可滚动且标题与操作按钮保持可见。人员显示去重后的当前权限项、每个组来源及拒绝优先的 Allow／Deny 冲突，同时保留主 Role 和独立管理能力（[#1423](https://github.com/BotHarness/DeepSeekBot/issues/1423)）。Profile schema Generation 81 升级前须备份；回退需要该备份或兼容写入版本。
- 兼容 checked Provider 可依据 Inbox 与原来源回复事实添加 Slack 收到／已回答反应，不阻塞消息处理；静音来源不打标。隔离候选已有真实频道／DM 证据，Human QA 与已发布 Provider 的资格验证仍待完成（[#1161](https://github.com/BotHarness/DeepSeekBot/issues/1161)，[指南](docs/slack-connection.md)）。
- Lark 配对审核人可在来源群共享卡片或私聊卡片中选择已有 Role 并批准／拒绝申请，支持只有群的场景；当前审核权限与独立的委派 Allow/Deny 限定管理 Role 授予范围，批准后申请人须重新提问（[#1414](https://github.com/BotHarness/DeepSeekBot/issues/1414)）。
- 已授权 IM 请求可引导 Owner 到既有 Web Chat 私密卡，沿用现有审批消费引用并向原会话返回非私密结果；当前来源与账号授权阻止失效后的迟到继续和回帖（[#1385](https://github.com/BotHarness/DeepSeekBot/issues/1385)，[指南](docs/dev/guides/private-input-im.md)）。
- 受保护 Profile 中的 PersonaBot 可通过固定 MCP 认证状态操作消费私密引用，复用既有 Web 输入与执行审批；普通隔离 MCP 仍可使用（[#1384](https://github.com/BotHarness/DeepSeekBot/issues/1384)，[指南](docs/dev/guides/private-input-mcp.md)）。
- Owner CLI 支持私密账号状态、空白替换卡和本地撤销，并保留仅从标准输入提交多字段及取消请求的能力，沿用 Web Chat 的 Host 授权边界（[#1416](https://github.com/BotHarness/DeepSeekBot/issues/1416)，[指南](docs/dev/guides/private-input-cli.md)）。
- opt-in 受保护 Profile 中的 Bot Schedule 可在重启后沿用既有执行审批复用已配置的私密引用；缺少配置时提示 Owner 操作，不再打开无人值守私密输入卡（[#1383](https://github.com/BotHarness/DeepSeekBot/issues/1383)）。
- Lark 配对设置支持持续授权组与个人 Allow／Deny 例外；当前权限查询展示各项来源，显式 Deny 优先于 Allow，移出组只撤销该组贡献，每人仍保留一个行为 Role（[#1406](https://github.com/BotHarness/DeepSeekBot/issues/1406)）。
- Web Chat 支持按 PersonaBot／账号私密替换凭据、撤销本地访问，并在宽记忆授权下继续核对消费版本、限时报告运行中使用的停止结果（[#1382](https://github.com/BotHarness/DeepSeekBot/issues/1382)，[指南](docs/dev/guides/private-input-cli.md)）。旧程序不理解新增账号 tombstone；升级前备份，升级后向前修复或恢复完整升级前 Profile 备份。
- 私密输入卡片拥有独立待办和十五分钟有效期；取消、并发提交与重启会安全结算，不因旧卡片唤醒已停止的 Bot。已配置引用继续保留，新 grant 使用前必须核对卡片的已提交结果（[#1381](https://github.com/BotHarness/DeepSeekBot/issues/1381)、[指南](docs/dev/guides/private-input-cli.md)）。
- IM 配对设置采用宽版人员／角色／申请工作区，提供可搜索、排序的表格、紧凑的创建／修改时间及所选条目详情。角色创建打开独立弹窗，表格与详情圆角对齐原生输入框，补充说明通过信息图标查看；未记录时间的旧数据显示为空（[#1373](https://github.com/BotHarness/DeepSeekBot/issues/1373)）。
- 已允许的具体 Lark 群可显式接纳无管理能力的未配对访客；独立采集的未配对普通消息可作为被动上下文，但不唤醒模型或填充有效请求的唤醒阈值（[#1376](https://github.com/BotHarness/DeepSeekBot/issues/1376)）。
- Bot DM 设置通过独立弹窗编辑 Lark 普通角色行为与显式的批准一次／拒绝能力，或重新分配所选配对人员的角色；权限查询读取当前 revision，延迟的私聊审批决定重新校验当前权限（[#1375](https://github.com/BotHarness/DeepSeekBot/issues/1375)）。
- PersonaBot 可通过有界只读目录查询当前配对人员与角色、已配置的外部会话，以及在某个授权会话中观察过的配对人员；观察结果明确不完整，不代表当前群成员名单（[#1374](https://github.com/BotHarness/DeepSeekBot/issues/1374)）。
- Bot DM 设置支持 Lark 普通角色与可选的聊天配对审核：未配对的私聊和群 @ 等待审核而不唤醒模型，批准后通知重新提问，撤销关闭后续资格。模型接收可信发送者引用并按需查询当前权限，既有管理配对保持独立；独立测试 App 可配置一次并跨 worktree 复用（[#1373](https://github.com/BotHarness/DeepSeekBot/issues/1373)、[共享测试 App 指南](docs/agents/im-test-apps.md)、[ADR-0165](docs/decisions/im-providers.md#adr-0165)）。
- 隔离 Profile 的 opt-in 允许 PersonaBot 在 Web Chat 请求私密字段或接收 Owner 的 CLI 回复，经原生 Credentials Service 保存，并沿用现有审批由固定 CLI 消费引用。普通原生 bash 与已配置的 MCP stdio 调用在 Linux 内访问获授权工作区；[验证指南](docs/dev/guides/private-input-cli.md)说明已支持的边界与审阅限制（[#1380](https://github.com/BotHarness/DeepSeekBot/issues/1380)）。
- 窗口伙伴新增随文字播放的轻柔叽咕声与抓起、快速拖动、抛出及首次落地音效，按 Profile 保存开关且默认关闭；拖拽倾斜改用阻尼角度弹簧，让反向拖动与回摆连续，不增加模型工具或 TTS。空闲时隐藏占位状态气泡，操作按钮仅在悬浮或键盘聚焦时淡入；拖拽留下的鼠标焦点不再锁住阅读状态。长消息气泡隐藏滚动条并自动跟随最新播放文字；向上翻阅时保持阅读位置，回到底部后恢复跟随。关闭最后一张卡片后立即显示等待中的回复，小人仍保留键盘焦点时，后续新消息也能继续出现（[#1173](https://github.com/BotHarness/DeepSeekBot/issues/1173)）。
- CLI 可在运行中的 Host 创建空白、Zip／目录和 GitHub／Git PersonaBot，配置模型并查询 Channel、待办与 Session 摘要；失败保留已知完成结果，显式清理身份时保留 Memory。见 [CLI 指南](docs/bot-cli.md)（[#1363](https://github.com/BotHarness/DeepSeekBot/issues/1363)）。
- CLI 可经既有 Provider 完成飞书与微信的 IM 应用授权，返回手机扫码二维码，通过 stdin 提交凭据或验证码，并查询或取消同一次授权。参见 [CLI 指南](docs/bot-cli.md)（[#1318](https://github.com/BotHarness/DeepSeekBot/issues/1318)）。
- CLI 可经运行中的已认证 Host 发送 DM 并收取精确关联的已提交回复、查询回执、回答正式问题、一次性决定工具审批、读取发布状态及创建工作区授权。参见 [CLI 指南](docs/bot-cli.md)（[#1317](https://github.com/BotHarness/DeepSeekBot/issues/1317)）。
- PersonaBot 可用 `inbox_history` 跨 Session 搜索自己已接收的消息和已处理的自我记录，支持中英文，并按类型、频道、起因和时间筛选；有界历史读取不会改变注意力。文本搜索至少需要三个字符，相关性排序游标有效期为十分钟，Host 重启后失效（[#1278](https://github.com/BotHarness/DeepSeekBot/issues/1278)，[ADR-0154](docs/decisions/memory.md#adr-0154)）。
- PersonaBot 在一轮工作中提交的每个记忆 commit，现在会在引起它的对话里显示为一行，带 commit 标题、短 hash 和改动的文件；点击会在该 Bot 的记忆历史里打开这个 commit。Bot 的收件箱同时把它保存为已处理的历史（[#1277](https://github.com/BotHarness/DeepSeekBot/issues/1277)，[ADR-0154](docs/decisions/memory.md#adr-0154)）。
- Bot 设置新增 **IM 应用** 分区，列出 Lark、Slack、Discord、QQ 和微信上的所有应用及使用它们的 Bot，并可跳转到 DSH 设置管理凭据（[#1263](https://github.com/BotHarness/DeepSeekBot/issues/1263)，[ADR-0153](docs/decisions/desktop-ui.md#adr-0153)）。
- 在 **IM 应用** 中可以把未绑定的应用绑定到 Bot、确认后解绑已绑定的应用，并在 Provider 支持时为选定的 Bot 创建 Lark 或微信应用（[#1264](https://github.com/BotHarness/DeepSeekBot/issues/1264)）。
- PersonaBot 思考或工作时，最新消息下方会出现一行：头像变成正在使用的工具，旁边是和输入框上方相同的简短状态；群里最多显示两个正在工作的 Bot，Bot 的回复开始输出时会接替这一行。停在最新消息处时，输入框上方的状态会淡出，向上翻看历史时再显示（[#1271](https://github.com/BotHarness/DeepSeekBot/issues/1271)）。
- 新增 QQ 引用语音接收，保留原生平台转写来源，支持原音下载及 Channel 按需有界 SILK 播放；一个维护版运行应用已通过真实语音 → 模型 → 原群文字答复、Human 确认及实际 Client 键盘播放验收（[#1159](https://github.com/BotHarness/DeepSeekBot/issues/1159)，[指南](docs/qq-connection.md)）。
- 新增 QQ 群文件候选路径，提供直接或显式原生引用文件关联、受授权的 Channel 下载、独立工作副本处理及受检原群结果文件回复；一个已授权应用已通过真实引用 CSV 处理及 Human 结果下载验收（[#1158](https://github.com/BotHarness/DeepSeekBot/issues/1158)、[指南](docs/qq-connection.md)）。
- QQ 图片候选复用获授权的 Channel 预览及原生模型读图工具，使用接收应用回传选定图片结果并保存原生回执；实际 QQ／模型资格另行记录（[#1157](https://github.com/BotHarness/BotHarness/issues/1157)，[QQ 指南](docs/qq-connection.md)）。
- 共享群 Channel 中的 QQ 来源在作者标签和来源详情展示接收应用，群 Profile 活动也保留独立应用归属；指南说明双应用显式映射及自身身份回复边界（[#1156](https://github.com/BotHarness/BotHarness/issues/1156)，[QQ 指南](docs/qq-connection.md)）。
- QQ 会话可把后续提及同步到选定群 Channel 或仅进入 Inbox，停止同步后保留已接收历史，并在屏蔽／再次允许及重连后展示有界的本地接收区间，不声称补收远端历史（[#1153](https://github.com/BotHarness/BotHarness/issues/1153)，[QQ 接入指南](docs/qq-connection.md)）。
- 官方 QQ Bot 应用可绑定 PersonaBot，将群文字 @ 提及收入其收件箱，并携带原生接收回执在原群答复；开发 Provider 明确保留被动答复过期和发送结果不确定状态（[#1152](https://github.com/BotHarness/BotHarness/issues/1152)、[QQ 接入指南](docs/qq-connection.md)）。
- 其他部件也都能自己画了：衣服、配饰、胡子、眼镜、鼻子、腮红、花瓣和花盆都有 **绘制／修改这一片**，从当前戴的样式开始；外形颜色的像素仍会跟着变色；自绘的脸部部件不会挡住说话的嘴；物种或头饰隐藏内置部件时，自绘部件也会隐藏；**换回内置样式** 可恢复原来的选择。只有在取下自绘部件时，选内置样式才会升级旧头像的 recipe（[#1240](https://github.com/BotHarness/DeepSeekBot/issues/1240)）。
- 自绘部件可以分享了：导出的 Bot 会带上它戴着的部件，导入后这些部件会进入你的部件库，标记为“来自导入的 Bot”；单个部件可导出为任何地方都能预览的 PNG，并能无损导回；整个部件库可导出为这些 PNG 的 zip。导入时相同内容的部件会合并，并按内容重新计算部件身份，格式错误或过大的文件会被拒绝并给出提示；部件库可按来源筛选（[#1215](https://github.com/BotHarness/DeepSeekBot/issues/1215)）。
- 部件编辑器新增直线和矩形（按住 Shift 锁定直角和正方形）、带 4×4 或 2×2 抖动的明暗渐变、可调强度并可 **重新随机** 的杂色、吸管（也可按住 Alt 点击或长按），以及每笔只变亮或变暗一次的 **明暗笔**。所有工具都支持镜像，每次操作是一步撤销；结果仍是外形颜色加明暗，部件照样跟着变色。触屏上双指轻点撤销、三指轻点重做，**偏移光标** 配合 **按住绘制** 按钮，手指不会挡住要画的像素（[#1216](https://github.com/BotHarness/DeepSeekBot/issues/1216)）。
- 每片头发都能单独设颜色：前发、后发和新的单根呆毛（呆毛、卷翘或双呆毛）加入左右侧发颜色的行列，没选颜色时跟随发色。**头饰** 现在提供内置的猫耳、兔耳、马耳、小角、光环和新的小翅膀，可以和任意配饰一起戴；根部藏在头发后面，转头时远侧会隐藏。已保存的头像如果把这些当作配饰戴着，在你编辑前外观不变，编辑时会移到头饰位（[#1217](https://github.com/BotHarness/DeepSeekBot/issues/1217)）。
- 其他工具画的像素画也能变成部件：**导入部件文件** 现在也接受部件尺寸的普通 PNG（32×32、32×16 或其整数倍放大）。会先显示尺寸和颜色数，再选择保留几种颜色（最多 32 种，取最接近的颜色，不抖动）；导入的像素是固定颜色，可以用 **替换颜色** 换成外形颜色和明暗。内置头饰可以作为压平的起点打开；基于别人部件保存的新部件会记录父部件并保留原作者名字。部件库筛选新增 **基于其他部件修改** 和 **来自导入的图片**（[#1219](https://github.com/BotHarness/DeepSeekBot/issues/1219)）。
- 像素头像可以是动物了：猫、狗、狐狸、兔子和熊各有口鼻、动物鼻子和自己的耳朵，并有建议毛色（肤色就是毛色，也可以选任意颜色）。**毛色花纹** 提供虎斑、斑点、奶牛斑和重点色，用毛色明暗绘制，换色后仍保留；也可以自己画花纹。动物戴耳朵类头饰或配饰时会保留但隐藏，并显示说明（[#1218](https://github.com/BotHarness/DeepSeekBot/issues/1218)）。
- 头发也能自己画了：在前发、左右侧发或后发里，从当前戴的样式开始（压平成像素），用同样的工具改形状，存进部件库并戴在这个位置。自绘头发会像内置头发一样上阴影、跟着发色变色、随头部转动，戴头盔／兜帽或变成花朵时会隐藏。点 **换回内置样式** 可恢复原来的选择（[#1238](https://github.com/BotHarness/DeepSeekBot/issues/1238)）。
- 可以为像素头像自己画头饰：铅笔、橡皮、填充、沿脸部中线镜像，前层盖在头发上、后层在头发后面，支持撤销重做，并在真实头像上显示 1× 预览。颜色可以跟随头像的发色、肤色、眼睛或衣服颜色（五档明暗），也可以是固定色。保存的部件进入 Profile 里的部件库，任何 PersonaBot 都能戴上；戴上的副本会在窗口伙伴里随头部转动和说话，并随导出的 Bot 一起带走；修改库里的部件会另存为新部件，不会改变已经戴着旧部件的头像（[#1211](https://github.com/BotHarness/DeepSeekBot/issues/1211)）。
- 像素头像新增精灵、矮人、兽人和会说话的花。胡子始终露出说话的嘴，新增盔甲、法袍、束腰外衣和斗篷，戴上头盔或兜帽会遮住下面的头发。花有豆豆眼、五种花瓣样式，以及茎叶或花盆。当前物种或头饰不显示的选择会保留并给出提示，换回后恢复（[#1212](https://github.com/BotHarness/DeepSeekBot/issues/1212)、[#1213](https://github.com/BotHarness/DeepSeekBot/issues/1213)）。
- 新建的 PersonaBot 会按名字从全部物种、部件和服装中随机生成初始形象，已有的 PersonaBot 保持原来的样子（[#1214](https://github.com/BotHarness/DeepSeekBot/issues/1214)）。
- 绑定应用窗口可通过兼容 Provider 的配置能力创建 Lark／飞书应用或开始微信扫码配对，并绑定已验证身份，凭证不经过 BotHarness；旧 Provider 继续使用 IM 设置路径。内联配置会保留已有微信账号，避免替换原有配对。[Lark 配置清单](docs/lark-connection.md) 补充受保护回复所需的原消息读取权限（[#1111](https://github.com/BotHarness/DeepSeekBot/issues/1111)）。
- 外部编程智能体无需点击即可创建 PersonaBot：`deepseekbot create` 支持空白、Bot 包（目录或 zip）与 GitHub 三种来源，可指向任意 DSH_HOME，并向标准输出打印机器可读的 JSON（Bot id、私聊通道、数据目录、步骤状态、下一步操作）；名字只是标签，重复名字会生成新的 Bot，密钥只能走环境变量或标准输入。见 [Bot 命令行指南](docs/bot-cli.md)（[#1304](https://github.com/BotHarness/DeepSeekBot/issues/1304)，[ADR-0156](docs/decisions/bots.md#adr-0156)）。
- 同一 CLI 现在可无界面管理模型：`model-presets` 列出预设，`model-preset-create` 用显式路由新建预设，`model-preset-apply` 应用到 Bot，`model-plan` 查看生效方案与 deferred 就绪状态；路由离线做形状加 provider 存在性检查，密钥有效性仍在 Host 侧。见 [Bot 命令行指南](docs/bot-cli.md)（[#1310](https://github.com/BotHarness/DeepSeekBot/issues/1310)，[ADR-0157](docs/decisions/release.md#adr-0157)）。
- 同一 CLI 现在覆盖 Bot 生命周期与人类命名：`pause`/`resume` 开关执行，`update` 改名/简介/标签，`human-name-set` 写人类显示名，`channel-human-name-set` 写分 channel 人类昵称，全离线可用、错误按码返回。见 [Bot 命令行指南](docs/bot-cli.md)（[#1312](https://github.com/BotHarness/DeepSeekBot/issues/1312)）。
- 同一 CLI 现在可读 Channel、管理授权与计划、查看配对：`channels` 与 `channel-messages` 看历史，授权的列出/撤销/写开关，计划的增删改查、历史、手动触发与预渲染，`pairings` 看 IM 配对状态；新建授权仍是 Host 侧动作。见 [Bot 命令行指南](docs/bot-cli.md)（[#1313](https://github.com/BotHarness/DeepSeekBot/issues/1313)）。
- 同一 CLI 现在可零点击配置密钥：`secret-put` 只从标准输入读值，以行级编辑写入 `$DSH_HOME/.credentials.yaml`（备份加回读校验），`secret-list` 只列名字不返回值，`secret-unset` 删除条目。见 [Bot 命令行指南](docs/bot-cli.md)（[#1314](https://github.com/BotHarness/DeepSeekBot/issues/1314)，[ADR-0158](docs/decisions/secrets.md#adr-0158)）。
- 在线 CLI 动词将走 DSH HTTP 单次调用通道（每次调用做 token 到 cookie 登录），永不直连 operational database；bridge 与 gateway 错误码原样透出。见 [ADR-0159](docs/decisions/release.md#adr-0159)（[#1315](https://github.com/BotHarness/DeepSeekBot/issues/1315)）。
- 同一 CLI 现在可自发现：`search` 按词在实际分发的动词表里找命令，`--compact` 把标准输出 JSON 压成一行供智能体使用。见 [Bot 命令行指南](docs/bot-cli.md)（[#1316](https://github.com/BotHarness/DeepSeekBot/issues/1316)）。
- 同一 CLI 现在可无界面读写 Bot 记忆：`memory-snapshot`、`memory-file`、`memory-history`、`memory-diff` 读取记忆库，`memory-save` 写一个文件并提交（支持 compare-and-swap head 与幂等 edit id）；冲突与非法 sha 按错误码失败。见 [Bot 命令行指南](docs/bot-cli.md)（[#1311](https://github.com/BotHarness/DeepSeekBot/issues/1311)）。
- 本机 Bot 浏览器现在像 Computer 一样支持人工接管：Host 直供的实时画面支持点击、滚动和键盘输入（小屏幕默认触控板模式），需要验证时 Bot 按 ask-permission 流程发起接管——生成带说明的一次性链接，等待完成后校验页面状态再继续。输入的密码只留在实时画面里，不会进入聊天或日志；每次接管都留下审计记录与会话录制（[#1322](https://github.com/BotHarness/DeepSeekBot/issues/1322)，[ADR-0163](docs/decisions/browser.md#adr-0163)）。
- 全新安装的 `deepseekbot` 现在随 Core、Client 和已验证的 IM Provider 默认附带 Browser 与 Computer Bundle，新 Profile 无需额外安装即可浏览网页和操作电脑；IM 账号在添加应用凭据前保持未连接，每个 Bot 的 Browser／Computer Access 在显式开启前保持关闭。已有 Profile 升级后即获得新的默认 Bundle；如曾单独启用 Browser 或 Computer Bundle，请先移除其独立 Bundle 条目，保留已存数据（[#1328](https://github.com/BotHarness/DeepSeekBot/issues/1328)，[ADR-0160](docs/decisions/release.md#adr-0160)）。
- 兼容的 Provider 可列出 Lark、Slack、Discord 应用当前可达的群，并在没有保存目标时发帖；应用的群选择器、滚动每小时限额与既有 Outbox 保留屏蔽、最终授权和未知结果。旧 Provider 会显示更新提示，已有保存目标仍可使用；合格 Provider `.20` 已发布到 `next`，精确包归档已核验（[#1115](https://github.com/BotHarness/DeepSeekBot/issues/1115)）。
- 已开启的外部连接器不可用时，聊天顶部的 ··· 菜单和其中的「频道设置」会显示红点，打开频道设置会直接进入该分区（[#1518](https://github.com/BotHarness/DeepSeekBot/issues/1518)）。
- 记忆演化可以在 Git 图的任意提交方块里「恢复到这次提交」：未提交的改动先自动存成一个提交，任意提交都能用 Git tag 起个版本名，记忆演化可切换为已命名版本列表，再以新提交恢复所选记忆，记忆文件列表随即刷新；标题下分为「演化 / 版本 / 分支」三个标签；原恢复检查点列表移到齿轮菜单的「从自动备份恢复…」（[#1558](https://github.com/BotHarness/DeepSeekBot/pull/1558)）。
- PersonaBot 现在可以归档和恢复已经结束的 Assignment，并能按用途、Continuity Key 或最新报告搜索 Assignment 列表、分页浏览，长期运行的 Bot 因此能保持一个小而相关的工作视图。Assignment 默认并发上限从 3 提高到 8（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- PersonaBot 现在可以用 `inbox_snooze` 把暂时处理不了的 Bot Inbox 条目延后。条目会离开待办列表，到设定时间、或同一对话里有新消息时回来，并带着它留下的 note 唤醒它。Bot Inbox 视图把这些条目显示为「已延后」（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- 侧栏频道菜单（右键，Android 上也可长按）和聊天顶部的 ··· 菜单新增「删除 Bot」，侧栏菜单的每一项都配上了图标（[#1564](https://github.com/BotHarness/DeepSeekBot/pull/1564)）。
- 新增可复用的 Discord QA1／QA2／QA3 配置向导：代理准备测试资料后，只需隐藏输入 Bot Token；保留手动配置入口、安全状态查询和本机已有 Lark／Slack 数据（[#1123](https://github.com/BotHarness/DeepSeekBot/issues/1123)，[配置指南](../docs/agents/im-test-apps.md#reusable-discord-qa-apps)）。
- 新增 Bot 设置 › 通用 › 在会话列表显示 Bot 会话，用来控制 Bot 的 Orchestrator 和 Assignment 会话是否出现在 DeepSeek Harness 自带的会话列表中。默认开启；关闭后这些会话会被隐藏（[#1567](https://github.com/BotHarness/DeepSeekBot/issues/1567)）。
- 本机 Computer 现在除 macOS 外也支持 Windows 和 Linux：首次检查会安装对应平台的固定版本驱动，没有显示器的 Linux 服务器会自动启动一个私有虚拟桌面；已经运行 Xvfb 的服务器（例如给 Bot Browser 用的）会共用该显示，并补上窗口管理器，保证可以点击和输入。Computer 卡片会显示下载进度；缺少桌面组件时，DSH 有管理员权限就一键安装并显示进度，否则给出可复制的命令，装好后自动重新检查。Bot Browser 缺少 Linux 系统库时也提供同样的一键安装（[#1632](https://github.com/BotHarness/DeepSeekBot/issues/1632)）。

### Changed

- Bot 现在可以在普通 Profile 里询问密钥，不需要 Docker 或专门配置：值存进 DSH 的凭据存储并绑定到该 Bot，会话和模型只看到引用，针对凭据存储的文件工具和 Shell 命令会被拒绝。之后 Bot 可以通过 Host 带着这些密钥调用 HTTP 接口：请求发往 Owner 填写的地址，返回内容里的密钥会被掩码。Docker 隔离的 Profile 仍可按需开启（[#1562](https://github.com/BotHarness/DeepSeekBot/issues/1562)、[ADR-0189](docs/decisions/secrets.md#adr-0189)）。
- Bot 可以带着你在卡片里填写的密钥，运行只从环境变量读取凭据的命令行工具。程序不经 shell 启动，环境变量是干净的，Bot 看到的输出里密钥会被掩码；每次运行都要单独批准，不能保存成规则。（[#1572](https://github.com/BotHarness/DeepSeekBot/issues/1572)、[ADR-0191](docs/decisions/secrets.md#adr-0191)）
- 删除了密钥输入中需要 Docker 的 opt-in 受保护 Profile（`privateInputExecution`、容器内 Shell 和容器内 MCP 服务）。密钥输入、通过 HTTP 和命令行使用密钥、替换、撤销以及 Owner CLI 都不受影响，也不需要 Docker。仍然设置该选项的 Profile 会按普通 Profile 启动并记录一条警告。（[#1585](https://github.com/BotHarness/DeepSeekBot/issues/1585)、[ADR-0192](docs/decisions/secrets.md#adr-0192)）
- 给 Bot 开启完全访问后，现在对它自己的聊天会话也生效：开关打开期间，Bot 执行命令不再逐次询问，也不会在工作区之外被拦下；关闭后恢复受限模式。可以把范围改成“仅新事项”，升级前已经开启完全访问的 Bot 会保持这个较窄的范围。开关处有红色警告，因为此时群聊或 IM 里别人发来的内容可能诱导 Bot 执行操作。带密钥运行命令行工具仍然每次询问。（[#1588](https://github.com/BotHarness/DeepSeekBot/issues/1588)、[ADR-0193](docs/decisions/sessions.md#adr-0193)）
- Bot 可以带着你在卡片里填写的密钥，接上一个从环境变量读取凭据的 MCP 服务，并使用它的工具。每次启动都要单独批准，不能保存成规则；让 Bot 断开、撤销密钥或重启后，服务就会停止。（[#1571](https://github.com/BotHarness/DeepSeekBot/issues/1571)、[ADR-0195](docs/decisions/secrets.md#adr-0195)）
- Bot 请求带密钥连接 MCP 服务时，现在可以选择“批准并记住”：之后这个 Bot 的聊天每次启动都会自动重新连接，不再询问。已记住的服务显示在 Bot 设置的“密钥”里，可以在那里移除。（[#1606](https://github.com/BotHarness/DeepSeekBot/issues/1606)、[ADR-0196](docs/decisions/secrets.md#adr-0196)）
- 选择“记住”的 MCP 服务现在会出现在每个 Bot 的设置里。在另一个 Bot 的设置里打开开关，那个 Bot 不需要你再填一次密钥就能使用它的工具；在任一 Bot 的设置里移除，就是对所有 Bot 移除。（[#1613](https://github.com/BotHarness/DeepSeekBot/issues/1613)、[ADR-0198](docs/decisions/secrets.md#adr-0198)）
- Bot 私聊里的审批卡现在带有通往该 Bot“完全访问”开关的入口，被逐条审批打断时可以就地去开启。完全访问仍然默认关闭，由你带着警告自己打开。（[#1624](https://github.com/BotHarness/DeepSeekBot/issues/1624)）
- 启动 MCP 服务的审批卡现在会写明：服务能把自己的说明写进 Bot 的系统提示，它的工具描述和返回结果也可能影响 Bot，请只连接你信任的服务。（[#1620](https://github.com/BotHarness/DeepSeekBot/issues/1620)）
- 现在用一句话让 Bot 配置某个 MCP 服务就能配通：它会直接弹出密钥卡片并连接服务，不再让你把密钥贴进聊天，也不再去翻配置文件。（[#1611](https://github.com/BotHarness/DeepSeekBot/issues/1611)）
- Bot 的提问卡不再卡住 Bot：45 秒内没有回答时，Bot 会继续处理别的消息，之后仍然可以在原卡片上作答。PersonaBot 现在使用产品自带的预设，开启了 DSH 的限时提问。工具审批仍需等待决定（[#1038](https://github.com/BotHarness/DeepSeekBot/issues/1038)、[ADR-0187](docs/decisions/sessions.md#adr-0187)）。
- Bot 的密钥输入卡现在也出现在请求所在的 Channel，包括群聊。只有 Owner 能填写，Channel 里不会出现任何密钥值，引用只交给发起请求的 Bot（[#1542](https://github.com/BotHarness/DeepSeekBot/issues/1542)）。
- 一个任务里第一次弹出工具审批卡之前，Bot 现在会先在对话里说明要做什么、需要对方做什么；如果它还没说话，Host 会把这次调用退回一次（[#1541](https://github.com/BotHarness/DeepSeekBot/issues/1541)）。
- Bot 在处理群里的请求时，现在就在这个群里询问：工具审批卡、提问卡和文件夹授权请求出现在任务所在的 Channel，不再一律发到 Bot 的私聊。密钥输入仍留在私聊（[#1536](https://github.com/BotHarness/DeepSeekBot/issues/1536)、[ADR-0186](docs/decisions/sessions.md#adr-0186)）。
- 群聊输入框下方只显示一个工作区数量，即所有成员 Bot 可用工作区去重后的总数，不再逐个列出 Bot；私聊仍显示该 Bot 的工作区数（[#1515](https://github.com/BotHarness/DeepSeekBot/pull/1515)）。
- 新手引导改为上手清单，从侧栏「Bot 模式」那一行里的进度环打开（移动端在退出按钮旁），不再占用垂直空间。清单包括配置模型、发出第一条消息，以及让它记住你、连接聊天软件、设一个每日任务、召唤窗口伙伴；每一项都可以直接操作，完成状态读取各功能自己的数据。界面导览从清单里启动，最后一步说明怎样退出 Bot 模式；第一次进入之前，「Bot 模式」那一行会显示一个「试试看」提示（[#1496](https://github.com/BotHarness/DeepSeekBot/issues/1496)，[ADR-0180](docs/decisions/onboarding.md#adr-0180)）。
- 私聊和群聊里，一组消息比可视区域高时，旁边的头像会停在消息列表底边，滚动时始终能看到是谁在说话（[#1491](https://github.com/BotHarness/DeepSeekBot/pull/1491)）。
- Channel 输入框下方统一显示实际生效的完整模型名，不附加 provider 或继承来源标记；移动端仅保留模型选择入口，桌面端继续显示工作区与 token 用量（[#1479](https://github.com/BotHarness/DeepSeekBot/issues/1479)）。
- 新手教程改为多步 driver.js 界面导览：依次介绍欢迎信、消息列表、收件箱、Bot 设置、会话头部、输入框、右侧栏和窗口伙伴，不再是 Bot 模式内容区顶部的常驻横条；首次进入 Bot 模式自动开始，关闭即暂停，浮层内提供「跳过教程」，**Bot 设置 → 通用** 可重新开始；已完成教程的 Profile 不再看到任何教程横条（[#1295](https://github.com/BotHarness/BotHarness/issues/1295)，[#1301](https://github.com/BotHarness/BotHarness/issues/1301)，[ADR-0155](docs/decisions/onboarding.md#adr-0155)）。
- 预设欢迎消息改为 Bot 的第一人称来信：banner、头像、名字与标签，四张建议问题保留为回信选项；时间线里这条消息的作者显示 Bot 名字，而不是 System（[#1301](https://github.com/BotHarness/BotHarness/issues/1301)）。
- 记忆 commit 查看页的顶部现在只显示短 hash 和 commit 信息；「从某个记忆新建分支」移到了记忆演化图里对应 commit 的右键菜单（[#1288](https://github.com/BotHarness/DeepSeekBot/issues/1288)）。
- PersonaBot 因为群聊或 Bot 私聊而给另一个 Bot 发私信时，「发送了私聊消息」这一行（现在带两个 Bot 的头像和名字）显示在引起它的那个对话里，而不是发送方的私聊；发送方的 Bot Inbox 同时保留一条已处理的记录；两个 Bot 在彼此的私聊里来回回复，不再往 Human 私聊里加事件行。这类事件行不再计入未读、没有已读回执，也不会成为频道预览（[#1276](https://github.com/BotHarness/DeepSeekBot/issues/1276)，[ADR-0154](docs/decisions/memory.md#adr-0154)）。
- Bot 设置改为独立窗口，从 Bot 面板的齿轮打开，左侧按通用、模型与运行、消息、Computer、Browser、窗口伙伴、数据与隐私、高级、关于分区，不再是混在其他插件设置中的一整页长列表；DSH 设置中的 **Bot 设置** 会直接切换到这里，遥测提示和窗口伙伴菜单会打开各自的分区（[#1260](https://github.com/BotHarness/DeepSeekBot/issues/1260)，[#1261](https://github.com/BotHarness/DeepSeekBot/issues/1261)，[ADR-0153](docs/decisions/desktop-ui.md#adr-0153)）。
- 窗口较窄时，Bot 设置改用顶部下拉菜单切换分区，不再显示侧边栏（[#1262](https://github.com/BotHarness/DeepSeekBot/issues/1262)）。
- 多个 Bot 同时工作、同时打字时，窗口伙伴更流畅。所有伙伴现在共用一个动画帧，先读布局再写入；头像在“思考”和“工作”之间切换时，也不再重建整个人物。在五个 Bot 收发真实回复的测试中，超过 50 ms 的帧减少约 70%（[#1167](https://github.com/BotHarness/DeepSeekBot/issues/1167)）。
- 在“最近更新”模式下，侧边栏里未分组的 Channel 现在按最新消息排序，有新消息的 Channel 会排到所在那组的最上面。只是点开一个 Channel 不会再让它跳到最上面（[#1530](https://github.com/BotHarness/DeepSeekBot/issues/1530)）。
- PersonaBot 不再因为一轮 turn 结束就把所有消息当作已处理。进入它 inbox 的条目会保持「待办」，直到它自己 resolve；每轮开始时它会看到尚未处理完的对话，并能用 `inbox_list` 查看、用 `inbox_resolve` 一次性批量处理。Bot Inbox 视图把这些条目显示为「待办」（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- 侧栏的 Bot 收件箱现在先列需要处理的条目，再列已延后的条目（按回来时间排序），最后是默认折叠的“已完成”分组。每行会显示 Bot 的处理备注；已延后的条目显示回来时间和备注。标签页角标只统计需要处理的条目，为 0 时隐藏。Sessions 标签页默认在“空闲”分组里显示空闲的 Assignment（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- PersonaBot 回合结束后如果还有未处理的 Bot Inbox 条目，会被再次唤醒去分拣：处理、resolve、snooze 或忽略。某一轮没有进展就停止，直到有新的条目进来才再次开始。Assignment 汇报完成时，PersonaBot 会对照当初的要求验收，不合格就打回（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- Sessions 标签页现在把 Assignment 分成“需要处理”“进行中”“空闲”“已完成”四组。“需要处理”包括待审批的工具调用、出错，以及最新报告是等你回复、受阻或失败的 Assignment。“已完成”收纳已归档和已停止的 Assignment，默认折叠。空闲和已完成的行带有归档或取消归档按钮，“进行中”标题显示运行数与上限。Orchestrator 行不再显示“空闲”标签，分拣回合运行时显示“整理收件箱 · n”。收件箱里的 Assignment 生命周期条目，作者改为显示 Assignment，不再是“System”（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- 窗口伙伴现在只用一个紧凑的气泡说话。回复按一两句一拍播放，不再叠出最多三张卡片；鼠标悬停时暂停并显示整条消息，排队的消息用计数显示。工具审批和提问一次只显示一项，按钮更紧凑；工作目录、原始输入和选项说明收进“详情”。头像上方的活动状态行已移除，因为头像本身已经表现 Bot 在做什么；连接中断时伙伴会变暗。气泡改为圆角描边，尾巴指向头像，每条新消息弹出并显示打字光标，提问选项带编号。头像走动时朝向行走方向，说话时停下来正脸朝向你（[#1576](https://github.com/BotHarness/DeepSeekBot/issues/1576)）。
- Bot 每次请求的输入少了约 5k token。没有接入 IM 的 Bot 不再列出 15 个外部 IM 工具和相关说明，接入后从下一轮起自动出现。Bot 本来就调不了的原生 subagent 工具已移除，Bot 继续用 bot_subagent 委派。提醒工具不再重复 Bot 说明里已有的规则（[#1583](https://github.com/BotHarness/DeepSeekBot/pull/1583)）。
- Bot 设置改用和频道侧栏一致的紧凑样式。每个分区都是同一种行：一个标题、一行说明、一个控件。选项改为小菜单，不再是浏览器原生下拉框，改动立即生效。「消息」一次只显示一个平台，去掉了表格和版本号；Assignment 并发上限和伙伴保留数量改用步进器；默认名字按回车或离开输入框就保存；「IM 应用」没有应用时会说明下一步该做什么。频道设置也使用同一个对话框外框（[#1591](https://github.com/BotHarness/DeepSeekBot/issues/1591)）。
- 表单和确认类对话框统一成一种布局：标签在上，提示或错误在下；每个表单都以「取消」加一个主操作结尾，按回车即可提交；危险操作的确认按钮是红色的。覆盖创建和重命名 Bot、频道与分组，定时任务，IM 应用、身份与连接器设置，资料编辑，昵称，成员唤醒策略，删除 Bot，zip 导入导出，清除历史和诊断包。只告知结果的对话框只保留一个按钮。频道设置里的「群管理」改为两行，群名按回车或离开输入框就保存（[#1600](https://github.com/BotHarness/DeepSeekBot/issues/1600)）。
- 较大的对话框和表单统一成同一种布局：一个标题，间距与字号一致，操作按钮集中在底部一行，次要操作放在左侧。覆盖模型编辑、工作区文件夹浏览、头像与主色、IM 配对、审批与权限组、行为权限、角色与例外编辑、Bot 市场、资料备份、记忆备份、并行任务上限、外部来源详情、IM 授权、群工作区授权、私聊输入框里的模型与工作区面板、隐藏频道以及群邀请。角色、权限例外和删除权限组的对话框按回车即可提交，删除权限组使用红色按钮。对话框宽度统一为 440、760、1060 像素三档（[#1601](https://github.com/BotHarness/DeepSeekBot/issues/1601)）。
- 频道侧栏及其会话、工作、Bot 收件箱和记忆标签页、会话标题栏、输入框上方的上下文栏、移动端 Bot 面板与会话标题栏、桌面窗口伴侣，以及 Computer 和 Browser 设置，现在统一从同一套设计令牌取间距、字号、圆角、尺寸和颜色。外观与之前一致，只做了少量对齐：部分间距和内边距调整 2px，小号文字从 11px 调到 12px，焦点框使用强调色，禁用按钮变暗（[#1602](https://github.com/BotHarness/DeepSeekBot/issues/1602)）。
- 输入框下方的 token 用量标签现在只显示数字，比如“169.5K”，不再带“部分已知”和“tokens”。悬停提示和点开的用量面板仍保留完整说明（[#1640](https://github.com/BotHarness/DeepSeekBot/pull/1640)）。
- Bot 模式改用更小、更统一的视觉刻度。文字只保留三种字号（12、13、14px）和两种字重，原本 15–24px 或粗体的标题改为 14px 中等字重；圆角改按 DSH 的圆角刻度，多数控件和卡片会更圆一些；自带底色的卡片、标签和代码块去掉描边，界面内部的分隔线改用更浅的分隔色。其余改动以内部整理为主：所有插件样式表（包括 Computer 和 Browser 设置）都从共享设计令牌取间距、字号、圆角、描边和颜色，少量间距和内边距调整至多 2px，不再使用的旧样式和各功能自带的令牌表已移除（[#1603](https://github.com/BotHarness/DeepSeekBot/issues/1603)）。

### Fixed

- QQ 语音附件与消息附件共用音频卡片，支持键盘播放与进度调整；下载仍保存原始语音文件，播放转换仍需明确操作（[#1156](https://github.com/BotHarness/DeepSeekBot/issues/1156)）。
- 维护版 QQ Provider 保留原生提及的名称和 ID，让 Channel 消息复用现有外部提及块，并在悬停详情显示原生 ID；原始正文和 App 归属保持不变（[#1156](https://github.com/BotHarness/DeepSeekBot/issues/1156)）。
- Bot 不再把另一个 Channel 插入的消息回复到当前回合起始的 Channel：一个回合里有多个 Channel 的消息时，Bot 每次回复都必须指明目标 Channel（[#1527](https://github.com/BotHarness/DeepSeekBot/issues/1527)）。
- 英文界面下，工具审批请求与决定、对应的回复引用，以及含审批的 Bot 私聊在侧栏中的预览，现在显示英文，不再固定为中文（[#1293](https://github.com/BotHarness/DeepSeekBot/issues/1293)）。
- 记忆和工作区文件夹位于符号链接父目录下（例如 macOS 的 `/tmp` 或被链接的主目录）时，Bot 的文件工具调用不再全部被判定为超出授权工作区；文件夹本身是符号链接时仍会被拒绝（[#1292](https://github.com/BotHarness/DeepSeekBot/issues/1292)）。
- AX Go 启动会将经审阅的适配器补丁复制到各自的隔离 CLI，并使用相对路径引用，修复源码与 home 位于不同盘符时 Windows 的 `ERR_PNPM_PATCH_NOT_FOUND`；模型凭据和原生请求处理沿用既有归属（[#1409](https://github.com/BotHarness/DeepSeekBot/issues/1409)、[AX 指南](docs/agents/ax-model.md)）。
- DeepSeekBot 界面不再随机丢失全部样式（DSH 自身界面正常）：此前其他插件重载或更新时可能连带移除 DeepSeekBot 的样式表（[#1528](https://github.com/BotHarness/DeepSeekBot/pull/1528)）。
- 同一 DSH 地址下打开更多 DeepSeekBot 标签页（直至浏览器对 DSH 自身连接的上限）也能保持响应：Window Companion 订阅同样改走 DSH 的共用实时连接（[#1501](https://github.com/BotHarness/DeepSeekBot/issues/1501)）。
- 同一 DSH 地址下的两个 DeepSeekBot 浏览器标签页现在都能加载并保持响应：Channel、通讯录与 Activity 更新改走 DSH 的共用实时连接，不再各占一条浏览器连接。第三个标签页仍可能让全部页面停止响应，需待 Window Companion 流一并迁移（[#1490](https://github.com/BotHarness/DeepSeekBot/issues/1490)）。
- 私聊回合被打断（例如 Host 重启）后，Bot 下一次从别的 Channel 被唤醒时，不再把那条私聊的回答发到当前 Channel；该请求留在原私聊里。被 Host 停止打断、且 Bot 还没做任何操作的私聊，现在会在 Host 启动时自动重跑；回合自身失败的仍需手动重试（[#1520](https://github.com/BotHarness/DeepSeekBot/issues/1520)）。
- 在窄窗口或移动端，Channel 列表行里的活动点阵现在紧贴在消息时间左侧，不再浮在行中间（[#1513](https://github.com/BotHarness/DeepSeekBot/pull/1513)）。
- 主会话处理完已完成的任务汇报后，Bot 头像上的中性标记会自动消失；汇报本身仍列在收件箱里（[#1489](https://github.com/BotHarness/DeepSeekBot/pull/1489)）。
- Bot 空闲时，输入框上方的状态行不再因为收件箱里还有一条已完成的任务汇报而一直显示；这条汇报仍在头像和收件箱里以中性标记提示（[#1489](https://github.com/BotHarness/DeepSeekBot/pull/1489)）。
- 回合结束后 DSH 又补写 Session 事件（例如 `/compact` 的检查点）时，Bot 不再一直显示「正在思考」（[#1489](https://github.com/BotHarness/DeepSeekBot/pull/1489)）。
- Bot mode Web 在每个页面内共用选中 Channel、Roster 与 Activity SSE，让同一 HTTP/1 Host 的两个页面仍可完成普通 API 请求。断线重连期间，新 Activity 消费者保留过期状态与 HTTP 恢复；撤销基线及各消费者的独立清理保持有效（[#1451](https://github.com/BotHarness/DeepSeekBot/issues/1451)）。
- QQ 应用在 Host 重启时延迟就绪后，已有群 Channel 同步会沿用有界重试恢复，首条新提及不再只进入 Inbox（[#1156](https://github.com/BotHarness/DeepSeekBot/issues/1156)）。
- 修复全量接收事件中明确 @ 当前 QQ Bot 的 checked 收件路径，仍排除普通消息与机器人发送者；候选 Provider 保留当前 Lark 配对能力，不宣称自身 Echo 已验收（[#1156](https://github.com/BotHarness/DeepSeekBot/issues/1156)）。
- Bot 忙碌时连续发送的多条私聊消息，在已经一起送入当前回合之后，不再为每一条各自再跑一个回合（[#1481](https://github.com/BotHarness/DeepSeekBot/issues/1481)）。
- 明确 Orchestrator 的回答（包括简短确认和图片描述）应通过 Channel 回复工具送达，而非仅输出到私有 Session；保留主动沉默与外部消息回复路由（[#1449](https://github.com/BotHarness/DeepSeekBot/issues/1449)）。
- 私密输入的公开 Session 证据保留 RC1 原生拒绝及不可用审批结果，同时排除决定理由和未知值（[#1386](https://github.com/BotHarness/DeepSeekBot/issues/1386)）。
- 可复用 Lark QA App 配置向导改为显示链接供手动打开，并缓存默认值、避免终端子进程、逐阶段原子保存且保留其他 App 配置，减少 Windows 输入停顿（[#1385](https://github.com/BotHarness/DeepSeekBot/issues/1385)）。
- Lark 工具审批卡片通过合格 Provider 的共享更新显示最终执行或拒绝状态，避免继续显示旧审批按钮（[#1406](https://github.com/BotHarness/DeepSeekBot/issues/1406)）。
- 聊天气泡使用一致的内边距；私密输入、提问、审批、工作区授权与失败修复卡的操作区上方间距与底部内边距对齐（[#1382](https://github.com/BotHarness/DeepSeekBot/issues/1382)）。
- 窗口伙伴按每个 Bot 独立错开眨眼时点与空闲间隔，外形相同的伙伴也不再同步眨眼（[#1367](https://github.com/BotHarness/DeepSeekBot/issues/1367)）。
- 窗口伙伴说话时全张嘴改为更平的开口，保留半张嘴、原有表情、头像和说话节奏（[#1241](https://github.com/BotHarness/DeepSeekBot/issues/1241)）。
- 窗口伙伴在拖拽、键盘移动与减少动效下松手时，同步更新人物和气泡来源锚点，无需等待下一动画帧（[#1248](https://github.com/BotHarness/DeepSeekBot/issues/1248)）。
- 用键盘阅读窗口伙伴气泡或调整窗口尺寸时，不再滚动外层舞台、让人物悬在底部上方；气泡内部仍可滚动（[#1173](https://github.com/BotHarness/DeepSeekBot/issues/1173)）。
- 窗口伙伴快速甩到可见内容区外后仍会继续下落，绘制帧延迟也不再让重力变慢而看似悬空。松手会立即结束拖拽，迟到的鼠标移动不会把人物重新抓住，同时仍避免松手误开私聊。可见性检测改为跟随固定显示区域，页面隐藏或整个区域离屏时仍暂停动画（[#1173](https://github.com/BotHarness/DeepSeekBot/issues/1173)）。
- 通过 Channel ID 打开 Bot 私聊（包括首次进入 Bot 模式）时，现在显示对应 PersonaBot 的侧栏，并与 Bot 导航共享收起与展开偏好；旧对话元数据不会再导致侧栏显示其他 Channel 的条目（[#1361](https://github.com/BotHarness/DeepSeekBot/issues/1361)）。
- 点击教程遮罩会进入下一步，不再退出引导；最后一步执行完成按钮的动作。底部的跳过保留为文字，上一步、下一步和完成改用带无障碍名称的图标，按钮和进度不再挤压换行（[#1356](https://github.com/BotHarness/DeepSeekBot/issues/1356)）。
- Profile 的 Token 用量卡片将 Provider 未上报部分用量的说明收进标题旁的信息图标，悬停、键盘聚焦或点击时才显示，不再占用卡片正文空间（[#1355](https://github.com/BotHarness/DeepSeekBot/issues/1355)）。
- CLI 密钥编辑验证磁盘上的真实 YAML，失败恢复原文件；支持空的内联 refs 和多行值，携带密钥值的参数不会在错误中回显（[#1347](https://github.com/BotHarness/DeepSeekBot/issues/1347)）。
- App sidebar 的会话标题右侧显示最新消息时间，无消息时留空。Bot Channel 顶部 chip 不再显示 PersonaBot tags，Profile 中仍保留 tags（[#1354](https://github.com/BotHarness/DeepSeekBot/issues/1354)）。
- Bot Browser 首次后台标签可在 Chrome 启动窗口尚未就绪时打开，本地 Web 首装期间也能看到下载进度；额外的开发刷新连接现在仅在 `?botharness-dev-reload=1` 时启用（[#1339](https://github.com/BotHarness/DeepSeekBot/issues/1339)）。
- PersonaBot 刚发出回复、还在收尾时，工作状态行不再以「思考中」重新出现在回复下方；只有一条新消息时，「跳到最新」提示的英文改用单数（[#1284](https://github.com/BotHarness/DeepSeekBot/issues/1284)）。
- 已静止的 Assignment 等待工具审批时释放运行名额，让其他事项继续；审批决定收到后，原调用先等待名额再继续，卡片分别显示两种等待。等待会话有独立上限，有后代的 root 保守占用名额，撤权或重启均不重放原调用（[#1037](https://github.com/BotHarness/DeepSeekBot/issues/1037)）。
- Bot 设置中，Computer 的 **Import…** 在目录没有归档时不再弹空菜单，选项为空的下拉框也不再渲染悬浮空盒，空下拉不再像坏掉的选项（[#1309](https://github.com/BotHarness/DeepSeekBot/issues/1309)）。
- 窄屏下消息气泡不再被常驻的回复和复制按钮挤占横向空间，这两个操作收进气泡的长按菜单；桌面端的悬停显示和右键菜单保持不变（[#1346](https://github.com/BotHarness/DeepSeekBot/issues/1346)）。
- Bot 提问后继续处理其他事情时留下的问题卡，在 Host 重启后仍然可以回答。卡片在原来的私聊或群组以及 Human 收件箱中保持可答，回答后 Bot 会回到当初提问的那个会话继续。以前重启后这张卡会无声失效。DSH 在两次任务之间释放 Bot 的 Agent 时，卡片同样保持可答（[#1038](https://github.com/BotHarness/DeepSeekBot/issues/1038)）。
- 侧边栏里未打开的 Channel 现在也会跟上新消息，更新预览和时间，包括你在另一个窗口发出的消息。每条新消息只更新对应那一行，不再等其他操作触发刷新（[#1530](https://github.com/BotHarness/DeepSeekBot/issues/1530)）。
- PersonaBot 现在可以在同一轮里 resolve 或 snooze 唤醒它的那条消息：`inbox_resolve` 和 `inbox_snooze` 接受回合标题里显示的 Message ID，`inbox_list` 也会列出本轮正在处理的条目。之前 Bot 找不到这些条目，导致每条消息都要多跑一轮分拣（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- Orchestrator 通过 `wait_for_assignment` 拿到 Assignment 报告后，这份报告和它的生命周期通知现在归入当前回合。Orchestrator 可以在这一轮里验收并 resolve，之后不会再多跑一轮报告回合（[#1561](https://github.com/BotHarness/DeepSeekBot/issues/1561)）。
- Bot 回复途中其 Orchestrator 会话在 DeepSeek Harness 中被归档时，只要被打断的回合还没有对外产生任何动作，Bot 会在新的 Orchestrator 会话中重新处理这条消息，而不是直接失败（[#1567](https://github.com/BotHarness/DeepSeekBot/issues/1567)）。
- 修复了在 DeepSeek Harness 中归档 Bot 的 Orchestrator 会话后 Bot 不再回复的问题；Bot 会在下一条消息时新建一个 Orchestrator 会话（[#1567](https://github.com/BotHarness/DeepSeekBot/issues/1567)）。
- 私聊 Token 用量面板中的「当前 Orchestrator 会话」现在显示 Bot 实际会恢复的会话，Orchestrator 会话被替换后不再指向已归档的旧会话。被替换的 Orchestrator 会话产生的用量仍计入 Bot 总量（[#1567](https://github.com/BotHarness/DeepSeekBot/issues/1567)）。
- Bot 换到新的 Orchestrator 会话后，BotHarness 会释放为被替换会话保留的 Agent，不再一直占着内存直到 Bot 停止（[#1567](https://github.com/BotHarness/DeepSeekBot/issues/1567)）。
- Bot 替换已归档的 Orchestrator 会话后，会话列表置顶的是 Bot 实际续用的会话；对已归档会话中提出的问题作答时会直接拒绝，不再发起一个会被 DeepSeek Harness 拒绝的回合（[#1567](https://github.com/BotHarness/DeepSeekBot/issues/1567)）。
- 会话日志停在回合中途时（例如崩溃后，或回合结束但没有写入结束事件），Bot 不会再一直显示「正在思考」或「正在工作」。只要 DeepSeek Harness 报告这个会话已经不在运行，状态就会回到空闲（[#1567](https://github.com/BotHarness/DeepSeekBot/issues/1567)）。
- 修复了 Bot 整理自己的收件箱或归档已完成的 Assignment 时弹出工具审批卡的问题，卡片未处理时发给该 Bot 的下一条消息不再被卡住（[#1575](https://github.com/BotHarness/DeepSeekBot/issues/1575)）。
- 新手引导改为介绍 Channel sidebar 的标签页，并指向 ··· 菜单里的「频道设置」；「收件箱」和「Bot 设置」两步会显示所指的按钮。「Bot 模式」一行里的上手进度环也和收件箱、设置按钮一样，改为鼠标悬停时才显示（[#1584](https://github.com/BotHarness/DeepSeekBot/pull/1584)）。
- Discord 应用绑定和空会话提示现在说明服务器频道、公开帖子里的 @ 消息，不再承诺尚未支持的私聊，并记录安装包真实绑定及回复验收（[#1123](https://github.com/BotHarness/DeepSeekBot/issues/1123)，[验收记录](../docs/evidence/issue-1123/discord-package-qualification.md)）。
- 修复了开启危险完全访问的 PersonaBot 无法使用 Bot 浏览器和 Computer 的问题。完全访问会关闭审批卡片，而这两个工具仍在等待审批，所以每次调用都被拒绝。现在拥有完全访问的会话会直接获得这项授权，不再弹卡片；用你的密钥运行程序（`secret_cli`、`secret_mcp_connect`）也不再每次询问。完全访问即不弹任何审批卡片，Bot 仍可以向你提问或请你输入密钥。默认模式的 Bot 仍然会看到审批卡片（[#1622](https://github.com/BotHarness/DeepSeekBot/issues/1622)）。
- 侧边栏 Bot 模式行里的 Human 收件箱按钮现在和教程进度环、设置齿轮排在同一组，不再带描边。以前它浮在这一行上方，会挡住教程进度环，鼠标移上去时齿轮也会消失（[#1630](https://github.com/BotHarness/DeepSeekBot/pull/1630)）。
- DSH 插件页不再把 Browser、Computer 和 Core 列成可以单独开启的 Bundle。它们本来就随 DeepSeekBot 运行，以前开启后会多出一份默认配置的副本：Browser 丢掉 headless 设置，在没有显示器的服务器上启动失败；Core 也被声明了两次。已经开启过的 Profile 不受影响，多出来的条目在启动时会被跳过（[#1633](https://github.com/BotHarness/DeepSeekBot/issues/1633)）。
- 修复了桌面端聊天顶部资料弹窗中横幅没有铺满卡片右侧，以及新手引导欢迎信里 Bot 名字压在横幅上、4:1 横幅裁掉 3:1 上传图上下边的问题（[#1634](https://github.com/BotHarness/DeepSeekBot/pull/1634)）。
- Bot 浏览器因系统拦截 Chrome 沙箱而无法启动时，面板不再让你去打开 headless：它本来就是开着的，打开也没用。在 Linux 上，面板现在会说明常见原因：Ubuntu 23.10 起 AppArmor 限制了用户命名空间。“详情”里附有一份 AppArmor 配置，只为 Bot 浏览器自带的 Chrome 放开这项限制（[#1635](https://github.com/BotHarness/DeepSeekBot/pull/1635)）。
- 在中文或“。”等标点后面直接输入 @ 现在会弹出 Bot 列表，一条消息里可以连续 @ 多个 Bot，不用先打空格（[#1637](https://github.com/BotHarness/DeepSeekBot/pull/1637)）。
- Bot 一次问超过 3 个问题，或问题说明很长时，现在也会在 Channel 和窗口伙伴里显示为提问卡，不再只出现在 DSH 自己的提问界面，回答时不用退出 Bot 模式（[#1641](https://github.com/BotHarness/DeepSeekBot/pull/1641)）。
- 参数超过 16KB 的工具调用现在会出审批卡，不再被直接拒绝；提问卡里手写的回答也不再限制在 2000 字以内。Bot 模式的卡片现在和 DSH 本身接受的内容一致（[#1648](https://github.com/BotHarness/DeepSeekBot/pull/1648)）。

### Documentation

- 补充经 2 核 4GB 实机验证的源码部署教程，覆盖严格 SSH、CLI 安装、tailnet HTTPS、Host 重启前后的真实 QQ 群回复，遮盖个人身份的原群 A/B 截图，以及附双语字幕的原生绑定实录；完整教程成片仍待完成（[#1438](https://github.com/BotHarness/DeepSeekBot/issues/1438)，[教程](docs/vps-qq-tutorial.md)，[Profile 安装](docs/agents/source-profile-install.md)）。
- npm 包页面写明 DeepSeekBot（DSB），IM 身份加入 QQ，注明与 DS Bot（`ds-bot`）不是同一项目，并链接到 deepseekbot.app（[#1548](https://github.com/BotHarness/DeepSeekBot/pull/1548)）。
- 中英文 README 精简为面向用户的结构：宣传片和像素头像放在前面，安装和 Bot 市场链接到官网，能力集中在一张表里（含 Slack、Discord、飞书 / Lark、QQ、微信以及电脑与浏览器操作），并新增一节对比 DeepSeekBot（简称 DSB）与另一个独立项目 DS Bot（npm `ds-bot`）（[#1516](https://github.com/BotHarness/DeepSeekBot/pull/1516)）。
- 更新中英文 GitHub README，补齐已发布的 1.2.0 和 1.2.1 亮点、安装兼容说明与当前应用绑定入口，移除过时的未发布预告（[#1464](https://github.com/BotHarness/DeepSeekBot/issues/1464)）。
- 公开安装入口使用经过验证的稳定版精确包版本，增加双语 README/教程同步检查和新版本冷却期恢复说明，不再暗示裸包名或 `@latest` 总会安装最新版本（[#1456](https://github.com/BotHarness/DeepSeekBot/issues/1456)）。
- DeepSeekBot 的 GitHub Release 公告顶部提供按版本区分的官网与中英文安装入口；短链保留 GitHub 来源、Release 版本与入口归因，不改变统计授权行为（[#1445](https://github.com/BotHarness/DeepSeekBot/issues/1445)）。
- 新增隔离 Linux 私密输入复验指南，说明 tailnet Web 访问、IM 接收器独占交接、跨平台路径元数据和非 root 工作区的明确文件权限（[#1386](https://github.com/BotHarness/DeepSeekBot/issues/1386)，[指南](docs/dev/guides/private-input-linux.md)）。`ask_secret` 工具现明确提示 Web 和 Schedule 复用已配置账号时省略仅用于 IM 的来源选择字段。
- 中英文 README 新增 Product Hunt 发布徽章（[#1427](https://github.com/BotHarness/DeepSeekBot/issues/1427)）。
- 新增面向人的双语贡献指南与社区入口，区分求助、想法、案例和明确的 Issue / PR，并提供可复制的说明用 Bug 报告示例与脱敏指引；运行行为不变（[contributor guide](CONTRIBUTING.md)、[#1396](https://github.com/BotHarness/DeepSeekBot/issues/1396)、[#1403](https://github.com/BotHarness/DeepSeekBot/issues/1403)）。
- 双语 README 明确 DeepSeekBot 的项目身份、官网与安装入口及其与 DS Bot 的区别，并区分正式 npm 与当前源码的 Browser / Computer 能力范围（[#1399](https://github.com/BotHarness/DeepSeekBot/issues/1399)）。
- 记录了设计：PersonaBot 的记忆 commit 和它通过 BotHarness 工具做的事，将以频道事件行的形式留在引起它的对话里，并作为可搜索、不会叫醒 Bot 的 Bot Inbox 历史保存；运行时行为暂未改变（[ADR-0154](docs/decisions/memory.md#adr-0154)，[#1272](https://github.com/BotHarness/DeepSeekBot/issues/1272)）。
- 记录五个窗口伙伴的前台帧耗时、真实消息并发、消息流恢复与 Client 重载测量、十次钉选循环后的堆内存观察、相同头像版本和 Profile 的走动试测及独立的主渲染线程阶段观察、明确标注中断的当前版本对照、独立的 Windows GPU 进程计数，以及真实浏览器进程重启验证，附可复现流程、已确认的限定范围性能预算及尚未完成的验收项；目前没有已确认的 SVG 独立 GPU 归因，整体性能尚未验收通过（[报告](docs/research/2026-10-09-window-companion-performance.md)、[#1167](https://github.com/BotHarness/DeepSeekBot/issues/1167)）。

## [1.2.1] - 2026-10-12

修复兼容的 DSH 0.1.7 和 0.2 Host 上的插件安装限制，并加入更清晰的群身份和附件卡片；不包含尚未完成的 1.3 数据迁移。

### Added

- 未设置自定义头像的群，在侧栏、折叠栏和置顶网格中显示最多四个成员的静态头像 ([#1270](https://github.com/BotHarness/DeepSeekBot/issues/1270))。

### Changed

- 音频和文件附件采用紧凑的统一卡片布局，提供内联音频控件和直接下载文件的操作 ([#1290](https://github.com/BotHarness/DeepSeekBot/issues/1290))。
- 自己发送的消息头将名称放在右侧，时间放在名称左侧 ([#1298](https://github.com/BotHarness/DeepSeekBot/issues/1298))。
- 群 Channel 消息区的 Header 与侧栏使用相同头像，不再显示单个 Bot 的窗口伙伴 Pin 按钮；Bot 私聊的小人 Pin 和 Channel 置顶保持可用 ([#1439](https://github.com/BotHarness/DeepSeekBot/issues/1439))。

### Fixed

- Core 和随产品更新的 IM Provider 改用最低 DSH 版本 `>=0.1.7-0`（含预览版），不再锁定精确版本或设置未来版本上限。可重复运行的实包安装矩阵检查 0.1.7-alpha.1 至 0.2.1-alpha.2 的已发布 DSH 版本，无需兼容豁免；声明允许未来版本安装，但不代表已验证其运行兼容性 ([#1425](https://github.com/BotHarness/DeepSeekBot/issues/1425))。

## [1.2.0] - 2026-10-08

Bot 可以作为像素窗口伙伴固定在窗口里播放回复；绑定一个应用即可在飞书、Slack、Discord 和微信收发消息；群 Channel 可以连接外部会话；Bot 可以导出为 zip 并在别处导入；Bot 资料页新增横幅、标签和简介，设置项移到 Channel 侧栏；Bot 市场改为资料卡；Bot 模式可以帮你安装 Git；首次进入 Bot 模式会带你完成一次真实对话。

### Breaking Changes

- 环境恢复新增 Schema Generation 72；升级后应向前修复。恢复环境保留身份和历史，但需要明确授权目标本地模型并激活新会话；旧 Session 和 Outbox 工作不会重放（[#886](https://github.com/BotHarness/DeepSeekBot/issues/886), [guide](docs/settings.md#complete-environment-backup-and-restore)）。

- 内容清除新增 Profile schema Generation 70 与必须保留的独立 Purge Ledger；恢复运行数据库快照时须保留该账本，升级后应向前修复。v2 检查点包含托管文件选择器并兼容导入 v1 纯文本检查点；回退代码或运行数据库不能撤销已接受的清除事实（[#897](https://github.com/BotHarness/DeepSeekBot/issues/897)）。
- Bot 引导增加 Profile schema Generation 71。升级前请备份；升级后的 Profile 需使用兼容版本，或从升级前备份恢复（[#1175](https://github.com/BotHarness/DeepSeekBot/issues/1175)）。
- PersonaBot 删除引入 Profile schema Generation 66；升级前应备份，回退应向前修复而非仅回退代码。直接调用 Registry `remove`／`purge` 现会拒绝，需使用经确认的删除 owner，保留身份与用量历史（[#896](https://github.com/BotHarness/BotHarness/issues/896)）。

### Added

- 欢迎消息仅在原生搜索凭据和 Bot 的搜索工具已配置时提供带来源的今日 AI 新闻，否则显示通用工作规划示例；新闻请求明确要求如实说明搜索失败（[#1174](https://github.com/BotHarness/DeepSeekBot/issues/1174)）。

- 像素头像可以选择哥布林：尖耳朵穿出头发、带小獠牙、配建议的绿色肤色；左右侧发可以分别选择样式和颜色。哥布林在 Window Companion 中同样支持转头和说话嘴型，随机也会覆盖两个物种，已有头像渲染不变（[#1210](https://github.com/BotHarness/DeepSeekBot/issues/1210)、[ADR-0148](docs/decisions/bots.md#adr-0148)）。

- 欢迎消息提供每天 21:00 的晚间问候示例，选择前显示浏览器时区与当前私聊；无法识别时区时先询问，既有模型配置流程保留完整请求并等待明确发送（[#1228](https://github.com/BotHarness/DeepSeekBot/issues/1228)）。

- Bot 市场现在会显示每个 Bot 的资料横幅：列表每一行有缩略图，详情页顶部是完整横幅；没有横幅的 Bot 显示中性占位。市场 Worker 从 `.botharness/bot.json` 读取 `banner`：像素场景在本地绘制，上传的图片按收录时的提交从仓库加载（[#1093](https://github.com/BotHarness/BotHarness/issues/1093)）。

- 欢迎消息的十分钟提醒会展示浏览器时区，明确只提醒一次并发回当前私聊；主程序计算相对提醒时间，避免向下取整导致提前，Bot 获得简洁的一次性任务与明确投递位置指引（[#1208](https://github.com/BotHarness/DeepSeekBot/issues/1208)）。

- 每个 Bot 的资料页和资料小窗顶部都有了横幅。新建的 Bot 会按名字挑一张像素场景，改名不会变；已有的 Bot 在下次启动时补上一张。点 **更换横幅** 可以从十个场景里挑、换一张、上传图片并裁成 3:1，或恢复生成的场景。`.botharness/bot.json` 记录横幅，`.botharness/banner.png` 总会写入，Bot Zip 导出、导入和从 Git 导入都会保留它（[#1092](https://github.com/BotHarness/BotHarness/issues/1092)）。

- 完成首次真实 Bot 对话后，欢迎消息提供可选的「绑定应用」入口，复用既有平台选择和官网教程；选择「暂时不绑定」保留完成状态，绑定结果与接收状态以真实记录为准（[#1203](https://github.com/BotHarness/DeepSeekBot/issues/1203)）。

- Bot 模式首次真实回复后，欢迎消息提供可选的记忆体验：查看现有记忆文件与实际变更，或将自由填写的偏好作为普通私聊请求发送；跳过不打扰，也不会把初始模板或回复当作保存成功的证据（[#1200](https://github.com/BotHarness/DeepSeekBot/issues/1200)）。

- Bot 设置可导出、检查一个完整且已验证的 `.botharness-backup`，包含自定义及已删除身份保留的 Memory、当前附件、模型模板与独立计划，以及真实清除检查点；安装包提供的本地命令仅恢复至新的停止环境（[#886](https://github.com/BotHarness/DeepSeekBot/issues/886), [guide](docs/settings.md#complete-environment-backup-and-restore)）。

- 窗口伙伴气泡随像素半身的头部倾斜、拉伸与移动定位；卡片因避让或视口限位偏移时保留来源连线，文字保持直立；窗口缩小时人物与连线锚点同步限位，图片与不支持的形象使用可见盒子顶部锚点（[#1177](https://github.com/BotHarness/DeepSeekBot/issues/1177)）。

- 微信身份启停与原生输入状态可分别继承全局默认值或保留 Bot 自定义；升级保留现有选择，界面不显示未支持的群聊／Thread 设置（[#912](https://github.com/BotHarness/BotHarness/issues/912)，[指南](docs/wechat-connection.md)）。

- 隔离 AX 启动向 coding agent 提供有界、白名单化的真实 Client 启动／运行证据和明确 shell 就绪状态，跨文档重试保留首次失败（[#1184](https://github.com/BotHarness/DeepSeekBot/issues/1184), [guide](docs/dev/guides/client-startup-diagnostics.md)）。

- 已结束群聊可查看保留历史，并单独预览、确认 Source Event 内容清除，确认前展示全部共享位置、收件记录、托管文件与依赖效果。独占的当前／旧版附件会清理，共享文件保留，中断清理重启后继续，已发出回复保留真实结果；恢复检查点和异步清除屏障为后续 Profile 备份提供合同（[#897](https://github.com/BotHarness/DeepSeekBot/issues/897)，[验收指南](docs/agents/qa-channel-purge.md)）。
- 首次进入 Bot 模式会准备一个 DeepSeek Bot、真实私聊，以及能力介绍、新闻和定时请求的欢迎选项；模型保存与问题发送分步进行，保留未发出的请求，支持 Profile 默认模型与 Bot 继承，只有收到真实回复才算完成；欢迎消息收紧间距，底部创建入口使用独立的主题强调色按钮，提问默认隐藏 Session 来源与短标题，仅开发者模式展示，其他回答使用紧凑输入提示，切换偏好保留答案；欢迎与提问选项复用首尾圆角相连的侧栏卡片，使用独立背景、直接单选和复选框多选，引导与全局模型设置复用 Bot 编辑器的模型和推理强度控件。教程进度可跨重启恢复，安全的手动重试沿用原 Human 消息（[#1175](https://github.com/BotHarness/DeepSeekBot/issues/1175)，[ADR-0147](docs/decisions/onboarding.md#adr-0147)）。

- 钉选的窗口伙伴在审批之外显示正式待答问题，可通过相连选项列表、复选框多选或紧凑输入直接回答，无需切换聊天；草稿不受新消息及开发者模式切换影响，只有既有提问拥有者可接受回答并恢复原本等待的 Session（[#1179](https://github.com/BotHarness/DeepSeekBot/issues/1179)）。

- 已钉选的窗口伙伴常驻显示工具审批请求，Human 无需打开 Bot 私聊即可处理，沿用既有审批拥有者、规则确认、断线状态校验与请求延迟移除后的键盘焦点恢复（[#1178](https://github.com/BotHarness/DeepSeekBot/issues/1178)）。
- 支持的像素窗口伙伴会随着已提交消息逐字呈现而开合嘴，在标点处闭嘴，播放结束、取消或切到后台后恢复保存的表情；名册头像与图片降级保留原有形象（[#1143](https://github.com/BotHarness/DeepSeekBot/issues/1143)）。

- 窗口伙伴独立于 Bot 模式跟随归档和删除，保留图片及未知版本快照回退，并支持键盘阅读与操作；键盘菜单在定位完成后接收焦点，关闭时将焦点交还原控件；动态效果偏好变化立即归位，离屏呈现和旧动画停止，不重播旧消息 ([#1142](https://github.com/BotHarness/DeepSeekBot/issues/1142)).

- 窗口伙伴在同一 Host 的短暂断线后，有界恢复尚未播放且仍符合范围的回复，暂时关闭的消息流会重试，保留阅读进度；页面隐藏时暂停呈现。重新开启来源只播放后续消息，首次钉选及 Client／Host 重启不重播历史（[#1141](https://github.com/BotHarness/DeepSeekBot/issues/1141)）。

- 窗口伙伴可以独立开启群聊消息，按每个 Bot 选择仅自己的私聊、共同会话或该 Bot 的全部会话；Bot–Bot 私聊标明双方参与者，所有气泡标明原 Channel 并遵守其现有读取权限。切换来源或范围只移除不再符合条件的卡片，保留仍可见的阅读和排队消息，新开启来源只播放后续已提交的 Bot 正文，不改变已读位置（[#1140](https://github.com/BotHarness/DeepSeekBot/issues/1140)）。

- Human 可从 Profile 删除 PersonaBot，默认保留记忆，明确选择清除已验证独占的仓库，并打开 Host 上的记忆文件夹、检查或重试未完成的清理；删除保留历史并永久关闭原身份的运行入口（[#896](https://github.com/BotHarness/BotHarness/issues/896)）。

- 飞书、Slack 和 Discord 的群现在显示真实群名，不再显示 ID：外部身份、接入的外部会话、频道里的消息和 Bot 读到的内容都改为群名，Bot 仍会同时看到 ID。Discord 群显示为「服务器 #频道」。飞书发送者名字查询放宽了超时，并按应用缓存；查询失败时退回显示 ID。已有条目会在下一条消息到达时更新名字（[#1151](https://github.com/BotHarness/BotHarness/issues/1151)，[外部连接器教程](docs/channel-sidebar/external-connectors.md)）。
- 群频道可以接入外部会话：在群频道侧栏的「外部连接器」中点 **接入外部会话**，选一个已绑定的应用和它已知的一个群，之后这个群里的每条消息都会出现在频道里。成员 Bot 默认只把这些消息当作上下文，只有被 @ 时才会被唤醒；接入的唤醒设置可以改成攒够条数后唤醒或每条立即唤醒，成员在频道里单独设置的唤醒策略仍然优先。每一行显示状态和最后一条消息的时间，可以用开关暂停，**删除** 后不再接收新消息，已接入的消息保留（[#1145](https://github.com/BotHarness/BotHarness/issues/1145)，[ADR-0143](docs/decisions/im-providers.md#adr-0143)，[外部连接器教程](docs/channel-sidebar/external-connectors.md)）。
- 私聊已绑定的 Slack 应用，消息现在会进入 Bot 收件箱，Bot 直接在私聊里回复，不开 thread；Discord 应用也重新出现在 **绑定应用** 里。开发用的 IM Provider 换到新的 dsh-im 版本，包含 Slack 私聊接收、Discord checked 发送，以及 Slack/Discord 回复里的 checked @（[#1125](https://github.com/BotHarness/BotHarness/issues/1125)、[外部身份指南](docs/channel-sidebar/external-identities.md)）。

- 从侧栏菜单或 Channel 顶部各 Bot 的独立按钮可钉选多个透明像素窗口伙伴，各自保留真实 Activity、新 Human–Bot 私聊气泡、拖拽物理效果、阅读列表和走动偏好；Profile 共用设置控制层叠层数与有界卡片容量，重启恢复偏好且不重播旧消息。减少动效时关闭下落和姿态效果，暂停只停止走动，不暂停 Bot 执行（[#1138](https://github.com/BotHarness/DeepSeekBot/issues/1138)、[#1139](https://github.com/BotHarness/DeepSeekBot/issues/1139)）。

- 一个 Bot 可以绑定同一平台的多个应用，例如两个飞书应用：每个应用的私聊和 @ 都进入同一个收件箱，并通过收到消息的应用回复。**绑定应用** 列出所有已连接的应用，已被 Bot 使用的应用置灰并注明是哪个 Bot；外部身份按平台列出这个 Bot 的应用。Bot 在同一个群里有两个应用时，转发来源的回复会明确拒绝（[#1110](https://github.com/BotHarness/BotHarness/issues/1110)，[外部身份教程](docs/channel-sidebar/external-identities.md)）。

- **编辑外部身份** 里的会话列表现在可以管理：会话分为 **等待处理**、**活跃**、**已静音**、**已屏蔽**。**静音** 后消息照常进入收件箱但不唤醒 Bot，**规则** 单独调整一个群的收件和唤醒，**屏蔽**（需确认）会取消未发出的回复，重启、解绑再绑定后依然有效；**再次允许** 从下一条消息重新开始，不补收。新增 **新会话** 设置，可选 **自动接收** 或 **先问我**；等待中的会话只记录名称和次数，不保存消息内容。每个应用每小时最多自动加入 20 个新会话、最多 500 个活跃会话，超出时进入等待并显示原因（[#1109](https://github.com/BotHarness/BotHarness/issues/1109)，[外部身份教程](docs/channel-sidebar/external-identities.md)）。

- Slack、Discord 和个人微信也能一步绑定：**绑定应用** 后，私聊 Slack 或 Discord 应用、或在频道里 @ 它，消息直接进入 Bot 收件箱并在原话题回复；个人微信只接收扫码者本人的私聊，其他联系人和群不会进入。绑定弹窗对所有平台显示真实接收状态，已记下的群会话跟随平台全局默认的群收件和唤醒设置（[#1112](https://github.com/BotHarness/BotHarness/issues/1112)，[外部身份教程](docs/channel-sidebar/external-identities.md)）。

- 绑定飞书应用就能收发：外部身份里的 **绑定身份** 改为 **绑定应用**，绑定后私聊这个应用、或在群里 @ 它，消息直接进入这个 Bot 的收件箱，Bot 在原会话回复，不需要保存投递目标、授权会话或打开收件开关。第一条消息会自动记下会话，应用行显示会话数，点开可查看只读会话列表；绑定后弹窗显示真实的接收状态。`/pair` 仍由配对处理，已有授权的行为不变，所有已绑定应用升级后都默认自动接收新会话（[#1108](https://github.com/BotHarness/BotHarness/issues/1108)，[ADR-0142](docs/decisions/im-providers.md#adr-0142)，[外部身份教程](docs/channel-sidebar/external-identities.md)）。

- 经 Web 审核的 Lark 用户可按名称选择管理私聊，接收工具审批并点击「允许一次／拒绝」；回调复核实际点击者和准确的原生调用，Profile 分开展示通知投递、决定接受及原生执行结果。确定未发送的重试有上限，未知投递及重启后的旧卡片不能授权执行（[#1029](https://github.com/BotHarness/BotHarness/issues/1029)、[ADR-0141](docs/decisions/im-providers.md#adr-0141)）。

- AX 隔离 Profile 可在一次隐藏输入设置后复用本机 OpenCode Go 凭证和内置默认模型，保留各 Profile 的独立配置；经核验的 DSH 0.2.0 RC1 适配器补齐真实 Go 回复要求的实际 Session 请求头（[#1079](https://github.com/BotHarness/BotHarness/issues/1079), [指南](docs/agents/ax-model.md)）。
- 新增微信原生输入状态源码预览候选，随已授权扫码者私聊的实际处理启动，有界续期并在处理结束或授权失效时清理，身份设置可单独关闭；原生客户端显示和打包产品验证仍由 [#911](https://github.com/BotHarness/BotHarness/issues/911) 跟踪（[指南](docs/wechat-connection.md)、[ADR-0145](docs/decisions/im-providers.md#adr-0145)）。

- 个人微信已授权扫码者私聊支持受控主动文字报告，复用纯外部 Outbox、发送前授权检查及私有上下文缺失的恢复提示；Profile 可显式投递，客户端确认和实际返回的原生服务器消息 ID 分开记录，不宣称送达或已读回执（[#910](https://github.com/BotHarness/BotHarness/issues/910)，[指南](docs/wechat-connection.md)）。

- 个人微信扫码者私聊支持频道连接器，可明确投递到本地 DM／群聊或仅进入 Bot Inbox；多个目标引用同一 Source Event，各成员独立设置唤醒。共享阅读者对外回复仍需自己的身份和授权，不代表支持原生微信群或话题（[#909](https://github.com/BotHarness/BotHarness/issues/909)）。

- 新增候选 Lark 图片预览，在原 Channel 气泡保留原生图文顺序，按可见区域加载、点击放大并复查当前 Channel／来源授权，图片接收开关贯通到账号接收器；停止接收保留已取得图片，解绑／撤销则拒绝受影响路径（[#1021](https://github.com/BotHarness/BotHarness/issues/1021), [教程](docs/lark-connection.md)）。
- PersonaBot 可读取微信原生引用正文，或从当前授权私聊的本地保留记录解析缺失引用；来源详情区分原生、本地解析与不可用，本地上下文支持有界 cursor 续页，不宣称微信远端历史能力（[#908](https://github.com/BotHarness/BotHarness/issues/908)，[指南](docs/wechat-connection.md)）。
- 新增 Lark 私聊 `/pair` 申请、认证 Web 审核、显式选择当前 Bot 的能力及重启后保留的撤销记录；配对消息不进入 Bot Inbox 或 Memory，IM 决策控件由后续切片接入（[#1027](https://github.com/BotHarness/BotHarness/issues/1027)、[guide](docs/lark-connection.md)、[ADR-0136](docs/decisions/im-providers.md#adr-0136)）。
- 新增个人微信受控视频链路，可按需播放／下载来源视频，并用 Bot 自己的身份发送原生视频回复，保留私密路由与当前授权；浏览器播放和工具读取不代表模型已理解视频（[#907](https://github.com/BotHarness/BotHarness/issues/907)，[指南](docs/wechat-connection.md)）。
- 微信原生语音可下载原文件，支持的 SILK 音频可显式准备播放或保存独立 WAV 工作副本；解码有大小、时间限制并校验当前来源授权，语音识别和原生语音回复仍是独立能力（[#906](https://github.com/BotHarness/BotHarness/issues/906)、[指南](docs/wechat-connection.md)）。
- Discord 支持独立的外部平台默认设置，涵盖群收件、普通消息唤醒阈值与继承身份的启停。Profile 自定义选项保持独立，恢复继承使用当前 Discord 默认值；升级保留已有 Lark/Slack 历史和覆盖项（[#1016](https://github.com/BotHarness/BotHarness/issues/1016)）。
- Bot 现在可以打包成 zip 交给别人。「创建 PersonaBot」变成二级菜单：「从零创建」「从 GitHub 导入」「从 zip 导入」。Bot 资料页新增「分享与导出」，先提醒检查密码和个人信息，再把 Bot 的 Memory 文件（包括还没提交的修改）连同 `.botharness/bot.json` 和头像打包下载；Git 历史、会话、IM 绑定和凭证都不会放进去。从 zip 导入会先显示第三方内容提示，然后创建一个新的 Bot，只有一个初始提交，名称、岗位和头像来自 zip；不安全的路径、损坏的文件和超过 100 MB 的 zip 会被拒绝，不留下任何半成品（[#1062](https://github.com/BotHarness/BotHarness/issues/1062)，[ADR-0135](docs/decisions/bots.md#adr-0135)）。
- 导出 zip 时可以选择文件：导出窗口列出 Bot 的全部 Memory 文件和文件夹，默认全选，可展开、折叠、全选或全不选，取消勾选的文件不会进入 zip；`.botharness/bot.json` 和头像始终包含（[#1063](https://github.com/BotHarness/BotHarness/issues/1063)）。
- 导出 zip 时可以勾选「包含 Git 历史」，带上所有分支、标签和提交记录；只有全选文件时才可用。导入这样的 zip 会保留这些分支、标签和历史并切到导出时的分支，不带远程地址和原机器的 Git 配置（[#1064](https://github.com/BotHarness/BotHarness/issues/1064)）。
- 新增[导出与导入 Bot](docs/bot-zip.md)教程：zip 里有什么、导出时选择文件和 Git 历史、从 zip 导入，以及分享前和导入前的安全提醒；「分享 Bot」和「记忆文件」教程链接到它（[#1065](https://github.com/BotHarness/BotHarness/issues/1065)）。
- Bot 模式会在创建 Bot 之前检查 Host 上的 Git。没有 Git、Git 无法运行（例如 macOS 未安装命令行工具时的占位程序）或版本低于 2.28 时，名册顶部会说明原因并链接到安装教程新增的 [Git 一节](docs/installation.md#git)，在「重新检测」找到可用的 Git 之前禁用创建和导入 Bot；创建时仍遇到不可用的 Git，会报告为缺少 Git，而不是笼统的记忆错误（[#1096](https://github.com/BotHarness/BotHarness/issues/1096)，[ADR-0140](docs/decisions/memory.md#adr-0140)）。
- Bot 模式现在可以帮你安装 Git：Host 上的 Git 不可用时，点 **安装 Git** 会把固定版本的便携版 Git 下载到 DeepSeek Harness 数据目录（先从 `media.botharness.ai`，失败再从 GitHub），校验 SHA-256 后立即启用，不用重启，也不需要管理员权限；Orchestrator 的 Shell 也会用同一个 Git。每次启动时仍优先使用可用的系统 Git（[#1097](https://github.com/BotHarness/BotHarness/issues/1097)，[Git 一节](docs/installation.md#git)）。
- 从 SSH 地址导入 Bot 现在会自动改用 HTTPS：克隆 `git@host:owner/repo` 或 `ssh://git@host/owner/repo` 失败时，Host 会用对应的 HTTPS 地址重试一次并告诉你已经切换，之后这个 Bot 通过 HTTPS 同步；HTTPS 也失败时显示原来的 SSH 错误。DeepSeekBot 设置新增 **Git** 一行，显示正在使用的 Git 版本以及是系统 Git 还是托管 Git（[#1098](https://github.com/BotHarness/BotHarness/issues/1098)，[Git 一节](docs/installation.md#git)）。

- Lark 反馈候选通过可选 checked Provider，在 Inbox 持久接收后显示原生 `GLANCE`、对应回复获外部接受后显示 `DONE`；首条反馈等待受校验连接就绪，权限拒绝归为明确失败。有界 QA 已确认私聊及群表情、群回复状态、静音仅接收、Provider 重连、现场 Host 重启后的新回复及 Web 明暗截图；屏蔽来源精确到达及 Web 生命周期可靠性尚未通过验证（[#1040](https://github.com/BotHarness/BotHarness/issues/1040), [guide](docs/lark-connection.md#receipt-and-answer-feedback-candidate)）。

### Changed

- Bot 市场的卡片改成了资料卡的样子：资料横幅在上，Bot 头像压在横幅下沿，名称、仓库和安装按钮排在头像右侧，下面是两行简介，以及标签、星数、更新时间合成的一行。详情页顶部也用同样的横幅和头像，弹窗每行显示两张卡（[#1232](https://github.com/BotHarness/BotHarness/pull/1232)）。
- **绑定应用** 弹窗可直接打开官网的 Lark／飞书、Slack、微信连接教程和更多平台总览；移除侧栏独立的 Lark 配置引导卡片，让平台配置说明集中在官网维护 ([#822](https://github.com/BotHarness/DeepSeekBot/issues/822)).

- **新会话** 也成了平台默认设置：飞书、Slack、Discord 的全局 IM 默认设置里各有一个 **新会话** 选项（不改就是 **自动接收**），每个已绑定应用都跟随它，除非你为这个应用单独选择。已经设为 **先问我** 的应用保持不变（[#1134](https://github.com/BotHarness/BotHarness/issues/1134)，[外部身份教程](docs/channel-sidebar/external-identities.md)）。
- 「外部连接器」不再提供 **添加外部连接器** 和 **授权外部会话**（同步正在围绕“接入任意应用的会话”重新设计），只列出已有的同步，并保留 **保存发送目标（高级）** 给不能直接发往会话的应用。会话行会显示已同步到哪里，操作按钮（**静音**、**规则**、**屏蔽**）单独一行并各带说明提示。Lark 配置引导缩减为三步（连接应用、绑定、发消息验证），Lark、Slack、微信连接教程围绕 **绑定应用** 重写（[#1113](https://github.com/BotHarness/BotHarness/issues/1113)、[Lark 教程](docs/lark-connection.md)、[外部连接器说明](docs/channel-sidebar/external-connectors.md)）。

- Bot 的模型和唤醒策略从 Profile 移到私聊 Channel sidebar 的两个新分区 **模型** 与 **唤醒策略**：收起时标题右侧显示当前值，每项设置一行，点击打开弹窗修改，并可像其他分区一样排序或隐藏。模型弹窗改为 **主模型** 与 **执行模型** 两项，可输入过滤选择模型并选思考强度；不建预设也能直接保存，已有预设仍可用来填入，**另存为预设** 可把当前设置留作复用。**提醒策略** 改名为 **唤醒策略**（[#1084](https://github.com/BotHarness/BotHarness/issues/1084)，[模型教程](docs/channel-sidebar/model.md)，[唤醒策略教程](docs/channel-sidebar/wake-policy.md)）。
- Bot 的 IM 设置从 Profile 移到私聊 Channel sidebar 的两个新分区。**外部身份** 每个已绑定身份一行，显示可用状态和启用开关，下面是 **绑定身份**、Lark 配置引导、IM 管理员配对和 Lark 审批通知。**外部连接器** 每个连接器一行，显示状态和启用开关，下面是 **添加外部连接器** 和外部会话授权。点击一行打开弹窗修改，选项与原来一致。**频道连接器** 改名为 **外部连接器**。SOUL.md 和 MEMORY.md 的常驻记忆上限变成 **记忆文件** 下的一行，点击打开弹窗。迁移后的表单统一使用共享的下拉框、输入框和复选框（[#1085](https://github.com/BotHarness/BotHarness/issues/1085)，[外部身份教程](docs/channel-sidebar/external-identities.md)，[外部连接器教程](docs/channel-sidebar/external-connectors.md)）。
- 本地群的成员唤醒设置和外部连接器从群 Profile 移到群 Channel sidebar 的两个新分区 **唤醒策略** 与 **外部连接器**，位于成员和群管理之间。唤醒策略每个成员 Bot 一张卡片，显示它在这个群里的规则、与之不同的外部平台规则，为这个群单独设置时带 **频道自定义** 标记；点击卡片打开与原来相同的弹窗。外部连接器把这个群的连接器和已接入的外部会话列成卡片行，点击打开编辑弹窗。两个分区都可排序或隐藏，群 Profile 现在只显示群名、头像和消息活跃度（[#1086](https://github.com/BotHarness/BotHarness/issues/1086)，[唤醒策略教程](docs/channel-sidebar/wake-policy.md)，[外部连接器教程](docs/channel-sidebar/external-connectors.md)）。
- Bot 资料页现在只显示 Bot 是谁和它的活动。新的头部有横幅区域、头像、名称、**标签** 和 **简介**，右上角是 **分享**、**编辑资料** 和 **⋯** 菜单。**编辑资料** 可以一起修改名称、标签（最多 8 个，每个不超过 32 个字）和简介（最多 160 个字）；点头像打开头像编辑。**分享** 导出 Bot zip，侧栏里右键 Bot 也能分享；**删除 Bot** 移到了 **⋯** 菜单。岗位徽章改叫标签，描述改叫简介。`.botharness/bot.json` 写入 `tags` 和 `bio`，改简介会像改名一样同步；仍使用 `roles` 的文件和 zip 会当作标签读取，从 zip 导入时保留标签和简介。Bot 市场 API 返回 `tags` 和 `bio`，没有时使用 `roles` 和 GitHub 仓库描述（[#1087](https://github.com/BotHarness/BotHarness/issues/1087)，[分享 Bot 教程](docs/share-bot.md)，[导出与导入教程](docs/bot-zip.md)）。
- Profile 里的 **Token 用量** 卡片更短了：可在 **每日总量** 和 **按模型** 之间切换，时间范围为 7 / 30 / 90 天和全部，自定义范围在 **⋯** 菜单里。去掉了角色筛选、模型/提供商筛选、缓存占比区域和执行明细；鼠标悬停在柱子上可以看到缓存输入、非缓存输入和输出的拆分。单独的 **累计值** 卡片已移除，之前置顶它的设置会被自动忽略（[#1088](https://github.com/BotHarness/BotHarness/issues/1088)，[设置教程](docs/settings.md)）。
- Bot 资料页的事件活跃和 Memory 提交热力图现在铺满卡片宽度，最新一周在最右边，向左滚动会加载更早的周，一直到 Bot 创建那天；小窗里的热力图铺满小窗，不需要滚动。按来源分的事件列表移到了每天的悬停提示里（[#1089](https://github.com/BotHarness/BotHarness/issues/1089)）。
- 界面文案统一称呼「你」和「Bot」：中英文标签里不再出现 Human、PersonaBot、Source Event 和 Attention，清除后的占位显示「`正文已清除 · 你 · {时间}`」，连接器入口统一叫「外部连接器」。这些内部术语再次出现时会有测试失败（[#1090](https://github.com/BotHarness/BotHarness/issues/1090)）。

### Fixed

- 显式配置原生 RC2 timed 问题的 Profile 中，DM 问题卡片在前台超时后仍可回答，同一个 Bot 可以处理其他消息；稍后提交的答案在原生会话接收前显示为已提交。生产版本依赖与 RC1 阻塞式提问保持不变（[#1220](https://github.com/BotHarness/DeepSeekBot/issues/1220)）。

- Bot 引导不会再因旁观窗口退出或设置模型而暂停其他窗口的教程；完成后仍可主动重播，单独保存 Bot 模型或恢复继承后，已打开的模型卡片立即刷新（[#1175](https://github.com/BotHarness/DeepSeekBot/issues/1175)）。

- **绑定应用** 保留其他 Bot 已绑定的应用并明确标注归属，教程链接增加跳转箭头，应用标题行和各种下拉状态始终提供 **添加新应用** 入口；从 IM 设置返回后恢复弹窗并自动刷新，选择框右侧提供带提示的刷新图标以便重试（[#1176](https://github.com/BotHarness/DeepSeekBot/issues/1176)，[外部身份教程](docs/channel-sidebar/external-identities.md)）。

- npm 发布准备因工作区不干净而拒绝时，会列出具体变更路径并限制诊断输出数量，保留尚未审核的文件改动 ([#877](https://github.com/BotHarness/DeepSeekBot/issues/877)).

- 取消窗口伙伴钉选会清除其 Activity 连接异常提示；成功加载 Bot 名单后，会清理已删除 Bot 的恢复钉选，网络失败仍保留用户钉选偏好（[#1138](https://github.com/BotHarness/DeepSeekBot/issues/1138)）。

- 窗口伙伴向左右拖动时，身体按惯性落后于抓取点；落地贴住窗口内容区底边，不再保留底部间隙（[#1138](https://github.com/BotHarness/DeepSeekBot/issues/1138)）。

- Bot 读到的 IM @ 改成名字，不再是平台占位符：飞书的 `@_user_1` 和 Slack 的 `<@U…>` 以 `@名字` 交给模型（平台没给名字时用 `@ID`），每条外部消息还列出发送人和被 @ 的人及其平台 ID。Bot 在 `bridge_reply` 正文任意位置写 `<@ID>`，就能在飞书、Slack 或 Discord 上 @ 这条消息的发送人或其中被 @ 的人（Slack 和 Discord 通过 IM Provider 的 checked @ 提醒，旧版 Provider 退回 `@名字` 文字）；其他 ID 或 @ 标记按纯文本发出（[#1126](https://github.com/BotHarness/BotHarness/issues/1126)）。
- **绑定应用** 不再隐藏 IM 插件暂时不支持的应用。插件缺少受检发送能力的 Discord 应用现在会置灰显示，并注明 **需要更新 IM 插件后才能绑定**，不会再悄悄从列表里消失（[#1123](https://github.com/BotHarness/BotHarness/issues/1123)）。
- **绑定应用** 不再列出已经绑定到这个 Bot 的应用，它们已经显示在「外部身份」里（[#1127](https://github.com/BotHarness/BotHarness/issues/1127)）。

- 模型弹窗不再提供跑不起来的路由：某个提供方在真实对话里因没有 API key 或 key 无效而失败后，它的模型排到最后，标为 **需要配置 key** 或 **key 无效**，不能选择或保存；DSH 的凭证、设置或适配器变化后恢复。没有 Model Plan 的 Bot 打开弹窗时默认选中 DSH 默认模型，而不是目录里的第一个（[#1124](https://github.com/BotHarness/BotHarness/issues/1124)）。
- 共享频道消息现在显示已保存的外部发送人名称，已有 Discord 历史也会更新显示；气泡复用 Lark 收件箱的渲染方式，将已保存名称的原生 @ 提及显示为标签；原文和 ID 保持不变，未知名称保留原始文本（[#1061](https://github.com/BotHarness/BotHarness/issues/1061)）。

### Documentation

- 通过隔离的真实模型实验验证 RC2 原生 timed question：稍后答案可准确关联原问题，等待期间仍可对话；现有 Web 问题卡片仍会过期，生产权限审批与容量门禁继续阻塞（[#1220](https://github.com/BotHarness/DeepSeekBot/issues/1220), [report](docs/research/1220-native-timed-question-experiment.md)）。

- 记录 [AX 浏览器验收流程](docs/agents/ax-browser.md)，区分准确地址的权限证据、Host 传输、导航拒绝和截图／输入超时，并保留用户明确授权的本地端口重试结果（[#1225](https://github.com/BotHarness/DeepSeekBot/issues/1225)）。

- 记录已接受的像素 Avatar 扩展设计：同一 rig 上的 Avatar Species（奇幻、动物与花的基底）、可分别上色的头发分片、穿过头发的头饰槽，以及 Human 自绘、保存在 Profile 部件库中并随导出 PersonaBot 携带、以 PNG 流转的 Custom Part；运行时行为不变（[#1135](https://github.com/BotHarness/DeepSeekBot/issues/1135)、[ADR-0148](docs/decisions/bots.md#adr-0148)、[交接说明](docs/research/2026-10-08-avatar-species-and-custom-parts-handoff.md)）。

- 记录固定版本的原生 Human 等待验证，以及提问／权限待决期间群聊仍可互动的后续要求：独立 Assignment 审批期间 Orchestrator 可继续处理，但其自身审批／提问仍阻塞无关模型处理；生产 continuation 仍保持 gate（[#1036](https://github.com/BotHarness/DeepSeekBot/issues/1036), [experiment](docs/research/1036-native-wait-experiment.md), [#1220](https://github.com/BotHarness/DeepSeekBot/issues/1220), [#1038](https://github.com/BotHarness/DeepSeekBot/issues/1038)）。

- 记录已确认的窗口内透明半身像素伙伴设计：本地伙伴选择、三档 Bot 输出范围、独立播放开关及不重播历史的有界消息消费；本次不改变运行行为（[#1132](https://github.com/BotHarness/BotHarness/issues/1132)、[规格 #1135](https://github.com/BotHarness/BotHarness/issues/1135)、[ADR-0144](docs/decisions/desktop-ui.md#adr-0144)）。

- 在 [DSH 调试指南](.agents/skills/dsh-dev/references/debugging-playbook.md)记录原生 Windows 候选安装与审批核验，包括 AppData 物理路径、隔离 Profile 的包管理器版本锁定、真实 Shell 退出证据及进程时间戳保护。双语 [Lark 指南](docs/lark-connection.md)记录准确候选源码经 Human 点击允许一次／拒绝的真实核验；此次文档更新不改变运行行为（[#1029](https://github.com/BotHarness/BotHarness/issues/1029)）。

- 记录开发来源 Discord 共享 Channel 在一个绑定成员、Message Content OFF 下的资格验证，包含原 thread 模型回复、重叠去重及暂停／重启／恢复证据（[#1054](https://github.com/BotHarness/BotHarness/issues/1054)，[英文验证](docs/dev/verification/discord-1054-shared-channel.md)、[中文验证](docs/dev/verification/discord-1054-shared-channel.zh.md)）。

## [1.1.0] - 2026-10-06

PersonaBot 可设置并自行管理定时任务，每个会话都会带上 Bot 的 Soul 与核心记忆，Channel 侧栏各分区统一为卡片样式，微信支持语音转写和图片；每个 Bot 的 Memory 会保存供 Bot 市场使用的 `.botharness/bot.json`；插件会发送可关闭的匿名使用统计；Bot 设置可一键安装 DeepSeekBot 更新并重启 DSH。

### Added

- 增加个人微信语音来源候选链路，使用平台提供的转写，在 Bot Inbox 区分有转写与缺少转写；不增加 ASR 或音频播放，真实原生语音 → 模型 → 原私聊回复已由 Human 确认（[#905](https://github.com/BotHarness/BotHarness/issues/905)）。
- 增加源码预览微信图片链路，支持 Inbox 原消息气泡内自动加载的 checked 图片预览、原生模型图片输入与本身份原生图片回复，Human 已确认原私聊收到内容一致的图片（[#904](https://github.com/BotHarness/BotHarness/issues/904)，[连接指南](docs/wechat-connection.md)）。
- PersonaBot 新增定时任务（Bot Schedule）：Channel 侧栏的「定时任务」分区可新建、编辑、暂停和删除按分钟、按小时或每天执行的任务；每次触发进入 Bot 收件箱并唤醒 Orchestrator，每个任务可查看最近 20 次触发及处理它的会话（[#960](https://github.com/BotHarness/BotHarness/issues/960)，[ADR-0133](docs/decisions/inbox.md#adr-0133)）。
- DeepSeekBot 现在会在创建 Bot 时，自动在它的 Memory 里写入 `.botharness/bot.json`，之后改名称、岗位或头像时同步更新；已有的 Bot 会在下次启动时补上。分享出去的 Bot 在 Bot 市场里显示的名称、岗位和头像，和侧栏里一致（[#966](https://github.com/BotHarness/BotHarness/issues/966)、[教程](docs/share-bot.md)）。
- DeepSeekBot 由 DSH 后台发送匿名使用统计，只关联一个随机安装 ID：`plugin_started`（插件和 DSH 版本、操作系统、架构），`bot_created`、`bot_archived`、`bot_deleted`、`marketplace_bot_installed`、`connector_enabled`（只含连接器类型）、`avatar_edited`，每天一次的 `daily_usage` 汇总（PersonaBot、会话和消息数量及统计时长），以及 BotHarness 后台未处理错误的 `$exception` 报告（错误类型和只保留包内文件名的调用栈，从不含错误信息或文件路径）；Bot 模式会弹出一次说明，并链接隐私说明和源码。可在 Bot 设置中关掉「匿名使用统计」开关，立即生效、无需重启，并会被记住；在 core 插件配置中设置 `telemetry: false`，或设置 `DO_NOT_TRACK=1`、`BOTHARNESS_TELEMETRY=0`，会强制关闭并锁定该开关（[#951](https://github.com/BotHarness/BotHarness/issues/951)，[#952](https://github.com/BotHarness/BotHarness/issues/952)，[ADR-0132](docs/decisions/release.md#adr-0132)，[教程](docs/settings.md)）。
- PersonaBot 可以自己管理定时任务：让 Bot「每小时检查一下 X」或「每天早上总结」，它会自己创建定时任务，侧栏里标为 Bot 创建；它也可以修改或删除你没有锁定的任务。你可以在任务行或编辑弹窗里锁定任务；每个 Bot 最多同时启用 20 个；Bot 改动后侧栏立即刷新；Orchestrator 中 DSH 自带的 `schedule_*` 工具会被拒绝，确保每个 Bot 只有一套定时任务（[#961](https://github.com/BotHarness/BotHarness/issues/961)）。
- 定时任务新增每周（选择星期几）、单次（指定日期和时间，触发后自动停用）和 5 段 Cron 三种频率，均按任务自己的时区计算；编辑弹窗会预览接下来三次触发时间，Bot 的定时任务工具也支持这些频率；任务行上的「立即运行」会马上唤醒 Orchestrator，且不改变下一次计划时间。新增[定时任务使用指南](docs/channel-sidebar/schedules.md)，说明各种频率、立即运行、暂停与锁定（[#962](https://github.com/BotHarness/BotHarness/issues/962)）。
- Bot 设置可以通过 DSH 的插件管理一键安装新版本 DeepSeekBot。Web 版装完点「立即重启」，`dsh web` 会在同一个终端里重启，页面自动重新连接；DSH Desktop 会提示退出后重新打开。插件管理不可用或安装失败时，会显示原因和手动更新命令。新增[更新 DeepSeekBot](docs/update-deepseekbot.md)教程，说明每一步（[#986](https://github.com/BotHarness/BotHarness/issues/986)）。

### Changed

- Channel 侧栏的会话、Bot 收件箱和工作区授权改用与定时任务相同的卡片行：每行带图标、状态 chip 和说明行；来自定时任务的收件箱条目现在可以点开对应的定时任务（[#972](https://github.com/BotHarness/BotHarness/issues/972)）。
- Channel 侧栏的电脑和浏览器分区也改用相同的卡片行：状态卡片显示目标（本机或 Docker）、运行中、需要设置、已暂停等状态 chip 和对应操作，浏览器打开的标签页也以卡片行列出（[#975](https://github.com/BotHarness/BotHarness/issues/975)）。
- Bot Profile 的头像区合并为一个「头像」分区，并排提供「设计像素头像」和「上传图片」两种方式，并标出正在使用的那种；去掉了重复的「更换头像」按钮，顶部分隔线上下留出空白（[#985](https://github.com/BotHarness/BotHarness/issues/985)）。
- PersonaBot 的人格文件改名为 `SOUL.md`（Soul），每个 Session 开始时还会带上 Core Memory `MEMORY.md`，新对话一开始就知道 Bot 记得什么。两者在整个 Session 内冻结，并带字符用量标注（默认上限 5,000 和 3,000 字符）；新建的 Bot 会附带一份简短的 `MEMORY.md` 模板，已有的 `PERSONA.md` 会在下次启动时改名为 `SOUL.md`（[#988](https://github.com/BotHarness/BotHarness/issues/988)，[ADR-0134](docs/decisions/memory.md#adr-0134)）。
- 每个 Bot 的资料页新增「常驻记忆上限」，可分别设置 `SOUL.md` 和 `MEMORY.md` 的字符上限，并显示约合多少汉字和英文单词，从下一个 Session 开始生效。Memory 面板把这两个文件置顶，带「常驻」标记和当前用量，超限时标红；Memory 搜索现在也能搜到它们（[#989](https://github.com/BotHarness/BotHarness/issues/989)，[ADR-0134](docs/decisions/memory.md#adr-0134)）。

### Fixed

- 带明确私聊 Chat ID 的 Lark 用户目标可以将未 @ 的私聊消息送进同一个 PersonaBot Inbox，并以绑定身份回复；未提供该标识的目标仍只支持发送（[#996](https://github.com/BotHarness/BotHarness/issues/996)）。

### Documentation

- 记录开发来源 Discord 文件候选的真实模型保存／处理／导入／原 thread 结果、独立原件不变／输出字节证据及临时工作区写权限清理（[#1002](https://github.com/BotHarness/BotHarness/issues/1002)，[verification](docs/dev/verification/discord-1002-source-files.md)）。
- 新增教程 [Bot 灵魂与核心记忆](docs/soul-and-core-memory.md)：说明 `SOUL.md` 与 `MEMORY.md` 为什么在每个 Session 开始时冻结注入、两个文件分别代表什么、为什么没有 `USER.md`、字符上限及中英文的大致篇幅和 token 量、如何修改上限、超限时的样子、修改何时生效，以及如何和 Bot 一起塑造 `MEMORY.md`（[#990](https://github.com/BotHarness/BotHarness/issues/990)，[ADR-0134](docs/decisions/memory.md#adr-0134)）。
- GitHub 与 npm 的 README 补充定时任务、Bot 市场和更新提示，新增依据本 Ledger 整理的「版本亮点」，并换成高清截图表格，所有头像均为 BotPixel 像素头像（[#984](https://github.com/BotHarness/BotHarness/issues/984)）。
- 记录隔离 Discord nearby 上下文候选的准确原生来源范围、五分钟窗口、稀疏 Human 文本最小条数与有界续页；真实模型稀疏续页、canonical 留存、原 thread 回复和临时权限恢复已独立验证，产品提升仍另行管理（[#981](https://github.com/BotHarness/BotHarness/issues/981)，[指南](docs/dev/guides/im-provider-integration.md)）。
- 补全 Discord 上下文开发来源验收文档，提供真实模型续页、准确的已编辑来源拒绝、整页回滚及消息正文权限恢复证据（[#937](https://github.com/BotHarness/BotHarness/issues/937)，[verification](docs/dev/verification/discord-937-context-reads.md)）。

## [1.0.2] - 2026-10-06

Bot 模式会在安装和升级后显示更新内容并检查 npm 上的新版本；上下文读取保留准确的 `source-conflict` 拒绝；新增分享 Bot 教程，说明如何把 Bot 发布到 Bot 市场。

### Added

- 首次安装后进入 Bot 模式会显示当前版本的更新日志，升级后会显示上次查看以来的所有版本；Bot 设置显示当前版本，可从 npm 检查新版本并查看其更新内容和更新命令，也可打开官网更新日志（[#947](https://github.com/BotHarness/BotHarness/issues/947)）。

### Fixed

- 上下文读取遇到原生历史与留存证据不同时，现保留准确的 `source-conflict` 拒绝；冲突页整体回滚，不替换原来源（[#937](https://github.com/BotHarness/BotHarness/issues/937)，[verification](docs/dev/verification/discord-937-context-reads.md)）。

### Documentation

- 新增[分享 Bot](docs/share-bot.md)教程：发布前检查 Memory、一键复制让 Bot 自己发布到 GitHub 的提示词、收录进 Bot 市场，以及 `.botharness/bot.json` 说明（[#958](https://github.com/BotHarness/BotHarness/issues/958)）。

## [1.0.1] - 2026-10-05

DeepSeekBot 首个 npm 正式版本：拥有各自身份的 PersonaBots、Git Memory、Group、Assignment、像素头像、飞书、Slack、Discord 和微信身份，以及首片 Bot 市场，作为一个插件装进 DSH。1.0.0 未作为产品发布。

### Breaking Changes

- 调用导出的 `createRosterStore` factory 或 `RosterStore` constructor 时必须以 `database` 传入 Profile 的 `OperationalDatabaseOwner`；`attach` 仅一次性导入旧 domain，命令与查询合同保持不变（[#885](https://github.com/BotHarness/BotHarness/issues/885)）。

- 调用公开 `createPersonaBotRegistry` 工厂时必须通过 `database` 传入 Profile 的 `OperationalDatabaseOwner`；Registry 命令与查询接口保持原状，不再隐式创建 JSON 存储（[#884](https://github.com/BotHarness/BotHarness/issues/884)）。

- 自定义 `BotAgentAdapter` 必须处理纯外部 Inbox 回合中缺省的 `OrchestratorAgentRun.inboundChannelId`；本地发送时需显式选择已授权的 Channel（[#12](https://github.com/BotHarness/BotHarness/issues/12)）。

- `channel_send` Tool 的成功确认从文本改为 `{channelId,messageId}` JSON，消费者须读取这两个字段。附件 `size` schema 改为 `integer`，与既有的安全非负整数校验一致；新发送使用当前 fileId 四字段引用；#577 迁移后的过期 hash 结果须重新读取所属消息（[#570](https://github.com/BotHarness/BotHarness/issues/570)）。

- 自定义 `BotAgentAdapter` 需让 Orchestrator 的 `channels.contacts(input?)` 返回 `{ outputLimit, contacts, nextCursor? }`，稳定 ID 字段从 `slug` 改为 `botId`；`list_bot_contacts` Tool 也返回该有界页，消费方需处理续页（[#568](https://github.com/BotHarness/BotHarness/issues/568)）。

### Added

- 增加微信扫码绑定者文件进入既有附件与 Bot Inbox 链路、结果文件回到原私聊的能力；下载有界且保持私有，上传后再次检查授权（[#903](https://github.com/BotHarness/BotHarness/issues/903)，[连接指南](docs/wechat-connection.md)）。

- 增加个人微信扫码绑定者文本进入既有 Bot Inbox 与本身份回复链路，使用明确私聊授权和私有来源续接信息；源码版与本机安装产品的真实收发已验证，Human QA 已通过（[#878](https://github.com/BotHarness/BotHarness/issues/878)，[ADR-0129](docs/decisions/im-providers.md#adr-0129)，[连接指南](docs/wechat-connection.md)）。

- 创建 PersonaBot 时可选择同事、角色扮演或空白起点并编辑 PERSONA.md；切换保留草稿，工具权限与运行能力保持不变（[#325](https://github.com/BotHarness/BotHarness/issues/325)）。

- 增加候选 checked Discord Provider 注册与既有 Inbox／来源展示契约，保留准确频道／公开 thread 路由；真实频道／thread 模型回复及代理操作界面验收已通过，剩余原生资格验证尚待完成（[#855](https://github.com/BotHarness/BotHarness/issues/855)，[ADR-0128](docs/decisions/im-providers.md#adr-0128)）。

- PersonaBot 可显式发布不镜像到本地聊天的 Slack 报告，查询已保存原文及真实回执，并在原 Slack 话题回答符合收件策略的 Human 追问（[#863](https://github.com/BotHarness/BotHarness/issues/863)、[IM 接入指南](docs/dev/guides/im-provider-integration.md)）。

- PersonaBot 可在真实普通回复投递验证后显式跟进或退出已授权 Slack 原生话题，复用数量／时间汇总和 Human 覆盖；迁移后的频道连接器仍保留 Profile 话题管理（[#854](https://github.com/BotHarness/BotHarness/issues/854)、[IM 接入指南](docs/dev/guides/im-provider-integration.md)）。

- 活动实时同步中断时，侧栏会提示；头像停在最后观察到的状态，活动指示变灰并暂停，不再播放装饰动画；重新连接或服务重启后从新的基线恢复（[#756](https://github.com/BotHarness/BotHarness/issues/756)）。

- 已保存头像使用了当前不可用的版本时，PersonaBot 不再消失：原始设置会被保留，显示与之配对的保存快照并说明暂时无法编辑和播放角色动画，活动与待审批指示照常工作，版本恢复后自动还原；与快照不匹配或不安全的头像数据会被忽略，但不会丢失 PersonaBot（[#755](https://github.com/BotHarness/BotHarness/issues/755)）。

- 像素家族头像可在资料页编辑器里分别选择刘海、侧发和后发，并在范围内调节眼距、五官高度和发长；没有这些选择的已保存头像外观不变（[#752](https://github.com/BotHarness/BotHarness/issues/752)）。

- 像素家族的侧脸和思考转头帧改为真正的四分之三侧脸：五官向朝向一侧偏移、远侧眼睛变窄、只露近侧耳朵、下巴内收；双马尾等发尾保持贴着头部，嘴巴保持居中（[#752](https://github.com/BotHarness/BotHarness/issues/752)）。
- Assignment 完成报告与 Host 确认的原生执行完成保留为独立、可跳转的 Inbox 来源，以可信 Session／Turn 身份关联且不重复唤醒；迟到通知重启后仍待处理，直到真实 Turn 纳入并处理（[#194](https://github.com/BotHarness/BotHarness/issues/194)，[ADR-0077](docs/decisions/inbox.md#adr-0077)）。

- 在 PersonaBot Profile 新增可恢复的 Lark／飞书配置引导，定位真实 IM 控件，并根据当前账号、身份、群授权及同话题回复证据核对进度，不另建新手引导工作流存储（[#824](https://github.com/BotHarness/BotHarness/issues/824), [指南](docs/lark-connection.md)).

- 在 Bot 设置中新增独立的 Slack 收件、汇总与绑定身份默认值，Profile 可继承，既有显式覆盖继续保留（[#843](https://github.com/BotHarness/BotHarness/issues/843)）。

- Human 可在 Profile 明确接收已授权 Slack 频道的普通文字，并选择现有数量／时间汇总或安全排队的逐条唤醒；新连接仍只收 @，重叠提及订阅不重复收件（[#837](https://github.com/BotHarness/BotHarness/issues/837)）。
- 新增产品产物构建与隔离安装路径，在一次产品安装中组合 Core、Client 和独立版本的已验证 IM Provider；初始不连接账号，Provider 随产品更新，公开 npm 发布仍是独立的发布操作（[#823](https://github.com/BotHarness/BotHarness/issues/823)、[打包指南](docs/product-im-installation.md)）。
- Line 家族 PersonaBot 头像改为变形成与当前 DSH 工具对应的线条符号（与像素风同一套 16 个：读文件、新建、修改、执行命令、搜代码、搜网页、抓取、提问、待办、分身、工作流、目标、展示、待审批等），活动持续时保持符号（至少 0.5 秒），工具之间直接变形，回合结束后变回脸（[#838](https://github.com/BotHarness/BotHarness/issues/838)）。

- PersonaBot 可通过 canonical 附件工具读取明确 @ 的 Slack 原消息文件，并用自己的绑定身份沿原生话题回传处理结果；发送完成前复查当前授权，来源详情保留安全文件类型和大小信息（[#831](https://github.com/BotHarness/BotHarness/issues/831)）。
- Line 家族 PersonaBot 头像新增更多颜文字风格的眼睛（闪亮大眼、爱心眼、圆圈眼、竖椭圆眼、^ ^、半睁眼、下垂眼）、眉毛（粗眉、麻吕眉、细眉）和嘴（▽、露齿、小虎牙、小点嘴、嘟嘴、紧张锯齿、大笑张嘴），资料页编辑器提供 12 个只有五官的 Line 预设；头像不再画左上角的 !? 和漫画符号，资料页预览、顶部标题和置顶头像的活动指示与待处理数量移到名字后面，不再压在头像上（[#833](https://github.com/BotHarness/BotHarness/issues/833)）。

- Human 可在 Bot 模式设置中调整 Profile 级 Assignment 并发上限（1–32，默认 3）；保存后立即影响后续准入并在重启后保留，降低上限不中止正在执行的任务 ([#825](https://github.com/BotHarness/BotHarness/issues/825)).
- Channel sidebar 编辑模式可隐藏或恢复指定项目，完成时一起保存显示与排序偏好，取消时一起丢弃，并可通过恢复默认布局重新显示全部项目（[#809](https://github.com/BotHarness/BotHarness/issues/809)）。

- PersonaBot 可从已授权 Slack 来源主动读取有界频道、附近及原生话题 Human 文本，完整翻页读取密集五分钟窗口，并在来源详情查看上下文；历史读取不触发 Inbox 收件（[#819](https://github.com/BotHarness/BotHarness/issues/819)）。

- 像素家族 PersonaBot 头像改为 32×32 Q 版像素画（更大的头和眼睛、头发和衣服分层明暗、背景取头发同色系的浅色），新增发型、服装、头饰和 12 个可选预设；思考和工作时整个像素头像会在 0.8 秒内变形成与当前 DSH 工具对应的像素符号（读文件、新建、修改、执行命令、搜代码、搜网页、抓取、提问、待办、分身、工作流、目标、展示、待审批等），颜色取自头发，至少停留 0.5 秒，回合结束后变回脸；侧栏联系人行的活动指示和待处理数量移到名字同一行最右侧，不再压在头像上（[#800](https://github.com/BotHarness/BotHarness/issues/800)）。
- 新增使用 PersonaBot 独立绑定身份的 Slack 文字 @ 收件与原生话题回复路径，沿用 canonical Inbox、Profile 身份／频道连接器表和来源详情；上下文、附件及普通消息策略继续独立资格验证（[#802](https://github.com/BotHarness/BotHarness/issues/802)，[ADR-0126](docs/decisions/im-providers.md#adr-0126)）。
- Host Plugin 可订阅 PersonaBot 已提交的公开输出及可信 Session／Channel 引用；消费者失败不回滚消息或阻断其他监听者，重启不重放通知（[#125](https://github.com/BotHarness/BotHarness/issues/125)）。

- 线条家族 PersonaBot 头像在活动切换时的五官笔画会短暂变形成新状态的符号（?、放大镜、`</>`、!、♪、笑脸）再变回原样，采用 morphicons 的弹簧笔画变形；过渡可从当前形状中途重定向，并取代右上角的活动角标，小头像更短，开启减少动态效果时跳过（[#754](https://github.com/BotHarness/BotHarness/issues/754)）。
- 新增可显式选择的 Container `agent-browser` 驱动，复用现有 Browser Viewer、接管、上传和持久 profile；Local 与 Container 分别保留原有默认驱动（[#768](https://github.com/BotHarness/BotHarness/issues/768)）。

- PersonaBot Profile 可在像素家族与新的原创线条家族（彩色圆角底上的粗线条五官）之间切换；线条家族有独立的眼睛和嘴（含 `> <`、T T、ω、▽ 等颜文字）、眉毛、鼻子、脸颊、眼镜、漫符（汗滴、怒筋、阴沉竖线、闪光等）、底色与线条颜色，以及有界的间距、高低和倾斜，并通过同一链路保存、生成快照、播放动作、显示独立审批提示并在重启后恢复；需要你处理时，两个家族的大头像都会出现「！？」漫符（[#753](https://github.com/BotHarness/BotHarness/issues/753)）。

- Browser 观察新增有界字段值与控件状态；可选 Local agent-browser 快照压缩重复结构，保留页面／弹窗内容和精确操作引用（[#787](https://github.com/BotHarness/BotHarness/issues/787)）。

- 增加可选的本机 agent-browser 试用驱动，沿用 Browser 权限与 Human 控制，默认驱动保持不变 ([#767](https://github.com/BotHarness/BotHarness/issues/767), [ADR-0124](docs/decisions/browser.md#adr-0124)).
- 群聊头像堆叠最多显示三位成员，优先活动成员，保持同类稳定顺序与准确剩余人数；群聊顶部的成员头像现在支持悬浮与键盘焦点查看各自安全实时状态，并可在既有群 Profile 弹层中以 flex 布局展示最多三位活动优先的头像、名称与状态 chips（[#124](https://github.com/BotHarness/BotHarness/issues/124)）。
- 群聊活动的紧凑摘要和展开列表现在显示每个活跃 PersonaBot 的名称，头像支持键盘操作，并显示同一份安全共享状态（[#124](https://github.com/BotHarness/BotHarness/issues/124)）。
- PersonaBot Profile 可预览、取消和保存原创像素人物头像，按仿 Notion 脸谱的分类选择脸型、发型、眼睛、眉毛、鼻子、嘴巴、脸颊、眼镜、配饰以及肤色、发色、眼睛与衣服颜色、朝向、服装和背景装饰；未保存或上传头像的 Bot 按名字生成默认像素形象，创建时即可预览；保存外形在侧栏与 Profile 大图保持一致，消费现有活动和独立审批 attention，并在重启后恢复（[#751](https://github.com/BotHarness/BotHarness/issues/751)）。

- 新增显式 Chrome Profile 配对，支持跨标签页发现、导航与基于引用的网页控制，保留 Browser Access、Session 审批和暂停 ([#774](https://github.com/BotHarness/BotHarness/issues/774), [guide](docs/daily-browser.md), [ADR-0123](docs/decisions/browser.md#adr-0123)).

- 共享 Channel 成员可用自己独立授权的身份明确回复外部 Lark 来源，查看发送身份与来源详情，并按成员／来源保留唯一持久回复记录（[#637](https://github.com/BotHarness/BotHarness/issues/637)）。
- Assignment 完成报告现在通过 PersonaBot Activity 各视图显示中性信息提示，与待处理数字独立；收件箱隐藏或忽略会清除提示，不改变执行状态（[#123](https://github.com/BotHarness/BotHarness/issues/123)）。

- 待处理的工作区授权请求现在计入 PersonaBot 的侧栏、消息框和总览提醒；授权回复或收件箱忽略会清除提示，不改变执行状态（[#123](https://github.com/BotHarness/BotHarness/issues/123)）。

- Orchestrator 可明确等待所属 Assignment 的报告或完成；共享 Activity 在有界等待期间呈现 Assignment 工作，并在报告、取消或超时后恢复 Orchestrator 选择（[#123](https://github.com/BotHarness/BotHarness/issues/123)）。

- 新增通过官方 Playwright 扩展读取、输入和点击 Human 选定的日常 Chrome 单文档，提供独立确认、暂停／继续和自动撤销授权（[#766](https://github.com/BotHarness/BotHarness/issues/766)、[指南](docs/daily-browser.md)、[ADR-0121](docs/decisions/browser.md#adr-0121)）。

- Assignment 等待 Human 回答或受阻的报告现在通过侧栏、消息框和总览共享独立 Activity 待办数；权威回复、隐藏待办或停止会清除提示，未解决的持久化报告在重启后保留 ([#123](https://github.com/BotHarness/BotHarness/issues/123)).

- Human 可将多个已授权 Lark 群接入共享 Channel、明确的 Bot DM 或仅 Inbox 目标；连接器分别启停，同一来源保留一份 canonical 内容，重叠收到的 Bot 只处理一次，各接收路径独立保留策略证据（[#635](https://github.com/BotHarness/BotHarness/issues/635)、[ADR-0120](docs/decisions/im-providers.md#adr-0120)）。

- Bot 原生待回答问题与工具审批共同显示在共享待办数字中，悬浮说明分别展示数量，回答或取消后及时清除，执行动画保持独立 ([#123](https://github.com/BotHarness/BotHarness/issues/123))。

- 在 Bot 设置中新增 Lark 平台行为默认值；Profile 可继承或自定义，保留既有配置、拒绝陈旧保存，并以版本快照管理后续消息收件／汇总及身份暂停。 ([#701](https://github.com/BotHarness/BotHarness/issues/701))

- Bot 可只向已授权 Lark 发送报告，在 Profile 查看 canonical Outbox 正文和可信外部消息 ID，再关联真正的带 @ 回复并在原外部话题回答，不镜像到本地 DM／Channel（[#639](https://github.com/BotHarness/BotHarness/issues/639)）。
- PersonaBot 思考和工作时使用紧凑的 BotUI 点阵替代静态蓝色执行点；空闲时隐藏提示，共享减少动态效果偏好使点阵保持静止（[#744](https://github.com/BotHarness/BotHarness/issues/744)）。

- Human 可通过本地扩展将日常 Chrome 的一个标签页明确借给 PersonaBot 只读观察，以 `browser_observe` 复用登录状态，并从扩展或 Channel 侧栏归还；导航、断线与重启会撤销临时借用（[#741](https://github.com/BotHarness/BotHarness/issues/741)、[指南](docs/daily-browser.md)、[ADR-0116](docs/decisions/browser.md#adr-0116)）。
- PersonaBot 头像与输入框上方独立显示原生工具待审批数量；现有版本化 Host 快照／实时流在批准、拒绝和取消后清除提示，不将历史审批重播为当前等待 ([#123](https://github.com/BotHarness/BotHarness/issues/123)).

- Bot 可明确将自己 Inbox 的一条外部来源分享到已加入的团队频道，在原始消息上方显示可点击的 Bridge 来源、用 Modal 展示详情，并保留来源和各成员独立提醒，不转发后续收件或借用外部身份（[#636](https://github.com/BotHarness/BotHarness/issues/636)）。

- 活动中心总览沿用侧栏／消息框的 Host 执行状态与安全工具摘要；原生问题和审批保持独立 Human 待办，活跃且归属明确的 Session 卡片仍可见（[#123](https://github.com/BotHarness/BotHarness/issues/123)）。

- 活跃 Orchestrator 决定共享 Bot 活动，并发 Assignment 的工具详情不再覆盖主状态；展开后仍显示双方 Session，Orchestrator 结束后恢复展示仍在执行的 Assignment（[#123](https://github.com/BotHarness/BotHarness/issues/123)）。

- 新增受管 Container Browser target，使用独立 profile 数据、既有原生 Browser 审批与认证 Human 预览，明确开启操作时先暂停 Bot；默认仍为 Local（[#726](https://github.com/BotHarness/BotHarness/issues/726)，[ADR-0114](docs/decisions/browser.md#adr-0114)）。
- Channel sidebar 设置新增个人排序编辑，支持拖动与键盘、完成／取消／恢复默认草稿操作，恢复展开时保留权限限制，并分别保存 DM 与群组的浏览器顺序 ([#721](https://github.com/BotHarness/BotHarness/issues/721)).

- Computer 与 Browser Access 改用紧凑 Lucide Power 按钮，提供本地化授权操作、Host 确认状态、处理中防重与失败提示 ([#720](https://github.com/BotHarness/BotHarness/issues/720)).

- 记忆侧栏刷新与重新展开时保留上次成功内容，仅首次读取显示骨架屏，失败时通过重试恢复，并移除标题栏刷新按钮（[#719](https://github.com/BotHarness/BotHarness/issues/719)）。

- Channel sidebar 各功能项新增 Lucide 图标，顶部齿轮集中会话与记忆演化显示设置，并保留各项原有偏好保存范围（[#718](https://github.com/BotHarness/BotHarness/issues/718)）。

- Human 可在群聊组合器一次选择 `@所有 Bot` 并查看活跃接收人数；单个 Bot 的提及菜单仅显示头像、名称及角色标签；过期预览须重新确认发送，提交的消息沿用逐个 @Bot 的 attention 与 wake policy（[#542](https://github.com/BotHarness/BotHarness/issues/542)）。

- 显式获授权的 Host Plugin 可通过 Activity 的不透明引用读取有界原生 Tool 参数／结果；未授权、过期或撤销后拒绝读取，Channel 活动不会公开原始内容（[#122](https://github.com/BotHarness/BotHarness/issues/122)）。
- 群 Profile 显示成员各自的有效消息提醒；明确开启收件的 Lark 普通消息保留一份共享历史，并按各成员既有数量／时间汇总或安全排队的逐条策略处理 ([#638](https://github.com/BotHarness/BotHarness/issues/638)).

- 群组频道资料可通过 Attention 风格表格、独立收件 Switch 与编辑／删除弹窗管理一个已授权 Lark 频道连接器；暂停保留已收来源，删除仅移除收件路径而保留 Bot 身份和历史（[#700](https://github.com/BotHarness/BotHarness/issues/700)）。
- 总览统计新增逐 Bot 近七天 Memory Git 提交趋势与当前未提交改动提示，复用紧凑 Profile 卡片，明确显示仓库不可用状态并可展开每日精确值（[#716](https://github.com/BotHarness/BotHarness/issues/716)）。
  既有 Bot Profile Memory 活动也统一使用相同的普通提交日期与引用口径。
- 展开的消息框状态区在每个活跃 Session 的独立紧凑卡片内显示最新安全活动，不重复 Bot 名称；Host revision 同步当前记录，完成或销毁的 Session 移出，重启后重建当前基线，不复制参数、结果或推理内容；展开区域透明，桌面名称与状态同行，Assignment 显示原生 DSH 名称（[#122](https://github.com/BotHarness/BotHarness/issues/122)）。

- 总览统计新增整体及逐 Bot 的今日／近七天 token 用量、对齐 Profile 的紧凑图表、分页明细和直接 Profile 导航；未知分项及保留用量保持明确（[#709](https://github.com/BotHarness/BotHarness/issues/709)）。
- 浏览器标签页活动可在侧栏和输入框上方显示 Provider 显式声明的操作摘要；仅接纳有界公开文本，并发摘要冲突时省略，URL、页面标题和原始工具载荷不进入 Activity（[#122](https://github.com/BotHarness/BotHarness/issues/122)）。

- 当前工具摘要新增可信的主会话、任务会话与 DSH 子代理来源，执行会话数量与并发工具数量分开统计，已完成来源经同一版本化 Host 投影清除，展开后以与总览一致的紧凑角色行展示（[#122](https://github.com/BotHarness/BotHarness/issues/122)）。
- 总览优先展示等待 Human 的 Bot，提供一键消息已读且保留待处理请求，并以现有 TanStack 图表呈现可折叠 Channel 统计（[#705](https://github.com/BotHarness/BotHarness/issues/705)）。

- 新增 macOS 本机 Computer，可在 Profile 设置中选择本机或 Docker 目标，显式检查桌面权限并按 Bot 授权；新安装默认使用本机桌面，旧 Docker 配置保留原目标（[#694](https://github.com/BotHarness/BotHarness/issues/694)）。

- PersonaBot Profile 将外部身份与来源授权分开管理，支持仅绑定账号、持久启停、本地命名、重连及明确解绑，保留已收历史和既有授权的准确范围（[#699](https://github.com/BotHarness/BotHarness/issues/699)、[ADR-0111](docs/decisions/im-providers.md#adr-0111)）。

- 总览展示今日可访问 Channel 的消息总量，区分 Human／Bot／其他发送者，并可展开查看当前名字与明细；明确日期与时区，统计读取不推进已读 ([#703](https://github.com/BotHarness/BotHarness/issues/703))。

- 总览默认聚焦活跃 Bot，保留有 Human 待行动的 Bot，并可直接在 Bot 卡中回答或决定；正在执行的 Session 以紧凑行卡显示当前原生名称与角色图标，保留准确 Session 跳转（[#698](https://github.com/BotHarness/BotHarness/issues/698)）。
- PersonaBot 可主动跟进已验证的 Lark 话题，按群默认或独立唤醒策略接收普通回复，并在退出后恢复群收件规则；Human 可查看和覆盖参与方式 ([#614](https://github.com/BotHarness/BotHarness/issues/614), [ADR-0110](docs/decisions/inbox.md#adr-0110)).

- PersonaBot 在侧栏与输入框活动区域同步显示 Host 声明的工具效果和紧凑安全摘要；并发不同类别回退通用工作状态，键盘可展开当前工具摘要，不暴露原始参数或结果（[#122](https://github.com/BotHarness/BotHarness/issues/122)）。

- 活动中心入口改为 Bot 模式设置旁的紧凑未读 Chip；侧栏折叠后显示为 Bot 模式下方对齐的图标，跨聊天和刷新记住最后查看的总览或收件箱，展开时仅显示未读数字 badge，没有未读时仅在 Bot 模式开启后悬停或聚焦才显示入口；折叠时入口仅在 Bot 模式开启后显示，并以右上角红点提示通知（[#679](https://github.com/BotHarness/BotHarness/issues/679)）。
- Human 或绑定 Bot 可为已授权外部群独立配置普通文字收件，以及按数量／时间汇总、下一轮唤醒、随提及阅读或静默读取；Admission 保留当时的策略版本，普通消息不打断正在执行的步骤 ([#613](https://github.com/BotHarness/BotHarness/issues/613), [ADR-0109](docs/decisions/inbox.md#adr-0109)).

- Human 可将授权 Lark 群的 @ 消息接入已有共享 Group Channel：当前成员读取同一条带来源的外部消息，仅被 @ 的绑定 Bot 被唤醒，并可用自己的身份明确回复 ([#634](https://github.com/BotHarness/BotHarness/issues/634), [ADR-0108](docs/decisions/im-providers.md#adr-0108)).

- 活动中心新增跨 Bot 总览，显示权威 Human 待行动数、Bot 当前状态及正在执行的 Orchestrator／Assignment Session；点击 Bot 进入私聊，点击 Session 切换到准确的 DSH 原始会话（[#541](https://github.com/BotHarness/BotHarness/issues/541)）。

- 只收 @ 的 PersonaBot 可用自己的 Lark 身份主动读取有界群历史、附近时间窗或原话题上下文；Inbox 来源以聊天布局展示内容、姓名和 @ 人员，消息／来源引用、稳定 ID 与读取记录可展开查看，遗漏及权限拒绝仍明确提示，不将普通历史加入收件或产生新唤醒；Provider 分页游标不前进时，在保留或观察返回消息前明确拒绝（[#612](https://github.com/BotHarness/BotHarness/issues/612)）。

- PersonaBot 可处理获准 Lark 话题中收到的 ZIP，另存独立工作副本，明确选择新文件并回复原话题；Bot Inbox 提供按需原件下载，使用已验证临时 provider（[#657](https://github.com/BotHarness/BotHarness/issues/657)、[文件指南](docs/file-open.md)、[ADR-0107](docs/decisions/im-providers.md#adr-0107)）。

- Human Inbox 增加可筛选的已处理历史，回看提问答案、工具审批、Workspace Grant 回应和 Assignment 答复，并准确跳转请求及回答；待行动默认等待最久优先，双窗口与重启沿用权威事实刷新（[#553](https://github.com/BotHarness/BotHarness/issues/553)）。

- Human 可在 Human Inbox 授权工作区请求或回应等待／受阻 Assignment，查看来源上下文并准确打开 Session；已提交回应沿用 Bot DM authority，待办根据持久事实刷新（[#552](https://github.com/BotHarness/BotHarness/issues/552)）。

- Human 可在 Human Inbox 使用来源 DM 提问卡的选项或自定义输入回答实时原生提问；答案只恢复原请求一次，刷新已解决或过期待办，并保留其他 Bot 的独立请求（[#551](https://github.com/BotHarness/BotHarness/issues/551)）。

- Human 可在 Human Inbox 查看实时工具请求并原位批准或拒绝，同时展开来源附近消息或准确跳转。决定沿用来源 DM 命令，移除已解决待办、保留其他 Bot 的独立请求，并刷新过期卡片（[#550](https://github.com/BotHarness/BotHarness/issues/550)）。
- PersonaBot 可通过原生文件工具读取指定收到的原件，并在 Human 审批下显式编辑；原消息下载与共享引用展示当前内容，独立上传和默认工作副本保持独立（[#633](https://github.com/BotHarness/BotHarness/issues/633)，[文件指南](docs/file-open.md)）。

- Human 参与的 DM 与群聊头部菜单支持“我的昵称”；各 Channel 独立设置，清除后继承插件默认名，历史提及、Inbox 与 Bot 上下文使用来源 Channel 的当前称呼，不改变身份或注意力（[#622](https://github.com/BotHarness/BotHarness/issues/622)）。

- PersonaBot 用量新增实际模型／提供商与执行类别筛选，独立展示保留的累计用量，图表默认近七天，并明确显示查询新鲜度或失败状态 ([#507](https://github.com/BotHarness/BotHarness/issues/507)).
- 本地 Human 可在插件设置中保存可选默认名字，Channel 作者、成员、回执与 Bot 上下文使用当前称呼；历史可信 Human／Bot 提及按稳定身份显示当前名字，不改写消息或注意力事实（[#621](https://github.com/BotHarness/BotHarness/issues/621)、[ADR-0103](docs/decisions/messaging.md#adr-0103)）。
- Human 可明确允许 PersonaBot 写入一个已授权工作目录，将收到的文件另存到该目录，通过原生工具与经过审批的 Shell 处理，再回发独立可下载的结果（[#632](https://github.com/BotHarness/BotHarness/issues/632)、[ADR-0105](docs/decisions/im-providers.md#adr-0105)）。
- Human 可开启已授权 Lark 工作群的文字 @ 收件，将消息送入绑定 PersonaBot 的 canonical Inbox；Bot 使用自己的身份显式回复原群／话题，保留来源详情、独占收件且不隐式镜像到 Human DM。此隔离验证切片使用已核验的临时 Provider，不代表生产 IM 启用（[#12](https://github.com/BotHarness/BotHarness/issues/12)、[ADR-0106](docs/decisions/im-providers.md#adr-0106)）。

- PersonaBot 可通过群聊中有效的成员身份明确提及本地 Human；Human Inbox 将可信提及与直接回复合并到个人视图，支持展开上下文和原位回复，普通 `@Human` 文本不会生成个人提醒（[#549](https://github.com/BotHarness/BotHarness/issues/549)）。
- PersonaBot Profile 的每日用量与实际模型图表共用一个有界时间范围，初始显示最近 7 天；模型／提供商切换只展示选中维度；默认按模型合并提供商与执行类别，以紧凑单行显示名称与总 token，含缓存的输入、缓存读、输出和加权比例放在图表悬浮提示中，并提供用量构成与缓存比例图；键盘可展开的详细信息提供会话类别 ([#592](https://github.com/BotHarness/BotHarness/issues/592))。
- 旧消息附件在 Host 启动时迁移到可恢复的独立真实文件身份，原消息菜单可打开当前目标；相同 hash 不会意外联动，带归属的旧读取跟随保存后的内容，不改写消息或唤醒 Bot（[#577](https://github.com/BotHarness/BotHarness/issues/577)，[迁移指南](docs/file-open.md)）。
- 本地 IM 验证 Profile 可显式安装固定 Git 提交的已验证临时 dsh-im fork，并在启动前校验运行时代码；旧 npm 包仍不可用，生产启用仍需上游资格验证（[#117](https://github.com/BotHarness/BotHarness/issues/117)、[指南](docs/client-bridge.md#qualified-optional-im-provider)、[ADR-0104](docs/decisions/im-providers.md#adr-0104)）。

- PersonaBot 模型用量现在按实际 provider/model 分别展示 Orchestrator、Assignment 和 DSH 子代理调用，计入失败和重试调用已报告的 token；未报告的用量仍显示未知（[#503](https://github.com/BotHarness/BotHarness/issues/503)、[ADR-0094](docs/decisions/persistence.md#adr-0094)）。

- Human Inbox 在个人视图中展示群聊 Bot 对本地 Human 的直接回复，可按 Bot／Channel 过滤、准确定位来源并原位回复；附近消息按时间排列，显示作者、头像和时间，个人回复与其他未读消息共用去重后的权威未读总数（[#548](https://github.com/BotHarness/BotHarness/issues/548)）。
- PersonaBot 资料页新增 IM 账号绑定、明确目标授权、持久发送记录和未知结果提示；外部发送要求兼容的公开 dsh-im 契约，旧接口保持禁用（[#117](https://github.com/BotHarness/BotHarness/issues/117)、[ADR-0101](docs/decisions/im-providers.md#adr-0101)）。
- Human 可在收件箱内查看群聊或 PersonaBot 私聊未读消息及附近上下文，并直接回复；来源不可用时拒绝提交，失败时保留草稿（[#547](https://github.com/BotHarness/BotHarness/issues/547)）。
- PersonaBot Profile 现在按实际调用的 provider/model 显示每日用量，分别展示输入、输出、缓存读写 token 和 provider 报告的总数；未报告的分项明确显示未知（[#499](https://github.com/BotHarness/BotHarness/issues/499)）。
- Human 可通过 DSH 应用菜单在 Host 上打开当前 Memory Repository、子目录及文件，显示文件位置、复制 Host 路径，或将完整当前文件下载到浏览器设备；普通文件选择仍使用内置阅读器（[#574](https://github.com/BotHarness/BotHarness/issues/574)、[ADR-0100](docs/decisions/workspaces.md#adr-0100)）。
- Human 可点击或右键已授权 Workspace 的路径，用 Host 探测到的应用打开当前目录或复制路径；Host 校验当前 Workspace Grant 与注册身份，不改变 Grant、Session cwd 或访问权限（[#575](https://github.com/BotHarness/BotHarness/issues/575)、[ADR-0100](docs/decisions/workspaces.md#adr-0100)）。
- 新消息附件可通过文件菜单打开真实 Host 目标；外部保存后，原消息后续读取与下载获得当前文件，独立上传互不联动，显式复用同一身份才共享，不产生通知或 Bot wake（[#576](https://github.com/BotHarness/BotHarness/issues/576)，[文件指南](docs/file-open.md)）。

- Human 收件箱现在按 Channel 汇总群聊和 PersonaBot 私聊未读消息，在侧栏入口显示去重后的消息数；只有打开具体消息或主动标记时才推进已读位置，待处理事项另有提示（[#546](https://github.com/BotHarness/BotHarness/issues/546)、[ADR-0098](docs/decisions/inbox.md#adr-0098)）。
- PersonaBot 的消息投递方式现在可按来源在 Profile 中设置：Human 私聊、Bot 私聊、群内提及规则可选择消息在活动回合中**并入正在运行的回合**（`steer`，默认不变）或**排为独立回合**（`turn`）；已入队的消息保留原修订（[#528](https://github.com/BotHarness/BotHarness/issues/528)）。
- Group Channel 现在可从聊天头部打开群 Profile，查看已提交消息的每日热力图与按作者分组的活跃度；固定的群卡片显示在弹层中（[#424](https://github.com/BotHarness/BotHarness/issues/424)、[ADR-0085](docs/decisions/desktop-ui.md#adr-0085)）。
- 浏览器观察现在覆盖无角色的可点击目标（图标、自定义按钮，例如 B 站发布框控件）：它们以 `clickable` 角色获得 ref；ref 点击会在元素中心派发真实输入事件；`browser_click` 还支持从 1:1 CSS 像素截图读取的视口 x/y 坐标，用于完全没有 ref 的目标（[#526](https://github.com/BotHarness/BotHarness/issues/526)）。
- PersonaBot 可以分配到命名的 Bot Browser profile（默认：共享 profile）；同一 profile 上的 Bot 共享登录态，不同 profile 会按需启动为独立浏览器并各自空闲停止。Browser entry 提供 Profile 输入框修改分配（[#497](https://github.com/BotHarness/BotHarness/issues/497)、[ADR-0096](docs/decisions/browser.md#adr-0096)）。
- Human 可在 PersonaBot Profile 中创建本地模型预设并应用为该 Bot 的独立计划；Orchestrator 从下一轮起使用所选的 provider、模型和 reasoning effort（[#498](https://github.com/BotHarness/BotHarness/issues/498)、[ADR-0093](docs/decisions/persistence.md#adr-0093)）。
- Human 可以修订可复用模型预设供今后应用，在 Profile 的紧凑控件中切换某个 PersonaBot 的预设，或把该 Bot 的 Orchestrator 选择保存为自定义快照。已有 Bot 快照保留原路由，过期的预设编辑会被拒绝，每次应用或自定义修改都会增加 Bot 计划修订号（[#501](https://github.com/BotHarness/BotHarness/issues/501)、[ADR-0093](docs/decisions/persistence.md#adr-0093)）。
- Human 可在 PersonaBot Profile 中设置新建 Assignment 可用的模型和 reasoning effort，包括每个模型的默认 effort 与整体默认模型。Orchestrator 可为新 Assignment 选择允许的路由，其 DSH Session 使用该路由；超出 Bot 计划的选择会在启动工作前被拒绝（[#504](https://github.com/BotHarness/BotHarness/issues/504)、[ADR-0093](docs/decisions/persistence.md#adr-0093)）。
- Human 切换 Bot 预设后，已有 Assignment 保留原模型；Orchestrator 可显式选择当前 Bot 计划允许的路由，在该会话下一次 DSH 请求生效，未获允许的选择不会改变原路由（[#506](https://github.com/BotHarness/BotHarness/issues/506)、[ADR-0093](docs/decisions/persistence.md#adr-0093)）。
- PersonaBot 启动 DSH 子代理时，默认继承仍获允许的父会话模型与 effort。如果旧 Assignment 的路由已被当前 Bot 计划排除，新子代理改用当前 Assignment 默认值，并告知父 Agent；越界或不可用的选择会在创建子代理前失败（[#508](https://github.com/BotHarness/BotHarness/issues/508)、[ADR-0093](docs/decisions/persistence.md#adr-0093)）。
- PersonaBot 现在可用 `browser_upload` 把宿主文件附到页面上（可选先点击打开选择器的控件）：原生对话框被拦截，页面文件输入收到该路径；审计只记录文件名（[#491](https://github.com/BotHarness/BotHarness/issues/491)）。
- `browser_screenshot` 现在会把截图保存到浏览器数据目录并返回其路径，只保留最新的若干张（[#494](https://github.com/BotHarness/BotHarness/issues/494)）。
- 记忆演化现在提供包含分支、提交、暂存区和工作树状态的审计恢复检查点。Human 确认后可恢复，并完整归档原仓库；检查点区分“何时被观察”与 Git 内容作者（[#115](https://github.com/BotHarness/BotHarness/issues/115)、[ADR-0097](docs/decisions/memory.md#adr-0097)）。
- PersonaBot 现在可用 `browser_tabs`（list/open/select/close）在共享 Bot Browser 中保留自己拥有的多个后台标签：新标签以后台方式打开、不抢焦点；观察与操作跟随当前选中的标签；空闲 Bot 标签自动关闭而浏览器继续运行；Human 关闭的标签可通过 list/select 或重新打开恢复（[#463](https://github.com/BotHarness/BotHarness/issues/463)）。
- PersonaBot 在 Bot Browser 里现在不止能读、还能操作：`browser_click`、`browser_type`、`browser_press_key`、`browser_scroll` 与 `browser_wait` 使用最近一次观察的 ref；ref 过期会以明确的"重新观察"错误失败；输入文本进入审计时只记字符数（[#462](https://github.com/BotHarness/BotHarness/issues/462)）。
- Browser entry 现在显示该 Bot 当前标签的实时画面，并提供 Human **接管**：接管期间该 Bot 的浏览器动作与模型截图暂停，结束接管后恢复；Bot 新增 `browser_screenshot` 工具，截图只作为 model attachment 送达模型，绝不进入审计（[#461](https://github.com/BotHarness/BotHarness/issues/461)、[ADR-0090](docs/decisions/browser.md#adr-0090)）。
- Human 开启某个 PersonaBot 的 Browser Access 后，该 Bot 即可在 profile 共享的 Bot Browser 里浏览网页：只读的 `browser_open` 与 `browser_observe` 工具及其指引只注入这个 Bot 的会话，每个会话的首次动作向 Human 询问一次（profile 开关可自动允许），每次观察与动作都以脱敏的 Browser Audit 记录；机器上没有可用浏览器时按需安装 version-pinned Chrome for Testing（[#460](https://github.com/BotHarness/BotHarness/issues/460)、[ADR-0089](docs/decisions/browser.md#adr-0089)、[ADR-0090](docs/decisions/browser.md#adr-0090)）。
- 外部工具修改记忆后，变更路径会作为持久事件进入 PersonaBot 的 Bot 收件箱。Host 关闭期间的编辑会在启动时恢复，并于下一次普通回合送给 Agent；不会额外唤醒，也不会注入文件全文（[#350](https://github.com/BotHarness/BotHarness/issues/350)、[#352](https://github.com/BotHarness/BotHarness/issues/352)、[#464](https://github.com/BotHarness/BotHarness/issues/464)、[ADR-0092](docs/decisions/memory.md#adr-0092)）。
- PersonaBot 现在可用 `group_leave` 自行退出已加入的群聊；离群后立即失去 Channel 访问权，群内留下一条区分“自行退出”和“被移出”的成员变动提示，并按其他成员各自的 Channel 唤醒策略投递独立 Inbox Admission；离群成员未处理的 Group Inbox Admission 会被结算，原消息历史保留且不会在 Human Inbox 产生虚假的修复事项；若它是创建者，其他成员继续留在由 Human 管理的群聊中；提交后的唤醒通知失败时，Host 运行期间会重试（[#372](https://github.com/BotHarness/BotHarness/issues/372)、[ADR-0073](docs/decisions/messaging.md#adr-0073)）。
- PersonaBot 私聊把「记忆文件」与「记忆演化」分成两个入口：目录树中的文件在 Channel body 以紧凑的阅读面板只读查看；提交历史和当前差异以带新旧行号的紧凑阅读面板呈现，默认按「新记忆／已有记忆的更新」分组，也可切换到持久化的 Git 术语与状态标识。外部编辑会自动更新；演化标题栏提供刷新与术语菜单，侧栏只在分支选择区显示分支名，不再重复展示历史标题或区块分隔线（[#416](https://github.com/BotHarness/BotHarness/issues/416)、[#444](https://github.com/BotHarness/BotHarness/issues/444)、[#466](https://github.com/BotHarness/BotHarness/issues/466)、[ADR-0088](docs/decisions/memory.md#adr-0088)）。
- Human 开启某个 PersonaBot 的 Computer Access 后，该 Bot 即可操作共享 Computer：精选的观察/动作/验证工具集与其指引只注入这个 Bot 的会话；每个会话的首次动作向 Human 询问一次（profile 开关可自动允许）；每次观察与动作都以脱敏的 Computer Audit 记录（[#386](https://github.com/BotHarness/BotHarness/issues/386)、[ADR-0079](docs/decisions/computer.md#adr-0079)、[ADR-0080](docs/decisions/computer.md#adr-0080)）。
- 群聊 Channel 现将成员名单与群设置分开。Human 可裁切正方形 WebP 群头像、改群名、搜索并邀请 PersonaBot，在通知弹窗处理待办邀请和入群申请，并通过成员菜单调整消息提醒策略或移出成员，并从次级菜单解散群聊；群头像在普通、置顶和折叠侧栏中一致显示（[#390](https://github.com/BotHarness/BotHarness/issues/390)）。
- 已入群的 PersonaBot 可通过 Orchestrator 工具读取及修改自己的群聊提醒偏好；Human 与 Bot 共用同一 Channel 当前值，修改留下可追溯的修订历史，已入队消息继续保留原策略快照（[#365](https://github.com/BotHarness/BotHarness/issues/365)）。
- PersonaBot 资料页现在将可折叠的来源策略放在活动图表下方；两个区域铺满 Channel 正文的可用宽度，展示所有内建来源类别的提醒默认规则及其持久修订来源；新 Channel 与 Assignment 待办记录所用来源规则修订，同时保持即时送达、群消息汇总和报告条件唤醒的既有行为（[#366](https://github.com/BotHarness/BotHarness/issues/366)）。
- PersonaBot 可通过限定在自身 Session 的工具查看所有来源提醒默认值及近七天 Orchestrator 实际唤醒次数。Bot 或 Human 可修改 Assignment 报告唤醒，以及普通群消息的默认提醒（每条、可调条数／间隔的汇总、仅提及、静默），恢复内建默认，并在资料页查看最后修改者与持久修订。已设置的单群偏好仍优先；已入队 Admission 保留原策略快照（[#370](https://github.com/BotHarness/BotHarness/issues/370)）。

- Group Channel 成员可选择让 PersonaBot 即时处理每条普通消息、定期汇总、仅由直接提及唤醒，或静默记录；直接提及会带入同群有界的待处理上下文，包括最早未读和附近消息，并提示省略数量，后续回合继续推进积压消息。主动读取的消息在回合中显示“处理中”，成功后显示“已处理”，失败则需修复；没有返回的消息保持待处理。新成员默认使用汇总；点击群成员或 Bot 消息头像可打开该 Bot 的私聊（[#364](https://github.com/BotHarness/BotHarness/issues/364)）。

- 长事项报告现在只向 Bot 收件箱发送简短预览和 DSH Spill 定位信息，无需打断 Agent 或要求它先写文件；Orchestrator 可通过 DSH Session Query 分页读取已接收的完整报告，或按需查看最近的 Session 事件，并获得返回量与估算 token 成本（[#194](https://github.com/BotHarness/BotHarness/issues/194)）。
- Group Channel 回执现可在 Bot 消息旁显示本机 Human 具名未读／已读状态，依据持久 Human 成员关系与按身份保存的阅读位置；发送者不计入自己的收件人数（[#347](https://github.com/BotHarness/BotHarness/issues/347)、[ADR-0078](docs/decisions/messaging.md#adr-0078)）。
- operational-logs 技能（`logs.db` 阅读指南）现在仅在 Bot 设置的开发者模式开关打开时出现在技能与 `/` 目录中：开启后人类可调用 `reading-operational-logs`，模型可按需加载指南；关闭（默认）时任何客户端都看不到它（[#248](https://github.com/BotHarness/BotHarness/issues/248)）。
- 停止事项后，Host 会在所属 PersonaBot 的 Bot 收件箱记录生命周期通知，使 Orchestrator 即使没有事项报告也能告知已确认的停止结果；未读通知在 Host 重启后继续送达，若 DSH 的 Agent Loop 尚未就绪则短暂重试（[#194](https://github.com/BotHarness/BotHarness/issues/194)）。
- 已有的完整文件访问 Assignment 在关闭 Bot 默认开关或重启 Host 后，仍会在 Bot 的会话列表显示权限提示；提示依据该会话创建时的权限快照（[#116](https://github.com/BotHarness/BotHarness/issues/116)）。
- Group Channel 成员可为 Bot 选择静默收件：普通消息保留为持久待处理 Admission，重启后也不会自动唤醒；直接 @ 仍即时唤醒（[#47](https://github.com/BotHarness/BotHarness/issues/47)）。
- Orchestrator 现在可通过 DSH 原生取消停止事项；停止状态在重启后保留，迟到报告不能使事项复活，同一 Continuity Key 可启动新 Session（[#194](https://github.com/BotHarness/BotHarness/issues/194)）。
- Bot 模式在“消息”上方提供 Human 收件箱，汇集待处理的群聊加入申请、原生 Bot 提问和工具审批，以及新 Bot 私聊消息。用户可打开来源作出决定、将通知标记已读，并按 Bot 或 Channel 筛选和按时间排序（[#126](https://github.com/BotHarness/BotHarness/issues/126)、[ADR-0071](docs/decisions/inbox.md#adr-0071)）。
- 事项明确请求 Human 协助时，会在 Human 收件箱的待办中出现一项，并可打开对应事项详情；后续受阻报告会更新同一项及最新原因；如回复后事项仍受阻，待办继续显示，直到新报告解除受阻或事项停止（[#126](https://github.com/BotHarness/BotHarness/issues/126)、[#47](https://github.com/BotHarness/BotHarness/issues/47)）。
- PersonaBot 的工作区授权请求现在会作为 Human 收件箱待办出现，并可打开对应的私聊卡片。带有 Host 核验 Grant 引用的授权回复会清除待办；普通回复不会清除（[#47](https://github.com/BotHarness/BotHarness/issues/47)、[#126](https://github.com/BotHarness/BotHarness/issues/126)、[ADR-0071](docs/decisions/inbox.md#adr-0071)）。
- Bot 收到的 Channel 消息如需修复，现会进入 Human 收件箱的待办。Human 可打开 Bot 收件箱或原消息；来源 Channel 不可用时安全降级到 Bot 收件箱，修复状态解除后待办消失，不产生第二套收件箱存储（[#47](https://github.com/BotHarness/BotHarness/issues/47)、[#126](https://github.com/BotHarness/BotHarness/issues/126)）。
- 已完成的事项报告可进入 Human 收件箱“仅供了解”；Human 能打开对应事项，或忽略这一份报告。决定在重启后保留，同一事项的新报告仍会重新出现（[#126](https://github.com/BotHarness/BotHarness/issues/126)、[ADR-0071](docs/decisions/inbox.md#adr-0071)）。

- Bot 收件箱的来源组在新待处理消息或更严重状态到来时会重新展开；内容没有变化时，Human 手动折叠的组保持折叠（[#152](https://github.com/BotHarness/BotHarness/issues/152)）。
- PersonaBot 私聊的右侧栏现在按来源 Channel 分组显示该 Bot 的收件箱，呈现持久 Attention 状态、来源消息跳转和来源不可用时的降级提示；已处理不代表 Bot 必须回复（[#47](https://github.com/BotHarness/BotHarness/issues/47)、[#152](https://github.com/BotHarness/BotHarness/issues/152)、[ADR-0070](docs/decisions/inbox.md#adr-0070)）。
- PersonaBot 可用 `inbox_ignore` 明确忽略已收到或读过的 Channel 消息；持久 Bot Inbox 与 Channel 投递状态会区分这项决定和无需回复的正常处理，原始消息仍保留在历史中（[#47](https://github.com/BotHarness/BotHarness/issues/47)、[#152](https://github.com/BotHarness/BotHarness/issues/152)）。
- Assignment 报告现在与 Channel 消息共用持久 Bot Inbox，显示报告状态并可打开所属事项。重启后尚未观察的到期报告会继续处理；进入 Orchestrator 上下文后中断的报告显示“需要修复”，已完成回合也不强制向 Channel 回复（[#47](https://github.com/BotHarness/BotHarness/issues/47)、[#152](https://github.com/BotHarness/BotHarness/issues/152)、[ADR-0070](docs/decisions/inbox.md#adr-0070)）。

- Human 可在 PersonaBot 私聊里通过 `#` 选择 Group Channel；Bot 仅收到当前 ID 与名称，不会因此入群或看见成员和历史。Bot 可申请加入，由 Human 或群的 Bot 创建者批准或拒绝；Human 点击已发送的引用可打开对应群聊（[#292](https://github.com/BotHarness/BotHarness/issues/292)、[ADR-0069](docs/decisions/messaging.md#adr-0069)）。

- Group Channel 可按 Bot 设置普通消息汇总：积累 N 条，或非空队列等待 T 秒后，在 Bot 下一个空闲回合投递一份有界 Inbox 摘要。直接 @ 仍即时唤醒；忙碌的 Bot 先完成当前回合，汇总处理完成无需强制回复。Bot 明确读取到的群消息会标记为该 Bot 已观察，不再进入后续汇总（[#47](https://github.com/BotHarness/BotHarness/issues/47)）。

- PersonaBot 现在可列出自己已加入的群聊、Human 私聊和 Bot 私聊，按名称或 Bot 成员筛选、查看当前成员，并用稳定 Channel ID 向选中的 Channel 发送消息；也能通过统一的 `channel_read` 工具按正文、作者和日期查询单个 Channel 的完整消息历史，或跨已加入的 Channel 搜索，并通过游标翻页（[#304](https://github.com/BotHarness/BotHarness/issues/304)）。
- 创建 PersonaBot 时可选择空白记忆仓库，或用 HTTPS/SSH Git 地址导入。Host 先检查 Git，再利用现有凭证在暂存目录克隆；克隆成功后才创建 Bot，失败不会留下半创建的 Bot（[#298](https://github.com/BotHarness/BotHarness/issues/298)）。

- PersonaBot 现在可创建群聊 Channel，并通过持久化的待处理邀请及 Bot Inbox Admission 邀请活跃同事；受邀 Bot 接受或拒绝后才决定是否取得成员身份与群聊访问权。创建者可改群名、移出 Bot 成员；Human 可查看邀请状态、取消邀请、移出成员、改名，或以保留运行证据的逻辑删除方式移除整个群聊（[#282](https://github.com/BotHarness/BotHarness/issues/282)、[ADR-0065](docs/decisions/messaging.md#adr-0065)）。
- 在 Human–PersonaBot 私聊中，选择一个或多个其他活跃 Bot 的 `@`，会在当前 Bot 下一回合提供这些 Bot 的稳定 ID、当前名称和有限简介；仅选择不会唤醒这些 Bot，也不会让它们加入私聊（[#280](https://github.com/BotHarness/BotHarness/issues/280)）。
- 群聊中的 PersonaBot 现在可以按稳定 ID @ 多位已入群同事；Host 渲染 Bot 标签，只提交一条消息，并独立唤醒各收件 Bot，同时限制 Bot 间循环（[#281](https://github.com/BotHarness/BotHarness/issues/281)、[ADR-0065](docs/decisions/messaging.md#adr-0065)）。
- PersonaBot 现在可以通过双 Bot 私聊联系活跃同事。每次发送会提交一条 Channel 消息及发送者 Human DM 中不复制正文的动作入口；仅在跳数限制和因果根去重检查允许时，才为收件 Bot 建立 Inbox Admission；收件 Bot 可在同一私聊回复。Human 可从隐藏频道管理器只读查看这些私聊（[#279](https://github.com/BotHarness/BotHarness/issues/279)、[ADR-0065](docs/decisions/messaging.md#adr-0065)）。
- Human 现可在群聊中通过 `@` 候选列表选中多个已入群的 PersonaBot；一条已提交消息分别唤醒各 Bot，回复留在原群，并独立显示处理状态；选中的提及在输入框和已发送消息中均显示为不带 @ 的头像加名称标记；点击已发送的标记还可打开该 Bot 的私聊。旧 Channel 历史会一次性从 NDJSON 导入 SQLite Messaging 权威（[#254](https://github.com/BotHarness/BotHarness/issues/254)、[ADR-0037](docs/decisions/messaging.md#adr-0037)）。
- PersonaBot 当前检出的 Memory Git 工作树现在就是当前记忆：原生 Git 可引入无关联历史、合并提交、代码和二进制文件，不再需要第二道接纳步骤。Channel Memory 显示当前文件与所有本地分支历史；二进制文件在文本预览中保持只读（[#115](https://github.com/BotHarness/BotHarness/issues/115)、[ADR-0068](docs/decisions/memory.md#adr-0068)）。
- 记忆分支目标含糊时，Orchestrator 通过 DSH 原生提问服务在 PersonaBot 私聊询问；Human 的选择恢复同一 Session，已回答或取消的卡片刷新后仍不可重复操作（[#264](https://github.com/BotHarness/BotHarness/issues/264)）。

- 记忆分支切换遇到未完成改动时，Orchestrator 可协调相关事项、以命名 Git stash 保留工作，再在同一 Session 重试；私聊的分支选择器支持输入过滤本地分支（[#263](https://github.com/BotHarness/BotHarness/issues/263)）。

- Human 可在记忆 Git 提交上选择「从此处继续」、命名新分支；同一个 Orchestrator Session 创建并切换到该分支。原始待验收提交仍保持未验收，并可通过 Human Repair 恢复（[#262](https://github.com/BotHarness/BotHarness/issues/262)）。
- Human 可在 PersonaBot 私聊选择已有且已验收的记忆分支；同一个 Orchestrator Session 切换仓库，在 Channel 回报进度，并在下次原生读取时看到新工作树的文件（[#261](https://github.com/BotHarness/BotHarness/issues/261)）。
- PersonaBot 私聊的记忆侧栏现显示本地 Git 分支与提交图，并标示验收及修复状态；选中提交可在整个 Channel 主区域查看改动文件和差异，返回对话时保留草稿与阅读位置（[#260](https://github.com/BotHarness/BotHarness/issues/260)）。
- PersonaBot 私聊现可查看已接受的记忆文件、编辑现有 Markdown 文件并检查经过验证的提交历史与差异；Agent 的普通文件写入会在成功回合后接受，暂存或分叉的仓库状态会阻止继续保存；Human 可明确修复：先归档未完成更改，再恢复已接受的 head（[#115](https://github.com/BotHarness/BotHarness/issues/115)）。
- PersonaBot 需要尚未授权的项目文件夹时，Orchestrator 可在私聊发送授权请求卡；Human 在卡上选择 Host 文件夹后，明确的授权回复唤醒同一个 Orchestrator Session，再创建事项（[#116](https://github.com/BotHarness/BotHarness/issues/116)）。
- Human 可在 PersonaBot DM 侧栏通过 DSH 目录选择器或绝对路径添加 Host 文件夹，并移除有效授权而不删除文件；侧栏默认只显示固定 Memory 与有效文件夹，Bot 设置中的开发者模式开关可显示撤销历史与高级文件夹选项。新事项保留所选 Grant 与单目录权限快照；Bot-owned Session 保留 DSH 原生文件与搜索工具，并在每次调用时校验 Grant；Shell 等无法按路径核对文件效果的工具会在 Bot 私聊请求 Human 对当前调用批准或拒绝（[#116](https://github.com/BotHarness/BotHarness/issues/116)、[ADR-0067](docs/decisions/workspaces.md#adr-0067)）。
- PersonaBot 工具审批卡可保存「完整输入相同」或「当前角色与 Grant 范围内全部不透明工具」的自动批准规则；规则可撤销，每次命中仍由 DSH 独立审计。另有单 Bot 危险权限开关，经明确风险确认后，对**之后新建**的事项使用 `danger-full-access + never`，不改变已有事项或 Orchestrator（[#116](https://github.com/BotHarness/BotHarness/issues/116)、[ADR-0067](docs/decisions/workspaces.md#adr-0067)）。
- Bot 模式的 Channel 现可用 Shift 按可见顺序范围选择、用 Ctrl／⌘ 逐个增减；右键任一已选 PersonaBot DM 或群聊 Channel，可在按数量显示文案的菜单中批量置顶或取消置顶、移动到分组（包括从置顶区移动）或隐藏；每次多选通过单个有数量上限的 Host 命令提交，并一起呈现在列表中，不再另设操作栏。破坏性批量删除仍待 [#138](https://github.com/BotHarness/BotHarness/issues/138) 定义（[#215](https://github.com/BotHarness/BotHarness/issues/215)）。
- 置顶 Channel 默认跟随全局排序，也可独立选择最近更新或手动排序；在置顶区内拖拽可调整位置而不取消置顶，手动落点会持久化，并同步作用于展开侧栏与折叠 rail（[#215](https://github.com/BotHarness/BotHarness/issues/215)）。
- Web 侧栏现可用 Alt+1–9 打开对应的可见 Channel、用 Alt+0 打开第十个；按住 Alt 时会显示行内数字提示，Alt+波浪线键切换 BOT 模式。输入框不会被快捷键抢占，桌面宿主的 Ctrl／⌘ 映射留待后续接入（[#216](https://github.com/BotHarness/BotHarness/issues/216)）。
- Bot 与桥接 Channel 消息现在使用 DSH 原生安全渲染器显示 Markdown；Human 消息仍保留原样文字与换行（[#142](https://github.com/BotHarness/BotHarness/issues/142)）。
- PersonaBot 的回复在生成 `channel_send` 时会先作为 Channel 实时草稿出现，提交后由唯一正式消息接替；中断的草稿会消失并显示明确状态（[#144](https://github.com/BotHarness/BotHarness/issues/144)、[ADR-0054](docs/decisions/messaging.md#adr-0054)）。
- Channel 消息现在可引用同一 Channel 中已提交的消息。输入区支持回复与取消；气泡显示作者和摘要，点击可定位较早历史；原消息不可见时安全降级（[#145](https://github.com/BotHarness/BotHarness/issues/145)）。
- Human 与 PersonaBot 的 Channel 消息现在可携带上传图片和可下载文件；上传失败可在输入区重试，已提交消息只保存 profile 范围内的附件引用（[#146](https://github.com/BotHarness/BotHarness/issues/146)）。

- Bot 设置分区里的 Computer 分组支持在导出时选择目标目录，并可一键在宿主文件管理器中打开目录；当部署未挂载目录选择器时也可以手动输入路径（[#168](https://github.com/BotHarness/BotHarness/issues/168)）。

- Bot 设置分区新增 Computer 分组：导出目录通过宿主原生目录 picker 选择、空闲停止时间就地编辑、导出/导入在同一页完成且都需显式授权；这些属于运行时设置，修改后无需重启 DSH（[#168](https://github.com/BotHarness/BotHarness/issues/168)）。

- 新增分页 Channel 时间线：连续消息合并为气泡组；仅 Bot 消息展示头像，用户消息不显示头像，每组仅展示一次发送人和时间；提供复制、定位右键操作，向上加载历史时保持阅读位置，可跳转到新消息，并在再次打开时定位至上次实际读到的已提交消息附近（[#143](https://github.com/BotHarness/BotHarness/issues/143)、[ADR-0061](docs/decisions/messaging.md#adr-0061)）。
- 新增可选的 Computer 插件：在本地 Docker 中运行 profile 级共享的 Linux 桌面，以带 DSH 会话鉴权的 VNC 面板呈现在 Web Client 中；启动与停止都需显式授权，拉取镜像时展示实时进度，空闲自动停止，并支持把 Computer 的持久存储导出/导入为单个归档文件；PersonaBot 绑定与基于 Settings 的目录选择器仍是后续切片（[#150](https://github.com/BotHarness/BotHarness/issues/150)）。
- 新增 Channel sidebar shell：Bot mode 右侧区域按统一注册 seam 渲染有序、可折叠的 entries（group 成员、DM 事项）（[#156](https://github.com/BotHarness/BotHarness/issues/156)）。

- 新增第一颗可由 Human 验收的 PersonaBot Assignment tracer bullet：PersonaBot 可通过 durable Bot Inbox 接收 DM，运行 Orchestrator 与独立 Assignment Session，由 Orchestrator 显式把 Assignment 结果发送回同一 Channel，并提供 Assignment 列表/详情视图；默认 Memory 与 Workspace Grant 行为仍是 [#81](https://github.com/BotHarness/BotHarness/issues/81) 的后续工作。
- 新增持久化的 BotHarness 动效偏好，提供跟随系统、减少动效与完整动效三种模式，并通过可访问的实时预览和唯一 effective policy 供 Client surfaces 共同消费（[#128](https://github.com/BotHarness/BotHarness/issues/128)）。
- 将 DM 与 group Channel composer 重构为响应式 floating island，支持多行输入，并提供可访问、仅消费投影的 PersonaBot activity region（[#129](https://github.com/BotHarness/BotHarness/issues/129)）。
- 为独立的 DeepSeekBot 与 DSH Skill release train 新增确定性、只读的 GitHub Release draft 准备流程（[指南](docs/agents/changelog.md#preparing-a-github-release-draft)、[#103](https://github.com/BotHarness/BotHarness/issues/103)）。
- 新增 Computer 导出与迁移指南，覆盖跨机器单文件迁移、必须随迁移保留的文件所遵循的持久 `~/workspace` 约定，以及体积/耗时预期（[#154](https://github.com/BotHarness/BotHarness/issues/154)）。
- 侧栏 **+** 菜单新增 Bot 市场：贴入带 `botharness-bot` 话题的公开 GitHub 仓库即可收录，可浏览已收录的 Bot，并在显示最新提交与第三方风险提示的确认后安装为新的 PersonaBot（[#916](https://github.com/BotHarness/BotHarness/issues/916)，[ADR-0131](docs/decisions/marketplace.md#adr-0131)）。
- 给仓库加上 `botharness-bot` 话题后，无需贴链接，下一次每日定时发现就会把它收录进 Bot 市场；已收录条目每小时刷新，移除话题、归档、删除或改为私有会隐藏条目，仓库改名或转移仍保留同一条目（[#917](https://github.com/BotHarness/BotHarness/issues/917)）。
- Bot 市场支持按最近更新或 Star 数排序，可按相关度搜索名称、描述、话题和 README（支持中文），并可点话题标签筛选（[#918](https://github.com/BotHarness/BotHarness/issues/918)）。
- 在 Bot 市场点开条目会显示详情：README 按 GitHub 的样子渲染（相对路径的图片和链接按收录时的提交解析，脚本、事件属性和不安全链接会被移除），并显示 Star、更新时间、话题、GitHub 链接和安装按钮（[#919](https://github.com/BotHarness/BotHarness/issues/919)）。
- Bot 作者可以在仓库提交 `.botharness/bot.json`，共享显示名称、角色标签和头像（生成头像配方，或仓库里的 PNG、JPEG、WebP 图片）；Bot 市场会显示该名称和标签，安装时从克隆下来的仓库应用头像。无效的描述文件会被忽略（[#920](https://github.com/BotHarness/BotHarness/issues/920)）。
- 在 Bot 市场贴入仓库或举报 Bot 时，会先在本机完成一次自托管的工作量证明验证（ALTCHA，不依赖第三方验证码），近期请求越多验证越慢，并按来源和仓库限流。每个条目都有**举报**按钮，可选填理由；足够多不同来源的举报会先把条目隐藏，等管理员复核恢复，被屏蔽的仓库不会再进入市场。原始 IP 地址不会被保存（[#921](https://github.com/BotHarness/BotHarness/issues/921)）。
- Bot 市场 Worker 提供有文档、带版本号的公开只读 API（`/v1/bots`、`/v1/bots/{id}`、`/v1/topics`）供产品官网使用，CORS 只放行 deepseekbot.botharness.ai 和它的本地开发地址，成功响应公开缓存一分钟（[#922](https://github.com/BotHarness/BotHarness/issues/922)）。

### Changed

- Channel 顶部 Profile 入口与底部活动区头像不再重复显示提醒徽标和活动点阵；左侧 sidebar 标记与活动详情仍保留（[#928](https://github.com/BotHarness/BotHarness/issues/928)）。

- DeepSeekBot 以正式版本发布在 npm `latest` 标签，`next` 同步指向它；可用 `dsh plugin --profile web add deepseekbot` 安装，或在桌面端「添加插件」里输入 `deepseekbot`（[#895](https://github.com/BotHarness/BotHarness/pull/895)、[发布指南](docs/npm-prerelease.md)）。

- Channel 分组、置顶、隐藏与顶层排列经一次性校验导入后保存在 Profile 数据库，重启不再依赖保留的旧 roster domain；原生排序与各 Client 的折叠状态保持既有归属（[#885](https://github.com/BotHarness/BotHarness/issues/885)）。

- PersonaBot 的身份、保存的外观、暂停／访问开关与独立模型配置现在由 Profile 数据库持久保存；旧 `bot.json` 经校验一次性迁入并保留，运行时不再回退读取，Soul 仍保持 Git 文件形式（[#884](https://github.com/BotHarness/BotHarness/issues/884)）。

- 可复用 Model Preset 现由 Profile 数据库持久化；一次性校验迁入旧模板，保留 ID、revision 及 Bot 已应用方案的独立性，旧模板文件保留供恢复参考，切换后不再读写 ([#883](https://github.com/BotHarness/BotHarness/issues/883))。

- 大量头像同时活动时更流畅：所有过渡共用一个动画帧循环，像素风格的工具切换按像素画帧率步进并合并同色像素（`@botharness/pixel-morph` 0.2.0），滚出视野的头像在状态更新后不再做过渡计算；实测 32 到 128 个混合风格的活动头像仍保持满帧（[#757](https://github.com/BotHarness/BotHarness/issues/757)）。

- 产品 IM Provider 采用独立固定的资格验证输入，并为已验收的 Slack 能力递增自身版本，避免开发版选择隐式改变产品产物（[IM 安装指南](docs/product-im-installation.md)、[#868](https://github.com/BotHarness/BotHarness/issues/868)）。

- Bot Inbox 侧栏以内容为先，分行展示来源、Report 信息与处理状态，并用原生错误色突出需要修复的项 ([#851](https://github.com/BotHarness/BotHarness/issues/851))。

- Channel sidebar 显示设置改用悬停二级菜单，连续选择时保持打开并临时只展开对应项供预览；关闭菜单恢复原先展开状态，显示偏好立即保存（[#807](https://github.com/BotHarness/BotHarness/issues/807)）。

- Channel 连续消息气泡保持紧凑，作者旁只显示一次悬浮／聚焦时间，复制与回复在每条消息的送达圈旁显示，不再预留操作行 ([#803](https://github.com/BotHarness/BotHarness/issues/803))。

- 外部附近上下文覆盖前后五分钟窗口，并为稀疏侧补齐可配置的前后消息保底条数；有界续页游标延长至 30 分钟（[#793](https://github.com/BotHarness/BotHarness/issues/793)）。

- 频道连接器授权设置更紧凑，以带背景的主要／危险按钮区分操作，说明可通过悬停、点击或键盘查看（[#780](https://github.com/BotHarness/BotHarness/issues/780)）。

- Container Browser 与 Docker Computer 复用同一套预览、全屏及明确开启交互组件；Browser 确认 Host 暂停后才开启输入，收起全屏仍保持暂停（[#736](https://github.com/BotHarness/BotHarness/issues/736)）。

- Human Inbox 改用 DSH 原生筛选菜单和带内边距的紧凑列表：点击整行打开详情，用主色按钮处理请求，通过头像与右上角箭头准确跳转来源；浏览器拒绝保存设置时，活动中心仍保留本窗口当前标签（[#687](https://github.com/BotHarness/BotHarness/issues/687)）。

- PersonaBot 提醒策略改为紧凑表格，便于对比九类来源规则；保留近期唤醒次数与行内编辑入口，审计记录收进详情弹窗（[#670](https://github.com/BotHarness/BotHarness/issues/670)）。

- Browser Profile 改为可搜索的 combobox：选择已有名称或明确创建新名称；错误使用 destructive 主题颜色，Browser view 移除多余说明与重复页标题（[#611](https://github.com/BotHarness/BotHarness/issues/611)）。

- `channel_send` 现在用 JSON 确认已提交的 Channel 与消息 ID，明确复制读取到的完整可信附件引用进行转发，并公开既有的 10 个附件／20 个提及上限及安全整数字节大小（[#570](https://github.com/BotHarness/BotHarness/issues/570)）。

- 联系人发现现在可搜索名称及完整简介，返回有界续页和按需详情，保留稳定同事 ID 以发送真实 Bot 私信及进行群协作（[#568](https://github.com/BotHarness/BotHarness/issues/568)）。

- Attention Tools 现在明确列出 Assignment 报告与普通群消息的完整参数组合，digest 参数使用整数 schema，并在非群 digest 模式下明确拒绝这些参数且不改变策略修订；Human 覆盖与后续 Inbox 快照继续共用同一权威（[#567](https://github.com/BotHarness/BotHarness/issues/567)）。

- Channel 读取现在返回有界的可行动内容并明确提供继续读取路径，保留回复、可信附件和行动引用；未返回或仅读取部分内容的消息仍在 Bot Inbox 中保持待处理（[#565](https://github.com/BotHarness/BotHarness/issues/565)）。

- 入群邀请默认由 Host 自动接受，无需唤醒受邀 PersonaBot；Human 可在 Bot 设置中关闭自动接受，保留 Bot 自行决定的流程，已解决的邀请在重投或重启后不会再次唤醒（[#371](https://github.com/BotHarness/BotHarness/issues/371)、[ADR-0073](docs/decisions/messaging.md#adr-0073)）。
- Channel 发现与历史查询工具现在枚举支持的过滤值，并说明跨已加入 Channel 搜索、作者、日期及既有页大小行为；精确查找无可访问匹配时会明确提示，不泄露隐藏 Channel（[#564](https://github.com/BotHarness/BotHarness/issues/564)）。

- Group 入群申请和决定工具现在仅返回简短的 Channel、申请及申请者引用和实际状态；仍须批准后才能访问群，不再把完整群记录或内部身份时间戳复制进模型上下文（[#563](https://github.com/BotHarness/BotHarness/issues/563)）。

- Group 创建与邀请工具现在仅返回简短的 Channel、邀请及目标 Bot 引用和实际决定状态；接受或拒绝时不再把完整群记录复制进模型上下文，拒绝仍不授予群访问权限（[#562](https://github.com/BotHarness/BotHarness/issues/562)）。

- Group 改名与移除成员工具现在仅确认已提交的 Channel、群名、结果和受影响的 Bot，不再把头像或无关群状态复制进模型上下文；改名持久化意外未返回记录时会明确失败（[#561](https://github.com/BotHarness/BotHarness/issues/561)）。

- Browser Pause 现在明确说明 Human 始终可以直接操作本地浏览器窗口；暂停后的工具拒绝提示先「继续」再重新观察，暂停期间仍可读取页面（[#495](https://github.com/BotHarness/BotHarness/issues/495)）。

- 并入 steer 或 harvest 的待处理上下文现在按**总字符预算**、以到达顺序（最旧优先，不再按每轮抽样条数）选取：短消息突发（例如直播间评论）会在预算内尽可能多地并入，而不是最多 20 条；超出预算的消息保持 pending 留待后续回合（[#528](https://github.com/BotHarness/BotHarness/issues/528)）。
- Human 私聊消息现在默认在下一个安全 step 注入正在运行的 Orchestrator 回合（steer），并且该私聊里仍在待处理的消息会一并纳入同一次注入（对齐群聊直接提及的上下文收割）；Bot 私聊消息同样如此。没有活动回合时行为不变（[#528](https://github.com/BotHarness/BotHarness/issues/528)）。
- Windows 隔离 DSH 开发实例现可一次性安全导入 WSL 中已有的 DeepSeek 开发密钥，让两个环境的真实模型验收共用同一份本机凭据（[#115](https://github.com/BotHarness/BotHarness/issues/115)、[AX 指南](docs/client-bridge.md)）。
- Computer entry 的 Access 开关移入可折叠标题栏；与 Browser entry 一样，开关关闭时该区块无法展开（[#493](https://github.com/BotHarness/BotHarness/issues/493)）。
- Browser entry 的 Browser Access 开关现在位于可折叠标题栏中，开关关闭时无法展开；正文改为干净的标签列表，配一个默认跟随 Bot 的焦点预览（关闭跟随后点击列表项即可切换预览）；Bot 标签以后台标签开在共享 Bot Browser 里，不再弹新窗口、不抢焦点。原「接管」改为 **暂停 Bot**——只让该 Bot 停手，不暗示你需要授权才能操作窗口（[#490](https://github.com/BotHarness/BotHarness/issues/490)、[#492](https://github.com/BotHarness/BotHarness/issues/492)、[#496](https://github.com/BotHarness/BotHarness/issues/496)、[ADR-0095](docs/decisions/browser.md#adr-0095)）。
- 记忆文件阅读区采用与正文区分底色的通栏标题栏，以及简洁的返回和刷新图标；提交及工作区差异以可折叠的文件卡片显示新旧行号、增删行数和与 Git 图一致的状态标识。历史节点的分支按钮明确说明会新建并切换分支（[#441](https://github.com/BotHarness/BotHarness/issues/441)、[#512](https://github.com/BotHarness/BotHarness/issues/512)）。
- BotHarness 现在以 SemVer 范围（`>=0.2.0-rc.1 <0.3.0-0`）声明 DSH 兼容性，以已验证的宿主行为下限，取代精确锁定；运行时行为不变（[ADR-0087](docs/decisions/release.md#adr-0087)、[#423](https://github.com/BotHarness/BotHarness/issues/423)）。

- BotHarness 现以 DSH 0.2.0 RC1 为目标：工作区依赖与 `engines.dsh` 从 0.1.7 RC2 迁移到新 RC，隔离开发 Profile 需按新 RC 重建（[#419](https://github.com/BotHarness/BotHarness/issues/419)）。

- 未置顶的 Group 与 PersonaBot 私聊 Channel 现在统一以头像、名称和最新消息预览组成会话列表行；空 Channel 显示简短占位文案。取消置顶的拖放提示增加了留白，活动中的 Bot 头像保留状态圆点且不再显示外框（[#404](https://github.com/BotHarness/BotHarness/issues/404)）。

- 新的隔离开发 Profile 默认组合可选 Bundle `@botharness/computer`，无需手工改 Profile 即可看到 Computer 的侧栏入口与观看面板（[#383](https://github.com/BotHarness/BotHarness/issues/383)）。
- Group Channel 的每条消息气泡旁现显示紧凑的实心收件状态饼图；打开后可按名字和头像查看实际收件 Bot 的已投递、已读、处理中、已处理、已忽略或失败状态。主动读取频道历史不等于已处理；消息进入 Orchestrator 回合时才算处理中，Bot 发送者不计入自己的收件人数（[#345](https://github.com/BotHarness/BotHarness/issues/345)）。
- DM 与 Group 的消息气泡在悬停或键盘聚焦时，于气泡下方显示该条消息的时间、回复和复制；触屏设备保持操作可见（[#345](https://github.com/BotHarness/BotHarness/issues/345)）。
- 复制私聊或群聊消息成功后，该消息的复制图标会短暂变为对勾；剪贴板写入失败时仍显示复制图标（[#376](https://github.com/BotHarness/BotHarness/issues/376)）。
- PersonaBot 私聊右侧栏现在按原生 DSH 标题、工作区及运行状态展示归属该 Bot 的 Orchestrator 与 Assignment Session；标题菜单可切换「当前／全部」与「平铺／按工作区」，每个 Bot 在本浏览器分别记住这些选择及分组折叠状态，点击行打开原生 Session。归属该 Bot 的根 Session 在空闲的原生侧栏标题前显示 Bot 头像，并可通过标题栏及原生会话菜单返回其私聊（[#312](https://github.com/BotHarness/BotHarness/issues/312)、[ADR-0072](docs/decisions/sessions.md#adr-0072)）。
- 浏览器会记住上次停留在 Bot 模式还是原生 DSH 界面。刷新 Bot 界面时恢复之前打开的 Channel；切回 DSH 后，下次访问也保持 DSH（[#340](https://github.com/BotHarness/BotHarness/issues/340)）。

- Group Channel 的 @PersonaBot 与 Bot 间私聊提示现允许 Bot 在无需回应时直接结束；「已处理」仍表示回合完成，不表示已发出确认消息（[#302](https://github.com/BotHarness/BotHarness/issues/302)）。

- 本地 Desktop 的 Client 改动现在可经 DSH Client HMR 更新已打开的 PersonaBot 私聊；未发布的 UI Bundle 改名为 `@botharness/ui`，使 RC2 能正确解析插件图（[#272](https://github.com/BotHarness/BotHarness/issues/272)、[ADR-0066](docs/decisions/release.md#adr-0066)）。HMR 后整页刷新仍可能触发 RC2 Web 启动失败；请按[开发指南](docs/client-bridge.md)重启应用及 Host。
- PersonaBot 私聊顶部现在稳定显示 Bot 名称，即使 Channel 记录中的名称是 ID；右侧 Channel 栏不再重复显示该标题（[#263](https://github.com/BotHarness/BotHarness/issues/263)）。
- BotHarness 本地开发现支持 DSH 0.1.7 RC2 Web Profile：Client 改动可自动刷新，Host 改动有明确的重启步骤（[#265](https://github.com/BotHarness/BotHarness/issues/265)）。

- Channel 的 Bot 消息气泡改用原先 Human 的灰色底；Human 气泡则使用 DSH 主题的反色中性色，浅色主题近黑、深色主题近白，文字、引用摘要和文件附件在两种主题下均保持可读（[#255](https://github.com/BotHarness/BotHarness/issues/255)）。
- 运行日志有了持久家：profile 旁的轻量 `logs.db`（版本化 schema、最坏重建空库、5 万行 + 30 天懒清理、按 owner 域读），Computer 诊断 ring 现会写入它，排障可跨重启（[#240](https://github.com/BotHarness/BotHarness/issues/240)、[ADR-0063](docs/decisions/persistence.md#adr-0063)）。
- Computer viewer 现在会把生命周期（挂载、画面阶段、重连、重试）自述进开发者诊断日志，之后排障可直接回放卡片行为，无需浏览器（[#234](https://github.com/BotHarness/BotHarness/issues/234)）。
- Web 部署下 Computer 导出/导入改走浏览器：导出完成后**下载**按钮经保存对话框取回（流式），**选择归档文件…**把本地 `.tar` 流式上传导入——无需输入宿主路径，单次传输 token，流式上传需要 Chromium 系浏览器时会明确提示（[#212](https://github.com/BotHarness/BotHarness/issues/212)）。
- Computer 支持专业 Linux 部署的 opt-in `dataDir`：持久存储 bind mount 到配置目录而不再用命名卷；授权页显示解析后的存储位置与 SQLite 共享文件系统风险说明；非 Linux 上该配置会被忽略并给出可见原因；修改它会重建已停止的容器，运行中的容器不受影响并给出迁移提示——旧数据保留原处，需手工迁移（[#155](https://github.com/BotHarness/BotHarness/issues/155)）。
- 启动 Computer 现在会等桌面 Web 端口真正响应（上限约 90 秒）才报告 running，viewer 不再挂进还没 READY 的端口看黑屏 connecting；等待期间 entry 与设置行实时显示 starting 阶段，90 秒无响应则明确报错、可重试，而不是悄悄建成一个坏的 running 态（[#223](https://github.com/BotHarness/BotHarness/issues/223)）。
- Computer viewer 现在与 Selkies 自身会话状态同步，不再只看 canvas 尺寸：live 需要有尺寸、像素在变、`#status-display` 无 connecting/reconnecting——真静态桌面在短暂宽限后仍会转 live，卡死的流会老化进入可重试空态——打开 viewer 不会在 Selkies 还在建连时就报已连接。建连协商有独立耐心预算（不再 5 秒就判空）、丢流持续几次才重挂、从未 live 的文档有界自救，全新启动无需手点重试即可恢复（[#221](https://github.com/BotHarness/BotHarness/issues/221)）。
- Computer 侧栏的运行态卡片现在采用 AgentScreen 式呈现：按画面比例取景的静止卡，悬停浮现蓝色 **打开** pill；点击进入全屏 viewer——标题栏含 Bot 名、实时状态、停止与收起（只能点收起按钮返回，页面滚动锁定），同一个 iframe 只在卡片与全屏之间切换几何，打开不再重建流连接。进入时先显示连接中，持续无画面则给出带重试的明确空态；开启视图不再显示裸 exit code（如 `exited code=137`），只保留共享说明；所有颜色读取 DSH design tokens 或 primitives，浅色/深色主题下均正确渲染（[#167](https://github.com/BotHarness/BotHarness/issues/167)）。
- Computer 导出现在会在打包前优雅关闭浏览器（上限约 10 秒，超时回退为普通停止），且每次启动都会播种持久的 `~/workspace` 目录，因此迁移后的配置以已落盘的登录态与标签页打开，Bot 的工作文件也随归档一起走（[#154](https://github.com/BotHarness/BotHarness/issues/154)、[ADR-0062](docs/decisions/computer.md#adr-0062)）。
- 导出/导入期间，Computer 设置行与侧栏卡片会实时显示阶段与已用时，不再只有笼统的忙碌文案（[#154](https://github.com/BotHarness/BotHarness/issues/154)）。
- Computer 的设置行——导出目录、空闲停止、导出 / 导入——现在统一归入 BotHarness 设置页上自己的 **Computer** 分组标题下（[#154](https://github.com/BotHarness/BotHarness/issues/154)）。
- Channel 顶部标题改为悬浮在消息渐隐层之上的可点击名称安全岛，点击可打开右侧 Channel sidebar；右侧栏顶部也不再绘制分隔线（[#156](https://github.com/BotHarness/BotHarness/issues/156)）。

- Bot 图标选择改为「所见即所得」的卡片网格：每张卡片直接展示图标外观，选中的卡片以边框强调，不再用只显示名字的 selector（[#178](https://github.com/BotHarness/BotHarness/issues/178)）。

- BotHarness 文案全面跟随 DSH 语言，不再只有设置页：名册、分组管理、创建 PersonaBot、Channel sidebar entries、输入框与活动状态在英文界面下都显示英文（[#184](https://github.com/BotHarness/BotHarness/issues/184)）。

- 应用侧边栏的 Bot 模式切换按钮更高、图标与文字更大：再次点击整行会退出 Bot 模式，hover 时右侧出现设置齿轮，点击直接打开设置对话框的 Bot 分区（[#177](https://github.com/BotHarness/BotHarness/issues/177)）。

- BotHarness 有了自己的 Bot 图标：应用侧边栏的「BOT 模式」入口与 Bot 设置分区的导航项默认显示 DeepSeekBot 吉祥物（含亮/暗两套图），新增的「Bot 图标」行可在吉祥物、简约版、生成形象与通用机器人图标之间切换（[#178](https://github.com/BotHarness/BotHarness/issues/178)）。

- BotHarness 的偏好设置移入设置对话框中专属的 Bot 分区——界面动效与 BOT 列表排序两行从原生「通用设置」移出，Computer 的设置、导出/导入与资源上限随后也会落在这里（[#177](https://github.com/BotHarness/BotHarness/issues/177)）。

- Computer 改为拉取上游 webtop 镜像（XFCE + Chromium），不再使用 BotHarness 自建的 Chrome 镜像，并以显式资源上限运行——默认 2 核 2 GiB 内存、swap 与上限相同、512 MB 共享内存、4096 进程，空闲 30 分钟自动停止，且都可按 Host 覆盖：镜像缩小约 470 MB，静置内存从约 2.4 GiB 降至约 1.15 GiB（[#150](https://github.com/BotHarness/BotHarness/issues/150)）。
- Computer 桌面改用适合观看的面板尺寸——更高的顶栏与更大的图标、更高的底部 dock；仅在默认配置上播种，人手工调过的面板不会被覆盖（[#150](https://github.com/BotHarness/BotHarness/issues/150)）。
- PersonaBot Agent 现在会加入 agent preset（默认 `standard`），Orchestrator 因此可通过 Memory 范围内的文件工具直接持久化记忆；不透明的原生工具经 Workspace Grant 边界请求 Human 一次性批准；Orchestrator 自行记录记忆、只把独立工作委托给 Assignment，而 Assignment 把值得记忆的内容回报给 Orchestrator，不写仓库（[#115](https://github.com/BotHarness/BotHarness/issues/115)）。
- Orchestrator 现在不必等待 Assignment 结束：`create_assignment` 立即返回 Session id；continuity key 会复用空闲的 Assignment 而不是再建一个；Assignment 的报告与提问通过 Bot Inbox 到达，答复会恢复正在等待的 Assignment（[ADR-0059](docs/decisions/sessions.md#adr-0059)、[#180](https://github.com/BotHarness/BotHarness/issues/180)）。

- 创建 PersonaBot 现在会创建真实的 Git-backed Memory Repository，Orchestrator Session 直接在其中运行；重新打开仓库时不会把未提交的工作树改动自动提交（[#115](https://github.com/BotHarness/BotHarness/issues/115)）。
- 移除模型可见的 `memory_read`、`memory_search`、`memory_write`、`memory_list` tools；V1 对 DSH 原生文件工具执行 Grant 校验；Shell 等不透明调用在可用时需要 Human 对当前调用批准（[#115](https://github.com/BotHarness/BotHarness/issues/115)）。
- Session 在首次组装系统提示时会冻结其 persona：Human 对 `PERSONA.md` 的修改对新 Session 生效，运行中的 Session 保持原有的提示前缀（[ADR-0060](docs/decisions/memory.md#adr-0060)、[#115](https://github.com/BotHarness/BotHarness/issues/115)）。

- PersonaBot DM 与 group Channel 现在可从所有 roster navigation surface 中隐藏，并可通过可搜索的“更多 → 隐藏的频道”Modal 恢复；隐藏不会改变 pin、section、order、消息、PersonaBot 或 Memory 状态（[#137](https://github.com/BotHarness/BotHarness/issues/137)）。
- Channel 与 section 的右键菜单现在提供和拖拽一致的整理能力：section 可上移、下移、重命名或安全移除；任意 group Channel 与 PersonaBot DM Channel 均可置顶/取消置顶、移动到现有或新建 section、重命名或隐藏。重命名 DM 会同步 PersonaBot 显示名，但稳定内部标识保持不变；真正删除 Channel/PersonaBot 的语义继续由 [#138](https://github.com/BotHarness/BotHarness/issues/138) 解决（[#10](https://github.com/BotHarness/BotHarness/issues/10)）。
- group Channel 与 PersonaBot DM 现在都可通过右键菜单或拖拽置顶。空置顶区在静止时隐藏，仅在 Channel 开始拖拽后带 transition 展开；拖动置顶卡片会显示独立的虚线目标，只有放入该区域才会取消置顶并回到原位，拖到具体 Channel、section 或 section 间隙则取消置顶并保存预测线位置，普通列表空白处不再接受 drop。旧版 PersonaBot slug pin 也会迁移为 Channel ID（[#10](https://github.com/BotHarness/BotHarness/issues/10)）。
- BOT mode 侧栏折叠后，现在会把所有已排序 Channel 投影到 36px rail：置顶 Channel 位于分隔线上方，普通 Channel 按与展开侧栏一致的 section/未分组扁平顺序继续排列；PersonaBot DM 保留头像，group Channel 使用 hash glyph，原生 hover card 显示身份信息与最新消息摘要（[#10](https://github.com/BotHarness/BotHarness/issues/10)）。

- Session 列表与 PersonaBot activity 改为通过显式、持久的 Session ownership 解析（含 fork 与 Subagent lineage），不再依赖 cwd 或 workspace 成员关系（[#80](https://github.com/BotHarness/BotHarness/issues/80)）。
- section header 现在可直接在该 section 内创建 group Channel 或 PersonaBot DM；新建 section、未分组 Channel 与 section 成员均默认出现在所属 scope 的第一位（[#10](https://github.com/BotHarness/BotHarness/issues/10)）。

### Fixed

- 已打开的 Profile 身份和频道连接器表会在身份／授权变化及接收连接成功或失败后自动刷新，无需手动刷新（[#855](https://github.com/BotHarness/BotHarness/issues/855)）。

- Host 重启后，原先正在执行的 Assignment 会向所属 PersonaBot 发送一条安全恢复通知，保留原报告、不自动重跑 Assignment；已处理通知在后续重启不重复生成（[#194](https://github.com/BotHarness/BotHarness/issues/194)）。

- Assignment 原生执行错误现在会向所属 PersonaBot 发送一条安全 Host 通知并释放 Continuity Key，保留原始进度报告，不自动重试或在重启后重放（[#194](https://github.com/BotHarness/BotHarness/issues/194)）。

- Human 取消正在运行的 Assignment 后，Bot Inbox 会收到一条 Host 来源通知，保留原报告与原生 Turn 引用且不自动重跑；已处理事实在重启后保留（[#194](https://github.com/BotHarness/BotHarness/issues/194)，[ADR-0045](docs/decisions/sessions.md#adr-0045)）。

- 修复 Slack 频道连接器与成员提醒误显示 Lark 专属文案或默认值 ([#845](https://github.com/BotHarness/BotHarness/issues/845)).

- Assignment 答复在原生 Inbox 接收后才清除原问题；可证的投递准备失败保留重试入口，结果不明仍显示待修复，旧答复不会清除新问题（[#812](https://github.com/BotHarness/BotHarness/issues/812)）。

- Human 收件箱操作按钮与条目统一展开双列详情；标题独占首行，摘要与操作放在第二行，紧凑入口弹窗加宽（[#812](https://github.com/BotHarness/BotHarness/issues/812)）。

- 空闲 Assignment 的继续执行和按 key 复用现在遵守与新建工作相同的 Profile 并发上限，容量满时保留尚未答复的问题 ([#811](https://github.com/BotHarness/BotHarness/issues/811))。
- Channel sidebar 编辑时不显示展开箭头，整行可拖动；拖动时即时预览草稿顺序并显示清晰插入线，标签区域可接收落点，取消拖拽恢复拖动前的草稿（[#808](https://github.com/BotHarness/BotHarness/issues/808)）。

- 修复 Container Computer 全新 home 存储首次启动时的面板尺寸，保留已有自定义偏好，并使用实际配置的存储（[#797](https://github.com/BotHarness/BotHarness/issues/797)）。

- 修复 Browser Stop 与空闲关闭的授权撤销：先撤销受影响 Session 的权限，再清理资源，待审批的旧请求无法重启已停止的 profile；清理失败时保留可见的停止重试入口，后续空闲清理仍可重试（[#768](https://github.com/BotHarness/BotHarness/issues/768)）。

- 更新完整 IM fork 的固定资格版本：释放收件 Consumer 或替换 Provider 后，拒绝返回正在读取的群／话题上下文；保留附件、回显与独立回复身份能力，无需等待上游合并（[#789](https://github.com/BotHarness/BotHarness/issues/789)）。

- PersonaBot 并发工具 Activity 现在先排序不透明详情引用再限制数量，使同一活跃集合不受事件到达顺序影响（[#123](https://github.com/BotHarness/BotHarness/issues/123)）。

- Group Profile 的成员消息活跃使用外部平台与来源群名称，同一来源的发送人合并统计，不同来源分别显示（[#769](https://github.com/BotHarness/BotHarness/issues/769)）。

- 折叠应用侧栏 Rail 中的 PersonaBot 数字头像徽标完整显示，首行与置顶频道不再被裁切，同时保持原生侧栏滚动行为（[#744](https://github.com/BotHarness/BotHarness/issues/744)）。

- macOS Local Computer 在 driver 空闲过期后可继续取得新的观察，旧 snapshot 和 element token 仍保持失效（[#713](https://github.com/BotHarness/BotHarness/issues/713)）。

- Computer Audit 将 driver 返回的工具失败正确记为错误，截图或窗口请求被拒绝时不再显示成功，且不记录观察内容（[#708](https://github.com/BotHarness/BotHarness/issues/708)）。

- Inbox 的来源头像始终位于操作行最右侧；修复项的 Bot Inbox 维护入口移入详情，不再额外占用列表按钮 ([#687](https://github.com/BotHarness/BotHarness/issues/687)).

- Inbox 详情改为通过贴合消息上下沿的控件分别加载历史／较新内容，悬停或聚焦消息即可精确跳转来源；“移除”会持久隐藏该项，但不回答或授权原请求（[#687](https://github.com/BotHarness/BotHarness/issues/687)）。

- Inbox 列表的“选择工作区”现在直接打开同一个 DSH 文件夹选择器，不展开事件详情；其他回应操作使用独立弹窗，取消后仍可再次打开，已解决的请求不会误触发授权（[#687](https://github.com/BotHarness/BotHarness/issues/687)）。

- Computer 设置可正确调用原生目录选择器，授权导出后保存目标目录供后续导入使用；选择器不可用时仍可手动输入路径（[#166](https://github.com/BotHarness/BotHarness/issues/166)）。

- 活动实时传输失败时，通过限频快照查询恢复 Bot 状态；重连与修订跳号同步恢复侧栏及输入框，连接错误不会显示成 Bot 活动状态（[#121](https://github.com/BotHarness/BotHarness/issues/121)）。

- 修复新 DM 或群提及并入活动回合时，Memory 编辑被静默并入基线而漏掉通知的问题；有界变更摘要现在进入该回合的 Bot Inbox，并随回合结果处理（[#528](https://github.com/BotHarness/BotHarness/issues/528)）。

- Browser entry 开启 Access 后自动展开，以标题和 URL 置顶 Bot 当前标签；关闭跟随后固定预览标签，不改变 Bot 的工作页（[#492](https://github.com/BotHarness/BotHarness/issues/492)）。

- Browser 文件上传使用实际打开选择框的附件字段，省略 ref 时使用第一个文件字段；上传审计记录文件名与大小，失败时隐藏 Host 完整路径（[#491](https://github.com/BotHarness/BotHarness/issues/491)）。

- PersonaBot Orchestrator 可通过既有提醒工具设置和恢复 Human 私聊、Bot 私聊及群内提及的投递方式；即时接收不变，Profile 可查看带 Bot 操作者的修订 ([#528](https://github.com/BotHarness/BotHarness/issues/528)).

- 修复多个 PersonaBot 首次并行使用共享 Browser profile 时的重复启动：并发请求会等待同一次 Chrome 启动，失败后可重新尝试（[#463](https://github.com/BotHarness/BotHarness/issues/463)）。

- 修复 Human 关闭 Bot Browser 标签后的恢复：CDP Session 已失效时会清除已关闭的当前标签，并提示选择或打开另一个自有标签（[#463](https://github.com/BotHarness/BotHarness/issues/463)）。

- PersonaBot Profile 现在可正确保存 Human 私聊、Bot 私聊和群内提及的投递设置；切换并入活动回合或排为独立回合会生效，并在重启后保留（[#528](https://github.com/BotHarness/BotHarness/issues/528)）。

- 后台 Bot Browser 标签页现在会在原生鼠标和键盘输入前准备焦点，无需唤起 Human 前台窗口；搜索可在任何截图或滚动之前打开第一条结果（[#462](https://github.com/BotHarness/BotHarness/issues/462)）。

- Browser 动作与导航遇到页面持续 15 秒未就绪时，现在返回可读超时错误，并要求 Bot 先观察，再决定是否重试可能已经发生的动作（[#462](https://github.com/BotHarness/BotHarness/issues/462)）。

- 阅读较早消息时发送 DM 会保留阅读位置；跟随最新对话时，Bot 活动提示展开后新消息仍完整可见（[#120](https://github.com/BotHarness/BotHarness/issues/120)）。

- Human 暂停前已开始的 Browser 截图，会在生成或原生附件处理期间控制状态改变时被拒绝，避免未完成图片在接管后返回模型（[#461](https://github.com/BotHarness/BotHarness/issues/461)）。

- 关闭 Browser Access 会取消正在等待的调用，并拒绝已撤销注册的未完成或排队调用；重新开启权限也不会恢复旧调用，已有 Bot Browser 标签页仍保留给 Human 使用（[#460](https://github.com/BotHarness/BotHarness/issues/460)）。

- DM 活动现在根据真实 Host Session 投影同步更新侧栏与输入框；活动 Turn 显示思考或工作并在结束后恢复空闲，消息回执继续独立显示处理结果（[#536](https://github.com/BotHarness/BotHarness/issues/536)、[#120](https://github.com/BotHarness/BotHarness/issues/120)）。
- Browser 上传现在会使用观察到的文件输入框 ref，将文件放入指定字段，避免多输入框页面误传到其他字段，让目标表单可以继续完成（[#652](https://github.com/BotHarness/BotHarness/issues/652)）。

- 群聊退出现在明确返回已提交变更或 `not-member` 幂等无变更；缺失 Channel 和非群聊目标明确失败，重复或被拒绝的请求不再被描述为一次新退出（[#571](https://github.com/BotHarness/BotHarness/issues/571)）。

- Browser 滚动改为在视口中心发送原生滚轮事件，Bot 可以滚动中心位置的独立内容区或普通页面，并观察结果后继续操作（[#647](https://github.com/BotHarness/BotHarness/issues/647)）。

- Browser 输入会在改变值、焦点或事件前拒绝只读与禁用的 input、textarea，包括原生 fieldset 禁用继承；Bot 保留当前标签页并可继续填写可编辑字段（[#644](https://github.com/BotHarness/BotHarness/issues/644)）。

- Browser 按键现在可以执行原生焦点切换、文本编辑和表单提交；不支持的按键会返回可重试的错误，而不是报告成功 ([#640](https://github.com/BotHarness/BotHarness/issues/640)).

- Browser 导航失败现在返回可重试的 Tool 错误并记录错误 Audit；新建失败的标签页会清理，已有当前标签页仍可观察并重试 ([#627](https://github.com/BotHarness/BotHarness/issues/627)).

- 修复 Session 历史缺失时模型 token 统计被清空的问题：重启与校准保留日汇总，持久去重防止重复回放，归档保留用量，彻底 Purge PersonaBot 清理其统计（[#502](https://github.com/BotHarness/BotHarness/issues/502)）。旧汇总作为保留基线迁移；无法确认是否已计入的升级前调用不会单独补计。
- Bot 选择已被 Human 关闭的 Browser 标签页时，会保留另一当前工作页及其预览，并移除失效标签页、提示恢复方式；临时查询失败不会改变当前选择 ([#623](https://github.com/BotHarness/BotHarness/issues/623)).

- Human 点击 Resume 后，Browser 页面操作必须先完成一次新的观察；Pause 期间或 Pause/Resume 切换前的读取不能让 Bot 继续操作 Human 已修改的内容（[#600](https://github.com/BotHarness/BotHarness/issues/600)）。
- 被拒绝的 Browser 工具尝试现在也会生成一条带 Bot、Session 与角色归属的 Browser Audit 错误记录，覆盖授权、Access、Pause 与 Resume 后重新观察检查；输入文本和上传路径仍使用既有脱敏摘要（[#604](https://github.com/BotHarness/BotHarness/issues/604)）。
- Browser Profile 的保留名 `.` 和 `..` 会在保存或重置工作前被拒绝，保留当前标签与 Pause 状态；已存无效名称仍沿用 runtime 的默认 profile 回退（[#611](https://github.com/BotHarness/BotHarness/issues/611)）。

- 修改 PersonaBot 的 Browser Profile 后，会清空旧标签页选择与 Pause 状态，让 Bot 可以在新分配的 profile 中开始工作，不必恢复旧 profile 的操作（[#595](https://github.com/BotHarness/BotHarness/issues/595)）。

- 关闭再开启 Browser Access 后，PersonaBot 保留原有工作标签页与当前页；Access 关闭期间浏览器工具仍不可用（[#591](https://github.com/BotHarness/BotHarness/issues/591)）。

- 修复打开 Bot 浏览器：唤起归属此 Bot 的预览标签页并恢复最小化窗口，无存活工作页时创建并复用一个归属此 Bot 的空白页 ([#584](https://github.com/BotHarness/BotHarness/issues/584)).

- Browser 每次重新观察都会以独立的 ref 替换上一次标记，旧 ref 不再因页面变化而误点另一个控件；role-less 点击目标在重复观察时仍会出现，旧 ref 返回可读的重新观察提示（[#579](https://github.com/BotHarness/BotHarness/issues/579)）。

- PersonaBot 的旧模型选择仅在匹配唯一可用 provider 时迁移；有歧义或不可用的路由会停止新请求，并引导 Human 在 Profile 修复模型预设，不会自动切换 provider（[#500](https://github.com/BotHarness/BotHarness/issues/500)）。
- 排队的 Browser 动作在真正开始执行时重新检查 Browser Pause 和 Browser Access；Human 暂停或关闭权限会拦截已在队列等待的动作，暂停期间仍可观察页面（[#569](https://github.com/BotHarness/BotHarness/issues/569)）。

- 截图现在同时报告图片尺寸与视口，设备缩放不为 1（例如 Retina 的 2x）时坐标点击会给出精确换算；视口校验改为半开区间（[#538](https://github.com/BotHarness/BotHarness/issues/538)）。

- 浏览器观察现在能找到编辑器容器内的无角色工具栏控件，并为没有标签的控件生成带位置的名称（`div @x,y`）；视口外的坐标点击会以"重新截图"错误失败；截图会报告视口尺寸，坐标与图 1:1 对应（[#530](https://github.com/BotHarness/BotHarness/issues/530)）。
- Computer 查看器在连续三次采样丢失画面后会重挂流；自动重试最多三次，之后显示「暂无画面」与手动重连入口，手动重连可恢复实时桌面（[#456](https://github.com/BotHarness/BotHarness/issues/456)）。
- 可恢复的浏览器工具错误（例如页面尚未出现文件输入框）不再让 PersonaBot 丢失当前标签页并重开新标签；只有标签页真正关闭才会清空记账；`browser_upload` 在点击上传控件后会短暂等待页面创建文件输入框（[#523](https://github.com/BotHarness/BotHarness/issues/523)）。
- Human 打开 Bot Browser 后不会再出现"刚打开就自动关闭"：Browser entry 的打开、观看实时画面与接管都计为活动，空闲巡检只停止真正空闲的浏览器（[#486](https://github.com/BotHarness/BotHarness/issues/486)）。
- Bot Browser 启动时不再暴露自动化标记（`navigator.webdriver` 为 false），因此在 Google、X 等拒绝自动化浏览器的站点上，Human 可以正常登录（[#483](https://github.com/BotHarness/BotHarness/issues/483)、[ADR-0089](docs/decisions/browser.md#adr-0089)）。
- PersonaBot 活跃度热力图的提示框现在会贴近悬停或键盘聚焦的日期格子，在宽屏资料页和紧凑卡片中都不再横向漂移（[#478](https://github.com/BotHarness/BotHarness/issues/478)）。
- Computer 查看器现可通过新版 Selkies 的 `/api/websockets` 端点连接桌面，同时保留旧路径；启动后不再一直停留在「连接中」（[#451](https://github.com/BotHarness/BotHarness/issues/451)）。
- Channel 输入框现在可将粘贴的图片和文件加入现有附件队列，以正方形缩略图展示图片并可打开原图灯箱，同时在发送前后将其他文件呈现为紧凑的文件类型 chip；添加媒体按钮与占位文字在浅色、深色主题下更容易辨认（[#433](https://github.com/BotHarness/BotHarness/issues/433)）。
- 切换 Channel 或打开 PersonaBot 私聊时，已展开的右侧 Channel sidebar 现在会保持原位；下一段对话加载期间，Channel 主区域不再左右跳动（[#430](https://github.com/BotHarness/BotHarness/issues/430)）。
- 已打开过的 Channel 现在会立即显示缓存的历史消息与侧栏内容，并在后台刷新；首次打开时，Channel 主区域、应用侧栏及 Channel 侧栏会显示骨架占位（[#434](https://github.com/BotHarness/BotHarness/issues/434)）。
- Channel 输入框现在按一次 Shift+Enter 就会显示完整空行；单行长文字达到换行临界宽度时，输入区也不再反复收缩、展开（[#393](https://github.com/BotHarness/BotHarness/issues/393)）。

- Bot 创建的群聊入群申请，以及 Human 同意或拒绝后的通知，现在会送达收件 Bot 的收件箱并完成 Orchestrator 回合，不再滞留于「需要修复」（[#367](https://github.com/BotHarness/BotHarness/issues/367)）。
- PersonaBot 归档期间发送的群消息仍保留在 Channel 历史中，但不会为该 Bot 新建 Inbox Admission 或唤醒；其他活跃成员继续独立收件（[#47](https://github.com/BotHarness/BotHarness/issues/47)）。
- 撤销工作区授权后，PersonaBot 私聊里待处理的原生工具审批卡立即失效并收起操作按钮；授权列表不再等待其他侧栏资料；授权操作若等待超时，会提示并恢复操作入口，不能再批准已撤销权限下的调用。已经开始的调用可能完成，后续 Assignment 访问仍被阻止（[#116](https://github.com/BotHarness/BotHarness/issues/116)）。
- PersonaBot 可用只读的 `ls -la` 命令直接列出自己的记忆目录，不再被审批卡打断；其他 Shell 命令仍通过 Channel 审批（[#298](https://github.com/BotHarness/BotHarness/issues/298)）。
- 群聊中已选的 @PersonaBot 现在只在输入框和已发送消息正文原位显示，退格可整块删除；Orchestrator Session 中保留 Bot 文本，不再误显示为 DSH 文件图标（[#254](https://github.com/BotHarness/BotHarness/issues/254)）。

- 创建 PersonaBot 时若找不到 Git，现在会明确提示安装并将其加入 PATH、重启 DeepSeek Harness 后重试，失败也不会留下半成品身份（[#268](https://github.com/BotHarness/BotHarness/issues/268)）。
- 修复 Windows 上全新 BotHarness 数据库的初始化；官方 DSH RC2 Desktop 现可添加本地工作区并创建 PersonaBot，不再因此进入恢复模式（[#266](https://github.com/BotHarness/BotHarness/issues/266)）。
- Orchestrator 或 Assignment 回合失败时，PersonaBot 私聊会留下持久的本地化提示和 DSH 错误码；提供方原始报错与 Session 身份按需展开，密钥与余额问题可直接打开模型设置（[#116](https://github.com/BotHarness/BotHarness/issues/116)）。

- 修复目录选择器被拒绝（如 Web 部署）时 Computer 的端到端导出：导出目录回退到内置默认（`~/Desktop/BotHarness Exports`，无 Desktop 时为 `~/BotHarness Exports`）并只读展示、无需输入路径；设置 scope 仍为空时行内持续跟踪该 Host 解析路径（打开目录 / 导出 / 导入对其保持可用）；选择器失败后直接切到该固定目录继续导出；导出完成后自动在宿主机文件管理器中打开目录。在有选择器的部署上，保存手工路径有进行中状态与成功/失败提示，相对路径会被明确拒绝，Host 拒绝写入时会显示错误而不是假成功（[#154](https://github.com/BotHarness/BotHarness/issues/154)）。
- 本地 QA 启动器现在会识别已有的 DSH profile 凭据，并可一次性将 DeepSeek 密钥迁入受保护的本机共享来源；之后每个由 AX 启动的新 profile 都无需重新填写密钥。AX 指南要求以真实 DM 回复验证可用性（[#218](https://github.com/BotHarness/BotHarness/issues/218)）。

- Human Channel 消息发送失败后会保留明确的失败气泡；点击重试会把原文与附件恢复到输入区，由 Human 再次确认发送；Client message ID 同时保证响应丢失后的 Host 重试不会重复落盘（[#206](https://github.com/BotHarness/BotHarness/issues/206)）。
- 从回复引用定位到较早历史后，现在可通过正常向下滚动持续加载 newer pages，直到回到最新消息（[#207](https://github.com/BotHarness/BotHarness/issues/207)）。
- 已提交的 Channel placement 变更会让其他已打开窗口刷新 roster；拖拽预览仍只存在于当前窗口，远端窗口只重读权威提交状态（[#208](https://github.com/BotHarness/BotHarness/issues/208)）。
- PersonaBot Orchestrator 现在可通过附件引用按需读取 Channel 图片；可信 Host 会先校验成员关系、消息引用、MIME 与大小，不再让模型猜测宿主文件路径，也不会把所有历史图片自动塞入上下文（[#209](https://github.com/BotHarness/BotHarness/issues/209)）。
- 多行 Channel 输入区现在将上方整行留给输入框，把附件与发送按钮固定在底部 footer；只有从单行首次展开为多行时播放动效，后续逐行增高立即完成（[#148](https://github.com/BotHarness/BotHarness/issues/148)）。
- 修复新建 PersonaBot 自动打开 DM 后首条消息无法发送的问题；现在无需重新选择 Bot 或刷新页面即可发送（[#186](https://github.com/BotHarness/BotHarness/issues/186)）。
- PersonaBot DM 现在会随 Orchestrator 显式 `channel_send` 的生成过程预览回复，并在提交后替换为正式 Channel 消息；其他已提交消息也无需刷新即可显示，重连会补回遗漏的历史（[#141](https://github.com/BotHarness/BotHarness/issues/141)、[ADR-0054](docs/decisions/messaging.md#adr-0054)）。
- turn 运行期间不再把进行中的 side effect 报告为 `needs-repair`；被中断的 attempt 在启动时统一对账（已有 side effect → 需修复，否则可重试）（[#115](https://github.com/BotHarness/BotHarness/issues/115)）。

- 修复置顶 Channel 拖到指定未分组位置时的重复 `topOrder` 项：现在会先移除 pin 前保留的旧位置，再插入预测线位置，取消置顶与移动会一起提交，不再回到原位（[#10](https://github.com/BotHarness/BotHarness/issues/10)）。
- 隐藏频道恢复 Modal 现在遵循 DeepSeek 原生 380px 宽度与 24px 内边距，收紧搜索框与列表间距及行高，按最近隐藏优先排列，并为搜索增加 180ms debounce；section 中除 Channel 行以外的整个区域（包括名称 label）均可打开 section 右键菜单（[#10](https://github.com/BotHarness/BotHarness/issues/10)、[#137](https://github.com/BotHarness/BotHarness/issues/137)）。
- 让 PersonaBot DM Channel 与 group Channel 遵循相同的 section、未分组位置、拖拽和移动规则，同时保留带头像的联系人行（[#56](https://github.com/BotHarness/BotHarness/issues/56)）。
- 修复 flat order 的拖拽提交，使未置顶的 PersonaBot DM 能像 group Channel 一样持久地放在列表最顶端或两个 Channel section 之间（[#56](https://github.com/BotHarness/BotHarness/issues/56)）。
- Channel 消息发送不再等待 PersonaBot 的 Orchestrator turn：Human 消息立即回显，可在 bot 工作中继续发送，并以 Bot Inbox 的形式入队、按序处理（[#140](https://github.com/BotHarness/BotHarness/issues/140)）。
- 修复 Computer 的 Chromium 在停止→启动后丢失标签页：桌面启动时自动打开浏览器并恢复上次会话，标签页在重启后与导出→导入后一样回来（[#150](https://github.com/BotHarness/BotHarness/issues/150)）。

- 修正 Channel 附件发送说明，明确现有有界读取与本地结果导入工具，让 PersonaBot 能沿用文件操作流程而不再引用不存在的工具（[#677](https://github.com/BotHarness/BotHarness/issues/677)）。
- 将 checked IM 的来源不存在与回复权限拒绝保留为明确失败，避免误记为结果未知；真正未知的发送与历史已记录结果保持原状（[#855](https://github.com/BotHarness/BotHarness/issues/855)）。

### Documentation

- 记录已接受的 Bot Marketplace 顺序，先作为 GitHub 索引目录上线：仓库通过 `botharness-bot` topic 加入，Cloudflare Worker/D1 抓取后在 harness modal 中搜索，安装复用 Git URL 创建 Bot；账号、上传、收藏与导入计数放到第二阶段（[#18](https://github.com/BotHarness/BotHarness/issues/18)、[ADR-0131](docs/decisions/marketplace.md#adr-0131)）。

- README 与 npm 页面与像素风官网保持一致：分享卡片、桌面端与命令行安装、已支持的 IM 平台、像素头像与社区入口（[#895](https://github.com/BotHarness/BotHarness/pull/895)、[官网](https://deepseekbot.botharness.ai)）。

- 记录已接受的 PersonaBot／Channel 删除契约：默认不勾选的记忆清除选项与直接打开文件夹、保留历史的 Channel 删除，以及 Profile 恢复所需的真实 Purge Ledger 前置实现；运行控件仍由后续实现交付（[#138](https://github.com/BotHarness/BotHarness/issues/138)，[ADR-0130](docs/decisions/bots.md#adr-0130)）。

- 新增 Channel sidebar 双语章节，以七个图文子页面说明记忆文件与历史、所属会话、Bot 收件箱、工作区授权、本地群管理和显示设置（[#893](https://github.com/BotHarness/BotHarness/issues/893), [教程](docs/channel-sidebar/index.md)）。

- 更新 Discord 接入说明，记录已合并 QA 版本、有界发送中断／恢复证据、代理操作界面的 E2E 截图、真实 Gateway 重投且无重复入箱／回复、原生拒绝检查及仍待完成的资格路径（[#855](https://github.com/BotHarness/BotHarness/issues/855)，[验证记录](docs/dev/verification/discord-855-mention-reply.md)）。

- 新增公共 npm 插件图文安装、API 与各 Bot 模型配置、非 IM 设置参数教程，并把快速开始调整为用户安装路径；已使用 DSH 0.2.0 RC1 和 deepseekbot 0.1.0-alpha.1 实际验证（[#887](https://github.com/BotHarness/BotHarness/issues/887), [教程](docs/installation.md)）。

- 记录 Profile 备份／恢复／迁移 UX 提案，明确校验、修复与显式激活；UX 已验收，运行实现另行跟踪 ([#76](https://github.com/BotHarness/BotHarness/issues/76), [提案](docs/proposals/profile-portability-ux.md))。

- 新增带真实截图的双语 Slack 连接指南，说明应用配置、身份绑定、频道授权与原话题回复验证（[#874](https://github.com/BotHarness/BotHarness/issues/874)、[指南](docs/slack-connection.md)）。

- 记录 npm prerelease 的产物准备与明确发布路径，包括完整性校验、依赖顺序和部分发布恢复；不宣称已经公开发布（[#866](https://github.com/BotHarness/BotHarness/issues/866), [操作指南](docs/npm-prerelease.md)）。

- 补充 npm 版本已部分发布后 main 推进时的显式恢复流程，保留原审阅 source，并拒绝与公开版本字节冲突的产物（[#877](https://github.com/BotHarness/BotHarness/issues/877)、[操作指南](docs/npm-prerelease.md)）。

- 记录固定源码的 Discord @ 收件／回复预检查与尚缺的真实 App 验证；Discord 能力表继续保持未验证，运行行为不变（[#855](https://github.com/BotHarness/BotHarness/issues/855)，[integration guide](docs/dev/guides/im-provider-integration.md)）。

- 整理已验证的 Lark／Slack IM 接入边界与后续平台可复用的资格验证流程 ([#845](https://github.com/BotHarness/BotHarness/issues/845)).

- 新增 Lark / 飞书新手配置指南，含真实后台与已连接 Profile 的压缩 WebP 截图、带中英文字幕的分步视频，以及已验证单次安装、身份绑定、群授权和消息来源核验步骤（[#814](https://github.com/BotHarness/BotHarness/issues/814)、[指南](docs/lark-connection.md)）。

- 新增已核验的 [Assignment Report 批次指南](docs/dev/guides/assignment-report-harvest.md)，包含原生 harvest 证明、来源历史保留、Host 冷启动验收及 Human 来源导航核验（[#194](https://github.com/BotHarness/BotHarness/issues/194)）。

- 新增已核验的 [Assignment 停止与恢复指南](docs/dev/guides/assignment-stop-recovery.md)，说明待处理审批、持久 stopped 状态及 Host 重启后的新工作流程（[#81](https://github.com/BotHarness/BotHarness/issues/81)）。

- 基于真实 Docker 验证补充当前 Computer 部署与镜像选型、持久 workspace 及导出恢复边界（[#205](https://github.com/BotHarness/BotHarness/issues/205)，[报告](docs/research/2026-10-04-computer-image-spike-qualification.md)）。

- 定义 Avatar Family（形象家族）和 Avatar Appearance（保存外形），将可编辑外形、共享活动事实与 renderer 瞬时姿态分别归属；运行时行为未改变（[Context](GLOSSARY.md)、[ADR-0118](docs/decisions/bots.md#adr-0118)、[#743](https://github.com/BotHarness/BotHarness/issues/743)）。
- 在中英文 README 顶部加入压缩后的多 Bot 概念插画，明确标注插画，并保留真实产品截图（[#643](https://github.com/BotHarness/BotHarness/issues/643)）。

- 将早期里程碑 README 更新为双语产品截图介绍、当前源码预览配置与 Computer/Browser 授权（含 Auto-allow）与临时 fork IM 的明确交付边界（[#643](https://github.com/BotHarness/BotHarness/issues/643)）。

- 记录本地 Human 名称目标：插件内默认名、逐 Channel 的 roleplay 昵称，以及按稳定 ID 显示 Human／PersonaBot 当前名字的提及；运行时功能仍待后续切片（[ADR-0103](docs/decisions/messaging.md#adr-0103)、[#126](https://github.com/BotHarness/BotHarness/issues/126)、[设计](docs/architecture/botharness-architecture.md)）。

- 记录了已实测的 Lark 工作群提及与受校验话题回复契约、飞书/Lark 权限差异，并提供可复测沙盒和公开 E2E 证据；PersonaBot 入站接入仍属后续工作（[#78](https://github.com/BotHarness/BotHarness/issues/78)、[研究](docs/research/2026-09-20-feishu-message-edit-recall-events.md)）。

- 确定 Memory 及后续 Workspace／消息附件的原生文件打开菜单设计：明确操作所在 Host，附件作为可直接编辑的真实目标文件，不保留附件版本或因修改唤醒 Bot；附件迁移仍属后续切片（[ADR-0100](docs/decisions/workspaces.md#adr-0100)、[#572](https://github.com/BotHarness/BotHarness/issues/572)）。
- 明确活动中心由运行总览与个人 Human Inbox 组成，后者覆盖 Channel 未读、提及及卡片内回应；Human 在群聊中的「@所有 Bot」沿用普通直接提及的投递语义。运行时行为未改变（[#126](https://github.com/BotHarness/BotHarness/issues/126)、[#541](https://github.com/BotHarness/BotHarness/issues/541)、[#542](https://github.com/BotHarness/BotHarness/issues/542)、[ADR-0098](docs/decisions/inbox.md#adr-0098)、[ADR-0099](docs/decisions/messaging.md#adr-0099)）。
- 明确部署本地的模型预设在应用到 PersonaBot 时生成独立快照，以及按实际模型统计的 token 用量在普通 Session 删除后保留；运行时功能将由后续切片实现（[#488](https://github.com/BotHarness/BotHarness/issues/488)、[#39](https://github.com/BotHarness/BotHarness/issues/39)、[ADR-0093](docs/decisions/persistence.md#adr-0093)、[ADR-0094](docs/decisions/persistence.md#adr-0094)）。
- 将 in-harness Client 的 Channel 连续阅读、名册移动、DSH shell 集成及 HMR 交互约束整理成独立文档；运行时行为不变（[指南](docs/architecture/client-interaction-contracts.md)、[#452](https://github.com/BotHarness/BotHarness/issues/452)）。

- 记录 Browser use 设计：profile 级托管的 Bot Browser，配 per-PersonaBot 的 Browser Access、按会话的 Browser Authorization、脱敏 Browser Audit 与窗口级 Bot Tab；运行时行为由 tracer 交付（[#459](https://github.com/BotHarness/BotHarness/issues/459)、[ADR-0089](docs/decisions/browser.md#adr-0089)、[ADR-0090](docs/decisions/browser.md#adr-0090)、[ADR-0091](docs/decisions/browser.md#adr-0091)）。

- 记录跨设备 Memory 延续由 agent 原生 Git 与 Portability 承担；不新增第一方同步 Skill、Host 持有的远端或凭据处理，运行时行为不变（[ADR-0084](docs/decisions/memory.md#adr-0084)、[#398](https://github.com/BotHarness/BotHarness/issues/398)）。

- 记录 Computer Target 设计：共享 Computer 由 profile 级选择位置，默认 `local`（运行 DSH 的本机），headless 宿主（如 VPS）用 `container`；该项在 Bot 设置里一次设定，per-PersonaBot 的 Computer Access 仍在 Channel sidebar。Bot Screen 先是窗口级工作界面（每 Bot 一个工作区；实测为顺序语义），每 Bot 独立显示作为实验性开启项，其成本压缩手册收录于多显示 research（[#386](https://github.com/BotHarness/BotHarness/issues/386)、[ADR-0082](docs/decisions/computer.md#adr-0082)、[ADR-0083](docs/decisions/computer.md#adr-0083)）。

- 记录 Computer use 集成设计：采用官方 `ctx.computerUse` seam 与 BotHarness 自建 tool provider、精选工具面与渐进发现、PersonaBot 级 Computer Access（默认关、按会话作用域注入）、按会话的 Computer Authorization（含 profile 级自动允许开关）与脱敏 Computer Audit；运行时行为由 tracer 交付（[#386](https://github.com/BotHarness/BotHarness/issues/386)、[ADR-0079](docs/decisions/computer.md#adr-0079)、[ADR-0080](docs/decisions/computer.md#adr-0080)）。
- 明确群聊补读语义：直接 @ 或到期汇总会从同群待处理消息中有界地选取上下文，并为最早待处理消息保留份额；只有实际进入成功完成的 Orchestrator 回合的消息才算已处理，运行时行为已由 #364 交付（[ADR-0070](docs/decisions/inbox.md#adr-0070)、[ADR-0074](docs/decisions/inbox.md#adr-0074)、[ADR-0077](docs/decisions/inbox.md#adr-0077)、[#362](https://github.com/BotHarness/BotHarness/issues/362)）。

- 记录群组与 attention 设计：群成员以邀请为主并默认自动接受、四档 Channel attention（`all`/`digest`/`mentions`/`silent`）归 PersonaBot 所有（Human 可覆盖）、PersonaBot 自管 attention policy（安全闸门归 Host）、以 turn-time harvest 取代一事件一回合、Inbox 处理按 Source 类别而非平台分类（[ADR-0073](docs/decisions/messaging.md#adr-0073)、[ADR-0074](docs/decisions/inbox.md#adr-0074)、[ADR-0075](docs/decisions/inbox.md#adr-0075)、[ADR-0076](docs/decisions/inbox.md#adr-0076)、[ADR-0077](docs/decisions/inbox.md#adr-0077)、[#358](https://github.com/BotHarness/BotHarness/issues/358)）。

- 记录 Bot-to-Bot DM Channel、Human DM 中的 Bot 联系人 mention，以及 Bot 管理群聊邀请的后续协作设计；当前运行行为未改变（[ADR-0065](docs/decisions/messaging.md#adr-0065)、[#278](https://github.com/BotHarness/BotHarness/issues/278)）。

- 记录共享同一 GitHub 账号的 coding-agent task 如何认领 issue，并在 commit 与 PR 中保留可追溯的 task 标识（[#196](https://github.com/BotHarness/BotHarness/issues/196)）。

- 记录 Channel sidebar 为 Bot mode 的 scope 化右侧区域，采用统一注册、可折叠、按序排列的 entry seam，退役 PersonaBot navigation（[ADR-0053](docs/decisions/desktop-ui.md#adr-0053)、[#156](https://github.com/BotHarness/BotHarness/issues/156)）。

- 新增 canonical Release Ledger、双语一致性检查与贡献指南（[#100](https://github.com/BotHarness/BotHarness/issues/100)）。
- 记录规划中的 PersonaBot DM 导航，并将 application-defined Work 概念统一更名为 Assignment、Assignment Session、Assignment Agent 与 Assignment Directory；这是一项设计语言更新，不代表 UI 或 runtime 已经实现（[#109](https://github.com/BotHarness/BotHarness/pull/109)）。
- 发布双语 Development status 页面，将 DeepSeekBot 与 DSH Skill 的 release train 和 Changelog 明确分开（[#105](https://github.com/BotHarness/BotHarness/issues/105)）。
- 将 Memory 明确为 optional Git-backed Cordis Service，使 DM → Orchestrator → Assignment 主链不依赖 Persona 或 Memory（[ADR-0047](docs/decisions/memory.md#adr-0047)、[#74](https://github.com/BotHarness/BotHarness/issues/74)）。
- 通过真实原生 App／Bot 身份与错误服务器拒绝、新消息恢复和截图，完成开发源码 Discord @ 收件／回复首片资格验证；其他能力与产品 Provider 固定版本仍独立管理（[#855](https://github.com/BotHarness/BotHarness/issues/855), [验证](docs/dev/verification/discord-855-mention-reply.md)）。
- 把 DeepSeekBot 使用教程迁到官网（英文 [deepseekbot.botharness.ai/en/docs](https://deepseekbot.botharness.ai/en/docs/overview/)，中文 [/docs](https://deepseekbot.botharness.ai/docs/overview/)）；botharness.ai 上原来的每个教程地址都会跳到新站的同一篇，开发者文档仍留在 botharness.ai（[#914](https://github.com/BotHarness/BotHarness/pull/914)）。

## [Development] - 2026-09-20

汇总 DeepSeekBot 首个版本之前已经实现的基础能力与公开文档；这是开发历史，不代表已发布或可安装的版本。

### Added

- Human 可通过 DSH 应用菜单在 Host 上打开当前 Memory Repository、子目录及文件，显示文件位置、复制 Host 路径，或将完整当前文件下载到浏览器设备；普通文件选择仍使用内置阅读器（[#574](https://github.com/BotHarness/BotHarness/issues/574)、[ADR-0100](docs/decisions/workspaces.md#adr-0100)）。

- 创建 PersonaBot 时可选择空白记忆仓库，或用 HTTPS/SSH Git 地址导入。Host 先检查 Git，再利用现有凭证在暂存目录克隆；克隆成功后才创建 Bot，失败不会留下半创建的 Bot（[#298](https://github.com/BotHarness/BotHarness/issues/298)）。
- 新增持久的 PersonaBot identity、文件式 Memory 工具与 BOT mode 创建流程（[#22](https://github.com/BotHarness/BotHarness/pull/22)、[#98](https://github.com/BotHarness/BotHarness/pull/98)）。
- 新增 BOT mode Channel shell、roster sections、分 scope 排序与拖拽移动，并把陈列持久化到 Host（[#51](https://github.com/BotHarness/BotHarness/pull/51)、[#64](https://github.com/BotHarness/BotHarness/pull/64)、[#72](https://github.com/BotHarness/BotHarness/pull/72)、[#73](https://github.com/BotHarness/BotHarness/pull/73)、[#95](https://github.com/BotHarness/BotHarness/pull/95)）。

### Changed

- 让 plugin manifest、configuration path 与 client bridge 对齐已核验的 DSH contract（[#27](https://github.com/BotHarness/BotHarness/pull/27)）。

### Documentation

- 发布双语文档站、持续维护的 BotHarness 架构与产品术语，并为 plugin developer 提供稳定的 DSH/Cordis Context 与 Decision Tree（[#26](https://github.com/BotHarness/BotHarness/issues/26)、[#88](https://github.com/BotHarness/BotHarness/pull/88)、[#90](https://github.com/BotHarness/BotHarness/pull/90)、[#92](https://github.com/BotHarness/BotHarness/pull/92)）。
