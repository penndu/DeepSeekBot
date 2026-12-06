---
section: Security
---

## en

- The Host no longer writes its launch token to logs. When Host output goes to a file such as `host.log`, journald or a service log, the `dsh web:` URL and any other URL credential (`token`, `key`, `secret`, `password`, `code` and similar, in the query or fragment) appear as `token=[redacted]`. The same rule covers `logs.db`, diagnostic bundles, the log export, bug reports and the analysis prompt. A terminal still shows the full sign-in URL. A Host whose output goes to a file writes the sign-in URL to the private file `$DSH_HOME/botharness/launch-url` instead. **Upgrade note:** logs written before this update may still contain old launch tokens. Restart the Host to get a new launch token (Tobs has no separate rotation command), then delete or scrub old `host.log` files and any reports you made from them ([#6251](https://github.com/BotHarness/DeepSeekBot/issues/6251)).

- **VPS and systemd users: where to find the sign-in URL after upgrading.** A Host that runs as a service writes its output to a file or journald, so `journalctl` and `host.log` now show `dsh web: http://…/?token=[redacted]`. Read the full sign-in URL from the private file instead: `cat "$DSH_HOME/botharness/launch-url"`. The default `$DSH_HOME` is `~/.dsh`; use the home your service sets. The file is readable only by the service user and changes on every Host start. Scripts that scraped the URL from the log should read this file. A supervisor that must keep the full URL in its own private log can set `BOTHARNESS_UNREDACTED_HOST_OUTPUT=1`. Restarting the Host does not sign out browsers that are already signed in; to sign out every browser, follow the steps in [#6254](https://github.com/BotHarness/DeepSeekBot/issues/6254) ([#6251](https://github.com/BotHarness/DeepSeekBot/issues/6251)).

## zh

- Host 不再把启动 token 写进日志。当 Host 的输出写入文件（如 `host.log`、journald 或服务日志）时，`dsh web:` 地址以及其他 URL 里的凭据（查询参数或片段中的 `token`、`key`、`secret`、`password`、`code` 等）会显示为 `token=[redacted]`。同一规则也适用于 `logs.db`、诊断包、日志导出、问题报告和分析提示词。在终端里运行时仍会显示完整的登录地址。输出写入文件的 Host 会把登录地址写到私有文件 `$DSH_HOME/botharness/launch-url`。**升级提示：**升级前写下的日志里可能还留有旧的启动 token。请重启 Host 以获得新的启动 token（Tobs 没有单独的轮换命令），然后删除或清理旧的 `host.log` 以及据此生成的报告（[#6251](https://github.com/BotHarness/DeepSeekBot/issues/6251)）。

- **VPS / systemd 用户：升级后到哪里找登录地址。**以服务方式运行的 Host 会把输出写进文件或 journald，所以升级后 `journalctl` 和 `host.log` 里显示的是 `dsh web: http://…/?token=[redacted]`。完整的登录地址请从私有文件读取：`cat "$DSH_HOME/botharness/launch-url"`。`$DSH_HOME` 默认是 `~/.dsh`，如果服务里另外设置了，以服务里的为准。这个文件只有运行服务的用户能读，每次启动 Host 都会更新。原来从日志里抓地址的脚本，请改成读这个文件。如果你的服务管理程序必须在自己的私有日志里保留完整地址，可以设置 `BOTHARNESS_UNREDACTED_HOST_OUTPUT=1`。重启 Host 不会让已经登录的浏览器退出登录；要让所有浏览器都退出登录，请按 [#6254](https://github.com/BotHarness/DeepSeekBot/issues/6254) 里的步骤操作（[#6251](https://github.com/BotHarness/DeepSeekBot/issues/6251)）。
