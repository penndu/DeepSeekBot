---
section: Fixed
---

## en

- On macOS, a Tailscale status command that had already exited could throw an uncaught `kill EPERM` while its process group was cleaned up. The Host now treats that group as gone ([#6033](https://github.com/BotHarness/DeepSeekBot/pull/6033)).

## zh

- 在 macOS 上，已退出的 Tailscale 状态命令在清理进程组时可能抛出未捕获的 `kill EPERM`。现在 Host 把这种进程组当作已结束处理（[#6033](https://github.com/BotHarness/DeepSeekBot/pull/6033)）。
