---
section: Fixed
---

## en

- Fixed phone reconnection when LAN goes silent. The Feed can switch to Tailscale while pending requests finish on LAN, route details immediately show the failure, and resuming the app checks for restored LAN ([#5667](https://github.com/BotHarness/BotHarness/issues/5667)).

## zh

- 修复了局域网无响应时的手机重连。Feed 可以在局域网请求仍在等待时切换到 Tailscale，连接详情会立即显示故障，应用回到前台时会检查局域网是否恢复（[#5667](https://github.com/BotHarness/BotHarness/issues/5667)）。
