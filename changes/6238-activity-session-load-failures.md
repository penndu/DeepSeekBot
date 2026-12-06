---
section: Fixed
---

## en

- Fixed Activity failing to load on a Host with a Bot message that needs repair, which the 1.8.0 app rejected as an invalid answer ([#6238](https://github.com/BotHarness/DeepSeekBot/issues/6238)).
- The Session drawer now names the Host that failed and shows its reason under Details. A Host on Tobs older than 1.8.0 asks to be updated instead, and Sessions from the other environments still show ([#6239](https://github.com/BotHarness/DeepSeekBot/issues/6239)).

## zh

- 修复了 Host 上有待修复的 Bot 消息时，动态页无法读取的问题；1.8.0 App 之前会把这类回复当作无效回复（[#6238](https://github.com/BotHarness/DeepSeekBot/issues/6238)）。
- 会话抽屉现在会写出读取失败的 Host，并在“详情”里显示原因。Tobs 版本低于 1.8.0 的 Host 会提示升级，其他环境的会话照常显示（[#6239](https://github.com/BotHarness/DeepSeekBot/issues/6239)）。
