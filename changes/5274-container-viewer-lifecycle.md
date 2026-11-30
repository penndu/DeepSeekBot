---
section: Fixed
---

## en

- The Container Computer panel waits for its viewer to be ready before opening it and closes the viewer before stopping the container. It shows **Preparing…** until the Bot can use the screen and **Stopping…** while the container shuts down. Meanwhile, frame and input commands return a retryable `preparing` response, and the phone viewer keeps loading instead of reporting the Computer unreachable ([#5274](https://github.com/BotHarness/DeepSeekBot/issues/5274)).

## zh

- Container Computer 面板会等查看器就绪后再打开，并在停止容器前关闭查看器。Bot 还不能操作屏幕时显示“准备中…”，容器停止时显示“停止中…”。这期间，画面读取和输入命令会返回可重试的 `preparing` 响应，手机端会继续加载，不再提示无法连接 Computer（[#5274](https://github.com/BotHarness/DeepSeekBot/issues/5274)）。
