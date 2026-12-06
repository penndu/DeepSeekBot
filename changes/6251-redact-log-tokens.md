---
section: Security
---

## en

- The Host no longer writes its launch token to logs. When Host output goes to a file such as `host.log`, journald or a service log, the `dsh web:` URL and any other URL credential (`token`, `key`, `secret`, `password`, `code` and similar, in the query or fragment) appear as `token=[redacted]`. The same rule covers `logs.db`, diagnostic bundles, the log export, bug reports and the analysis prompt. A terminal still shows the full sign-in URL. A Host whose output goes to a file writes the sign-in URL to the private file `$DSH_HOME/botharness/launch-url` instead. **Upgrade note:** logs written before this update may still contain old launch tokens. Restart the Host to get a new launch token (Tobs has no separate rotation command), then delete or scrub old `host.log` files and any reports you made from them ([#6251](https://github.com/BotHarness/DeepSeekBot/issues/6251)).

## zh

- Host 不再把启动 token 写进日志。当 Host 的输出写入文件（如 `host.log`、journald 或服务日志）时，`dsh web:` 地址以及其他 URL 里的凭据（查询参数或片段中的 `token`、`key`、`secret`、`password`、`code` 等）会显示为 `token=[redacted]`。同一规则也适用于 `logs.db`、诊断包、日志导出、问题报告和分析提示词。在终端里运行时仍会显示完整的登录地址。输出写入文件的 Host 会把登录地址写到私有文件 `$DSH_HOME/botharness/launch-url`。**升级提示：**升级前写下的日志里可能还留有旧的启动 token。请重启 Host 以获得新的启动 token（Tobs 没有单独的轮换命令），然后删除或清理旧的 `host.log` 以及据此生成的报告（[#6251](https://github.com/BotHarness/DeepSeekBot/issues/6251)）。
