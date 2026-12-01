---
section: Fixed
---

## en

- A question's message in Lark and other chat apps now shows the answer once it is stored, whether it was answered by card, by text or in the Web client, and after a restart. The earlier fix ([#5954](https://github.com/BotHarness/DeepSeekBot/pull/5954)) was incomplete: a timed question's card could still show the instructions after "Answered", or not change at all when it was answered in the Web client ([#5236](https://github.com/BotHarness/DeepSeekBot/issues/5236)).

## zh

- 在 Lark 等聊天应用里，提问的答案保存后，原消息现在会显示答案；用卡片、文字或 Web 客户端回答，以及重启之后都一样。之前的修复（[#5954](https://github.com/BotHarness/DeepSeekBot/pull/5954)）不完整：限时提问的卡片可能在「已回答」后仍显示操作说明，或在 Web 客户端回答后完全不更新（[#5236](https://github.com/BotHarness/DeepSeekBot/issues/5236)）。
