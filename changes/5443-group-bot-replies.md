---
section: Fixed
---

## en

- An original group message can trigger up to 16 automatic Bot-to-Bot wakes. A notice appears once when the limit blocks an automatic wake. Explicit @mentions still wake Bots within the existing hop limit ([#5443](https://github.com/BotHarness/DeepSeekBot/issues/5443)). 1.8.1 adds a database index. Back up the Profile before upgrading because 1.8.0 can't open a 1.8.1 Profile.

## zh

- 群聊中，每条原始消息最多引发 16 次 Bot 之间的自动唤醒。达到上限后，首次拦截自动唤醒时会显示一条提示。Bot 通过 @ 点名仍可在现有跳数限制内唤醒其他 Bot（[#5443](https://github.com/BotHarness/DeepSeekBot/issues/5443)）。1.8.1 新增数据库索引。升级前请备份 Profile，因为 1.8.0 无法打开 1.8.1 的 Profile。
