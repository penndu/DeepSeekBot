---
section: Security
---

## en

- A Composio tool now counts as a read only when it is on a reviewed list for the 20 featured apps. A tool that takes or returns a credential, or whose purpose is to hand out a link that works without login, is not on it. Everything else, including `GOOGLESHEETS_FIND_REPLACE` and every tool of other apps, counts as a write: refused on Read-only access and approved otherwise ([#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)).
- For an app without reviewed reads, the Bot is told that Read access runs nothing there, so it tells you instead of asking for write access ([#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)).
- A Composio batch entry with a key other than `tool_slug`, `arguments` or an account selector is refused with a message that names the key ([#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)).

## zh

- Composio 工具现在只有在 20 个常用应用的审阅清单里才算读取。会接收或返回凭据、或者用途就是给出免登录链接的工具不在清单里。其他工具（包括 `GOOGLESHEETS_FIND_REPLACE` 和其他应用的所有工具）都算写入：只读权限下拒绝，其他情况需要审批（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。
- 应用没有审阅过的读取时，Bot 会得知只读权限在那里什么都不能运行，于是会告诉你，而不是去申请写权限（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。
- Composio 批量调用的条目如果带有 `tool_slug`、`arguments` 和账号选择之外的字段，会被拒绝，并指出是哪个字段（[#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)）。
