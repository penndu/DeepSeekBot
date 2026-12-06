---
section: Fixed
---

## en

- Fixed the phone Memory browser failing to open large Memories over the relay: folders now load in pages of 120 with Load more, the Bot profile shows the first 30 entries with Show all, a too-large answer no longer drops the Host's relay link for every phone, and read failures show their full detail with Copy diagnostics. The `deepseekbot memory-folder` command reads the same pages ([#6241](https://github.com/BotHarness/DeepSeekBot/issues/6241)).

## zh

- 修复了手机端通过中继打开大型记忆时读取失败的问题：文件夹现在每页加载 120 项并可「再加载」，Bot 资料页先显示前 30 项并可「查看全部」；单个过大的回答不再让 Host 的中继连接对所有手机断开；读取失败会完整显示详情，并可「复制诊断」。`deepseekbot memory-folder` 命令读取同样的分页（[#6241](https://github.com/BotHarness/DeepSeekBot/issues/6241)）。
