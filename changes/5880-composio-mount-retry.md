---
section: Fixed
---

## en

- When Composio's tools fail to load for a Bot, the Host tries again on a new Composio session with growing waits, instead of leaving the Bot without them until a connection changes ([#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)).

## zh

- Bot 的 Composio 工具加载失败后，Host 会换新的 Composio 会话、按逐渐变长的间隔重试，不用等到连接有变动才恢复（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。
