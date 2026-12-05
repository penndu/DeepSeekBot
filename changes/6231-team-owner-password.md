---
section: Fixed
---

## en

- Fixed setting the Owner password for Team mode in Tobs Desktop, which failed with “Something went wrong. Try again.” for every password. The desktop runtime offers native Argon2 but cannot run it; the Host now falls back to the built-in hashing. If saving still fails, the form offers diagnostics (logs, a diagnostic file, an analysis prompt and an issue report) instead of a bare retry ([#6231](https://github.com/BotHarness/DeepSeekBot/issues/6231)).

## zh

- 修复 Tobs 桌面端开启团队模式时设置所有者密码总是提示「出错了，再试一次」的问题。桌面运行环境提供原生 Argon2 却无法执行；Host 现在会改用内置的哈希实现。如果仍然保存失败，表单会提供诊断入口（日志、诊断文件、分析提示词和问题报告），不再只让你重试（[#6231](https://github.com/BotHarness/DeepSeekBot/issues/6231)）。
