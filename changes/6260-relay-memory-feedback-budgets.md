---
section: Fixed
---

## en

- Fixed large Memory files, large Memory changes and message feedback downloads failing to load over the relay. A long Memory file now opens with its start and a note, and the full file downloads on Web and desktop or opens in the share sheet on the phone. A large change lists every file, marks the ones cut short and loads one file's diff on request. Feedback archives of any size download in parts. `deepseekbot memory-commit-diff` takes `--path` and `--max-bytes`, `memory-file`, `memory-diff` and `memory-working-diff` take `--max-bytes`, and `feedback-download` reads one part with `offset` and `length` ([#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)).
- On a phone app from 1.8.0 or earlier, opening a Memory file of about 2 MiB or more, or downloading a feedback archive of about 1 MiB or more, still fails over the relay. Update the phone app to 1.8.1 ([#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)).

## zh

- 修复了记忆文件很大、记忆变化很大，以及下载消息反馈诊断包时，通过中继读取失败的问题。很长的记忆文件现在先显示开头并给出提示，网页和桌面端可下载完整文件，手机可通过分享面板打开完整文件。很大的变化会列出所有文件，标出未完整显示的文件，并可单独加载某个文件的改动。任意大小的反馈诊断包都会分段下载。`deepseekbot memory-commit-diff` 支持 `--path` 和 `--max-bytes`，`memory-file`、`memory-diff` 和 `memory-working-diff` 支持 `--max-bytes`，`feedback-download` 可用 `offset` 和 `length` 读取一段（[#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)）。
- 1.8.0 及更早版本的手机 App 通过中继打开约 2 MiB 及以上的记忆文件，或下载约 1 MiB 及以上的反馈诊断包，仍会失败。请把手机 App 更新到 1.8.1（[#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)）。
