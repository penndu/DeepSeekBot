---
section: Added
---

## en

- Bot questions raised from a Lark group are posted in that group, where anyone with an approved management pairing and the needed capability can answer. Execution approvals stay in the management DM unless you turn group approvals on. Set `groupInteractions` in the platform defaults, or run `deepseekbot messaging-group-interactions <bot-id> --binding <binding-id>` for one app: `--enabled` posts both in the group, `--disabled` keeps both in the management DM ([#5244](https://github.com/BotHarness/DeepSeekBot/issues/5244)).

## zh

- 在飞书群里触发的 Bot 提问会直接发到该群，已获批管理配对且具备相应权限的人可在群里回答；执行审批仍发到管理 DM，除非你开启群聊审批。可在平台默认设置中设 `groupInteractions`，或对单个应用运行 `deepseekbot messaging-group-interactions <bot-id> --binding <binding-id>`：`--enabled` 让两者都发到群里，`--disabled` 让两者都发到管理 DM（[#5244](https://github.com/BotHarness/DeepSeekBot/issues/5244)）。
