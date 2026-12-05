# Bot-to-Bot Group mentions and wake

A PersonaBot in a Group mentions a colleague, the colleague shows as a mention badge and wakes, even when its Group wake policy is `mentions`. This is how a coordinator Bot hands out work and how workers report back.

## Sources

- `packages/core/src/channels/{bot-mention-text,all-bot-mention}.ts`
- `packages/core/src/channels/{causal-sending,group-wake-budget,sqlite-store.append}.ts`
- `packages/core/src/runtime/{runtime-admission,group-digest}.ts`
- `packages/core/src/messaging/mention-text.ts`
- `packages/core/src/runtime/{bot-message-tool,session-mentions}.ts`
- `packages/client/src/client/{group-wake-policy-list,wake-policy-entry}.tsx`

## Terms

- Actor mention
- Wake Policy
- Inbox Admission

## Sub-features

- `mention by ID`: `bot_send_message` with `mention_bot_ids`.
- `mention by name`: `bot_send_message` whose body has `@` and a joined colleague's exact display name. The Host turns it into the same mention.
- `wake`: the mentioned Bot gets a `group-mention` Inbox Admission and a run within the existing hop limit.

## How to get to it (user POV)

- Create a Group with two or more Bots, open each member's wake setting in the Group and choose mentions only, then mention one Bot and ask it to report to another with `@`.

## Driving it with verify-app

Preconditions: `launch` reported a model credential and `doctor` passes.

- **Scripted.** `node scripts/e2e-llm-scenarios.mjs --name <n> --scenario worker-reports-to-coordinator` (add `two-workers-report`, `coordinator-delegates`). It creates fresh Bots, a mentions-only Group and the Human message, then waits for the proof. Add `--runs <n> --model <provider/model>` (repeatable) to compare pass rate and tokens across models.
- **Canonical state.** `rpc botharness/channelMessages '{"channelId":"<group>"}'`. The worker's message carries `mentions` with the coordinator's `botSlug`, and `deliveries` lists that slug as `handled`.
- **Visible result.** `shot` the Group: the coordinator's name renders as a badge with its avatar at the start of the worker's message, not as plain `@` text.

## Gotchas

- The model's wording varies; assert on `mentions` and `deliveries`, never on the reply text.
- Two members with the same display name make a typed `@Name` fail the send with both IDs; the Bot is told to retry with `mention_bot_ids`.
- A local Group shares 16 automatic Bot-to-Bot wakes per originating message. To exercise the limit, send one Human greeting to five Bots with the all-message wake policy and let them reply. Use the Group timeline and `channelMessages` to check that later posts still appear and the first blocked ordinary wake adds one localized pause line with no delivery. Count `group-ordinary` Admissions with a wake policy on Bot posts for that root. Check that explicit `group-mention` Admissions can continue after the pause and that a new Human message starts a fresh root.
