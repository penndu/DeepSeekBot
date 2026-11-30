---
section: Security
---

## en

- A Composio tool now counts as a read only when it is on a reviewed list for the 20 featured apps. Everything else, including `GOOGLESHEETS_FIND_REPLACE` and tools of other apps, counts as a write: refused on Read-only access and approved by card otherwise ([#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)).
- A Composio batch entry with a key other than `tool_slug`, `arguments` or an account selector is refused with a message that names the key ([#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)).

## zh

- Composio 工具现在只有在 20 个常用应用的审阅清单里才算读取。其他工具（包括 `GOOGLESHEETS_FIND_REPLACE` 和其他应用的工具）都算写入：只读权限下拒绝，其他情况需要审批卡（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。
- Composio 批量调用的条目如果带有 `tool_slug`、`arguments` 和账号选择之外的字段，会被拒绝，并指出是哪个字段（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。
