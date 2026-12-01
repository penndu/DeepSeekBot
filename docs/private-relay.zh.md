# Docker 私有 Relay

在自己管理的服务器上运行 Tobs 中继。一个部署支持最多 16 台电脑，各自独立认领和准入，不需要官方 Tobs 账号或 Cloudflare 账号。其他方式见[选择私有连接](private-connect.zh.md)。

**需要手机和电脑都能访问的公网 HTTPS 入口。** 可以使用已有公网服务器，或已正确配置公网访问的家用服务器/NAS。仅有域名、仅在家中 NAT 内运行 Docker，都不等于可以远程连接。部署不会自动购买服务器、修改 DNS 或路由器端口，也不保证所有运营商都可达。

## 部署

在服务器上安装 Docker 和 Compose 插件。从包含 `tobs-relay` 的 [Tobs Release](https://github.com/BotHarness/DeepSeekBot/releases) 中复制完整的 `deploy/private-relay` 目录到你管理的路径，记录发布标签。多 Host 认领要求电脑运行 Tobs 1.7.0 或更新版本。

使用指向 VPS 的公网域名，或服务器的公网 IPv4、IPv6 地址。在**云控制台的防火墙或安全组**和服务器防火墙中开放入站 **TCP 80 和 443**。中继默认在 80 端口处理 Let's Encrypt HTTP-01 校验，将其他请求重定向到 443 端口的 HTTPS，并自动续期域名证书和短期 IP 证书。中继注册 ACME 账户时会接受证书授权机构的条款。启动前请阅读 [Let's Encrypt 订户协议](https://letsencrypt.org/repository/)。初始化时使用不带方括号的 IP 地址，在 HTTPS URL 中给 IPv6 地址加方括号。

### Docker Compose

在 VPS 的 Bash 中执行，将目录和域名替换为实际值。只对新部署执行一次初始化。

```bash
cd /opt/botharness-private
docker build -t tobs-relay:local .
docker run --rm -it --log-driver=none --user "$(id -u):$(id -g)" -v "$PWD:/config" \
  tobs-relay:local setup --config-dir /config relay.example.com
docker compose --project-name botharness-private --project-directory /opt/botharness-private \
  --file /opt/botharness-private/compose.yaml up --build --detach --remove-orphans
```

初始化会在终端显示一行连接码和二维码。连接码包含 HTTPS 地址，默认 15 分钟内有效，只能认领一次。请妥善保管连接码和二维码。中继以非特权用户运行，只保存连接码凭据的哈希和到期时间。部署可能需要较长时间时，可用 `setup --ttl 30m relay.example.com` 延长有效期。

请将初始化文件和中继数据存放在支持硬链接的文件系统上。中继用硬链接保证每把认领密钥只能使用一次。

在 Linux 上，`tailscale serve` 可能已在 `100.x.x.x` 或 `fd7a:…` 等 Tailscale 地址上占用 443 端口，导致通配地址绑定失败。此时请在 `.env` 中将 `RELAY_BIND_ADDRESS` 设为接收公网流量的网卡的本地地址。例如，云服务商通过 NAT 将公网 IP 转发到 `eth0` 上的 `10.0.0.4` 时，使用 `RELAY_BIND_ADDRESS=10.0.0.4`。IPv6 绑定地址需加方括号。

`RELAY_BIND_ADDRESS` 只绑定一个地址。如果域名有 AAAA 记录，Let's Encrypt 可能通过 IPv6 验证。仅绑定 IPv4 时，请删除 AAAA 记录，或为同一中继增加独立的 IPv6 端口映射并确保公网可达。

### 直接用 Docker

构建同一个镜像，初始化命名卷，再启动一个中继容器。请保留初始化命令在终端输出的连接码，供电脑认领。

```bash
docker build -t tobs-relay:local .
docker run --rm -it --log-driver=none -v botharness-private-data:/data tobs-relay:local setup relay.example.com
docker run -d --name botharness-private --restart unless-stopped --read-only --cap-drop ALL --security-opt no-new-privileges:true -p 80:8080 -p 443:8443 -v botharness-private-data:/data tobs-relay:local
```

### 静态二进制文件

VPS 没有 Docker 和 Node 时，可以从与 VPS 架构匹配的镜像中提取 `/tobs-relay`。在构建机器上依次运行 `container=$(docker create tobs-relay:local)`、`docker cp "$container:/tobs-relay" ./tobs-relay` 和 `docker rm -v "$container"`。将二进制文件复制到 VPS，并保护其工作目录。在 Linux 上，可先执行 `sudo setcap cap_net_bind_service=+ep ./tobs-relay` 授予绑定低端口的权限，再用普通用户运行。

```bash
./tobs-relay setup relay.example.com
./tobs-relay serve
```

认领记录和 ACME 状态保存在 `./relay-data`。如果 `tailscale serve` 已在自己的接口占用 443，可使用 VPS 入站接口地址运行 `./tobs-relay serve --http-listen 10.0.0.4:80 --https-listen 10.0.0.4:443`。若只需通过 443 完成证书校验，可加 `--acme-challenge tls-alpn-01`。如果已有 HTTPS 代理占用两个端口，运行 `./tobs-relay serve --tls=off --listen 127.0.0.1:8080`，让代理把 HTTP 请求和 WebSocket 升级都转发到该回环地址。配对时填写代理的公网 HTTPS 地址。

## 认领与手机配对

从服务器之外访问公网 HTTPS 地址的 `/health`。返回的 `protocols` 列表包含 `botharness-private-v1`、`botharness-private-v2` 和 `botharness-private-v3`。手机能否连接，请按配对步骤验证。

1. 在可信电脑打开 **Bot 设置 → 连接与设备**，在**高级**下选择 **Docker 中继**。
2. 从服务器终端复制以 `tobs-relay-v1:` 开头的一整行，粘贴到**连接码**。请勿将连接码发到聊天、写入日志或用作命令参数。已有 `bootstrap.secret` 或 `host-*.secret` 的部署可选择**使用旧版设置密钥**，再输入 HTTPS 地址和密钥。
3. 选择**认领并连接**，等待显示**已连接**。
4. 用手机扫描**连接**顶部的配对二维码。查看已连接的中继时，也可以选择**显示手机配对码**。之后可在**已有连接**下选择**管理 Docker 中继**，重新打开该页面。在手机上对照可信电脑核对完整的 Host 指纹，再在电脑端核对并批准这台手机的公钥。
5. 从手机向 Bot 发消息，检查真实回复。外网验收使用手机流量，不只是在家中 Wi-Fi 测试。

首次成功认领者取得中继管理权。并发和重复认领会被拒绝。Host 访问仍须校验固定的 Host 密钥和逐台设备的批准。请妥善保管配对二维码。连接设置会显示中继使用共享还是独立设备准入。该路由上所有已批准的设备都报告支持独立准入前，Host 会继续使用共享准入。启用独立准入后，撤销手机会移除它的中继准入，并使尚未过期的邀请失效。其他已批准的手机保留配对。参见[协议协商](private-relay-standard.zh.md#v3-设备准入)。

## 手机直连流量

中继承载身份验证和 WebRTC 信令。如果手机和 Host 能直接互通，手机可以通过直连数据通道传输支持的流量。默认只用本地网络地址尝试直连，不访问 STUN 服务器。直连失败时，Bot 消息和回复继续走中继。

要让流量始终走中继，请在 Host 上运行 `deepseekbot private-peer disable --confirm`，然后重新打开手机 App。也可以配置自己的 STUN 服务器。详见[手机直连](private-connect.zh.md#手机直连)。

## 一个中继服务多台电脑

一个部署最多服务 16 台电脑，每台可建立一个控制连接和 32 个手机通道，总计最多 528 个已升级的 WebSocket 连接。每个监听端口另有 128 个待处理的 TCP 和 HTTP 连接名额，每个对端 IP 最多占用 32 个。WebSocket 升级成功即释放待处理名额。使用反向代理时，待处理连接计入代理的 IP。

每台电脑有独立的一次性认领密钥、所有者凭据和手机准入。手机只能通过中继访问与它配对的电脑，释放认领只影响该电脑。

在服务器上为每台新增电脑生成连接码。要修改有效期，请在名称前加 `--ttl`。如果用了其他 Compose 项目名，请换成该项目使用的中继数据卷。

```bash
cd /opt/botharness-private
docker run --rm -i --log-driver=none --user "$(id -u):$(id -g)" \
  -v "$PWD:/config" -v botharness-private_relay-data:/data \
  tobs-relay:local add-host --config-dir /config office-mac
```

命令将连接码写入标准输出，将警告写入标准错误，也可通过非交互式 SSH 运行。要保存连接码，请将标准输出重定向到仅自己可读的文件。在新电脑上粘贴连接码。中继无需重启。

连接码过期后，用同样的命令，将 `add-host ... office-mac` 改为 `add-host ... --reissue office-mac`。首台电脑的名称为 `default`，可运行 `tobs-relay add-host --reissue default`。新码让旧码失效，已认领的电脑和手机配对会保留。如果连接码已使用，请在原电脑上继续；连接另一台电脑时，请用新名称运行 `add-host`。

直接用 Docker 时，运行 `docker run --rm -i --log-driver=none -v botharness-private-data:/data tobs-relay:local add-host office-mac`。使用二进制文件时，在初始化目录运行 `./tobs-relay add-host office-mac`。

## 升级或迁移 Compose 部署

升级前，请将部署目录备份到私有位置。保留 `.env`、`hosts/keys`、设置密钥文件和 `relay-data` 卷。旧部署如果没有 `hosts` 目录，请在启动 Compose 前执行 `mkdir -p hosts`。

- **在同一项目内从 Node 和 Caddy 升级。** 在原目录替换部署文件，沿用原项目名，只执行上面的 Compose `up --build --detach --remove-orphans` 命令。即使旧 Caddy 容器已经停止，Compose 也会删除它，并保留 `caddy-data` 和 `caddy-config` 卷。Go 中继使用释放的端口启动，并沿用原有认领记录和手机配对。
- **从使用同一个卷的其他项目迁移。** 例如，另一个目录中的测试部署可能已在使用该卷。为新项目运行 `up` 前，使用旧项目的名称、目录和 Compose 文件执行 `docker compose down`。这会释放端口，让旧中继停止使用该卷。省略 `--volumes` 以保留卷中的数据。在新的 Compose 文件中，将 `volumes.relay-data` 下的 `name` 设为现有 Docker 卷名，并设置 `external: true`。迁移目录时也要带上 `hosts/keys`。

回退到 Node 和 Caddy 时，先用 `docker compose down` 停止 Go 部署，省略 `--volumes`。使用上一版本的部署文件或备份，以及保留的 `relay-data`、`caddy-data` 和 `caddy-config` 卷。在[真机验收 #3746](https://github.com/BotHarness/DeepSeekBot/issues/3746) 通过前，`server.mjs`、`setup.mjs`、`Caddyfile`、`package.json` 中的 Node 部署入口和 `scripts/test/private-relay.test.mjs` 仅为回退而保留。线上协议见[中继标准](private-relay-standard.zh.md)，其中也提供适用于 Go 中继和第三方中继的一致性测试脚本。

## 失败恢复

- **无法连接：**检查公网 DNS、端口、HTTPS 证书和容器状态。不要关闭证书校验；私有连接失败不会偷偷使用官方中继。
- **已被认领：**回到原电脑和原 Profile，不要为了消除错误删除中继数据卷。
- **控制连接被拒绝：**`private-relay-busy` 表示中继仍有这台电脑的控制连接。关闭仍在运行的另一个实例，或等待中继清理异常退出后留下的连接。Host 会自动重试。`private-relay-owner-refused` 表示中继不再识别这台电脑的认领。检查中继的持久化数据，确认认领是否成功或已被释放。保留 Profile 和中继状态以便排查。目前没有重复认领的恢复流程。
- **无法建立连接：**`private-relay-unreachable` 表示传输失败，请检查中继地址、TLS 和网络。`private-relay-upgrade-refused` 表示服务器已响应升级请求，但 Host 无法确认具体原因。请检查 HTTPS 地址是否指向正确的中继，以及代理是否转发 WebSocket 升级请求。
- **手机准入被拒绝：**请让电脑所有者显示新的配对二维码，然后重新扫描。如果新二维码也无法使用，请让所有者在「连接」中检查中继状态。
- **服务器重启：**保留中继数据目录或数据卷及电脑凭据。删除卷是破坏性重建，不是升级步骤。
- **手机丢失：**在可信电脑撤销旧设备。若所有可信密钥均丢失，需要重建并重新配对；服务器账号无法恢复旧 Host 身份。

停止部署时使用相同的绝对 Compose 路径和项目名执行 `down`，**不要加 `--volumes`**，不要改动其他服务。当前不含离线云队列、远程唤醒、新媒体能力或免费托管保证。中国大陆普通网络仍需单独通过发布验收。

CLI 见[私有连接命令](bot-cli.zh.md#docker-私有连接)。真机验收记录在 [#3746](https://github.com/BotHarness/DeepSeekBot/issues/3746)；本文不代表已验收通过。

## 复制给你的 agent

复制完整代码块，另外提供公开部署信息和已授权服务器访问方式；认领密钥不进入聊天。

```text
帮我在自己的服务器上部署 Tobs Docker 私有 Relay，再连接现有 Host。先读 https://tobs.app/docs/private-relay/ 和 https://tobs.app/docs/private-relay-standard/；不可访问时读 https://github.com/BotHarness/DeepSeekBot/blob/main/docs/private-relay.zh.md 和 https://github.com/BotHarness/DeepSeekBot/blob/main/docs/private-relay-standard.zh.md。缺少时询问公网域名或 IP 地址、已授权服务器访问方式、部署目录和目标 Host。

1. 检查 Host 版本/Profile/私有模式，以及服务器 DNS/入站连通性、Docker Compose、已有项目和端口归属。家庭内网容器/域名本身不提供公网访问。保留其他服务栈和 Host 数据/配对。Docker Relay 是互斥模式，改变已有私有模式前先询问。
2. 约定具体资源，不购买基础设施、开启付费服务、替换无关 DNS 或停止占用 80/443 的服务。选择与已安装受支持 Host 匹配的源码发布/标签，记录固定提交，复制完整 deploy/private-relay 目录。需要服务商登录/管理员确认时由我完成。
3. 仅新部署运行 tobs-relay setup 配置约定的公网域名或 IP 地址，再以明确项目名和目录启动 Compose。.env、连接码、旧版设置密钥和所有者令牌留在本机私有位置；秘密只通过受保护输入/文件/stdin 传递，不进聊天、进程参数或日志。保留已有初始化文件/卷，不为强行认领重置或重复初始化。
4. 验证公网可信 HTTPS 和 /health，再从实际本机 Host 用界面或 private-connect --code-stdin --confirm 认领，连接码从私有文件传入。结果未知时不自动重放，检查同一 Profile/状态，不暗中使用官方 Connect。
5. 让我在本机扫码、核对 Host 指纹并批准准确手机公钥，二维码不进聊天。手机使用流量/外部 Wi-Fi 验证真实 Bot 回复，再经授权保留持久化卷重启并验证手机重连。新增电脑分别使用 add-host 连接码独立批准。
6. 分别报告服务健康、Host 连接、真实手机回复和待测试项目。提供不泄密的诊断和保留中继数据、旧 Caddy 卷及 Host Profile 的升级/回退方法。停止用同一项目的 down，不加 --volumes。仅经授权撤销测试手机；退役中继不等于撤销手机。
```
