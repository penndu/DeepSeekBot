---
section: Fixed
---

## en

- Fixed long Session histories, Bot profile Assignments, the chat list and the Web and desktop Memory explorer failing to load over the relay when they are large. Session history now opens with its newest entries and loads earlier ones with Show N earlier entries, the profile reads active Assignments in pages, the chat list loads in pages with short previews, and the Memory explorer reads one folder at a time with Load more. `deepseekbot session-transcript` takes `--before`, `--limit` and `--max-bytes`, and `deepseekbot channels` takes `--preview`, `--limit` and `--cursor` ([#6252](https://github.com/BotHarness/DeepSeekBot/issues/6252)).

## zh

- 修复了会话记录很长、Bot 资料页委派任务很多、聊天列表很长，以及网页和桌面端记忆文件很多时，通过中继读取失败的问题。会话记录现在先显示最新的部分，可用「显示较早的 N 条记录」加载更早的内容；资料页分页读取进行中的委派任务；聊天列表分页加载并只带简短预览；记忆浏览器一次读取一个文件夹，并可「再加载」。`deepseekbot session-transcript` 支持 `--before`、`--limit` 和 `--max-bytes`，`deepseekbot channels` 支持 `--preview`、`--limit` 和 `--cursor`（[#6252](https://github.com/BotHarness/DeepSeekBot/issues/6252)）。
