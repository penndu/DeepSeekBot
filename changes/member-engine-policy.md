---
section: Changed
---

## en

- After upgrading an enforced Host, existing member Bots using subscription engines stop with `engine-member-unisolated` unless the Host Owner enables **Allow member Bots on subscription engines (unisolated)**. An available configured fallback can continue the turn. The Host retains the engine choice and native session so the Bot can resume when allowed. ([#4183](https://github.com/BotHarness/DeepSeekBot/issues/4183))

## zh

- 强制隔离的 Host 升级后，正在使用订阅引擎的成员 Bot 会以 `engine-member-unisolated` 停止，除非 Host Owner 开启**允许成员 Bot 使用订阅引擎（无隔离）**。如果已配置可用的备用模型，该轮可继续。Host 保留所选引擎和原生 Session，恢复许可后 Bot 可继续使用。（[#4183](https://github.com/BotHarness/DeepSeekBot/issues/4183)）
