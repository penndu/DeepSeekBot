---
section: Fixed
---

## en

- Appearance commands use short authenticated requests and recheck authority at delivery. Reload older tabs before targeting them with the CLI. A new tab connected to an older Host uses that Host's long poll. In Chrome over plain HTTP with DSH 0.2.2-rc.1, four tabs stayed responsive in startup and restore tests. Five warmed tabs stayed responsive, with variable latency when opened together. Six loaded tabs filled the connection pool with plugin events ([#5877](https://github.com/BotHarness/DeepSeekBot/issues/5877)).

## zh

- 外观指令改用短时鉴权请求，交付时再次检查权限。通过 CLI 向旧标签页发送指令前，请先刷新该标签页。新版标签页连接旧 Host 时仍使用旧 Host 的长轮询。实测 Chrome 通过普通 HTTP 连接 DSH 0.2.2-rc.1 时，四个标签页在启动和恢复会话时均能及时响应。五个标签页加载完毕后响应及时，同时打开时延迟会有波动。六个已加载的标签页会因插件事件占满连接（[#5877](https://github.com/BotHarness/DeepSeekBot/issues/5877)）。
