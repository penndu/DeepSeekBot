---
section: Added
---

## en

- A connector call that needs approval (own-client Google or Composio) now offers Always allow for that action with that account. A batch saves exactly the actions and accounts the card's details list. The rules appear by name with the other rules, in the app and the CLI, and end when the account, its access or the Bot's owner changes ([#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)).
- The Bot's Approval Template can allow a connector call. The Auto-approved record names the app, action and account. It is asked only when it sees the whole call, and its model provider receives the recipients, subject and body. Full Access never answers one ([#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)).
- A Google outage or one Composio refresh that misses an account no longer marks the account as signed out ([#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)).

## zh

- 需要审批的连接器调用（自有 Google 客户端或 Composio）现在可以对“这个操作加这个账号”选「总是允许」。批量调用只保存卡片详情里列出的操作和账号。这些规则以可读的名称和其他规则一起显示在应用和 CLI 里；账号、账号权限或 Bot 所有者变化后失效（[#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)）。
- Bot 的审批模板可以允许连接器调用，自动批准记录会写明应用、操作和账号。审批员只有看得到整个调用时才会处理，它的模型服务商会收到收件人、主题和正文。Full Access 不能答复这类调用（[#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)）。
- Google 暂时连不上，或 Composio 某一次刷新没列出某个账号时，不再把账号标为已退出登录（[#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)）。
