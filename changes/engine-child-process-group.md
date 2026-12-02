---
section: Fixed
---

## en

- On macOS and Linux, Claude Code and Codex now run in their own process group, apart from the Host ([#4491](https://github.com/BotHarness/DeepSeekBot/issues/4491)). Before, a group-wide signal that Claude Code or one of its helpers sent while cleaning up could reach the Host too and stop it with no shutdown. Stopping an engine Session now stops the helpers it started as well, on Windows too. If the Host itself is killed, its next start stops any engine helpers still left running.

## zh

- 在 macOS 和 Linux 上，Claude Code 和 Codex 现在运行在自己的进程组里，与 Host 分开（[#4491](https://github.com/BotHarness/DeepSeekBot/issues/4491)）。此前，Claude Code 或它的辅助进程在清理时发出的进程组信号可能也会发到 Host，使 Host 未经正常关闭就退出。现在停止引擎 Session 时，也会一并停止它启动的辅助进程，Windows 上也是如此。如果 Host 本身被强制结束，它下次启动时会停止仍在运行的引擎辅助进程。
