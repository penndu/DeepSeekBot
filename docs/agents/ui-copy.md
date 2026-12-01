# UI copy

Use this guide when you write or change text a person reads in the product: the web client, the desktop app and the mobile native app. It covers labels, buttons, placeholders, empty states, errors, notifications, permission prompts and the small dimmed hint, footer and caption lines under controls. English and Chinese follow the same rules.

## Design before copy

Apply the shared [UI design standard](ui-design.md) ([中文](ui-design.zh.md)) before adding explanatory text. Layout, icons, controls and interaction carry the task; descriptions supplement necessary facts. Keep meaningful labels, accessibility names and decision-critical consequences visible.

## Names

- Call a PersonaBot **Bot** in the UI: "New Bot", "Search Bots and Channels", "搜索 Bot 和频道". `PersonaBot` stays the domain term in [GLOSSARY.md](../../GLOSSARY.md), code, ADRs and developer docs; only the visible text says Bot.
- Use the other product nouns from GLOSSARY.md as they are (Channel, Memory, Orchestrator, Assignment), with the casing the surrounding screen already uses.
- Keep internal ids, protocol names, config keys and error codes out of the UI. Show them only where the reader needs them to act, such as a copyable diagnostic.

## Keep it short and plain

Write for a reader who glances at the screen. They should understand the line on first read.

1. **Say the one thing the reader needs.** What happens, or what to do next. Drop edge cases, internal mechanics and anything the screen already shows.
2. **One short sentence per caption, two at most.** A dimmed hint under a control is a reminder, not documentation. If a rule needs a paragraph, it belongs in the docs site, linked from the screen.
3. **Plain words.** "This phone only", not "Persisted per device; push notifications are unaffected". Prefer everyday verbs and the reader's nouns.
4. **Keep the facts that protect the reader.** Privacy limits, what is or is not revoked, irreversible actions and security risk stay, stated briefly. A confirm dialog for a dangerous action may be longer than a caption; do not cut its risk statement.
5. **No repetition.** Do not restate the title or the label in the hint.
6. **Errors say what failed and what to do.** "Could not save. Try again." Not a stack of causes.

Examples:

| Before                                                                                                                                                                                                         | After                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Choose what the navigation number includes. Each pending item or unread conversation counts once. This device only; push notifications are unchanged.                                                          | Choose what the badge number counts. This phone only.                       |
| Get a notification when a Bot needs you or replies to you. It shows the Channel, what the Bot needs, and a short preview of the command, question or message. Private input requests never show their content. | Get notified when a Bot needs you or replies. Private input is never shown. |
| 仅把这个文件夹授权给此 Bot；不开启项目写入，不更改事项权限或审批规则。                                                                                                                                         | 只把这个文件夹授权给此 Bot，其他权限不变。                                  |

## Team 与权限的用户用语

Team management, Bot permissions, pairing and approval cards share one vocabulary. Domain terms and code identifiers keep their [GLOSSARY.md](../../GLOSSARY.md) names; only the visible text follows this table.

**Describe access from the protected object's side.** Say who can reach or use the Bot. Never write "the Bot can contact…" or "the role can access…".

| Concept                         | 中文                                     | English                                               | Avoid                                 |
| ------------------------------- | ---------------------------------------- | ----------------------------------------------------- | ------------------------------------- |
| External IM people and a Bot    | 联系：谁可以联系它／谁联系不到它         | Reach: who can reach it, who can't reach it           | 访问, 对话, 能对话的 Bot              |
| Internal members and a Bot      | 使用：谁可以使用它                       | Use: who can use it                                   | 访问                                  |
| Approving a request             | 批准后，对方还能联系到这些 Bot           | Once approved, they can also reach these Bots         | 这个角色还能访问哪些 Bot              |
| Pairing, from the Bot's side    | 陌生人要先申请，批准后才能联系到这个 Bot | Strangers must ask first, then reach it once approved | 必须经过配对                          |
| Host Owner, a Bot's owner       | Owner                                    | Owner                                                 | 所有者, 负责人, Host 所有者, 主人     |
| Not shared with others          | 私有                                     | Private                                               | 私密 (私密输入 is a separate feature) |
| Person permission exception     | 单独设置                                 | Individual setting                                    | 个人例外                              |
| Log of views of private content | 查看记录                                 | View log                                              | 审计, 访问记录                        |
| Management Delegation Ceiling   | 可以转授给别人／不能转授                 | Can pass on to others, can't pass on                  | 委派, 允许委派                        |
| External Authorization Group    | 分组                                     | Group                                                 | 授权组                                |

**One tri-state.** Choices and status use the same words:

| Where                                                      | Choices                    | Status shown               |
| ---------------------------------------------------------- | -------------------------- | -------------------------- |
| Behavior rules, approval templates, approval cards         | 总是允许／总是询问／不允许 | 允许／总是询问／不允许     |
| A setting with no ask option, such as a role's permissions | 允许／跟随其他角色／不允许 | 允许／不允许               |
| One person, or one Channel, on top of their role           | 允许／跟随角色／不允许     | 允许／不允许／跟随角色     |
| A member's effective permission, summed over their roles   | —                          | 允许／不允许／没有角色允许 |

- Say 「总是允许」 only where 「总是询问」 is also a choice. A role permission can still lose to another role's 「不允许」, so it says 「允许」.
- Conflict rule: 「有冲突时，『不允许』优先，其次『总是询问』」, "On conflict, Don't allow wins, then Always ask." Drop the second half where there is no ask option.
- Approval cards say 「允许这次／总是允许」 and never 始终, matching the 审批模板's 「总是询问／总是允许」.
- 跟随角色 replaces 未设 and 继承.
- Say 「联系不到」 only about what this approval, role or block does: 「这次批准不会让对方联系到其他 Bot」. Another approval, another Bot or a Bot that doesn't ask strangers first may still let them in. Counts of approved people say 「已批准」, not 「可以联系」.

**Plain words instead of implementation terms.** Leave 授权范围, Grant ID and 授权组 out of the copy and name the concrete thing: 「这个文件夹里」. State a leftover effect and where to clear it, not a double negative: 「这个人在某个 App 上还有一条旧屏蔽。要让对方重新联系到 Bot，还需要去……解除」.

| Before                                                                      | After                                                                                   |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 在角色之上，只对这个人在这个 App 上生效。拒绝优先。                         | 只对这个人在这个 App 上单独设置。这里、角色或分组里任何一处设了「不允许」，就以它为准。 |
| 选择“始终允许”后，此 Bot 在当前授权范围使用 {tool} 不再询问，换参数也一样。 | 选「总是允许」后，这个 Bot 在这个文件夹里用 {tool} 不再问你，换参数也一样。             |
| 这个人在某个 App 上还有旧的屏蔽。取消这里的屏蔽后它仍然生效，要到……里清除。 | 这个人在某个 App 上还有一条旧屏蔽。要让对方重新联系到 Bot，还需要去……解除。             |

## Chinese

- Write natural Chinese, not a word-for-word translation. Keep it as short as the English or shorter.
- Keep product names that the UI shows in English (Bot, Orchestrator, Assignment, provider) in English; do not mix in a second translation for the same thing.
- Use full-width punctuation and no space between Chinese characters and punctuation; keep one space between Chinese and Latin words.

## Platform differences

Copy is shared by iOS and Android. It differs only where the platforms' own conventions differ:

- **Capitalization (English).** iOS buttons, alert actions, menu items and navigation titles use Apple's title case; everything else, and all of Android, uses sentence case. Write strings in sentence case; the mobile controls apply title case on iOS (`controlCase` in `apps/mobile/src/ui/platform-copy.ios.ts`).
- **The tap verb (Chinese).** iOS says 「轻点」 and Android says 「点按」, as each system does. Use `tapVerb` instead of writing either one. Leave the verb out when the control already makes the action clear.
- **Platform-only names.** Lock Screen, Live Activities, Dynamic Island and other one-platform features appear only on that platform.

## Please and failures

- Leave out 「请」 and "Please" in labels, hints, empty states and errors. Keep 「请」 only when the reader must go outside the app, for example 「请在系统设置中允许通知」 or 「请在电脑上复制新的链接」.
- Say what failed, then what to do: 「保存失败，再试一次。」 rather than 「无法保存，请重试。」 Keep 「无法」 for what cannot be done at all (「无法撤销」).

## Where copy lives

- Mobile: `apps/mobile/src/ui/strings.ts` (English and Chinese), `apps/mobile/locales/` and the permission texts in `apps/mobile/app.json`. See [apps/mobile/DESIGN.md](../../apps/mobile/DESIGN.md).
- Web and desktop: `packages/client/src/client/locale.ts` (English and Chinese) in the client plugin. See the `dsh-ui` skill.

Fix existing text that breaks these rules when you touch it.

## Enforced by

`node scripts/check-ui-copy.mjs` runs in `pnpm lint` over every string in `zh` and `en` of the two copy files above. Existing findings sit in `scripts/ui-copy-baseline.json`, which only shrinks: new copy must pass, and fixing a baselined string means running `--write` to drop it.

| Rule                                                                                                                                  | Section                 | Autofix                        |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------ |
| Full-width punctuation next to Chinese text                                                                                           | Chinese                 | `--fix` (also `pnpm lint:fix`) |
| One space between Chinese and Latin words                                                                                             | Chinese                 | `--fix`                        |
| No 「请」 unless the reader must leave the app                                                                                        | Please and failures     | No                             |
| No "Please" in English                                                                                                                | Please and failures     | No                             |
| Owner, not 负责人, Host 所有者 or 主人; 总是允许, not 始终允许; 跟随角色, not 未设; 私有, not 私密, in `team.*` and `privateAccess.*` | Team 与权限的用户用语   | No                             |
| Chinese captions at most two sentences; keys named `*Confirm`, `*Warning`, `*Risk`, `*Danger` or `*Consent` are exempt                | Keep it short and plain | No                             |

`node scripts/check-ui-rules.mjs`, also in `pnpm lint`, enforces _Where copy lives_ for the Web client and the mobile app (`apps/mobile/app`, `apps/mobile/src/ui`): JSX text, string children and the `title`, `aria-label`, `aria-description`, `placeholder`, `alt`, `label` and `description` props may not hold Chinese or a phrase of two or more words. Single words, file names and `t()` calls pass. Existing findings sit in `scripts/ui-rules-baseline.json`, which only shrinks.

Internal terms stay out of the copy through `packages/client/test/locale-terms.test.ts`.
