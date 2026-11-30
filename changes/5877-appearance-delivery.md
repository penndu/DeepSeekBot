---
section: Fixed
---

## en

- Appearance commands use short authenticated requests and recheck authority at delivery. Reload older tabs before targeting them with the CLI. When a new tab connects to an older Host, it uses that Host's held poll. On plain HTTP with DSH 0.2.2, each loaded tab still holds one plugin-events connection, leaving room for ordinary requests through five tabs in a six-connection browser pool ([#5877](https://github.com/BotHarness/DeepSeekBot/issues/5877)).

## zh

- 外观指令改用短时鉴权请求，交付时再次检查权限。通过 CLI 向旧标签页发送指令前，请先刷新该标签页。新版标签页连接旧 Host 时仍使用旧 Host 的长轮询。在 DSH 0.2.2 的普通 HTTP 连接下，每个已加载的标签页仍占用一条插件事件连接。在浏览器的六条连接配额内，五个标签页仍能为普通请求留出连接（[#5877](https://github.com/BotHarness/DeepSeekBot/issues/5877)）。
