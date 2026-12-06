---
section: Fixed
---

## en

- Fixed the Web and desktop chat list, Bot Sessions, external contacts, long Bot activity windows, Team member avatars and the Create Bot from Sessions picker failing to load over a slow relay when they are large. Each now reads in pages of at most about 256 KiB: the chat list fills in as pages arrive, the Sessions panel shows the newest Sessions first, External contacts loads 100 at a time with Show N more and searches on the computer, Bot activity rolls usage older than five weeks into weeks, and avatars arrive a few at a time. `deepseekbot bot-sessions` takes `--cursor` and `--include-archived`, and `deepseekbot external-contacts` takes `--search`, `--limit` and `--cursor` ([#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)).

## zh

- 修复了网页和桌面端的聊天列表、Bot 会话、外部联系人、较长时间段的 Bot 活动、团队成员头像，以及「从会话创建 Bot」列表在数据很多时，通过慢速中继读取失败的问题。现在每次最多读取约 256 KiB：聊天列表随分页陆续显示，会话面板先显示最新的会话，外部联系人每次加载 100 个，可「再显示 N 个」，搜索在电脑上完成，Bot 活动把五周以前的用量按周汇总，头像分几次陆续加载。`deepseekbot bot-sessions` 支持 `--cursor` 和 `--include-archived`，`deepseekbot external-contacts` 支持 `--search`、`--limit` 和 `--cursor`（[#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)）。
