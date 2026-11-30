---
section: Fixed
---

## en

- A Composio call is now checked against every place that can name its account, including `tools[].account`. Calls with an unknown or conflicting account are refused before the approval, and a one-time grant is used up by the account that runs ([#5811](https://github.com/BotHarness/DeepSeekBot/issues/5811)).

## zh

- Composio 调用现在会核对所有能指定账号的位置，包括 `tools[].account`。账号未知或前后不一致的调用在审批前就会被拒绝，一次性授权由实际使用的账号消耗（[#5811](https://github.com/BotHarness/DeepSeekBot/issues/5811)）。
