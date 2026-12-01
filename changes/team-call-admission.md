---
section: Changed
---

## en

- Member carriers now check a call's admission again before they reply, and check each stream event before they send it. A change that ends the caller's own access still gets its reply ([#5959](https://github.com/BotHarness/DeepSeekBot/pull/5959)).
- After a refused reply, the desktop composer checks whether the Host saved the message before it can be sent again ([#5959](https://github.com/BotHarness/DeepSeekBot/pull/5959)).

## zh

- 成员连接在回复前会再次检查调用是否仍被允许，并在发送每个流事件前检查。结束调用者自身访问的更改仍会收到回复（[#5959](https://github.com/BotHarness/DeepSeekBot/pull/5959)）。
- 回复被拒绝后，桌面输入框会先确认 Host 是否已保存消息，再允许重新发送（[#5959](https://github.com/BotHarness/DeepSeekBot/pull/5959)）。
