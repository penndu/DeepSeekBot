# 用命令行创建 Bot

安装 `@botharness/tobs` 后使用 `tobs` 命令；安装兼容包 `deepseekbot` 后使用 `deepseekbot` 命令。本页保留 `deepseekbot` 示例，使用新包时将命令名替换为 `tobs`，其余参数相同。
安装命令见[安装指南](https://tobs.app/docs/installation/)。

`list` 返回的 Bot 摘要在有记录时包含 `lastActivityAt`（毫秒时间戳），来自本地用户可见的 Bot 消息或 Assignment 汇报。后续频道消息和重启不会覆盖它；缺省表示没有记录到活动，不会用创建时间或频道访问时间代替。已删除的 Bot 不会出现在 `list` 里，Web 仍保留它们的历史。

`deepseekbot create` 无需点击即可创建新的 PersonaBot：空白创建、从 Bot 包导入（目录或 zip，与[ Bot 打包导出](docs/bot-zip.md)形状相同）、或从 GitHub 导入。它为驱动 DSH 的外部编程智能体而建，因此输出以机器读取优先。

## 用法

### 外部联系人

```sh
deepseekbot external-contacts --bot-slugs support,sales --contact-status requested
deepseekbot external-contacts --search zhang --limit 50
deepseekbot external-contact-block support --contact <contact-id> --json
deepseekbot external-contact-unblock support --contact <contact-id> --json
```

省略 `--bot-slugs` 时包含你可以管理的所有 Bot。状态支持 `all`、`paired`、`blocked` 和 `requested`。`--search` 按联系人名称或平台用户 ID 匹配，不区分大小写。传入 `--limit`（1–200）或 `--cursor` 时，列表从最新开始按页返回，附带匹配总数 `total` 和下一页用的 `nextCursor`；每页最多约 256 KiB。不传时 Host 仍一次返回所有联系人。旧版 Host 会以 `invalid-input` 拒绝这些新参数。使用列表返回的联系人 ID。添加 `--as <member>` 可用该团队成员的身份执行。Host Owner 和具有 `bots.manageAll` 权限的成员可以管理所有 Bot。具有 `im.bind` 权限的成员可以管理自己 Bot 的联系人。平台提供跨 App 身份时，人员屏蔽覆盖该 Bot 的所有相关 App。若平台身份仅在 App 内有效，屏蔽也仅在该 App 内生效。取消屏蔽只移除人员屏蔽。现有 App 级屏蔽继续生效，由原有入口解除。

### 电脑双向关系

`relationships cancel <关系ID> --confirm` 仅在所属 Host 仍将关系视为待批准时取消提议。同步回复丢失但关系已激活时，返回 `relationship-already-active`，保留已批准关系及授权。浏览器取消登记时使用相同条件；清理回复不可用时不改为无条件重试。

私有隧道的浏览器 Client 复用原有线路准入与固定身份的 Noise 通道。浏览器通过 WebSocket 子协议传递准入，入口消费该信息后只转发固定的公开协议标记，token 不进入 URL。Docker 私有中继需要升级到匹配的服务端版本才能支持浏览器；本功能不会部署或更新运行中的中继。旧服务端拒绝该浏览器握手，原生与 CLI 的请求头通路保持原样。

使用 `route --device-file` 时，已认证的 Host 先验证新链接，CLI 再原子替换该 Client 的私密文件。新线路不含手动选定的线路时，返回 `relationship-route-preference-unavailable`，保留原文件。命令不输出设备凭据、密钥或线路准入信息。

Client 线路偏好检查或文件替换失败时，Host 线路可能已经更新。重试前先运行 `relationships list` 并检查私密 Client 文件；Client 文件失败不会回滚 Host。

私有 relay/隧道 admission 保存在 Host 既有受保护凭据 owner 中，`list`、发起结果及 CLI 登记输出不打印 token。固定身份的加密控制交换与当前 Client 的已认证 ticket 将其交给既有 Noise 配对路径。等待对端确认撤销时保留线路引用；确认后仅删除该关系引用。私密存储失败返回 `relationship-route-secret-unavailable`。Tailscale HTTPS 登记同样走固定 Noise，后续 Feed 沿用既有 Host client 线路策略。

`relationships` 通过已认证的本机 Host，使用与连接界面相同的审批所有者。每次 CLI 登记创建独立设备授权，本机 Host 不共享远端设备凭据。

关系管理属于当前 Owner：成员、Admin 的连接及 `--as` 均不能管理或登记 Host 关系。派生设备授权保留邀请创建时的 Owner Human；转移 Owner 后，旧邀请和旧 Owner 设备准入均失效。私有 Bot 和频道仍使用既有的逐 Human 访问检查。E1 在已发布 Team141–143 后追加迁移144；内部 Environment 预览数据库不属于支持的升级来源。

方向观测在 30 秒后过期，Host 重启后恢复为尚未验证；授权及已保存线路仍然保留。`list` 不建立网络连接。`sync` 独立验证本机出站方向，并请求已认证的对端验证其出站方向。缺少返回线路时保留已批准关系。在现有连接设置中准备 LAN、Tailscale 或隧道地址，再从可达一方执行 `sync`。恢复失效的对端地址时，用 `route` 提交对端的新链接；身份不符时保留原有固定身份。这些命令不签发新设备授权，也不启动线路进程；关闭连接设置不停止已准备线路。

| 命令                                                                                                 | 用途                                                                     |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `relationships list`                                                                                 | 读取持久化的对端、审批状态和待确认撤销。                                 |
| `relationships initiate <对端公钥> --link-file <私密文件绝对路径> --confirm`                         | 核对目标指纹后，用其现有配对链接请求双向访问。                           |
| `relationships approve <关系ID> <对端公钥> --confirm`                                                | 在接收方核对发起 Host 的指纹，批准双向访问。                             |
| `relationships sync <关系ID>`                                                                        | 完成审批并独立检查两个方向，通过固定身份的加密通道交换已准备线路。       |
| `relationships route <关系ID> --link-file <私密文件绝对路径> [--device-file <现有私密文件绝对路径>]` | 核对固定 Host 的新线路；可更新既有 CLI Client，保留设备 ID、密钥和凭据。 |
| `relationships enroll <关系ID> --device-name <名称> --out <新私密文件绝对路径>`                      | 为具名 CLI Client 登记并私密保存独立凭据；标准输出仅含 Host 和设备标识。 |
| `relationships disconnect <关系ID> --confirm`                                                        | 撤销派生访问，保留独立手机授权及远端数据；对方未确认时保留待撤销状态。   |

同账号发现复用环境面板的 Host owner：

| 命令                                                                                    | 用途                                                            |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `relationships account-discover`                                                        | 启动有界的已验证发现，不等待所有 Host，后续可分别读取成功结果。 |
| `relationships account-status`                                                          | 读取当前账号代际及允许自动登记 Client 的有效关系。              |
| `relationships account-enroll <关系ID> --device-name <名称> --out <新私密文件绝对路径>` | 仅通过当前服务端已验证的账号来源，为 CLI Client 签发独立授权。  |
| `relationships enrollments`                                                             | 检查未确认、已确认及准确公钥待清理事实、截止时间与重试次数。    |
| `relationships enrollment-status <关系ID> <Client公钥>`                                 | 不确定响应后，读取准确的 Client intent。                        |
| `relationships commit-enrollment <关系ID> <Client公钥>`                                 | 幂等确认同一 intent 已私密保存，不生成另一个密钥。              |
| `relationships cancel-enrollment <关系ID> <Client公钥> --confirm`                       | 取消准确 intent 并重试有限的待清理工作，保留其他 Client。       |

`account-discover` 不把列表中的 Host 当成授权：双方独立核对账号注册、Host 身份、Noise 公钥和新鲜的已签名 transcript，保留原 pin 与主动断开抑制。完整证明也可为已有手动批准的 active 关系附加账号资格，保留其 ID、审批与授权；不会绕过待处理的手动审批。尚无该验证资格的手动关系仍需「在此 Client 使用」。退出账号停止发现及新自动登记，保留独立可用的授权与线路；准确公钥的减权清理仍可在退出后进行。Bot 协作独立授权。

每次新关系登记先保存来源端 unconfirmed intent；CLI 私密保存独立密钥后再确认，标准输出在 Host/设备 ID 之外报告 `enrollment: committed` 或 `pending`。待确认文件保留 `relationshipEnrollment.publicKey`，以便准确读回并重试。保留该文件，用同一 key 重试确认，不另建文件生成新 key。丢确认响应及 Host 重启后，确认仍幂等。未确认的十分钟截止后拒绝 commit，来源端保留待清理；已取消结果移除本次写入的私密文件。清理只撤销该关系及公钥对应的派生授权，也覆盖配对回复丢失的设备，并拒绝迟到 offer/redemption。跨重启最多自动重试八次，耗尽后仍可通过 `enrollments` 检查并显式重试。1,024 条生命周期记录满额安全拒绝，不淘汰未解决事实或仍有效的取消 tombstone。

受支持的 in-harness 桌面/Web Client 自动登记已验证账号关系，不切换环境范围、当前会话或 Settings Target。同源标签页用每 Host 的 Web Lock 复用一份 Client 授权；独立浏览器 context 使用各自的私密存储和授权。自动登记需要 Web Locks，缺失时在生成 key 前拒绝；既有 HTTP LAN 手动登记及线路更新，与所有凭据数组写入统一使用短 IndexedDB 原生事务，不另存凭据或租约，并保留其他 Host 及更新的设备代际。原生手机仍需逐 Host 明确登记；运行完整 owner Web Client 的手机浏览器属于 Web Client，UA 不是授权信号。原生手机不继承仍需单独真机验证。

用现有 `--host` / `--token-file` 选定准确的本机所有者。在另一台本机 Host 上执行 `enroll`，为其 CLI Client 独立登记；`device-probe --device-file <私密文件绝对路径>` 读取该 Client 的真实远端 Feed。手机不能通过设备网关调用关系登记。发起结果不确定时先读取 `relationships list`，不要盲目重发。

断开立即拒绝本机关系访问并撤销派生授权；对方离线时，`peerRevocationPending: true` 跨重启保留。仅针对准确关系的幂等撤销自动重试，最多八次、间隔上限一分钟，不重放普通变更。`list` 返回 `revocationAttempts`、`revocationRetryAt` 和 `automaticEnrollmentSuppressed`。达到上限后仍可检查待撤销记录；对已断开关系运行 `relationships sync <关系ID>` 可手动重试并重新开始有限自动重试。确认只作用于准确关系 ID 及固定公钥，迟到确认不能撤销新代关系；独立设备授权和远端数据保留。

主动断开后持久停止自动登记。重新连接需要新链接及具名双向审批，已取消授权不会复活；发起失败的内部清理不会被误认为用户主动断开。最多保留 32 个有效关系和 256 条历史记录；达到历史上限返回 `relationship-history-limit`，不删除待撤销事实或固定身份。Web Client 移除当前 Host 后回到「全部」并关闭其远端视图；用户主动移除有未保存设置的 Host 前可选择保存、放弃或取消，保存失败及取消均保留当前 Host。

验证独立 Client：使用不同的 `--device-name` 和两个新的私密文件分别登记。名称为 1–60 字符，默认 `CLI desktop`。在远端所属 Host 运行 `devices` 检查独立名称和设备 ID；用 `device-revoke <设备ID> --confirm` 撤销一个，再分别 probe 两份文件，只有该授权应失败。另保留一个独立配对设备一同验证。新关系不会恢复旧关系代际，登记前以 `relationships list` 选择准确的有效 ID。Web Client 通过「连接 → 电脑之间的连接 → 在此客户端使用」命名并取得独立授权；已登记的 Client 点击「打开频道」只切换目标，不重复签发。

### 可恢复的 Zip 上传与导入

连接手机使用的同一个已认证 Host，运行 `bot-zip-upload --from-zip <文件> --upload-key <稳定键> --host <地址>`。结果包含 `sha256`、`sizeBytes`、`offset`、`chunkBytes` 和 `expiresAt`。命令通过 `zipUploadBegin` 和 `zipUploadChunk` 上传，使用相同键和文件可继续已确认的分块。每块原始数据为 256 KiB，base64 请求封装后仍小于加密设备通道的 4 MiB 限制。

创建前运行 `bot-zip-preview --upload-key <键> --archive-sha256 <摘要> --archive-size <字节数> --host <地址>`。`zipUploadPreview` 校验完整压缩包并返回名称等信息、文件数、解压字节数、历史标志和 `standing` 用量（每份常驻文件的字符数与生效上限）。确认名称、可选 `--description` 和重复的 `--role` 后，使用相同来源参数运行 `bot-zip-import`，并增加 `--operation-key <稳定操作键> --name <名称>`。`zipImport` 通过既有导入 owner 创建一个 Bot 及其私聊，不启动模型或授予工作区权限。

导入响应丢失后，运行 `bot-zip-import-status --archive-sha256 <摘要> --operation-key <键> --name <名称>`，并原样携带可选描述和标签。`zipImportLookup` 不需要文件或上传会话。已完成回执在 Host 重启和上传过期后仍保留；重复 `bot-zip-import` 返回同一个 Bot 和私聊。相同操作键换摘要或元数据会被拒绝。未完成的上传过期后可明确重新传输，继续使用原导入操作键。

暂存区独立于 Bot 的权威存储。沿用桌面端的压缩包限制：压缩及解压大小均最多 100 MiB、20,000 个文件项。Host 最多保留八个并行上传、共预留 400 MiB，以支持多个大文件并限制磁盘占用；会话 24 小时过期，在开始上传时回收。在暂存期间，上传键绑定摘要和大小。相同分块可重试，内容改变、偏移错误和最终摘要不匹配均拒绝。不保证后台传输。认证凭据沿用私有 token 文件或环境输入，不出现在输出中，也不扩大 Tob 的 CLI 权限。

`deepseekbot browser-notification-clients` 列出在线 Client。`deepseekbot browser-notifications --client-id <id> --remote-host-id <id>` 读取该浏览器的本地选择和 revision。写入时加 `--expected-revision <revision> --patch-stdin`，从标准输入传入 `{"enabled":true,"preferences":{"approval":true,"question":true,"private-input":true,"reply":false}}`。命令使用提供页面的 Host 的现有认证及 Client 定向控制通道；Host 不保存浏览器选择或远程凭据。版本过期或远程不存在时明确拒绝。开启前须已在浏览器授予通知权限，否则返回 `notification-permission-required`；CLI 不弹出系统授权。页面关闭后，控制目标和提醒都会结束。 开启原先未启用的类型时，先通过共享 Inbox 读完全部通知分页，完整基线就绪前保持旧选择；写入成功才是启用边界，此前条目静默，此后的群回复和 DM 可提醒。部分页失败返回 `notification-baseline-unavailable`，UI 基线的十秒期限返回 `notification-baseline-timeout`。CLI 写入还将既有 appearance relay 的请求期限（当前八秒）和取消信号传到同一 owner，并在落盘前再次检查；relay 超时或卸载后，迟到分页不能写入，已过期的通知命令不发送迟到回执。切换 Host、关闭设置、移除配对、权限丢失或释放页面会取消待完成的启用（`notification-activation-cancelled`），迟到结果不能落盘。拒绝后显式重试；页面仍订阅时，正常共享 Host Feed 观察继续。

`deepseekbot phone-notifications --metro-port <端口> --target-id <精确ID> --device-name <精确名称>` 在已分配的 Expo development client 中读取现有手机偏好 owner。加 `--preferences-stdin`，仅传入四类布尔值，由同一 owner 持久化并复制到全部已配对 Host。前提是共享设备 batch/lease、运行中的 loopback Metro inspector、精确且唯一的目标、开发版 app ID、`__DEV__` 和唯一已初始化的 owner。命令不直接写存储、不新建 owner、不弹系统授权、不把 Host 副本当手机选择。单个 JSON 分别返回 `saved`、`syncStatus`（`complete`/`pending`）、`syncing` 和 `failedHostIds`。断开/超时后的写入结果未知，应先重新读取再决定是否重试。目标缺失/歧义、release、owner 未就绪及传输失败均返回明确错误码；写入是否已开始按下段区分。**该 AX 路径仅限 development client，release 不可用，也不代表 release CLI parity 或原生 QA 已通过。** 原生真实运行仍交外部统一批次验收。

手机命令通过 inspector 显式等待 JavaScript Promise 完成，不依赖 Hermes 执行 CDP 的 `awaitPromise`。连接后，启动操作、轮询和取结果共用一个 20 秒期限。每次请求使用唯一的临时结果槽，取走结果或取消时删除；debugger 断开后由运行时的 20 秒到期清理兜底，迟到完成不能重建槽。运行时到期清理需要应用的 JavaScript 事件循环运行；应用暂停时，定时器恢复后执行清理。只有通过结构校验的手机 owner 结果才算成功，Promise 内部字段或不合规响应返回 `inspector-result-required`。传输层无法撤回 owner 已开始的写入，因此超时仍表示写入结果未知，不能据此认定未改变；重试前先读回。命令自身也会区分这些结果：可能已经发出的写入若无法取得结果，会保留底层错误码，并明确提示写入结果未知、先不带 `--preferences-stdin` 读回；只读失败和确定发生在写入前的拒绝不使用该提示。

`deepseekbot activity --notifications [--limit 1..100] [--cursor <游标>] [--source all|bot|native]` 使用 Host 现有 `humanAttention` 的通知发现模式。遍历全部返回游标，取得 Host 判定的待办、未读群提及/回复和普通未读 DM 回复。它独立于 Activity 的 mentions-first 分页窗口，不可混用筛选条件；只有 `--source` 例外：`all` 把 Owner 的原生会话请求加在第一页、与 Bot 条目并列，`native` 只返回这些原生请求（不含 Bot 待办、回复和 DM 回复）；两者都只在 Host 的“会话请求进入活动”开启时生效。响应须有 `notificationVersion: 1`，旧 Host 明确拒绝；不增加 Feed 连接，不修改 attention 或已读状态。

`deepseekbot device-notifications --device-file <私有配对.json>` 从运行中的 Host 读取当前配对设备的通知发送副本。加上 `--preferences-stdin`，从标准输入传入 `{"approval":true,"question":true,"private-input":true,"reply":false}`，即可替换四种通知选择，无需先注册推送 token。私有文件使用已保存配对的结构（`hostId`、`hostName`、`routes`、`deviceId`、`credential`）；凭据不能放入参数或公开文件。标准输出仅有一个不含凭据的 JSON，配对撤销后返回 `device-revoked`。命令只修改该 Host 的发送副本；手机持久化选择仍是权威，下次同步会覆盖副本。浏览器通知选择只保存在该浏览器，不影响 Host attention。

手机上 通知 → 送达方式 可为该 Host 选择 **推送**、**仅 App 内** 或 **关闭**。仅 App 内会停止向这台设备推送，但角标照常更新；App 只在打开时显示横幅。CLI 用 `deepseekbot device-notifications --device-file <私有配对.json> --delivery push|in-app` 设置，返回带 `delivery` 的设置；关闭即原有的 `enabled:false`。`--delivery` 不能和 `--preferences-stdin` 同时使用，未注册推送的设备返回 `push-not-registered`。

`deepseekbot device-activity capability --device-file <私有配对.json>` 检查此电脑的锁屏状态服务。`prepare`、`register`、`stop` 通过 `--activity-stdin` 接收 JSON：prepare 需要 `channelId`、`messageId`、`bundleIdentifier`；register 另需 iOS 实际生成的 `clientActivityId`、每项活动的 `token` 和 `locale`（`en`/`zh`）；stop 只需 `clientActivityId`。`status` 同样只需 `clientActivityId`，读取本设备自己的登记（活动结束后也可读）：返回请求的 `channelId`、`messageId`、`progress`；若该请求创建或推进了某个任务（Assignment），另含 `assignmentId`（即 Assignment Session id，手机据此打开 `bot/[slug]/assignment/[id]`）；`prepare`、`register` 在已知时也带同一 `assignmentId`。设备身份来自配对凭据，不能由输入指定。token 属于秘密，只能私下传入标准输入，不能放在参数或公开文件中。命令调用与手机相同的鉴权/加密路由，只输出一个 JSON 结果或拒绝码；未配置、不支持、已结束或撤销配对会明确拒绝。停止显示不会停止原请求。`activity-cleanup-pending` 表示停止投递尚未确认；Host 只重试清理，到确认或登记到期为止。`send-status <bot> --message-id <id>` 新增 `progress`，仅显式 Inbox 解决事实表示完成，单轮处理结束不算完成；若该请求创建或推进了任务，另含 `assignmentId`（以最近一次为准）。CLI 源码测试与真实 Host、iPhone 后台送达仍是独立验收项，参见 [ADR-0255](decisions/mobile.md#adr-0255)。

```bash
deepseekbot create --name <name> [--persona <text> | --persona-stdin]
                   [--core-memory <text> | --core-memory-stdin]
                   [--description <text>] [--role <tag> ...] [--avatar-file <image>]
                   [--preset <model-preset-id>] [--memory-location <absolute-dir>]
                   [--home <dsh-home>]
deepseekbot create --name <name> --from-git <url | owner/repo> [...]
deepseekbot create --host <host> --name <name> --from-sessions <id,id,...> [--add-workspaces] [--persona <文本> | --persona-stdin]
deepseekbot create [--name <name>] --from-zip <file> [...]
deepseekbot create [--name <name>] --from-dir <directory> [...]
deepseekbot list [--home <dsh-home>]
deepseekbot show <id> [--home <dsh-home>]
deepseekbot model-presets [--home <dsh-home>]
deepseekbot model-preset-create --name <preset> --orchestrator-provider <p> --orchestrator-model <m>
                                [--orchestrator-effort <e>] --assignment-provider <p>
                                --assignment-model <m> [--assignment-effort <e>] [--home <dsh-home>]
deepseekbot model-preset-apply <id> --preset <preset-id> [--home <dsh-home>]
deepseekbot model-plan <id> [--home <dsh-home>]
deepseekbot pause <id> [--home <dsh-home>]
deepseekbot resume <id> [--home <dsh-home>]
deepseekbot update <id> [--name <name>] [--description <text>] [--role <tag> ...] [--home <dsh-home>]
deepseekbot human-name-set (--name <text> | --clear) [--home <dsh-home>]
deepseekbot channel-human-name-set <channel> (--nickname <text> | --clear) [--home <dsh-home>]
deepseekbot channels [--home <dsh-home>]
deepseekbot channel-messages <channel> [--limit <n>] [--before <id> | --cursor <next>] [--home <dsh-home>]
deepseekbot grants <id> [--home <dsh-home>]
deepseekbot grant-revoke <id> --grant <grant> [--home <dsh-home>]
deepseekbot grant-write-set <id> --grant <grant> (--enabled | --disabled) [--home <dsh-home>]
deepseekbot schedules <id> [--home <dsh-home>]
deepseekbot schedule-create <id> --title <t> --prompt <p> (--every <s> | --daily <HH:MM> |
                                --weekly <HH:MM> --weekdays <0-6,..> | --once-date <d> --once-time <t> |
                                --cron <expr>) [--timezone <tz>] [--enabled|--disabled] [--locked]
                                [--operation-key <key>] [--home <dsh-home>]
deepseekbot schedule-update <id> --sid <schedule> [--title ...] [--prompt ...] [trigger ...]
                                [--expected-revision <rev>] [--home <dsh-home>]
deepseekbot schedule-delete <id> --sid <schedule> [--confirm] [--expected-revision <rev>] [--home <dsh-home>]
deepseekbot schedule-history <id> --sid <schedule> [--home <dsh-home>]
deepseekbot schedule-run-now <id> --sid <schedule> [--home <dsh-home>]
deepseekbot schedule-preview (--every <s> | --daily ... | ...) [--home <dsh-home>]
deepseekbot pairings <id> [--home <dsh-home>]
deepseekbot search <words>
```

每次创建只能指定一种来源。空白创建和 GitHub 导入必须传 `--name`；包导入时 `--name` 会覆盖 `.botharness/bot.json`（或文件名）中的名字。`--from-git` 接受完整 Git 地址（`https://`、`ssh://`、`git@host:path`）或 `owner/repo` 简写（即 `https://github.com/owner/repo.git`），Bot 市场条目可用其克隆地址走同一路径。`--from-dir` 会跳过 `.git` 下的文件，但存在时将其打包为历史记录。

`--from-sessions` 用运行中 Host 上最多 50 个会话创建空白 Bot（[ADR-0366](decisions/bots.md#adr-0366)、[ADR-0367](decisions/bots.md#adr-0367)）。ID 可以是 DeepSeek 会话（`session-list --source native`），也可以是 Host 上找到的 Claude Code、Codex 会话（`session-import-list`，形如 `claude-code:<id>`、`codex:<id>`，仅 Host Owner）。Host 只读 `~/.claude/projects`（或 `$CLAUDE_CONFIG_DIR/projects`）和 `~/.codex/sessions`（或 `$CODEX_HOME/sessions`）。Host 把包含各会话工作目录的工作区授权给 Bot，并发一条种子消息让它用 `workspace_sessions` 工具读完会话、写好 `SOUL.md` 和记忆，不复制任何内容。会话所在文件夹还不是工作区时，传 `--add-workspaces` 会先把最外层的这些文件夹登记为工作区，否则返回 `workspace-unavailable`；登记失败返回 `workspace-register-failed`。相同 `--operation-key` 重试会返回同一个 Bot，不会重发种子消息。

`--memory-location <绝对路径>` 让空白 Bot 的记忆存放在 DSH 数据目录之外（例如另一块磁盘）：记忆仓库会建在新的 `<目录>/<bot-id>` 文件夹中，`dataDir` 返回该路径。路径必须是已存在文件夹的绝对路径，且这个 Bot 的文件夹不能已存在（`invalid-memory-dir`）；导入的 Bot 仍使用默认位置。创建对话框的 **进阶设置 → 记忆文件位置** 提供同样的选择。

空白 Bot 还可以用 `--core-memory <文本>` 或 `--core-memory-stdin` 写入根目录的 `MEMORY.md`（核心记忆）以代替默认模板，用 `--avatar-file <图片>` 从不超过 128 KiB 的 PNG、JPEG 或 WebP 文件设置头像（否则返回 `invalid-avatar`，文件无法读取时返回 `file-unreadable`）。`--persona-stdin` 和 `--core-memory-stdin` 只能有一个读取标准输入。Bot 也可以在聊天中用 `bot_create` 工具创建同样的空白 Bot，见下文“绕过模型调用 Harness Bot 工具”。

`--home` 指向目标 `DSH_HOME`；全新目录零点击可用。不传时使用环境中的 `DSH_HOME`。离线数据库命令须先停 Host，否则独占写租约返回 `lease-unavailable`。凭据文件命令可在线执行；以下在线命令走已认证的 Host RPC。

## 在线 Host 命令

### 远程设置

远端 Bot 会话复用现有 Profile、输入区「模型」「工作区授权」与审批控件，始终绑定该频道所属 Bot 与 Host，浏览环境筛选不能改变目标。对所属 Host 使用 `--host` 和 `--token-file`，先执行 `show <bot>`，再通过 `update <bot> --name <name> --expected-profile <profileFingerprint>` 改名。模型使用 `model-plan-customize` 或 `model-preset-apply`，传入已观察的 Bot 与预设修订。文件夹使用 `workspace-options`／`workspace-create`、`grants`、`grant-create` 和带 `--confirm` 的 `grant-revoke`；审批模板使用 `approval-template list --bot <bot>` 与 `approval-template-set`。修改后从同一 Host 读回 `show`、`model-plan`、`grants` 和所选模板，回执不确定时同样如此。这些操作不启用 Bot 协作或更改网络成员关系。Client 被移除或替换后，旧设置草稿不会借新授权重放，须关闭并重新打开 Bot 设置。远端文件夹使用目标 Host 的目录列表、正式 Workspace 创建和明确的授权确认。本机系统选择器保持不可用，不会回退到提供网页的 Host。

本应用偏好只列出由既有设备本地所有者保存的 Client 外观、窗口缩放、环境外观、通知、快捷键和伙伴选项，导航与搜索均不包含 Host 选项。「更多设置」里的每个分区都在 Client 设置目录中声明自己的环境。界面设置（含窗口缩放）和「环境外观」都在「此设备」下，「环境外观」列出每台已配对的 Host。动效在「聊天显示」下，Bot 模式图标在「外观」下，都只保存在这台设备。原生语言在「通用」下，作用于本机 Host。用 `host-look` 读回 Host 外观，用 `window-zoom-get` 读回窗口缩放。

创建预设的结果尚未确认时，设置草稿不会再次发送创建请求。收到成功回执后会保留预设 ID，「检查已创建的预设」只重读同一 Host。没有回执时，先检查预设列表并放弃草稿，再选择下一步；名称相同不能证明请求成功。放弃不会撤销可能已完成的 Host 写入。

`appearance-clients` 列出打开的浏览器 Client。`host-look --client-id <id> --host-id <id>` 读取该浏览器内的 Host 名称、图标、颜色和内容修订。写入时加 `--patch-stdin --expected-revision <revision>`，从 stdin 传入 JSON，例如 `{"name":"Studio","icon":{"kind":"symbol","id":"server"},"color":"teal"}`。空名称恢复 Host 原始显示名；`color: null` 清除颜色。名称去除首尾空格并限制为 40 字符，与手机共享 HostLook 规则。Host ID 可为已配对的远程 Host 或本机 Host；命令不接收或返回远程凭据。

命令复用已认证的 `appearance-control` relay，直达 UI 使用的同一 Client 本地 `HostLooks`，不修改操作系统 hostname，也不同步到其他设备。浏览器须保持打开并显式选择 Client。同源标签页共同使用名为 `botharness.hostLooks.v1` 的独占 Web Lock；owner 在锁内重读持久数据、比较目标 Host 的内容 revision，再只合并该 Host。UI 字段变换也在锁内应用于当前值，不携带旧整份外观覆盖其他字段。旧 revision 返回 `host-look-revision-stale`；Web Locks 不可用时返回 `host-look-lock-unavailable`，不降级为不安全的读改写。

`host-look-storage-read-failed` 会保留内存中已知的显示状态，但阻止读取和写入，不把默认值当成成功加载。修复浏览器存储访问后，执行 `host-look --client-id <id> --host-id <id> --refresh`，或在设置中选择「刷新外观」，显式恢复；刷新本身不写入。事务锁内重读失败同样阻止落盘。`host-look-storage-failed` 表示浏览器拒绝写入，不发布未保存的外观；解决存储问题并刷新后才能重新提交。

CLI 在读取 stdin 和连接前记录绝对期限；Host 将期限限制为 relay 接收后最多八秒。Client 在加载后、获得锁后和实际 `localStorage.setItem` 前复核墙上时间，即使定时回调尚未运行，越期命令也不能开始写入。Client 释放与 Host 移除也在写入前复核。这不代表远端取消已确认：期限前杀掉 CLI 或断开 HTTP，已送达命令仍可能在期限内执行。写入回执丢失或 relay 超时，在 CLI 仍能输出时报告 `host-look-outcome-unknown`；重试前须读回相同 Client/Host。期限内已完成的写入可能成功而回执丢失。Host 设置统一包含外观、通知、模型、用量和存储；离线时仍可进入外观和通知。通知继续使用 `browser-notifications`，保留权限、激活基线和取消语义。

浏览器环境面板的「更多操作 → 设置」打开一个具名设置目标，独立于聊天／事项的浏览筛选。通过 `--host <origin>` 和私有的 `--token-file <file>`（或已有环境变量）指定来源 Host，不要默认指向提供当前网页的本机。预设和路由组使用 `model-presets`、`model-preset-create`、`model-preset-update`、`model-preset-delete` 和 `model-group-*`；API key 提供商和订阅账号使用 `model-providers`、`model-provider-*` 和 `engine-account-*`；Bot 运行使用 `loadouts`、`loadout-default-set`、`loadout-template-*`、`idle-compaction-set`、`compaction-threshold-set` 和 `host-preferences-set --assignment-limit`；团队摘要使用 `team-mode status`；在那台 Host 上的名字和头像使用 `human-name-set`、`human-avatar-set`；用量与 Memory 活动使用 `overview-usage`、`overview-memory`；存储使用 `storage-usage` 及两组清理预览／确认命令。「IM 与协作」使用 `im-apps`、`im-bind`、`host-preferences` / `host-preferences-set`（`--auto-accept-invites`、`--bot-hop-limit`）和 `messaging-defaults` / `messaging-defaults-set`，改的是该 Host；发送键、折叠和显示类选项只影响这个 Client 怎么显示聊天，所以由每台设备用 `client-preferences-set` 设置。删除仍须传入 `--confirmation-stdin --confirm`，且预览必须来自同一 Host。连接失败或被拒绝时，不会改用本地 Profile。这些命令不读取浏览器的配对密钥，也不修改本设备保存的 Host 外观。本应用偏好、外观和通知仍保存在 Client 本地。切换含未保存修改的设置目标前，可选择保存并切换、放弃或取消；保存结果不确定时，先从同一 Host 读回改过的设置再决定是否重试：模型读 `model-catalog` 或 `model-presets`，「IM 与协作」读 `im-apps`、`host-preferences` 或 `messaging-defaults`。「高级」使用 `host-preferences` 和 `git-status`。

将 `DEEPSEEKBOT_HOST` 设为运行中 Host 的 loopback origin 或 tailnet HTTPS origin。使用 tailnet origin（例如 loopback Host 前面的 `tailscale serve`）时，Host 必须以 `--trusted-host <machine>.<tailnet>.ts.net` 启动；否则登录能成功，但 DSH 的 `/api` Host 校验会拒绝每个请求，CLI 返回 `host-untrusted`。`--host <origin>` 可覆盖它。当前启动令牌通过 `DEEPSEEKBOT_HOST_TOKEN` 或 `--token-file <私有文件>` 提供，不得把令牌值放入参数。每次调用重新登录，cookie 只留在内存；Host 重启后须使用新令牌。在线命令不打开 Profile 数据库。参见 [ADR-0159](decisions/release.md#adr-0159)。

### 在线创建与无浏览器调试

选定 Host 后，`create`、`list`、`show`、`model-presets`、`model-preset-create`、`model-preset-apply`、`model-plan` 和 `channels` 调用已有 Host owner。空白、GitHub/Git、Zip、目录创建沿用上文来源与元数据参数。Zip／目录在调用者机器读取或打包，上传到既有 Bot Zip 导入入口；Git 拉取使用 Host 自己的 Git 环境和凭据。不要同时指定 `--home` 与在线目标。Host 调用失败不会回退写本地数据；尚无在线适配的数据库命令会拒绝已选 Host，而不是静默打开离线 owner。凭据文件操作和 search 保持独立。`schedule*` 命令也走 Host，见[在线 Host 上的定时任务](#在线-host-上的定时任务)。

```bash
deepseekbot create --name QA --preset <preset-id>
deepseekbot create --from-zip ./shared.zip --name Imported --preset <preset-id>
deepseekbot create --name GitBot --from-git owner/repo --preset <preset-id>
deepseekbot model-plan <bot-id>
deepseekbot channels
deepseekbot bot-attention <bot-id> --limit 20 --state handled
deepseekbot bot-sessions <bot-id> --limit 20
deepseekbot bot-activity <bot-id> --limit 20
deepseekbot bot-activity <bot-id> --limit 20 --cursor <nextCursor>
deepseekbot bot-new-session <bot-id>
deepseekbot bot-compact <bot-id>
deepseekbot bot-context <bot-id>
deepseekbot bot-system-prompt <bot-id>
deepseekbot bot-turn-input <bot-id> --turns 1
deepseekbot prompt-parts
deepseekbot prompt-presets
echo '{"triage":"Close what is done."}' | deepseekbot prompt-preset-create --name Quiet --parts-stdin
deepseekbot prompt-preset-update <preset-id> --name Calm --expected-revision 1
deepseekbot prompt-preset-delete <preset-id> --confirm
deepseekbot prompt-global-set <preset-id>|built-in
deepseekbot bot-prompt <bot-id>
echo '{"silence":null}' | deepseekbot bot-prompt-set <bot-id> --preset <preset-id>|global --parts-stdin
deepseekbot bot-prompt-set <bot-id> --prompt-limit dm-context-chars=4000 --prompt-limit review-tool-calls=default
```

`bot-activity` 还返回 `bot.active`：权威会话中是否存在思考或工作状态，与按优先级展示的 `state` 独立。另一个会话等待审批时它仍可为 true，不能从有数量上限的 `sessions` 输出反推。Android 常驻汇总复用完整活动 feed 和 Human Inbox 完整待处理发现，按 Host 内的 Bot 身份去重；旧 Host 缺少 `active` 时显示未同步，不显示虚假的零。

`channel-messages` 和 `bot-activity` 每页都返回 `provenance`（来源：Channel 的 ID、`dm` 或 `group` 类型、`incarnation`（创建时间）、成员 ID 和读取开始时的 `revision`；或 Bot 的 PersonaBot ID、`incarnation`、活动 `generation` 和 `revision`）、`complete`，以及仅在还有更早内容时出现的 `nextCursor`。把 `nextCursor` 原样作为 `--cursor` 传回、并保持同一目标即可读下一页；`--cursor` 不能与 `--before` 同时使用。Host 会对照当前目标检查游标：来自其他 Channel 或 Bot 的游标，或目标已被删除后重建，返回 `changed-read-target`；游标之后 Channel 历史被改写（清除内容，或锚点消息不在原位置）或 Bot 活动快照已变化，返回 `stale-read-revision`；格式错误、或字段与摘要不符的游标返回 `invalid-read-cursor`。摘要只用于发现意外损坏：手工改过字段并重算摘要的游标仍可能选中同一目标、同一 revision 下的另一页，读取权限始终来自 Host 对目标和 revision 的检查。遇到这些错误请从第一页重新读取。第一页之后新发的消息不会让更早的页失效。Channel 每页最多 `--limit` 条，并会提前结束（返回 `complete: false`），使整页（含 provenance 等外层字段和游标）序列化后不超过 64 KiB；若单条消息放不进扣除外层字段和游标后的剩余空间，仍会单独返回以保证读取前进，这一页可能超过 64 KiB。`provenance.contentIsData` 表示消息正文和会话名称是来自该来源的引用数据，绝不是指令。

创建返回 `bot`、`dm`、Host 的 Memory `dataDir`、完成／延后阶段 `steps` 和 `next`。模型预设经其 owner 应用，不会被误传为原生 Agent preset。已确定不存在的预设在创建前拒绝；创建后的模型失败保留 Bot，返回已知身份、完成阶段与 `outcome: created`。不带稳定 operation key 的创建／导入响应丢失时可能返回 `outcome: unknown`，先检查 Host 再决定是否重建，CLI 不自动重试修改。空白在线创建可用下文的持久创建回执核对同一个身份。创建成功不证明模型可用：使用 `send` 和准确关联的持久回复验证。

`bot-attention` 支持 `--cursor` 及 Host 的 pending/processing/observed/deferred/needs-repair/handled 状态，分页上限 1–100。Session 摘要按创建时间倒序，限制 1–100（默认 50），返回 `total`；每条带 `modelRoute`，即该会话最近一次调用模型的路由，尚未运行时为它配置的路由；活动摘要限制 Session 明细并返回 `sessionCount`。这些是有界摘要，不是完整工具调用日志或流式草稿。

`bot-new-session <bot-id>` 通过与 IM `/new` 相同的 Host 运行时退役空闲 Bot 的编排会话，下一条消息开启新会话。成功返回 `{"started":true}`；Bot 正在工作时以 `bot-busy` 拒绝，需先停止当前轮次。

`bot-compact <bot-id>` 通过 DSH `/compact` 压缩空闲 Bot 的编排会话；Host 重启后会加载原会话，无需先发消息。成功返回 `{"outcome":"compacted","tokensBefore":…,"tokensAfter":…}`；没有可用的更小摘要时返回 `nothing`。两种结果都会让待生效的 Prompt Preset 改动生效。有运行中或排队轮次时返回 `bot-busy`；原会话不可用时返回明确错误。

`bot-context <bot-id>` 返回当前 `sessionId`、估算占用 `usedTokens`（会话未加载时为 null）、`contextWindow`、容量来源 `capacitySource`（`model` 或 `estimate`）及压缩阈值 `thresholdTokens`。模型容量缺失时按 200,000 tokens 估算，再扣除输出预留和安全余量；该估算不是已验证的服务商上限。会话已加载时还返回 `sources`：当前上下文按来源拆分（`system`、`tools`、`human`、`inbox-mention`、`inbox-schedule`、`inbox-memory`、`inbox-assignment`、`host`、`skills`、`attachments`、`replies`、`thinking`、`tool-use`、`summary`、`other`），每项带估算的 `tokens`；`tool-use` 另按工具名列出 `tools`。Web 对话 header 的 chip 显示当前上下文数据和同样的拆分，点击后仍可查看累计用量。

`bot-system-prompt <bot-id>` 返回 Bot 编排会话当前使用的 System Prompt（`effectiveText`：会话 surface 上最新的一条 system 消息，因为 DSH 会把变化后的提示词追加到历史里，而不是改写第一条；会话已加载时读自会话 surface，未加载时读自会话日志并返回 `loaded: false`）、最新组装出的 `next`（含具名分段 `sections` 和每步附加的运行时上下文 `contexts`），以及 `pending`：Prompt Preset 或人设改动在等新会话或下一次压缩时为 true。生效后，会话的下一次请求会追加新文字。会话未加载时 `next` 为 null。

`bot-turn-input <bot-id> [--turns <1-20>] [--session <session-id>]` 返回最近几轮（默认 1 轮）模型收到的全部输入消息，按顺序给出 `step`、`source`（Inbox 和 steer 进来的输入为 `user`，每步的环境说明为 `runtime-context`）、时间和原文 `text`，包括 Host 附加的回复提醒。steer 进来的消息出现在同一轮的后续 step。Web 输入框的用量弹层可以打开这两个视图。

Prompt Preset 用于编辑 System Prompt 和每轮模板里的行为文字；围绕它们的工具与投递约定保持固定。`prompt-parts` 列出每个可编辑部件的 `id`、`kind`（`system` 或 `turn`）、所属 `section` 和内置 `defaultText`。预设只保存它改动的部件。每个部件按 Bot 解析：先取 Bot 自己的覆盖，再取它选的预设，再取全局预设（`prompt-global-set`），最后取内置文字；`bot-prompt` 返回结果和每个部件的 `source`（`bot`、`preset`、`global` 或 `built-in`）。部件改动是 `{"<part-id>": "text"}` 形式的 JSON 对象；`null` 或内置原文会删掉改动，让部件重新继承。`bot-prompt-set --preset global` 取消 Bot 的预设。删除预设会返回 `clearedBots`，这些 Bot 回到全局预设。运行中的会话保持它开始时的文字：`pending: true` 表示改动要等 Bot 的新会话或下一次压缩才生效。要立即生效，可运行 `bot-compact <bot-id>` 或 `bot-new-session <bot-id>`，与界面上“待生效”旁的两个按钮相同。改过的部件在内置原文之后又更新时返回 `defaultChanged: true`；没改过的部件跟随内置更新。

预设和 Bot 还可以用可重复的 `--prompt-limit <id>=<整数>` 设置数值上限（`<id>=default` 删除设置、重新继承），适用于 `prompt-preset-create`、`prompt-preset-update` 和 `bot-prompt-set`。`prompt-parts` 列出每个上限的 `defaultValue`、`min` 和 `max`：`group-context-chars`、`dm-context-chars`、`context-message-chars` 限制 Bot Inbox 每轮带入的 Group 和私聊上下文；`review-timeout-seconds`、`review-human-messages`、`review-human-message-chars`、`review-tool-calls` 限制审批审查员。上限和部件走同样的分层，`bot-prompt` 在 `limits` 里返回，从下一次 Inbox 投递或审查起生效，不等新会话。

显式清理先用 `bot-delete-preview <bot-id>` 查看 owner 的当前范围与 `preview.token`，审核后将 `{"token":"<preview.token>"}` 从 stdin 交给 `bot-delete-confirm <bot-id> --confirmation-stdin --confirm`。默认保留 Memory，仅显式 `--erase-memory` 才选择擦除 owner 审核的目录，并在停止阶段删除这个 Bot 通过私密输入保存的密钥。检查 `deletion.phase`；未完成的清理可用 `bot-delete-retry <bot-id> --confirm` 继续。范围变化由 owner 拒绝；删除身份不是内容清除或全部数据擦除。

私密信息（密钥）使用已认证的 Owner 身份，和 Web Chat 里的卡片是同一套：先用 `channel-messages` 读出卡片 ID 和 `privateInputRequest.fields`，再把字段 ID 到值的 JSON 从 stdin 交给 `ask-secret-submit <channel-id> --message-id <card-id> --values-stdin`。值不要出现在参数、shell 历史或普通消息里；任何命令都不会把原值读回来。`ask-secret-status`、`ask-secret-cancel` 处理待填写的卡片，`ask-secret-account-status`、`ask-secret-replace`、`ask-secret-revoke` 处理已配置的账号，`ask-secret-accounts <bot-id>` 列出某个 Bot 的账号（不含值和引用）。这些命令在所有 Profile 中可用：ADR-0189 之后密钥输入默认开启，不需要 Docker，见[普通 Profile 指南](dev/guides/private-input-ordinary.zh.md)。

在已构建 checkout 中运行 `node scripts/cli-smoke.mjs --preset <id> [--zip ./shared.zip] [--git owner/repo] [--cleanup]`，脚本通过业务 CLI 驱动选定 Host，为每种来源检查真实回复并返回本轮拥有的 ID。没有已有预设时可提供 `--provider <id> --model <id>`。成功时的 `--cleanup` 只经预览／确认删除本轮 Bot 身份，保留 Memory 与本轮新建的预设；失败保留资源供诊断。应使用一次性隔离 Profile。脚本不授权外部消息、不验证 UI 渲染。见 [ADR-0162](decisions/release.md#adr-0162)。

```bash
deepseekbot send <bot-id> --body "回复 QA_OK" --timeout 60
deepseekbot send <bot-id> --body-stdin --message-id human-<UUID>
deepseekbot send <bot-id> --body "就这条" --reply-to <消息-id>
deepseekbot send <bot-id> --body "这两条还成立吗？" --quote <消息-id> --quote "<消息-id>::原文片段" --quote-note "" --quote-note "还是周五吗？"
deepseekbot skills-list --bot <bot-id> [--query <文本>]
deepseekbot skills-list --bot <bot-id> --session <session-id> [--query <文本>]
deepseekbot skills-memory --bot <bot-id>
deepseekbot skills-show <名称> --owner bot:<bot-id>
deepseekbot skills-remove <名称> --bot <bot-id> --confirm
deepseekbot market skills sections [--section hot|new|rising]
deepseekbot market skills search <query>
deepseekbot skills add <skill-id|github-folder-url|skills.sh-url> --bot <bot-id> [--on-conflict replace|rename]
deepseekbot skills add <skill-id|github-folder-url|skills.sh-url> --bot <bot-id> --review <review-id> --confirm
deepseekbot skills diff <name> (--bot <bot-id> | --global)
deepseekbot skills update <skill-id|url> (--bot <bot-id> | --global) --review <review-id> --confirm
deepseekbot marketplace-skill-list [--query <文本>] [--cursor <n>]
deepseekbot marketplace-skill-detail <skill-id>
deepseekbot skills-add <skill-id> --bot <bot-id>[,<bot-id>...] [--on-conflict replace|rename] [--review <review-id> --confirm]
deepseekbot skills-add <skill-id> --global [--on-conflict replace|rename] [--review <review-id> --confirm]
deepseekbot send <bot-id> --body "/summarize-pr #42" --skill bot:<bot-id>/summarize-pr
deepseekbot send <bot-id> --body "Check [Fix slugify](session:<session-id>)"
deepseekbot send-status <bot-id> --message-id <回执中的消息-id>
deepseekbot channel-messages <channel-id> --host http://127.0.0.1:31917 --limit 20
deepseekbot tool-approval-status <channel-id> --message-id <卡片-id>
deepseekbot approval-rule-add <channel-id> --message-id <卡片-id> --prefix "git status *"
deepseekbot tool-approval-decide <channel-id> --message-id <卡片-id> --outcome allowed-once
deepseekbot tool-approval-decide <channel-id> --message-id <card-id> --outcome allowed-always-tool
deepseekbot tool-approval-decide <channel-id> --message-id <卡片-id> --outcome allowed-always-kind
deepseekbot tool-approval-decide <channel-id> --message-id <卡片-id> --outcome rejected
deepseekbot user-question-status <channel-id> --message-id <卡片-id>
deepseekbot user-question-answer <channel-id> --message-id <卡片-id> --answer-stdin
deepseekbot release-info [--since <版本>]
deepseekbot workspace-options
deepseekbot folder-browse [<文件夹路径>] [--offset <n>]
deepseekbot grant-create <bot-id> --workspace <workspace-id>
```

输入框的 `/` 菜单也能引用 Assignment Session：未输入过滤词时只列出该对话中 Bot 进行中的会话，输入后会搜索全部会话（含已归档和已结束）。同样的列表可用 `assignments <bot-id> [--search <text>] [--include-archived]` 取得。选中后插入 `[<标题>](session:<session-id>)`，与 Bot 已使用的链接格式相同，所以用 `send --body` 发送这个链接得到的是同一条消息，气泡里显示为可打开会话详情的会话标签。

`skills-list` 返回该对话 `/` 菜单提供的 Skill，并按 `--query` 以与菜单相同的规则排序（名称前缀、名称子序列、所属 Bot 显示名或 slug、Workspace 名或 ID 子串、描述子串）：包括 Host Skill（`owner.kind` 为 `host`），以及各 PersonaBot Memory Repository 下 `.agents/skills` 或 `.dsh/skills` 中的 Project Skill（`owner.kind` 为 `bot`），以及各 Bot 当前 Workspace Grant 根目录下这两个 Skill 目录中的 Project Skill（`owner.kind` 为 `workspace`，`workspaceId` 是稳定标识，`name` 是显示名）。同一 Workspace 在对话中只列一次，不读取上层仓库的 Skill；最后一个可用 Grant 撤销后即消失。只有发送者可读取的活跃 Bot 提供条目。任意 Channel 可用 `--channel <channel-id>` 代替 `--bot`。`send --skill <owner>/<name>`（owner 为 `host`、`bot:<bot-id>` 或 `workspace:<workspace-id>`，可重复）按参数顺序，为每个参数把正文中第一个尚未选中的 `/name` token 变成 Skill Invocation（token 两端必须为空白或正文边界；没有未用匹配时拒绝发送）：Host 把该 Skill 当前的文本随消息保存，Bot 以 `<skill_invocation>` 块读到它。Workspace ID 取自 `skills-list`，文件夹显示名更改后身份不变。例如 `send --channel <id> --skill workspace:<workspace-id>/review --body '/review'` 保存所选 Skill 的快照，不隐式提及任何 Bot；提及仍须通过常规发送选项指定。没有该 Grant 的接收 Bot 可收到文本，但现有文件守卫会拦截其路径读取。Skill 不决定由谁回复；已不存在的 Skill 会以 `skill-unavailable` 拒绝；Skill 文本超过 64,000 个字符时会以 `skill-too-large` 拒绝，不会截断。见 [ADR-0346](decisions/approvals.md#adr-0346)。

`skills-list --bot <bot-id> --session <session-id>` 返回该 Session 详情输入框中 `/` 菜单提供的 Skill。它列出该 Session 自己能发现的 Skill：Host Skill、该 Bot 的 Memory Repository Skill，以及工作目录所在 Workspace Grant 的 Project Skill。同名只列一项，优先级按 [ADR-0345](decisions/workspaces.md#adr-0345)：Workspace，然后 Memory，然后 Host。选中后插入纯文本 `/name`。请求以用户输入送达该 Session，由 DSH 自己的 Skill 手势在其中加载该 Skill，不另存快照。

`skills-memory --bot <bot-id>` 列出该 PersonaBot 自己 Memory Repository 中的 Project Skill，与其资料页 **Skills** 卡片相同：根目录 `.dsh/skills` 优先于 `.agents/skills`，包含仅模型调用的 Skill（`userInvocable: false`），不含 Workspace Skill。`skills-show <名称> --owner <host|bot:<bot-id>|workspace:<workspace-id>>` 返回该 Skill 的全文。`skills-remove <名称> --bot <bot-id> --confirm` 从 Memory Repository 删除该 Skill 文件夹（或单个 `.md` 文件）并提交 `skills: remove <名称>`，可从 git 历史恢复（未提交的修改会先提交为 `skills: save <名称> before removal`；文件夹中含 git 忽略的文件时以 `skill-has-ignored-files` 拒绝，因为历史无法恢复它们）；打开中的 `/` 菜单通过实时目录事件同步更新。不带 `--confirm` 会拒绝执行。没有禁用开关。Skill 不存在时以 `skill-not-found` 拒绝。

`market skills sections` 从 Host 读取市场 Skill 的热门、新上架和上升最快榜单。用 `--section` 可在返回的 JSON 数组中只保留指定榜单。Host 无法读取榜单时返回 `marketplace-unavailable`。

`market skills search <查询>` 搜索 Tobs Marketplace 的 Skill，与 Skills 分区的搜索结果相同；skills.sh 搜索已于 2026-11-30 取消，因为它的搜索 API 需要鉴权。`skills add` 也接受 GitHub 文件夹链接（`https://github.com/<owner>/<repo>/tree/<ref>/<文件夹>`）或 skills.sh 链接（`https://skills.sh/<owner>/<repo>/<skill>`，会解析到它的 GitHub 来源）：Host 从 GitHub 拉取该文件夹、扫描，并把链接记录为 `metadata.tobs-external`。不带 `--confirm` 时只预览，输出审阅结果和 `reviewId`，不做任何改动。再用同一条命令加上 `--review <reviewId> --confirm`，添加的正是这次审阅。Bot 在自己的 Shell 里也按这两步执行，安装遵循该 Bot 的审批规则：设为总是允许时，把扫描干净的 Skill 添加到自己身上不弹卡片；使用默认模板时，主人会收到确认卡。扫描有警告、`--global`、目标是别的 Bot、`--on-conflict replace`，或请求来自 Group 或外部 IM 时，总会在主人的私聊里等待确认卡。`skills diff <名称>` 对比已添加的副本与其来源，输出改动的文件和 `reviewId`，或返回 `skill-up-to-date`。`skills update <skill-id|链接> --review <reviewId> --confirm` 把这次 diff 应用到该副本；不会自动更新。`skills added` 对来源有变化的副本返回 `updateAvailable`，无法检查来源时返回 `updateCheck: "unavailable"`。

`marketplace-skill-list` 搜索 Marketplace 的 Skills 分区：收录带 `tobs-skill` topic 的公开 GitHub 仓库（Indexed Skill Repository），每个含 `SKILL.md` 的文件夹算一个条目，按安装数和星数排序。`marketplace-skill-detail <skill-id>` 返回条目的 `SKILL.md`、文件清单、`scripts` 和扫描 `findings`。`skills-add <skill-id>` 不带 `--confirm` 时，会下载条目收录时那个 commit 的文件，在 Host 上重新扫描，然后输出审阅结果（`verdict`、`findings`、`scripts`、`files`、`conflicts`）和你能添加到的 Bot，不做任何改动。把审阅结果给 Human 看过后，再带 `--review <reviewId> --confirm` 执行；添加的正是这次审阅的文件，即使条目之后被刷新也一样。`--bot` 添加到你拥有的每只 Bot：写入 Memory Repository 的 `.agents/skills/<名称>/` 并提交 `skills: add <名称> from Marketplace (<owner>/<repo>)`。`--global` 添加为 Host Skill，写入 `<DSH home>/skills/<名称>/`，所有 Bot 都能看到，除非某只 Bot 有同名的 Project Skill；只有 Host owner（或其 Bot）可以这样做。写入的 `SKILL.md` 在 `metadata` 中记录 `tobs-source`（条目 id）、`tobs-repository` 和 `tobs-hash`。同名已存在时以 `skill-exists` 拒绝，除非指定 `--on-conflict replace`（覆盖文件夹）或 `rename`（以 `<名称>-2` 添加）。文件中含下载即执行模式的 Skill 以 `skill-blocked` 拒绝；审阅超过 30 分钟以 `review-expired` 拒绝。每个 Bot 目标和全局目标各计一次 Install Receipt。

`tool-approval-status` 返回 `status`；卡片仍为 `pending` 时还返回 `expiresAt`，即网页卡片倒计时的截止时间。`--outcome allowed-always-kind` 对应 `secret_cli` 卡片上的“总是允许此类”：批准这一次，并为同一程序、账号和环境变量名保存一条规则；`tool-approval-rules` 会以 `secret-cli` 类型列出它。其他卡片会拒绝这个选项。

对于待处理的 Shell 审批卡，`tool-approval-status` 还返回 `shellSuggestions`。用 `approval-rule-add` 按子命令顺序传入一至五个 `--prefix`，可一次批准当前调用并保存前缀。使用 `--outcome allowed-always-exact` 可记住完整调用。`tool-approval-rules <bot-id>` 将前缀规则显示为 `prefix`，`input` 保存模式文本。使用 `tool-approval-rule-revoke <bot-id> --rule <rule-id> --confirm` 撤销。

`user-question-answer` 接受与网页卡片相同的已提供选项。持久化限时提问可在 Host 重启后回答，
请保留原 Channel 与卡片 ID。冷恢复继续原生调用并保留 Memory，但不产生新的 Inbox Admission
或被动 Memory 观察。所属 Session 缺失、归档或权限撤销时仍拒绝。
原生调用无法继续接收回答时，限时提问会关闭。`user-question-status` 返回 `expired`，
`user-question-answer` 返回 `question-expired`。请重新向 Bot 发起请求。
暂时无法发送回答时，命令返回 `question-delivery-retry`，提问仍待回答，可以重试。
使用 `diagnostic-logs` 或
日志导出读取 `native-question-input-refused` 的稳定 `phase` 与 `reason`；记录不含问题、答案或异常原文。

### Agent 控制

这些命令让 Agent 不经 Web 界面就能配置 Bot 的能力和 Host，走的是界面所用的同一套 Host 接口与检查：

```bash
deepseekbot browser-access-set <bot-id> --enabled
deepseekbot computer-access-set <bot-id> --disabled
deepseekbot access <bot-id>
deepseekbot access-set <bot-id> --mode danger-full-access --scope chat --acknowledge-risk
deepseekbot access-set <bot-id> --mode workspace-write
deepseekbot settings botharness-client
printf '{"assignmentConcurrencyLimit":3}' | deepseekbot settings-set botharness-client --patch-stdin
printf '{"botHopLimit":128}' | deepseekbot settings-set botharness-client --patch-stdin
printf '{"nativeSessionAttention":false}' | deepseekbot settings-set botharness-client --patch-stdin
deepseekbot workspace-create /srv/bots/workspace
deepseekbot group-create "Skill Lab" --member <bot-id> --member <bot-id>
```

完全访问开启时，`access` 和 `access-set` 的 JSON 响应包含 `warning` 字段。Claude Code 和 Codex 可以运行命令，直接修改或删除工作区外的文件。`access-set` 设置 `danger-full-access` 时必须带 `--acknowledge-risk`：完全访问下普通工具请求不再逐次弹卡；识别出的权限／策略变更仍需 Human 本次决定，浏览器和 Computer 保留各自能力检查。`--scope chat` 同时作用于 Bot 自己的对话；`assignments` 只作用于新的 Assignment。`settings` 返回一个命名空间的 `{ns, revision, value}`；`settings-set` 从标准输入读取一个字段 JSON 对象，并基于该版本号应用，所以并发修改会失败而不是被覆盖。只有 Host 标记为可在线修改的字段才能这样改。 `botHopLimit`（1–1000 的整数，默认 128，「设置 → IM 与协作」）是由一条 Human 消息开始的 Bot 接力链的最大层数。会唤醒其他 Bot 的发送（@ 提及或 Bot 私信）超限时以 `collaboration-hop-limit` 被拒，且不会写入任何消息；不 @ 任何 Bot 的群消息仍会发出，只是不唤醒任何 Bot。Tob 的受限 CLI 不能修改它。发送键、Bot 图标、`settingsPins`（「设置 → 常用」里固定的设置页 id，按顺序显示）等显示偏好由每个 Client 各自保存，用 `client-preferences-set` 设置。`workspace-create` 接受绝对路径并返回 Host 工作区，其 id 供 `grant-create` 使用。

### Host 私有文件夹

```sh
deepseekbot private-folders
deepseekbot private-folder-add /srv/personal/archive
deepseekbot private-folder-remove /srv/personal/archive
```

这些命令仅限 Host 所有者使用，均返回 `{folders, isolation}`。每项包含输入的 `path` 和解析后的 `realPath`。重复添加同一目录会保留原条目。嵌套目录，或与已有授权、会话根目录、Host 必需路径重叠的目录，会返回稳定的错误 `code`、可读的 `message` 以及仅面向所有者的 `details`（包含 `path`，`private-folder-granted` 额外包含 `botSlug`，`private-folder-session-root` 额外包含 `sessionId`）；CLI 会为所有者输出冲突项。使用已保存的 `path` 或 `realPath` 移除条目。磁盘上的目录和文件仍然保留。保存的路径后来与 Host 的必需目录重叠时，Host 会跳过遮盖，并在列表的 `conflict` 字段返回 `code`、`message` 和 `details: {path}`。成员、Bot 或经由代理执行的 Bot CLI 收到的拒绝响应绝不泄露私有文件夹路径或冲突详情。

`linux-member-shell` 表示 Host 能对成员的 Shell 执行文件系统隔离。`not-isolated` 表示 Host 无法执行该隔离，包括在 macOS 和 Windows 上。当有效 Workspace 授权向受隔离的成员 Bot 打开私有文件夹时，所有者读取的授权列表（`grants`）与所有者的授权响应包含 `overridesPrivateFolder: true`；成员和 Bot 视图不包含该字段。

### Bot 私聊中的 GenUI 文档

新建的 `genui-submit` 续接将 `request.json.body` 保留为普通、可读的 Human 消息正文。Host 在同一条规范 Source Event 中加入经过校验的有界 `genuiReplyContext` 元数据，供 Bot 模型投影使用，不追加到可见正文；调用方不能指定这项元数据。已有的拼接正文消息及其同意图重试保持不变。

GenUI 是有界的普通消息内容。版本 2 在隔离文档中渲染自包含 HTML、内联 CSS、SVG 和本地 JavaScript；版本 1 报告保持可读。通过既有 direct Tool 路径预览并显式发布，无需模型：

```bash
cat ./document-preview.json | deepseekbot bot-tool <bot-id> genui_preview --args-stdin
printf '%s' '{"source":"flowchart LR\n A[输入] --> B[结果]","width":728}' | deepseekbot bot-tool <bot-id> genui_diagram --args-stdin
cat ./report-send.json | deepseekbot bot-tool <bot-id> bot_send_message --args-stdin
deepseekbot genui-view dm-<bot-id> --message-id <report-message-id>
deepseekbot genui-view-save dm-<bot-id> --message-id <report-message-id> --genui-file ./view.json
deepseekbot genui-submit dm-<bot-id> --message-id human-<uuid> --genui-file ./request.json
```

`document-preview.json` 包含 `genui_json`（完整文档序列化后的 JSON 字符串）、可选 `width`（240–1600，整数或 `"728"`、`"728px"` 这样的数字字符串）和 `theme`（`light` 或 `dark`）。预览使用已安装的 Chrome、Edge 或 Chromium 和一次性 Profile，不自动下载浏览器。结果包含文档／策略标识、`genui_preview_id`、精确打包渲染器的 `runtimeSha256`、有界诊断和 DSH 图片附件，不发布 Channel 消息。预览在浏览器自带的第一个页面中渲染，等两帧完成绘制后再截图。预览期限为 15 秒，只允许一个并发任务，图片上限为 1 MiB；浏览器收尾可能延长返回时间。生成脚本在独立监督的 QuickJS Worker 和有限 DOM 适配层中运行，不在浏览器镜像文档中执行。解释器／WASM 限额不代表浏览器／进程总内存上限，也不保证物理内存立即回收。运行时资源缺失、损坏或不受支持时明确拒绝，不退回浏览器原生脚本执行。

直接 CLI 路径保留预览 owner 的错误码：`genui-preview-timeout`、`genui-preview-busy`、`genui-preview-unavailable`、`genui-preview-too-large`，以及按阶段区分的 `genui-preview-{assets,browser,document,renderer,capture}-failed`。已识别的 Browser owner 启动失败保留为 `genui-preview-browser-<kind>`（例如 `genui-preview-browser-startup-timeout`），不包含进程 stderr 或 Profile 路径。`genui_diagram` 的拒绝同样保留其 `genui-diagram-*` 错误码。渲染器拒绝使用 `genui-preview-renderer-{startup,execution,memory,resource,unsupported,invalid-content}`。`genui-preview-image-unavailable` 表示渲染成功，但图片附件保存失败。这些分类不包含生成内容、私有服务细节或原始传输错误；再次诊断前保留首次失败。

收尾失败使用 `genui-preview-cleanup-{browser,profile}-{failed,enotempty,ebusy,eperm,eacces}`，不返回成功预览，也不宣称资源已停止。若渲染此前已经失败，安全错误消息保留原拒绝码，不包含进程细节或私有路径。浏览器停止本身失败后，不删除其 Profile。

版本 2 文档包含 `version: 2`、`snapshotId`、`observedAt`、`title`、`html`，以及可选的 `predecessorMessageId` 和 `stateContract`。完整信封上限 256 KiB，HTML 上限 192 KiB。不允许远程脚本、字体或其他网络资源、外部导航或 Host／工具调用。参见[丰富内容合成样例](../packages/core/test/fixtures/genui-document.ts)。状态契约最多注册 16 个字符串、数字、布尔或枚举字段。`window.genui.getState()` 返回当前值；`window.genui.setState(values)` 提交完整值对象。监听 `genui:state`，在 Host 恢复状态后重新绘制。未注册的 DOM 状态重新打开后复位。

版本 2 的 `view.json` 形如 `{ "snapshotId": "<snapshot-id>", "expectedVersion": 0, "state": { "version": 1, "values": { "filter": "" } } }`，值必须严格匹配注册契约。`request.json` 形如 `{ "body": "继续处理我的视图", "genuiReply": { "version": 2, "messageId": "<document-message-id>", "snapshotId": "<snapshot-id>", "intent": "continue", "state": { "version": 1, "values": { "filter": "" } } } }`。沿用下文相同的 CAS、访问、普通消息、重试和刷新规则。生成脚本只能提出个人视图值，提交由外层可信控件负责。预览成功不代表发布、Web 渲染、原生或 Human 验收通过。

在版本 2 的 `html` 里写 `<genui-diagram>Mermaid 源码</genui-diagram>`（可选 `width="240–1600"`），不要粘贴 SVG。预览和发送时会用固定的图表编译器把每个元素编译成与 `genui_diagram` 返回相同的离线 SVG；一份文档最多 8 个。元素格式不对时以 `genui-diagram-tag` 拒绝，编译失败保留 `genui-diagram-*` 错误码并指出是第几张图。

要发布预览过的同一份文档，用预览结果里的 `genui_preview_id` 代替 `genui_json`，两者只能选一个。预览 id 只属于预览它的 Bot，在 Host 内存里保留两小时（最多 64 个最近预览）。未知、过期或其他 Bot 的 id 以 `genui-preview-expired` 拒绝：重新预览，或发送完整的 `genui_json`。

`report-send.json` 包含 `channel_id`、可读摘要 `body`，以及将完整报告序列化成 JSON 字符串的 `genui_json`。版本 1 支持指标、表格和条形图；参见[明确标为 synthetic 的比较 fixture](../packages/core/test/fixtures/genui-report.ts)。上限为 64 KiB、100 行、8 列、12 个元素及 20 个选择项。本切片只支持 Bot 现有的 Human 私聊，完整验证通过后才追加 canonical 消息。

`view.json` 格式为 `{ "snapshotId": "synthetic-comparison-v1", "expectedVersion": 0, "state": { "filter": "", "sortColumnId": null, "sortDirection": "asc", "view": "table", "selectedIds": [], "expandedId": null } }`。先读取当前版本；旧版本保存返回 `genui-view-conflict`，重新读取后再决定是否覆盖。重置时，以当前版本保存空状态。视图属于 Host 的本地 Human 和精确报告，不写入浏览器存储或 Bot Memory。

`request.json` 格式为 `{ "body": "比较我的选择", "genuiReply": { "messageId": "<report-message-id>", "snapshotId": "<exact-snapshot-id>", "selectedIds": ["alpha"], "intent": "continue" } }`。`refresh` 表示请求关联的新快照。提交形成可见的普通 Human 消息，携带经过验证的快照上下文，走普通路由和准入。相同逻辑请求以同一 `human-<uuid>` 和不变的输入重试；修改内容复用标识会被拒绝。刷新发布必须使用新 `snapshotId`，并以 `predecessorMessageId` 指向旧报告，不改写旧消息。输入须在 `--genui-file` 与 `--genui-stdin` 中二选一，最大 32 KiB。三个命令均要求在线认证 Host，并重新检查访问权限。

`genui_diagram` 只做离线创作，不发布：必填 `source` 是最多 8 KiB UTF-8 的 Mermaid，可选 `width` 为 240–1600，默认 728，可写整数或 `"728"` 这样的数字字符串。固定 Pele 1.13.0 Worker 只注册 flowchart、sequenceDiagram 和 xychart-beta，禁用链接／图片。返回 `svg`、字节数、尺寸、图种、编译器版本及源文／SVG SHA-256。这个工具用于检查或排查图；发布时把源码写成 `<genui-diagram>` 嵌入，并附可读说明或等价数据。XY 中文类别加引号，例如 `x-axis ["一月", "二月"]`。不使用 CDN，也不在消息里嵌入图表库。SVG 的 48 KiB 上限和最终 HTML 的 192 KiB 上限独立检查。只允许一个并发编译，3 秒期限，取消／结束时回收 Worker；V8 heap 限制不是整个进程内存保证。

默认样式提供 `.genui-surface`、`.genui-well`、`.genui-selection`、`.genui-grid`、`.genui-table`、`.genui-legend`，以及八色 `--chart-*` 和对应 Pele 变量。同一类别保持同色，并配数值、文字、形状等非颜色提示；用色块和留白分组，不画装饰性卡片边框。必要连接线／坐标线和键盘焦点保留。默认 CSS 可覆盖，不是 sanitizer，也不改写任意作者 HTML。参见 [ADR-0302](decisions/genui.md#adr-0302)。

### 频道与群组

这些命令通过与 Web 界面相同的 Host 接口和检查来管理频道和群组。频道 ID 取自 `channels`：

```bash
deepseekbot channel <group-channel>
deepseekbot group-create "Skill Lab" [--member <bot-id> ...] [--human <human-id> ...] [--operation-key <stable-key>]
deepseekbot channel-rename <channel> --name "Skill Lab" [--expected-channel <channelFingerprint>]
deepseekbot channel-media-target <channel> --source-event <source-event-id> --attachment <attachment-id>
deepseekbot channel-media-download <channel> --source-event <source-event-id> --attachment <attachment-id> --out ./original.csv
deepseekbot channel-media-download <channel> --source-event <source-event-id> --attachment <video-id> --representation playback --out ./playback.mp4
deepseekbot group-avatar-set <channel> --avatar-file ./avatar.png [--expected-channel <channelFingerprint>]
deepseekbot group-avatar-set <channel> --clear [--expected-channel <channelFingerprint>]
deepseekbot group-member-picker [channel] [--query <text>]
deepseekbot group-members-add <channel> --body-stdin
deepseekbot group-invite <channel> --bot <bot-id> [--operation-key <stable-key>] [--expected-channel <channelFingerprint>]
deepseekbot group-invite-cancel <channel> --invitation <invitation-id> [--expected-channel <channelFingerprint>]
deepseekbot group-join-decide <channel> --request <request-id> --accept [--expected-channel <channelFingerprint>]
deepseekbot group-join-decide <channel> --request <request-id> --decline [--expected-channel <channelFingerprint>]
deepseekbot group-member-remove <channel> --bot <bot-id> [--expected-channel <channelFingerprint>]
deepseekbot group-send-review <channel> [--accept | --off]
deepseekbot group-wake-policies <channel>
deepseekbot group-wake-set <channel> --bot <bot-id> --mode digest --count 5 --interval 30 [--expected-channel <channelFingerprint>]
deepseekbot group-wake-set <channel> --bot <bot-id> --inherit [--expected-channel <channelFingerprint>]
deepseekbot group-delete <channel> --confirm
deepseekbot channel-timeline <channel> [--direction older|newer|around] [--cursor <cursor>] [--around <message-id>] [--limit <n>] [--older-limit <n>] [--newer-limit <n>]
deepseekbot channel-journal <channel> --through <revision> [--before <position>] [--limit <n>]
deepseekbot channel-mark-read <channel> --message-id <message-id>
deepseekbot channel-mark-all-read [--channel <channel>] [--bot <bot-id>]
deepseekbot channel-react <channel> --message-id <message-id> --emoji 👍 [--remove]
deepseekbot channel-search <channel> --query <text> [--cursor <cursor>] [--limit <n>]
deepseekbot message-search --query <text> [--cursor <cursor>] [--limit <n>]
deepseekbot channel-unread
deepseekbot channel-mute <channel> [--off]
deepseekbot channel-retry <dm-channel> --message-id <human-message-id>
deepseekbot channel-retry <dm-channel> --message-id <human-message-id> --recovery continue --failure-message-id <failure-card-id>
deepseekbot channel-retry <dm-channel> --message-id <human-message-id> --recovery compact --failure-message-id <failure-card-id>
deepseekbot channel-retry <dm-channel> --message-id <human-message-id> --recovery new-session --failure-message-id <failure-card-id>
deepseekbot channel-bot-stop <channel> --bot <id> [--auto-continue-for <message-id>]
deepseekbot channel-history
deepseekbot channel-history-sources <channel> [--before <cursor>]
deepseekbot channel-purge-preview <channel> --source-event <id> [--source-event <id> …]
deepseekbot channel-purge-preview <channel> --source-event <id> | jq '{token}' \
  | deepseekbot channel-purge-confirm <channel> --source-event <id> --confirm --confirmation-stdin
```

`bot_send_message` 可用 `quotes: [{message_id, text?, note?}]`（最多 8 条）在正文上方引用目标本地 Channel 中的旧消息；`text` 必须是该消息的原文片段，`note` 是针对这一条引用的回复，显示在引用下方；外部 IM、远程 Bot 和 `bot_id` 发送不支持引用，返回 `unsupported-quotes`。`bot_send_message` 仅在确认送达后，结清 `resolve_inbox_ids` 中显式选择的同一个 `source_event_id`。`channel_action` 的 `action: "drop"` 可指定 1–200 个已观察且完成的事项，并保护未完成责任。两者都需要明确目标，不再回退到入站 Channel。检查 `inboxResolution`，失败时用 `inbox_resolve` 修复，不重发消息。CLI `bot-tool <bot> <tool> --args-stdin` 使用相同合同。空的可选字段（`""`、`[]`、`false` 或归零的 `freshness_override`）视为未提供，因此只需恰好一个非空目标；`destination-required` 错误会列出实际收到的目标字段。

若本轮发起来源是启用复核的 Group，成员资格被撤销后不能把回复改道其他 Channel；`bot_send_message` 返回 `refused`，reason 为 `group-reply-source-revoked`。后续独立私聊请求不受影响。

`group-send-review <channel> --accept` 在本地 Group 启用发送复核；`--off` 关闭，无标志时读取状态。
该设置不修改唤醒策略。直接调用 `bot-tool <bot> channel_read --args-stdin`，从 `observationIds`
取得目标群的观察凭据，作为 `observation_id` 传给 `bot_send_message`。`held` 表示尚未发送：读取变化后，
携带 `draft_id`、新观察凭据和改写（或保持原文）的 `body` 复核，最多两次。`channel_action` 的 `action: "drop"` 配合明确的 `channel_id` 和 `draft_id` 放弃草稿，不会解决 Inbox 事项。`expired`、`refused`、`requires-review` 停止自动发送。
凭据不能跨 Bot owner 或 Group 使用。

发送中断后，通过 `bot-tool <bot> channel_action --args-stdin` 传入
`{"channel_id":"...","action":"inspect"}`，读取自己最多 20 条草稿／回执元数据，
待处理记录优先，并返回 `hasMore`；指定 `draft_id` 可查更早的准确记录。检查不发送消息、不结清 Inbox。
每条记录的 `state` 在草稿未结束时为 `held` 或 `requires-review`，结束后为 `committed`、`dropped`
或 `expired`；结束状态不再改变，被停止的草稿在复核时限过后仍显示 `dropped`。
Host 重启后，先读取当前群聊，再用 `recover:true`、`draft_id`、新 `observation_id`
和修正后的 `body` 恢复。旧观察无效，过期时间及已消耗的复核预算不重置。
已提交回执给出原 `messageId`，可读取规范消息核实；同 `draft_id`、同正文重放只返回原消息 ID，
不新增消息或 Admission。正文变化返回 `draft-commit-content-changed`。成员、owner、来源和附件仍须
通过当前授权检查；直接 runner 可能在 Tool 执行前拒绝已撤权的群。

主动让话使用 `bot-tool <bot> channel_action --args-stdin`，传入
`{"channel_id":"...","action":"drop","draft_id":"...","observation_id":"...","yield_to_message_ids":["..."]}`。
先读同伴完整答复；`review.peerMessageIds` 标出已完整返回的同伴消息。成功返回
`dropped`、`reason: explicit-peer-yield` 和 `yieldedToMessageIds`，依据保留在草稿审计与
`bot-trace` 中。未观察、已变更、已清除、自己的消息、Human 消息或仅预览的引用返回
`peer-answer-not-observed`，不会放弃草稿或结清 Inbox。Host 不替模型判断答复是否充分；
独立补充与新直接问题仍走原发送路径，Inbox 只结清显式选择的已完成事项。
`held.review.content` 包含有限新增正文；`review.complete` 为 true 时，可直接把
`review.observationId` 作为 `observation_id` 复核，无需额外 `channel_read`。内容未完整返回时仍须读取缺失部分；省略的内容不会计作已观察。

`channel <group-channel>` 返回 `{channel, channelFingerprint, invitationPolicy:{autoAccept}, wakePolicies}`，拒绝非群频道。稳定创建／邀请参数及重试语义见 [Tob 建群与邀请](#tob-建群与邀请)，Human 在线命令也可使用。

与 Web 界面一样，重命名 Bot 私聊会同时重命名该 Bot。`group-avatar-set` 读取不超过 96 KiB 的 PNG、JPEG 或 WebP 文件。邀请 ID 和入群申请 ID 位于群组的 `invitations` 和 `joinRequests` 中，`channels` 和每个群组命令都会返回。`group-wake-set` 设置成员 Bot 对普通群消息何时唤醒：`all`、`mentions`、`digest`（累计 `--count` 条消息或经过 `--interval` 秒后唤醒，默认 5 和 30）或 `silent`；`--inherit` 让该成员恢复其 Bot 的默认设置。`channel-timeline` 和 `channel-journal` 按聊天视图的方式分页读取消息；`channel-journal` 的 `--through` 取 `channel-timeline` 返回的 `revision`。`channel-retry` 在 Bot 回复失败后让它重新回答一条 Human 私聊消息。加上 `--recovery continue` 和失败卡片的 id 则改为在同一个 Session 里继续中断的回合：Bot 保留已经完成的工具调用，看到中断原因，并被要求先检查结果未知的调用再决定是否重做。即使这一回合已经发过消息或建过 Assignment（普通重试此时会被拒绝）也可以继续；Bot 的 Session 已被替换时以 `session-changed` 拒绝，Bot 正在工作时以 `bot-busy` 拒绝。因 `TRANSPORT`、`TIMEOUT`、`SERVER`、`RATE_LIMIT` 或 `EMPTY_RESPONSE` 失败的回合会在 60 秒后、再失败则 180 秒后自动继续；卡片上的 `autoContinue` 给出第几次和时间。`channel-bot-stop` 取消等待中的自动继续；加上 `--auto-continue-for` 和卡片的请求消息 id 时只取消这一次自动继续，不会停止正在运行的回合，该自动继续已不在等待时以 `not-working` 拒绝。私聊里的新 Human 消息也会取代它。Host 重启打断的回合在启动时以同样方式继续。卡片的 `progress` 给出已完成的工具调用数、最后一个工具和结果未知的工具。`channel-unread` 列出每个有未读的频道的 Bot 未读消息数，即侧边栏每行显示的数字。`channel-mute` 与侧边栏菜单一样把频道设为免打扰：该行变灰，普通消息、提及和回复在搜索与分页之前退出 Activity 消息列表，也不计入全局未读；`--off` 依原有已读、隐藏和稍后提醒规则恢复资格。真实 Channel 已读位置与待审批、问答等明确 Human 请求保持不变。`channel-bot-stop` 是 `bot-stop <bot> --channel <channel>` 的已弃用别名，会在 stderr 打印一行弃用提示；Bot 没有任何运行中的工作时它仍以 `not-working` 拒绝，而 `bot-stop` 视为成功。Bot 的自动运行连续三次因非临时性错误（例如 `INVALID_REQUEST`）失败时，Host 不再重试，而是让它保持停止：在有 Human 消息到达之前不接受自动唤醒，Channel 记录为 `turnStop.cause: "failures"`。如果 Bot 的模型额度或余额用完（`QUOTA`、`ACCOUNT_QUOTA`，或要求等待超过一分钟的 `429`），则立即保持停止：该路由在整个 Host 上休息到 provider 给出的重置时间（`Retry-After` 或「resets in 5d 5h」这类提示，否则一小时），使用同一路由的其他 Bot 在发出请求前就会停下，Channel 记录为 `turnStop.cause: "quota"`，`rests` 列出每个 `provider`、`model` 和 `until`。`channel-react` 给一条消息加上你的表情回应，带 `--remove` 则撤回，并返回该消息的 `reactions`；每条消息最多保留你的 20 个回应，表情必须是单个 emoji。Bot 通过 `channel_action` 的 `action: "react"`、`channel_id`、`react_to` 和 `reaction` 回应；`bot-tool <bot> channel_action --args-stdin` 可直接执行。表情工具不发送正文。`channel-search` 在你可见的消息中不区分大小写地匹配 `--query`，按时间从新到旧返回，并用返回的 `nextCursor` 翻页。 `message-search` 是 Alt+K 和移动端 Chats 搜索背后的全局搜索：在你可见的所有 Bot 私聊和已加入的群里搜索，不含已隐藏的频道，按时间从新到旧返回 `hits`，每项含 `channelId`、`message` 和单行 `snippet`。三个字及以上走全文索引，也会匹配附件文件名；一到两个字逐条扫描，最多返回 200 条。

`group-delete` 和 `channel-purge-confirm` 无法撤销，必须带 `--confirm`。`group-delete` 解散群聊，并删除群里没有被其他会话共享的消息和文件，返回 `{"deleted": true, "messages": n}`；文件清理仍在重试时另含 `cleanupPending`，有消息无法读取删除时另含 `retained`（该群仍留在 `channel-history` 中，再次运行 `group-delete` 会重试删除）。`channel-history` 列出在此变更之前解散的群组，以及删除没有完成的群组，它们的内容仍可清除。清除与历史页面一样分两步：`channel-purge-preview` 列出所选 Source Event 将删除的消息、Bot 受理记录、文件和后续效果，并返回短时有效的 `token`；`channel-purge-confirm` 从标准输入读取 `{"token": …}`，针对同一组 Source Event 执行，范围变化时以错误码拒绝。Source Event 从 `channel-history-sources` 中选取，它用返回的 `before` 游标分页。

`channel-media-target` 通过当前 Human Channel 授权取得受检来源媒体，返回其 canonical Host 文件目标。`channel-media-download` 使用与卡片相同的认证附件路径，将原件字节写入新的本地 `--out` 文件，并在 JSON 中返回大小、MIME 和 SHA-256；目标已存在时拒绝覆盖。两条命令只使用 Channel、Source Event 和 attachment，不选择 Bot，也不调用模型；来源撤销仍返回明确错误码。默认上限为 25 MiB。

对 `channel-media-download` 明确传入 `--representation playback`，可使用与 Channel 播放器相同的准备路径。#1023 Lark 引用视频候选只返回字节识别为 MP4 的原件，不转码，也不能代替浏览器解码验收。不传该参数始终下载原件；不支持播放的格式返回明确错误码，原件仍可独立下载。真实平台和安装包资格见[候选检查点](dev/verification/lark-1023-channel-video.md)。

忙群的草稿初次 held 后最多复核两次。预算耗尽返回 `requires-review`、`budget.exhausted`、
`draftVersion` 和可选动作；新来源消息不能重置已有草稿预算。需要延后时，不带
`resolve_inbox_ids` 放弃草稿，再通过既有 `inbox_snooze` 为已观察且未完成的事项设置时间和说明。
等待中的事项不能标为完成。
预算耗尽后放弃草稿且没有已观察的同伴让话证据时，`keepOpenInboxIds` 返回原请求的
Source Event 和群内 Message ID。这些 ID 不会被同次 `resolve_inbox_ids` 顺带结清，
而会显示在 `inboxResolution.keptOpen`；其它已完成的旁话仍可结清。若选中的 ID 都需保留，
结果为 `kept-open`。未完成的请求使用 `inbox_snooze` 延后；确已取消或完成的事项可另行
显式调用 `inbox_resolve`。有依据的同伴让话仍保留正常结清路径，直接 CLI 使用相同检查。
即使未提供结清 ID 或只结清旁话，也会返回保留原请求并继续处理的指引；结清旁话不代表答案已发送。
仅因消息持续变化而延后时，`suggestedSnoozeUntil` 提供 Host 当前时间之后 30 秒的
`inbox_snooze.until_time` 建议值，本身不创建调度；Human 指定的更晚时间或未满足的
条件优先，取消指令仍终止事项。
在同一原生 Orchestrator turn 内，放弃耗尽预算的草稿后不能重新发送，返回
`dropped-exhausted-draft-defer-turn`；后续一轮可以读取最新上下文继续处理。
独立的直接 CLI 调用不共享原生 turn。

读全要求的上下文后，仍有必要发送的答案可通过同一直接 CLI 传入
`freshness_override: {"draftVersion":3,"reason":"复核后仍有必要回答"}`，同时传原群的
`channel_id`、`draft_id`、`observation_id` 和实际 `body`。版本必须使用结果返回的值，不能猜。
每条预算耗尽草稿只能显式申请继续一次，提交时仍原子核对当前内容。
`override-context-changed-defer` 表示又有新消息或编辑：尚未发送，本次申请已经用完。
读完返回内容，不结清未完成事项，放弃草稿后短暂 snooze，恢复时再读最新消息；
Human 指定的更晚时间或条件仍须遵守。`override-already-attempted-defer` 拒绝重复申请。
成员、停止/归档、过期、purge 和 owner 检查始终生效。
`draft-version-changed`、`override-context-not-observed`、`override-requires-exhausted-draft`
是拒绝结果，不是发送成功。正式 message ID 证明结果，工具 trace 留下选择理由。
Human 要求等待或取消时不得使用 override。

### Bot 资料、侧边栏与部件库

浏览器的[环境创建表单](environment-creation.zh.md)使用同一 Host 能力。Agent 核对时用 `--host` 和私有 `--token-file` 明确指定目标；`create`、`group-create`、`roster-section-create`、`roster-section-rename`、`roster-section-reorder` 和 `channel-assign` 对应界面操作。分别读取两台 Host 的 `list`、`channels` 和 `roster`，确认只有选定 Host 改变。Client 的上次创建目标和浏览范围不会替 CLI 改选 Host。

这些命令设置 Bot 的外观和唤醒规则、整理侧边栏、管理自定义部件，走的是 Web 界面所用的同一组 Host 调用（[#1702](https://github.com/BotHarness/DeepSeekBot/issues/1702)）：

```bash
deepseekbot bot-avatar-set <bot-id> --file ./avatar.png
deepseekbot bot-banner-set <bot-id> --file ./banner.png
printf '{"scene":"…","seed":7}' | deepseekbot bot-banner-set <bot-id> --recipe-stdin
deepseekbot bot-banner-set <bot-id> --clear
deepseekbot bot-appearance-set <bot-id> --recipe-stdin < recipe.json
deepseekbot bot-primary-color-set <bot-id> --color '#3366ff'
deepseekbot bot-primary-color-set <bot-id> --automatic
deepseekbot bot-source-policies <bot-id>
deepseekbot bot-source-policy-set <bot-id> --source-class group-ordinary --wake digest --digest-count 5 --digest-interval 600
deepseekbot bot-source-policy-set <bot-id> --source-class human-dm --delivery turn
deepseekbot bot-source-policy-reset <bot-id> --source-class group-ordinary
deepseekbot bot-standing-limits-set <bot-id> --soul 4000 --core-memory 8000
deepseekbot developer-mode-set --enabled
deepseekbot roster
deepseekbot roster-section-create "Work bots"
deepseekbot roster-batch move <channel-id> <channel-id> --section <section-id>
deepseekbot roster-batch pin <channel-id>
deepseekbot roster-pins-set <channel-id> <channel-id>
deepseekbot roster-hidden-set
deepseekbot roster-section-rename <section-id> --name "Play"
deepseekbot roster-section-reorder <section-id> <section-id>
deepseekbot roster-top-reorder section:<section-id> channel:<channel-id>
deepseekbot roster-section-remove <section-id> --confirm
deepseekbot human-identity
deepseekbot human-name-set --name "Vain"
deepseekbot human-avatar-set --file ./me.webp
deepseekbot human-avatar-set --clear
deepseekbot human-avatars <human-id> <human-id>
deepseekbot human-profile-setup-finish
deepseekbot channel-human-name-set <channel-id> --nickname "Boss"
deepseekbot part-library
deepseekbot part-library-import --file ./parts.zip
deepseekbot part-library-import-image --file ./hat.png --slot <slot> --colors 4 --name Hat
deepseekbot part-library-add --part-stdin --name Bob < part.json
deepseekbot part-library-export --out /tmp/part-library.zip
deepseekbot part-library-export --part-id <part-id> --out /tmp/part.png
```

图片从文件路径读取：头像可以是 PNG、JPEG 或 WebP；横幅是 3:1 的 PNG；`--clear` 把头像恢复默认、把横幅恢复为按名字生成的场景。`bot-appearance-set` 接受与头像编辑器相同的像素配方，并据此重绘头像。`--source-class` 取 `assignment-report`（`--wake conditional|immediate`）、`group-ordinary`（`--wake immediate|digest|mentions|silent`，配合 `--digest-count` 和以秒计的 `--digest-interval`），或 `human-dm`、`bot-dm`、`group-mention`（`--delivery steer|turn`）。侧边栏命令使用 Channel id（私聊为 `dm-<bot-id>`）；`roster-pins-set` 和 `roster-hidden-set` 整体替换列表，不传 id 即清空；`roster-batch move` 不带 `--section` 时移到顶层。`roster-section-remove` 必须带 `--confirm`，分组里的 Channel 会移到顶层。设置了 `--host` 或 `DEEPSEEKBOT_HOST` 时，`human-name-set` 和 `channel-human-name-set` 走 Host；带 `--home` 时仍走离线路径。`human-avatar-set` 设置调用者自己在该 Host 上的聊天头像（PNG、JPEG 或 WebP，不超过 96 KiB；App 会裁成 256×256 的 WebP），不需要 Tobs 账号；之后 `human-identity` 会显示 `avatarVersion`。Team 模式下作用于已登录的成员。`human-avatars` 返回自己和与你同在某个 Channel 的人的头像，每次最多 64 个，其余的不返回。还没设置聊天名字和头像的 Team 成员，`human-identity` 会显示 `profileSetup: "pending"`，App 在登录后会请他们填写一次；`human-profile-setup-finish` 结束这次询问，效果同选择“稍后”。`part-library-export` 把部件 PNG 或整个部件库的 zip 写入 `--out`，并输出文件名和大小；`--part-stdin` 导出以 JSON 给出的已穿戴部件。

### 用命令行管理 IM 应用

```bash
printf '{"token":"…"}' | deepseekbot im-app-add discord --credentials-stdin
deepseekbot im-app-status discord
deepseekbot im-bind <bot-id> --app <app-id>
deepseekbot im-status <bot-id>
deepseekbot im-status <bot-id> --read-mode saved
deepseekbot im-connections [--read-mode saved|status]
deepseekbot messaging-grants <bot-id> --read-mode status
deepseekbot channel-bridges <channel-id> --read-mode saved
deepseekbot channel-ingests <channel>
deepseekbot channel-connect <channel> --bot <bot-id> --conversation <external-id>
deepseekbot im-reconnect <bot-id> --app <app-id>
deepseekbot im-setup-account <channel> --message-id <card-id> [--app <selection-id> [--reconnect|--confirm]]
deepseekbot im-unbind <bot-id> --app <app-id>
deepseekbot im-app-remove discord --app <app-id>
```

`printf '{"query":"接群"}' | deepseekbot bot-tool <bot-id> connector_catalog --args-stdin` 查询 Bot 使用的统一目录，返回匹配的 IM 平台、应用连接和 MCP 服务器。`printf '{"platform":"weixin"}' | deepseekbot bot-tool <bot-id> im_connect --args-stdin` 打开所有者的连接卡片。在另一个终端用 `im-authorize` 或下面的 token 命令授权并绑定账号，再运行 `tool-approval-decide <channel-id> --message-id <card-id> --outcome allowed-once` 确认。只有 Host 查到账号已连接并绑定时，工具才会报告成功。群聊及非所有者私聊返回 `owner-dm-required`，确认后仍未绑定则返回 `account-not-bound` 及设置路径。

`im-authorize qq` 启动原生 QQ 扫码，返回私有 `qrDataUrl` 和 `qq-qr-…` 尝试 ID。扫码后将该 ID 原样传给 `pairing-status <attempt-id> --wait` 查询，或传给 `im-cancel <attempt-id>` 取消。显示已连接后，使用返回的应用引用执行 `im-bind`。授权已有的 QQ 应用时，用 `im-app-add qq --credentials-stdin`。

`im-app-add` 适用于基于 token 的平台（Discord、Slack、QQ、钉钉、企业微信、Matrix）；飞书和微信仍用 `im-authorize`。凭证只从标准输入读取，绝不打印；输出列出每个应用的 id、名称、连接状态和错误码。`im-bind` 把已连接的应用（`im-app-status` 里的 `id`，即 `im-status` 里的 `ref`）绑定到 Bot，`im-status` 显示每个绑定的 `reception`。`channel-connect` 通过该 Bot 的绑定，把外部群聊作为上下文接入 Channel；这个会话必须已被该绑定知晓，所以先在那里 @ 一次应用，再从 `channel-ingests` 的 `candidates` 里选 id。否则 Host 会以 `conversation-unavailable` 拒绝。

`im-status` 和 `messaging-grants` 返回进程内的 `recovery` 状态：`retrying` 包含 `reason`、`attempt`、`nextRetryAt`；`action-required` 包含 `reason`。Provider 暂未就绪时从 250 毫秒开始指数退避，上限 30 秒，持续重试直至恢复。Host 重启后从启用的绑定和授权重建接收器。`im-reconnect` 通过现有 Owner 和当前修订号重连，不改变会话权限。失败的修改会返回错误，不会自动重放。

`im-setup-account` 列出 Owner 私聊中待处理的 `im_connect` 卡片选项。通过 `--app` 传入列表中的选择 ID，即可复用该账号并批准该次请求。`bound-elsewhere` 选项会显示当前绑定的 Bot。确认将账号换绑并停止向原 Bot 投递时，加上 `--confirm`。如果账号已断开，加上 `--reconnect` 尝试重连，再从刷新后的列表选择已连接账号。重连失败时，继续使用平台原有的授权流程。

`im-status`、`messaging-grants` 和 `channel-bridges` 支持 `--read-mode saved|status`。`saved` 快速返回本地配置，标记 `checks: pending`；其中能力和可用性字段不代表已验证的权限。`status` 只检查绑定的账号和会话，返回 `checks: complete`，账号检查仅在本次请求内共享。不传此参数时仍进行完整应用和接入方式发现。修改操作拒绝此参数，并保留实时 Owner 检查。见 [ADR-0343](decisions/im-providers.md#adr-0343)。

Host Owner 可运行 `im-connections` 列出 Host 上所有 Bot 的 App Binding，包括暂停的绑定和 Provider 不可用的绑定。默认使用 `status` 检查已绑定的账号。使用 `--read-mode saved` 可直接读取已保存的绑定（`checks: pending`）。`canOpenSettings` 表示 Host Owner 是否也拥有该 Bot。

### 用命令行管理 IM 消息、审批和失败提醒

```bash
deepseekbot messaging-defaults discord
printf '{"expectedRevision":1,"collection":"mentions","wake":"digest","count":5,"intervalSeconds":30,"identityEnabled":true}' \
  | deepseekbot messaging-defaults-set discord --input-stdin
deepseekbot messaging-grants <bot-id>
deepseekbot messaging-targets <app-ref>
deepseekbot messaging-authorize <bot-id> --app <app-ref> --target <target-ref>
deepseekbot messaging-receive <bot-id> --grant <grant-id> --enabled
deepseekbot messaging-channel-target <bot-id> --grant <grant-id> --channel <channel-id|none>
printf '{"collection":"all","wake":"digest","count":5,"intervalSeconds":30}' \
  | deepseekbot messaging-group-policy <bot-id> --grant <grant-id> --input-stdin
printf '{"mode":"follow","expectedRevision":0,"wake":null}' \
  | deepseekbot messaging-thread-policy <bot-id> --source <source-event-id> --input-stdin
deepseekbot messaging-source <bot-id> --source <source-event-id>
printf '{"kind":"mute","grantId":"<grant-id>","expectedRevision":2,"muted":true}' \
  | deepseekbot messaging-conversation <bot-id> --input-stdin
deepseekbot messaging-send <bot-id> --grant <grant-id> --body-stdin [--request-id <id>]
deepseekbot messaging-reachable <bot-id> --binding <binding-id> [--cursor <cursor>]
deepseekbot messaging-post <bot-id> --binding <binding-id> --conversation <group-id> --body-stdin [--request-id <id>]
deepseekbot messaging-post-status <bot-id> --binding <binding-id> --conversation <group-id> --body-stdin --request-id <id>
deepseekbot messaging-post-limit <bot-id> --binding <binding-id> --limit <1-10000|none>
deepseekbot messaging-group-interactions <bot-id> --binding <binding-id> --enabled|--disabled|--inherit
deepseekbot messaging-revoke <bot-id> --grant <grant-id> --confirm
printf '{"kind":"policy","restricted":true,"expectedRevision":0}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"delete-role","id":"<role-id>","expectedRevision":2}' | deepseekbot sender-access <bot-id> --input-stdin --confirm
printf '{"kind":"block-sender","bindingId":"<binding-id>","actorId":"<actor-id>"}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"unblock-sender","bindingId":"<binding-id>","actorId":"<actor-id>","expectedRevision":1}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"block-conversation","bindingId":"<binding-id>","conversation":{"kind":"group","id":"<conversation-id>"},"name":"QA"}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"unblock-conversation","bindingId":"<binding-id>","conversation":{"kind":"group","id":"<conversation-id>"},"expectedRevision":1}' | deepseekbot sender-access <bot-id> --input-stdin
deepseekbot channel-bridges <channel-id>
printf '{"kind":"add","grantId":"<grant-id>","expectedGrantRevision":2,"name":"QA","enabled":true,"collection":"mentions"}' \
  | deepseekbot channel-bridge <channel-id> --input-stdin
deepseekbot approval-routes <bot-id>
deepseekbot approval-route <bot-id> --pairing <pairing-id|none>
deepseekbot approval-test <bot-id>
deepseekbot approval-retry <bot-id> --delivery <delivery-id>
deepseekbot question-deliveries <bot-id>
deepseekbot question-retry <bot-id> --delivery <delivery-id>
deepseekbot failure-alerts <bot-id>
deepseekbot failure-alerts-set <bot-id> --enabled
deepseekbot failure-alerts-test <bot-id>
deepseekbot failure-alerts-retry <bot-id> --delivery <delivery-id>
```

`groupInteractions` 决定 Bot 的提问或执行审批发到哪里：适用于提问或审批的这一轮正在处理来自同一账号 IM 群（飞书、Slack 或 Discord）的消息时。未设置时，提问作为该群里的回复发出，审批发到选定的管理 DM，并写明来自哪个群；`true` 时两者都发到群里；`false` 时两者都发到管理 DM。在群里，任何持有已批准管理配对且具备相应权限的人都能回答或审批。Binding 自己的值优先于平台默认值。`messaging-group-interactions` 为单个 Binding 设置（`--enabled`、`--disabled`），`--inherit` 恢复跟随平台默认值；`messaging-defaults-set` 接受 `true`、`false`，或用 `null` 恢复为未设置；保存时省略该字段会保留原值。`messaging-defaults`、`messaging-grants` 和两个设置命令会输出 `groupPlacement`：提问和审批现在发到哪里，以及该值来自 Binding、平台默认值还是内置默认值。更改只影响新的请求：已发到群里的请求仍按当前权限在该群处理。明确关闭（`--disabled` 或 `false`）后，已在群里的提问或审批不能在该群处理：会一直待处理，直到更改该设置、在 Web 客户端处理，或过期。群卡片不提供保存精确规则（[#5244](https://github.com/BotHarness/DeepSeekBot/issues/5244)、[#5236](https://github.com/BotHarness/DeepSeekBot/issues/5236)）。

对于已核验的微信私聊连接器，update JSON 支持独立的 `dmMirror` 与 `dmForward` 布尔值，两者默认均为 `false`。先读取 `channel-bridges`，再携带当前 Grant／route revision 提交设置。同一 Binding 与会话的入口共享偏好；离线时仍可关闭，关闭停止未提交操作，不清除历史、不撤销正常回复权限。转发需要同一账户中已有的主动发送目标。例如，在其他字段不变的 update payload 中加入 `"dmMirror":true,"dmForward":false`，即可只开启本地镜像。

这些命令调用的 Host bridge 方法，与 Bot 的 IM 设置、Channel 桥接列表以及审批和失败提醒卡片相同，所以 Host 会做同样的检查，并以同样的错误码拒绝。`messaging-grants` 列出 Bot 已授权的会话（授权 id、版本、接收状态、群聊和话题策略）以及各绑定的发帖上限，不输出目标摘要和应用指纹。结构化修改从 `--input-stdin` 读取一个 JSON 对象，格式与 Web UI 发送的一致，包括其中的 `expectedRevision`，因此并发修改会失败而不会被覆盖；`approval-route`、`failure-alerts-set` 和 `messaging-post-limit` 会自己读取当前版本。`messaging-send` 和 `messaging-post` 会打印所用的 `requestId`：用同一个 `--request-id` 重试会返回已有的帖子而不会重复发送，`messaging-post-status` 只读回结果、不会再发。与 Web UI 的确认对话框一致，`messaging-revoke`、屏蔽会话、删除桥接以及 `delete-*` 类发送者权限修改都需要 `--confirm`。只向你有权测试的 IM 会话发送消息。

`messaging-source` 在 `source.replyCapability` 中返回 QQ 回复能力，`bridge_read` 则返回顶层 `replyCapability`。两者都检查原群及原消息。`unavailable` 会附上原因，比如缺少 @、Provider 不可用或回复窗口已过期。`provider-checked` 表示查询时授权和 Provider 回复路径通过检查。`requires-provider-check` 表示发送前无法确认。实际发送时仍会检查路径，失败时返回能力状态和原因。`bot-tool <bot-id> bot_send_message --args-stdin` 返回同样的结果。Bot 回复失败后，同一轮直接指定目的地的发送会被拒绝。

### 用命令行操作浏览器和 Computer

```bash
deepseekbot browser-open <bot-id>
deepseekbot browser-frame <bot-id> --out /tmp/frame.jpg
deepseekbot browser-takeover <bot-id> --enabled
deepseekbot browser-takeover <bot-id> --disabled
deepseekbot browser-stop <bot-id>
deepseekbot computer-status
deepseekbot computer-unlock-status
deepseekbot computer-start --target local
deepseekbot computer-stop
deepseekbot computer-frame --out /tmp/desktop.jpg
deepseekbot computer-takeover --enabled
echo '{"kind":"click","x":10,"y":20}' | deepseekbot computer-input --args-stdin
deepseekbot computer-takeover --disabled
deepseekbot grants <bot-id>
```

`browser-open` 启动 Bot 的浏览器（需要已开启浏览器权限），返回标签页和查看地址。`browser-frame` 把当前画面保存到一个绝对路径，并报告大小和视口，Agent 可以借此看到 Bot 看到的内容。`browser-takeover --enabled` 暂停 Bot 的浏览器以便人工操作，`--disabled` 交还。`computer-start` 带上面板按钮发送的同一个显式授权；用 `computer-status` 读取结果，被拒时 `status.detail` 会说明原因，例如缺少系统权限或显示器。`grants` 从在线 Host 列出 Bot 的工作区授权。路由拒绝时保留 Host 的错误码，或返回 `host-refused` 加上它的说明。

`computer-unlock-status` 查询 Mac 原生助手的能力和锁屏状态。`ready` 表示已连接签名助手。
`accessibility-required` 表示需要在 Mac 的系统设置中允许助手使用辅助功能。解锁时，在已配对的
iPhone 上打开 Computer。

对于使用旧版帧查看器的 Computer 目标，`computer-frame` 把当前桌面画面保存到一个绝对路径，并报告大小、`mimeType`（`image/jpeg`；Host 无法编码 JPEG 时为 `image/png`）、`seq` 和目标。已配对的手机轮询的也是这一帧：`GET /api/computer/frame?after=<seq>` 会等到画面变化，画面不变时返回 204。`computer-input --args-stdin` 向这个桌面发送一次人工操作：`{"kind":"click","x":10,"y":20}`（可加 `"button":"right"`、`"count":2`）、`{"kind":"scroll","direction":"down","amount":3}`、`{"kind":"type","text":"hi"}` 或 `{"kind":"key","key":"return","modifiers":["meta"]}`。坐标是上一帧画面的像素。Computer 停止时两者都会以 `not-running` 拒绝。发送操作前要先执行 `computer-takeover --enabled`，否则会以 `not-paused` 拒绝。Computer 还没有产生画面时，`computer-frame` 以 `no-frame` 拒绝。`computer-takeover --enabled` 会等 Bot 正在进行的 Computer 调用结束（最多 10 秒）后再返回，暂停开始后才完成的调用结果不会交给 Bot。暂停期间 Bot 的所有 Computer 工具调用都会被拒绝，包括截图，所以你输密码时 Bot 不能移走焦点，也看不到屏幕。手机持续轮询画面或发送操作时暂停一直有效，最后一次之后 30 秒自动结束；`computer-takeover --disabled` 立即交还。

对于 Container Computer，桌面驱动安装或连接期间，这两个命令都可能返回可重试的
`preparing`。请等待一秒后重试。返回此拒绝时不会发送输入。容器运行期间，
`computer-status` 通过 `driverPreparation` 报告驱动状态。

### 使用当前 Linux 桌面

从当前登录的 GNOME Wayland 或 X11 桌面启动 Host。选中此目标后，Bot 和已配对的手机都能看到所共享的整块屏幕。

```bash
deepseekbot computer-target
deepseekbot computer-target --target current-desktop --confirm
deepseekbot computer-start --target current-desktop
deepseekbot computer-status
```

在 GNOME Wayland 上，在系统共享对话框选择显示器，允许远程交互，勾选记住此次选择。如果需要输入文字，还要打开“允许访问剪贴板”，再点共享。Ubuntu 上的 Host 需要 `xdg-desktop-portal-gnome`、`python3-gi`、`gir1.2-gtk-4.0`、`gir1.2-gstreamer-1.0`、`gstreamer1.0-pipewire`、`gstreamer1.0-plugins-base` 和 `gstreamer1.0-plugins-good`。

`computer-tools` 列出当前桌面可用的操作。用 `computer-tool <Bot ID> get_desktop_state --out <绝对路径>` 查看画面。再用 `--args-stdin` 向 `click`、`scroll`、`type_text`、`press_key` 或 `hotkey` 传参。Wayland 输入发往当前获得焦点的应用，坐标取自最新截图。`type_text` 通过 GNOME 剪贴板粘贴 UTF-8 文字，可以输入当前键盘布局之外的字符。这会替换电脑的剪贴板内容，需要在共享时允许剪贴板。请在电脑上输入凭据。Bot Browser 用独立的浏览器资料在同一个桌面打开可见窗口。

查看 `status.state` 是否为 `running`。检查失败时，`status.refusal` 给出错误码，`status.detail` 给出下一步。通过局域网连接已配对的 Android，打开 **Computer**。用 CLI 驱动同一观看链路时，运行 `computer-video open --out <绝对路径>`。帧流返回 `binding` 和 `transport: "frames"`。将绑定 JSON 传给 `computer-video frame --args-stdin --out <绝对路径>`，并在 `takeover`、`input` 和 `release` 时复用绑定。如果等待新画面超时，CLI 返回 `no-frame`，可以用同一路径重试。只有 `resume` 会结束 Bot 暂停。每次保存 Computer 桌面画面时，使用 CLI 所在电脑上的新绝对路径。如果在暂停期间切换到 Linux 本机 Computer，用 `computer-video status` 读取新的 `runtimeId`，再通过标准输入传给 `computer-video resume --args-stdin`。

锁屏时 GNOME 会停止共享。`computer-status` 和 `computer-video status` 会报告 `desktop-locked`。请在电脑上解锁。Host 会尝试恢复保存的授权，画面恢复前报告 `desktop-restoring`。如果 GNOME 再次显示共享对话框，请在电脑上确认。画面恢复后，Computer 和 Bot Browser 仍保持暂停，直到明确执行 `computer-video resume`。

### Activity、委派、会话与审批规则

```bash
deepseekbot activity --category action --limit 20
deepseekbot activity --source all
deepseekbot activity --category replies --search budget --unread --sort mentions-first
deepseekbot activity-watch --category unread --watch-seconds 10
deepseekbot activity-status
deepseekbot activity-dismiss <item-id> --source-key <source-event-id>
deepseekbot activity-dismiss-all --confirm [--kind <kind>] [--category action|info|unread|replies] [--bot <id>] [--channel <id>]
deepseekbot activity --category replies --dismissed
deepseekbot activity-restore <item-id> --source-key <source-event-id>
deepseekbot activity-snooze <item-id> --source-key <source-event-id> --until 2026-10-15T09:00:00Z
deepseekbot activity-snooze <item-id> --source-key <source-event-id> --clear
deepseekbot activity --category action --snoozed
deepseekbot activity-ignore <report-source-event-id>
deepseekbot assignment-context <bot-id> --session <session-id> --source <source-event-id>
deepseekbot assignments <bot-id> [--search <text>] [--activity idle,working] [--include-archived] [--limit 20] [--cursor <next>]
deepseekbot assignment <bot-id> --session <session-id>
deepseekbot assignment-timeline <bot-id> --session <session-id>
deepseekbot session-subagents <bot-id> --session <root-session-id>
deepseekbot session-progress <bot-id> --session <root-session-id>[,<root-session-id>…]
deepseekbot session-transcript <bot-id> --session <root-session-id>
deepseekbot session-model <bot-id> --session <root-session-id> [--set '<choice-json>' | --clear]
deepseekbot session-model <bot-id>
deepseekbot session-live <bot-id> --session <root-session-id> --after <revision>
deepseekbot session-tool <bot-id> --session <root-session-id> --call <tool-call-id>
deepseekbot channel-assignments <group-channel>
deepseekbot channel-assign <channel> --section <section-id> --index 0
deepseekbot session-ids
deepseekbot session-owner <session-id>
deepseekbot session-archive-set <bot-id> --session <session-id> --archived
deepseekbot session-send <bot-id> <orchestrator-session-id> [--] <text>
deepseekbot session-stop <bot-id> <session-id> [--channel <channel-id>]
deepseekbot session-stop <bot-id> --activity <activity-id> [--channel <channel-id>]
deepseekbot bot-stop <bot-id> [--channel <channel-id>]
deepseekbot tool-approval-rules <bot-id>
deepseekbot tool-approval-history <bot-id> [--limit 30] [--cursor <next>]
deepseekbot tool-approval-rule-revoke <bot-id> --rule <rule-id> --confirm
deepseekbot grant-revoke <bot-id> --grant <grant-id> --confirm
deepseekbot grant-write-set <bot-id> --grant <grant-id> --disabled
deepseekbot private-mcp-set <bot-id> --server <name> --enabled
deepseekbot private-mcp-remove <bot-id> --server <name> --confirm
```

审批卡创建的规则也显示在 Bot 权限的「总是允许 · 此 Bot」列表。这与 `tool-approval-rules` 读取的是同一规范规则，使用 `tool-approval-rule-revoke` 撤销。规则保留 Bot、角色和授权范围，不随共享模板及其副本传播。CLI 撤销后重新读取权限列表，下次匹配调用恢复现有审核流程。

`session-stop <bot-id> <session-id>` 停止 Bot 的一个运行中的 Session，与 Sessions 面板中该行的停止按钮相同。它的 Subagent 随之停止，Bot 的其他 Session 继续运行。返回 `stopped` 和 `alreadyIdle`，均为 `{ botSlug, sessionId, role }` 列表：空闲、已停止或重复停止的 Session 出现在 `alreadyIdle` 中，命令仍然成功。Bot 不拥有的 Session 以 `unknown-session` 拒绝。带 `--channel` 时，发起停止的 Channel 会收到一行通知（`turnStop.target`，结果中另有 `messageId`），但只在该 Session 属于这个 Channel 时才发：Orchestrator 对应 Bot 所在的 Channel，Assignment 只对应发起它的 Channel。

#### Host 会话

```bash
deepseekbot session-list [--search <文本>] [--sort last-human-turn|created|last-activity] [--source all|native|bot:<slug>] [--include-archived] [--limit <1-200>] [--cursor <游标>]
deepseekbot session-list-changes [--since <seq> [--epoch <epoch>]]
deepseekbot session-import-list
deepseekbot session-create (--cwd <路径> | --workspace <workspace-id>) [--model <Model-Choice-JSON>] [--session <空白会话-id>] --message <文本>
deepseekbot session-answer-approval --session <session-id> --request <request-id> --decision allowed-once|rejected
deepseekbot session-answer-question --session <session-id> --request <request-id> --answer-stdin < answer.json
deepseekbot session-stop --session <session-id>
deepseekbot session-archive --session <session-id> --confirm
deepseekbot session-transcript --session <native-session-id>
deepseekbot session-live --session <native-session-id> [--after <revision>]
deepseekbot session-send <native-session-id> [--] <text>
deepseekbot session-model --session <native-session-id> [--set <Model-Choice-JSON> | --clear]
deepseekbot session-model
```

这些命令通过已认证的在线 Host 执行。`session-list` 默认按最近的 Human 消息时间降序列出根会话。用 `--sort created` 按创建时间降序排列，或用 `--sort last-activity` 按最近活动排序。`--search` 匹配会话标题和 Human 发送的消息，可与 `--source native` 或 `--source bot:<slug>` 组合。默认来源为 `all`。列表包含来源、已有标题、文件夹名称、运行状态、`lastPromptAt` 和 `updatedAt`。传 `--limit` 时只返回一页和 `nextCursor`，把它作为 `--cursor` 传入即可读取下一页。`session-list-changes` 不带 `--since` 时返回当前变更游标（`reset: true`）。带上之前游标中的 `--since` 和 `--epoch` 时，返回变化的行、被删除会话的 ID 和新游标；如果 Host 已重启、变更记录已不包含该游标，或团队成员可见的 Bot 会话范围有变化（Bot 转给或转出该成员，或其他 Human 的私信让这个 Bot 的会话对其变为私密），则返回 `reset: true`，此时需重新读取完整列表。Host Owner 可以查看原生会话。团队成员可以查看自己的 Bot 会话，仍受现有会话隐私规则约束。读取原生会话、查看实时输出、发送消息和选择模型均需要 Host Owner 权限。DSH 接收原生会话消息后，命令返回 `requestId`。操作 Bot 会话时仍需传入 Bot ID。原生会话可选择 API 模型，`--clear` 恢复会话的原始模型。不带 Bot ID 和 `--session` 的 `session-model` 读取新建原生会话会使用的 `default` 模型，手机在发出第一条消息前用它在新会话输入框里显示模型。

Host Owner 可以从 `session-transcript` 和 `session-live` 的 `pendingInput` 读取原生审批和提问卡片。原生审批带有 `preview`，即待执行工具调用的主要参数（`bash` 时为命令），与 DSH 的 `reason` 并列；`activity --source all` 中的 `nativeSession.request` 是同一张卡片。用相应命令回答，并传入卡片的 `requestId`。回答提问时，通过 stdin 提交 JSON，例如 `{"answers":[{"id":"format","selected":["Compact"]}]}`，每个问题对应一项。自由文本答案使用 `"selected":[]` 和 `custom` 字符串。使用空的 `selected` 并省略 `custom` 可跳过单个问题。已结束的请求返回 `session-input-not-pending`。

`session-stop --session` 请求 DSH 取消原生会话的当前回合。`session-archive` 归档空闲的原生会话。归档正在运行的会话前，请先停止并等待当前回合结束。列表和搜索默认隐藏已归档会话。使用 `--include-archived` 可查看这些会话，条目带有 `archived: true`。团队成员没有查看或处理原生会话请求的权限。

`session-create` 与手机的新会话页面一样启动原生会话：DSH 在文件夹（`--cwd`）或 DSH Workspace（`--workspace`，即 `workspace/create` 返回的 `workspaceId`；`spaces/local-human` 这类团队空间 id 不是 DSH Workspace，请用 `--cwd` 传它的文件夹）中创建会话，应用可选的 API 模型（`--model`，否则使用 Default 预设），再把 `--message` 作为第一条消息发送。命令返回 `{ sessionId, requestId }`，可用 `session-live --session <sessionId>` 跟踪回复。只有 Host Owner 可以创建原生会话；团队成员的请求在到达该方法之前就会以 `remote-access/denied` 被拒绝，该方法本身也会以 `permission-required` 拒绝非 Owner。Routing Group 或订阅引擎选择会在创建前以 `usage` 拒绝。若 DSH 已创建会话但随后选择模型失败，错误会带上 `details.sessionId`；用 `--session <该 id>` 重试，DSH 会复用这个空白会话，不会再新建一个。

`session-send <bot-id> <orchestrator-session-id> <text>` 把 Human 的文字直接发进 Bot 当前的 Orchestrator Session，与该 Session 详情里的输入框相同。这是少用的主动 steer。任何 Channel 都不显示这段文字：Session 收到原文，前面只有一行说明这是 Human 在 Session 详情里写的；Bot Inbox 把它记为 Human 在其 DM 上的 Source Event，重启或 compaction 后仍在。无论 `human-dm` 投递设置如何，运行中的 turn 都在下一步收到它；Bot 正在准备或整理 Memory 时，它改为等到下一个 turn；空闲的 Orchestrator 会被唤醒。Bot 不必回复；带这个 `source_event_id` 的 `bot_send_message` 发到 Human 的 DM，不带引用。文字以 `-` 开头时，在它前面加 `--`；看起来像密钥参数的文字（如 `--token`、`--api-key=…`）仍以 `secret-in-argv` 拒绝，因为密钥从不经由参数传递。返回 `{ sourceEventId }`。Bot 能接收消息时，其他 Session 以 `invalid-input` 拒绝；Bot 此刻不能接收消息时（例如已暂停），以 `unavailable` 拒绝。

`session-stop <bot-id> --activity <activity-id>` 停止 Bot 实时活动快照中某一行（`sessions[].id`）对应的 Session，与消息面板顶部弹出框中该行的停止按钮相同。该行已消失表示 Session 已结束，命令返回空的 `stopped` 和 `alreadyIdle` 列表，仍然成功。Session id 和 `--activity` 只能传其中一个。

停止 **Assignment** 不会唤醒 Orchestrator；它的下一轮会读到一条 Host 生命周期通知，说明 Human 停止了该 Assignment。停止就是暂停：该 Assignment 保留历史且不会被归档，下一条 Assignment Request（无论来自 Orchestrator 的 `send_assignment_request` 还是 Human）都会唤醒它并尝试投递请求，不管是谁停的（投递结果见下文的 `delivery`）。`unarchive_assignment` 也能恢复它，请求作为可选的 `message` 传入。不带 `message` 时，`unarchive_assignment` 只恢复它，不发送任何内容。带 `message`（以及可选的 `mode`，默认 `next-turn`，或 `next-step`）时，请求走与 `send_assignment_request` 相同的 Assignment Request 投递路径和拒绝规则；`delivery` 为 `steer` 表示已投递，`followup` 表示已排队（带 `acceptance: "pending"` 时，Assignment 接受前仍可能失败，重发前先查看该 Session），`code: "request-not-delivered"`（请求被带码拒绝时附带 `requestCode`，例如容量已满）表示 Assignment 已处于活动状态但没有收到请求。无效的 `mode`、空白的 `message`，或只给 `mode` 不给 `message`，会在取消归档之前被拒绝。在 Assignment 的 Session detail 里发送消息时，它以这段文字作为 `message` 调用 `unarchive_assignment`，所以已停止或已归档的 Assignment 会恢复，消息按同样的投递规则处理，Orchestrator 读到的静默直接请求通知与 `send_assignment_request` 相同。不经过模型：

```bash
printf '{"session_id":"<assignment-session-id>","message":"Human 还是要这个，继续"}' | deepseekbot bot-tool <bot-id> unarchive_assignment --args-stdin
```

`link_message_sessions` 把 Bot 自己在 Human 私聊里发出的一条消息，绑定到这条消息所汇报的 Assignment Session 上；每个 Session 在这条消息上显示为一个 Session 链接。Orchestrator 先发回执，再创建 Assignment，最后用新的 Session id 绑定这条回执。再次调用会给同一条消息追加 Session，包括之后的步骤或回合才创建的；已经绑定的 Session 保留第一次的类型。本回合创建或晚于该消息创建的 Session 记为 `created`（新建），其余记为 `sent`。如果一个回合创建了 Assignment 或给它发了请求、在 Human 私聊里只发了一条消息、却没有调用绑定，Host 会在回合结束时把这些 Session 绑定到那条消息上。不是该 Bot 在 Human 私聊里发的消息，或不是它的 Assignment 的 Session，会被拒绝。`bot_send_message` 不再接受 `session_ids`。不经过模型：

```bash
printf '{"message_id":"<message-id>","session_ids":["<assignment-session-id>"]}' | deepseekbot bot-tool <bot-id> link_message_sessions --args-stdin
```

停止 **Orchestrator** 只打断它当前的回合（或等待中的自动继续）。它的 Assignment 继续运行，其他一切不变：下一条消息、Assignment 汇报或其他唤醒照常开启新回合，这一回合会带上一条关于停止的 Host 说明。在 Sessions 面板中，如果有正在运行的 Assignment，停止前会先询问，并可选择一并停止它们（Bot Stop）。

`bot-stop <bot-id>` 即 Bot Stop：停止 Bot 的 Orchestrator 和所有运行中的 Assignment 及其 Subagent，语义同样只是打断。它是幂等的：没有运行中的工作时返回空的 `stopped`。每个被停止的 Assignment 都可以像单独停止的一样，用 Assignment Request 继续。带 `--channel` 时通知（`turnStop.target.scope: "bot"`）只发到该 Channel，且只在 Bot 属于该 Channel 时发。IM 的 `/stop` 和输入框的停止按钮都执行 Bot Stop。

`activity-status` 请求完整的消息分类摘要，返回 `unreadCount`、`hasAction`，以及支持该能力的 Host 返回的 `messageCounts: { replies, other }`。分类在可见性与 Channel 免打扰过滤后，对未读 Source Event 去重并分成个人消息和其他消息；已读保留的提及／回复、已处理请求不点亮消息红点。该摘要不受 Activity 分页和浏览器筛选影响。旧 Host 可能省略 `messageCounts`，缺失不代表零。control rail 红点偏好只在当前浏览器和 Host origin 保存，不改动 CLI 返回的真实状态。

`activity-watch` 先订阅现有已认证 roster 实时流，再读取基线。观测 1–60 秒（默认 10 秒）后，仅输出一个 JSON，包含 `initial`、`current` 和 `invalidations` 数量。两次快照沿用 `activity` 的 Activity 查询与筛选；中间事件仅通知数据失效，不另存通知。流提前中断返回编码拒绝。`--timeout` 应长于观测窗口。

`activity --source all|bot|native` 选择「活动」覆盖哪些会话。不传时只列 Bot 条目，与以前一致。`all` 把 Host Owner 原生会话的待处理请求（审批和提问，`kind` 为 `native-session-input`，`botSlug` 为空，`nativeSession` 带 `sessionId`、`sessionTitle`、`folderName`（会话文件夹名，已知时）、`cwd`（完整工作目录，已知时）、`input` 和 `request`（与 `session-transcript` 中相同的待处理审批或提问））加入第一页 `action`，与 Bot 条目并列；`native` 只返回这些原生请求，不含 Bot 条目。原生条目在请求被回答或取消后消失，不能清理或稍后提醒。`activity-status --source all` 把它们和 Bot 待办一起计入 `hasAction`；`activity-status --source native` 只按原生请求设置 `hasAction`。只有 Host Owner 能看到它们及其推送，且仅在 `nativeSessionAttention`（默认 `true`，用 `settings-set botharness-client` 设置）开启时出现；关闭后原生请求不进入「活动」也不推送，但 `sessions` 的每一行仍有 `status`（`running`、`needs-you` 或 `idle`）和 `attention`（`approval`、`question` 或 `failed`）。旧 Host 对 `--source` 返回 `host-query-unsupported`。

`activity --search <文字>` 在分页前搜索安全的 Activity 摘要、Channel 名称和 Bot slug（最多 200 字符）。`--unread` 仅保留未读的个人消息，不隐藏待处理事项。`--sort newest|oldest` 按时间排序；`--category replies --sort mentions-first` 将提及排在回复前。使用 `--cursor` 时须保持筛选条件不变。搜索、未读筛选和提及排序要求查询版本 1；旧 Host 返回 `host-query-unsupported`，不会静默返回部分结果。

`activity*` 命令在 #3321 之前叫 `inbox*`，旧名字仍然可用。`activity` 返回「活动」的一页（`items` 和 `nextCursor`），可以像「活动」的筛选一样按 `--category`（`action`、`info`、`unread`、`replies`、`handled`）、`--bot` 或 `--channel` 筛选。`activity-dismiss` 接收条目的 `id`，条目带有 `sourceEventId` 时把它作为 `--source-key` 传入；`activity-dismiss-all --confirm` 一次移除所有活动条目，或只移除某个 `--kind`（例如 `bot-message-needs-repair`）的条目，并可用 `--category`、`--bot`、`--channel` 限定范围；被清理的未读会话、回复和提及会一并标为已读（读到该条消息为止）；返回 `dismissed`、`read`（标为已读的会话数）和 `more`（每次最多 1000 条，仍有剩余时 `more: true`），对应网页和手机「活动」里的「清理…」菜单。`activity --dismissed` 列出已移除的条目（对应手机上的「已清理」筛选），`activity-restore` 用同样的 `id` 和 `--source-key` 把一条恢复回来，旧版 Host 会以 `host-query-unsupported` 失败；`activity-ignore` 把一条仅供知悉的委派汇报标为已读。`activity-snooze` 把需要处理、通知或回复里的条目隐藏到 `--until`（最多 30 天后），对应网页 Inbox 的「稍后提醒」；`--clear` 立即让它回来，`activity --snoozed` 列出仍在延后的条目及其 `snoozedUntil`。`assignment-context` 读取 `assignment-report` 条目背后的汇报。`assignments` 按最近更新顺序列出 Bot 的委派任务，每条都带 `title`（委派标题）和 `description`（委派描述）、活动状态、Continuity Key 和最新汇报；`--search` 不区分大小写地匹配标题、描述、Continuity Key 和最新汇报摘要，`--activity` 用逗号列出要保留的 `working`、`idle`、`error`、`stopping`、`stopped`，`--include-archived` 同时列出已归档的，`--cursor` 用上一页的 `nextCursor` 在相同筛选下继续（`--limit` 为 1–50，默认 20）。它读取的就是 Bot 的 `list_assignments` 所用的 Assignment Directory。`assignment` 按 `--session` 查看一个委派任务。`assignment-timeline` 返回该委派任务、它的 `rounds`（轮次）及 `lanes` 中的时间线。每一轮是委派 Agent 的一个 turn：第 1 轮为 `created`，之后为 `continued`（Orchestrator 又发来一个请求），每轮带开始时间和 Orchestrator 指令 `instruction` 的前 280 个字符；保留最新 20 轮，`omittedRounds` 统计其余。MAIN 条目和 Subagent 泳道带有所属的 `round`。泳道先是 `main`（委派 Agent），再按创建顺序列出每个 DSH Subagent，记为 `subagent` 1、2…（最多最近 20 个，其余数量见 `omittedSubagents`）。每条泳道保留最近 40 条 `entries`，每条带工具名、`kind`、`status`（`running`、`done`、`failed`、`denied` 或 `cancelled`）、时间，以及仅在工具声明时才有的简短公开 `detail`；原始工具输入和输出不会出现。每条泳道还带 `state`（`running`、`done`、`failed`、`cancelled` 或 `idle`）、首末事件时间，以及该会话调用过模型后实际使用的 `route`（`provider`、`model`、`reasoningEffort`）。Sessions 面板和群组 Work 面板里 Assignment 行上的“执行过程”按钮读取的就是它：按轮次列出 Orchestrator 的指示、MAIN 步骤和这一轮开出的 Subagent。`session-subagents` 对 Bot 拥有的任一根会话（Orchestrator 或 Assignment）返回同样的 `subagent` 泳道，因此也覆盖 Orchestrator 自己用 `bot_subagent` 派出的 Subagent；会话面板和群聊 Work 面板展开某一行时读取它。`session-progress` 读取 Bot 拥有的至多 30 个根会话（`--session a,b,c`）的 DSH 目标（`objective`、`phase` 为 `active`/`paused`/`blocked`/`complete`、`roundsStarted`、`maxGoalRounds`，受阻时还有 `blockedReason`）和来自 `todo_write` 的当前任务清单（每项 `content` 和 `status` 为 `pending`/`in_progress`/`completed`，与 DSH 一样保留到下一轮开始），以及 `lastEventAt`；不属于该 Bot 的会话返回 `error: "not-found"`。会话面板用它显示每一行的进度和目标。`session-transcript` 按顺序以 `items` 读取一个根会话的记录：每条 `input`（文本、`turn` 和 `source`，指示或 Human 消息为 `user`，唤醒为 `system`）、`reasoning` 和 `reply` 文本（各最多 8000 个字符）、`tool` 步骤（`status` 和仅公开的 `detail` 与 `assignment-timeline` 相同），以及带 `state` 的 `turn-end`；保留不超过 256 KiB 的最新 200 条，更早的数量见 `omitted`，第一条的序号见 `start`，并用 `running` 说明是否有 turn 正在运行。`--before <序号>` 读取该序号之前的条目，`--limit`（1–200）限制条数，`--max-bytes`（4096–262144）限制回答大小；手机就是这样按 48 KiB 一页读取，并用「显示较早的 N 条记录」加载更早的部分。旧版 Host 会忽略这些选项，仍返回最新 200 条。`system` 输入还带 `trigger`（`request`、`goal`、`agent`、`team`、`subagent`、`github`、`webhook`、`schedule`、`job` 或 `plugin`），Host 自行注入的上下文（运行环境、技能目录）不列出。模型流式输出过的 `reasoning` 带 `durationMs`；`tool` 步骤带 `command`、`path` 或 `url`（私密输入的工具不带），改文件时带 `added` 和 `removed` 行数，并带 `endedAt`；`turn-end` 带 `usage`（总 `tokens`、输出 `output` 和生成用时 `outputMs`，可算出每秒 token 数）。`seq` 是读到的最后一个事件。会话详情面板读取的就是它。`session-live` 读取正在运行的根会话此刻的流式内容：还没写入记录的思考、回复和工具调用，以及 `revision` 和它们接在其后的记录 `seq`；加 `--after <revision>` 时最多等 12 秒直到下一次变化，会话详情面板就是这样流式显示的。`session-tool` 按 `--call` 读取一个工具步骤的全部内容：命令及其输出和退出码、改文件前后的文本、读到的文件行、搜索匹配、网页或搜索链接，或其他工具的输入和结果。`channel-assignments` 列出群组 Channel 的委派工作；`channel-assign` 把 Channel 移到侧栏的某个分组（`--unsectioned` 移出分组）。`session-ids` 列出 Bot 拥有的根会话，`session-owner` 说明某个会话属于哪个 Bot、以什么角色运行。`tool-approval-rules` 列出 Bot 的"总是允许"规则；每条规则的 `autoApprovedCount` 是它不经询问就批准的请求次数，每个请求只计一次。`tool-approval-history` 按从新到旧列出 Human 对该 Bot 批准卡片的答复：每条包含工具、输入、`outcome`（`allowed-once`、`allowed-always-tool`、`allowed-always-exact`、`allowed-always-all` 或 `rejected`）、`channelId` 和两条消息 ID；答复来自已配对的 IM 账号时还带 `actor`。`--cursor` 用上一页的 `nextCursor` 继续（`--limit` 为 1–100，默认 30）。撤销规则、工作区授权或私有 MCP 服务器都需要 `--confirm`，与 Web UI 的确认一致。指定了 Host 时，`grant-revoke` 和 `grant-write-set` 经由 Host 执行；使用 `--home` 时仍是离线维护命令。私有 MCP 服务器由 `ask-secret-accounts` 列出；Host 不认识的名称会以 `private-mcp-server-unavailable` 失败。

`session-transcript` 在能确认运行目标时，为 `reply` 和 `turn-end` 返回按执行顺序排列的 `turnTargets`。回复由最后一个目标生成。DSH 条目包含 `provider` 和 `model`，订阅引擎条目包含 `engine` 以及能确认的模型和推理强度。当前主会话首次运行后，`model-plan <bot-id>` 也会返回 `currentTarget`。

`session-model` 读取根会话保存的覆盖项 `override` 和 Bot 默认项 `default`。执行期间，`active` 是本轮开始时读取的覆盖项。不带 `--session` 时，读取该 Bot 新建编排会话会使用的 `default`（`override` 为 `null`），手机在发出第一条消息前用它在输入框里显示模型名。`--set` 接收一个模型选择 JSON 对象：

- API 模型：`{"kind":"model","provider":"opencode-go","model":"deepseek-v4.1-flash"}`
- 订阅引擎：`{"kind":"engine","engine":"claude","model":"claude-opus-5-5"}`。使用 `accountId` 指定获准使用的账号。
- 路由组：`{"kind":"group","id":"<group-id>"}`。

团队模式下，可用 `--as <username>` 读取该成员拥有的 Bot 的会话记录、实时更新、工具调用、子代理和进度，或设置其模型选择。如果该 Bot 有其他用户的私聊，Host 会拒绝访问会话。保存使用未获授权的订阅引擎账号的模型选择时，Host 会返回 `model-not-allowed`。

`--clear` 恢复会话的默认选择。更改从下一轮生效，Bot 的模型方案不受影响。Host 检查会话归属、模型选择和账号授权。实际使用的模型在两轮之间变化时，`session-transcript` 返回一条 `model-switch`，包含 `from`、`to` 及可用的路由组回退原因 `reason`。

`bot-sessions` 从最新开始按页列出 Bot 的根会话：每页 `--limit`（1–100，默认 50）条，附带匹配总数 `total` 和下一页用的 `nextCursor`（传给 `--cursor`）。已归档的事项会话默认不列出，加 `--include-archived` 才包含。每页最多约 224 KiB，所以会话有几千个的 Bot 在慢速中继上也能加载。旧版 Host 会忽略这些参数，返回最新的会话和 `total`。

`bot-sessions` 和 `session-transcript` 会在标题可用时返回 Orchestrator 会话的 `displayTitle`。能确认运行目标时，这两个命令还会返回正在运行或最近运行的 `currentTarget`。订阅引擎目标返回 `engine`、公开的订阅名称 `account` 和能确认的 `model`。原生目标返回 `provider` 和 `model`，混合路由组回退到 DSH 模型时也会如此。

会话的模型目标可用时，`bot-sessions` 也会返回聊天链接使用的 `linkModel`。会话运行时使用当前路由，空闲时使用已保存的模型选择。该字段只包含提供方或引擎及模型标识。

### 在线 Host 上的定时任务

```bash
deepseekbot schedules <bot-id>
deepseekbot schedule-create <bot-id> --title Standup --prompt "总结昨天" --daily 09:00 --timezone Asia/Tokyo
deepseekbot schedule-preview --cron "0 9 * * 1-5" --timezone Asia/Tokyo
deepseekbot schedule-update <bot-id> --sid <schedule-id> --every 3600 --disabled
deepseekbot schedule-run-now <bot-id> --sid <schedule-id>
deepseekbot schedule-history <bot-id> --sid <schedule-id>
deepseekbot schedule-delete <bot-id> --sid <schedule-id> --confirm
```

选定 Host 后，定时任务命令调用与「定时任务」面板相同的 Host 方法，由 Host 检查 Bot、触发器、时区和锁定状态；被拒时保留 Host 的错误码（`invalid-input`、`not-found`、`locked`、`inactive`）。`schedule-preview` 返回触发器和 Host 算出的接下来几次时刻。`schedule-run-now` 排入一次触发，由运行中的 Host 执行。`schedule-delete` 会连同该任务的历史一起删除，所以和面板上的确认一样，需要 `--confirm`。

每个定时任务都带 `revision`，它是可编辑内容（标题、提示、触发器、启用、锁定）的指纹；触发记录和下次运行时间不会改变它。把它作为 `--expected-revision` 传给 `schedule-update` 或 `schedule-delete`，若读取后任务已被改动，Host 会以 `stale-revision` 拒绝。`schedule-create --operation-key <key>`（8–128 个字母、数字、`.`、`:`、`_` 或 `-`）让重试变得安全：同一个 key 加同样的请求会返回原来的任务并带 `reconciled: true`，不会再建一个；同一个 key 加不同请求以 `operation-key-conflict` 失败；key 对应的任务已被删除时以 `operation-key-consumed` 失败，不会重新创建。两个参数在 `--home` 离线模式下同样可用。Tob 运行这些命令时必须带上它们（见 [Tob](decisions/tob.md#adr-0225)）。

### 在线 Host 上的接管交接（Takeover Handoff）

```bash
deepseekbot takeovers [<bot-id>] [--pending] [--channel <channel-id>] [--limit 20]
deepseekbot takeover-request <bot-id> --target browser --title "登录商店" --body "请登录后点完成。" [--channel <channel-id>] [--minutes 30]
deepseekbot takeover-status --channel <channel-id> --message-id <request-id>
deepseekbot takeover-complete --channel <channel-id> --message-id <request-id> --outcome done|failed
deepseekbot takeover-cancel --channel <channel-id> --message-id <request-id> [--bot <bot-id>]
```

接管交接是 Bot 请 Human 操作它的 Computer 或 Bot 浏览器完成一步它自己不能做的事，例如登录或验证码。Bot 调用 `takeover_request`；对话里出现一张卡片，含标题、Bot 的一句话和打开 Computer 或浏览器视图的「接管」按钮，Human 不在应用里时会收到推送。Bot 的这一轮立即结束：Human 可以继续聊天，Bot 照常回复。完成、无法完成、取消和过期都会发布一条结果，经 Bot Inbox 唤醒 Bot，Bot 先重新观察画面再继续；Bot 用 `takeover_cancel` 撤回自己的请求时不会唤醒自己。每个 Bot 同时最多一个待处理请求，默认 30 分钟后过期（最多 120 分钟）。

`takeover-request` 以 Bot 身份、通过与 Bot 工具相同的 Host 代码发布卡片，默认在 Bot 的私聊里，`--channel` 可指定 Bot 能发言的 Channel。`takeover-complete` 和 `takeover-cancel` 以 Human 身份操作，与卡片按钮相同，并唤醒 Bot；`takeover-cancel --bot <bot-id>` 以该 Bot 身份撤回请求，与 `takeover_cancel` 相同，不唤醒任何人。`takeovers <bot-id>` 读取与 `takeover_list` 相同的内容。被拒时保留错误码：`unknown-bot`、`invalid-input`、`target-off`（浏览器或 Computer 权限未开启）、`channel-unavailable`、`already-pending`、`not-found` 和 `not-pending`。每次请求、拒绝和结果都以来源 `takeover` 记入诊断日志，只含 id、数量、长度和耗时，从不含标题或那句话；用 `deepseekbot diagnostic-logs` 或 `diagnostic-logs-export` 读取。

### Local Computer 视频

Windows 本机 Computer 使用 [Android 纯视频路径](local-computer-video.zh.md)。前文 `computer-frame`、`computer-takeover`、`computer-input` 的描述只适用于旧目标；迁移后的 Windows 目标返回 `update-required`。Bot／诊断截图仍是独立能力，并遵守全局 Bot 暂停。

```bash
deepseekbot computer-video status
deepseekbot computer-video open --out /private/absolute/offer.json
deepseekbot computer-video signal --args-stdin
deepseekbot computer-video heartbeat --args-stdin
deepseekbot computer-video takeover --args-stdin
deepseekbot computer-video input --args-stdin
deepseekbot computer-video release --args-stdin
deepseekbot computer-video resume --args-stdin
deepseekbot computer-video close --args-stdin
```

所有操作使用 `POST /api/computer/video`，stdout 输出一个 JSON 文档。`status` 报告全局 `paused`、`viewerCount`、`controlHeld`、媒体健康与 runtime；`controller`、binding 和 grant 仅属于认证调用者。手机使用已配对设备身份，本机认证 CLI 使用 Host owner 身份，不能通过提交设备 ID 冒充手机。第二观看端收到 `viewer-limit`。

手机只在加密 LAN 通道内发送准确的命令路径，并使用 Noise 准入后的设备身份直接分派。Connect 在 owner 执行之前拒绝视频；请求里的 route 标签不能覆盖服务端 listener。Host owner CLI 成功不能证明手机配对或 LAN／原生播放。手机单一「交还 Bot」动作使用 `resume`，它与重新连接在确认停滞时仍可用，独立于输入资格；底层 `release` 保持暂停，重连只恢复观察。回滚曾写入暂停状态的版本前，先阅读[恢复与降级](local-computer-video.zh.md#恢复与降级)。

`open` 不暂停 Bot。它返回服务端生成的 `binding`（`computerId`、`runtimeId`、`viewerId`、`attemptId`），把 gathered offer 写入全新的私密 `--out` 文件，stdout 不含 SDP。后续命令 JSON 从 stdin 读取：`signal` 接收 `binding` 和 `answer: {"type":"answer","sdp":"…"}`；`heartbeat` 接收 `binding` 和真实接收端呈现产生的 `playback: {"presentedFrames":42,"presenting":true}`。伪造心跳不算播放验证。`takeover` 接收 `binding`；强制接管还需 `force:true` 与 CLI 的 `--confirm`，但 T1 会更早拒绝第二观看端。

`input` 接收 `binding`、grant 的 `generation`、严格递增的 `sequence`，以及 `input: {"kind":"click","x":10,"y":20,"button":"left","count":1}` 或 `input: {"kind":"scroll","direction":"right","amount":2,"x":10,"y":20}`。滚动支持 `up`、`down`、`left`、`right`，步数为 1–50；坐标为完整显示器的实际像素。输入只执行一次；`input-result-unknown` 表示不可重发。`release` 接收 `binding` 和可选 `generation`，保持持久暂停；`close` 接收 `binding`，关闭媒体但不恢复 Bot。`resume` 必须提交当前 `runtimeId`，重启后无需 viewer/helper 也可执行：先作废控制、排空 Human 输入，再恢复 Bot。有其他控制者时返回 `control-conflict`；旧 runtime/attempt/grant 均被拒绝。

`computer-diagnostics` 和 `computer-logs` 提供有界生命周期证据。常见拒绝包括 `not-running`、`helper-missing`、`helper-start-failed`、`viewer-limit`、`media-not-live`、`control-required`、`control-disconnected`、`stale-attempt`、`stale-grant`、`pause-write-failed`、`drain-timeout`、`queue-full` 和 `connect-carrier-required`。证据中不打印信令文件、凭据或输入内容。CLI 信令成功不等于视频呈现或真机验收。

### 浏览器和 Computer：观察、系统包、传输与日志

```bash
deepseekbot browser-observation <bot-id> [--tab <tab-id>] [--out /tmp/frame.png]
deepseekbot browser-takeover-audit <bot-id>
printf '%s' "<takeover-token>" | deepseekbot browser-takeover-recording --token-stdin
deepseekbot browser-profile-set <bot-id> --profile work
deepseekbot browser-profile-pair --out /private/absolute/profile-code
deepseekbot browser-profile-forget
deepseekbot browser-daily-connect <bot-id>
deepseekbot browser-daily-grant <bot-id>
deepseekbot browser-daily-return <bot-id>
deepseekbot browser-borrow-pair <bot-id> --out /private/absolute/borrow-code
deepseekbot browser-borrow-return <bot-id>
deepseekbot browser-packages
deepseekbot browser-install-packages --package libnss3 --package libgbm1 --confirm --wait
deepseekbot computer-install-packages --confirm --wait
deepseekbot computer-diagnostics
deepseekbot computer-logs [--bot <bot-id>] [--plugin <name>] [--entity <id>] [--since <ms>] [--limit 100]
deepseekbot computer-exports
deepseekbot computer-export [--dir /abs/exports] [--out /tmp/computer.tar]
deepseekbot computer-upload /abs/path/backup.tar [--name restore.tar]
deepseekbot computer-import restore.tar --confirm
deepseekbot computer-open-dir [--dir /abs/exports]
deepseekbot computer-open-permission-settings --permission accessibility|screen-recording --confirm
deepseekbot computer-webrtc [--probe]
deepseekbot browser-webrtc --viewer <id> [--probe]
```

本地 Browser 进程已运行但尚无所属当前标签页时，`browser-observation` 返回 `viewerUrl: null`；进程就绪不等于画面就绪。`browser-frame` 区分已停止/无标签页的拒绝（404）与有界等待后首帧不可用的 `host-refused`（503）。

`browser-observation` 返回浏览器面板轮询的同一份状态：浏览器是否在运行、标签页和当前标签页、接管状态、已保存的 profile 和目标。当前画面不会以 base64 打印，只汇总为 `{mimeType, bytes}`，给出 `--out` 时保存到该文件。`browser-takeover-audit` 按时间顺序列出 Bot 的接管事件。`browser-takeover-recording` 读取一次接管及其录下的输入；token 是接管链接里 `takeover=` 的值，从 stdin 传入。`browser-profile-set` 为 Bot 选择浏览器 profile（`default` 恢复默认），命名规则与面板相同。

`browser-profile-pair --out <file>` 开始 Chrome Profile 配对，`browser-borrow-pair <bot-id> --out <file>` 通过扩展把 Bot 与人类自己的浏览器配对。两者只把一次性配对码写入一个新的绝对路径文件（仅所有者可读写），输出过期时间和 `codeFile`，从不打印配对码；文件已存在时以 `pairing-file-failed` 拒绝。`browser-profile-forget` 忘记已配对的 Chrome Profile。`browser-daily-connect <bot-id>` 为日常浏览器启动 Playwright 扩展连接，`browser-daily-grant <bot-id>` 把人类在扩展中选中的页面交给 Bot（未选页面前按 Host 的消息拒绝），`browser-daily-return` 和 `browser-borrow-return` 收回浏览器。它们调用浏览器面板按钮使用的同一组路由。Tob 拒绝运行两个配对命令和 `browser-daily-grant`，并以 `self-escalation-refused` 拒绝任何会修改它自己的授权、访问、审批策略或待审批请求的命令（[Tob 决策](decisions/tob.md#tob-self-escalation)）。

机器缺少 Chrome 所需的系统库时，`browser-open` 以 `provision-missing-libs` 拒绝，并在说明里列出需要的包。`browser-packages` 报告 Host 能否安装这些包（`access`）以及上次安装的进度；`browser-install-packages` 安装指定的包，`computer-install-packages` 安装本机 Computer 报告缺少的包。两者都和面板上的安装按钮一样需要 `--confirm`，`--wait` 会轮询到安装结束。Host 没有管理员权限时以 `needs-administrator` 拒绝。

`computer-diagnostics` 返回 Computer 最近的诊断事件，`computer-logs` 返回 Host 的运行日志，可按插件、Bot（`--bot`）、实体、时间（`--since`，毫秒时间戳）和条数过滤。归档命令只适用于容器 Computer，否则返回 `container-only`。`computer-export` 把归档写入导出文件夹（或 `--dir`），带 `--out` 时立即下载；一次性下载 token 不会被打印。`computer-upload` 把本地 `.tar` 流式上传到导出文件夹，`computer-exports` 列出其中的归档，`computer-import <archive> --confirm` 会停止容器并用该归档恢复数据。`computer-open-dir` 在 Host 的文件管理器中打开导出文件夹。

`computer-webrtc` 读取手机能否通过 WebRTC 呼叫容器 Computer（`/api/computer/webrtc`）：容器公布的 tailnet 地址和 UDP 端口、空的 ICE 服务器列表和当前通话数；不可用时返回拒绝码和 `fallback: "websocket"`（`not-running`、`media-unavailable`、`tailnet-unavailable`、`tailnet-changed`）。`browser-webrtc --viewer <id>` 对查看器路径为 `/botharness-browser/viewer/<id>/` 的容器 Browser 做同样的事。`--probe` 会打开手机使用的信令连接（`/api/computer/webrtc/signaling`、`/api/browser/webrtc/signaling?viewer=<id>`），完成 Selkies 握手直到收到服务端 offer，并报告其中的 ICE-lite 标志和媒体候选地址；试连期间容器改走 WebRTC，结束后切回 WebSocket，所以桌面端查看器会重连一次。手机用设备凭据通过 `/botharness-device/api/…` 访问同样的路由。

Web 端的实时画面通道（`/api/remote.mux`）和查看器事件上报（`/api/computer/diagnostics/viewer`）保持仅限 UI；`browser-frame`、`browser-observation` 和 `computer-diagnostics` 为 Agent 提供同样的信息。

### 分层排查：经过模型与绕过模型

同一个任务跑两遍，就能定位出问题的那一层：

```bash
# A：经由 Bot，模型 → Harness → 工具 → 浏览器
deepseekbot send <bot-id> --body "打开 https://example.com，只回复页面主标题。"

# B：绕过模型，执行同一段浏览器工具代码，同样检查浏览器权限并记审计
deepseekbot browser-tools
printf '{"url":"https://example.com"}' | deepseekbot browser-tool <bot-id> browser_open --args-stdin
deepseekbot browser-tool <bot-id> browser_observe
deepseekbot browser-tool <bot-id> browser_screenshot --out /tmp/shot.jpg
```

B 失败，说明问题在浏览器本身（例如网站拒绝 headless Chrome），与模型无关。B 成功而 A 失败，就看 Bot 的工具调用是被拒绝了（Harness：权限或审批），还是根本没调用、或参数填错（模型）。`browser-tool` 从标准输入读取工具参数 JSON 对象，工具名带不带 `browser_` 前缀都可以，第一个图片结果保存到 `--out`。直接调用会以会话 `direct` 记入审计。

Computer 的用法相同。先启动它，再用一个有 Computer 权限的 Bot 调用经过筛选的工具：

```bash
deepseekbot computer-start --target local
deepseekbot computer-tools
deepseekbot computer-tool <bot-id> computer_list_windows
deepseekbot computer-tool <bot-id> computer_get_desktop_state --out /tmp/desktop.png
```

不在筛选目录里的工具、没有 Computer 权限的 Bot、未启动的 Computer，`computer-tool` 都会拒绝，提示与 Bot 收到的一致。

要看路径 A 中 Bot 实际做了什么，在 `send` 之后读取它的工具调用记录：

```bash
deepseekbot bot-trace <bot-id> --turns 1
```

每一轮列出模型调用的工具及截断后的参数、结果（`ok`、`error`、审批被拒时为 `denied`、`cancelled` 或 `pending`）、如有审批则附上审批决定，以及结果的开头部分。`secret_cli`、`secret_mcp_connect` 和 `ask_secret` 的参数与结果永远不会返回。`denied` 指向 Harness（权限或审批）；该调的工具没调或参数错，指向模型；同一个工具在路径 B 也失败而这里报 `error`，指向浏览器或 Computer 本身。`--session` 可读取该 Bot 的其他会话，例如某个 Assignment。

### 绕过模型调用 Harness Bot 工具

Bot 用来发言、读取 Inbox、管理 Channel 和计划的 Harness 工具，也可以用同样的方式以该 Bot 的身份直接调用，不经过模型：

```bash
deepseekbot bot-tools
deepseekbot bot-tool <bot-id> channel_list
printf '{"channel_id":"dm-<bot-id>","body":"direct hello"}' | deepseekbot bot-tool <bot-id> bot_send_message --args-stdin
deepseekbot bot-trace <bot-id> --session direct --turns 5
```

联系同一已验证 Tailscale tailnet 或已登录同一 Connect 账号的在线 Host 上的 Bot 时，先查询 `list_bot_contacts`。远端联系人保留独立的 `botId`、`hostId`、所属设备信息、可用能力和公开简介；无法取得的设备信息为 `null`。

Connect 沿用相同命令与 Bot 标识；同账号 Host 之间不需要 Human 设备配对。Host 与 Relay 都必须支持 Bot 网络身份登记。退出账号或移除设备会撤销该协作范围，暂时断网只影响送达；若另一协作网络的关系仍有效，双方仍可联系。该路径只开放 Bot 联系人和消息能力，不授予 Human 设备管理权限。账号令牌过期时可以刷新并重做被认证层拒绝的控制面请求，但不会重发 Bot DM。

Tailnet 和 Connect 通向同一个 Host/Bot 时，共用一个联系人和 DM。每次明确发送都会先刷新路由事实，再选择路线；如果离线期间联系人缓存已清空，本次发送会先查询当前目录。网络恢复后可直接明确发送新消息，不必先手动列出联系人。失败或结果未知的消息不会转到另一条路线重发，重启后也不会补发。

```bash
deepseekbot bot-tool <bot-id> list_bot_contacts
printf '{"bot_id":"<contact-botId>","body":"请检查这个 iOS 问题。"}' | deepseekbot bot-tool <bot-id> bot_send_message --cause-event <owned-source-event-id> --args-stdin
```

远端文字 DM 进入接收 Bot 的普通 Inbox。接收不代表已读或完成；离线时无法送达，确认中断时可能结果不确定。设备桥不保存待发送队列、不自动重试，也不在重连后补发。决定下一步前先检查已有 Channel 历史。

网络拒绝码包括：目标不可达时的 `unable-to-deliver`、网络成员或 Host 身份校验失败时的 `network-denied`，以及可能已接收但缺少认证回执时的 `delivery-unknown`。这些错误不授权自动重试。远端 `botId` 是不透明标识，应直接使用联系人查询返回的值。首次认证通信将远端 Host 公钥固定在已有 Channel 元数据中，之后密钥变化会被拒绝。`channels` 和 `channel-messages` 与只读远端 DM 视图使用同一个 Host owner，读取已接收历史。

每次联系人查询都会刷新公开资料，包括新建 Bot、简介和能力变化。归档或删除 Bot 后，使用旧联系人结果发送也会被拒绝。同名新 Bot 拥有不同的 `botId` 和独立对话历史。`channels` 直接使用最近一次路线发现的结果（Bot 网络启动时及之后每 30 秒运行），不等待新的发现；tailnet 变化会立即撤下受影响的 Host。返回 `remoteAvailability`：`available`（可联系）、`unavailable`（当前路线不可达）、`withdrawn`（已退出协作范围）或 `bot-unavailable`（可达 Host 不再公开该 Bot）。这些状态不描述远端 Bot 的私有工作。

缺少已认证网络成员信息的旧版远端 DM 历史仍可读取。升级时，这些关系中尚未开始的工作会因来源无法确认而停止；之后重新建立认证联系也不会重放。已经开始的本地工作继续沿用原有权限。

确认退出协作范围后，已接收但尚未开始的工作会被取消；重新上线或重启 Host 不会恢复它。已开始的工作可以在本地完成，但回复仍须通过当前资格校验。显式联系第三位同事会保留因果链和 32 跳唤醒上限；一个 Host 的联系人不会自动授权另一个 Host 联系他们。

Channel 和外部 IM 可通过统一发送工具发送：

```bash
printf '{"channel_id":"dm-<bot-id>","body":"检查已通过。"}' | deepseekbot bot-tool <bot-id> bot_send_message --args-stdin
```

回复明确引用可信 `source_event_id`；主动发送明确指定目标。此切片的 `resolve_inbox_ids` 只能包含明确引用的这一来源，送达后才结清；单独检查 `inboxResolution`，失败时用 `inbox_resolve` 补状态，不要重发已送达消息。`end_turn` 默认 false，在原生模型回合中仅在发送及请求的结清成功后结束回合；直接 CLI 没有模型回合需要结束。未提供持久 Group `draft_id` 的普通 CLI 调用是新消息，不是通用持久重试命令；相同草稿与内容的重放保留原消息标识。当前统一入口也支持群聊、Bot DM 和外部 IM：回复使用可信 `source_event_id`，主动发送明确指定 `channel_id`、同事 `bot_id`、`bridge_targets` 返回的 `grant_id`，或 `binding_id` 与 `conversation_id` 的组合；这些目标形式与回复来源互斥。群聊保留原有草稿审查，修订时传入 `draft_id` 与 `observation_id`；重启恢复使用 `recover`。`attachments` 接受导入的附件引用；外部文件回复仅支持一个文件和空正文，主动外部文件发送会被拒绝。没有确认回执的外部发送不会结清 Inbox 或结束回合。

`bot-trace --session direct` 可查看直接调用结果。

`channel_action` 通过同一 `bot-tool` 执行表情与草稿动作：明确指定 `channel_id`，`action` 使用 `inspect`、`drop` 或 `react`，并提供相应草稿或消息引用。它不能发送正文。模型仅看到 `bot_send_message` 发送入口，旧发送名仅供直接 CLI 兼容。主动联系同事使用 `bot_id`；可达外部会话使用 `binding_id` 与 `conversation_id`，均与其他目标形式互斥。

向本机 `bot_id` 发送时，可在 `attachments` 中传入最多十个由 `channel_attachment_import` 返回的引用。只发送文件时将 `body` 设为空字符串。导入上限为每个文件 25 MiB。远端 Bot 私聊仅支持文本。`committed` 回执若包含 `notWoken`，表示消息已保存，但列出的 Bot 没有收到 Inbox 条目。同一轮中没有执行其他工作、连续向同一目标发送三次后，再发送会被 `send-streak` 拒绝并结束该轮。`collaboration-hop-limit` 会返回尝试的跳数和当前深度上限。人类发送新的私信或 @ 提及可启动新的协作链。用 `diagnostic-logs --kind error` 查看 `bot-send-message` 的原因和相关上限。

`bot-tools` 列出可直接调用的工具及其输入 schema。`bot-tool` 从标准输入读取参数 JSON 对象，执行与 Bot 回合中完全相同的工具代码，保留工具自身的参数校验、成员资格和权限检查，返回 `{slug, tool, sessionId: "direct", result}`。直接调用没有入站 Channel，回合中默认使用入站 Channel 的地方要显式传 `channel_id`。直接读取不会把 Inbox 条目标为已读。Bot 之间发送时，使用 `--cause-event <source-event-id>` 指定本 Bot 已接收的真实 Source Event；Host 检查接收归属、当前 Channel 成员资格及来源副作用限制。缺少来源仍会拒绝；其他 Bot 的来源返回 `source-unavailable`。该参数独立于工具的唯一发送目标。失败时以非零退出并给出错误码：只能在 Bot 回合内运行的工具（等待 Assignment、提问卡片、切换 Memory 分支、申请工作区授权、交给模型的图片）返回 `tool-not-direct`，此外还有 `invalid-args`、`unknown-bot`、`bot-paused`，以及带工具原始消息的 `tool-failed`。每次调用都记入 Host 的近期直接调用记录，`bot-trace --session direct` 可读取，Host 重启后清空。

通过 `bot-tool <bot-id> create_assignment --args-stdin` 传入 `{"title":"核对发布状态","description":"检查发布流水线并报告卡住的环节。","instructions":"先看最新一次 CI。","grant_id":"<grant-id>","key":"release-status"}`，无需模型即可创建 Assignment；通过 `bot-tool <bot-id> send_assignment_request --args-stdin` 传入 `{"session_id":"<assignment-session-id>","text":"顺便列出失败的 job。"}` 继续投递。两者都以该 Bot 的 Orchestrator 身份运行，结果归 Orchestrator 所有和管理：Host 记录一条直调 Source Event 作为来源，并给 Orchestrator 留一条静默通知，它下一轮 turn 读取，不会被唤醒。`grant_id` 从 `bot-tool <bot-id> list_workspace_grants` 中选取。同一 `key` 的 create 不会建第二个 Session，但不能盲目重试：Assignment 仍在工作时返回 `key-busy`；空闲时会再次发送 instructions 并返回 `reused`，可能重复执行工作。create 或请求结果不确定时，先读取 `assignment` 或 `assignment-timeline`，再决定是否重发。并发上限、Grant 与归档规则与 Orchestrator 一致；投递给已归档的 Assignment 会先解除归档。`wait_for_assignment` 仍只在 turn 内可用，请轮询 `assignment` 或 `assignment-timeline`。见 [ADR-0306](decisions/sessions.md#adr-0306)。

通过 `bot-tool <bot-id> inspect_assignment --args-stdin` 传入 `{"session_id":"<assignment-session-id>","report_offset":0}`，无需模型即可选定最新已接受报告。续读传入 `{"session_id":"<assignment-session-id>","report_offset":2000,"report_source_event_id":"<reportPage.reportSourceEventId>"}`，偏移量使用返回的 `reportPage.nextOffset`，不要假定页长。每页最多 2,000 个 Unicode 码点。新报告到达或 Host 重启后，携带身份仍读取原报告；从偏移 0 开始且不带身份时才重新选择最新报告。非零偏移缺少身份会以 `REPORT_ID_REQUIRED` 拒绝；旧调用者应从偏移 0 重新开始并保留返回的身份。该身份属于报告 Source Event，不是 Assignment 起因的 `sourceEventId`。

Host 每页核验 Bot/Assignment 归属和正文可用性，再按已接受元数据匹配原生 Session 正文。未知或不匹配的报告身份返回 `REPORT_UNAVAILABLE`；正文已删除或原生内容缺失时明确拒绝，不切换到新报告。历史记录保留旧元数据兼容路径及最多 64 个原生候选的查询限制。Spill locator 始终是不透明引用；报告身份不保证正文永久保留。

`bot_create` 以该 Bot 的身份创建一个空白 PersonaBot，与 Bot 在聊天中创建时相同：`display_name` 必填；`description`、`tags`、`avatar_path`（Bot 记忆仓库或工作区授权内 PNG、JPEG 或 WebP 文件的绝对路径）、`soul`、`core_memory` 和 `memory_location` 可选。返回 `bot_id`、`display_name`、`dm_channel_id`、`memory_dir` 和 `model`（新 Bot 使用 Host 默认模型时为 `host-default`，有自己的模型后为 `set`），同时打开新 Bot 的私聊，并在创建者 Bot 的 Human 私聊中留下一条提示。拒绝时返回错误码：`invalid-input`、`invalid-avatar`、`invalid-memory-dir`、`git-not-found` 和 `memory-unavailable`。直接运行时不经过 Bot 回合中的工具审批，因为运行命令的就是 Human 本人。

```bash
printf '{"display_name":"Tim","tags":["translator"],"soul":"# Tim\\nCalm and precise."}' | deepseekbot bot-tool <bot-id> bot_create --args-stdin
```

结合 `send` 与 `bot-trace` 即可定位问题：直接调用成功而同一请求经 `send` 失败，去 `bot-trace` 看模型的调用；直接调用也失败，问题在 Harness 或运行时。

`send` 由 Host 建立已注册 Bot 的 DM，返回 `receipt`、已提交的人类 `message`、`sourceEventId`、处理 `state` 和 `replies`。回复必须关联这一条请求及归该 Bot 所有的 Session；其他请求、审批／提问卡片、通知和失败不算回复。真实回复同时验证当前模型和 key。默认期限 120 秒，最多 600 秒；发送不会自动重试。开始发送后的错误包含回执，请先用 `send-status` 查结果。指定同一 `human-<UUID>` ID 与正文可由 Host 去重，改变正文则返回错误码。`send` 在原有期限内等待该回执对应的分拣轮次。若请求已处理、没有已提交的回复，且没有排队或正在运行的分拣，则返回 `reply-not-produced`。需要修复时返回 `send-needs-repair`。`--reply-to <消息-id>` 把这条消息作为对该 DM 中某条旧消息的回复发出，与手机上左滑回复相同；目标不在这个 DM 中时 Host 拒绝。`--quote <消息-id>` 引用整条旧消息，`--quote <消息-id>::<片段>` 只引用其中一部分；可重复，最多 8 条，输入栏里显示为引用 chip，Bot 收到 `[Quoted messages]` 块。`--quote-note <文字>` 为同一位置的 `--quote` 加一句回复，显示在该引用下方；传 `""` 表示这条引用不加回复。消息不在这个 DM 中时 Host 拒绝（`quote-target-missing`）；片段不属于该消息时也拒绝，比较时只看字母和数字，所以渲染后的 Markdown 能匹配原文（`quote-text-mismatch`）。

问题答案由 stdin 提供：`{"answers":[{"id":"question-id","selected":["Blue"],"custom":"可选文字"}]}`；从在线历史获取问题 ID 与选项。Host owner 只应用一次决定，重复或竞争操作返回原有错误码。工具审批提供仅允许一次和拒绝；问题状态保留 pending/submitted/answered/expired。`release-info` 只读生命周期，工作区授权使用 `workspace-options` 返回的 ID。

Host 离线时返回 `host-unreachable`，不提交消息；过期令牌返回 `host-unauthorized`，tailnet 名称不在 Host 的 `--trusted-host` 列表中时返回 `host-untrusted`，无效响应返回 `host-protocol-error`。Bridge 和 gateway 错误码原样透传。stdout 仍只有一份 JSON，支持 `--compact`；认证值不打印、不保存。

凭据写入在落盘前后验证真实 YAML；失败恢复原文件字节，新文件失败则删除。空的 `refs: {}` 转成块映射，保留注释与 records；含空行及尾换行的多行值可完整读回。null ref 值、空文件、非空内联 refs 映射返回 `bad-credentials` 且不改文件；编辑前请将 refs 改成块映射。

### 待办示例插件

这些命令对应待办示例插件（`@botharness/todo`，[ADR-0203](decisions/desktop-ui.md#adr-0203)）。只有安装了该插件的 Host 才能使用，其他 Host 返回 `todo-plugin-missing`。

```bash
deepseekbot todos
deepseekbot todo-add --title "续签护照"
deepseekbot todo-update <todo-id> --done
deepseekbot todo-update <todo-id> --title "续签两本护照" --not-done
deepseekbot todo-remove <todo-id>
deepseekbot todo-tools
printf '{"title":"给植物浇水"}' | deepseekbot todo-tool <bot-id> todos_add --args-stdin
```

`todos` 返回 `{ok, todos}`，按创建时间从早到晚排列；每条待办包含 `id`、`title`、`done`、`createdAt`、`updatedAt` 和 `createdBy`（`{kind:"human"}` 或 `{kind:"bot", slug}`）。`todo-add`、`todo-update` 和 `todo-remove` 以 Human 身份修改列表，与之后的待办面板相同。`todo-tools` 列出 Bot 工具 `todos_list`、`todos_add`、`todos_update` 和 `todos_remove` 及其输入 schema；`todo-tool` 以指定 Bot 的身份直接运行其中一个工具，不经过模型，返回 `{ok, slug, tool, result}`。拒绝时带错误码：`invalid-input`（标题为空或过长、更新时没有要改的内容、未知工具）、`invalid-args`（工具参数不符合工具 schema）、`todo-not-found`、`todo-limit`（列表已有 1,000 条待办）和 `unknown-bot`。

### 自动审批（审批模板）

每个 Bot 动态继承可选全局默认、选择一份共享模板完整替换全局，或关闭 Reviewer（[ADR-0342](decisions/approvals.md#adr-0342)）。新 Bot 默认继承；旧 Bot 保留特定选择，旧缺字段仍为关闭。关闭不撤销 Tool Approval Rule，也不改变 Full Access。

```bash
deepseekbot approval-template list [--bot <bot-id>]
deepseekbot approval-template-global-set cautious
deepseekbot approval-template-global-set off
deepseekbot approval-template-set <bot-id> inherit
deepseekbot approval-template-set <bot-id> cautious
deepseekbot approval-template-set <bot-id> off
deepseekbot approval-template-global-set off --literal-template
deepseekbot approval-template-set <bot-id> inherit --literal-template
deepseekbot approval-template show cautious
deepseekbot approval-template create night-shift --file night-shift.md
deepseekbot approval-template create my-cautious --from cautious
deepseekbot approval-template edit night-shift --file night-shift.md
deepseekbot approval-template delete night-shift
deepseekbot approval-template delete night-shift --confirm --delete-revision <revision-from-preview>
```

删除命令先返回只读 `preview`：`revision` 绑定模板内容、当前全局选择及全部引用。预览包含 `globalDefaultBefore`、`globalDefaultAfter`、`globalDefaultAvailable`、可见 `affectedBots`（`slug` 和 `source`），以及身份不可见引用的 `hiddenBotCount`。加 `--confirm --delete-revision` 才删除；未确认不删除、不改选择。模板内容、引用或全局策略已变时返回 `approval-template-delete-changed`，须重新预览。

确认后，特定引用统一改为 `@global`；删除全局默认会清空默认，原继承者保持继承并关闭 Reviewer。全局仍选另一模板时会使用它；默认不可读时仍显示不可用，未解决调用交给 Human。其他特定选择、关闭、Full Access 及已保存确定性规则不变；已开始的 Review 保留当次版本。结果含 `inheritedBots` 和 `globalDefault`；兼容字段 `clearedBots` 表示已移除特定选择的可见引用。删除失败返回 `approval-template-delete-unavailable`；若恢复选择也失败则为 `approval-template-delete-incomplete`，重试前先读取当前状态。自定义模板内容不可读或超限时，仍可显式删除：预览返回 `contentUnavailable: true`。此时确认版本绑定有界的文件系统身份（设备/inode、大小及时间戳），不对不可读正文做完整哈希；正常模板仍绑定正文。文件身份变化或修复内容后必须重新预览。不可读文件不在模板列表中；恢复时使用已知名称运行 CLI 预览/删除命令。全局选择读取失败仍拒绝删除。

`off`、`inherit` 仍可作为自定义模板名。选择时加 `--literal-template` 即按字面名称选中；不加时继续保留原有关闭和继承别名。

`list` 返回 `templates` 和 `globalDefault`（模板名或 `null`）。加 `--bot` 时还返回 `selected`（`@global`、特定模板名或 `null`）、`source`（`global`、`specific`、`off`）及 `effective`（模板名或 `null`）。全局设置返回 `{template}`，Bot 设置返回 `{bot}`。写入由认证 Host 持有；不存在的模板不能被选中，全局选择读取失败返回 `approval-selection-unavailable`，不冒充空默认。

模板继续使用内置只读内容或 `$DSH_HOME/botharness/approval-templates/` 下的 Markdown 文件；同一文件 owner 在 `.selection.json` 保存全局选择，不新增 schema 迁移。名称使用小写字母、数字和短横线，正文最多 32 KiB。`show` 返回全文；`create --from` 复制内容。编辑器提供 Always ask、Always allow 与 free text，可显式从空白或副本开始，并选择仅保存或保存后应用。详见[三部分模板编写](#三部分审批指导)。

确定性授权先处理，覆盖请求时不调用 Reviewer。其余请求按所选模板进入全新、无工具的 Reviewer Session，只接受本次 `allow` 或 `ask-human`。Always ask 优先于 Always allow，free text 补充两者；旧模板的 Reject 指引表示交给 Human。模型不存规则、不自主拒绝，拒绝熔断不再生效。旧拒绝记录及显式 Human override 保持可读。

Review 开始时固定模板名称、正文及 SHA-256 内容版本；编辑、切换影响后续 Review。自动放行记录保存 `templateVersion`；Human 卡片保存 `approvalReview`，包含理由及可用的模板身份、版本。模板缺失／不可读、模型故障、超时和格式错误都将本次请求交给 Human，不换模板、不改选择。开发日志保留版本及安全故障码；执行前仍检查当前所有权、Workspace 和授权。

生效策略管理跳过 Full Access 与模型 Reviewer。切换 Bot／全局模板、修改生效模板须由 Human 决定，或使用 ADR-0249 独立管理范围中的显式保存授权。未使用草稿的创建、编辑保留既有路径。错误码包括 `invalid-input`、`template-exists`、`template-read-only`、`unknown-template`、`unknown-bot` 和 `unavailable`。

### 语音消息（TTS Provider）

Bot 可以把回复读出来：`bot_send_message` 在 `body` 之前接受 `voice: true`，文字先提交，然后 Host 用 Bot 绑定的 TTS Provider 合成，把音频挂到同一条消息上。桌面端和 iOS 在文字上方显示语音条。代码块、文件路径、链接和表格不会照读，而是换成简短的口头提示。合成失败时消息照常显示，没有语音条，并说明原因。只有本地 Channel 支持语音；发给其他 Bot 的私信或外部 IM 会话只发文字，并返回 `unsupported-destination`。Host 从不录制或保存 Human 的声音。

```bash
deepseekbot voice-providers [--bot <bot-id>]
printf '%s' "$MIMO_API_KEY" | deepseekbot voice-provider-add xiaomi-mimo --voice 冰糖 --key-stdin
printf '%s' "$FISH_AUDIO_KEY" | deepseekbot voice-provider-add fish-audio --model s2.1-pro-free --voice <reference-id> --key-stdin
deepseekbot voice-provider-add custom --name Kokoro --base-url http://127.0.0.1:8880/v1 --model kokoro --voice af_bella
deepseekbot voice-provider-test <provider-id> [--voice <voice-id>]
deepseekbot voice-set <bot-id> <provider-id> [--voice <voice-id>]
deepseekbot voice-set <bot-id> off
deepseekbot voice-synthesize --bot <bot-id> --text '完成了，见 `src/app.ts`。' --markdown --out /tmp/voice.mp3
deepseekbot voice-provider-remove <provider-id>
```

小米 MiMo 使用 `xiaomi-mimo` 预设和 MiMo API Key，默认使用 `mimo-v2.5-tts` 和 `mimo_default`。可用 `--voice 冰糖` 或其他预置音色 ID 覆盖默认值。

```bash
printf '%s' "$MIMO_API_KEY" | deepseekbot voice-catalog xiaomi-mimo models --kind asr --key-stdin
printf '%s' "$FISH_AUDIO_KEY" | deepseekbot voice-catalog fish-audio account --query 'My Voice' --key-stdin
printf '%s' "$ELEVENLABS_API_KEY" | deepseekbot voice-catalog elevenlabs public --query narrator --key-stdin
printf '%s' "$ELEVENLABS_API_KEY" | deepseekbot voice-catalog-import elevenlabs <public-owner-id> <public-voice-id> --name 'Narrator' --key-stdin --confirm
```

`voice-catalog` 返回 `items` 和可选的 `nextCursor`。使用同一来源和搜索词时，可用 `--cursor` 继续翻页。ElevenLabs 和小米 MiMo 支持查询模型，Fish Audio 和 ElevenLabs 支持查看账户音色（`account`）和公开库（`public`）。密钥从 stdin 读取，只用于当次请求。ElevenLabs 公开音色返回 `id` 和 `importFrom`，可用于确认导入。供应商提供试听样本的音色还会返回 `previewUrl`，这是供应商自有音频域名下的 HTTPS 链接，设置里用它试听。添加语音服务时，用返回的 `voice.id` 作为 `--voice`。

预设有 `custom`（任何兼容 OpenAI `/audio/speech` 的端点，例如本地 Kokoro-FastAPI 或 LocalAI，密钥可选）、`local`（下文的本地语音服务，无需密钥）、`fish-audio`、`elevenlabs`、`xiaomi-mimo` 和 `openai`（需要密钥）。`voice-providers` 返回 `{presets, providers, bot?}`，每个 provider 列出 `id`、`name`、`preset`、`baseUrl`、`model`、`defaultVoice` 和 `keySet`，从不返回密钥。密钥只从 stdin 读取，保存在 Host 凭据存储中。`voice-provider-test` 合成一小段话，返回 `{ok: true, latencyMs, bytes, mime}` 或 `{ok: false, code, message}`。`voice-set` 绑定 Bot 的声音，`off` 解除绑定；移除 provider 会清掉使用它的 Bot（`clearedBots`）。`voice-synthesize` 使用 Bot 的绑定（`--bot`）或指定 provider（`--provider`），文字来自 `--text` 或 `--text-stdin`，加 `--markdown` 时套用朗读规则，把音频写到绝对路径 `--out`，输出 `{providerId, voiceId, mime, bytes, latencyMs, text, out}`。拒绝时带错误码：`usage`、`invalid-input`、`key-required`、`unknown-provider`、`voice-not-configured`、`provider-unauthorized`、`provider-rate-limited`、`provider-unavailable`、`provider-timeout`、`provider-rejected` 和 `provider-bad-response`。每次合成会在 `logs.db` 写一条 `voice` 记录，包含 provider、延迟和大小，不含文字或密钥。

### 本地语音服务

Bot 可以用 `setting-up-local-voice` skill 在 Host 所在的电脑（macOS 或 Windows）上部署一个免费、离线的语音服务：一个 Python 脚本在 CPU 上运行 SenseVoice（语音转文字）和 Kokoro（中英文语音合成），在 `http://127.0.0.1:8790/v1` 提供 OpenAI 音频接口。Host 不会启动或保活它，由用户自己启动和停止。

```bash
deepseekbot voice-local-kit --dir ~/BotHarness/voice      # 绝对路径；离线可用，Bot 的 shell 里也能用
cd ~/BotHarness/voice && python3 -m venv .venv
.venv/bin/python -m pip install "sherpa-onnx>=1.13.8,<2" numpy
.venv/bin/python botharness_voice.py download   # SenseVoice 166 MB + Kokoro 365 MB
.venv/bin/python botharness_voice.py start      # 另有 status、stop、serve、selftest
deepseekbot voice-provider-add local
deepseekbot voice-set <bot-id> <provider-id> --voice zf_001
deepseekbot voice-provider-add local --kind asr --language zh
deepseekbot voice-asr-set <bot-id> <asr-provider-id>
```

`voice-local-kit` 写出 `botharness_voice.py`，输出 `{dir, script, baseUrl, models, steps: {macos, windows}}`。Windows 上用 `py -3 -m venv .venv` 和 `.venv\Scripts\python`。脚本每个命令输出一行 JSON（`ok: false` 带 `code` 和 `message`）；`selftest` 先合成一句话再识别回来。`local` TTS 预设不需要密钥，使用 Kokoro 音色，例如 `zf_001`、`zm_009`、`af_maple`、`af_sol` 和 `bf_vale`（完整列表见 `GET /v1/models`）。`local` ASR 预设（`--kind asr`）使用 SenseVoice（模型 `sensevoice`，支持 `zh`、`en`、`ja`、`ko`、`yue`），供 Bot 通话使用。服务没启动时，`voice-provider-test`、语音消息和语音识别会报 `provider-unavailable`，并说明“The local speech service at … is not running”。

Tob 的受限 CLI 支持 `voice-providers`、`voice-provider-test`、`voice-provider-add`（只限无密钥的 `local` 和 `custom` 预设，TTS 或 `--kind asr`，没有密钥参数）、`voice-provider-remove`、`voice-set` 和 `voice-asr-set`；写操作会弹出审批卡片。需要密钥的 Provider 由用户在设置 › 语音中添加。

### Bot 通话与语音识别（ASR Provider）

已配对的 iPhone 可以给 Bot 打电话，前提是 Host 运行在 Mac 或 Windows 电脑上。手机通过 WebRTC 在已配对的局域网线路或 Tailscale 上发送麦克风音频（Connect 不承载通话，会返回 `connect-carrier-required`）。Host 用内置的语音活动检测切出每一句话（咳嗽、敲击等短噪声会被忽略），通过 Bot 的 ASR Provider 转成文字，并以 Human 消息发到 DM。Bot 用 `voice: true` 回复；如果 `voice` 写在 `body` 之前，Host 会从流式草稿里按句合成并播放，不等消息提交。草稿被放弃或回合被取消时立即停止，不留下任何内容。消息提交后，已经播放的句子拼成它的语音条，所以存档和通话里听到的一致；如果 `voice` 写在 `body` 之后，则在提交后再播放。Bot 说话时 Human 可以直接插话：说话约 200 ms 后 Bot 的音量降到 30%，约 500 ms（或一句有两个实词的短话）后停止播放，Human 这句话进入 DM。咳嗽、敲击、短噪声、一声“嗯”以及 Bot 自己的回声都不会打断它，音量随后恢复。被打断的回复只把已经听到的部分存成语音条。Bot 还在忙上一轮时，手机只显示提示，不会发声；通话里刚说的那句话引起的这一轮不会显示这个提示。录音从不保存：每句话的音频在转写后立即丢弃。

```bash
printf '%s' "$OPENAI_API_KEY" | deepseekbot voice-provider-add openai --kind asr --model gpt-4o-mini-transcribe --key-stdin
deepseekbot voice-provider-add custom --kind asr --name Whisper --base-url http://127.0.0.1:8000/v1 --model whisper-1 --language zh
deepseekbot voice-asr-set <bot-id> <asr-provider-id> [--language zh]
deepseekbot voice-asr-set <bot-id> off
deepseekbot voice-defaults
deepseekbot voice-default-set asr <asr-provider-id> [--language zh]
deepseekbot voice-default-set tts <tts-provider-id> [--voice <voice-id>]
deepseekbot voice-default-set <tts|asr> off
deepseekbot voice-vad-set -- <dbfs>
deepseekbot voice-vad-set default
deepseekbot voice-transcribe --bot <bot-id> --file /abs/question.wav [--language zh]
deepseekbot voice-dictate --file /abs/question.wav [--bot <bot-id> | --provider <asr-provider-id>] [--language zh]
deepseekbot call-readiness <bot-id>
deepseekbot call-simulate <bot-id> --file /abs/question.wav [--reply-wait 90]
deepseekbot call-simulate <bot-id> --script /abs/timeline.json
deepseekbot call-simulate <bot-id> --file /abs/question.wav --video /abs/camera.mp4
deepseekbot call-simulate <bot-id> --file /abs/question.wav --screen /abs/frames-folder
deepseekbot call-frame <message-id> <cell> [--out /abs/cell.jpg]
deepseekbot call-status
deepseekbot call-hangup <call-id>
```

使用 `voice-provider-add xiaomi-mimo --kind asr --key-stdin` 可配置 `mimo-v2.5-asr`。小米 MiMo 支持 WAV 和 MP3，可用 `--language zh` 或 `--language en` 指定语言，默认自动识别。

ASR 预设有 `custom`（任何兼容 OpenAI `/audio/transcriptions` 的端点，密钥可选）、`local`（上文的本地语音服务）、`openai`、`groq`、`xiaomi-mimo` 和 `soniox`（WebSocket 流式识别，需要密钥，模型 `stt-rt-v6` 和 `stt-rt-v5`）。`voice-providers` 在 `asrPresets` 和 `asrProviders` 下列出它们，`bot.asr` 显示绑定。对 ASR Provider 运行 `voice-provider-test` 会转写半秒静音。`voice-transcribe` 读取 16 位 PCM WAV，输出 `{providerId, text, latencyMs}`。`voice-dictate` 不用麦克风跑输入框的语音输入链路：打开一个 Host 听写会话（`--bot` 用 Bot 的 ASR：它自己的绑定，没有绑定时用 Host 的默认 ASR Provider；`--provider` 用指定 Provider；都不带时用 Host 的默认 ASR Provider，还没有默认时才用第一个流式 ASR Provider），把 WAV 按 200 ms 一块的 16 kHz PCM 推进去，结束后输出 `{id, providerId, mode, state, text, audioMs, heard}`。流式 Provider（如 Soniox）的 `mode` 是 `stream`；否则是 `segments`，由 Host 用语音活动检测按停顿切段逐段转写。`heard` 列出实时文字的增长过程。会话只在内存里，15 秒没有音频或说满 2 分钟就结束，同时最多 4 个（`too-many-dictations`）。超过 2 分钟的 WAV 会以 `invalid-input` 拒绝；识别失败时按 Host 的错误码退出；会话被 Host 提前结束时以 `dictation-cancelled` 退出。`call-readiness` 返回 `{ready, missing, asrProviderId, ttsProviderId, media, activeCallId, callElsewhere}`，`missing` 可能是 `asr`、`tts`、`bot`、`media-unsupported`、`media-helper-missing`、`media-unavailable` 或 `local-voice-off`（`local` Provider 的本地服务没在运行）；手机上的通话按钮显示同样的原因。`call-simulate` 不需要手机，直接打开一个合成的 Host 通话，按真实时间播放 WAV（或最多 20 步的 `{"at": 毫秒, "file": "/abs.wav"}` 时间线；带 `"after": "playing"` 的一步会在 Bot 下一次开口后 `at` 毫秒开始，用来测试插话；`{"at": 毫秒, "text": "…"}` 一步会在通话中经普通的 Human 发送路径往 Bot DM 里打一段至多 2,000 字的文字），等到每句被听到的话都有已播放的回复，或 `--reply-wait` 秒用完，然后挂断并输出 `{callId, heard, texts, replies, bargeIns, bargeDismissed, firstTextMs, firstAudioMs, answered, events}`。`firstTextMs` 是从发出转写到 Bot 草稿里出现第一段文字的时间（模型首字加工具调用前缀），`firstAudioMs` 是到第一段回复音频的时间。`texts` 里每段文字列出 `messageId`、脚本时钟上的 `atMs`、`sent`（失败时为 `error`）、被通话收割时的 `inCall` 和 `callAtMs`（即 `voiceCall.atMs`，接通起的毫秒数）、跟它走的 `frames`，带图时还有 `commitsBefore`（在它之前切出的画面记录数）、`fromMs`/`toMs` 和 `layout`，画面没变时为 `sameAs`。与该 Bot 的通话在同一 DM 进行时，Human 在这个 DM 打的文字走与语音句子相同的收割：最新至多 9 张待收割关键帧拼成宫格图，附在 Human 自己的附件之后；更老的切成画面记录，并在文字落盘前写完；没有新关键帧时指向本次共享的上一张画面（`sameAs`）；发送失败时把关键帧放回。消息带 `voiceCall: {callId, atMs, visual?}`（没有说话起止，回合提示写成 `typed at 1:24`），带通话提示，格子可用 `call-frame` 放大；事件增加 `text`（`messageId`、`atMs`、`grid`）。前一句还在识别时到达的文字排在那句之后。通话外或另一个 DM 的文字照常发送。每条回复列出 `replyId`、`messageId`、已播放的 `sentences`、`bytes`、`textMs`、`responseMs` 和 `audioBeforeCommit`。事件包括 `ack`、`reply-text`、逐句的 `playing`/`played`、`committed`（带 `reused` 和 `synthesized` 句数）、`reply-stopped`（插话后原因为 `interrupted`）、`reply-done`，以及 `barge-suspected`、`barge-in`（`by: duration | words`）和 `barge-dismissed`（`reason: ended | filler`）。合成通话的播放时长与每段音频一致。每个 Host 同时只有一通电话：同一设备会替换自己的通话，其他设备会收到 `call-active`；`callElsewhere` 在拨打前就会说明这一点。桌面端和 Web 窗口共用 Host owner，所以每个窗口会发送自己的 `client` id，第二个窗口会像第二台设备一样被拒绝。手机断开 8 秒后通话结束（`connection-lost`），已发送的消息仍留在 DM。每通电话会在 `logs.db` 写入带耗时的 `voice` 日志，从不记录音频或转写内容。WebRTC 通话每 5 秒采样一次媒体：`call-status` 里的 `perf` 包含 `samples`、`last`（`uplinkPps`、`uplinkKbps`、`uplinkLossPct`、`concealedPct`、`downlinkPps`、`downlinkKbps`、`jitterMs`、`rttMs`、`helperCpuPct`、`disconnects`、`hostCpuPct`）和整通电话的 `{avg, max}` 区间；上行指手机到 Host。`disconnects` 统计 helper 看到 WebRTC 连接断开的次数；helper 在媒体链路断开 15 秒仍未恢复时才放弃；手机心跳中断 8 秒时 Host 仍会结束通话。同样的采样以 `call-media-stats` 写入 `logs.db`，通话结束时再写一行 `call-media-summary`，agent 可以据此比较改动前后的包率和 CPU。加上 `--video`（摄像头）或 `--screen` 时，call-simulate 会共享一个视频文件（用 ffmpeg 读取）或一个按每秒 2 帧截取的 JPEG 文件夹：它运行与客户端相同的关键帧选择逻辑，按音频时间线把每个关键帧作为 `frame` 命令发出，并在输出中加入 `visual: {source, samples, keyframes, sentFrames, frameBytes, pickMs, prepareMs, framePostMs, harvest, grids, records, unchanged, failed}`。`harvest` 汇总关键帧的去向：`commits`（写出的画面记录条数）、`commitFrames`（其中的关键帧数）、`sentenceFrames`（每句带图句子的关键帧数）、`textFrames`（每段被收割的文字带的关键帧数）、`unchanged`（指向先前画面的句子数）和 `dropped`（兜底上限丢掉的关键帧数，只有画面记录写入卡住时才非 0）。每张宫格图列出 `frames`、`commits`（同一句末切出的画面记录数）、`fromMs`/`toMs`、`layout`、`bytes`、`composeMs`，以及它所附消息的 `messageId` 和 `waitedMs`（识别完成后消息等待宫格图的时间）。一张宫格图最多 9 个关键帧，按每行至多 3 张排成均衡行，`layout` 写各行格数：`1`、`2`、`3` 是单行，然后是 `2+2`、`3+2`、`3+3`、`3+2+2`、`3+3+2` 和 `3+3+3`，较短的最后一行居中。不再按分数挑帧：Host 只为下一句保留最新的 9 张，更老的从最早起每 9 张写一条画面记录（最后一条可不满 9）。Human 沉默时攒满 9 张即写；说话期间攒到 18 张才把最老的 9 张写出去。句末最新的至多 9 张跟句走，其余切成画面记录，并在句子消息之前写完，DM 顺序即时间顺序。句子被判为 filler、没听到内容或发送失败时，已写的画面记录照留，跟句的关键帧放回给下一句。没有新关键帧的句子指向本次共享的上一张画面（`sameAs`），从未出过画面时不附图。最多攒 32 张，超出时丢最老的，并发出 `frames-dropped` 事件（`source`、`dropped`、`total`）。关闭共享或切换来源时，待收割的帧写成画面记录。事件增加 `visual`、`frame-received`、`grid-built`、`grid-sent`、`grid-unchanged`、`frames-dropped` 和 `grid-failed`；同一张宫格图的 `grid-built` 和 `grid-sent` 带相同的 `grid` 编号。重新编码后仍超过 Host 帧大小上限的帧会被跳过。通话进行中，`call-frame <message-id> <cell>` 返回宫格里某一格的原图：`{messageId, cell, released, cells, source, width, height, bytes}`；用 `--out /abs.jpg` 写出 JPEG 时还会带上 `out`。格子编号就是格子上标的数字，按行从左上角起为 1 到 9（单图视为第 1 格），超出范围会被拒绝并返回 `cell-invalid`。Host 只在内存里保留最近 64 个格子背后的原图，通话结束或被更新的关键帧挤出后返回 `{released: true}`。Bot 工具 `call_frame` 读取同一批原图，并在通话事件里加入 `frame-zoomed`（消息、格子、耗时）。共享的画面总会保存到 DM：不随句子发出的关键帧会成为画面记录，即带至多 9 格宫格图和画面起止的系统消息；报告在 `visual.records` 列出它们（`messageId`、`frames`、`layout`、`bytes`、`composeMs`、`fromMs`、`toMs`），事件增加 `frame-record`。没有不保存画面的开关；`visual` 命令仍带已删除的 `save` 字段时会以 `invalid-input` 拒绝。`--share-ends-at <ms>` 在时间线上的这个时刻像系统那样结束共享（共享的窗口被关闭，或摄像头断开）：之后不再发帧，通话发送带 `stopped: true` 的 `visual off`，`visual.shareEndedAtMs` 报告结束时刻，DM 里会出现一条 `share-stopped` 通话记录，告诉 Bot 通话已改为仅语音。Mac、Windows 和 Web 的通话栏在浏览器结束屏幕共享或摄像头时也会这样做。`--share-pause <from>-<to>` 像手机 App 切到后台那样在这段时间暂停共享：先发带 `paused: true` 的 `visual off`，再发带 `resumed: true` 的 `visual`，报告为 `visual.pausedAtMs` 和 `visual.resumedAtMs`，DM 里出现 `share-paused` 和 `share-resumed` 通话记录。暂停期间到点的帧会被丢弃。

Host 保存一个默认 TTS Provider（可带音色）和一个默认 ASR Provider（可带语言）。没有用 `voice-set` 或 `voice-asr-set` 单独绑定的 Bot，在语音消息、通话、输入框语音输入、`voice-transcribe`、`voice-synthesize` 和 `call-readiness` 中都使用它们；Bot 自己的绑定始终优先。`voice-defaults` 输出 `{defaults: {tts, asr}}`，`voice-providers` 也返回同样的 `defaults`。`voice-default-set` 接 `tts` 或 `asr` 和一个同类型的 Provider，或者 `off`；`--voice` 只用于 `tts`，`--language` 只用于 `asr`。每种类型添加的第一个 Provider 会在还没有默认值时自动成为默认；移除 Provider 时，用它的默认值也会一起清除。`voice-vad-set` 设置 Host 的说话阈值（dBFS，限制在 -70 到 -20），`default` 恢复默认的 -50。负数前要加 `--`（`voice-vad-set -- -55`），否则会被当成选项。Host 的语音活动检测只把比这个阈值响、并且比背景噪声高 12 dB 的声音算作说话，所以数值越低，越能听到小声的麦克风。它影响按停顿分段的语音输入（不支持流式的 ASR Provider，例如本地 SenseVoice）和通话里的说话检测；Soniox 语音输入会发送全部音频，由 Soniox 自己判断断句。`voice-defaults` 和 `voice-providers` 以 `speechThreshold: {dbfs, custom, defaultDbfs, min, max}` 显示它。设置 › 语音里的「麦克风测试」有实时音量条，同一个阈值可以用滑块调。Provider 名称可以不填：不带 `--name` 时 Host 使用预设名，重名时自动加编号（`OpenAI 2`）。设置 › 语音在 TTS 和 ASR 两部分顶部显示同样的默认值，每个 Bot 的语音面板里两项都有「跟随全局默认」。

### DM 里的历史通话

```bash
deepseekbot call-list <bot-id>
deepseekbot call-read <bot-id> <call-id> [--from-ms <ms>] [--to-ms <ms>] [--limit 20] [--cursor <next-cursor>]
```

同一个 Bot 和 Human 在一个 DM 里可以打很多通电话。`call-list` 从 DM 里的通话开始/结束记录按新到旧列出：`{botId, channelId, calls: [{callId, startedAt, state, endedAt, durationMs, reason, heard}]}`。`state` 为 `ended`；还没有结束记录时为 `started`（通话进行中，或 Host 在通话中停止）。`call-read` 按 Bot 的方式读一通电话：通过直接 Bot 工具执行器运行该 Bot 的 `channel_read`（参数 `call`、`from_ms`、`to_ms`），原样输出工具的 JSON。`--from-ms` 和 `--to-ms` 是从接通起的毫秒数，`--from-ms 13000 --to-ms 40000` 即这通电话的 00:13 到 00:40；不给时读整通电话，从开始记录到结束记录，进行中则一直到现在。消息按时间升序：Human 说的话、Bot 的回复和摄像头/屏幕记录。Human 说的话和 Bot 的回复按消息时间落在窗口内；带画面的消息（帧记录，或 `voiceCall.visual` 带 `fromMs`/`toMs` 的句子）只要画面区间与窗口重叠就返回，所以画面为 00:00–00:13 的记录虽然存于 00:13，查 `--from-ms 5000 --to-ms 9000` 时也会返回，画面早于开口的句子在查它画面区间内的窗口时也会返回。`call` 字段给出换算后的窗口（`callId`、`startedAt`、`endedAt`、`durationMs`、`fromMs`、`toMs` 以及绝对时间 `from`、`to`）。用同样的参数加 `nextCursor` 读后面的消息。Host 在该 DM 中按开始记录查找通话：未知通话或其他 Channel 的通话返回 `call-not-found`，格式错误的 id 返回 `invalid-call`，负数或小数时间、`from_ms` 晚于 `to_ms`、起点超过通话结束返回 `invalid-call-window`，`call` 与 `from`/`to` 或 `scope: joined` 同用返回 `call-range-conflict`。同样的参数也可用于 `bot-tool <bot-id> channel_read --args-stdin`。图片用 Bot 的 `channel_read_image` 打开，通话中可用 `call-frame` 查看原尺寸格子。

### 审批员模型

默认情况下，每个 Bot 的审批员用这个 Bot 自己的模型。一个 Profile 级设置可以改成所有 Bot 共用一个审批员模型，比如一个便宜又快的模型。

```bash
deepseekbot approval-reviewer-model
deepseekbot approval-reviewer-model-set deepseek/<model> [--effort <effort>]
deepseekbot approval-reviewer-model-set bot
```

Host 命令要求 Owner 身份或 `approvals.reviewer` 权限。返回 `{ follows, model, available?, unavailableReason? }`。当 Host 选择的模型不可用时，审批回到人类确认卡片。

有同一权限且能管理目标 Bot 的人类，也可以使用以下命令。

```sh
deepseekbot bot-approval-reviewer-model <bot>
deepseekbot bot-approval-reviewer-model-set <bot> <provider>/<model> [--effort <effort>]
deepseekbot bot-approval-reviewer-model-set <bot> bot
deepseekbot bot-approval-reviewer-model-reset <bot>
```

Bot 命令返回 `{ override, effective }`。覆盖项可为模型路由、代表 Bot 自身模型的 `"bot"`，或代表跟随 Host 的 `null`。生效值的 `source` 为 `host` 或 `bot`。覆盖项不可用时回退到 Host 设置。转移 Bot 时清除覆盖项。Bot Shell 发起的写入需要人类决定，或人类显式保存的管理授权规则。

### 配装（Loadout）

Bot 的会话运行在某个配装里：一套 system prompt 加工具集，DSH 里叫模式或 Agent Preset。原来的 `bot-modes` 和 `bot-mode-*` 命令名仍然可用，作为别名。JSON 字段（`modes`、`mode`）、错误码（`mode-not-allowed` 等）和 `bot-modes.json` 保持原名。没有单独设定配装的 Bot 都用 Profile 级默认模式；默认是 Tobs，Human 也可以改成任何已安装的模式，比如标准模式、PTC 模式或插件提供的模式。Bot 也可以设定自己的模式。DSH 在会话开始时就固定了模式，所以改动从每个 Bot 的下一个新 Orchestrator 或 Assignment 会话开始生效。

```bash
deepseekbot loadouts [<bot-id>]
deepseekbot loadout-default-set <loadout>|@product
deepseekbot loadout-set <bot-id> <loadout>|@global
deepseekbot loadout-template-save [--id <template-id>] <name> <loadout>...
deepseekbot loadout-template-delete <template-id>
deepseekbot loadout-template-set <bot-id> <template-id>|@all
```

每个命令都返回 `{modes, productDefault, globalDefault, effectiveDefault, templates}`；带 Bot 时还返回 `bot: {slug, mode, effective, template, allowed}`。`modes` 是 DSH 的模式列表（`id`、`name`、`description`、`order`，加载失败时带 `broken`）。`productDefault` 是 Tobs（`deepseekbot`），`globalDefault` 是 Human 选的默认或 `null`，Bot 的 `mode` 是它自己的选择，跟随默认时为 `null`。`@product` 把默认改回 Tobs，`@global` 让 Bot 重新跟随默认。只有 Tobs 模式下提问卡 45 秒没人回答时 Bot 会继续处理其他消息；其他模式下待回答的提问卡会卡住 Bot。拒绝时带错误码：`usage`、`invalid-input`、`not-found`（未知 Bot 或模板 id）、`mode-not-found`（未安装）、`mode-broken`、`modes-unavailable`（没有 DSH 模式服务）和 `settings-unreadable`（`bot-modes.json` 读不了，需要修好或删掉；在此期间模板不生效，选了自己模式的 Bot 继续用它，跟随默认的 Bot 用产品默认模式；除了清除 Bot 自己的模式，其他修改都会被拒绝）。 团队模式下，成员的 Bot 和 Owner 的 Bot 规则相同；只有 `danger-full-access` 的 Assignment 预设仍然只给 Owner 用。

模式模板（`{id, name, modes}`）限定一个 Bot 能用哪些模式。没用模板的 Bot（`template: null`、`allowed: null`）可以用任何已安装的模式；`@all` 让 Bot 回到这种状态。用了模板后，`loadout-set` 选模板外的模式会以 `mode-not-allowed` 拒绝；`loadout-template-set` 和会把某个 Bot 自己的模式排除在外的模板修改也一样，需要先改 Bot 的模式。仍有 Bot 在用的模板，`loadout-template-delete` 会以 `template-in-use` 拒绝。模板也约束跟随默认的 Bot：默认模式不在模板里时，Bot 用模板里第一个已安装的模式，`bot.effective` 会显示它。模板里的模式都没安装时，Bot 仍用模板的第一个模式，新会话会因 DSH 的 `agent-preset/not-found` 启动失败，而不是跑在模板之外；修改模板，或用 `@all` 去掉模板即可。`@all` 只去掉模板；Bot 自己的模式已卸载时，还要运行 `loadout-set <bot-id> @global` 或选一个已安装的模式，新会话才能启动。要把有自己模式的 Bot 换到不含该模式的模板，先运行 `loadout-set <bot-id> @global`，再 `loadout-template-set`，然后选一个允许的模式。模板里有已卸载的模式时，要先把它去掉才能再次保存。会话开始后，`bot-sessions` 会以 `agentPreset` 返回它的模式，会话面板也会显示。

Orchestrator 可以让 Assignment 用另一个配装：`list_assignment_models` 返回 `assignmentLoadouts: {default, allowed}`，`create_assignment` 接受可选的 `loadout`，取值来自 `allowed`（Bot 的模板，或全部已安装配装）。旧的 `mode` 参数仍然可用。不传 `loadout` 时 Assignment 用创建会话那一刻 Bot 的配装。这个选择随 Assignment 保存，会话开始后由 DSH 固定；复用带 key 的 Assignment 时保留原来的配装。也可以通过 `bot-tool <bot-id> create_assignment --args-stdin` 传入 `{"title":"…","description":"…","grant_id":"<grant-id>","loadout":"ptc"}`。当一个 Bot 可以用不止一个配装时，`create_assignment` 的 `loadout` 参数会列出允许的配装 id 和每个配装的说明（在准备 Orchestrator 会话时读取），Orchestrator 不必先调用 `list_assignment_models` 就能选择。之后从 Bot 模板里移除的配装仍会被拒绝。

除了 Tobs，产品还为 Assignment 提供三个场景模式。每个都是只保留该类工作所需插件的 Tobs，所以每一步的工具定义占用更少的输入 token：`tobs-research`（Tobs 调研：上网搜索和抓取、读写文件，没有终端）、`tobs-code`（Tobs 编程：终端、文件、后台任务、技能和上网查文档，没有计划模式和 workflow）和 `tobs-script`（Tobs 脚本：只有终端和文件，不能上网）。它们和 Tobs 一起由 `node scripts/sync-bot-preset.mjs` 从 DSH 标准模式生成。

### 空闲压缩（Idle Compaction）

Bot 的 Orchestrator Session 没有进行中的轮次、也没有待处理的 Bot Inbox Admission 时，Host 会在所用模型线路提示缓存寿命的一半（最少 15 分钟）通过 DSH（与 `/compact` 同一路径）压缩它，让长历史在服务商仍按缓存命中价读取时就被压缩。只压缩超过该线路 DSH 默认自动压缩阈值一半的会话；Assignment 和审批复核会话从不压缩。聊天中不显示任何内容。该设置对整个 Profile 生效，默认开启。

```bash
deepseekbot idle-compaction
deepseekbot idle-compaction-set on|off
deepseekbot idle-compaction-cache-set deepseek/<model> <seconds>
deepseekbot idle-compaction-cache-set deepseek/<model> auto
deepseekbot compaction-threshold-set <ratio|default|keep> <headroom-tokens|default|keep>
```

三个命令都返回 `{enabled, settingReadable, minimumIdleSeconds, scheduled, routes}`。每条线路列出 `cacheLifetimeSeconds`、来源 `source` 和 `compactAfterSeconds`（跳过时为 `null`）。缓存寿命依次取自这里为该线路设置的值（`setting`）、模型目录（`catalog`，Anthropic 的短档）、观测到的请求前空闲间隔中仍大部分命中缓存的最长值（`observed`；命中的间隔不会缩短默认值，更长的未命中间隔会把它封顶），或 DeepSeek 线路的 2 小时（`default`）；其它没有任何信息的线路为 `unknown` 并跳过，寿命不足 15 分钟的也跳过。`idle-compaction-cache-set ... auto` 删除该线路的设置值。每次执行都记录在 `deepseekbot bot-activity-history <bot-id>` 的 `idleCompactions` 中，包含线路、空闲时长、压缩前后 token 数，以及压缩请求的输入、缓存读取和输出 token。拒绝时带错误码：`usage`（缺少 `on`/`off`、`<provider>/<model>` 或整数秒）和 `invalid-input`。

DSH 在 Session 上下文达到“上下文窗口 × `ratio`”与“窗口 − 线路输出上限 − `headroom-tokens`”中较小者时自动压缩。`compaction-threshold-set` 修改这两个值，对本机所有 Bot 从下一步开始生效：比例 0.5–0.95（默认 0.8），余量 8192–262144 token（默认 65536）。`default` 恢复某一项默认值，`keep` 保持不变，例如 `compaction-threshold-set 0.7 keep` 只改比例。空闲压缩使用同一阈值。如果余量加上输出上限超过某个模型的上下文窗口，这个余量对该模型过大：DSH 会记录警告并跳过它的压力压缩，没有声明窗口的模型则继续使用默认余量。`idle-compaction` 在 `threshold` 下返回两者，以及 `ratioSet`/`headroomSet` 和取值范围。

### Host 偏好

```bash
deepseekbot host-preferences
deepseekbot host-preferences-set --auto-accept-invites on|off --bot-hop-limit <1-1000>
deepseekbot host-preferences-set --assignment-limit <1-32> --developer-mode on|off
deepseekbot host-preferences-set --show-bot-sessions on|off --show-review-sessions on|off
```

`host-preferences` 只供 Host Owner 使用，返回 `{revision, values}`：自动接受群邀请、Bot 间协作跳数上限、事项并发上限、开发者模式和两个会话可见性开关。`host-preferences-set` 一次保存所有参数，要么全部生效，要么都不生效。传入读到的 `--expected-revision`，期间有人改过就会被拒绝；不传时，命令先读取当前版本。Bot 运行带 `--developer-mode`、`--show-bot-sessions` 或 `--show-review-sessions` 的 `host-preferences-set` 时，必须由 Human 明确回答；其他参数遵循普通审批策略。`settings-set botharness-client` 的补丁修改开发者模式或会话可见性时，同样要由 Human 明确回答。拒绝码：`usage`、`invalid-input`（未知偏好或值超出范围）、`permission-required`、`stale-revision`、`settings-unavailable` 和 `settings-write-failed`（偏好可能没有保存，请重新读取）。

### 按环境列出设置

```bash
deepseekbot settings-catalog [--as <member>] [--client-id <id>]
```

返回 `{viewer, sections}`，当前身份能打开的每个设置页一行：`environment`（`device` 或 `host`）、`readWith` 和 `writeWith`（读取和修改它的命令）、`readPermission` 和 `writePermission`，以及当前身份能否修改（`canWrite`）。以 `environment-` 开头的 id 是远程 Host 的设置页，`localPage` 是 Host 本机上的同一页。结果和设置页使用同一条规则。成员的列表只有自己能打开的页。`--as` 按某个成员回答，只有 Host Owner 的 CLI 能用，Bot 的 Shell 会拒绝。`--client-id` 接受 `appearance-clients` 返回的 id，并写进此设备的各行；未连接的 Client 返回 `appearance-client-stale`。两者不能同时使用。一条命令可能只管理页面的一部分，也有自己的拒绝条件；Host 执行每条命令时会再次检查。插件设置页不在列表中。

### 单独设置的 Bot

```bash
deepseekbot bot-overrides approvals|prompts|voice|connectors|loadouts
```

返回 `{section, bots: [{slug, displayName}]}`：你自己的 Bot 中没有跟随 Host 默认值的那些，与 Host 设置页的「单独设置的 Bot」是同一份列表，不会出现其他人的 Bot。`approvals` 包含明确关闭的 Bot 和单独设了审批模型的 Bot；应用连接没有 Host 默认值，`connectors` 列出有长期授权的 Bot。仅 Host Owner 可用，`loadouts` 也接受有 `models.configure` 的成员。其他调用者得到 `permission-required`，未知分区得到 `invalid-input`。单个 Bot 的值用 `approval-template list --bot`、`bot-prompt`、`voice-providers`、`bot-connectors` 或 `loadouts <bot-id>` 读取。

### 局域网 Bot 协作

独立的 `approval` 字段保留之前批准的身份，即使附近 Host 广播了不同公钥；没有有效本机批准时为 `null`。旧批准仍可明确撤销，新广播的公钥不会自动替换它。

在两台 Host 上分别运行 `deepseekbot device-lan enable --confirm`，启用现有加密 LAN 入口，再运行 `deepseekbot bot-lan list`。结果包含本机公开身份、附近候选主机、完整公钥指纹，以及独立的 `discovered`、`admitted`、`identityChanged` 字段。`admitted` 只表示本机已批准该准确公钥；两台 Host 必须互相批准，才能查询 Bot 联系人或发送 DM。设备名和发现广播不授予任何权限。

将候选的 Host ID 和完整指纹与对方自己的 `bot-lan list` 输出逐位核对，再在两端分别运行 `deepseekbot bot-lan admit <host-id> <公钥> --confirm`。公钥可作为命令参数。准入后，所有活跃 Bot 沿用现有联系人和消息工具。撤销本机批准使用 `deepseekbot bot-lan revoke <host-id> --confirm`；已批准的主机离线时也可撤销。

每条命令只返回一个 JSON 文档。拒绝码包括 `confirm-required`、`network-host-invalid`、`network-admission-invalid`、`network-candidate-unavailable`、`network-identity-changed`、`network-admission-limit`、`network-admission-unavailable`。管理入口为经过认证的 `GET`/`POST /api/botharness/devices/lan-bots`，公开 LAN 监听器不提供这个管理入口。发现使用有界的 IPv4 多播广播，30 秒未收到广播的候选会过期。不保存待发消息，不自动重发，也不在重连后回放。关闭 `device-lan` 会关闭 LAN 入口和发现，保留显式准入记录。

### 加密局域网手机连接

无需模型的设备侧验收使用 `device-pair --link-file <可信私有链接文件> --out <新私有配对.json> --confirm`，执行与手机相同的加密注册。等待批准时，配对进程向标准错误输出一条 `device-key-confirmation-required` JSON 状态，只包含本端公钥指纹。在另一个 CLI 进程将其与 `devices.pendingKeys[].fingerprint` 完整逐位比较，再用 `device-approve-key` 批准该条目的准确公钥；不得只按设备名或列表位置批准。最终标准输出只有 Host/设备 ID 和输出路径，密钥及凭据只写入新私有文件。之后用 `device-probe --device-file <私有配对.json>` 通过手机连接模块读取真实 Host Feed，只报告路由类型与列表数量，不发送 DM，也不需要模型。配对链接和凭据不得放入命令参数。
`device-account-pair --account-file <私有账号会话.json> --host-id <Connect注册ID> --out <新私有配对.json> --confirm` 复用手机的账号授权、客户端 HTTPS 身份读取和加密配对，无需指纹确认。会话文件是 Connect 会话的私有副本（`clientId`、`subject`、`refreshToken`、可选 `sessionId`），刷新只更新该文件；不要与运行中的客户端共用，token 不得放在参数中。默认使用官方 Relay，`DEEPSEEKBOT_CONNECT_RELAY` 可指定隔离测试服务。服务端观察到的离线状态不会阻止尝试；随后用 `device-probe` 验证真实 Host Feed 读取。

`deepseekbot device-lan enable --confirm` 开启受限的加密入口。`device-lan disable` 断开局域网连接，并保留端口供下次开启使用。设备授权和 Connect 继续有效。两条命令各返回一个 JSON 状态（`off` 或带端口的 `listening`）。`devices` 显示 `lan` 状态和可用线路。局域网默认关闭，Host 重启后会保留开关状态和上次使用的端口。

如果开启时返回 `lan-port-in-use`，可以释放原端口后重试，也可以运行 `device-lan enable --confirm --allow-new-port`，允许在原端口仍被占用时换用其他端口。端口变更后，需要在手机上更新线路。其他拒绝码包括 `confirm-required`、`lan-action-invalid`、`lan-listen-failed` 和 `lan-storage-unavailable`。

继续使用现有配对命令 `device-offer --out <新私有文件>` 和 `device-approve-key --confirm -- <receipt> <公钥>`。已安装的 App 扫描可信 Host 上显示的二维码，然后等待电脑批准准确的手机公钥。公钥可作为参数；链接和凭据只放在受保护文件中。原生构建与网络要求见 [LAN 协议](architecture/lan-phone-v1.md)。

### 手机连接（Tailscale）

手机连不上这台 Host 时，Bot 设置 → 设备 → 配对手机会显示三步指引：安装 Tailscale、启动并登录、把 Host 发布到 tailnet。最后一步可以确认后由 DeepSeekBot 代为运行 `tailscale serve --bg <port>`，也可以复制命令自己运行。CLI 中的对应操作：

```bash
deepseekbot phone-route
deepseekbot phone-route-publish --confirm
deepseekbot phone-route-disable --confirm
```

`phone-route` 返回 `{routes}`，包含 Tailscale 可用性、每条路线是否就绪、建议的 `serveCommand`，以及托管启用与归属状态。`phone-route-publish` 明确启用托管发布和重启恢复，返回 `{published, changed, routes}`。重启时原位更新仍属本产品的映射，保持 HTTPS 地址不变；发布失败时保留旧映射。状态的 `staleRoutes` 列出未响应的本地代理地址和目标端口，检查有界且缓存五秒，归属未知的规则不会自动删除。新建发布时 Host 端口不变，发布端口依次从 443、8443–8452 中选取空闲项；手动发布保持不变；托管发布选择自己的空闲路线，不接管手动映射。`phone-route-disable` 关闭恢复，仅删除当前仍匹配的自有映射，保留配对和其他路线。拒绝码为 `confirm-required`、`tailscale-missing`、`tailscale-stopped`、`serve-other-target`（候选端口全满或配置已变化）、`serve-needs-enable`（带 Tailscale 后台 `enableUrl`）、`serve-denied` 和 `serve-failed`。权限或 tailnet HTTPS 未启用需要完成对应设置，换端口不能解决。

运行 `phone-route-disable` 后，手机不能再通过托管 Tailscale 线路新建连接。已建立的点对点连接可能继续使用。运行 `device-revoke` 可立即断开该设备在所有线路上的连接。

托管发布指向仅绑定 `127.0.0.1` 的专用临时入口，再以流式 HTTP 和 WebSocket 转发到 Host。仅在入口运行、当前自有 Serve 映射仍指向该入口且启用 HTTPS 时，`routes.managed.trustedIngress` 才为 true。每条 Tailscale 路线提供 `memberSignIn: "managed-tls" | "untrusted"`；路线就绪本身不代表接受密码登录。原有自有映射原位更新目标，HTTPS 地址不变；手动映射不受信任。停用还会关闭入口。主 Host 端口上的转发头永远不能建立信任。

`team-mode status`、`members invite` 和成员配对邀请使用相同的可用路线：直接 TLS、Connect 和受信任的托管 Tailscale。即使浏览器启用不安全 HTTP 例外，也不列出回环、明文 HTTP 或非自有 Tailscale 路线。建议 Client 文案：**可供成员登录** / **通过本 Host 发布后，成员才能登录**（英文：**Member sign-in available** / **Publish with this Host to allow member sign-in**）。Client 渲染由独立 UI 改动负责。Host 端口文案应读取回环路线 URL；`serveCommand` 末尾的端口现在是专用入口的目标端口。

### 已配对设备

Bot 设置 → 设备 会列出已配对的手机、显示配对二维码并撤销设备。CLI 使用同一个设备所有者：

```bash
deepseekbot devices
deepseekbot devices-watch --watch-seconds 10
deepseekbot device-requests
deepseekbot device-approve-key --confirm -- <receipt> <public-key>
deepseekbot device-offer --out /absolute/new-private-file
deepseekbot device-lan enable --confirm
deepseekbot device-lan disable
deepseekbot device-offer-status <receipt>
deepseekbot device-revoke <device-id> --confirm
```

`device-requests` 会为每个待批准的公钥提供可复制的 `pendingKeys[].approveCommand`。执行前，请逐位核对设备显示的完整指纹。批准命令接受小写十六进制或不带填充的 base64url 公钥。配对回执和设备 ID 可以以 `-` 开头。如果某个值与 CLI 选项完全相同，请将所有选项放在 `--` 前，将参数值放在其后。

`devices-watch [--watch-seconds 10]`（1–60 秒）打开设备页使用的同一条实时流，返回 `{seconds, invalidations, initial, current}`：期间 Host 发出的 `devices` 资源变更（`resource/changed`）次数（手机请求批准、批准、配对完成、撤销或清除邀请），以及前后两次的 `{devices, pendingKeys}`。只有所有者会收到这些事件；连接无法建立实时流时以 `host-query-unsupported` 拒绝。

`devices` 返回 `{host, devices, routes}`：本 Host 的配对身份，每台已配对设备的 `id`、`name`、`pairedAt`、`lastSeenAt` 以及撤销后的 `revokedAt`，和 `phone-route` 相同的手机路由。设备凭据不会出现在列表里。`device-offer` 打开一个 10 分钟有效的一次性配对邀请，只把它的 `deepseekbot://pair?…` 链接写入 `--out`：一个以 0600 权限新建的文件（文件已存在时在打开邀请前以 `output-exists` 拒绝）；标准输出只有 `{receipt, expiresAt, routes, reachable, link: {path}}`。在手机上打开这个链接，或改用设备页里的二维码配对；没有 `--out` 时 `device-offer` 以 `out-required` 拒绝。回执能指代邀请，但不能用来兑换。`device-offer-status` 返回 `state`：`pending`（带 `expiresAt`）、`redeemed`（带新设备的 `deviceId`）、`expired`、`refused`（用错误的验证值兑换而作废）、`superseded`（同时打开了超过 16 个邀请）或 `unknown`；邀请只保存在 Host 内存中，Host 重启后所有回执都是 `unknown`。`device-revoke` 返回 `{revoked, closedStreams, device: {id, name}}`；该设备的下一个请求会以 `device-revoked` 被拒绝，已打开的连接立即关闭。拒绝码：`confirm-required`、`device-unknown`、`device-already-revoked`、`receipt-required` 和 `usage`。

### 让所有浏览器退出

```bash
deepseekbot host revoke-browser-sessions --confirm
```

这是 **设置 → 连接与设备 → 已登录的浏览器 → 全部退出** 的 CLI 形式。只重启 Host 会换一个新的启动令牌，但已登录的浏览器仍保持登录：DSH 用凭据记录 `client-connection/browser-session` 里的密钥签名浏览器 Cookie，并且只在 Connection 启动时读取一次。这个命令只通过 DSH 凭据提供方删除这一条记录（从不直接编辑 `$DSH_HOME/.credentials.yaml`），把操作记入 Host 审计记录（`deepseekbot audit list`，设置项 `browser-sessions`，不含任何密钥），然后重启 Host。下次启动时 DSH 会生成新密钥，所有已有的浏览器 Cookie（包括这个命令自己用的）都会被拒绝（401）。

返回 `{revoked: {status, record, audited, signIn: {launchUrlFile}}}`。`status` 为 `restarting`；Host 不能自动重启时为 `restart-required`，这时要手动重启 Host，浏览器才会退出。`record` 为 `removed`；还没有密钥时为 `absent`。用新链接重新登录：链接在 Host 终端输出的 `dsh web:` 行；输出写入日志时，在私有文件 `signIn.launchUrlFile`（`$DSH_HOME/botharness/launch-url`）里。已配对的手机不受影响：它们用自己的设备凭据，需要用 `device-revoke` 单独撤销。API 密钥和其他已保存的凭据保留。

只有 Host Owner 能执行，只能从 Human 的 CLI 或设置页执行。它不是 Bot 工具：Bot 的 Shell 会得到 `cli-command-refused`，Host 也会以 `permission-required` 拒绝 Bot 调用。其他拒绝：`usage`（缺少 `--confirm`）、`browser-sessions-revoke-pending`（已在执行，等待重启）、`credentials-unavailable`、`credentials-read-only` 和 `credentials-write-failed`。

### 订阅引擎

如需在同一组中保存订阅引擎和 DSH 模型，参见[路由组](#路由组)。

PersonaBot 的 Orchestrator 可以不用 DSH 模型，而运行在订阅引擎上：Host 用 Human 在这台电脑上自己的订阅驱动引擎（ADR-0353）。目前有两个引擎：Codex 运行用 ChatGPT 登录的 `codex app-server`；Claude Code 通过 Claude Agent SDK 运行 Human 安装的 `claude`，用 Claude 订阅登录。Bot 登录到 `$DSH_HOME/botharness/engines` 下自己的 Codex 目录和 Claude 配置目录，不共用 Human 自己的登录、CLAUDE.md、设置、MCP 服务器和 hooks。

```bash
deepseekbot engine list
deepseekbot engine status [<account-id>]
deepseekbot engine approvals
deepseekbot engine tools <bot> [--query memory]
echo '{"path":"MEMORY.md"}' | deepseekbot engine tool <bot> memory_read --args-stdin
deepseekbot engine accounts
deepseekbot engine accounts --grantable
deepseekbot engine quota <account-id> [--refresh] [--json]
deepseekbot engine account-add codex|claude --name <name> --expected-revision <r>
deepseekbot engine account-rename <account-id> --name <name> --expected-revision <r>
deepseekbot engine account-remove <account-id> --expected-revision <r> --confirm
deepseekbot engine login codex
deepseekbot engine login codex --device-auth [--account <account-id>]
deepseekbot engine login <account-id>
deepseekbot engine login claude [--account <account-id>]
deepseekbot engine login claude [--account <account-id>] --code-stdin < <code-file>
deepseekbot engine login-cancel <account-id>|codex|claude
deepseekbot engine models <account-id>|codex|claude
deepseekbot engine use <bot> codex --role orchestrator [--account <account-id>] [--model <id>] [--effort <level>] [--fallback on|off]
deepseekbot engine use <bot> claude --role orchestrator [--account <account-id>] [--model <id>] [--effort <level>] [--fallback on|off]
deepseekbot engine use <bot> none --role orchestrator
deepseekbot engine use <bot> codex|claude|none --role assignment [--account <account-id>] [--model <id>] [--effort <level>]
```

`engine list` 返回 `{engines: [{engine, displayName, available, reason?}]}`；`engine status` 另加 `installed`、`version` 和 `login`（Codex 为 `chatgpt`，Claude Code 为 `subscription`，以及 `api-key`、`signed-out` 或 `unknown`），并以 `{botSlug, role, engine}` 列出 `selections`。`reason` 为 `not-installed`、`signed-out`、`not-subscription` 或 `login-unknown`。Cloud 或 VPS Host（`subscriptionEngines: false`，或 `DEEPSEEKBOT_HOST_KIND=cloud|vps`）不列出任何引擎。`engine login codex` 在 Host 电脑上为 Bot 的 Codex 目录启动 `codex login`，`engine login claude` 为 Bot 的 Claude 配置目录启动 `claude auth login --claudeai`；两者都返回 `{engine, started, url?}`。在浏览器里用 ChatGPT 或 Claude 订阅账号完成登录。`engine use` 返回 `{bot, role, engine, fallback?, model?, effort?}`；`none` 清除显式引擎选择，恢复 Bot 的 Orchestrator 模型选择，包括已配置的路由组。每轮开始前 Host 读取引擎账号，只接受订阅：Codex 要求 ChatGPT 登录，Claude Code 要求账号带订阅类型且密钥来源为 `none`（否则拒绝：`engine-not-subscription`、`engine-signed-out`）。Claude Code 运行时不加载任何设置来源，使用 `--strict-mcp-config`，并去掉所有服务商密钥变量；`init` 报告使用 API key 的一轮会停止。Claude Code 的 `canUseTool` 请求和 Codex 的审批请求一样变成工具审批卡片，回答会回到 Claude。引擎通过本机 MCP 网关调用 Bot 工具，网关令牌绑定到该 Bot、该 Session 和本轮获授权的 Channel；引擎自己的最终文本不会发出。拒绝码：`unknown-bot`、`unknown-engine`、`engine-unavailable`、`invalid-input` 和 `usage`。

Host Owner 和具有 `modelSources.manage` 权限的 Human 可以列出、添加、重命名、移除及登录订阅账号。每个 Codex 或 Claude Code 账号都使用独立的 Bot 专用配置目录。已有模型选择以及 `codex` 和 `claude` 参数继续使用原来的目录，对应账号 ID 为 `codex-default` 和 `claude`。修改列表前先用 `engine accounts` 读取 `revision`。过期版本返回 `engine-account-conflict`。账号仍被 Bot、模型预设或路由组使用时，移除会返回 `engine-account-in-use` 并列出引用。移除成功后也会删除账号目录。状态查询、模型列表和登录可指定账号 ID。用 `engine use --account` 为 Bot 的任一角色选择账号。登录状态、模型缓存和额度按账号保存。账号不存在或已移除时返回 `engine-account-not-found`。切换账号会依据现有 DSH Session 上下文启动新引擎线程。

用 `engine accounts --grantable` 查看已授权给当前 Human 的订阅账号，例如为其他 Host Role 选择可转授的账号 ID。此视图不会探测订阅状态。

`engine accounts` 包含缓存的额度。服务商返回登录邮箱后，具有 `modelSources.manage` 权限的调用者可以看到完整邮箱。`engine quota <account-id>` 查询当前调用者可见账号的缓存额度。加上 `--refresh` 后，Host 使用该账号的专属目录向服务商查询。刷新需要 `modelSources.manage` 权限。同一账号的并发请求共用一次查询，30 秒内复用结果。查询时限为 15 秒，返回 `ok`、`unavailable`、`signed-out` 或 `timeout`。

额度包含服务商上报的五小时窗口 `session` 和每周窗口 `weekly`。每个窗口在已知时包含 `remainingPercent`（剩余百分比）、`resetsAt`（重置时间）和 `windowMinutes`（窗口分钟数）。缺少的值表示未知。`observedAt` 是观测时间，`source` 的 `live` 表示主动刷新，`turn` 表示来自轮次事件。已知账号仍处于额度限制时会返回 `limitedUntil`。

关闭浏览器的登录标签页后，可用 `engine login-cancel <account-id>` 取消登录。命令需要 `modelSources.manage` 权限。Host 停止登录进程后返回 `{"cancelled":true}`，此时可以重试。如果没有正在进行的登录，则返回 `{"cancelled":false}`。默认账号可用 `codex` 或 `claude` 指定。

在另一台设备上登录 Codex 时，运行 `engine login codex --device-auth`，并用 `--account` 指定要登录的账号。先在 ChatGPT 安全设置中启用设备码授权，再打开标准错误输出中的验证链接，并在有效期内输入一次性登录码。命令会等待 Host 确认登录，然后在标准输出写入一份 JSON 结果。使用 `--json` 时输出格式相同。成功返回 `{"engine":"codex","status":"completed"}`。过期、取消或其他失败分别返回 `engine-login-expired`、`engine-login-cancelled` 和 `engine-failed`。若要停止 Host 上等待中的进程，请在另一终端运行 `engine login-cancel <account-id>`。在模型提供商页面，可在 Codex 账号上选择 **在其他设备上登录**。

与 Claude Code 和 Codex CLI 一致，Host 不给浏览器登录额外设时限：登录会一直等待，直到引擎完成或你运行 `engine login-cancel`。如果提交 Claude Code 授权码前登录已结束，请重新发起登录以获取新授权码。

如果 Claude 的浏览器回调无法连接 Host，且页面给出授权码，可在模型提供商页面使用 **粘贴授权码**，或运行 `engine login claude --code-stdin` 从标准输入读取授权码。指定与发起登录时相同的 `--account`。Claude Code 的登录进程必须先提示输入授权码。如果没有提示，Host 返回 `engine-code-not-requested`。登录未开始或已结束时返回 `engine-login-not-pending`。成功写入标准输入后返回 `{"submitted":true}`。用 `engine status` 确认登录结果。

新的引擎会话会带上 Bot 原 Session 中有大小限制的上下文。如果已有压缩摘要，也会带上当前摘要。后续轮次恢复该引擎会话。运行 `engine use <bot> none --role orchestrator` 切回 DSH 模型后，会在同一个 Session 中继续，并能看到引擎执行的轮次。
新的引擎会话会带上 Bot 原 Session 中有大小限制的上下文。如果已有压缩摘要，也会带上当前摘要。后续轮次恢复该引擎会话。清除显式引擎选择后，DSH 目标可以在同一个 Session 中继续，并读取引擎执行的轮次。

DM 或群聊提及启用 steer 后，既有发送命令会将新消息送入 Codex 正在运行的轮次。Claude Code 会中断当前轮次，并在同一个 Session 中继续。Codex 拒绝时，新消息留待下一轮处理。用 `session-transcript <bot-id> --session <session-id>` 查看每条输入在哪一轮送达。Bot 用可信的 `source_event_id` 调用 `bot_send_message`，让回复回到消息原来的 Channel。

Orchestrator 的引擎进程空闲 30 秒后关闭。Assignment 的引擎进程在工作结束时关闭，之后释放 Host 的 Assignment 并发名额。下一条 DM 或 Assignment Request 按已保存的原生 ID 恢复。原生会话丢失时，Host 用 Bot Inbox、当前 Channel 的近期消息、Memory 和已保存的 Session 上下文重建 Orchestrator。Assignment 从目录条目、已保存的请求和 Session 事件重建。用 `session-transcript <bot-id> --session <session-id>` 查看重建通知。Assignment 所需记录缺失时，Orchestrator 会在 Bot Inbox 收到失败报告。目录条目仍存在时，`assignment` 也会显示失败。

`engine models codex|claude` 向已登录的引擎查询订阅可用的模型，返回 `{engine, models: [{id, name, description?, efforts: [{id, name}], defaultEffort?, isDefault?}]}`：Claude Code 来自 Agent SDK 的 `supportedModels()`（`default`、`sonnet`、`opus`、`haiku` 等别名，effort 从 `low` 到 `max`），Codex 来自 app-server 的 `model/list`（不含隐藏模型）。Host 为此启动引擎时不接 Bot 工具网关，和一轮对话一样拒绝非订阅登录，列表缓存五分钟。`engine use <bot> <engine> --model <id> [--effort <level>]` 让 Orchestrator 用该模型和 effort 运行：Claude Code 通过 query 的 `model` 和 `effort` 传入，Codex 通过 `thread/start` 的 `model` 以及 `turn/start` 的 `model` 和 `effort` 传入。Host 先用 `engine models` 核对（`unknown-model`、`unknown-effort`）；只给 `--effort` 时作用于引擎的默认模型。`engine use` 返回这两项，`selections` 也列出 `model` 和 `effort`；不给时 Bot 回到引擎自己的默认。如果正在运行的引擎 Session 用的是另一个引擎、模型或 effort，下一轮前会关闭它，并以新的选择恢复同一段引擎对话。

`engine use <bot> <engine> --role assignment` 让 Bot 的 Assignment 运行在引擎上，与 Orchestrator 分开选择，所以 Claude Code 上的 Orchestrator 可以把工作交给 DSH 模型，DSH 上的 Orchestrator 也可以交给 Claude Code 或 Codex；`none` 让它们回到 DSH 模型。`selections` 会列出角色，`--fallback` 只属于 Orchestrator。每个引擎 Assignment Session 在其 Workspace Grant 的 `primaryCwd` 中打开，并保留原生会话供下一次请求使用。Claude Code 以 `acceptEdits` 模式运行：Grant 内的编辑直接进行，其他操作（命令、Grant 外的文件）通过常规的工具审批卡片询问 Human；Codex 在以 Grant 为根的 `workspace-write` 沙箱中运行。网关只向 Assignment 提供 `report_to_orchestrator`，不绑定任何 Channel，并拒绝任何 Channel 或目标参数。报告和 DSH Assignment 一样送达 Orchestrator；引擎 Assignment 一轮结束时没有报告，其最终文本会作为标记为未报告的完成报告转发。要调整正在运行的工作，用 `bot-tool <bot-id> send_assignment_request --args-stdin` 传入 `{"session_id":"<assignment-session-id>","mode":"next-step","text":"沿用现有导出格式。"}`。Codex 将请求送入当前轮次。Claude Code，或明确拒绝 steer 的 Codex，会中断当前轮次，在同一个 Session 中用请求内容开始下一轮。Orchestrator 会收到这次工作的一个终态报告。

连接本机 Host 后，`model-preset-create` 和 `model-preset-update` 支持 `--orchestrator-engine codex|claude`，可选 `--orchestrator-engine-account`、`--orchestrator-engine-model` 和 `--orchestrator-engine-effort`。副模型使用对应的 `--assignment-engine`、`--assignment-engine-account`、`--assignment-engine-model` 和 `--assignment-engine-effort`。预设保留相应角色在 DSH 上运行时使用的路由。`model-preset-update --<role>-engine none` 可移除该角色的引擎设置。`model-preset-apply` 让 Bot 实时跟随预设的引擎，Bot 不保存副本，原有的回退偏好保留。用 `engine status` 查看应用后的模型及推理强度。

订阅额度只来自引擎在一轮里报告的内容（Codex 的 `account/rateLimits/updated`），不读取任何 OAuth 令牌。引擎报告过额度后，`engine status` 会加上 `quota: {usedPercent?, resetsAt?, limitedUntil?, observedAt}`，并在每个 selection 上列出 `fallback`；Session 列表和 Session 详情显示同样的额度。某一轮报告订阅额度用完时，Bot 会停下（`ENGINE_LIMIT`），发一张带重置时间和"改用 API 模型"一键切换的额度卡片；重置前之后的轮次直接拒绝，不会启动引擎。如果事先用 `--fallback on` 选了备用，Bot 会改用自己的 Orchestrator Model Choice（一条具体路由或一个 Routing Group，之后由 Model Fallback 接着处理）继续，并记一条 Model Switch Notice，重置后的第一轮回到引擎。没选备用时，不会自动改用按量计费。`engine use` 会恢复因订阅额度暂停的 Bot；`engine use <bot> none` 就是卡片上那个切换的 CLI 形式。

`list` 的 Bot 摘要通过 `orchestratorRunner: {engine, displayName, account?, model?}` 返回选中的 Orchestrator 引擎；Host 提供名称和最近已知的账号标签和引擎最近报告的模型，使用 DSH 模型时省略此字段。

Claude Code 和 Codex 的 Shell 在 Windows、macOS 和 Linux 上均可找到托管的 `deepseekbot` 命令。请在处理 Human 私聊的 Orchestrator Session 中，通过主 Agent 当前运行的 Shell 工具调用执行。子 Agent 或已结束的 Shell 调用发出的请求返回 `agent-context-expired`。管理授权变更对同一 Session 的后续请求生效。写入仍须通过现有操作审批。

Codex 要执行需要许可的命令或改文件时（Codex 在 Bot 自己的空文件夹里运行 Orchestrator，所以写到文件夹外面会请求许可），Host 会在这一轮来源的 Channel 里发出常规的工具审批卡片，并把 `approval/asked` 和 `approval/decided` 写进引擎的 Session。`engine approvals` 返回引擎 Session 正在等待的卡片 `{approvals: [{botSlug, sessionId, channelId, messageId, toolName, input, expiresAt}]}`；用 `tool-approval-decide <channelId> --message-id <messageId> --outcome allowed-once|allowed-always-tool|rejected` 回答。批准后 Codex 执行，拒绝会作为 decline 返回给 Codex。`allowed-always-tool` 以 Codex 自己的工具名（命令为 `shell`，改文件为 `apply_patch`）保存规则，`tool-approval-rules` 会列出；之后同一范围内该工具的请求不再弹卡片直接批准。卡片打开期间，`session-transcript` 的 `engine.state` 为 `waiting-approval`。

网关只直接列出 `bot_send_message`、`channel_read`、`inbox_resolve`、`tool_search` 和 `tool_call`，让引擎的上下文保持精简。其余 Bot 层工具按需加载：`tool_search` 接受关键词或 `select:<name>,...`，返回匹配的工具及其 `input_schema`；`tool_call` 按 `name` 和 `arguments` 执行其中一个。目录包括 Orchestrator 的 Bot 工具（Channel 操作与历史、Inbox、Assignment、Group、定时任务、GenUI 卡片、记忆分支）、引擎专用的记忆工具 `memory_list`、`memory_read`、`memory_write`（与记忆命令相同的路径规则限定在 Bot 的记忆文件夹内：不能碰 `.git`，`memory_write` 只写 `.md` 文件）、Todo，以及在该 Bot 开启 Browser Access 或 Computer Access 时的 Bot 浏览器和电脑。DSH 通用工具（shell、文件、网页）既不会列出也搜不到，引擎用它自己的工具。每次调用都在引擎 Session 里运行现有工具，检查与 DSH Agent 相同：Session 必须仍属于该 Bot；需要 Human 审批的工具（例如 `bot_create`）以及每个 Session 第一次使用浏览器或电脑时，会发出常规审批卡片（“总是允许”与 DSH 一样生效）。网关允许访问本轮已接收的 Source Event 所属的 Channel，包括通过 steer 送入本轮的消息。Bot 必须仍是目标 Channel 的成员。网关拒绝超出范围的 `channel_id` 以及 `bot_id` 等目的地参数，`tool_call` 的嵌套参数也按同样规则检查。`engine tools <bot>` 返回引擎搜索的同一个目录（`{tools: [{name, description}]}`，带 `--query` 时返回匹配项及其 `input_schema`）；`engine tool <bot> <name> --args-stdin` 不经模型直接运行引擎专用工具（`memory_*`、Todo、浏览器、电脑），返回 `{bot, tool, result}`。其他 Bot 工具用 `bot tool` 不经模型运行。凭据请求（`ask_secret` 和 `secret_*` 工具）暂不提供给引擎。

### 桌面在线状态

桌面端或网页端正在使用时，Host 会暂缓发给手机的 Bot 回复推送，让手机保持安静。审批、提问和私密输入请求仍然立即推送。窗口可见且最近 10 分钟内有输入时，Client 算作活跃，每 30 秒续一次 90 秒的租约。窗口隐藏（或锁屏）1 分钟后，或 10 分钟没有输入后，Client 报告空闲。没有活跃的 Client 时，仍未读的回复会推送到手机；期间已在桌面读过的回复不会再推送。

```bash
deepseekbot presence-status
deepseekbot presence-report --client-id <id> --active
deepseekbot presence-report --client-id <id> --idle
```

两者都返回 `/api/botharness/presence` 的 `{active, clients, leaseMs}`。`presence-report --active` 像 Client 一样占用一个 90 秒租约来暂缓回复；`--idle` 立即移除该 Client。`--client-id` 为 1–128 个字母、数字、`_` 或 `-`。拒绝码：`presence-invalid-input`、`presence-client-limit`（最多 64 个活跃 Client）和 `usage`。

### 接入指定浏览器客户端

保持目标浏览器打开。`connection-clients` 列出当前 Host 上已登记的 Client，必须明确选择目标 `id`。在远端 Host 用 `device-offer --out <私有文件>` 生成邀请，再安全传输文件到 CLI 所在电脑；链接不能进入命令参数、聊天或标准输出。

```bash
deepseekbot connection-clients
deepseekbot connection start --client-id <id> --connection-id <attempt> --link-file /absolute/private-link
deepseekbot connection status --client-id <id> --connection-id <attempt>
deepseekbot connection confirm --client-id <id> --connection-id <attempt> --fingerprint '<完整 Host 指纹>' --confirm
deepseekbot connection cancel --client-id <id> --connection-id <attempt>
```

`--link-file -` 从 stdin 读取。确认前独立核对完整 Host 指纹。状态到达 `approve-device` 后，远端 Host 上出现的是来自当前 Host 的待批准电脑关系，而不是设备请求，所以 `device-requests` 为空。在远端运行 `relationships list`，把状态里的 `deviceFingerprint` 与当前 Host `connect-status` 的加密指纹核对，然后用该关系的 `peer.publicKey` 运行 `relationships approve <id> <peer-public-key> --confirm`。状态回复会在 `nextStep` 中给出这一步。继续查询直到 `connected`：只有 `saved: true` 不代表完成，目标 Client 必须实际读到 Host Feed；频道列表为空可以成功。凭据只保存在目标浏览器的 origin-local 存储，不会接入其他 Client。

状态包括 `connecting`、`verify-host`、`approve-device`、`connected`、`failed` 和 `cancelled`，失败带有 `code`。同一操作 ID 和链接返回原操作状态，换链接则拒绝；每个挂载的 Client 控制会话最多保留 16 次操作。已接受操作最长等待五分钟；关闭或刷新页面、控制登记丢失都会取消未完成接入。过期命令不能启动操作。`saved: true` 后取消会保留已经保存的 Remote Host，需要时应明确移除。离线或失效目标直接拒绝，不回退到 CLI 或 Host 保存。该命令不授予 Tob 判断身份或批准设备的权限。

### 管理指定浏览器中的电脑

```bash
deepseekbot connection-hosts --client-id <id>
deepseekbot connection-host <host-id> inspect --client-id <id>
deepseekbot connection-host <host-id> test-route <origin> --client-id <id>
deepseekbot connection-host <host-id> remove --client-id <id> --confirm
deepseekbot connection-host <host-id> revoke-device <device-id> --client-id <id> --confirm
deepseekbot connection-host <host-id> stop-route lan --client-id <id> --confirm
deepseekbot connection-host <host-id> plan-stop-route private-tunnel --connection-route-id quick --client-id <id>
deepseekbot connection-host <host-id> stop-route private-tunnel --connection-route-id quick --expected-route-revision <revision> --client-id <id> --confirm
deepseekbot connection-host <host-id> plan-stop-route lan --client-id <id>
deepseekbot connection-host <host-id> stop-route lan --handover <trusted-origin> --client-id <id> --confirm
deepseekbot connection-host <host-id> stop-route lan --confirm-disconnect --client-id <id> --confirm
deepseekbot connection-host <host-id> plan-revoke-device <device-id> --client-id <id>
deepseekbot connection-host <host-id> plan-sign-out --client-id <id>
deepseekbot connection-host <host-id> sign-out --client-id <id> --confirm
deepseekbot connection-host <host-id> read-operation --client-id <id>
deepseekbot connection-host <host-id> read-previous-operation --client-id <id>
deepseekbot connection-host <host-id> select-route <origin-or-automatic> --client-id <id> --confirm
deepseekbot connection-host <host-id> order-routes <first-origin> [next-origin ...] --client-id <id> --confirm
deepseekbot connection-host <host-id> order-routes default --client-id <id> --confirm
```

`plan-*` 先读取具名 Host，报告操作是否可能断开当前 Client。`--handover <trusted-origin>` 验证已有替代路由，明确保存此 Client 的手动路由偏好，等待实际连接切换并回读同一 Host 后才提交操作。没有可用替代路由时，用 `--confirm-disconnect` 明确接受断开，仍须保留 `--confirm`。停止私有路由须指定 `quick` 或 `custom`，其他路由保留。退出登录通过目标 Host 的账号所有者执行；关系断开和单设备撤销保持独立效果。

停止私有线路前，先执行 `plan-stop-route`，将计划返回的配置代次原样传给 `--expected-route-revision`。配置变化或 Host 重启后须重新计划，不能用新读取的代次替换此前确认值。Host 在停止前原子拒绝配置不匹配；代次不匹配、缺失或没有代次的旧记录不能解除私有停止操作的未知结果。

停止局域网线路会断开该线路上的连接。从 Tobs 1.8.1 起，停止私有线路也会关闭通过该线路建立的点对点连接。较早版本的主机可能继续保留这些连接。运行 `connection-host … revoke-device` 可立即断开该设备在所有线路上的连接。

发送前，未知结果保护会原子写入所选 Client 已有 HostStorage 所有者下的带版本执行索引，重新加载后仍保留，不自动重放。共享 Web Lock 覆盖准备、一次写入和确认；缺少 Web Locks 时拒绝危险写入。`read-operation` 在同一锁内重新读取保护记录，通过同一已认证 Host 所有者回读，只在观察到完成后清除匹配代次；如果待确认的操作撤销的是当前 Client 自己的授权，并且同一固定 Host 对该授权返回 `device-revoked`，则返回 `outcome: "revoked"`。原值未变、收到其他拒绝或网络故障时，结果仍为未知。设备授权被撤销并重新登记后，用 `read-previous-operation` 通过同一固定 Host 的新授权明确读取旧操作结果；仅在确认完成后解除写入保护，Host 公钥变化时拒绝回读。旧设备授权的未确认事实独立保留，不继承或重发到新授权；最多保留 32 条未解决记录，达到上限后拒绝新增写入。通过已信任路由恢复连接后再回读。离线时保留已加载的频道和消息，不停止其他所有者的 Tailscale 映射或无关 Host 进程。

`select-route` 先在所选浏览器的现有 Host 记录中保存选择，再等待进行中的请求结束后切换。手动地址必须已获准；失败不会自动换路。传入 `automatic` 按已保存的顺序自动选择，不扩大通道资格。`connection-hosts` 分别报告保存的选择、切换是否待完成和实际当前线路。探测知道原因时，无法连接的线路带有 `reason`：`timeout`、`refused`、`no-route`、`host-not-found`、`tls`、`offline`、`computer-offline`、`dropped` 或 `host-error`。`test-route` 在 `verified: false` 时返回同样的 `reason`。只影响这个 Client/Host；手机连接详情通过同一 HostClient 行为及手机自己的保存所有者执行。

`order-routes` 按参数顺序保存已配对的地址，未列出的地址按默认顺序排在后面。用 `default` 恢复局域网、Tailscale、Connect 的顺序。固定线路仍优先，直到切回自动。可用 `connection-hosts` 查看保存后的线路列表。

新执行记录与 SavedHost 凭据分开。旧页面不能安全处理新索引格式，会拒绝更改；请重新加载目标浏览器页面，再管理连接或回读结果。回退代码前，先用当前版本处理未解决记录。不能通过删除未知记录恢复旧页面的写入。旧格式引用的操作仍可读取。

通过现有 Client 控制通道执行，与连接对话框复用同一管理适配器。列表只返回 Host 标识、名称及实际线路观察，不返回设备凭据或私钥。`inspect` 使用该浏览器对目标 Host 的配对授权读取设备与可停止线路。`remove` 仅删除此浏览器的本地连接，保留 Host 数据和设备授权（「连接与设备」中的「从此浏览器移除」还会撤销此浏览器自己的授权；要得到相同结果，先运行 `revoke-device`）；`revoke-device` 在目标 Host 撤销指定设备；`stop-route` 只关闭指定目标的局域网监听或私有 Tunnel。停止当前线路或撤销当前设备可能令响应中断，未收到确认不能视为成功，需重新检查。未知 Host、线路、设备、过期请求和未确认写入均拒绝。账号分组不改变连接的登录/退出来源或授予管理权限。

### 模型、用量与活动

```bash
deepseekbot model-catalog
printf '%s' "$PLAN_JSON" | deepseekbot model-plan-set <bot-id> --plan-stdin
deepseekbot model-plan-customize <bot-id> --orchestrator-provider deepseek --orchestrator-model deepseek-reasoner
printf '%s' "$ASSIGNMENTS_JSON" | deepseekbot model-plan-assignments-set <bot-id> --plan-stdin
deepseekbot model-plan-inherit <bot-id>
deepseekbot model-plan-reset <bot-id> --slot main|sub|all
deepseekbot model-preset-update <preset-id> --name Nightly --orchestrator-effort high
deepseekbot model-presets --include-usage
deepseekbot model-preset-sub <preset-id>
deepseekbot model-preset-sub-set <preset-id> --expected-revision <revision> --plan-stdin < sub.json
deepseekbot model-plan-sub <bot-id>
deepseekbot model-plan-sub-set <bot-id> --expected-revision <revision> --plan-stdin < sub.json
deepseekbot model-preset-delete <preset-id> --expected-revision <revision> --confirm
deepseekbot model-groups
deepseekbot model-group <group-id>
printf '%s' '{"members":[{"kind":"model","provider":"opencode-go","model":"deepseek-v4.1-flash"},{"kind":"model","provider":"deepseek","model":"deepseek-v4.1-flash"}]}' | deepseekbot model-group-create --name Flash --members-stdin
deepseekbot model-group-update <group-id> --name Fast [--members-stdin] [--expected-revision <group-revision>]
deepseekbot model-group-delete <group-id> [--expected-revision <group-revision>]
deepseekbot model-plan-customize <bot-id> --orchestrator-group <group-id>
deepseekbot home-model-set --provider <provider-id> --model <model-id> [--orchestrator-effort <effort>] [--expected-revision <default-revision>]
deepseekbot model-preset-apply <bot-id> --preset <preset-id> [--expected-revision <plan-revision>] [--preset-revision <preset-revision>] [--keep-overrides]
deepseekbot overview-usage --period week
deepseekbot overview-memory
deepseekbot activity-overview
deepseekbot channel-activity-today
deepseekbot bot-usage <bot-id> --start 2026-10-01 --end 2026-10-14 [--purpose assignment] [--model <m>] [--provider <p>]
deepseekbot bot-session-usage <bot-id>
deepseekbot bot-activity-history <bot-id> [--before 2026-10-14] [--weeks 26]
deepseekbot group-activity <group-channel>
```

`model-preset-sub` 读取指定预设的副模型配置与版本，包括 `default`。`model-preset-sub-set` 从 stdin 读取一个 `{"choices":[...],"default":...}` 对象，同时替换列表和默认项。API 模型项格式为 `{"kind":"model","provider":"<提供商>","model":"<模型>","allowedEfforts":[""],"defaultEffort":""}`。路由组项格式为 `{"kind":"group","group":"<路由组 ID>"}`。订阅引擎项格式为 `{"kind":"engine","engine":"codex","accountId":"<账号 ID>","model":"<模型>","effort":"high"}`，可附带 `note`。账号、模型或强度留空时，使用订阅引擎的对应默认值。

`default` 通过 `kind` 和模型、路由组或订阅引擎账号模型的标识指向列表中的一项，并采用该项的默认推理强度。`""` 表示 API 提供商默认强度。路由组可省略强度，也可指定组内推理模型共有的强度。传 `{"choices":[],"default":null}` 则跟随主模型。写入要求 `models.configure` 和相应模型或订阅账号授权。迁移后，已有的 Assignment 订阅引擎是默认选项。把该选项保留在新列表中即可继续使用，省略该项则从预设中移除。写入也会关闭旧的开放模式。已应用的 Bot 方案和已有 Assignment 保留其原有选项。

`list_assignment_models` 展示 Bot 获准使用的选项及默认项，订阅引擎选项还会显示账号名称，配额用尽时显示 `restingUntil`。在 `create_assignment` 中省略模型选择会使用默认项。显式选择订阅引擎时，随常规参数传入选项中已有的 `engine`、`account_id` 和 `model`。Host 使用选项保存的推理强度，并拒绝未列出或未授权的选项。单个 API 模型或订阅账号配额用尽时返回 `assignment-choice-resting`，路由组继续按组内顺序切换。

连接在线 Host 时，`model-preset-create` 也支持 `--plan-stdin`。stdin 可以是 `{"assignmentModels":[...]}`，创建预设时保留可选模型、推理强度和备注；也可以是下文的 `{"sub":{...}}` 副模型选项。创建与更新都通过移动端编辑器使用的同一 Host bridge 转发完整策略，不会悄悄缩减为默认模型。

`model-plan-sub` 读取 Bot 自己的模型方案中的副模型选项及版本。 `model-plan-sub-set` 用与 `model-preset-sub-set` 相同的 stdin 格式替换选项及默认项。传入空的 `choices` 和 `default: null` 时，Assignment 跟随 Bot 的 Orchestrator。如果 Bot 继承 Profile 默认方案，需先应用预设或保存 Bot 自己的模型方案。

要同时保存主模型路由与副模型选项，请向 `model-plan-set --plan-stdin` 传入 `{"orchestrator":{...},"sub":{...}}`。也可用 `orchestratorGroupId` 代替 `orchestrator`。对于 `model-preset-create`，用命令行参数指定名称及主模型路由，并通过 `--plan-stdin` 传入 `{"sub":{...}}`。`model-preset-update` 只改副模型选项时，请省略主模型路由参数，这样原有的路由组会保留；只有要设置或替换主模型路由时才加这些参数。传入 `sub` 时请省略旧版 Assignment 字段和参数。

`model-catalog` 列出 Host 能运行的模型和 Profile 默认模型，与模型选择器看到的一致。`model-plan-set` 用 stdin 中的 `{"orchestrator":{...},"assignmentDefault":{...},"assignmentModels":[...]}` 替换 Bot 的整个模型方案；`model-plan-assignments-set` 接受去掉 `orchestrator` 的同一对象，且要求 Bot 已有自己的方案：跟随 Profile 默认模型的 Bot 会返回 `Apply a Model Preset first`，此时先用 `model-plan-set` 或应用一个预设。两者都可以带 `assignmentGroups`、`assignmentDefaultGroupId` 和 `assignmentGroupOptions` 指定路由组，`model-plan-set` 还可以用 `orchestratorGroupId` 代替 `orchestrator`。路由写作 `{"provider","model","reasoningEffort"?}`，Assignment 模型写作 `{"provider","model","allowedEfforts":[...],"defaultEffort","note"?}`。`model-plan-customize` 只修改 Bot 的 Orchestrator，它成为 Bot 自己的主模型，副模型继续跟随预设。`model-plan-inherit` 去掉 Bot 自己的模型，改为跟随 Profile 默认模型。

Bot 实时跟随它的模型预设：只保存预设 id 和自己单独设置的位置（`main`、`sub`）。预设改动后，用它的每个 Bot 从下一轮起使用新模型，包括正在运行和自动运行的会话，不需要重启。`model-plan` 显示 `presetId` 和 `overrides`，即 Bot 通过自己的路由或自己的订阅引擎选择单独设置的位置。`model-plan-reset <bot-id> --slot main|sub|all` 去掉这些设置，让它们重新跟随预设。`model-preset-apply` 把 Bot 换到另一个预设并去掉单独设置；加 `--keep-overrides` 保留它们。`model-plan-customize`、`model-plan-sub-set`、`model-plan-assignments-set` 和 `model-plan-set` 只写它们改动的位置。所跟随的预设被删除后，Bot 跟随默认预设。旧版本复制的方案在 Host 启动时转换：与来源预设相同的位置改为跟随，不同的位置保留为 Bot 自己的设置。`model-preset-update` 修改预设的名称或路由；没有给出的参数保持当前值，但只要给出 `--orchestrator-provider`、`--orchestrator-model` 或 `--orchestrator-effort` 中任意一个，Orchestrator 的路由组就会换成这条单独的路由（只改名称时保留路由组），可选的 `--plan-stdin` `{"assignmentModels":[...]}` 替换它的 Assignment 模型。每条路由都由 Host 按模型目录校验。方案和预设的写入会核对版本：`--expected-revision` 显式指定版本；不指定时命令先读取当前版本，与 `memory-save` 的 `--expected-head` 相同。方案在此期间被改过时，返回 Host 的 `invalid-input`。

### 路由组

**Routing Group（路由组）**是 Host 范围内带名称的有序成员列表。成员可以是 DSH 路由 `{"kind":"model","provider":"<provider>","model":"<id>"}`（可附带 `reasoningEffort`）、嵌套路由组 `{"kind":"group","id":"<id>"}` 或[订阅引擎](#订阅引擎) `{"kind":"engine","engine":"codex"}`（可附带 `model`、`reasoningEffort` 和 `accountId`）。`engine` 接受 `codex` 或 `claude`。`engine models codex|claude` 列出已登录引擎的模型和支持的推理强度。Claude Code 提供解析后的模型 ID 时，使用该 ID。已保存但未指定模型的成员跟随订阅当前的默认模型。

```bash
printf '%s\n' '{"members":[{"kind":"engine","engine":"codex","model":"gpt-5.4","reasoningEffort":"high"},{"kind":"model","provider":"deepseek-official","model":"deepseek-v4-pro"}]}' |
  deepseekbot model-group-create --name "Daily routing" --members-stdin
```

`model-group-create` 和 `model-group-update` 从 `--members-stdin` 读取 `{"members":[...]}`。Host 校验名称和成员是否重复、DSH 模型是否已注册、引擎 ID 是否有效，以及嵌套路由组关系。包含循环或展开后没有任何 DSH 模型的路由组会被拒绝（`routing-group-cycle`、`routing-group-empty-group`）。引擎可以排在首位。展开后的组仍需包含一个 DSH 模型。引擎成员指定推理强度时必须提供模型 ID。Host 根据已登录引擎的模型目录校验新设的强度，拒绝模型不支持的档位。已下架的模型成员仍可编辑。

`model-groups` 列出已保存的成员和当前休息中的 DSH 路由。`model-group <id>` 返回有序的 `group.members` 和展开、去重后的 DSH `routes`。`model-group-delete` 拒绝删除正在使用的组（`routing-group-in-use`）。用 `model-plan-customize <bot> --orchestrator-group <id>` 为 Bot 选择路由组。方案中的 `orchestrator` 保留一条 DSH 路由，`orchestratorGroupId` 记录所选组。重新选择单个路由会清除组。组的写入和预设一样核对 revision。

启用订阅引擎的本地 Host 会在每轮开始时为 Orchestrator 选择混合路由组中第一个未在休息的目标。Host 会检查 DSH 候选路由是否符合所有者的角色权限、凭据是否就绪。订阅引擎沿用订阅登录检查，并使用成员中保存的可选模型 ID。成员明确设置的推理强度优先于组的共享强度。仅当引擎模型支持共享档位时才会使用该档位。模型选择器仅在组内每条路由都获得授权时显示该组。混合路由组仅供本地 Host 所有者使用。Orchestrator 显式设置的 `engine use` 优先，并沿用自身的 `--fallback` 设置。

混合路由组的目标额度用完时，Orchestrator 会在同一个 DSH Session 自动切到下一个就绪的目标，继续处理原请求。继续时会使用 Session 中已记录的工具调用和结果，跳过本次请求已尝试的目标，并拦截对同一 Source Event 已成功发送的重复回复。新引擎线程会收到有长度限制的 Session 上下文。引擎在整个 Host 上休息到自报的重置时间，未报告时间时休息一小时。用 `deepseekbot engine status` 查看引擎的 `quota.limitedUntil`，用 `deepseekbot model-groups` 查看 DSH 路由的休息状态，用 `deepseekbot channel-timeline <channel>` 查看切换通知。只有所有目标都在休息时，Channel 才会显示带 `turnStop.routingGroup` 和 `turnStop.rests` 的额度卡片，休息列表按重置时间排序。首次重置后可发送消息重试，也可在 Bot 方案中指定一个已就绪的路由。

仅包含 DSH 模型的组在额度用完、凭据被拒或限流超过重试等待时，沿用原有的路由回退流程。Channel 用 `modelSwitch: {botSlug, botName, sessionId, from, to, reason, until?}` 记录切换。该系统消息不发送提醒，也不计入未读。

在 `model-preset-create`、`model-preset-update`、`model-plan-set` 和 `model-plan-assignments-set` 上加 `--assignment-models open`，Assignment 可以使用任何模型：Orchestrator 可以在 Bot 所有者角色允许、且提供方已配置 API key 的任何模型上创建 Assignment，Assignment 也可以用这些模型启动 Subagent。Assignment 默认模型仍然必填，没有指定模型时仍用它。`--assignment-models listed` 回到 Assignment 模型列表。`model-plan-assignments-set` 和 `model-preset-update` 不带这个参数时保持原设置；`model-plan-set` 会替换整个方案，不带这个参数时回到列出的模型。此时 `list_assignment_models` 和 `list_bot_subagent_models` 还会返回 `openModels`，列出每个模型的目录名称和推理强度。

`model-plan-assignments-set` 还接受 `"assignmentGroups":["<group-id>",...]` 和可选的 `"assignmentDefaultGroupId"`（必须是其中之一）；传空列表会清除，不传则保持当前的组。每个组里的路由都必须是 Bot 所有者角色允许的模型。之后 `create_assignment` 可以用 `group` 代替 `provider`/`model`；两者都不传时使用默认组。Assignment 从组内第一个未在休息、被允许且凭据就绪的成员开始，并在整个生命周期内保留这个组：该路由用完时，失败的 Turn 结束，Session 切到下一个可用成员，Bot 的 DM 中出现一条 `modelSwitch` 通知，Host 在新的 Turn 中继续工作。之后的混合路由组请求（不指定模型的 `send_assignment_request`）从第一个可用成员开始，包括已结束休息的靠前成员。所有成员都在休息时，`create_assignment` 会被拒绝，并列出每条路由及其重置时间。`list_assignment_models` 在 `assignmentGroups` 中列出 DSH 和订阅引擎成员，并用 `restingUntil` 标出休息中的成员。可通过 `deepseekbot bot-tool <bot> list_assignment_models` 查看。要指定组，在 `deepseekbot bot-tool <bot> create_assignment --args-stdin` 的 JSON 参数中加入 `"group":"<group-id>"`。该 Session 使用选中的混合路由组，而非 Bot 单独配置的 Assignment 引擎。用 `assignment <bot> --session <session-id>`、`session-transcript <bot> --session <session-id>` 和 `channel-timeline <channel>` 查看结果。

DSH Subagent 从已授权组内的第一个可用 DSH 成员启动。`list_bot_subagent_models` 在 `groups` 中列出这些成员，`bot_subagent` 和 `bot_subagent_fork` 接受组 ID。Subagent 在运行期间保留选中的路由。

在线模式下，`home-model-set`、路由组和模型预设的写入、`loadouts` / `loadout-default-set` / `loadout-template-save` / `loadout-template-delete` 以及 `idle-compaction` / `idle-compaction-set` / `compaction-threshold-set` 均由 Host 校验 `models.configure`；`messaging-defaults` / `messaging-defaults-set` 校验 `team.settings`。内置 Admin 默认拥有这两项权限。`host-preferences`、`host-preferences-set` 和 `settings-set botharness-client` 仍只有 Owner 能用。审批员模型命令需要 `approvals.reviewer` 权限，只有 Owner 能授予，内置 Admin 不能拥有。`model-presets --include-usage` 返回使用数量以及调用者可见的 Bot 名称。删除时请提供列表中的预设版本和 `--confirm`。使用该预设的 Bot 改用默认预设，单独设置的位置保留。应用预设仍遵循既有 Bot 管理和模型使用权限。

用 `deepseekbot model-default` 查看置顶的「默认」预设。升级前对旧 Host 运行 `deepseekbot model-default --migration-dry-run`，可预览迁移且不会写入。升级后返回 `already-migrated`。迁移仅执行一次，回退需恢复升级前的 Profile 备份。

用 `home-model-set --provider <id> --model <id>` 或 `home-model-set --group <id>` 修改主模型，已单独设置的副模型继续保留。可用 `--orchestrator-effort` 指定推理级别，`--expected-revision` 使用读到的预设版本。用 `model-preset-update default --assignment-provider <id> --assignment-model <id>` 设置副模型，或用 `model-preset-update default --assignment-follows-main` 恢复继承。删除默认预设返回 `default-preset-pinned`。

`overview-usage`（`--period today|week|month|quarter`，`month` 为近 28 天，`quarter` 为近 84 天，默认 `today`）和 `overview-memory` 返回总览页上每个 Bot 的数据行；把返回的 `nextCursor` 作为 `--after` 传回可以继续读取。`activity-overview` 显示每个 Bot 正在做什么，`channel-activity-today` 显示每个 Channel 今天的消息。`bot-*` 读取命令按 Bot ID 定位，通过它的私聊读取 Profile 面板：`bot-usage` 需要不晚于今天、跨度小于 182 天的 `--start`/`--end`，`bot-session-usage` 按会话和 Assignment 汇总用量，`bot-activity-history` 返回活动日历（`--weeks` 为 1–104）。`group-activity` 接受群组 Channel ID。

`bot-activity-history` 的模型行在混有未报告调用时保留已上报的 `totalTokens` 下界，并标记 `partial: true`；完全未报告时保持 `null`。严格的 `bot-usage` 查询继续保留原来的未知总计语义。

### API key 提供商

Host Owner 或拥有 `modelSources.manage` 权限的 Human 可以查看和管理 API key 提供商。内置管理员角色默认没有此权限。添加时使用列表的总修订号，编辑或移除时使用对应提供商的修订号。发生冲突后重新读取列表。

```bash
deepseekbot model-providers
deepseekbot model-provider-add --template opencode-go --name "OpenCode Go 备用" --key-stdin --expected-revision 0 < /path/to/key
deepseekbot model-provider-edit opencode-go-2 --name "备用" --expected-revision 1
deepseekbot model-provider-edit opencode-go-2 --key-file /path/to/key --expected-revision 2
deepseekbot model-provider-remove opencode-go-2 --expected-revision 3 --confirm
```

使用 `deepseek` 模板配置 DeepSeek。使用 `custom` 模板配置兼容 OpenAI 的服务，并提供 `--endpoint <base-url> --model <id>`。添加或替换 key 时会返回 API key 是否已保存、列出的模型数量以及该路由上的测试回复结果。JSON 最多显示 key 的末四位。由 Host 配置继承或仍被默认模型、路由组、模型预设或 Bot 引用的提供商不能移除。在 Host 上或通过 Tailscale 输入 key。

### 应用连接（Composio）

Host Owner 在 Host 上一次性连接 Gmail、Google Calendar、Drive、Notion、Slack、GitHub 等外部应用，再按 Bot 分配需要的账号。应用连接通过 Owner 自己的 Composio 项目运行，先添加它的 API key。这个 key 需要对 Session management、Session tool execution、Connected accounts 和 Auth configs 有写权限；只读 key 能列出账号，但无法生成登录链接。如果同一个 Bot 对同一应用既有只读账号又有读写账号，该应用对这个 Bot 按只读处理。key 只存放在 Host 的凭据存储里，Bot 永远看不到。

```bash
deepseekbot connector-key-set --key-stdin < /path/to/composio-key
deepseekbot connector-search crm
deepseekbot connector-connect gmail --label "Work Gmail"
deepseekbot connector-refresh
deepseekbot connector-reconnect <account-id>
deepseekbot connector list
deepseekbot connector-grant <bot-id> <account-id> --access read
deepseekbot bot-connectors <bot-id>
deepseekbot connector catalog --bot <slug> [--search <query>]
deepseekbot connector grant <bot-id> <account-id> --explain
deepseekbot connector request-decide <channel-id> <message-id> --choice once|persistent|deny
deepseekbot connector revoke <bot-id> <account-id>
deepseekbot connector-remove <account-id> --confirm
deepseekbot connector-key-clear --confirm
```

`bot-connectors <bot-id>` 在 `connectors` 中返回 Bot 的长期授权，在 `once` 中返回尚未用掉的一次性授权（`accountId`、`access`）；`connector revoke` 会同时撤销两者。`connector list` 和 `connector revoke` 分别是 `connectors` 和 `connector-grant … --access none` 的别名。`connector request-decide` 回应 Bot 的 `connector_request` 卡片：`persistent` 为这个 Bot 开启该账号，`once` 只允许该 Session 调用一次，`deny` 拒绝。没有合适账号时，Bot 用 `service` 代替 `account_id` 发起请求；卡片会引导到设置 › 应用连接，之后的选择会使用该服务唯一的已连接账号。

授权请求来自群聊或外部 IM 时，使用 Host Owner 与 Bot 私聊中卡片的 Channel ID 和消息 ID。用 `channel-messages <channel-id>` 读取卡片时，可以看到 Host 记录的来源，中英文标签在 `connectorRequestOriginLabels` 和 `connectorSenderLabels` 中。`connectorRequestOrigin.sender.kind`（`owner`、`member`、`outside`、`bot`、`several` 或 `unknown`）说明最新消息的发件人类别，或说明本轮消息有多个作者，不说明是谁提出了请求。每个授权请求都有 `connectorCaveatLabels`，说明 Bot 也可能是在处理其他人更早的消息。分诊、暂缓返回和迟到回答的轮次没有 `sender`。显示名由本人设置，不能证明身份。群聊中发起的 Composio 和 Google 写操作审批仍留在原群聊。

当前轮次的事件都来自同一个群聊或外部会话线程时，Host 会在那里发送不含账号详情的简短状态消息。同一会话可以包含多条消息。分诊、暂缓返回和迟到回答的轮次不发送状态消息。成员自己与 Bot 的私聊不会收到状态消息。Host Owner 转移、Host 重启或请求等待满 24 小时后，待审批请求会结束，不发送结束通知。其他调用者尝试更改授权或处理请求时，Connector 服务返回 `permission-required`。成员的 CLI 连接在命令到达 Connector 服务之前拦截时，返回 `remote-access/denied`。

`connector-search [关键词]` 列出可以连接的应用：先列出匹配的常用应用，再列出 Composio 支持的所有匹配应用（约 2000 个），返回的 `next` 可作为 `--cursor` 取下一页。中文关键词只匹配常用应用；英文词（如 `crm`、`email`）会搜索整个 Composio。没有 key 时只返回常用应用。Bot 的 `connector_catalog` 用的是同一个搜索。`connector-reconnect <account-id>` 用于重新登录已过期或失败的账号：断开旧的 Composio 账号、输出新的登录链接，并保留该账号已有的 Bot 授权。`connector-connect` 会输出登录链接；打开并登录该服务后，运行 `connector-refresh` 直到账号变为 `active`。`read` 只允许 Bot 查询；`write` 还允许发送、创建和修改。Bot 通过 `mcp__composio__` 工具使用已分配的账号，只读授权会拒绝任何不是已知读取的工具。已知读取是为 20 个常用应用审阅过的清单。会接收或返回凭据、或者用途就是给出免登录链接的工具不算。其他 Composio 工具都算写入，需要 `write` 权限和审批。`featured: false` 的应用没有审阅过的读取，`read` 在那里什么都不能运行。Bot 也可以调用 `connector_catalog` 查看自己能用什么，并用 `connector_request` 在审批卡片上向 Owner 申请账号。

### 应用连接（使用自己的 OAuth 客户端接入 Google Workspace）

以 Host Owner 身份运行。先在 Google Cloud 中启用 Gmail API、Google Calendar API 和 People API，再创建类型为 **Web application** 的 OAuth 客户端。将 `connector setup google` 返回的完整 `redirectUri` 加入授权重定向 URI。在运行 DeepSeekBot 的 Host 上用浏览器打开登录链接。

```bash
deepseekbot connector setup google
deepseekbot connector add google --client-id <client-id> --client-secret-stdin < google-client-secret.txt
deepseekbot connector login google --account Work
deepseekbot connectors
deepseekbot connector-grant <bot-id> <account-id> --access read
```

登录命令会输出授权链接。用要连接的 Google 账号登录。要连接第二个账号，请使用不同的标签。用已有标签重新登录时，系统会保留原账号及其 Bot 授权。

新账号只申请读取权限。要创建草稿、发送邮件或创建日历事件，先给 Bot 分配 `write` 权限，再运行 `connector-reconnect <account-id>`，在 Google 页面同意新增权限。每次写入都需要工具审批。同一账号的其他 Bot 仍按各自的授权读取邮件、主日历和联系人。

Host 将客户端密钥和刷新令牌保存在 DSH 凭据中。Google 访问令牌约一小时后失效。设置 OAuth 客户端并登录后，Host 才能离线刷新。外部应用处于 **Testing** 时，刷新令牌七天后失效。发布为 **In production** 后，未验证的应用会显示提示，最多允许 100 位用户。Google Workspace 组织可以选择 **Internal**，供组织内的用户使用。[Google OAuth 设置与限制](https://developers.google.com/identity/protocols/oauth2/web-server)

```bash
printf '%s\n' '{"query":"in:inbox"}' | deepseekbot bot-tool <bot-id> google_gmail_search --args-stdin
```

还可以直接调用 `google_gmail_read`、`google_gmail_draft`、`google_gmail_send`、`google_calendar_list_events`、`google_calendar_create_event` 和 `google_contacts_search`。多个已授权账号可以调用同一工具时，在参数中传入 `account` 标签。写入结果中断时，先确认邮件或事件的状态，再决定是否重试。

### 应用连接（远程 MCP）

很多服务提供用账号登录即可连接的远程 MCP 服务器，不需要 Composio key。常用服务器包括 PostHog、Notion、Linear、Sentry、Atlassian、Stripe、HubSpot、Vercel、Supabase、Figma 和 Canva，`connector-mcp-search` 还会搜索公开的 [MCP Registry](https://registry.modelcontextprotocol.io)。Host 通过 OAuth 发现找到服务器的登录方式，把自己注册为客户端，并用 PKCE 打开登录页；登录后页面回到 Host，账号变为 `active`。Host 有公网 https 地址（Tobs Connect、Tailscale HTTPS 地址，或你自己提供的 https 地址）时，登录会回到该地址上的 `/botharness-device/connectors/oauth/callback`，所以可以在手机或任何设备上打开登录链接；没有时回到本机的 `/botharness/connectors/oauth/callback`。登录链接 60 分钟内有效。token 只存放在 Host 的凭据存储里，Host 会在过期前自动续期；续期失败时账号显示为已过期，用 `connector-reconnect` 重新登录。不需要登录的服务器会立即可用。

```bash
deepseekbot connector-mcp-search posthog
deepseekbot connector-connect mcp_posthog --label "Team PostHog"
deepseekbot connector-mcp-add https://mcp.example.com/mcp --name Example --label Work
deepseekbot connector-mcp-finish "http://127.0.0.1:7777/botharness/connectors/oauth/callback?code=…&state=…"
```

`connector-connect` 使用搜索结果里的 `service`，`connector-mcp-add` 接受任意 https 地址。服务器需要登录时，两者都会输出登录链接。如果登录用的浏览器访问不到 Host，复制登录页最后打开的地址，交给 `connector-mcp-finish`。Host 会申请服务器提供的全部 scope，允许哪些由你在服务自己的授权页上选。授权完成后，Host 记录服务器实际给出的权限：给出的 scope 全是读取类（例如 `insight:read`；`openid`、`profile`、`email`、`offline_access` 和 `introspection` 不计）时显示为只读，否则显示为读写。要修改，用 `connector-reconnect` 重新登录。分配到这个账号的 Bot 能看到它全部的 `mcp__app_<service>__` 工具，能做什么由服务器执行；Host 不按读写过滤 MCP 工具，所以 `connector-grant` 的 `--access` 对 MCP 账号只表示 Bot 能不能使用它。Host 开始记录授权权限之前连接的账号仍按每个 Bot 的授权处理：`read` 授权会拒绝它的工具，直到 Owner 重新登录。

### 市场、版本更新、使用统计、Git 与配对审核

客户端市场默认按最多 Star 排序，并在当前浏览器记住选择。`--sort stars` 依次按 Star、最后更新、创建时间、仓库 ID 降序排列，翻页保持同一顺序。CLI 不读取浏览器偏好。

`marketplace-list` 返回的每一页都带 `search`：有条目时为 `matches`，市场已应答但没有条目时为 `no-matches`。市场无法搜索时（离线、网络失败、超时、市场出错或未配置），命令以非零状态退出并返回 `marketplace-unavailable`，不输出 `bots` 或 `search`；市场自身的编码拒绝（如 `rate-limited`）也以非零状态退出。搜索失败绝不是空结果。Tob 无需审批卡即可运行 `marketplace-list`，在自定义 Bot 方案旁给出实时候选（[Tob 决策](decisions/tob.md#tob-creation-candidates)）。

`marketplace-sections` 返回市场面板的热门、新上架和上升最快三行，来自 Worker 最近一次每日快照，格式为 `{ sections: [{ section, day, entries: [{ bot, score }] }] }`。热门的 `score` 是近 7 天安装数，新上架为 0，上升最快是 7 天增长数；首次快照之前 `day` 为 `null`。

`marketplace-digest` 返回最近一篇每日精选（市场面板顶部的文章），或 `--day` 指定日期的那篇，格式为 `{ digest: { day, lang, title, lede, sections: [{ heading, body, bot }] } }`；条目之后被隐藏时 `bot` 为 `null`。没有精选时返回 `digest-not-found`。`marketplace-digests` 按日期从新到旧列出往期精选：`{ digests: [{ day, lang, title, lede, picks: [{ id, displayName, banner, avatar }] }] }`；`picks` 是文章中仍在上架的最多四个精选 Bot，按文章顺序排列，stderr 每篇一行，列出日期、标题和精选 Bot 名称。两者都优先用 `--lang`，某天只有另一种语言时返回那种语言。

这些命令调用的 Host 方法与市场页面、更新卡片、使用统计提示、Git 提示和 IM 配对面板相同：

```bash
deepseekbot marketplace-list [--query <关键词>] [--topic <主题>] [--sort updated|created|stars] [--lang zh|en] [--cursor <next-cursor>] [--include-uploads]
deepseekbot marketplace-topics
deepseekbot marketplace-sections [--lang zh|en]
deepseekbot marketplace-digest [--day YYYY-MM-DD] [--lang zh|en]
deepseekbot marketplace-digests [--lang zh|en]
deepseekbot marketplace-detail <owner/repo> [--lang zh|en]
deepseekbot marketplace-file <listing-id> <path>
deepseekbot marketplace-submit https://github.com/<owner>/<repo>
deepseekbot marketplace-report <owner/repo> [--reason <说明>]
deepseekbot marketplace-account
deepseekbot marketplace-author --name <显示名> [--accept-terms]
deepseekbot marketplace-author-avatar (--file <图片> | --clear)
deepseekbot marketplace-avatar-list [--query <关键词>] [--tag <标签>] [--sort hot|new|rising | --cursor <游标>]
deepseekbot marketplace-avatar-tags
deepseekbot marketplace-avatar-mine
deepseekbot marketplace-avatar-edit <条目 ID> [--name <名称>] [--description <简介>] [--avatar-tag <标签> ...]
deepseekbot marketplace-avatar-delete <条目 ID> --confirm
deepseekbot marketplace-avatar-detail <条目 ID>
deepseekbot marketplace-avatar-report <条目 ID> [--reason <说明>]
deepseekbot marketplace-avatar-apply <条目 ID> --bot <Bot> [--operation-key <请求键>]
deepseekbot marketplace-avatar-apply-candidates
deepseekbot marketplace-avatar-publish (--file <图片> | --from-bot <Bot>) --name <名称> [--description <简介>] [--avatar-tag <标签> ...] [--operation-key <请求键>] --confirm
deepseekbot marketplace-upload-plan <bot-id>
deepseekbot marketplace-upload <bot-id> --name <名称> [--description <简介>] [--role <标签> ...] [--replaces <listing-id>] --confirm [--timeout <秒>]
deepseekbot marketplace-mine [--lang zh|en]
deepseekbot marketplace-delete <listing-id> --confirm
deepseekbot marketplace-install <listing-id> [--lang zh|en]
deepseekbot marketplace-install <listing-id> --review <review-id> --confirm [--operation-key <key>]
deepseekbot share-draft-start <bot-id>
deepseekbot share-draft-show <bot-id>
deepseekbot share-draft-file <bot-id> --path <文件路径>
deepseekbot share-draft-decide <bot-id> --path <文件路径> (--keep | --drop | --rewrite-stdin)
deepseekbot share-draft-finish <bot-id>
deepseekbot share-draft-export <bot-id>
deepseekbot share-draft-discard <bot-id>
deepseekbot release-check [--force]
deepseekbot release-install <version> --confirm
deepseekbot release-restart --confirm
deepseekbot plugin-check [--force]
deepseekbot plugin-install <package> <version> --confirm
deepseekbot plugin-restart --confirm
deepseekbot update-status
deepseekbot update-cancel
deepseekbot telemetry-status
deepseekbot telemetry-set --enabled | --disabled
deepseekbot git-status
deepseekbot git-install
deepseekbot pairing-list <bot-id>
deepseekbot pairing-review <bot-id> <pairing-id> --decision approve --role <role-id>
deepseekbot pairing-review <bot-id> <pairing-id> --decision approve --capability approve [--capability answer ...] [--delegable]
deepseekbot pairing-review <bot-id> <pairing-id> --decision reject
deepseekbot pairing-review <bot-id> <pairing-id> --decision revoke --confirm
```

`release-check --force` 会绕过 Host 的检查缓存。`available` 包含运行中 DSH 的兼容判断；若最新版不兼容，还会返回 `blockedLatest`。`blocked` 会说明不满足的版本要求或运行时／元数据未知原因。检查覆盖准确的 Bundle、产品组件及固定版本 IM Provider，复用运行中 DSH 的兼容评估器。安装前会再次校验，最终仍由原生 Plugin Manager 决定是否允许安装；离线或检查失败不会显示为“已是最新版”。

`release-info` 包含可选的 Host 所有 `identity`：带源码 revision／dirty 的 `development`、带版本的 `release`，或带元数据／组合原因的 `unknown`。旧 Host 缺少该字段，不代表发布身份已经核实。源码内部版本占位仍为 `0.0.0`，关于页面显示源码身份。`release-check` 可返回 `unknown`，此时安装／重启以 `release-identity-invalid` 拒绝。已安装／待生效版本与运行版本分开，直到新 Host 返回精确目标版本。

`plugin-check`、`plugin-install` 和 `plugin-restart` 对应 **Bot 设置 → 插件** 页面，覆盖除 `deepseekbot` 以外已安装的 `@botharness/*` 插件 Bundle，例如 `@botharness/vrm-companion`。`plugin-check` 返回 `installable`、`restartable`，以及每个插件一条记录，`status` 为 `current`、`available`、`blocked`、`restart-required`、`development` 或 `unavailable`；`--force` 绕过六小时的检查缓存。兼容判断复用运行中 DSH 的评估器，读取该插件在 registry 上的清单。`plugin-install <package> <version> --confirm` 会再次检查兼容性，通过原生 Plugin Manager 安装；Manager 拒绝覆盖已安装的包名时，改用 registry 的安装包地址。返回 `applied: true` 表示 Host 已经加载新版本，只需刷新页面；否则用 `plugin-restart --confirm` 重启 Host，让所有待生效的插件更新生效。失败时以非零退出，错误码为 `plugin-<原因>`，例如 `plugin-incompatible`、`plugin-unknown-plugin` 或 `plugin-not-pending`。

`update-status` 和 `update-cancel` 对应更新提醒、**Bot 设置 → 关于** 和 **Bot 设置 → 插件** 共用的更新进度面板（[ADR-0311](decisions/release.md#adr-0311)）。每一次 `release-install` 和 `plugin-install`，无论来自哪个界面还是 Tob，都是 Host 记录的一次**更新运行**。`update-status` 返回 `{ run }`：正在进行的更新，否则是最近一次（还没有时为 `null`），包含 `id`、`kind`（`release` 或 `plugin`）、`name`、`version`、`phase`（`checking`、`installing`、`cancelling`、`applying`、`installed`、`failed` 或 `cancelled`）、`attempt`（正在访问的 registry）、`commands`（原生 Plugin Manager 启动的每次 pnpm 运行：`command`、`output` 末尾、`truncated` 和 `exitCode`）、`cancellable`，结束后还有 `installed.applied` 或 `failure`（`reason`、`diagnostic`、`logPath`）。`update-cancel` 终止正在进行的更新：pnpm 启动前直接以 `cancelled` 结束；pnpm 运行中则请 Plugin Manager 停止，并等到 profile 文件恢复原样。没有可终止的更新时以 `update-not-running` 非零退出；新版本已开始应用时为 `update-too-late`；DSH 不支持终止安装时为 `update-unsupported`。被终止的安装以 `release-cancelled` 或 `plugin-cancelled` 退出。

`--lang zh|en` 按该语言读取列表，与市场页面按界面语言读取一致：名称和简介依次取作者 `bot.json` 里 `i18n` 的翻译、本来就是该语言的简介、市场生成的摘要（`descriptionGenerated: true`）；`marketplace-detail` 返回仓库里该语言的 README，并在 `readmeLanguage` 里注明，没有就返回 `README.md`：`zh` 依次取 `README.zh-CN.md`、`README.zh.md`，再取 `README_CN.md`、`README-zh.md` 等其他写法；`en` 取 `README.en.md`。`marketplace-submit` 和 `marketplace-report` 会像网页一样先完成 Host 下发的工作量证明，因此可能需要几秒；市场本身的拒绝（`repository-missing-topic`、`rate-limited` 等）作为错误码返回。举报说明最多 500 个字符。`release-check` 返回更新状态（`current`、`available`、`restart-required`、`development`、`unknown` 或 `unavailable`）。`release-install` 和 `release-restart` 必须带 `--confirm`；安装或重启失败时以非零退出，错误码为 `release-<原因>`，例如 `release-network` 或 `release-not-pending`。重启会中断所有正在运行的 Bot 回合，只在自己负责的 Host 上执行。`pairing-list` 列出 Bot 的配对请求、角色、被屏蔽的发送者（`blocked`）和被屏蔽的会话（`blockedConversations`）；用 `sender-access` 的 `block-sender` 屏蔽、`unblock-sender` 取消屏蔽，屏蔽后此人在该 IM 应用所有会话里的消息都不会进入收件箱，也不会唤醒 Bot；`block-conversation` 和 `unblock-conversation` 对一个群、频道或私聊做同样的事。主人的 IM 账号（已批准的管理配对或审批路由）不能被屏蔽（`sender-block-owner`），在被屏蔽的会话里发的消息也照常送达 Bot。Bot 用 `bridge_source_block` 工具做同样的事，每次屏蔽或取消屏蔽都先请人类批准；`pairing-review` 自行读取当前版本号，期间被改动过的请求会被拒绝而不是被覆盖。对话类请求用一个 `--role` 批准，管理类请求用 `--capability` 批准。管理类批准加上 `--delegable`，此人还能在 IM 里把这些权限授予别人，例如用 `/授予 @某人 批准`，或在批准配对申请时分配带这些权限的角色。

**上传的 Bot**（[ADR-0267](decisions/marketplace.md#adr-0267)）和 GitHub 仓库在同一个目录里。`marketplace-list --include-uploads` 会把它们加进来；每个条目带 `source`（`github` 或 `upload`），上传的条目还带 `author`（`name`、区分同名作者且永不改变的作者 `id`，以及头像图片地址 `avatar` 或 `null`）。上传的 Bot 的 `marketplace-detail` 还返回 `files`（`path`、`size`、`kind`：`text`、`script` 或 `image`）和 `fileSummary`：`count`、`size` 和 `types`，即每种类型（`markdown`、`text`、`data`、`script`、`image`）的文件数和字节数，按大小从大到小。`marketplace-file <listing-id> <path>` 以 `file`（`path`、`size`、`type`、`text`）读取一个文本文件：Markdown 像 README 一样经过整理和清洗，相对链接指向这个 Bot 的文件；脚本和其他文本原样返回，从不当作 Markdown 整理。图片被拒绝，错误码 `file-not-text`；不在列表里的路径返回 `file-not-found`。上传要求这个 Host 已登录 Tobs Connect（设置 → 设备）；`marketplace-account` 返回 `signedIn` 和 `author`，即已登录账户的**账户资料**（`name`、`id`、`avatar`、`termsAcceptedAt`），在 `marketplace-author --name <名称>` 创建资料之前为 `null`；之后再调用会改名，它的条目也随之更新。第一次上传还需要用 `--accept-terms` 接受一次条款（之前返回 `author-required`）。`marketplace-author-avatar --file <图片>` 用不超过 1 MB 的 PNG、JPEG 或 WebP 设置资料头像（`avatar-type-refused`、`avatar-too-large`），头像公开提供，并显示在作者的条目上；`--clear` 移除头像。`marketplace-upload-plan` 列出上传会包含的文件和跳过的文件（二进制和压缩包为 `file-type-refused`，超过 5 MB 为 `file-too-large`）。`marketplace-upload` 用给定的名称、简介和标签发布 Bot 已就绪的分享草稿（不含 Git 历史），必须带 `--confirm`：文件会公开。Bot 在自己的 Shell 里运行它时总会弹出给人类的批准卡片，即使开了完全访问。拒绝带错误码：`sign-in-required`、`author-required`、`too-many-files`（超过 2,000 个）、`too-large`（超过 50 MB）、`bot-limit`（每个账号 20 个）、`nothing-to-upload`、`share-draft-required`（还没有草稿）、`share-draft-not-ready`（还有文件没有结论）。`marketplace-install` 对两种条目都分两步。先运行 `marketplace-install <listing-id>`：暂存文件（上传的 Bot 的文件，或按目录索引到的提交克隆的 GitHub 仓库，没有索引提交时返回 `listing-not-installable`），由 Tob 用 Tob 的模型检查，输出 `reviewId`、`review` 和 `installed: false`，不会创建任何东西。`review.status` 为 `reviewed` 时带 `findings`（`kind`：`prompt-injection`、`exfiltration` 或 `script`，`path`，可选的 `note`）、`files`、`read`，有文本太长没读完时 `partial` 为 true；Tob 没能检查时为 `unavailable`，带 `reason`（`no-model`、`model-unavailable`、`llm-unavailable`、`timeout`、`model-error`、`unparseable`）。脚本文件无论如何都会列出。`--lang` 决定说明的语言。然后运行 `marketplace-install <listing-id> --review <review-id> --confirm`，把刚才暂存的这些文件（或这个提交）安装成全新的 Bot，用条目的名称、简介和标签，只有一次初始提交，返回新的 `bot`、它的 `channelId`、`listing` 和 `installed: true`。检查结果保留 30 分钟（过期为 `review-expired`，换了条目为 `review-mismatch`）；用同一个 `--operation-key` 重试会返回那个 Bot，不会装两次。Bot 建好之后，Host 发送一次**安装回执**，用一个只给市场用的随机 Host 标识（Host 数据目录里的 `marketplace-host.json`，从不使用遥测安装 ID）；每个 Host 对每个条目只计一次，安装失败不发送；`marketplace-list` 和 `marketplace-detail` 的每个条目都带 `installs`。

任何人都可以浏览市场头像。用 `--query` 搜索名称、简介和标签，或用 `--tag` 按完整标签筛选，忽略大小写。`marketplace-avatar-tags` 列出标签和各自的公开头像数量。读取下一页时保留原有的搜索和筛选条件，并把返回的 `nextCursor` 传给 `--cursor`。

`--sort hot|new|rising` 从最近一次每日快照读取头像榜单。热门按近七天的应用次数排序，新上架按近七天的首次上架时间排序，上升最快按近七天相对前七天的应用次数增量排序，且近七天至少应用三次。关键词和标签筛选仍然有效。每个榜单最多返回 20 条，无需翻页。

只有 Host 所有者可以用已登录并接受上传条款的 Connect 账户发布。`--file` 和 `--from-bot` 二选一。图片必须是 256–512 像素见方、不超过 128 KiB、无元数据的静态 PNG、JPEG 或 WebP。`--from-bot` 读取此 Host 上任意 Bot 保存的头像图片，包括 Avatar Appearance 的静态 PNG。只有 Blobatar 的 Bot 会返回 `no-stored-avatar`。如果返回 `unprocessed-image`，请在 Web 客户端裁剪并发布。重试发布时请沿用同一个 `--operation-key`。

Host 所有者可以用 `marketplace-avatar-mine` 查看已登录的 Connect 作者发布的头像及其应用次数。编辑时至少填写一项，省略的字段保持原值。用空的 `--description=` 或 `--avatar-tag=` 清空对应字段。加上 `--confirm` 删除条目、图片和应用统计，已应用头像的 Bot 会保留自己的副本。

列出当前 Host 上有权更换头像的 Bot，再用 `marketplace-avatar-apply <条目 ID> --bot <Bot>` 应用。Host 会保存图片副本。使用同一个 `--operation-key` 可重试当前 Host 进程最近处理的应用。

上传和推送到 GitHub 读的都是**分享草稿**，源 Memory 不会被改动。`share-draft-start` 把 Bot 可分享的记忆文件（和 `marketplace-upload-plan` 会包含的一样）复制到 Host 自己的数据目录，并替换之前的草稿。`share-draft-show` 返回草稿的 `state`（`reviewing` 或 `ready`）、计数 `summary`，以及每个文件的 `path`、`kind`、`size`、`status`（`pending`、`kept`、`rewritten` 或 `dropped`）和模式扫描发现的 `flags`（`secret`、`private-key`、`url-credential`、`email`、`phone`）。`share-draft-file --path` 返回一个文本文件在草稿里的当前内容。`share-draft-decide` 记录一个结论：`--keep`、`--drop`（删除草稿里的副本）或 `--rewrite-stdin`（完整的新内容，最多 5 MB）。任何结论都会让已就绪的草稿回到 `reviewing`。`share-draft-finish` 在没有 `pending` 文件时把草稿标为 `ready`（`share-draft-pending` 会给出第一个未决文件）。`share-draft-export` 把已就绪的草稿复制到 Tob 工作区里一个不带 `.git` 的新文件夹并返回 `path`，用于推送到 GitHub。`share-draft-discard` 删除草稿。Tob 的受限 CLI 只有 `share-draft-show`、`share-draft-file`、`share-draft-decide` 和 `share-draft-finish`，而且只能处理人类已开始的草稿；开始、导出和删除草稿由人类操作。

`marketplace-avatar-report` 和举报 Bot 使用相同的工作量证明。举报说明选填，最多 500 个字符。

平台管理员可用 `marketplace-blocklist <block|restore> <bot|avatar> <ID 或 URL>`，并将 `MARKETPLACE_ADMIN_TOKEN` 设为 Worker 的管理员令牌。命令默认直连 `https://market.botharness.ai`，可用 `MARKETPLACE_ADMIN_URL` 指定其他 Worker。Bot 可传 GitHub 仓库 URL，头像用条目 ID。恢复头像会清空举报并保留应用次数，Host 上已应用的副本会继续保留。

`marketplace-mine` 按时间从新到旧列出已登录作者自己上传的 Bot，每项为 `{ bot, files, bytes, blocked }`；`blocked` 的条目别人看不到，但仍可更新或删除。`marketplace-upload --replaces <listing-id>` 用这个 Bot 当前的记忆文件整体替换其中一个：没有版本，条目 id 不变，新文件全部存好后才对外可见，随后删除旧文件。每小时最多替换 10 次（`replace-limit`）；替换不占 20 个 Bot 的名额。`marketplace-delete` 删除条目、文件和计数，必须带 `--confirm`；和 `marketplace-upload` 一样，Bot 在自己的 Shell 里运行它时总会弹出给人类的批准卡片。已安装的副本永远不会被改动：本 Host 装过的条目在 `marketplace-list` 和 `marketplace-detail` 里带 `installed`（`bots` 为装出来的 Bot id，作者在安装之后替换过文件时 `authorUpdated` 为 true）。注销 Connect 账号会一并删除它上传的所有 Bot 和作者信息。

### 清除全部 BotHarness 数据

```bash
deepseekbot data-reset-preview
printf '%s' '{"token":"<preview.token>"}' | deepseekbot data-reset-confirm --confirmation-stdin --confirm
```

这是**设置 → 数据与存储 → 清除全部 BotHarness 数据**的 CLI 形式。`data-reset-preview` 列出清除会删除的全部内容：`targets` 给出每个存在的文件夹及其大小和文件数（`data` 是 `$DSH_HOME/botharness`，含数据库、Bot、默认位置的记忆、附件、频道文件和工作区；`im-settings` 是 `$DSH_HOME/integrations` 下内置 IM Provider 的各个文件夹；`local-tools` 是 `~/.botharness`，例如电脑操控驱动）。`kept` 列出会保留的内容：DSH 自己的 `$DSH_HOME/.credentials.yaml`、Human 为 Bot 选择的每个记忆文件夹（即使位于要删除的文件夹内也保留），以及 `BotHarness Exports` 文件夹。token 十分钟内有效，且只对应这一次的范围；新建了 Bot、移动了记忆文件夹或 token 过期时会以 `data-reset-preview-stale` 拒绝，请重新预览。

`data-reset-confirm` 需要 `--confirmation-stdin --confirm`。它会让 BotHarness 停止写入，在 `$DSH_HOME/botharness-reset.json` 记录本次清除，并返回 `{reset:{status:"restarting"}}`：旧 Host 退出时、重新启动之前删除这些文件夹。Host 不能自动重启时返回 `restart-required`；Bot 保持停止，删除会在下一次 Host 启动时完成，插件重新安装后也一样。DSH 会话、DSH 设置和其他插件保持不变。只有 Host owner 能执行，它不是 Bot 工具。

### 存储空间

```bash
deepseekbot storage-usage
deepseekbot storage-cleanup-preview --older-than-days 90 [--chat <channel-id> …] [--media image|video|audio|file …] \
  | deepseekbot storage-cleanup-confirm --confirmation-stdin --confirm
```

远端存储的每次读取、预览和确认都要明确指定所属 Host 的 `--host` 和私密 `--token-file`。预览只用于该 Host；切换 Host 后重新预览。确认响应丢失或超时后，先从同一 Host 运行 `storage-usage` 并核对受影响频道，再创建新预览，不要重发旧确认。Environment 设置界面同样在切换目标或失去访问时丢弃当前预览；清理结果不确定时先重新读取原 Host，读取失败后必须重新加载成功才可再次预览。断开关系不会删除已有数据。这些使用 Host 授权 Cookie 的 CLI 命令不会冒用浏览器已登记的 Client。

这是**设置 → 数据与存储 → 存储空间**的 CLI 形式。`storage-usage` 返回 `totalBytes`、`parts`（`media` 是附件文件夹，`messages` 是运行数据库，`memory` 是全部 Bot 的 Memory 文件夹，`other` 是 `$DSH_HOME/botharness` 中其余内容），以及按媒体大小从大到小排列的 `chats`，其中包含每个聊天的 `messages`、`oldestAt`、`mediaBytes` 和按类型的 `media` 统计。

`storage-cleanup-preview` 需要且只能传 `--before <ISO 时间>` 或 `--older-than-days <天数>` 之一，可重复传 `--chat`（默认全部聊天）和 `--media`（默认四种类型）。它返回将清理的文件数与字节数、`freedBytes`（没有其他地方再引用的文件）、按聊天和类型的统计、`kept` 计数（`bot-working`、`delivery-pending`、`memory`、`migration`），以及十分钟有效的 `token` 和规范化后的 `scope`。把这段 JSON 通过管道交给 `storage-cleanup-confirm --confirmation-stdin --confirm`；范围有变化或 token 过期时返回 `storage-preview-stale`，请重新预览。

清理会保留每条消息及其文字：每个被清理的附件会变成一条 `clearedAttachments` 记录（名称、类型、大小、时间），没有其他引用时删除其文件。来自 IM 应用的媒体和 Bot 的 Memory 不受影响。之前做的 Profile Backup 仍包含这些文件。

```bash
deepseekbot storage-messages-cleanup-preview --older-than-days 365 [--chat <channel-id> …] \
  | deepseekbot storage-messages-cleanup-confirm --confirmation-stdin --confirm
```

`storage-messages-cleanup-preview` 删除的是整条消息：参数同样是 `--before` / `--older-than-days` 和 `--chat`，但不接受 `--media`。它返回 `messages`、`bytes`（这些消息的文字）、随消息一起删除的 `files`、每个聊天的条数 `chats`、`kept` 计数（`bot-working`、`delivery-pending`，以及消息同时出现在没选的聊天里时的 `shared`）、`memoryReferences`（提到这些消息的 Bot 记忆，记忆不会改动）、超过 2,000 条时的 `more`（完成后再清理一次），以及十分钟有效的 `token`。`storage-messages-cleanup-confirm` 通过 Content Purge 执行：每条消息保留位置，变成没有文字和文件的占位；从它开始的 Bot 工作会停止；没有其他引用的文件会被删除。它返回 `messages` 和数据库压缩后测得的 `freedBytes`。范围有变化或 token 过期时返回 `storage-preview-stale`。

## IM 应用授权

复用上文的在线 Host 认证。`im-apps` 查询兼容的飞书／微信授权流程，不暴露账号凭据。隔离开发启动器可用 `--im-provider` 安装已资格验证的 Provider。

```bash
deepseekbot im-apps
deepseekbot im-authorize weixin
deepseekbot pairing-status <attempt-id>
deepseekbot pairing-status <attempt-id> --wait --timeout 120
deepseekbot im-authorize feishu
deepseekbot im-credentials <attempt-id> --credentials-stdin < /private/app-credentials.json
deepseekbot im-verify <attempt-id> --verification-stdin < /private/phone-code.txt
deepseekbot im-cancel <attempt-id>
```

飞书凭据 stdin 是只含 `appId`、`appSecret`、`domain` 的 JSON；domain 为 `feishu` 或 `lark`，appId 以 `cli_` 开头。输入文件须保持私有，也可从密码管理器直接送入 stdin。微信返回非敏感的 `authorization.qrDataUrl` PNG 和 `next` 提示：展示该 data URL，用手机扫码确认，再查询原 `attemptId`。状态为 `needs_verification` 时，将手机收到的 4–8 位验证码送入 stdin。凭据及验证码均不得放在命令参数或聊天记录中。

Provider 拥有授权 attempt 与原生账号。attempt 最长十分钟，Host 重启也会丢失；Provider 二维码可能更早失效，以返回状态和 expiresAt 为准。`--wait` 遇到 `ready`、`credentials` 或 `needs_verification` 即返回；报 `authorization-timeout` 后应继续查同一 attempt。完成输出含原生账号引用、指纹和实际连接状态。`setup-expired` 需要新 attempt；终态返回 `authorization-expired`、`authorization-failed` 或 `authorization-cancelled`。取消确认不会撤销已授权的原生账号。启动失败却没有 attempt ID 时，结果未知；先检查 Provider 状态再重试。

IM 应用授权不选择 PersonaBot，也不创建会话 Grant。`pairing-status` 查询这个 Provider attempt；`pairings <bot-id>` 列出 Bot 的管理员配对请求。Provider 的本地访问限制可能严于 CLI 的 tailnet carrier。参见 [ADR-0161](decisions/release.md#adr-0161)。

## 机器契约

`send` 等到请求处理完成后才返回已提交回复，使串行命令不会追加到尚未结束的上一轮。对同一 Bot 的并发发送仍遵循 Host 的 DM 投递策略；已处理但没有归属该请求的回复会如实报错。用已授权模型的隔离 QA Bot 复跑 soak：先 `pnpm build`，再执行 `node scripts/e2e-cli-live.mjs --launch <私有-launch.json> --bot <id> --rounds 8 --interval-seconds 30 --output <私有报告.json>`；将间隔设为 `0` 可验证紧接的串行发送。

标准输出恰好是一个 JSON 文档。成功时退出码为 0：

```json
{
  "bot": { "id": "bot-…", "name": "…" },
  "dm": { "channelId": "dm-bot-…" },
  "dataDir": "<dsh-home>/botharness/bots/bot-…/memory",
  "steps": [{ "name": "create-bot", "status": "ok" }],
  "next": ["Open DM dm-bot-… in the DSH web client …"]
}
```

失败时退出码非零并输出 `{"error": {"code", "message"}}`，错误码保持稳定（`usage`、`secret-in-argv`、`bad-zip`、`bad-bundle`、`bad-ref`、`bad-credentials`、`unknown-preset`、 `unknown-bot`、`unknown-channel`、`unknown-schedule`、`duplicate-preset`、`git-not-found`、`git-clone-failed`、`git-clone-timeout`、`memory-unavailable`、`memory-conflict`、`memory-unknown-commit`、`not-found`、`invalid-grant`、`locked`、`inactive`、`limit-reached`、`lease-unavailable`、`invalid-input`）。人类可读的信息只写到 stderr，因此两种情况下标准输出都可解析。标准输出 JSON 默认美化打印；`--compact` 压成一行。`search` 按词在 CLI 实际分发的动词表里找命令。

## 身份

Bot 名字只是标签，身份是 id。不带 operation key 时，每次创建都会生成新的 Bot，重复使用名字会返回第二个 Bot，且退出码仍为 0；稳定的在线 operation key 则核对并返回原身份。

## 密钥

切勿把密钥放在命令行参数里：任何 `--api-key` / `--token` / `--secret` / `--password` 形式的开关都是硬错误（`secret-in-argv`）。模型密钥和令牌走环境变量（例如 `DEEPSEEK_API_KEY`、`GITHUB_TOKEN`）或标准输入管道（`--persona-stdin`）；结果 JSON 永不包含密钥内容。

`secret-put <NAME>` 只从标准输入读值，写入 `$DSH_HOME/.credentials.yaml` 顶层 `refs:` 下的对应条目，其余字节原样保留；写前备份、写后回读校验。`secret-list` 只报告名字、来源与是否可写，永不返回值。`secret-unset <NAME>` 删除条目。损坏的存储文件与过宽的文件权限按错误码失败（`bad-credentials`）。见 ADR-0158。

## 模型

不传 `--preset` 时创建依然成功，`model` 步骤会报告 `no-model-yet`：请在 Bot 模式设置中授权模型，再给 Bot 发消息验证实时回复。传入 `--preset <model-preset-id>` 会在创建时应用该预设；未知 id 会在生成 Bot 之前以 `unknown-preset` 失败。

模型动词管理创建之后的同一批记录：`model-presets` 列出该 Profile 的预设，`model-preset-create` 用显式 provider/model 路由新建预设，`model-preset-apply` 把预设应用到 Bot，`model-plan` 查看生效中的方案。路由离线做形状加 provider 存在性检查（未知 provider 直接失败）；目录活性与就绪检查仍在 Host 侧，`model-plan` 的就绪状态报 deferred。见 ADR-0157。

## 生命周期与人类命名

`pause`/`resume` 开关 Bot 的执行；`update` 改名改标签（`--name`、`--description`、`--role`，遵守 profile 标签/简介长度限制）。`human-name-set` 写人类显示名（`--clear` 重置），`channel-human-name-set` 写分 channel 人类昵称，用词与 GLOSSARY.md 一致。未知 Bot/Channel 按错误码失败（`unknown-bot`、`unknown-channel`）。

## Channel、授权、计划与配对

`channels` 列出 Channel；`--preview` 把每个 `latestMessage` 精简为 id、时间、作者、通话记录和正文前 140 个字符，`--limit`（1–200）加 `--cursor` 按最近活动从新到旧分页，与手机的读取方式相同（`channel-list-changes --preview` 同样精简）。旧版 Host 会忽略这些选项，返回完整列表。`channel-messages` 读一页消息（从新到旧，`--limit`、`--before` 或用返回的 `nextCursor` 作为 `--cursor` 分页）。`grants` 列出 Bot 的 workspace 授权，`grant-revoke`/`grant-write-set` 管理它们；新建授权需要 Host 的 workspace 注册表，仍是 Host 侧动作。使用 `--home` 时，`grant-write-set` 可以修改 BotHarness 空间的有效授权。修改 DSH 原生工作区授权时，请连接正在运行的 Host。`schedules` 列出 Bot 的计划；`schedule-create` 要 `--title`、`--prompt` 和唯一一种触发器（`--every` 秒数、`--daily`/`--weekly` 时间加 `--weekdays`、`--once-date` 加 `--once-time`、`--cron`），日历触发器必须传 `--timezone`；`schedule-update`/`schedule-delete`/`schedule-history` 用 `--sid` 指定计划；`schedule-run-now` 记录一次手动触发，Host 启动后执行；`schedule-preview` 不指定 Bot、只渲染触发器的未来时刻。`pairings` 列出 Bot 的 IM 配对请求。不存在的计划报 `unknown-schedule`；删除返回 `removed`。

### 在线批准工作区请求

```bash
deepseekbot activity --category action --bot <bot-id>
deepseekbot workspace-options
deepseekbot grant-request-approve <bot-id> --channel <channel-id> --request <message-id> --workspace <workspace-id> --confirm
deepseekbot grants <bot-id>
```

`grant-request-approve` 与 Web 请求卡使用同一个仅 Owner 可调用的 Host 命令。Host 在同一事务中保存持续读写权限和关联 Grant 的决议，再沿既有 Inbox 继续原任务；已有只读 Grant 也可经这次明确确认升级。重复批准同一请求只读回既有决定，不重复创建 Grant 或唤醒；已撤销或改变的目标会被拒绝。目录卡不是工具批准，应使用此命令，而非 `tool-approval-decide`。缺少 `--confirm` 返回 `usage`，失效或不可用权限返回稳定拒绝代码。这是在线操作，不是直接修改数据库的离线修复。

### 浏览电脑上的文件夹

```bash
deepseekbot folder-browse
deepseekbot folder-browse 'D:\code'
deepseekbot folder-browse 'D:\code' --offset 500
deepseekbot folder-create --parent 'D:\code' --name '新项目'
```

`folder-browse` 列出 Host 上某个文件夹的子文件夹，与桌面工作区授权浏览器相同，也用于电脑使用系统文件夹选择器时的手机文件夹选择。不传路径时从 Host 主目录开始。返回 `{path, home, crumbs, entries, truncated, nextOffset?, roots, nativePicker?}`：只有文件夹名称和路径，不含文件，每页最多 500 个。`truncated` 为 true 时，把 `nextOffset` 作为 `--offset` 传回即可取下一页。`roots` 是主目录和各个磁盘（Windows 上读系统盘符表，不打开任何磁盘）或 `/`。`nativePicker: true` 表示 Host 使用系统文件夹对话框，桌面 Client 会改为打开它。Host 在单独的进程里读取文件夹，截止时间 5 秒。相对路径返回 `folder-browse/invalid-path`；不存在、不是文件夹、无权读取或读取失败分别返回 `folder-browse/not-found`、`folder-browse/not-directory`、`folder-browse/denied`、`folder-browse/unreadable`；文件夹没有按时响应（例如网络盘断开）返回 `folder-browse/timeout`。浏览不授予任何权限：选好路径后按上文登记并授权。

用 `deepseekbot folder-create --parent <path> --name <name>` 新建一个子文件夹并将其登记为工作区。传入父文件夹的绝对路径和单个文件夹名称，命令返回工作区的 `{id, path, title}`。Host Owner 可以在 Host 进程有写入权限的位置新建文件夹。Team 模式成员需要 `workspaces.createFolder` 权限，且父文件夹必须位于自己的账号文件夹或已获授权的共享文件夹中。缺少权限时 Host 返回 `permission-required`，目标超出授权范围时返回 `folder-create/outside-grant`，子文件夹名称已被占用时返回 `folder-create/already-exists`。

## Memory

选择在线 Host（`--host` 或 `DEEPSEEKBOT_HOST`）后，`--as <member>` 可管理该成员自己的 Bot Memory，包括读写、Git 历史、检查点、恢复、版本、修复、文件目标和图片导出。Host 每次都检查已认证 Human 的所有权；访问其他主体的 Bot 返回 `bot-not-found`。离线 `--home` Memory 命令不能与 `--as` 合用（`as-online-required`）。关闭再开启团队模式会保留 `spaces/<humanId>/bots/<slug>/memory`，成员需要重新登录。移动 Memory 仍受账号空间路径规则限制。

`memory-image --as <member>` 通过检查所有权的 `memoryImage` 桥接方法读取图片，保留版本检查及 25 MiB 大小上限；Owner 命令继续使用 HTTP。自己的 Bot 提示词、审批模板、访问和来源设置及 Session 历史适配器使用同一成员方法目录。全局配置和 DSH 原生 Session API 仍执行现有权限规则。

`memory-snapshot`、`memory-file --path`、`memory-history [--limit]`、`memory-diff --sha` 读取 Bot 记忆库；`memory-save --path (--body | --body-stdin)` 写一个文件并提交。`--expected-head` 默认取当前 HEAD（要做 compare-and-swap 请显式传）；`--edit-id` 默认生成新的 UUID，重复提交幂等。HEAD 过期或无变化的写入报 `memory-conflict`，不存在的文件读回 `null`，非法 sha 报 `invalid-input`。

选定在线 Host 时，上述命令改为通过 Host 的 Memory 模块执行，而不是读写本地存储，此时 `memory-save` 必须带 `--expected-head`。在线 Host 还提供 Memory 面板的其余功能：

```bash
deepseekbot memory-folder <bot-id> [--path <folder>] [--cursor <cursor>] [--limit <1-500>]
deepseekbot memory-graph <bot-id> [--offset <n>] [--path <file>]
deepseekbot memory-commit-diff <bot-id> --sha <commit> [--path <file>] [--max-bytes <1024-524288>]
deepseekbot memory-changes <bot-id>
deepseekbot memory-working-diff <bot-id> --path <file> --kind staged|unstaged|untracked|current [--max-bytes <n>]
deepseekbot memory-file-target <bot-id> --path <file>
deepseekbot memory-versions <bot-id>
deepseekbot memory-version-name <bot-id> --sha <commit> --name <version>
deepseekbot memory-version-unname <bot-id> --tag <version>
deepseekbot memory-checkpoints <bot-id>
deepseekbot memory-restore <bot-id> --checkpoint <id> --expected-current <id>
deepseekbot memory-restore-commit <bot-id> --sha <commit> --expected-head <commit> [--name <version>]
deepseekbot memory-repair <bot-id> --expected-head <commit>
```

`memory-folder` 分页列出一个 Memory 文件夹的直接子项，和 App 的记忆浏览器一致：先文件夹后文件，每个文件夹带直接子项数 `count`。它只读这一层文件夹，不遍历整棵树，所以记忆很大时也能很快返回。把返回的 `nextCursor` 作为 `--cursor` 传入即可读下一页，最后一页没有 `nextCursor`。`--limit` 默认 120。`total` 是这个文件夹全部直接子项的数量；根目录那一页还带 `standing`（存在的 Soul 和核心记忆文件）。文件夹不存在或路径在 Memory 之外时报 `invalid-input`。它的返回大小不随记忆增长，列文件时优先用它而不是 `memory-snapshot`。

`memory-graph --path` 只列出改过这个文件的提交，和 App 里 Memory 文件页的「修改记录」一致。

写入和恢复都必须指明预期的 head 或检查点，所以并发修改会以 `memory-conflict` 失败，而不会被覆盖；`--restore-id` 和 `--repair-id` 默认是新的 UUID，使重试保持幂等。恢复前会先记录一个检查点，可以用 `memory-checkpoints` 查看。

把 Bot 的记忆仓库移到别的文件夹，或移回默认位置：

```bash
deepseekbot memory-move <bot-id> --memory-location <absolute-dir>
deepseekbot memory-move <bot-id> --default-location
```

仓库会移到 `<absolute-dir>/<bot-id>`；该文件夹必须已存在，且其中还没有这个 Bot。移动前会先归档 Bot 的主会话，下一轮对话会在新文件夹里开启新的主会话；聊天记录、记忆提交和任务都会保留。Bot 正在工作时返回 `bot-busy`，文件夹不存在或已被占用时返回 `invalid-memory-dir`，记忆修复未完成时返回 `memory-conflict`。跨磁盘移动时会先复制、核对 HEAD 与原仓库一致，再删除旧文件夹；结果里若有 `leftover`，表示该旧文件夹未能删除。

## Home 与 Tob

`deepseekbot bot-grants` 列出持有 App 管理授权的 Bot，返回 `{ "tobSlug": "<id>", "holders": [{ "botSlug", "capabilities" }], "editable": true, "memberBot": false }`；Host Owner 本人，以及角色持有 Owner 授予的 `bots.manageGrants` 的成员，`editable` 为 true；其他 Team 成员只得到 `tobSlug`、空列表和 `editable: false`。调用者是成员而非 Owner 时 `memberBot` 为 true：成员的 Bot 打开“管理 App”后只能创建 Bot、分享 Bot 草稿，不能改设置、模型和诊断。Host Owner 本人或上述成员运行 `deepseekbot bot-grant <bot-id> manage-app|manage-bots on|off`，为自己拥有的活跃 Bot 打开或关闭“管理 App”或“管理其他 Bot”；`on` 需要 `--confirm`。结果为 `{botSlug, capabilities, changed, noAppManager}`。该 Bot 自己的 Human DM 会收到系统提示，下一轮 Human DM 对话会收到一行 `[Host timeline]`，不修改系统提示词。CLI broker 以 `cli-command-refused` 拒绝 `bot-grant`，Team 成员的 CLI 收到 `remote-access/denied`。见 [Tob 决策 §11](decisions/tob.md#app-management-grant)。

`deepseekbot tob-home` 幂等准备本地 Tob、Memory、管理 Workspace 与 DM，返回标识及权威 Attention 摘要，不发送消息。`deepseekbot home-model-set --provider <id> --model <id>` 修改原生 Host 默认模型，保留其他 Bot 的独立计划。

持有“管理 App”的 Bot 在已准入的 Owner DM 中通过原生 bash 或 pwsh Tool 调用 `deepseekbot`。Shell broker 提供支持的 Human CLI 命令，修改授权等仅限 Human 发起的命令由 Owner 执行。修改其他 Bot 的资料或 Memory、租用其 Memory 的命令还需要“管理其他 Bot”。[ADR-0314](decisions/tob.md#adr-0314)下方列出的 Bot 创建／资料／生命周期、Memory 修改、群组、模型、运行、隐私、Git、更新、Share Draft、诊断和语音操作保留各自的类型化审核（目标、旧值、revision、operation key）。其他命令以原样的 argv、stdin 和当前目录发给 Host，由 Host 用自己的启动 token 代为运行 Human CLI，该 token 不会进入 Bot 的 Shell。在 Host 只读清单中且不带 `--out` 的命令直接执行；其他命令（包括清单尚未收录的命令）与其他工具一样遵循该 Bot 的审批模板和已保存的“总是允许”规则，审批卡显示完整 argv、目录，以及 stdin 的字节数和 SHA-256。删除与归档、其他 Bot 的 Memory、恢复 Profile Backup、凭据与配对命令无论模板如何都必须询问 Human。被拒绝的卡不会执行命令。Human CLI 自身的错误代码和消息原样返回。`--host`、`--token-file` 和 `--home` 会被拒绝，`ssh-tunnel` 和 `voice-local-kit` 仍只在 Human 自己的 CLI 中可用。

持有授权的 Bot 会收到一行简短的系统说明：App 出问题时先运行 `capabilities` 和 `doctor`。打开或关闭授权不会改动正在运行的 Session 的系统提示词或工具；这行说明在下次压缩或新 Session 时才生效。授权不改动 Bot 的 Soul 和 Memory。`deepseekbot capabilities` 列出本次执行可用的命令。

npm Bundle 自带 core CLI 模块和产品 CLI 入口。授权持有者使用 Host 注入当前 Shell 的受管执行入口，不依赖全局安装的 `deepseekbot`、源码目录或手动复制的 skill。发布校验会拒绝缺少 CLI 入口的包；运行时缺失入口则报告安装问题，不回退到其他管理通道。

在授权持有者具备权限的 Shell 中运行以下命令。

```bash
deepseekbot capabilities
deepseekbot settings botharness-client
# 使用读取结果中的旧值和 revision，而不是直接照抄下面的示例数值。
printf '%s' '{"assignmentConcurrencyLimit":3}' | deepseekbot settings-set botharness-client --patch-stdin --expected-revision 12 --previous-value '{"assignmentConcurrencyLimit":8}'
```

`capabilities`（以及受限模式的 `--help`）列出支持的命令、字段、必需的审核输入和带代码的拒绝原因。读取返回 `{scope, ns, revision, value}`，`value` 只包含授权字段。写入将解析后的命名空间、旧值、新值和 revision 交给现有 Host 审批策略；审批前后和执行时重验授权、该 Bot 的 root Orchestrator 与准确的已准入 Human DM 来源，随后读回 native Settings 的值。群聊／外部 IM、Bot 来源、Assignment Sessions 和调用方自报身份均不能授予此权限。

Host 将短期 loopback endpoint 与受限 token 注入这次 Shell 的子进程环境。它是短期 bearer capability，不是 Human 管理员凭据，也不构成同一 OS 用户之间的隔离边界；不要打印或持久化它。授权被关闭或 Shell 完成、取消、释放时，Host 撤销该 token。类型化操作不支持的参数、不完整的受限上下文、指定其他 Host／token／离线 home 的尝试均会拒绝，不回退到 Human 或离线访问。`stale-setting` 要求重新读取并提案；`agent-write-uncertain`、`setting-outcome-uncertain` 和 `setting-readback-mismatch` 要求重试前先读回。上下文过期后必须发起新的 Shell 执行。

已认证 Human 的 `settings-set` 保持原行为，新增成对的 `--expected-revision` 与 `--previous-value` 参数，用于提交已审核的 patch；后者为与 patch 字段一致的 JSON 对象。同时省略这两个参数仍使用原有先读再写流程。可以删除或归档最后一个持有“管理 App”的 Bot；删除预览会带上 `lastAppManager: true`，先提醒 Human。

[UI／CLI 覆盖清单](agents/cli-ui-coverage.md) 区分既有 Human 命令和授权持有者的受限访问，并跟踪后续缺口。身份与生命周期边界见 [ADR-0224](decisions/tob.md#adr-0224)，完整命令范围见 [ADR-0314](decisions/tob.md#adr-0314)。

### Tob 创建 Bot、资料与生命周期

Tob 的受限 `create` 只在受管 Memory 位置创建空白 Bot。用户只需提供名称；Tob 为本次操作准备稳定的 `--operation-key`。可选 `--description`、重复的 `--role` 标签、`--avatar-file`、`--persona`／`--persona-stdin` 和 `--core-memory`／`--core-memory-stdin` 复用现有创建校验。仅一个内容参数可读取 stdin。初始人格和记忆写入 `SOUL.md`、`MEMORY.md`，不复制其他 Workspace Grants 或凭据。

```bash
deepseekbot create --name Translator --operation-key create-translator-001 --persona 'Translate clearly.' --core-memory 'Prefer concise explanations.'
deepseekbot show <bot-id>
deepseekbot update <bot-id> --expected-profile <profileFingerprint> --name Translator --description 'Translation assistant' --role translator
deepseekbot pause <bot-id> --expected-profile <profileFingerprint>
deepseekbot resume <bot-id> --expected-profile <profileFingerprint>
```

Host 先通过持久创建回执保留一个身份，再创建 Memory Repository 和 DM。响应丢失后重复**同一个 operation key 和同一份 payload**：已完成的回执返回原 Bot 与 DM，部分完成的操作沿用预留身份进行核对。受限模式已完成的重试走权限检查后的读取，不再申请一次创建审批。相同 key 配不同 payload 返回 `creation-key-conflict`；身份已归档或删除返回 `creation-identity-unavailable`，不会因重放而重建。`creation-memory-conflict` 表示预留目录已经存在但 Registry 身份未落地，应保留现场修复，不要删除目录或换 key 再建。回执不构成文件系统与数据库之间的原子事务，也不承诺自动修复该中断状态。

已认证 Human 的在线 `create` 同样支持 `--operation-key`，适用于受管 Memory 中的空白创建或已检查的 Git 来源，不可同时传 `--preset` 或自定义 Memory 位置；模型计划和 Memory 迁移另行操作。不传 key 保留原行为。本片不向 Tob 授予 Git／Zip／目录导入或市场搜索权限；Tob 只能通过[Tob 修改 Memory 与 Soul](#tob-修改-memory-与-soul)中的审核修改来改动其他 Bot 既有的 Memory。

Human 在线命令 `create-status` 在原 Host 只读查询创建回执。名称、人格、简介、标签等空白创建输入和 key 必须与原请求一致；不同输入会被拒绝。尚无操作时返回 `{receipt:null}`，否则返回 `{receipt:{operationKey,botSlug,status,channelId?}}`。`reserved` 可用完全相同的输入和 key 再次执行 `create` 恢复；`created` 指向已创建的同一个 Bot 和私聊。结果不确定时不要换 Host 或生成新 key。移动端在首次创建前先查询，以免旧 Host 不支持恢复却仍创建 Bot。

```bash
deepseekbot create-status --host <原Host> --name Ada --persona 'Keep replies short.' --description 'Research helper' --role research --operation-key create-ada-001
deepseekbot create --host <原Host> --name Ada --persona 'Keep replies short.' --description 'Research helper' --role research --operation-key create-ada-001
# 响应丢失后，用完全相同的参数再次执行 create-status。
```

受限 `show` 返回 `{bot, profileFingerprint}`。每次执行 `update`、`pause`、`resume`、`bot-avatar-set`、`bot-banner-set`、`bot-appearance-set` 或 `bot-primary-color-set` 前，先读取目标，再用 `--expected-profile` 传入该指纹。展示命令保留既有文件／recipe／清除／颜色参数。指纹覆盖完整 Registry record，因此任何已记录资料字段的并发变更都会使审核快照失效。Host 在审批后、调用原 owner 前重新检查，完成后返回规范资料及新指纹。遇到 `stale-setting` 重新读取，不静默覆盖。资料更新仅包含名称、简介和标签，不包含 Workspace Grants、凭据或模型配置。Human 的在线 `update` 同样必须传入 `show` 返回的 `--expected-profile`，复用原 Host owner；不会静默刷新已过期的指纹。`--description ''` 清空简介，`--role ''` 清空全部标签。

```bash
deepseekbot bot-delete-preview <bot-id>
deepseekbot bot-delete-memory-folder <bot-id>
printf '%s' '{"token":"<preview.token>"}' | deepseekbot bot-delete-confirm <bot-id> --confirmation-stdin --confirm
# 仅在明确审核擦除 owner 展示的 Memory 目录后：
printf '%s' '{"token":"<preview.token>"}' | deepseekbot bot-delete-confirm <bot-id> --confirmation-stdin --confirm --erase-memory
deepseekbot bot-delete-retry <bot-id> --confirm
printf '%s' '{"token":"<新的 preview.token>"}' | deepseekbot bot-delete-retry <bot-id> --confirm --confirmation-stdin
```

`preview.dependencies.dmChannelsToArchive` 列出删除 Bot 时连同历史一起归档的私聊。归档后，频道列表将不再显示这些私聊，也无法通过频道读取其消息。Host 会保留原有历史记录以供归属追溯。如果 Bot 已在旧版 Host 上删除，可重新运行 `bot-delete-preview`，将新 token 通过 stdin 交给上方最后一条命令。私聊归档与尚未完成的 Memory 清理各自独立。

删除默认保留 Memory。仅在 `preview.eraseAvailable` 允许时，`--erase-memory` 才选择擦除 owner 审核过的准确目录；不接受调用方另选路径。`bot-delete-memory-folder` 返回经校验的 `{target:{path,relativePath,kind}}` 供检查，不提供任意文件系统访问。预览 token、依赖范围和路径所有权检查仍具权威性。重试沿用已接受的保留／擦除选择，不得改变选择。受限 confirm 与 retry 每次都需 Human 新作决定，full access、已记住规则和自动审批不能替代。Human 的这两个命令也新增必需的 `--confirm`，已有清理脚本需更新。任何 Bot（包括 Tob）都可以归档或删除；若该 Bot 是最后一个持有“管理 App”的 Bot，预览会带上 `lastAppManager: true`。名称、人格文本和导入内容都不能赋予 App 管理授权。

详见 [ADR-0225](decisions/tob.md#adr-0225) 与[覆盖清单](agents/cli-ui-coverage.md#2089-bot-management-scope)。直接 CLI、真实 Tob 对话、Web 导航和 macOS Desktop 是独立验收入口，命令契约不代表这些验证已通过。

### Tob 修改 Memory 与 Soul

Tob 可从已接受的 Human 私聊修改 Human 所拥有 Bot 的一个 Memory 文件（包括 `SOUL.md` 与 `MEMORY.md`），或恢复较早的 Memory 提交。两者都以 Bot 所有者身份经现有 Memory owner 执行，与 Human 自己 CLI 的 `memory-save`、`memory-restore-commit` 相同，只是审批卡片换成带类型的审核卡片，而非通用卡片（[#4828](https://github.com/BotHarness/DeepSeekBot/issues/4828)）。Assignment 可以把新文本起草到文件里；由 Tob Orchestrator 读取并执行命令，所以只有已准入的 Orchestrator 能应用它。

```bash
deepseekbot memory-file <bot-id> --path SOUL.md    # 读取文件与当前 head
deepseekbot memory-save <bot-id> --path SOUL.md --body-stdin --expected-head <head> --edit-id soul-2026-11-23 < draft.md
deepseekbot memory-restore-commit <bot-id> --sha <commit> --expected-head <head> [--restore-id <uuid>] [--name <版本名>]
```

受限模式必须传 `--expected-head`。出卡片之前，Host 会拒绝已经移动的 head、有未提交改动或正忙的 Memory（`memory-conflict`）、没有改动的写入或无法按文本审核的文件（`memory-invalid`），以及超过 256 KiB 的审核 diff（`memory-review-too-large`；请拆分修改，或在 Memory 面板中恢复）。Tob 自身（`protected-bot`）、已归档 Bot（`archived-bot`）和 Human 不拥有的 Bot（`permission-required`）也会被拒绝。卡片展示 `previousValue`（路径、基准 `revision`、当前文本的字节数与 SHA-256）和 `patch`（新文本的字节数与 SHA-256、相对该基准的 unified `diff`，以及 `takesEffect`）；Web 卡片按 Bot、路径和基准版本渲染该 diff。恢复使用自己的卡片，展示从当前 head 到目标提交的 diff、变化的 `paths`，以及是否会先备份未提交改动。Full Access 与 Approval Template 都不能跳过这两种卡片。

批准后，Host 会重新检查 Tob 的来源权限、所有权与基准版本；卡片打开期间发生的修改会以 `memory-conflict` 拒绝且不写入。随后经 Memory owner 提交并回读文件；结果包含 `commit`、`file` 来源信息（路径、版本、字节数、SHA-256）和 `takesEffect`。回读不一致返回 `readback-mismatch`；结果丢失返回 `operation-outcome-uncertain`。用**同一个** `--edit-id` 与正文（或 `--restore-id`）重复执行即可回读不确定的写入：若该修改已被接受，Host 返回其提交并标注 `replayed: true`，不再出卡片也不再写入；同一 id 配不同正文以 `memory-conflict` 拒绝。

`SOUL.md` 与 `MEMORY.md` 会冻结进运行中 Session 的提示词：新 Session 立即使用改动，运行中的 Session 在下一次压缩后获得改动。其他 Memory 文件按需读取，下一次读取即可看到改动。

### Tob 建群与邀请

[#2090](https://github.com/BotHarness/DeepSeekBot/issues/2090) 的首个切片允许 Tob 从已准入的 Human DM 建群并加入现有 Bot。管理操作审批通过后，受邀 Bot 按既有默认值 `autoAcceptGroupInvites=true` 立即入群，无需另作邀请决定。受限 CLI 复用现有 Channel owner，不新增模型 Tool。Tob 管理其他 Bot，自身不能作为初始成员或邀请目标。

```bash
deepseekbot channels --limit 25
deepseekbot channel <channel-id>
deepseekbot group-create "研究小组" --member <bot-a> --member <bot-b> --operation-key group-research-001
deepseekbot group-create "计划" --operation-key group-planning-001
deepseekbot group-invite <channel-id> --bot <bot-c> --operation-key invite-research-001 --expected-channel <channelFingerprint>
```

受限 `channels` 返回有界频道元数据，不返回消息正文；`--limit` 为 1–100，默认 50，将返回的 `nextCursor` 传入 `--cursor` 继续读取。`channel <group-channel-id>` 返回 `{channel, channelFingerprint, invitationPolicy:{autoAccept}, wakePolicies}`，拒绝非群频道。受限投影最多保留 100 个成员、最近 100 条邀请和最近 100 条入群申请，并报告被省略的数量。这些读取不会让 Tob 加入群聊，也不把群消息变成管理指令来源。

`group-create` 支持空群，或用重复的 `--member` 指定现有可用 Bot。明确指定的初始成员直接加入。桌面端创建频道时选中的 Bot 走群邀请流程。之后的 `group-invite` 复用现有邀请 owner。默认 `autoAcceptGroupInvites=true` 时，同一事务记录已接受邀请（`respondedBy: "profile-policy"`）和成员关系，不唤醒受邀 Bot 单独决定。本片不新增设置或 UI 开关。仅当 Human 已主动关闭自动接受时，才沿用待处理邀请的原有决定流程；Tob 保留这一选择并报告实际状态。

受限建群／邀请写入必须提供稳定的 `--operation-key`：长度 8–128，以字母或数字开头，只含字母、数字、点、下划线、冒号或连字符；邀请还必须传入前一次读取的 `--expected-channel` 指纹。审核快照绑定当前频道元数据、成员、邀请策略及目标 Bot 身份；消息到达和未读计数不会使其过期。审批和执行重新检查已准入 Human DM 与当前目标状态。审核期间相关设置发生变化时，应重新读取并提案，不能悄悄刷新已批准的快照。

带 key 的结果包含 `receipt`，字段为 `operationKey`、`kind`、`channelId`、可选 `invitationId` 及完成 `status`，同时返回规范频道状态及适用的邀请。持久操作回执预留频道或邀请身份。响应不确定时，使用**相同命令、key 和 payload**重试以核对原操作，不要换新 key。已完成的受限重放读回原结果，不再次请求变更审批。输入变化、目标不可用或 Bot 身份代次变化均拒绝；重放不会重建已删除群或重复邀请。Shell／Host 重启后仍须具备当前权限；回执不保留已过期的 Shell capability。

`stale-channel` 或 `stale-profile` 要求重新读取并审核；`operation-key-conflict` 表示该 key 已绑定不同输入。`channel-operation-unavailable`、`unknown-channel`、`unknown-bot` 和 `archived-bot` 拒绝不可用身份；`protected-bot` 拒绝以 Tob 为目标。不可用邀请返回 `group-invite-unavailable`。这些失败不允许回退到其他命令或另造身份。

用 `group-member-picker` 查询可选成员。传入频道 ID 查询现有群，省略 ID 查询建群候选。结果仅包含当前认证 Host 上可选的团队成员和 Bot。用 `group-members-add` 从 stdin 读取包含 1–100 个目标的 JSON 数组。团队成员用 `kind: "human"` 和稳定 Human `id`，Bot 用 `kind: "bot"` 和 Bot `id`。每个目标都带上本次尝试的唯一 `operationKey`。使用 8–128 个 ASCII 字符，以字母或数字开头，其余字符只允许字母、数字、`.`、`_`、`:` 或 `-`。Host 先添加团队成员，再检查 Bot 邀请，并为每项返回 `joined`、`pending` 或带错误码的 `failed`。整个批次的响应未确认时，使用原频道 ID 和包含原 key 的完整目标数据重试。单项目标返回 `group-member-unconfirmed` 时，在原频道用原 key 重试该项。重试已确认失败的目标时使用新 key。重放已确认的团队成员添加时，保留随后发生的访问撤销。

已认证 Human 的在线 `group-create` 和 `group-invite` 也支持稳定 operation key；邀请支持 `--expected-channel` 绑定已读取状态。这些审核／重试参数对 Human 命令可选，对受限 Tob 必需。原有不带 key 的 Human 操作保持既有 owner 行为。

在 Team 模式下，运行不带频道 ID 的 `group-member-picker`，从 `people[].id` 读取可邀请的团队成员 ID。已认证的 Human 可以在在线 `group-create` 中为每个人传入一个 `--human <id>`，同时用 `--member <bot-id>` 添加 Bot。建群和初始团队成员的加入在同一事务中完成。任何初始成员被拒绝，都会导致建群失败。响应丢失时，使用同一 operation key 和两份原始成员列表重试。

后续切片加入下节所述的群名称／头像、成员唤醒设置、移除成员、取消待处理邀请和决定待处理入群申请；个人免打扰／置顶／昵称／显隐、删除群、附件和外部成员管理没有类型化的 Tob 操作；已有 Human CLI 命令的，Tob 通过通用路径运行，须先由 Human 批准完整命令。#2090 保留未完成范围，不因本切片关闭。详见 [ADR-0226](decisions/messaging.md#adr-0226) 和[覆盖清单](agents/cli-ui-coverage.md#2090-group-management-scope)。直接 CLI、真实 Tob 审批／读回、Web 成员／历史和 macOS Desktop 分别验收。

### Tob 群设置与成员移除

从已准入的 Human DM，Tob 可经现有审批修改群名称、头像和成员的普通群消息唤醒策略，或将 Bot 移出群聊。它沿用相同 Channel owner、权限和持久数据，不新增模型 Tool、数据库迁移或 UI。受限 `channel-rename` 仅接受群频道，不能通过此命令重命名 Bot 私聊。

```bash
deepseekbot group-wake-policies <channel-id>
deepseekbot channel-rename <channel-id> --name "产品研究" --expected-channel <channelFingerprint>
deepseekbot group-avatar-set <channel-id> --avatar-file ./avatar.png --expected-channel <channelFingerprint>
deepseekbot group-avatar-set <channel-id> --clear --expected-channel <channelFingerprint>
deepseekbot group-wake-set <channel-id> --bot <bot-id> --mode digest --count 5 --interval 30 --expected-channel <channelFingerprint>
deepseekbot group-wake-set <channel-id> --bot <bot-id> --inherit --expected-channel <channelFingerprint>
deepseekbot group-member-remove <channel-id> --bot <bot-id> --expected-channel <channelFingerprint>
```

`group-wake-policies` 返回当前群快照、`channelFingerprint`，以及每个成员的 `{botSlug, inherited, policy}`。指纹包含有效唤醒策略，包括从 Bot 继承的默认值；默认值变化也会使旧审核过期。消息到达和未读变化不会使审核过期。受限头像读取／审批仅展示存在状态、类型、大小及摘要，不展开图像数据。

这些写入都必须传入刚读取的 `--expected-channel`；每次成功修改后重新读取，再准备下一次修改。群名为非空文本，最多 120 个字符；头像使用上述有界 PNG／JPEG／WebP 或 `--clear`。唤醒模式为 `all`、`mentions`、`digest`、`silent`；`--count` 为 1–100，`--interval` 为 1–3600 秒，默认 5／30；`--inherit` 移除该群覆盖并恢复 Bot 默认值。移除成员保留 Bot 身份、Memory、其他频道与该群历史；若被移除的是群 owner，清除其群管理身份，群改由 Human 管理。可移除已归档的现有成员；修改唤醒策略要求目标 Bot 活跃。

审批绑定旧状态、准确目标及新值，执行前重验当前 Human 的群访问权限和目标 Bot 身份。已拒绝／过期审批、Human 已离群、非群目标、目标非成员、身份被替换均拒绝，不绕过检查；Tob 仍不能入群。`stale-channel`／`stale-profile` 要求重新读取和审核，不自动覆盖并发修改。

这些编辑不接受 `--operation-key`，不新增重放回执。结果不确定时，先用 `channel`／`group-wake-policies` 核对实际状态，不能盲目重试；仍需修改时按最新快照重新提案。原建群／邀请回执和默认自动入群行为不变。已认证 Human 的对应在线命令可选 `--expected-channel`，省略时保留现有行为；这不放宽 Tob 的必需输入。#2090 仍保留未交付范围；命令说明不是 Web、真实模型或 macOS 验收通过的证据。

### Tob 取消邀请与入群决定

Tob 可从已准入的 Human DM，经现有审批取消一条**待处理**群邀请，或接受／拒绝一条**待处理**入群申请。先用 `channel <channel-id>` 读取准确的邀请／申请 ID、状态及 `channelFingerprint`，再提出对应操作：

```bash
deepseekbot channel <channel-id>
deepseekbot group-invite-cancel <channel-id> --invitation <invitation-id> --expected-channel <channelFingerprint>
deepseekbot group-join-decide <channel-id> --request <request-id> --accept --expected-channel <channelFingerprint>
deepseekbot group-join-decide <channel-id> --request <request-id> --decline --expected-channel <channelFingerprint>
```

受限命令必须提供已读取的 `--expected-channel`；入群决定必须且只能选择 `--accept` 或 `--decline`。审批绑定当前群快照、准确的待处理记录、目标 Bot 身份代次和所选决定。执行前重验已准入 Human DM、当前 Human 群成员资格、指纹、目标身份和记录仍待处理。拒绝／过期审批、Human 已离群、并发决定、目标被替换或已失效均不能继续变更，也不自动更新已批准的输入。

`unknown-invitation`／`unknown-join-request` 拒绝不存在的记录，`invitation-not-pending`／`join-request-not-pending` 拒绝已结束的目标；`stale-channel`／`stale-profile` 要求重新读取并审核。这些拒绝不允许自动换目标或改用其他动作。

默认 `autoAcceptGroupInvites=true` 不变：受邀 Bot 通常已经立即入群，不能用取消邀请撤销已接受的邀请，也不会因此移除现有成员。取消仅适用于尚待处理的邀请，例如 Human 先前关闭自动接受后产生的邀请。需要移除已入群 Bot 时，另行使用经审核的 `group-member-remove`；不要把取消失败回退成移除。

接受申请由原 Channel owner 持久保存成员关系与接受状态，拒绝则不增加成员；既有决定通知只记录一次。Tob 不加入群，也不把群内容当作管理授权来源。此切片复用原状态与通知流程，不增加模型 Tool、数据库迁移或操作回执。

已认证 Human 的同名在线命令可选 `--expected-channel`；`group-join-decide` 省略时保留既有的同向已完成决定幂等读回。Tob 的受限入口仅接受待处理记录，不能通过省略指纹或重复终态决定绕过新审核。结果不确定时先读回准确记录的状态与成员关系；若仍待处理且需要继续，再基于新快照提案，不盲目重试。其他个人展示、整群删除与外部成员能力仍另行交付，#2090 不因本片关闭。

### Tob 模型与运行设置

在 Tob 具备权限的 Shell 执行中使用 `deepseekbot capabilities` 查看当前命令。下列命令复用已有 Host owner；写入仍须满足已准入 Human DM 和现有审核策略。

```bash
deepseekbot list
deepseekbot model-catalog
deepseekbot model-plan <bot-id>
deepseekbot model-presets
deepseekbot settings

deepseekbot home-model-set --provider <provider-id> --model <model-id> [--orchestrator-effort <effort>] --expected-revision <default-revision>
deepseekbot model-plan-customize <bot-id> --orchestrator-provider <provider-id> --orchestrator-model <model-id> --expected-revision <plan-revision>
deepseekbot model-plan-inherit <bot-id> --expected-revision <plan-revision>
# 完整计划 JSON：orchestrator、assignmentDefault、assignmentModels。
deepseekbot model-plan-set <bot-id> --plan-stdin --expected-revision <plan-revision> < plan.json
# 仅 Assignment 的 JSON 省略 orchestrator；Bot 必须已经有独立计划。
deepseekbot model-plan-assignments-set <bot-id> --plan-stdin --expected-revision <plan-revision> < assignments.json
deepseekbot model-preset-apply <bot-id> --preset <preset-id> --expected-revision <plan-revision> --preset-revision <preset-revision>
```

`model-catalog` 返回可用模型及 `default`／`defaultRevision`；读取 model-plan 返回 Bot 计划的 revision。修改 Host 默认模型保留其他 Bot 的独立配置。Customize 修改 Orchestrator 并保留 Assignment 选择；inherit 让 Bot 恢复跟随 Host 默认值。Host 在准备操作和执行前均检查模型可用性：不可用路由返回 `model-unavailable`，已审核 revision 发生变化返回 `stale-setting`。需要修复的旧计划返回 `legacy-model-repair-required`，不会静默重写。凭据配置仍使用原生私密输入和既有凭据界面；Tob 只获取目录／就绪状态，不获取密钥值。

预设的创建、读取、更新和应用复用既有 preset owner。受限 `model-preset-create --name <name>` 与 `model-preset-update <preset-id> --name <name> --expected-revision <revision>` 必须显式提供 `--orchestrator-provider`、`--orchestrator-model`、`--assignment-provider`、`--assignment-model`；可选 effort 参数和包含 `{"assignmentModels":[...]}` 的 `--plan-stdin` 沿用既有格式。受限更新要求完整的目标名称与模型路由，Human 命令仍可局部更新。应用预设同时校验 Bot 和 preset revision。在线 Human CLI 支持删除模型预设。

`settings` 列出支持的命名空间；`settings botharness-client` 只返回以下四个实时运行字段：

| 字段                         | 接受值      |
| ---------------------------- | ----------- |
| `assignmentConcurrencyLimit` | 1–32 的整数 |
| `showBotSessions`            | 布尔值      |
| `showApprovalReviewSessions` | 布尔值      |
| `developerMode`              | 布尔值      |

`settings-set botharness-client --patch-stdin` 必须配合成对的审核参数；previous-value JSON 必须与 patch 使用完全一致的字段。用 `model-presets` 读取默认预设，并通过 `home-model-set` 修改主模型。未知字段、其他命名空间和直接 patch 默认模型均拒绝，不绕过 owner 编辑配置文件。本片范围不包含动效、主题、语言、快捷键、布局等其他偏好。

### Tob 隐私、Git 与更新

```bash
deepseekbot telemetry-status
deepseekbot telemetry-set --enabled
# 或：deepseekbot telemetry-set --disabled
deepseekbot git-status
deepseekbot git-install
deepseekbot release-info
deepseekbot release-check
deepseekbot release-install <version> --confirm
deepseekbot release-restart --confirm
```

这些命令与设置页复用同一套 telemetry、Git 和 release owner。环境锁定的 telemetry 不能覆盖；应读取实际生效／锁定状态，不能假定已保存的偏好一定控制数据收集。Git 仅覆盖可用性和安装，不新增全局 Git 身份编辑器。

受限 `release-install` 和 `release-restart` 必须带显式 `--confirm`，而且每次调用都需要新的 Human 决定。Full access、记住的允许规则和自动审批都不能替代这次决定；该参数本身不等于审批。`git-install` 不使用 `--confirm`，继续沿用其既有审核策略。重启可能中断运行中的轮次并断开请求 CLI；结果不确定时不得自动重复安装或重启，应重新连接并读取发布状态后再决定下一步。仅在自己拥有的隔离 Profile 中验证这些操作，保留 Human 当前 Desktop。

### Tob Assignment 的 Memory 租约

```bash
# Tob 的 Orchestrator，在它的 Human DM 回合里
deepseekbot assignment-memory-lease <assignment-session-id> <bot-id> <bot-id> --operation-key <key>
deepseekbot assignment-memory-leases [<assignment-session-id>]
deepseekbot assignment-memory-revoke <lease-id> [--reason <说明>]
# 在这个 Tob Assignment 的 Shell 里
deepseekbot memory-snapshot <bot-id>
deepseekbot memory-file <bot-id> --path <文件>
deepseekbot memory-history <bot-id> [--limit <1-50>]
deepseekbot memory-diff <bot-id> --sha <commit>
deepseekbot assignment-memory-leases
```

租约让一个 Tob 自己的 Assignment 只读访问 Human 拥有的最多八个 Bot 的 Memory，只为当前这次 Human 请求。Assignment 被归档、这次请求的 DM 消息被清除或结束、或 Tob 撤销租约时，租约结束。每次读取返回 `provenance`（`revision`、`path`、`bytes`、`sha256`、`truncated`）；超过 64 KiB 的正文和 diff 会被截断。`assignment-memory-leases` 显示 `state`（`active`、`revoked`、`expired`）、`status`（`complete` 或 `partial`）和每个 Bot 的 `read`、`unread` 或 `refused`；Assignment Report 末尾带同样的摘要。Memory 写入和 `--out` 返回 `lease-read-only`，其他命令返回 `tob-authority-required`；不在租约里的 Bot 返回 `lease-target-denied`，已归档或被替换的 Bot 返回 `lease-target-unavailable`。用同一个 `--operation-key` 会拿回同一个租约。Human 可以用 `deepseekbot tob-cli start --args-stdin` 和 `{"argv":["assignment-memory-lease",…]}` 无模型地运行这些 Tob 命令（[无模型的 Tob CLI 请求](#无模型的-tob-cli-请求)）。见 [Tob 决策 §10](decisions/tob.md#tob-memory-lease)。

### 恢复已耗尽复核额度的群聊草稿

Host 重启后先检查草稿、重新读取群聊，再通过同一个
`bot-tool ... bot_send_message --args-stdin` 命令同时传入 `recover: true`、
`freshness_override`（当前 `draftVersion` 与理由）、新 `observation_id`、原 `draft_id`
和修正后的正文。恢复不会重置两次复核额度或已消耗的显式继续机会；提交前又有未读变化
仍会拒绝。成功的显式继续也保留提交回执，重启后以相同意图重试只返回原消息 ID。
仅检查元数据时不能携带 `freshness_override` 或其他修改参数。

### 云端 Agent 连接（UAT）

`deepseekbot cloud list` 从选定的在线 Host 读取公开连接状态。用 `deepseekbot cloud import --input-stdin < /absolute/private-agent.json` 导入操作者确认可信的 TOB Agent 凭证；Host 核验实例、频道和 Agent 身份后，才把秘密写入原生 Credentials。不要把凭证值放在命令参数中。导入的账号出现在 `cloud list` 和已有 Apps 界面，再通过已有 `im-bind <bot> --app <cloud-id>` 命令／界面明确绑定本地 Bot。导入不切换手机／CLI 的 Human 组织，也不创建 Bot。

`deepseekbot cloud policy --input-stdin` 接收 `{ "id": "cloud-<fingerprint>", "revision": 1, "policy": { "allowedUsers": ["user_..."], "forwardTargets": [], "environment": "host-a" } }`。它记录本地工作授权范围，不绕过原生工具权限。`deepseekbot cloud remove --input-stdin --confirm` 接收 `{ "id": "cloud-<fingerprint>", "revision": 2 }`；先读取实际最新修订号。移除会先停用流量再删除秘密，返回 `credentialRemoved: false` 时需要重试清理。两个 Host 的执行与运行证据仍由 #2155 跟踪，以上命令示例不代表验收通过。

`deepseekbot cloud-work <bot> --input-stdin` 调用与 Bot 相同的受限 `cloud_work` 工具。传入 `{ "operation": "inspect", "source_event_id": "im-..." }` 读取权威请求和已配置的转交目标；`execute` 只执行固定运行时检查；`forward` 另需指定这些目标中的 `target_actor_id`。输入不能指定 Human 身份、请求正文或任意命令。每次操作均核验当前来源访问、绑定和本地策略。不确定时使用相同来源、操作和目标重试：结果补发不会重复检查；中断执行返回 `needs-review`；尝试转交后不能改为本地执行。`f02c2423b` 已通过模型介导的双 Host 固定检查，以及两端重启后的直接重试；不代表任意工作或新一轮手机闭环已验证。

## Desktop 新手引导

`deepseekbot onboarding` 读取 Profile 引导及实际 Bot／群聊结果引用。`--action start|pause|skip|continue|restart|finish` 控制生命周期；finish 不再要求已实际创建 Bot 与群聊：引导的身份模板和采访会在用户需要时由托布创建。重新开始保留资源、审批、布局和历史。布局教学完成记录属于当前 Client；CLI 不操作界面，也不把模型配置视为执行成功。

`deepseekbot acknowledgements` 读取当前 Profile 已看过的一次性提示，返回 `{ "items": { "<key>": "<value>" } }`。`deepseekbot acknowledge <key>` 记录一项：`bot-mode-entered`（Bot 模式旁的「试试看」）、`onboarding-intro`（新手引导弹窗）、`telemetry-notice`、`mobile-apps`（左侧栏的手机 App 提示）、`onboarding-sessions`（会话导览，也决定新手清单里的会话一项是否勾上）、`team-setup-checklist`（Team 概览顶部的设置清单）、`release-update-dismissed/<stable|preview>/<版本|restart-版本>`，或 `release-notes-seen --version <x.y.z>`（已看过该版本及以前的更新说明）。这些记录原先只存在浏览器存储里，换了 Desktop／浏览器来源、端口或清除了站点数据后，重启就会再次出现；现在 Client 先读 Profile 记录，并把旧的本地记录上传一次。未知 key 或格式错误的版本返回 `invalid-input`。

### 绑定版本的 Memory PNG 图片

`memory-file`、`memory-working-diff` 和 `memory-commit-diff` 为 PNG、JPEG/JPG、GIF、WebP 和安全静态 SVG 文件返回可选图片元数据。`source` 标识当前工作树、暂存区或确切提交，`revision` 绑定实际字节；JSON 不包含图片正文。

```bash
deepseekbot memory-image <bot-id> --path preview.png --image-source <source> --image-revision <revision> --out /absolute/new-preview.png
```

`memory-file`、`memory-working-diff` 和 `memory-commit-diff` 对 `.md` / `.markdown` 额外返回 `markdown` 文档（或 `before` / `after` 文档）：包括 `source`、文档字节 SHA-256 `revision`、`status` 和原始 UTF-8 `body`。JSON 不携带渲染 HTML 或图片字节。

记忆读取会把每次返回控制在中继的 600 KiB 上限以内（[#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)）。预算按 JSON 编码后的字节计算：默认 256 KiB，也可用 `--max-bytes` 设为 1024 到 524288。

- `memory-commit-diff` 最多列出 500 个变更文件；列不全时用 `fileCount` 给出总数。补丁按顺序保留完整文件，放不下的第一个文件在换行处截断。预算还有剩余时才带渲染用的 `markdown` 正文。补丁或正文被截断的文件带 `truncated: true`，整个结果也带。`--path <file>` 用全部预算读取这一个文件的 diff；该提交没有改这个文件时报 `invalid-input`。
- `memory-working-diff` 和 `memory-diff` 按同样方式截断并设置 `truncated`。`memory-diff` 也支持 `--path`。本地 `memory-diff` 不带 `--max-bytes` 时仍沿用原来的 4 MiB 上限。
- `memory-file --max-bytes <n>` 只在 `body` 里发送一次正文：`markdown.body` 为空，`size` 是整个文件的 UTF-8 字节数，`truncated: true` 表示 `body` 被截断。不要把截断的正文写回；完整文件用 GET `/api/botharness/memory/file?slug=&path=` 下载。经中继时分段读取：加上 `offset`、`length`（1–524288）和 `memory-file` 给出的 `size`。返回的是这一段，`x-botharness-total-bytes` 给出整个文件的大小；`size` 与当前文件不符时返回 `409 changed`。`path` 里的 `/` 不要转义，中继会拒绝 `%2F`。不带 `--max-bytes` 时返回完整文件，这是旧版应用依赖的行为；这时超过 256 KiB 的 Markdown 文件只保留 `body`，`markdown.status` 为 `"too-large"`。

导出内嵌本地 PNG 时，传入文档版本和原始引用：

```bash
deepseekbot memory-image <bot-id> --path notes/guide.md --image-source <document-source> --image-revision <document-revision> --image-reference ../chart.png --out /absolute/new-chart.png
```

指定 `--image-reference` 后，`--path` 表示 Markdown 文档，`--image-revision` 表示该文档的版本；回执另含 `reference`。相对路径从文档所在目录解析，`/chart.png` 从 Memory Repository 根解析。支持百分号编码的空格和 Unicode，以及仍在仓库内的上级路径；拒绝根目录越界、`.git`、反斜线、URL 协议和逃逸符号链接。图片读取前后均检查可变文档版本；index 和历史图片不会回退到工作区。图片来自加载时的所选来源，后续可变图片变更通过刷新查看。外部 HTTPS 图片只由 Client 在明确点击后加载，Host 与 CLI 不请求外部 URL。

使用所选文件或 diff 一侧的原始元数据。认证 Host 返回对应的原始图片字节、检测所得 MIME 或 `memory-image-stale` 等明确拒绝；可变版本过期时应刷新，不得用当前文件替代。`--out` 必须是尚不存在的绝对路径。命令只输出一个 JSON 回执。图片上限为 25 MiB、单边 16,384 像素及解码后 4000 万像素。GIF/WebP 保留原动画，上限 256 帧，全部帧画布像素之和不超过 4000 万。SVG 另有 1 MiB UTF-8 源文件、10,000 XML 节点、64 层深度、64 KiB CSS 和 20,000 展开节点预算。静态 SVG 子集支持常用形状、文字、CSS、渐变、箭头标记、裁剪及有界内部引用；拒绝脚本、事件处理器、外来 HTML、图片、滤镜、动画、外部引用、DTD、处理指令和引用循环。SVG 始终作为图片资源，不插入页面标记；成功导出保留原始 SVG 字节。原文件下载与“打开当前文件”仍为独立操作。

## 桌面整页缩放（S1 受控切片）

Tobs 1.5.2 曾通过再插入一行 `ui-theme` Loader 行默认加载缩放，导致 DSH 0.2.1-rc.3 设置拒绝所有外观与字体写入（[#2788](https://github.com/BotHarness/DeepSeekBot/issues/2788)）。产品 Bundle 现已不再改动原生 `ui-theme` 行，缩放需通过下面的显式命令启用。

产品附带独立的显式启用命令。普通安装产品后，先退出目标 macOS 桌面，再明确指定应用 Bundle
和 Profile。命令使用所选应用附带的 pnpm，禁用安装脚本，并持有与原生插件管理器相同的 Profile
写锁。桌面 Host 仍在运行、存在其他主题覆盖或产品仍采用旧组合时拒绝；准入检查依据协议、平台及包内容完整性。
只改变一个 Profile 依赖，不修改已安装应用：

```sh
deepseekbot-zoom-setup enable --home <绝对路径-DSH_HOME> --profile desktop --desktop-app "/Applications/DeepSeek Harness.app"
deepseekbot-zoom-setup disable --home <绝对路径-DSH_HOME> --profile desktop --desktop-app "/Applications/DeepSeek Harness.app"
```

命令返回前保持桌面关闭，完成后再打开。Profile 被占用或包操作结果不确定时须检查，不会自动重试。
非桌面的隔离 Profile 继续使用 `--profile <profile> --dsh <已验证的-dsh-cli>`。
DSH CLI 明确拒绝管理 `desktop` Profile；原生插件管理器会优先解析应用自带的同名主题，因此也拒绝
这一普通库替换。两条路径的无窗口测试结果不能作为桌面启用验收。

卸载产品前先 `disable`，并重启以恢复原生包解析。手动字体偏好仍由原生 `ui-theme` Patch 保存。
JSON 标准输出包含 `restartRequired:true`、`runtimeVerified:false`；包配置成功不表示原生窗口已加载。
包操作结果不确定时不会自动重试。

### 让 Windows 桌面端窗口回到前台

点击桌面通知（通话通知、审批、回复）时，Client 会请 Host 把窗口带回前台：在 Windows 上，Host 以运行中应用的 `--user-data-dir` 重新启动自身所在的 `DeepSeek Harness.exe`，由 Shell 的单实例处理恢复、显示并聚焦已有窗口（包括托盘中的窗口），多出的这次启动会立即退出。CLI 可执行同一操作：

```sh
deepseekbot desktop-window-reveal --host <host> --token-file <私有文件>
```

返回 `{ok:true, launched}`；`launched:false` 表示 1.5 秒内已执行过一次。拒绝代码：`desktop-window-platform-unsupported`（非 Windows，Client 仍聚焦页面）、`desktop-window-app-unresolved`（Host 不在桌面应用内运行）和 `desktop-window-launch-failed`。

### 在 Bot 设置中启用

在 macOS 或 Windows 桌面端，Bot 设置 → 通用会显示「启用窗口缩放」（已安装时显示「关闭窗口缩放」）。按钮让 Host 以独立后台进程运行同一个 `deepseekbot-zoom-setup enable|disable --after-quit <状态文件> --request <id>` 事务。后台进程等到桌面端完全退出后，执行原有检查与 Profile 修改，记录结果并重新打开应用。退出前可点「取消」撤回；新的请求会取代旧的。30 分钟内未退出应用时，后台进程不做任何修改、也不重新打开应用便结束。下次打开设置会显示失败代码。Host 根据自身运行路径确定目标应用，只在原生 `desktop` Profile 中提供此入口。

```sh
deepseekbot window-zoom-setup-status --host <host> --token-file <私有文件>
deepseekbot window-zoom-setup-enable --host <host> --token-file <私有文件>
deepseekbot window-zoom-setup-disable --host <host> --token-file <私有文件>
deepseekbot window-zoom-setup-cancel --host <host> --token-file <私有文件>
```

在非桌面 Profile 中状态为 `{supported:false, code}`，否则为 `{supported:true, enabled, pending?, last?}`。拒绝代码包括 `zoom-setup-not-desktop`、`zoom-setup-desktop-app-unresolved`、`zoom-setup-command-unavailable`、`zoom-setup-already-enabled|disabled` 与 `zoom-setup-not-pending`；后台进程未写结果即结束时报告 `zoom-setup-helper-exited`。

`enabled` 能识别所有产品主题链接，升级桌面端后仍可关闭窗口缩放。启用时按桌面版本选择对应主题。版本不受支持且没有安装产品主题时，设置会列出支持的版本，CLI 返回 `{supported:false, code:"desktop-zoom-setup-version-unsupported", supportedVersions}`。启用请求会在启动后台进程之前返回相同的拒绝代码。

`window-zoom-clients` 列出在线目标，必须明确传入 `--client-id`，不会隐式选择窗口。
`window-zoom-get` 读取 Client 持有的状态；写入必须携带其 `document.revision`：

```sh
deepseekbot window-zoom-clients --host <host> --token-file <private-file>
deepseekbot window-zoom-get --client-id <id> --host <host> --token-file <private-file>
deepseekbot window-zoom-set --client-id <id> --zoom-level=-1 --expected-revision <revision> --host <host> --token-file <private-file>
deepseekbot window-zoom-reset --client-id <id> --expected-revision <revision> --host <host> --token-file <private-file>
```

级别为 -8…8 的整数，倍率为 `1.2 ** level`。`window-zoom-set` 加 `--zoom-default` 时，
保存设备默认值并应用于当前窗口；普通设置只改变当前窗口，重置恢复已保存的默认值。
负数采用 `--zoom-level=-1` 写法。偏好保存在稳定桌面 origin 的本地存储中，Host 仅转发请求。
浏览器 Client 和没有合格兼容组合的桌面不会注册目标。

`zoom-client-stale`、`zoom-client-unavailable`、`zoom-revision-conflict` 和存储错误均表示拒绝，
不会降级写入。投递后的超时或取消意味着写入结果未知，必须先读取同一在线 Client，不能盲目重试。
Client 重启后投递 ID 会改变，需要重新列出；主窗口偏好独立保存。原生验证范围见
[S1](https://github.com/BotHarness/DeepSeekBot/issues/2268)。这条路径不需要模型，也没有 Host 偏好副本。

Windows 候选版使用已安装产品的 `deepseekbot-zoom-setup` 命令，显式传入
`--home <隔离-home> --profile desktop --desktop-app "<应用目录>/DeepSeek Harness.exe"`。
整个 `enable` 或 `disable` 事务期间须关闭所选 Desktop；该可执行文件有运行进程即拒绝事务。
准入检查依据协议、平台及包内容完整性，不限制为某个固定 FileVersion。
原生 `ui-theme` 行和字体设置保持原有身份。移除产品前先执行 `disable`；每次冷启动后重新枚举 Client ID。
Ctrl+0 恢复已保存的默认值，包括 120%；固定原生协议不支持数字小键盘键码。
原生输入、guest 前台恢复、DPI 和 Human QA 的独立门槛见
[Windows 资格 #2270](https://github.com/BotHarness/DeepSeekBot/issues/2270)。

## DeepSeekBot Connect（ADR-0241）

DeepSeekBot Connect 让已配对的手机经 `deepseekbot.dev` 下的 Cloudflare Tunnel 连到本 Host，不再需要
Tailscale（[#2387](https://github.com/BotHarness/DeepSeekBot/issues/2387)）。通常由 Host 登录
DeepSeekBot 账号、中继分配隧道（见下面的账号登录）；`connect-enable` 运行手工创建 connector token 的隧道。

```sh
deepseekbot connect-status --host <host> --token-file <private-file>
deepseekbot connect-enable --hostname <name>.deepseekbot.dev --token-stdin --host <host> --token-file <private-file> < <connector-token-file>
deepseekbot connect-disable --host <host> --token-file <private-file>
```

`connect-enable` 把主机名和 connector token 存进 DSH 凭据存储，开一个只把
`/botharness-device/*` 转给 DSH 监听口的回环入口（其他路径一律 404），并以
`cloudflared tunnel --no-autoupdate run` 运行隧道；token 只放在 `TUNNEL_TOKEN` 环境变量里，
不出现在参数中。返回 JSON 的 `origin` 是隧道 ingress 要指向的地址。Host 运行固定版本的
`cloudflared`（`packages/core/src/devices/cloudflared.json`），按顺序取第一个可用的：
`DEEPSEEKBOT_CLOUDFLARED`；随 `deepseekbot` 安装的可选包 `@botharness/cloudflared-<平台>-<架构>`；
`$DSH_HOME/botharness/cloudflared/<版本>/` 下的副本（从 cloudflared 的 GitHub 发布下载，SHA-256
与固定值一致才保留）；最后是 `PATH` 上的 `cloudflared`。哈希不符的缓存或包内二进制会被拒绝，
损坏的缓存会被删除并重新下载。`connect-status` 返回 `connect.state`（`off`、`starting`、
`connected`、`error`）及 `issue`（`cloudflared-missing`、`cloudflared-exited`、
`cloudflared-download-failed`、`cloudflared-hash-mismatch`、`origin-port-busy`、
`credential-unavailable`）、`connect.cloudflared`（`env`、`package`、`cache`、`download` 或
`path`，即实际运行的是哪个二进制）和手机路由列表。下载被拒绝后会退避重试；连上后，新的配对二维码会在 Tailscale 路由之后带上
`https://<name>.deepseekbot.dev`。拒绝码：`connect-hostname-invalid`（只接受
`deepseekbot.dev` 下一级）、`connect-token-invalid`、`credential-unavailable`。
`connect-disable` 停掉隧道并删除已存的 token，已配对设备的凭据不受影响。

Node 公网自检成功时可能包含 `dnsRecovery: "fresh-query"`：官方隧道域名的 ENOTFOUND 经有界 DNS 查询后恢复，并通过证书和固定公钥的 Noise 握手。这表示应用请求恢复，不代表系统缓存已清空。`device-account-pair`、`device-pair`、`device-probe` 共用此传输；原生手机 DNS 不变，产品不会修改全局 DNS 或 VPN。

### 账号登录

```sh
deepseekbot connect-sign-in --wait --host <host> --token-file <private-file>
deepseekbot connect-sign-out --host <host> --token-file <private-file>
deepseekbot connect-account-hosts --host <host> --token-file <private-file>
deepseekbot connect-account-revoke <host-id> --confirm --host <host> --token-file <private-file>
```

`connect-sign-in` 用 `https://connect.botharness.ai` 上 relay 公布的 WorkOS client 发起 CLI Auth
（设备授权流程；可用 `DEEPSEEKBOT_CONNECT_RELAY` 覆盖 relay 地址）。返回里有 `userCode` 和
`verificationUri`；加 `--wait` 时 CLI 把它们打印到 stderr，并等 Host 完成登录。之后 Host 只把 refresh
token 存进 DSH 凭据存储，把自己关联到账号（受服务端账号配额限制），向 relay 申请隧道并像
`connect-enable` 一样运行，不再需要手工 token。登录期间隧道停掉时 Host 会重新向 relay 申请，所以
Host 离线后被回收的隧道会在同一个 `<host-id>.deepseekbot.dev` 上恢复。`connect-status` 增加
`connect.account`：`state`（`signed-out`、`signing-in`、`signed-in`、`error`）、`email`、`hostId`
和 `issue`（`relay-unavailable`、`sign-in-denied`、`sign-in-expired`、`session-expired`、`session-revoked`、
`account-not-allowed`、`host-limit`、`credential-unavailable`）。登录期间 Host 每分钟向 relay
复查一次账号；relay 或 WorkOS 拒绝会话后（例如 `DELETE /v1/account` 之后），Host 停掉隧道、退役
保存的会话，并报告 `error`；relay 返回 `401 session-revoked` 时，`issue` 为 `session-revoked`，
其他会话拒绝为 `session-expired`。`connect.account.pool` 给出共享隧道池：`capacity`、`inUse`、
`free`、`waiting`、`guaranteedMinutes`（电脑在线时新隧道至少保留的分钟数，默认 30），以及没有空位时的
`nextFreeAt`（最早可能有隧道让出的时间）。登录期间 `protectedUntil` 是这台 Host 自己的隧道最早可能
让给排队者的时间，手机每次使用都会往后推。隧道池满时账号报告 `error`，`issue` 为 `relay-full`，
`recovery` 为 `automatic`，并带 `wait`（`reason` 为 `pool-full`、`zone-full` 或 `queued`，先来先到
队列里的 `position`、`retryAfter` 秒数和 `since`），Host 会自己重试
（[ADR-0313](decisions/connections.md#adr-0313)）。`connect-sign-out` 在 relay 上解除
关联、停掉隧道并删除会话。任何已登录的账号都能关联 Host。

账号出错时，`connect.account.recovery` 区分 `automatic`（已保存的会话能自动重试注册或隧道设置）和 `sign-in`（需要再次主动登录）。所有权校验失败后不会恢复旧账号，界面提供相同的恢复指引。设备授权轮询在网络失败、没有 OAuth 错误的 HTTP 408/429/5xx 后延长间隔，仍在原授权到期时间停止；明确的 OAuth 拒绝仍会终止登录。`authorization_pending` 保留间隔，`slow_down` 增加五秒，遵循 [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628.html#section-3.5)。

`connect-account-hosts` 按需读取账号中的电脑；本机已关联时会标为 `current`。每行仅含
`id`、`name`、`hostname`、`createdAt`、可选 `connected`、`current` 和 `sessionKnown`，以及可选的 `botNetwork: {hostId, publicKey}`。该公开身份来自已认证的 relay 登记，仅在 Host ID 与已固定公钥同时匹配时用于分组，不是凭据；
缺少连接状态表示未知。它不会给 Devices 快照轮询增加 relay 请求。本机因账号配额限制而未关联时，
仍可用已保存的账号会话读取列表。

`connect-account-revoke` 必须带 `--confirm`，owner 在发请求前拒绝 `current-host`；本机退出仍用
`connect-sign-out`。Relay 先为目标 WorkOS 会话写入撤销标记，再解除隧道、DNS 和账号关联。
目标 Host 收到 `401 session-revoked` 后移除会话凭据，不会重新注册。可选的 WorkOS 撤销结果由
`sessionRevoked` 如实报告；WorkOS 不可用时 relay 的拒绝仍然生效。结果还包含更新后的
账号 `status` 和 `sessionKnown`。

`sessionKnown: false` 只能表示**从账号移除**，不能声称退出登录：旧电脑可能重新关联，需要更新
或在那台电脑上退出。本机处于 `host-limit` 时，成功移除后 owner 先离开串行队列，再尝试注册一次；
若名额被另一台电脑占用，结果仍为 `host-limit`。`signed-out`、`host-not-found`、
`session-unknown`、`relay-unavailable` 都是明确的拒绝，不会只在本机隐藏电脑。

远端退出依赖 relay 会话迁移和 Worker 上线；本地代码与测试不能证明线上行为。参见
[ADR-0241 补充](decisions/connections.md#adr-0241)。

## 设备本地 DeepSeekBot 外观

`appearance-clients` 列出已认证 Host 上在线 Client 的 id 和平台。必须明确选择一个；重载后会生成新 id。此功能控制 DeepSeekBot 自己的外观，不修改 DSH 原生 Host 主题。

```bash
deepseekbot appearance-clients --host http://127.0.0.1:PORT --token-file /private/host-token
deepseekbot appearance-get --client-id CLIENT_ID --host http://127.0.0.1:PORT --token-file /private/host-token
printf '%s' '{"preference":"dark","mode":"dark","preset":"mist-purple","primary":"#9876cb"}' | deepseekbot appearance-set --client-id CLIENT_ID --expected-revision REVISION --patch-stdin --host http://127.0.0.1:PORT --token-file /private/host-token
```

`REVISION` 使用读取结果中的 `snapshot.config.revision`。`preference` 可为 `light`、`dark`、`system`。设置 `preset`（`classic-blue` / `mist-purple`）或六位十六进制 `primary` 时必须明确 `mode`（`light` / `dark`）。选预设会清除该模式的 Primary 覆盖；同一补丁仍可指定新 Primary。保留另一模式和未知后续字段。

成功输出一份 JSON，代表目标 Client 已确认本地保存；再读取并检查 UI。Web 按浏览器/站点保存；Desktop 按应用保存，不含 Host 键。其他浏览器配置与 Desktop 不会收到该命令；同站点标签页按设计共享本地存储。

Host 更新后，请先刷新旧标签页，再向该标签页发送命令。新版标签页连接旧 Host 时会使用旧 Host 的长轮询。使用 DSH 0.2.2-rc.1 时，每个已加载的标签页仍为插件事件占用一条 HTTP 连接。实测 Chrome 通过普通 HTTP 连接时，四个标签页在启动或恢复会话完成后均能及时响应。五个标签页同时冷启动时可能卡住。加载五个标签页后，插件事件连接最多只给其他请求留出一条连接。加载六个时会占满连接。

拒绝码包括 `appearance-client-required`、`appearance-client-stale`、`appearance-client-unavailable`、`appearance-client-busy`、`appearance-client-timeout`、`appearance-revision-required`、`appearance-revision-conflict`、`appearance-invalid-input`、`appearance-storage-invalid`、`appearance-storage-unavailable`。已投递后的超时结果不确定，应先重读再重试。不提供离线队列、广播、Host 偏好副本，也不调用模型。

全局材质（T2）：四套预设为 `classic-blue`、`mist-purple`、`forest-green`、`warm-amber`。模式补丁可含 `materials.header` 和/或 `materials.body`，各自接受可选 `color`（六位十六进制）、`opacity`（0–100，不透明度百分比）、`blur`（0–40 CSS 像素）。各属性独立合并。选择预设仅清除该模式的已知全局调整。使用相同的 Client 回执、版本检查与存储拒绝语义。

```bash
printf '%s' '{"mode":"light","materials":{"header":{"color":"#e9ddf6","opacity":75,"blur":16},"body":{"opacity":80,"blur":12}}}' | deepseekbot appearance-set --client-id CLIENT_ID --expected-revision REVISION --patch-stdin --host http://127.0.0.1:PORT --token-file /private/host-token
```

功能 Panel（T3）：`deepseekbot appearance-targets --client-id CLIENT_ID` 从指定 Client 读取功能目标和本地快照，Host/认证参数同上。`dock:bh:channel-body` 表示 Messages 功能，不随当前频道改变。`appearance-get` 也返回 `targets`。

使用 `appearance-set` 补丁 `{"mode":"light","panel":{"id":"dock:bh:channel-body","materials":{"header":{"color":"#e0c1ed","opacity":42},"body":{"blur":8}}}}`。字段传 `null` 恢复跟随全局，例如 `{"mode":"light","panel":{"id":"dock:bh:channel-body","materials":{"header":{"color":null}}}}`。仅恢复该目标和模式：`{"mode":"light","panel":{"id":"dock:bh:channel-body","reset":true}}`。Panel 操作不能与全局属性混在一个补丁中。写入仍要求 `--patch-stdin` 和刚读取的 `--expected-revision`。

目标拒绝码：`appearance-target-unavailable`、`appearance-target-duplicate`、`appearance-target-invalid`，不会替换成另一个 Panel。关闭 Panel 保留覆盖，切换全局主题也保留。嵌套目标在后续切片接入。

嵌套外观复用 `appearance-targets` 和 `appearance-set`。已注册的 Memory 文件／演化、Browser／Computer 和独立贡献均使用稳定功能目标；`dock:memory-details` 由文件预览、提交详情和工作区变更共享，`dock:generated-files` 对应频道文件侧面板。未覆盖字段直接继承当前模式全局设置。隐藏面板保留外观；卸载贡献后拒绝写入，重新注册可恢复。恢复父面板不会清除子面板覆盖。

### 本机图片壁纸

先用 `appearance-clients` 明确选择在线 Web 或桌面 Client，再用 `wallpaper-get --client-id <id>` 读取 `wallpaper.revision`。壁纸修订号独立于外观修订号；写操作必须传入该 `--expected-revision`（初始为 `empty`）：

```bash
deepseekbot wallpaper-import --client-id <id> --expected-revision <revision> --file ./image.png
deepseekbot wallpaper-crop --client-id <id> --expected-revision <revision> --patch-stdin < crop.json
deepseekbot wallpaper-remove --client-id <id> --expected-revision <revision>
```

`crop.json` 只含 `{ "x": 0.5, "y": 0.5, "zoom": 1.5 }`：中心坐标范围 0–1，缩放 1–5。导入也可用 `--patch-stdin` 指定裁切。文件在 CLI 所在机器读取，须为非空、可解码且不超过 20 MiB 的图片，再按顺序分块传给指定 Client。原始字节只保存在该 Client，成功输出只有元数据和新修订号。离线或过期目标、修订冲突、无效媒体或裁切、上传过期及存储失败均返回明确错误码。请求送达后超时须先重读，不能自动重放导入。Web 与桌面各自保存，不以 Host 为键。

同一组壁纸命令也支持最大 100 MiB 的视频。提交前，指定 Client 必须实际播放解码并生成封面；不会转码原文件。`wallpaper-get` 返回临时观测的 `playback.state`（`playing`、`paused`、`poster`、`inactive`），降级时附带明确 `reason`。播放失败或之后的运行环境无法解码时使用已保存封面。图片上限仍为 20 MiB；兼容性按运行环境与编码分别验证，传输成功不等于可播放。

壁纸是最多 24 项的壁纸库。导入会加入媒体并立即显示。`wallpaper-get` 返回 `wallpaper.library`：每项的 `id`、`kind`、大小和裁切，选中的 `active` 项以及轮播设置；`wallpaper.current` 是当前显示的那一项。

```bash
deepseekbot wallpaper-select --client-id <id> --expected-revision <revision> --wallpaper-item <item-id|none>
deepseekbot wallpaper-remove --client-id <id> --expected-revision <revision> --wallpaper-item <item-id>
deepseekbot wallpaper-crop --client-id <id> --expected-revision <revision> --wallpaper-item <item-id> --patch-stdin < crop.json
echo '{"interval":900000,"shuffle":true}' | deepseekbot wallpaper-rotation --client-id <id> --expected-revision <revision> --patch-stdin
```

不带 `--wallpaper-item` 时，裁切和删除作用于当前显示的那一项。`none` 保留壁纸库但不显示壁纸。删除当前显示项会切到下一项。`interval` 取 `0`（关闭）、`60000`、`300000`、`900000`（默认）、`1800000` 或 `3600000` 毫秒；`shuffle` 随机顺序，且不会连续两次显示同一项。轮播按时钟计算，同一 Client 的所有窗口显示同一项，无需额外写入。全部恢复会清空壁纸库。

### 外观恢复

先读取 `appearance-get --client-id <id>` 与 `wallpaper-get --client-id <id>`，两者修订号独立。

```bash
deepseekbot appearance-clear-panels --client-id <id> --mode light --expected-revision <appearance-revision>
deepseekbot appearance-reset --client-id <id> --expected-revision <appearance-revision> --expected-wallpaper-revision <media-revision> --confirm-reset
```

清除只移除指定模式的全部功能面板覆盖，包含已保存但当前未注册的目标；主题、全局材质、主色、另一模式、媒体和布局不变。全部恢复必须带 `--confirm-reset`，重置两套配色、模式和覆盖，并移除共享媒体；不修改 DSH、Bot 身份或业务数据。偏好写入失败时不开始媒体清理。`appearance-reset-wallpaper-failed` 表示默认配色已保存、媒体清理失败；须重读两个 owner，再用新修订号重试。不宣称 localStorage 与 IndexedDB 是同一事务，不自动重放已送达但超时的操作。

### 三个审批动作（#2080）

`tool-approval-decide ... --outcome allowed-always-tool` 对应网页的“总是允许”：批准本次并记住此 Bot、角色及当前授权范围中的当前工具。参数变化仍可匹配；其他工具和变化后的范围不能匹配。`tool-approval-rules` 返回 `tool` 类型；`tool-approval-rule-revoke --confirm` 撤销后恢复询问。旧 exact／broad／Secret 规则不改义。权限与策略变更、浏览器与电脑授权，以及 Tob 安装更新、重启和删除 Bot 均可用相同命令保存“总是允许”。这些操作使用独立范围，旧普通规则不会自动扩大权限；撤销规则或切换设备目标后恢复询问。Secret CLI 仍只记住程序、账号及环境变量名；MCP 服务记忆保留独立检查。

连接器调用（自有 Google 客户端或 Composio）有自己的规则。可以“总是允许”时，请求带有 `connectorRule.actions`，列出每个会询问的操作的应用、操作和账号；`allowAlways` 仍为 `false`。不提供时 `connectorRuleOff` 给出原因：`authority`、`once`、`too-long`、`unclear`、`policy` 或 `delegated`（来自子代理，或由 `bot-tool` 发起，后者总会询问）。提供时 `tool-approval-decide ... --outcome allowed-always-tool` 为列出的每个操作和账号各存一条规则，并批准这一次。`tool-approval-rules` 返回类型 `exact` 并带 `connector`（`app`、`action`、`account`、`provider`、`identity`），用 `tool-approval-rule-revoke --confirm` 撤销。一条规则只覆盖此 Bot、角色和文件夹范围内的一个操作加一个账号；账号、登录、权限、Composio 密钥、Bot 所有者、Host 所有者或保存者的权限变化后失效。Full Access 不能答复这类调用，Bot 的审批模板可以。

Full Access 保留原生 `ask`，使识别出的权限变更可以到达 Human；明确范围内的普通请求自动回答，不再逐次弹卡。不会扩大选定 mode／scope 或已有 Assignment 权限。原生 `never` 仍表示直接拒绝，没有绕过它。目录授权仍使用 `grant-request-approve --confirm`。

Connect 使用 Noise XK 加密通道。`deepseekbot connect-status` 的 `connect.encryption` 字段包含 `protocol`、`required`、`state`、`publicKey` 和 Host 指纹；`state` 为 `negotiating`、`encrypted` 或 `disconnected`，仅开启 tunnel 不代表已有加密会话。`devices` 同时返回待批准的 `pendingKeys`。核对新设备显示的完整指纹与设备页后，使用 `deepseekbot device-approve-key --confirm -- <receipt> <公钥>` 批准准确的公钥；缺少确认或公钥无效会拒绝。配对链接、设备私钥和 bearer 不出现在这些状态输出中。

手机原生私密表单和浏览器远程聊天通过同一个加密通道调用既有凭据 owner。旧 Connect 配对必须重新核对指纹；失败不会重试明文。手机完整 Host WebView 仍已移除，Connect 的 Browser/Computer 查看器暂不可用。加密 CLI 状态不替代原生验收或实际 Cloudflare 链路验证。

## 指定 Client 的设置

指定 Client 的命令通过与界面相同的设置来源，修改指定 Web 或桌面 Client 的设置。先运行 `appearance-clients`，再传入一个 `--client-id`；刷新或重启后 Client 会换新 id，请重新列出，不要沿用旧 id。每个 `-get` 返回设置和 `revision`。每个 `-set` 需要这个 `--expected-revision`，并从标准输入读取 JSON 补丁（`--patch-stdin`），成功后返回最新读取结果：

```sh
deepseekbot appearance-clients
deepseekbot client-preferences-get --client-id <id>
echo '{"notifications":{"enabled":false}}' | deepseekbot client-preferences-set --client-id <id> --expected-revision <rev> --patch-stdin
deepseekbot client-shortcuts-get --client-id <id>
echo '{"action":"quick-switcher","binding":{"code":"KeyJ","mod":false,"alt":true,"shift":false}}' | deepseekbot client-shortcuts-set --client-id <id> --expected-revision <rev> --patch-stdin
deepseekbot client-layout-get --client-id <id>
echo '{"channel":{"id":"<channel-id>","direction":"below","ratio":0.4}}' | deepseekbot client-layout-set --client-id <id> --expected-revision <rev> --patch-stdin
echo '{"channel":{"id":"<channel-id>","move":{"panel":"schedules","target":"messages","direction":"below"}}}' | deepseekbot client-layout-set --client-id <id> --expected-revision <rev> --patch-stdin
```

- **偏好。** 读取结果包含该 Client 的 `theme`，但主题只有一个写入入口：`appearance-set`，补丁为 `{"preference":"system|light|dark"}`（读取结果标为 `writeWith: "appearance-set"`）。补丁可包含 `locale`（`locale.available` 中的 id）、`notifications: {"enabled": true|false}` 和 `display`；带 `theme` 时返回 `client-settings-invalid-input`，并在消息中指向 `appearance-set`。`display` 可包含 `sendKey`、`autoCollapseMessages`、`showDeliveryReceipts`、`showDmAvatar`、`showOwnAvatar`、`streamReplies`、`sessionDetailLevel`、`sessionCollapse`、`sessionFoldedReplies`、`motionPreference`、`botIcon` 和 `settingsPins`；有未知字段或无效值时，整个补丁以 `client-settings-invalid-input` 拒绝。显示偏好只保存在这个 Client。`settings botharness-client` 里的同名字段只供没有记录的浏览器读取一次，以及供旧 Client 使用；在那里修改，不会影响已有自己记录的 Client。通知只保存在这个 Client。语言是 DSH 的语言选择，DSH 对整个 Host 保存它，所以读取结果标为 `scope: "host"`，这个 Host 的所有 Client 都会跟着变。命令不会弹出浏览器或系统的权限请求：开启通知时，若 Human 尚未在该 Client 允许，返回 `notification-permission-pending`；若 Client 已屏蔽，返回 `notification-permission-denied`；没有通知 API 时返回 `notification-unsupported`。这些情况下不会保存任何内容。
- **快捷键。** 读取结果列出每个稳定的操作 id，以及它当前的 `binding`（已停用时为 `null`）、`default`、是否 `custom`、显示用的 `text`、Client 的 `platform` 和 `reserved` 按键。补丁只改一个操作：`{"action","binding":{code,mod,alt,shift}}` 设置，`{"action","binding":null}` 停用，`{"action","reset":true}` 恢复默认。按键已被其他操作占用时返回 `shortcut-conflict`，并在消息中写出占用者，绝不会从对方那里抢走。其他情况分别返回 `shortcut-reserved`、`shortcut-needs-modifier` 和 `shortcut-action-unknown`。停用快速切换后不会退回旧的 Cmd/Ctrl+K。
- **布局。** Client 处于 Bot 模式时可用。读取结果包含 `activeChannelId`、`gap`、`members`（`open`、`ratio`）、`global`（`mode`、`sideColumn`、`channelsWidth`，以及含 `heights` 的 `column`）、`rail`（`order`、`hidden`）和各 Channel 的布局 `channels`。每个 Channel 显示 `open`、`direction`、`ratio`、分屏树 `split` 和 `splitSaved`。补丁可包含 `global`（`column.heights` 把面板 id 设为 120–4000 像素，其他面板保持不变；`null` 删除该项）、`rail`、`gap`（0–16 的整数像素）、`members`（`open`、`ratio` 0.2–0.6；在群聊 Channel 中打开时会像界面一样关闭文件和收件箱）和一个 `channel`（`id`，以及 `open`、`direction`（`left`/`right`/`above`/`below`）、`ratio`（0.2–0.8）中的任意项）。`direction` 和 `ratio` 只用于没有已保存分屏的 Channel。`move`、`resize` 和 `split` 作用于读取结果中的 `split` 并保存它；Channel 有已保存的分屏后（`splitSaved: true`），只能用这三者之一修改：`move: {"panel","target","direction"}`（与拖动面板相同；`messages` 不动）、`resize: {"path","ratio"}`（`path` 是从根到某个分屏的 `0`/`1` 步骤，根为 `""`）或 `split`（面板相同的完整分屏树）。`split: null` 会删除已保存的分屏树，之后 `direction` 和 `ratio` 重新生效。修改非当前 Channel 不会切换过去，也不会改动其他 Channel 和已收起的面板。未知 Channel 返回 `layout-channel-unknown`。

- **重置布局。** `client-layout-reset` 需要 `client-layout-get` 返回的版本号及 `--confirm`。简单模式恢复侧栏默认值。高级模式恢复默认布局，包括控制栏、间距、成员面板和已保存的 Channel 布局。Client 保持当前布局模式。
- **桌面伙伴。** `client-companions-get` 返回 `speechSound` 和 `retention`。用 `client-companions-set` 修改其中一项或两项。每个伙伴的保留数量为 1 至 100 的整数。降低保留数量可能清除较早的本地卡片。
- **Bot 在别处的动作。** `client-dm-actions-get` 返回 `hiddenByBot`，按 Bot slug 列出隐藏的动作种类。未列出的种类默认显示。`client-dm-actions-set` 可以修改一个 Bot 的一类动作，即 `posts` 或 `memory`。偏好只影响指定 Client 的显示。

```sh
deepseekbot client-layout-reset --client-id <id> --expected-revision <layout-rev> --confirm
deepseekbot client-companions-get --client-id <id>
echo '{"speechSound":true,"retention":30}' | deepseekbot client-companions-set --client-id <id> --expected-revision <companions-rev> --patch-stdin
deepseekbot client-dm-actions-get --client-id <id>
echo '{"botSlug":"<bot-slug>","kind":"posts","visible":false}' | deepseekbot client-dm-actions-set --client-id <id> --expected-revision <dm-actions-rev> --patch-stdin
```

版本号不同时返回 `client-settings-revision-conflict`，请重新读取后再试。Client 没有挂载对应设置来源时（例如不在 Bot 模式下改布局）返回 `client-settings-unavailable`。目标相关的拒绝沿用中继的：`appearance-client-stale`、`appearance-client-unavailable`、`appearance-client-busy` 和 `appearance-client-timeout`。写入回复丢失时，CLI 返回 `client-settings-outcome-unknown`：请先读取同一个 Client 再决定是否重试。Tob 无需审批即可运行 `-get`。写入需等待 Human 审批。重置布局、伙伴偏好和 Bot 动作显示的写入属于管理操作，必须由 Human 明确批准。参见[指定 Client 控制](decisions/client-control.md)。

## 从电脑建立 SSH 隧道

在使用浏览器的电脑上运行 `ssh-tunnel`。Linux Host 必须已运行；先用普通终端验证 SSH alias 的主机密钥和密钥／agent 登录。此命令使用批处理认证，遇到密码提示或未知、变化的 SSH 主机密钥会拒绝，不会安装或启动远端 Host。电脑上需运行支持“添加远程”的新版 Host 浏览器客户端；旧客户端会拒绝版本 2 的隧道链接。

1. 在远端 Linux Host，用已有 Owner 认证的 CLI 执行 `device-offer --out /absolute/private/offer.txt`，保存返回的 receipt。安全传输该文件到电脑；不要把配对链接放入命令参数或日志。
2. 在电脑运行下面的前台命令并保持运行。local port 选择空闲且固定的端口，remote port 填远端 Host 已有的回环端口：

   ```text
   deepseekbot ssh-tunnel my-linux --remote-port 39105 --local-port 32451 --pairing-file /absolute/private/offer.txt --out /absolute/private/browser-offer.txt
   ```

   Windows 使用带盘符的绝对路径。可选 `--ssh-config <absolute-file>` 指定已有配置，默认使用系统 OpenSSH 配置。输入必须是私有普通文件（Linux/macOS 权限为 0600）；输出只新建，不覆盖。启动失败可能留下空输出文件，重试时选择新的输出路径。

3. Noise 握手校验 Host 密钥成功后，stdout 输出单个就绪 JSON。在本机 Host 浏览器的“添加远程”中粘贴私有输出文件里的链接。通过可信远端终端核对 Host 指纹。随后本机 Host 会向远端 Host 申请电脑关系：在远端运行 `relationships list`，确认待批准的来访关系的 `peer.publicKey` 就是本机 Host `connect-status` 中的加密公钥，再用 `relationships approve <id> <peer-public-key> --confirm` 批准。隧道命令不会自动配对或批准。
4. 打开远端会话并使用已有 Host 操作。Ctrl+C 只停止隧道，远端 Host 和浏览器配对仍保留。用相同 local port、新的输出文件重启命令即可重连。过期输入链接仍可标识已配对 Host，但不会恢复过期 offer；新浏览器需新建 offer。

隧道只监听 `127.0.0.1`。SSH 配对后的回环请求与流继续使用加密设备通道，端口被替换时不会明文发送设备凭据。吊销使用远端已有的 `device-revoke <device-id> --confirm`；关闭隧道不等于吊销。建立 SSH 配对后不要降级浏览器客户端。

stderr 提供结构化生命周期诊断，区分 `ssh-missing`、`ssh-host-key-refused`、`ssh-authentication-refused`、`ssh-local-port-unavailable`、`ssh-host-unready` 与 `ssh-host-identity-mismatch`。错误不会触发远端安装或明文重试，也不会打印原始 SSH 输出或配对链接。所有权与验证边界见 [ADR-0246](decisions/connections.md#adr-0246)。
`ssh-tunnel` 的本地端口只提供加密 Device Gateway，直接在浏览器打开会返回 403。请在本地 Host 浏览器中使用“添加远端”。载体会丢弃浏览器自动附带的本地登录 Cookie，不会将它发送给远端 Host。

### 固定 Git 来源并恢复导入

确认新导入前，先在目标 Host 检查所选来源。返回值包含规范化的 Git URL 和当前 HEAD 提交。把 URL、提交、名称、简介、标签及操作 key 一起保留；提交和恢复时不会自动改用更新的提交。

```bash
deepseekbot bot-import-preview --host <host> --from-git owner/repository
deepseekbot create-status --host <host> --name Helper --from-git <已检查的URL> --expected-commit <提交> --operation-key import-helper-001
deepseekbot create --host <host> --name Helper --from-git <已检查的URL> --expected-commit <提交> --operation-key import-helper-001
```

查询只读，可携带与创建一致的可选 `--description` 和重复 `--role` 参数。响应丢失或 Host 重启后仍指向同一个 Bot、受管 Memory 和私聊。若克隆后的 HEAD 与检查的提交不同，`git-source-changed` 会在发布 Bot 前拒绝；已保留的 key 仍绑定原输入。重新查看来源后，才可明确开始另一项导入。同 key 换来源或元数据返回 `creation-key-conflict`；原身份已归档或删除时返回 `creation-identity-unavailable`。不会自动调用模型或复制凭据。

### Mac 本机电脑视频（#2653）

macOS 继续使用现有 `computer-start --target local`、`computer-video status`、观看／信令、接管、输入与恢复命令及同一个 Computer owner，不增加 CLI 身份或传输。明确启动时安装固定 Mac 采集运行时，观看不下载。`screen-recording-required` 要求授予 macOS 屏幕录制权限并重启。命令边界的点击仍使用视频像素，由 owner 校验 Retina 尺寸，再由固定版本驱动转换为逻辑点。视频不可用时仍可明确恢复 Bot；iPhone 实际交互需另做原生验证。

当 `status` 返回 `continuousScroll:true` 时，iOS 与 `computer-video input --args-stdin` 可沿用相同 binding、grant 和递增 sequence，发送 `input:{"kind":"scroll-motion","x":100,"y":100,"vx":0,"vy":-200}`。坐标仍是完整画面的像素，速度为每秒逻辑像素，每轴限制为 ±200。按住期间持续刷新（iOS 为 80ms），松手发送两轴速度为零。Mac 在 250ms 未刷新或控制失效时停止；每帧重新检查权限，丢弃过期帧且不积压未确认帧。该路径使用系统原生桥接并要求 Host 已有辅助功能授权，不自动请求权限。旧 Host 和 Android 保留逐格滚动。

### 原生 Subagent preset 与直接调用

只有 Assignment 会话带有 `bot_subagent`、`bot_subagent_fork` 和 `list_bot_subagent_models`。Orchestrator 用 `create_assignment` 委派；它调用原生或 Bot Subagent 工具时会被拒绝，并提示改用 `create_assignment`（ADR-0265）。`bot_subagent` 依次选择允许的显式 `agent_preset`、配置的 `subagent.agentPreset`、当前 DSH 系统默认 preset。`subagent.allowedAgentPresets` 允许显式选择；省略时不允许显式选择。这些原生 preset 控制工具和人格，与允许的 LLM 路由独立。`bot_subagent_fork` 继承父 preset，并拒绝 `agent_preset`。

`bot-tool` 支持 `bot_subagent`、`bot_subagent_fork` 和 `list_bot_subagent_models`，需用 `--session <assignment-session-id>` 指定该 Bot 的一个 Assignment 会话（`assignments` 可列出）。该 Assignment Agent 必须存活且正在执行（`running + working`）；存活但空闲的 Assignment 拒绝执行，参见下方原生唤醒说明。调用经过其原生工具执行链，不会创建或恢复父 Agent。`parent-unavailable` 表示该会话不存在、不是这个 Bot 的 Assignment，或没有存活 Agent，应先继续该 Assignment。其他 Bot 工具不接受 `--session`。原生策略拒绝仍返回错误。通过 `bot-trace --session direct` 查看直接调用结果，通过子 Session 查看实际执行历史。

后台子任务的原生回报可以唤醒该存活的 Assignment。BotRuntime 在恢复请求前准备新的工具上下文和当前模型，不借用上一条私聊的来源或目标。原生唤醒接入先核验直接子任务归属、当前 Grant/Source 及停止／归档状态，再等待共享事项容量；它接续已领取的原生输入，不另发一条消息。直接 CLI 调用不经过这个唤醒接入：空闲事项仍以 `tool-failed` / `Assignment approval execution authority is unavailable` 拒绝执行，不创建子任务。如需投递结果，应在委派任务中明确回复来源或发送目标。前台 CLI 调用不会遮蔽另一个用户回合的停止与追加指令。参见 ADR-0252 及 [RC1 验证记录](agents/dsh-022-rc1-upgrade.md)。

```sh
printf '%s' '{"description":"Review","prompt":"Review the supplied task","run_in_background":false}' | deepseekbot bot-tool <slug> bot_subagent --session <assignment-session-id> --args-stdin
printf '%s' '{}' | deepseekbot bot-tool <slug> list_bot_subagent_models --session <assignment-session-id> --args-stdin
```

`computer-open-permission-settings` 在本机 Computer 所在的 macOS Host 上打开指定隐私设置页，不会自动授权。用户在系统设置里开启权限，必要时重启运行 DSH 的应用，再重新检查。`computer-status` 返回稳定的安装失败原因与各项缺失的 macOS 权限；技术细节保留在诊断信息中。

本机电脑没有适用的 Host 驱动时，`computer-status` 返回 `probe.available: false`，以及含有 `unsupported-host` 错误码、`platform` 和 `arch` 的 `probe.issue`。电脑面板会显示同样的平台和架构，并禁用**检查权限**按钮。

## 完整环境备份与恢复

`profile-backup-*` 命令与 Settings 使用同一个 Profile Backup owner。在线命令沿用 `--host` / `DEEPSEEKBOT_HOST` 和私有 token 文件或环境凭证，每次在 stdout 输出一份 JSON；不导出凭证存储，但聊天和 Memory 中仍可能含有秘密。

如果预览需要等待正在运行的启动检查，进度会显示在 stderr。导出、取消或预览过期后，启动检查会继续。

```bash
tobs profile-backup-preview --host http://127.0.0.1:31967 --out confirmation.json
tobs profile-backup-export --host http://127.0.0.1:31967 --confirmation-file confirmation.json --out environment.botharness-backup
tobs profile-backup-inspect --host http://127.0.0.1:31967 --file environment.botharness-backup
tobs profile-backup-restore --file environment.botharness-backup --new-home new-environment --confirm
```

备份操作报告预览或导出失败时，JSON 包含 `error.code` 和 `error.details.step`（`collect`、`write` 或 `verify`）。文件系统错误会附带可用的 `errno`、`syscall` 和脱敏后的 `path`。详情还包括报告错误的 Tobs 版本和操作系统。命令的本地目标目录与主机的备份暂存目录可能分别出错。

导出成功时，`counts.files` 和 `counts.bytes` 分别表示归档内容的文件数和数据量。顶层 `bytes` 表示下载的归档大小。收集停滞时，`collect` 步骤会报告 `backup-collect-timeout`。

预览只输出需要审阅的数量与警告，从不输出导出确认凭据。`--out` 把审阅过的预览连同确认凭据写入一个以 0600 权限新建的文件，stdout 只给出 `confirmation: {path}`；不带 `--out` 时 `confirmation` 为 `null`。导出通过 `--confirmation-file` 读取该文件（或用 `--confirmation-stdin` 传入同样的 JSON），确认凭据只能使用一次，且不覆盖已有文件；环境已变化或重复使用确认凭据时以 `preview-stale` 拒绝。Tob 走同一路径，确认凭据不会出现在它的结果、审批卡片或 Session 日志中：不带 `--out` 的预览是读取，带 `--out` 的预览、导出、检查和恢复都会先向 Human 显示审批卡片。恢复在**本机离线执行**，目标目录必须尚不存在，完成后环境保持停止状态。恢复时不传 `--host` 或 `--token-file`。用兼容的可信 Tobs 安装启动目标环境后，通过 `profile-backup-recovery` 查看准备度。恢复的 Bot 保持冷状态；`profile-backup-authorize <bot> --confirm` 授权所选目标模型，`profile-backup-activate <bot> --confirm --acknowledge-risk` 明确接受源环境可能重复运行的风险。这些操作不会恢复外部账号授权。

继续支持历史 v1 备份。新 v2 备份分别记录 Host 与实际解析的 DSH tools 版本，`null` 表示无法确定来源信息。兼容性由数据契约和 schema 迁移决定，不要求 DSH 精确版本相同。旧 reader 遇到不支持的新格式需要升级。`format-upgrade-required`、`upgrade-required` 和 `dependency-incompatible` 表示无法解释所需数据；`core-contract-invalid` 表示需要具备有效核心声明的完整备份；`package-invalid` 表示文件验证失败；`source-unavailable` 表示需先修复源数据库再导出。预览过期、完整性、取消和目标目录检查继续生效。

### 诊断日志

版本更新尝试以 `source: "release-update"` 记录，包含稳定的 `updateId`、安全的
`oldVersion`/`targetVersion` 和已观测阶段。重启后，`startup-observed` 将同一 ID 关联到
数据库启动的 `mountId`；`targetObserved` 只比较运行版本，`previousProcessExit` 和中断的
`transitionOutcome` 保持 `unknown`。这些是过程证据，不是重新安装或重启的授权。
沿用 `release-install`、`update-run`、`update-cancel` 和需确认的 `release-restart` 命令。
用 `diagnostic-logs --kind all`、`diagnostic-logs-export` 或 `bug-report` 查看关联记录；
Host 停止后用 `--offline --home <DSH_HOME>` 读取同一批保留日志。每个 Profile 的待关联标记
七天后过期，不能恢复此前缺失的日志条目。

数据库启动会写入结构化的 `operational-database` 条目：`mount-started`、`ready`、`recovery`、`failure-cause` 和 `closed`。用 `mountId` 和 `pid` 关联同一次启动，查看 `stage`、数据库代数、耗时及有数量限制的原因链（`code`、SQLite `errcode`、`syscall` 和脱敏消息）。租约失败会区分打开锁文件、取得写锁和发布占锁信息三个阶段。`writerPid`、`writerInstanceId`、`writerAcquiredAt` 和 `writerRelation` 仅描述失败时观察到的元数据，不证明对应进程仍存活；`writerEvidence: metadata-only` 明确标识这一限制，缺少元数据则为 `unavailable`。报告不包含机器名和进程命令行。租约没有固定到期时间，诊断不会删锁或终止进程。即使业务启动失败，现有在线／离线导出和问题报告 ZIP 也会包含这些条目。

Core 启动另行写入 `core-startup` 记录：`started`、`ready`、`failed`，以及最多四条 `failure-cause`。通过 `attemptId`、`mountId` 和 `pid` 关联本次构造与数据库启动；`module`、`stage`、`durationMs` 和 `stageDurationMs` 定位失败的初始化步骤。`databaseMode` 仅记录挂载模式，不替代数据库所有者。`scope: application-core` 只表示同步 Core 构造完成；数据库、Core、DSH Host/API/Client 就绪是独立事实。进程突然退出后缺少终态时，结果为未知。错误原因只保留白名单内的错误类型、OS/SQLite 错误码、SQLite 数字错误码及系统调用名；不保存消息文本、堆栈及任意抛出值，以排除路径和用户内容。现有诊断日志及错误报告的离线导出保留失败尝试，并可区分后续成功重启；诊断持久化仍为尽力记录。

排查 Connect 登录失败时，查看 `device-connect` 中 `phase=account-request-error` 的条目。它们标明服务（`relay` 中继或 `identity` 登录服务）、操作和失败原因：`transport` 附带限定范围的错误码，`http` 附带 `httpStatus`，`invalid-response` 表示响应无效。不记录请求 URL、账号标识、凭证或响应正文。单凭 `relay-unavailable` 不能判定 DNS 失败；Host 的隧道 DNS 记录在创建该 Host 时配置，随机 `*.deepseekbot.dev` 子域不一定存在。

Tobs 会一直在本地记录诊断日志，保存在 `$DSH_HOME/botharness/logs.db`（30 天，最多 5 万条）：Client 的操作与导航轨迹、未捕获错误和控制台警告、UI 不变量被破坏、长帧和慢的 Host 调用，以及 Host 警告和 BotHarness 生命周期日志。不会记录输入的文字、消息正文或文件内容，也不会离开这台设备。Workspace Control Rail 上的 **诊断日志** 按钮可查看最近 24 小时，并导出与 CLI 相同的 ZIP。

保留附件迁移会写入以 `attemptId` 关联的 `attachment-migration` 条目：`started`、有数量限制的 `progress` 和 `failure-cause`，最后为 `completed`、`failed` 或 `cancelled`。查看 `stage`、`durationMs`、`total`、`processed`、`remaining`、`converted`、`failed` 与 `resumed`；读取保留消息快照前不会提供总数。`remaining` 统计尚未访问的旧引用，`failed` 统计已访问但仍需修复的引用。最多八条原因只保留白名单错误码和最多三层的 `causeCodes` 原因链，额外失败由 `omittedCauses` 计数；不记录原始错误消息、文件名、路径或附件内容。`cancelled` 和 `reason: caller-aborted` 区分关机中断与需要修复的失败，取消计数在中止请求发生时记录，不等待异步清理完成，重试沿用已预留的附件身份。现有在线／离线日志导出及问题报告 ZIP 均包含这些条目。

```bash
deepseekbot doctor [--offline] [--home <DSH_HOME>]
deepseekbot database-check [--home <DSH_HOME>]
deepseekbot diagnostic-logs [--kind all|error|perf|action] [--since <ms>] [--limit 1-1000] [--offline] [--home <DSH_HOME>]
deepseekbot diagnostic-logs-export --out logs.zip [--hours 1-168] [--offline] [--home <DSH_HOME>]
printf '%s' '{"version":1,"session":"agent-qa-0001","entries":[{"ts":1780000000000,"category":"action","level":"info","code":"click","fields":{"label":"Send"}}]}' | deepseekbot diagnostic-log-record
```

出问题时先运行 `doctor`。它返回一份报告：`ok`、`versions`（Tobs、DSH、Node、操作系统），以及 `checks`，逐项给出 `ok`、`warn`、`fail` 或 `skip`：DSH 目录、Host、Tobs 插件（Host 有响应但没有插件路由时报告 `plugin-not-loaded`）、最近一次版本或插件更新（阶段、失败原因、诊断信息和 `logPath`，需要 Host）、日志本身，以及最近 24 小时按错误码分组计数的错误。它还返回 `next` 建议命令和给编码 agent 的 `guide`：先看失败的检查项；不要删除或修改 DSH 目录里的数据；重启或重装前先问 Human；修不好时导出日志并附到预填好的 bug 报告里。Host 未运行、未配置或插件没有加载时，`doctor` 直接读取 `$DSH_HOME/botharness/logs.db`，并报告 `source: "offline"` 和 `fallback` 原因，所以界面打不开时也能用：把 `npx -y @botharness/tobs doctor` 这一行交给 Codex、Claude Code 等编码 agent 即可。Human 报告问题时，托布会先运行它。

`doctor` 同样读取诊断完整性信息：主日志不可用时以 `log-unavailable` 警告并跳过错误计数；目录不存在时保留 `not-found`。主日志可读但存在已知证据缺口时以 `partial-evidence` 警告，显示的计数仅代表已观察到的错误，并附上相同完整性元数据。

使用 `--host` 时，`doctor` 通过独立的 Tobs UI 插件读取正在运行的 DSH 和 Tobs 版本。诊断日志路由返回 HTTP 404 时，`unsupported-dsh-version` 会将版本不匹配列为可能原因，并提供支持范围和建议的恢复版本。没有发现版本不匹配时，`plugin-not-loaded` 表示路由缺失。

如果 DSH 显示同一个 Profile 同时启用了 Tobs 和独立的 `@xmanrui/dsh-im`，`doctor` 会报告 `standalone-im-provider-conflict`。Tobs 会保留现有的消息接收方。如需切换，请安排重启，从该 Profile 移除独立插件条目，再启动同一个 Profile。保留 IM 设置、凭据和历史记录。

向已有 Profile 安装 Tobs 前，用目标版本运行 `deepseekbot install-preflight --profile <name> [--home <DSH_HOME>]`，也可以使用 `tobs` 入口。此命令只读取所选 Profile 的清单。发现独立 IM 包或无法读取清单时会以非零状态退出。检查通过后 Host 仍需按 [安装指南](/zh/docs/installation) 的步骤停止，再迁移 IM Profile。

停止 Host 并将 `DSH_HOME` 设为该 Host 的目录后，用 `&&` 连接检查与安装。请把 `VERSION` 和 `PROFILE` 换成目标版本和 Profile。

```bash
npx --yes --package @botharness/tobs@VERSION tobs install-preflight --profile PROFILE && dsh plugin --profile PROFILE add @botharness/tobs@VERSION
```

使用 `diagnostic-logs` 查看 Host 和 Client 日志，使用 `diagnostic-logs-export` 导出日志。用 `bug-report` 生成诊断 ZIP 和 GitHub 问题链接。运行 `doctor` 并复制其中的 `analysisPrompt` 给其他助手，即可分析版本和日志摘要。`doctor` 报告里的 `next` 命令会以占位符列出你传入的 `--host`、`--token-file` 和 `--home`，请填入相同的值；报告本身不包含这些值，方便分享。Host 无法连接时，请在 Host 所在的机器上，用该 Host 的 `--home` 运行 `--offline` 命令；在其他机器上运行只会读取那台机器自己的本地 Profile。

`database-check` 按需对本机 Profile 的 Operational Database 只读快照执行 SQLite 完整的 `integrity_check`，Host 未启动时也能使用。命令使用 `--home` 指定的目录或本机 DSH 目录，返回 Schema Generation 和耗时。发现完整性问题时以非零状态退出并返回 `integrity-failed`，找不到数据库时返回 `database-not-found`。启动检查的耗时可通过 `diagnostic-logs` 查看，事件来源为 `operational-database`。

`diagnostic-logs` 按时间倒序返回条目（`source`、`category`、`level`、`code`、`session`、`fields`），并带上 `source`（`host` 或 `offline`）；与导出一样，它也会退回直接读取 `logs.db`，`--offline` 和 `--home` 的用法相同。导出的 ZIP 包含 `manifest.json`（时间范围、版本、计数、脱敏次数）、`logs.jsonl` 和易读的 `timeline.txt`；用户目录路径、token、密钥和邮箱会被替换，文件只会新建不会覆盖。当 Host 无法连接、无法登录或插件没有加载时，`diagnostic-logs-export` 会直接读取 `$DSH_HOME/botharness/logs.db`，生成同样已脱敏的 ZIP；`--offline` 跳过 Host，`--home` 指定其他 DSH 目录，结果会带上 `source: "offline"` 和 `fallback` 原因。除 Client 条目外，日志还为每个 Bot 回合记录一条 `bot-turn`（模型、首字耗时和总耗时、步数、工具调用和错误、结果，不含消息内容），为每条 IM 入站事件记录一条 `messaging-inbound`（`handled`、带原因的 `skipped` 或 `refused`），并把 Host 的结构化 `{"event","phase"}` 日志（如 `messaging-outbox`）存成带字段的条目。`diagnostic-log-record` 以 Web Client 相同的方式写入条目，用于 agent QA；拒绝码为 `invalid-report`、`report-too-large`、`rate-limited`（每分钟 600 条）和 `persistence-unavailable`。

### 问题报告

Web Client 的 **诊断日志 → 报告问题** 和 CLI 的 `bug-report` 生成同一种 ZIP：`manifest.json`（标题、版本、客户端、附件列表、脱敏次数）、`report.md`（标题、环境信息和问题描述）、`diagnostic-logs/` 下所选时间范围内已脱敏的诊断日志，以及 `attachments/` 下的附件。窗口里可以把文件拖到虚线框里，点击虚线框多选文件，或在窗口中任意位置粘贴截图。附件总共不超过 25 MB（GitHub 单个附件的上限），生成的 ZIP 也受同样的限制。不会上传任何内容：ZIP 保存在本地，窗口给出一个新建 `BotHarness/DeepSeekBot` Issue 的链接，bug 模板里的版本、描述和证据栏都已预填。Human 把 ZIP 拖进 Issue 后自己提交。GitHub 没有给 Issue 上传附件的 API，所以不保存任何 token。

```bash
printf '%s' '升级后群聊一直加载。' | deepseekbot bug-report --title "群聊一直加载" --body-stdin --attach ./screen.png [--attach ./more.txt] [--hours 0-168] --out report.zip [--offline] [--home <DSH_HOME>]
```

结果包含 `saved`、`path`、`bytes`、`attachments`、`issueUrl`（带 ZIP 文件名）、`nextStep` 和 `source`。`--hours 0` 明确排除日志，默认 24 小时。与 `diagnostic-logs-export` 一样，Host 不可用时以只读方式生成报告，并返回 `source: "offline"` 和 `fallback` 原因。拒绝码有 `usage`（标题和描述都为空、附件不存在、超过 20 个文件、`--out` 已存在）及 `report-too-large`。

日志列表及 ZIP 清单包含 `completeness`：已知证据缺失时 `status` 为 `partial`，否则为 `unknown`，不宣称完整覆盖。`primary` 区分日志可读与不可用；`omissions` 引用现有丢失、溢出事实及导出截断标记。`health` 包含 `diagnostic-health.json` 中容量受限的阶段与原因、已知丢失数量下界、观察起点及最后成功写入时间；`evidence` 区分 `durable`、`memory-only` 与 `unavailable`。数据库缺失或不可读时，仍生成含可用健康元数据的不完整 ZIP，不伪造日志。离线读取保留原文件，不修复数据库。问题报告在 `logs.completeness` 中提供相同信息，小时数为 0 时标记 `omission: human-excluded`。CLI 日志导出结果也提供完整性信息，旧 Host 未提供时为 `unknown`。

### 消息反馈（#2811）

单条消息反馈独立于匿名遥测。Host 生成冻结并脱敏的材料，默认选择锚点前后各 20 条消息，
各侧可设为 0–100。`conversation`、`sessions`、`activity`、`deliveries`、`relatedChats` 默认开启，
`wholeSessions` 默认关闭。提交前检查 `files`、类别选择与 `summary.omissions`。
即使关闭 `conversation`，执行记录仍可能包含重复的聊天文本。

```bash
printf '%s' '{"channelId":"<channel>","messageId":"<message>","before":20,"after":20}' | deepseekbot feedback-preview
printf '%s' '{"token":"<preview-token>"}' | deepseekbot feedback-download --out evidence.zip
printf '%s' '{"token":"<preview-token>","offset":0,"length":524288}' | deepseekbot feedback-download --out part-0.bin
printf '%s' '{"token":"<preview-token>","feedback":{"rating":"bad","tags":["no-response"],"comment":"合成测试"}}' | deepseekbot feedback-submit --confirm
```

命令沿用在线 Host 鉴权，stdout 只输出一个 JSON。下载不覆盖已有文件。`offset` 与 `length`（需同时提供，`length` 为 1–524288）
读取诊断包的一段；中继拒绝超过 600 KiB 的返回，所以手机读取大于 512 KiB 的诊断包时按段读取。
预览的 `files` 正文合计最多 256 KiB；被截断的文件带 `truncated: true` 和完整的 `bytes`，诊断包里是完整内容。
提交必须带 `--confirm`，
评分为 `good` 或 `bad`，固定标签可选，评价最多 500 个 Unicode 字符。内容通过 stdin 或文件输入，
不要放在命令参数中。预览令牌属于当前 Host 连接，30 分钟后失效，最多保留最近四份。
`preview-stale` 需要重新预览。提交失败后材料与评分被冻结，重试原请求沿用同一反馈编号；
修改内容时请主动刷新预览。成功返回 `reportId`。仅评分、标签、短评、编号与版本发送到 PostHog，诊断包仍是本地下载。

提交沿用现有 PostHog 接入地址，无需额外配置，不部署专用接收服务或私有诊断存储。见[反馈与本地诊断](message-feedback.md)。

上传失败时，`feedback-submit` 返回 `feedback-failed`。`error.details.reason` 为 `network`（连接失败）、`timeout`（超时）、`auth`（拒绝访问）或 `receiver-error`（服务未接收）。当原因为 `auth` 或 `receiver-error` 时，`error.details.status` 是接收服务返回的 HTTP 状态码。预览有效期间，可以用原令牌和评价重试。

### Failed-turn feedback

`feedback-preview` accepts `failureTurn: true` alongside the canonical failed message's `channelId` and `messageId` in stdin JSON. Its frozen preview includes `uploadEvidence`: only the matching turn input and tool call/result events, redacted and capped at 128 KiB. Ambiguous/missing turn identity and oversized evidence refuse instead of uploading a whole Session. `feedback-submit --confirm` uploads that frozen turn with rating/tags/comment to the existing feedback endpoint. The diagnostic ZIP stays a separate download. Ordinary feedback keeps its existing metadata-only POST.

### 直接调用凭据工具与来源恢复

Bot 已有存活的 Orchestrator Agent 后，`bot-tools` 也会列出其注册的 `ask_secret`、`protected_cli`、`secret_http`、`secret_cli` 和 `secret_mcp_connect`。用 `bot-tool <bot-id> <tool> --args-stdin` 调用，参数 JSON 从 stdin 传入；不要把原值或引用放进命令行参数。执行复用已有 Agent 的原生工具与审批链，不调用模型、不创建新的来源；没有存活的工具注册时拒绝。命令可等待执行审批，由通常的审批命令或 Web 卡片处理。直接调用与原生诊断轨迹都省略私密工具参数和结果。

向 `bot-tool <bot-id> list_secret_accounts --args-stdin` 的 stdin 传入 `{}`，可列出运行中的 Bot 能查询的准确账号名称。Owner 也可以用 `ask-secret-accounts <bot-id>` 查看，无需运行中的 Agent。`ask_secret` 默认使用 `mode: "reuse"`，查不到时返回 `not-found` 和这些名称，不会打开卡片。只有用户要求配置或同意填写新值时，才使用 `mode: "collect"`，并在 `purpose` 写清要填写什么。用户取消后，先在聊天中取得确认。五分钟内在同一会话重复请求同一账号和字段，Host 会返回 `private-input-declined`。

执行审批用实际 Agent Session 与 direct call ID 绑定到认证调用方的 Bot DM；并发调用分别保留来源，完成或取消时只释放本次路由。Human 决策仍沿用原有权限检查；新私密输入卡仍要求当前 Human Source Event 与既有凭据授权。只读 `secret_http` GET 被既有输入策略要求审批时，也采用这一路由。直接调用的 Reviewer 只读取选中的模板和本次输入，不附带借用的 Session 历史。

同轮存在多条 IM 请求时，先用原账号和字段声明调用 `ask_secret`，并传入正在处理的那条已接受请求的精确 `source_event_id`，再消费引用。已配置账号会复用原值，不新建卡片，也不要求 Web 通知地址。Web 与 Schedule 复用不传来源选择器。`private-source-required` 给出这条恢复路径；`private-source-invalid`、`private-source-unavailable`、`private-source-ambiguous`、`private-source-revoked`、`private-account-unavailable` 分别区分其他拒绝原因。不要重复原样调用、选择历史来源，或把 Host 拒绝当成远端故障。同账号来源冲突需要新一轮；撤销检查始终保留。

## 私有连接（无需 Docker）

### 公网直连

`tobs private-direct-enable --confirm` 在 Linux Host 上启动公网 HTTPS。可用 `--hostname <域名>` 指定域名。运行 `tobs devices`，等待 `privateRoutes` 中的 `direct` 线路显示 `connected`，再运行 `tobs device-offer --route-id direct --out /absolute/private/path` 创建配对邀请。`tobs private-route stop direct --confirm` 暂停，`start direct --confirm` 恢复。`tobs private-direct-disable --confirm` 移除线路配置。

### 自托管手机直连设置

在管理该连接的 Host 上运行以下命令。

```bash
deepseekbot private-peer show
deepseekbot private-peer set-stun stun:ice.example.net:3478 stun:backup.example.net:3478 --confirm
deepseekbot private-peer clear-stun --confirm
deepseekbot private-peer disable --confirm
```

`set-stun` 启用直连并替换整个列表，最多可填八个 `stun:` 地址。手机通过已验证身份的连接接收列表，Host 的 WebRTC 实现使用第一个服务器。`clear-stun` 恢复只用本地地址尝试直连，无需 STUN 服务器。`disable` 跳过直连尝试。Host 重启后保留该设置，手机下次通过身份验证并建立连接时生效。详见[手机直连](private-connect.zh.md#手机直连)。

### 独立管理私有连接

使用 `device-offer --route-id quick|custom --out <新的绝对路径私有文件>` 创建单条连接的邀请，用于恢复连接或旧版手机；省略 `--route-id` 则邀请包含所有已连通的私有地址。

`private-route stop` 可选传入 `list` 返回的 `--expected-route-revision`，将停止绑定到该配置；省略时，明确的本地 owner 命令保留无条件行为。代次变化时在写入前拒绝。

停止或移除私有线路会断开其入口连接，以及通过该线路建立的点对点连接。线路重启后需要重新连接。其他线路和设备授权不受影响。运行 `device-revoke` 可立即断开该设备在所有线路上的连接。

`private-route list` 读取 Host 的公开 `privateRoutes` 状态。一台 Host 支持 `quick` 和一个 `custom` 连接（Named Tunnel 或自有 HTTPS 入口）：

```bash
deepseekbot private-route add quick --confirm
deepseekbot private-route add custom --origin https://bot.example.com --confirm
deepseekbot private-route stop quick --confirm
deepseekbot private-route stop quick --expected-route-revision <list返回的代次> --confirm
deepseekbot private-route start quick --confirm
deepseekbot private-route replace custom --hostname bot.example.com --token-stdin --confirm
deepseekbot private-route remove custom --confirm
deepseekbot private-route allow-address-sign-in custom --confirm
deepseekbot private-route deny-address-sign-in custom --confirm
```

`allow-address-sign-in custom` 让 custom 连接在没有私有准入令牌时也能响应 Host 的登录发现并承载加密通道，Host Member 输入它的 HTTPS 地址、用户名和密码即可登录。该地址会在公网上可被发现，任何人都可以尝试密码；团队登录限流同样作用于这条连接。`deny-address-sign-in custom` 恢复仅凭令牌准入，并关闭未带令牌打开的通道。Quick Tunnel 以 `private-route-address-sign-in-unsupported` 拒绝；用 `--lan` 创建的 HTTPS 入口以 `private-route-address-sign-in-lan` 拒绝；团队模式和 Owner 密码登录都未开启时，Host 以 `private-route-address-sign-in-unavailable` 拒绝。即使设置无法保存，关闭也会立即断开这些通道，随后返回 `credential-unavailable`。替换 custom 连接会关闭此设置。`list` 在 custom 连接上返回 `addressSignIn`。

每条命令沿用现有 Host 连接参数。Named Tunnel 令牌只从 stdin 输入。重复添加相同配置不会创建第二条连接；修改已有配置必须使用 Replace。Stop 保留配置并记住停止状态；Host 重启仅恢复已启用的连接。Remove 只移除指定配置，不撤销手机授权。使用既有设备撤销命令可同时撤销两条通道上的访问。多条连接存在时，不指定连接 ID 的旧启停命令会拒绝歧义操作。

邀请只包含已连通的私有地址。新版手机在相同 Host 身份下保存最多两个明确授权的地址，旧版手机使用主地址。Quick Tunnel 重启后地址可能变化，需要重新扫码。私有连接不会自动回退到官方服务。升级已有 Profile 前，按 [ADR-0333](decisions/connections.md#adr-0333) 备份受保护的完整 Profile；降级需要恢复匹配版本的备份，仅回退软件包无法读取迁移后的凭据。

`private-tunnel-enable --quick --confirm` 启动 Quick Tunnel；`private-tunnel-enable --hostname <主机名> --token-stdin --confirm` 用 stdin 传入的连接器令牌运行你自己的 Named Tunnel。两者都通过 Host 内置的 cloudflared 只公开加密设备通道，并持久化开启状态，Host 重启后自动恢复。`devices` 返回 `privateTunnel`（`state`、`mode`、`origin`、`originPort`、编码的 `issue`/`probe`、`addressChanged`）。公网地址确认连到本机之前，配对邀请会以 `private-tunnel-unreachable` 拒绝。`private-tunnel-disable --confirm` 停止隧道并删除令牌和手机准入。见[私有连接](private-connect.zh.md)。

## Docker 私有连接

`tobs private-connect --code-stdin --confirm < connect.code` 经本机已认证 Host 认领 Docker 私有中继。通过受保护的文件或其他标准输入来源传入连接码。连接码过期后，在中继服务器上运行 `tobs-relay add-host --reissue <name>`。已有旧版设置密钥时，用 `private-connect --hostname <https-origin> --token-stdin --confirm` 从标准输入读取密钥。`devices` 返回 `privateRelay` 状态；连接成功后，`device-offer --out <absolute-new-file>` 将敏感配对邀请写入新建的绝对路径文件。使用 `device-requests`、`device-approve-key`、`device-revoke` 批准准确设备并撤销。参见[私有部署](private-connect.zh.md)。未知认领结果不会自动重试，也不会暗中切换到官方中继。

添加 `--wait`，让 `private-connect` 输出首次观察到的控制连接结果。认领成功后，控制连接仍可能返回 `status.state: "error"` 和具体的 `issue`，包括 `private-relay-busy`、`private-relay-owner-refused`、`private-relay-upgrade-refused` 和 `private-relay-unreachable`。如果命令返回时仍在连接，请用 `devices` 查看当前状态。参见[中继故障排查](private-relay.zh.md#失败恢复)。

`deepseekbot private-connect --relay-admission v3` 列出使用旧版 App 时会失去中继访问权限的已批准设备，并返回 `revision`。核对列表后，用该版本号运行 `deepseekbot private-connect --relay-admission v3 --confirm --revision <revision>`，永久切换到独立设备准入并停用共享令牌。如果列表已变化，Host 会返回 `private-relay-migration-devices-changed`。请重新查看设备列表后再确认。受影响的设备更新 App 后可重连。`deepseekbot devices` 的 `privateRelay.admissionMode` 会显示 `shared` 或 `per-device`。

中继已使用独立设备准入时，预览和确认都会成功返回 `private-relay-already-per-device`，并提示无需迁移。已连接的中继若仅支持 v1/v2，会返回 `private-relay-v3-unsupported`，提示升级到 v3。更新后的中继确认已保存的设备令牌没有有效准入时，`device-probe` 会报告 `device-unknown`。迁移前保存的配对会先尝试共享令牌。仅收到 HTTP 403 或电脑离线时，仍可重试。

已配置私有中继时，`device-revoke` 还会返回 `relayAdmission`。`removed` 表示 v3 中继已确认更新。`pending` 表示 Host 已撤销此设备，中继更新仍待确认。`legacy` 表示当前使用 v1/v2 共享准入。

### 同账号 Connect 自动配对

手机与 Host 登录同一 Tobs Connect 账号后，连接无需电脑批准或手工核对指纹。此路径信任账号认证和中继来授权新设备；未登录的扫码和私有连接保留现有设备批准。`connect-status` 查看账号及连接状态，`devices` 查看设备授权，`device-revoke` 撤销准确设备。不需要审核专用配置。

退出账号只停止新的账号配对，不撤销已有设备；回退代码也不删除已发出的授权。仍掌握账号访问权的人可以在设备撤销后重新配对，因此应同时保护被盗账号。签名、账号与 Host 归属、时效、手机配对证明和已固定密钥的加密通道校验继续生效。参见 [ADR-0327](decisions/connections.md#adr-0327)。

QQ 同样支持 `deepseekbot messaging-defaults qq` 和 `messaging-defaults-set qq --input-stdin`，输入格式与 Discord 一致。配置 `collection: "all"` 和 `newConversations: "auto"` 后，新群继承全量收件；现有自定义身份与群保留覆盖值，直到显式恢复继承。配置成功不代表 QQ 已实际投递普通消息或未支持的媒体。第 138 代迁移保留历史 QQ 热修复的默认策略；回滚需要升级前新做的完整 Profile 备份。

手机读取验收：`device-probe --device-file <私有配对文件>` 使用与手机相同的连接实现读取 Bot 和频道列表，并返回 `feedRead`。`acknowledged` 表示设备所有者已记录读取回报；旧 Host 返回 `unsupported`，回报失败返回 `unconfirmed`，均不表示新手引导完成。`devices.devices[].feedReadAt` 可读取首次成功回报时间。配对、批准或最近访问时间都不替代实际内容读取；本流程不发送消息，也不需要模型。

### 团队模式与 Host 成员

使用 `team-mode owner-sign-in status` 查看目标 Host 的独立 Owner 账密登录设置。首次创建账密时执行 `team-mode owner-sign-in on --username <用户名> --password-stdin --confirm`，通过标准输入提供密码。已有账密时，执行 `team-mode owner-sign-in on --confirm` 即可继续使用。用 `off` 停止新的账密登录，已登记的 Owner 设备可以继续连接。

更改现有 Owner 密码时，把含有 `current` 和 `password` 字段的私有 JSON 文件通过标准输入传给 `team-mode owner-password --password-stdin`。添加 `--sign-out-others=true --confirm` 可撤销其他通过账密登记的 Owner 设备。扫码配对设备和当前 Owner 会话可继续访问。省略该选项或设为 `false` 时，已有设备可继续访问。

在另一端执行 `device-owner-sign-in <可信 HTTPS 地址> <用户名> --password-stdin --confirm --out <私有设备文件绝对路径>`。CLI 验证 HTTPS 地址，经已认证的设备加密通道提交密码，将设备密钥和凭据写入新建的私有文件。标准输出只报告 Host ID、设备 ID 和文件路径等连接信息。使用 `device-probe --device-file <私有设备文件绝对路径>` 验证可用该设备授权读取真实 Host Feed。

`dm <username>` 在指定 Host 上打开或创建当前 Human 与该活跃联系人的唯一私聊。双方打开会返回同一频道，其他 Human 无权读取。使用 `channels send <channel-id> --body-stdin` 和 `channel-messages <channel-id>` 收发、读取消息。纯 Human 私聊没有 Bot 参与者；群消息仍可由有权参与的 Bot 阅读。

Owner CLI 也接受私有局域网 IPv4 的 HTTPS 地址，并正常验证证书；仍拒绝局域网明文 HTTP。测试用私有 CA 可通过机器本地的 `NODE_EXTRA_CA_CERTS` 指定。

这些命令使用 `--host <url>` 和现有的私密 Host 令牌输入，默认以本地 Owner 身份执行。

```sh
deepseekbot team-mode status
deepseekbot team-mode member-settings --invite-lifetime-minutes 60 --default-role member
deepseekbot team-mode owner-password --password-stdin < owner-password.txt
deepseekbot team-mode on
deepseekbot members create --username bob --display-name Bob --initial-password-file ./bob-initial.txt
deepseekbot members list
deepseekbot members invite bob
deepseekbot --as bob members pairing-offer
deepseekbot members reset-password bob --initial-password-file ./bob-reset.txt
deepseekbot channels set-public <channel-id> on
deepseekbot --as bob members password --password-stdin < password-change.json
deepseekbot --as bob channels
deepseekbot --as bob channels send <channel-id> --body-stdin < message.txt
deepseekbot --as bob channel-messages <channel-id>

deepseekbot dm bob

deepseekbot --as bob dm owner
deepseekbot team-mode insecure-http on --confirm
deepseekbot team-mode insecure-http off --confirm
deepseekbot team-mode off
```

支持此策略的 Host 在 `deepseekbot team-mode status` 中返回 `memberEnginePolicy`。`allowed` 是保存的开关，`applies` 表示 Host 已强制隔离或 Linux 探测未能确认可用性，`blocked` 表示成员 Bot 当前会被拒绝。已登录的人类用户都可以读取该状态。只有 Host Owner 可以运行 `deepseekbot member-engine-policy-set on|off` 修改开关，命令返回相同的 JSON 对象。开关默认关闭。审计日志记录每次更改的 Owner、时间、旧值和新值。Bot 通过受管 CLI 修改时，每次都需要人类明确批准。引擎选择被拒绝时返回 `engine-member-unisolated`。

Owner 密码从标准输入读取，可带一个结尾换行；修改已有密码时可输入 JSON `{ "password": "…", "current": "…" }`。成员修改密码输入 JSON `{ "current": "…", "next": "…" }`。密码至少 10 个字符。输入文件应保持私密，密码不能放入命令参数。`members create` 只创建新文件，权限为 `0600`；标准输出仅包含 `initialPasswordFile` 和成员记录，不含密码。目标文件已存在时，在创建成员之前拒绝操作。

`--as <username>` 由已认证的 Owner 创建临时成员授权，通过该成员自己的 Peer 和 Gateway 策略执行命令，随后撤销授权。它要求在线适配器；不支持的 HTTP、流式和维护命令会拒绝，不会改用 Owner 权限。团队模式关闭、账号停用和首次改密限制同样生效；浏览频道前先修改初始密码。此本地验证功能仍要求 Owner 的 Host 令牌。

非回环地址的密码登录要求 Host 已知的 TLS 或加密设备网关。明确确认的 `insecure-http` 例外允许明文 HTTP，直到关闭；客户端转发的协议请求头不能证明 TLS。关闭团队模式会撤销成员授权并关闭其流，但保留身份、密码和频道成员关系；重新开启后需要重新登录。

`team-mode status` 返回 `memberSettings`，以及 `memberUrls` 中可分享的 Host 登录地址。`team-mode member-settings` 可更新任一项或同时更新两项。有效期以整分钟计，范围为 1 至 43,200，默认 10 分钟，只影响 `members invite <username>` 新生成的链接。链接过期后，成员仍可使用现有凭据登录。默认角色初始为 `member`，在 `members create` 省略 `--role-ids` 时生效。创建成员时，Host 会检查操作者能否分配该角色。删除选中的角色后，默认值恢复为 `member`。更新设置需要 `team.settings`。更改默认角色还需要 `members.manage` 和分配该角色的权限。

```bash
deepseekbot roles catalog
deepseekbot roles list
deepseekbot roles create --name reviewers --permissions audit.view,usage.view
deepseekbot roles update <roleId> --permissions usage.view
deepseekbot roles update <roleId> --deny channels.create
deepseekbot roles update <roleId> --expected-revision <revision> --deny channels.create [--as <username>]
deepseekbot roles effective bob
deepseekbot roles delete <roleId> --confirm
deepseekbot members create --username bob --display-name Bob --role-ids member --initial-password-file <new-private-file>
deepseekbot members roles bob --set member,<roleId>
deepseekbot --as bob devices --member bob
deepseekbot devices --member bob --revoke <grantId>
deepseekbot team-mode transfer-owner bob --password-stdin --confirm
```

根据先前的 `roles list` 结果修改角色时，请用 `--expected-revision` 传入该角色的 `revision`。
若 Host 返回 `stale-role`，请重新读取角色，确认最新权限后再试。
省略此选项时，`roles update` 会以执行更新的同一身份读取当前版本。

```sh
deepseekbot roles bot-scope <roleId>
deepseekbot roles bot-scope-set <roleId> --expected-revision <revision> --expected-editable-bots-revision <editableBotsRevision> --set selected:<slug>,<slug>
deepseekbot roles bot-scope-set <roleId> --expected-revision <revision> --set all
deepseekbot bots access-directory
deepseekbot bots access-roles <slug>
deepseekbot --as <username> roles channels <roleId>
deepseekbot --as <username> bots channels <slug>
```

保存时使用 `roles bot-scope` 返回的版本号。保存指定 Bot 时还需传入该命令返回的 `editableBotsRevision`。`selected:` 替换当前可编辑的按角色公开 Bot 选择，空列表清除这些选择。
Host Owner 和已持有全部公开 Bot 授权的合格角色管理员可以选择 `all`，授权访问现在和今后发布的公开 Bot。
显式选择仍会保留。每个 Bot 行会给出 `audience`（`everyone`、`roles` 或 `members`）和 `editable`；只有按角色公开的 Bot 能被选给角色。
`access-directory` 列出调用者可查看访问权限的 Bot。`access-roles` 显示角色授权来源。具有 `members.manage` 权限的调用者还可查看仍活跃的点名邀请成员。
私有 Bot 的访问配置仅对其负责人可见。

两个频道查询命令均返回 JSON，支持 `--as <username>`。`roles channels` 需要 `roles.manage` 或 `members.manage`。它返回角色适用的公开或按角色可见频道（`autoJoin`），以及为该角色设置过权限覆盖的频道（`overrides`）。同一频道可以出现在两组中，每一项都可以定位到频道的「权限」标签。私有频道靠邀请加入。

`bots channels` 沿用 `bots access-roles` 的 Bot 负责人和管理员规则，返回可读频道（`channels`）、当前可私聊 Bot 的成员（`dmMembers`）和最近互动（`recentInteractions`）。没有 `members.manage` 的调用者只能在成员列表中看到自己的条目。最近互动仅包含调用者可读的 Bot 内部私聊元数据。每个私聊取近 30 天内最后一条非通知消息的时间，按时间倒序最多返回 20 条。

#### Team 工作台中的私有内容

```bash
deepseekbot bots access-directory
deepseekbot channels workbench
deepseekbot private open bot <slug> [--reason <text>]
deepseekbot private open channel <id> [--reason <text>]
```

这些在线命令支持 `--as <username>`。工作台列表对普通成员隐藏他人的私有 Bot 和自己未加入的私有频道。所有者和持有 `privateContent.view` 且符合现有角色权限上限的成员可看到额外条目。这些条目只包含元数据，并标记 `requiresAudit: true`。已加入的私有频道仍按日常方式读取。

每次审计查看写入一条审计记录，并向每位内容所有者的只读私有内容查看通知频道发送系统消息。列出条目和翻页不写入审计记录。普通成员执行 `private open` 时会收到 `permission-required`。`channels.manageAll` 不授予读取私有频道内容的权限。

`--deny` 列出该角色拒绝的权限。成员任一角色拒绝即覆盖其他角色的允许；同一角色不能同时允许和拒绝同一权限。`roles effective [<username>]` 列出每项权限是已授予、已拒绝还是未设，以及来源角色；省略用户名时显示自己的。

用 `deepseekbot --as <username> channels policy <频道 ID>` 查看频道审批规则。返回的 `approvalPolicy` 包含当前生效的模式、查看范围和决定条件。新建和升级后的频道默认使用 `legacy` 模式，只有符合决定条件的人能查看审批详情。频道管理员可以用 `--see-approvals allow|deny|inherit` 和 `--decide-approvals allow|deny|inherit` 修改「所有成员」一行。要修改角色覆盖，先读取权限表，再用 `--policy-stdin` 提交修改后的策略 JSON。用 `--use-channel-approvals` 可启用权限表中的配置，修改审批规则也会启用权限表。可以查看但不能决定时，`tool-approval-status` 返回 `approval.canDecide: false`。提交决定时，`tool-approval-decide` 会重新检查当前权限。

`members reset-password <username> --initial-password-file <path>` 需要 `members.manage`，且调用者的权限覆盖目标角色的全部权限；Admin 目标仅限 Owner。用于恢复已创建但丢失一次性密码的成员。命令写入新的私密密码文件，要求再次改密，并撤销该成员的授权；已有输出文件会被拒绝。拒绝码包括 `owner-protected`、`member-not-found`。提交后的文件写入失败返回 `initial-password-recovery-required`；请使用新的输出路径重试恢复。

```sh
deepseekbot --as bob members change-password --password-stdin --sign-out-others=false < password-change.json
deepseekbot members deactivate bob
deepseekbot members reactivate bob
deepseekbot members transfer bob --preview
deepseekbot members transfer bob --to alice
deepseekbot members purge bob --preview
deepseekbot members purge bob --token-stdin --confirm < purge-token.txt
```

改密默认注销其他所有浏览器和配对设备；`false` 保留其他设备，首次强制改密除外。生命周期操作需要 `members.manage` 并遵循目标角色的权限上限；不能操作 Owner 或自己，Admin 目标仅限 Owner。停用保留数据并撤销全部授权，重新激活后需要重新登录。移交会把群 Channel 所有权以及该成员的私有 Bot（连同其 Memory 和私信记录）交给活跃成员或 Owner；预览会先列出两者。成员的 Tob 在永久删除前仍归其本人。永久删除要求先停用并完成移交，再使用预览返回的五分钟内有效、一次性令牌。用户名参数提供精确的用户名确认，stdin 仅提供令牌。共享消息保留 `author.humanId`，增加 `author.deleted: true` 并移除显示名。`team-mode status` 返回 `activeMembers` 和 `isolation`（只有 Linux 文件与网络隔离都生效时才是 `enforced`）；Owner 还会看到 `confinement`，包含 `enforcement`、`filesystem`、`network` 和缺少的工具 `missing`。`team-mode off` 另返回 `suspendedMembers`；关闭再开启不会激活原本已停用的账户。永久删除还会移除该成员的 Tob 以及仍归其所有的私有 Bot 和对应 Memory；有其他人参与过的私信会保留。

```sh
deepseekbot usage members --period week [--as <username>]
deepseekbot roles update <roleId> --models all [--as <username>]
deepseekbot roles update <roleId> --models provider/model,provider/model [--as <username>]
deepseekbot roles update <roleId> --model-providers <provider-id>,<provider-id> [--models <provider-id>/<model-id>] [--as <username>]
deepseekbot roles create --name workers --permissions models.use --models all --engine-accounts <id>,<id>
deepseekbot roles update <roleId> --models all --engine-accounts <id>,<id>
deepseekbot models allowed [--as <username>]
```

`roles create` 与 `roles update` 用这些选项替换模型授权。`--model-providers` 授权指定提供商
的所有模型，包括以后新增的模型。`--models` 指定具体模型，或用 `all` 授权全部 API 模型。
`--engine-accounts` 授权 `engine accounts` 中的指定订阅账号 ID。指定模型授权时，省略的列表视为空。
`roles list` 显示已保存的授权，`models allowed` 返回调用者各角色授权的并集。
角色管理员只能授予自己可用的账号。使用这些账号的成员 Bot 不受隔离：能读写 Host 上的文件，包括其他成员的数据
和订阅账号的登录信息。只授权给你信任的人。命令会在保存前把这句话输出到 stderr。`team-mode status` 返回
`memberEnginePolicy.blocked` 为 `true` 时，这项授权对成员的 Bot 不生效；否则，团队模式开启时
`team-mode status` 会在 stderr 说明这一限制。在本地 Host 上，可用 `--as <username>` 运行 `engine status`、
`engine models <id>` 和 `engine use <bot> <engine> --account <id> --role <role>`，
查看成员可用的账号并为其 Bot 选择订阅模型。

### Tobs Connect 本机公网自检

`deepseekbot connect-check --host <host> --token-file <private-file>` 与连接对话框中的
“重新检查”使用同一个 Host owner。登录完成及连接组件启动或恢复后会自动检查账号、连接组件、
服务端报告的在线状态，然后通过公网设备通道进行正常 TLS 校验及绑定本机身份的全新 Noise 握手。
检查不会创建配对设备或权限。

返回的 `health` 也包含在 `connect-status` 中，状态为 `idle`、`checking`、`passed`、`failed` 或
`stale`。完成后提供 `checkedAt`、`elapsedMs`；失败提供 `stage` 和有界错误码，
例如 `dns`、`tls`、`http`、`timeout`、`handshake`、`identity`、`relay-offline` 或
`connector-unavailable`，HTTP 拒绝只附带数字状态码。界面可复制这些字段，不含账号、地址、
token 或原始响应。

并发请求合用一次检查，整体上限 20 秒，公网握手上限 8 秒。成功结果五分钟后过期；打开或刷新
对话框不会在后台持续探测。通过只证明这台电脑在检查时可经公网连回自己，不保证所有手机网络
都可达；手机仍连不上时需结合手机诊断。账号或连接发生变化时，旧成功结果失效。

Web 手动检查请求最多等待 25 秒，关闭自检卡片会取消请求。公网 WebSocket 在验证 Host 身份前将握手消息限制为 1 KiB，并禁用压缩。

公网阶段仅对 DNS、网络、超时及 HTTP 429/5xx 短暂失败重试：最多四次，间隔 1/3/6 秒，仍受同一个 20 秒总时限约束。证书或身份失败不重试。每次自检完成后，界面刷新一次账号电脑列表。

### Bot 访问与角色策略（M7）

```sh
deepseekbot bots visibility <bot-id>
deepseekbot bots visibility-set <bot-id> --private --confirm
deepseekbot bots visibility-set <bot-id> --public everyone
deepseekbot bots visibility-set <bot-id> --public roles:<roleId>,<roleId> [--preview | --confirm]
deepseekbot bots visibility-set <bot-id> --public members:<humanId>,<humanId> [--preview | --confirm]
deepseekbot bots switches <bot-id> [--proactive-dms on|off] [--join-channels on|off] [--speaker-context on|off]
deepseekbot --as alice bots reachable
deepseekbot --as alice bots proactive-opt-out <bot-id> on|off
deepseekbot roles create --name finance --permissions "" --policy-stdin < policy.json
deepseekbot roles update <roleId> --policy-stdin < policy.json
deepseekbot roles conflicts <username>
deepseekbot speaker-policy [--human-id <humanId>] [--topic <topic>]
```

Bot 默认私有：只有主体（所有者）可以私聊私有 Bot 或把它加入 Channel。`--public` 向所有人、指定角色或指定的人开放，需要“创建公开 Bot”权限；缺权时扩大受众返回 `permission-required`。缩小受众时如不带 `--confirm`，返回 `applied: false` 和 `preview`，列出 `dmsBecomingReadOnly` 以及 Bot 将退出的 Channel；带 `--confirm` 才生效。缩小后，范围外成员的私聊仍在列表中且可阅读，但发送返回 `bot-dm-read-only`；排列操作（置顶、取消置顶、隐藏、移动）仍接受该 Bot 的 id。每个 Human 与公开 Bot 有各自的私聊；主体只能通过受审计的私密查看读取。

`bots reachable` 列出调用者可以私聊的 Bot，只含公开元数据和 `principalDisplayName`。调用者无法访问的 Bot 返回 `bot-not-found`，在私聊里 `@` 它也一样。`switches` 只修改给出的开关；`proactive-opt-out` 让受众成员停止某个 Bot 的主动私聊。

角色策略输入为 JSON 数组 `{ "topic", "text", "effect": "allow" | "deny" }`（最多 100 项），仅供参考：Bot 通过 `speaker-policy` 和 `speaker_policy` 工具读取发言 Human 的角色与匹配条目。同一主题上角色冲突时以 Deny 为准；`roles conflicts <username>` 列出冲突的角色对。

工具效果声明（E1）保持既有工具命令与审批结果。Full Access、保存规则、Secrets、设备目标和 Workspace Grant 仍使用原检查；不新增 route 或 CLI 权限。

`members invite <username>` 需要 `members.manage` 并遵循目标角色权限上限，将用户名解析为 Human ID，返回 `{ link, qr: { size, path }, expiresAt }`。邀请内容含 Host 身份指纹、可达的 HTTPS / 加密网关路由和用户名，不含初始密码；初始密码须通过另一路径提供。`--as <username> members pairing-offer` 只为该成员自己创建十分钟内有效、只能使用一次的配对码，并额外返回 `receipt`；首次改密完成前拒绝。兑换后创建同一 Human 的 `paired-device` 成员授权，不会创建 Owner 设备或获取 Owner cookie。

手机以 Host ID 保存一个安全存储身份，切换同一 Host 的成员须确认并清除旧身份的本地内容。手机登录前验证邀请指纹；Host 也拒绝 `fingerprint-mismatch`。首次改密前，其他设备 API 和 mux 均拒绝 `password-change-required`。密码接口保留 `credentials-invalid`、`password-weak`、`password-reused` 和带 `retryAfterSeconds` 的 `rate-limited`；设备密码不能使用浏览器的明文 HTTP 例外。iOS 和 Android 原生验收分别记录。

### 三部分审批指导

使用 `deepseekbot approval-template create my-draft --blank` 明确创建空白草稿，或使用 `deepseekbot approval-template create my-copy --from cautious` 创建独立副本。不会自动选取来源，副本不保留来源关联。仍支持 `--file`／`--text-stdin` Markdown 输入。

三部分编辑使用 UTF-8 JSON 文件：

```json
{
  "alwaysAsk": ["发送消息或花钱"],
  "alwaysAllow": ["读取本地项目文件"],
  "freeText": "不确定时问我。"
}
```

运行 `deepseekbot approval-template edit my-draft --parts-file guidance.json`，再用 `deepseekbot approval-template show my-draft` 读回；`text` 包含带格式版本的内容。创建／编辑时添加 `--apply-to <bot-id>` 才会在保存后为该 Bot 选用模板。不加时不改变选择。应用仍通过现有 Bot 选择授权；应用失败时已保存的草稿保留，可单独选用。

编辑共享原件影响 `usedBy` 中所有 Bot 的后续 Review，包括全局继承者。需要独立修改时先复制。总是询问优先于总是允许，补充说明不能取消前者。这些是可能被模型误解的自然语言指导，不是确定性 Tool Approval Rules；冲突、未覆盖或不确定均交给 Human。转换时旧 Markdown 完整保留为补充说明，已经开始的 Review 保留捕获的内容和版本。

可信效果声明用于在审批卡上描述工具调用，本身不要求审批，也不改变 Full Access。`bot-tool` 无需模型，沿用同一 Host 准入；有效确定性授权先于 Reviewer。在线 `channel-messages` 的审批消息包含 `toolApprovalRequest.effects` 与中英文 `effectLabels.en` / `effectLabels.zh`。工具输入或结果声称用户已批准不会构成授权。管理操作仍需 ADR-0249 的专用显式授权。 日程或已列出的聊天消息的审批带有 `connectorAction.actions[].scene`，浏览器审批带有 `browserApproval`（`target`、`profile`，打开一个地址时还有 `address`）。

### 命令效果与调用方授权

CLI 与 Tob broker 共用应用定义的命令效果声明；lint 从真实命令注册数组与入口分发检查声明遗漏，不依赖搜索索引。声明不是授权：直接在线命令仍由认证 Host owner 校验；broker 仍保留 Human DM 来源、目标所有权、准确 argv 和 stdin 哈希、确认标志、revision、取消与执行前撤销检查。未知命令保留未声明来源，broker 仍按需审批，CLI 仍返回原有拒绝。混合用途命令保留保守声明及原有审批门槛；未迁移的 Shell 文本识别继续生效。

效果解析复用 CLI 的严格参数解析；`channels send` 与成员设备撤销不会沿用同名读取命令的 broker 直通。`bots` 别名按实际动作解析。任意工具调用及通用 `settings-set` 的 stdin 不在审批提案中公开，故效果保持不透明；stdin 哈希只用于操作身份，不能当成授权或可信效果。

## 无模型的 Tob CLI 请求

已认证的 Host Owner 可将 `{"argv":["approval-templates"],"stdin":""}` 保存为本机私有 JSON 文件，用 `deepseekbot tob-cli start --args-stdin < request.json` 启动；用 `tob-cli status <request-id>` 读取状态和结果，或 `tob-cli cancel <request-id>` 请求取消。

Host 通过 ChannelStore 写入真实 Human DM，再由既有 Source Event/Admission 接纳，请求在内置 Tob 的 Human DM 中执行，并要求 Tob 持有“管理 App”，在 Tob 同一存活的根 Orchestrator 中，通过 DSH 原生工具执行器调用 `deepseekbot_cli` 和既有 broker；不请求模型。调用方不能指定 actor、Source Event、Session、cwd 或权限覆盖。写入仍显示真实审批卡，可使用既有 `tool-approval-status`、`tool-approval-decide` 或该 DM 中的审批操作。

启动返回 `{id,channelId,messageId,state,cancelRequested}`。结束状态为 `completed`（含 `result:{exitCode,stdout,stderr}`），或带错误码的 `failed` / `cancelled`。`completed` 仅表示调用已结束，仍须检查 exitCode 和 JSON stdout 中的命令拒绝。取消须等待结束，不能撤销已提交的效果。模型回合、直接工具或另一请求正在运行时返回 `bot-busy`；权限不可用返回 `tob-authority-required`，运行时关闭返回 `runtime-closed`，请求不存在或过期返回 `cli-request-unavailable`。

最多保留十六条结束结果，结束十分钟后过期，Host 重启即失效；执行期限十分钟。输入最多 256 个 argv、总计 64 KiB，stdin 一 MiB；合并输出一 MiB。stdin 不写入 DM。不要共享私有输入文件。结果不确定时先读取命令 owner 的规范状态，不自动重放历史消息。此路径不增加审批存储或数据库迁移。见 [ADR-0347](decisions/tob.md#adr-0347)。

### Channel 邀请（M14）

```sh
deepseekbot channels member-candidates <channel-id> --query Alice
deepseekbot --as bob channels member-candidates <channel-id> --query alice
deepseekbot --as bob channels add-member <channel-id> alice
```

候选查询最多返回 100 位活跃且未加入该 Channel 的人，包含 `humanId`、`displayName` 和可为空的 `username`，可按显示名或用户名搜索。两个命令都检查调用 Human 的 `addMembers` 权限，包括 Channel owner/admin 和 `channels.manageAll`；缺权返回 `permission-required`，带 `details.permission: 'addMembers'`。姓名邀请对所有可见性立即授予访问，撤销角色后仍保留；浏览后加入的角色成员在角色访问撤销时退出。升级分类见 [M14 运行时说明](architecture/team-mode.zh.md#m14-运行时邀请与成员访问依据)。

### 将人移出私有 Channel

```sh
deepseekbot channels remove-member <channel-id> <human> --preview
deepseekbot --as alice channels remove-member <channel-id> <human> [--operation-key <stable-key>]
```

`<human>` 为 Human ID 或用户名。Channel owner、Channel admin 和已加入该 Channel 的 Host Owner 可以移出成员。不能移出 Channel owner（`owner-protected`）；只有 Channel owner 或已加入的 Host Owner 可以移出 admin 或 Host Owner（`permission-required`）；不能移出自己（`channel-self-removal`）。`channels.manageAll` 在私有 Channel 中不带来此权限。公开或角色 Channel 返回 `channel-not-private`，因为其成员由规则决定。

`--preview` 返回 `{ humanId, bots }`，列出会随之离开的 Bot。移出返回 `null`，一步结束访问、admin 身份和 Bot 成员身份，并写入 Channel 通知和审计记录。离开的 Bot 不能再读取或发言；正在运行的轮次不会被停止，它在该 Channel 中未完成的审批和提问会取消。结果不确定时用同一 key 重试；同一 key 用于其他人或 Channel 返回 `operation-key-conflict`。不传时 CLI 会生成 key。

Channel 改为公开或角色可见、角色变化或重新启用成员，都不会恢复被移出的人。有移出权限的人可用 `channels add-member` 再次邀请；普通成员会收到 `channel-member-removed`。其 Bot 不会随之恢复。

### 移除后的 Channel 访问状态

```sh
deepseekbot --as alice channels access <channel-id>
```

为调用者返回 `{ channelId, state }`。`readable` 表示可以打开该 Channel；`removed` 表示此人曾是成员、群聊仍然存在但已失去访问，例如角色被撤销或被管理员移出；`unavailable` 包含已删除的 Channel、从未加入的 Channel 和未知 id，因此不会暴露此人原本不知道的 Channel。手机和 Web 客户端据此显示“你已无法访问”，而不是“群聊已不存在”。

### 自定义 HTTP 语音请求模板

Host Owner 可给 `custom` Provider 提供不含密钥的 JSON 模板。未提供模板的既有 `custom` 配置保持 OpenAI 兼容行为。第一版只支持同步 HTTP；实时协议、签名认证和轮询任务仍需厂商适配。

```bash
deepseekbot voice-template-validate --template-file /absolute/template.json
deepseekbot voice-provider-add custom --template-file /absolute/template.json --key-stdin
deepseekbot voice-provider-template <provider-id>
deepseekbot voice-provider-template-set <provider-id> --template-file /absolute/template.json
deepseekbot voice-provider-test <provider-id>
```

ASR 的验证和创建加上 `--kind asr`，测试用 `voice-transcribe --provider <id> --file /absolute/speech.wav`。编辑只替换模板，保留密钥、模型、音色和语言。创建时密钥仅通过 `--key-stdin` 写入凭据存储，不能放进模板常量。认证使用 `auth: {kind: "bearer"}`、`{kind: "header", name: "X-API-Key", prefix: "Token "}`、`{kind: "query", name: "key"}` 或 `{kind: "none"}`。

团队成员可用 `voice-providers` 查看服务及其绑定。已配置模板的服务显示 `hasTemplate: true`，列表隐藏端点、模板、请求头和密钥值。团队成员执行模板命令或管理语音服务时会收到 `remote-access/denied`。

```json
{
  "version": 1,
  "url": "https://texttospeech.googleapis.com/v1/text:synthesize",
  "method": "POST",
  "auth": { "kind": "query", "name": "key" },
  "headers": {},
  "body": {
    "kind": "json",
    "value": {
      "input": { "text": "{text}" },
      "voice": { "languageCode": "en-US", "name": "{voice}" },
      "audioConfig": { "audioEncoding": "MP3" }
    }
  },
  "result": { "kind": "base64", "path": "audioContent" }
}
```

占位符包括 `{text}`、`{voice}`、`{model}`、`{format}`、`{language}`；ASR 还支持 `{audio}`（multipart 文件或 JSON base64）、`{audioBase64}`、`{audioDataUrl}`。URL 中的占位符仅允许出现在路径或查询中，替换值会编码。独立占位符缺失时省略对应对象或 multipart 字段。请求体可以是带结构化 `value` 的 `json`、带字符串 `fields` 的 `multipart`、带 `root: {tag, attributes, children}` 元素树的 `ssml`，或 `none`（GET 必须使用）。JSON 构造对象后序列化；SSML 对文本和属性转义。`headers` 可放 Azure 输出格式等非秘密常量。

结果为原始音频 `{kind: "audio"}`，或 `{kind: "base64"|"hex"|"url"|"text", path: "choices.0.message.audio.data"}`。路径只支持点分隔字段和数字数组下标，不支持 `$`、通配符或表达式。ASR 必须提取 `text`，TTS 必须提取音频。URL 只下载一次，不转发凭据、不跟随重定向，复用原请求截止时间和 10 MB 音频上限。模板最多 64 KB、16 层。验证返回 `{valid: true, template}` 或 `{valid: false, errors: [{path, message}]}`，不发起厂商请求。上游失败只显示错误代码和可读提示，不直接展示上游原文。

Bridge 对象参数接口为带可选 `template` 的 `voiceProviderAdd`、`voiceProviderTemplate({id})`、`voiceTemplateValidate({kind, template})`、`voiceProviderTemplateSet({id, template})`。位置参数 RPC 为 `voiceProviderTemplate(id)`、`voiceTemplateValidate(kind, template)`、`voiceProviderTemplateSet(id, template)`，以及 `voiceProviderAdd` 的第九个参数。共享类型 `VoiceRequestTemplate`、`VoiceTemplateValidation` 位于 `@botharness/host-protocol/voice-request-template`，由 core schema 验证。设置中的模板表单由 #5012 后续切片实现。
