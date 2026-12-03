# Session context across a Subscription Engine switch

## Sources

- `packages/core/src/features/models/plugin.ts`
- `packages/core/src/engines/{engine-context,engine-host,engine-store}.ts`
- `packages/core/src/cli/cli-agent-file.ts`
- `packages/core/src/features/tob/cli-file-transport.ts`
- `packages/core/src/runtime/{session-model-choices,session-transcript,turn-targets}.ts`
- `packages/client/src/client/session-model-*.tsx`
- `apps/mobile/src/ui/chat/turn-model-switch.tsx`

## Terms

- Orchestrator Session
- Subscription Engine
- Model Choice
- Routing Group

## Sub-features

- A new engine thread receives the DSH Session's recent messages and tool output as quoted text. A committed compaction checkpoint replaces the old context it summarizes.
- Later turns can resume the engine thread using its native ID.
- An idle Orchestrator and a settled Assignment release their child process. The next turn resumes the saved native ID.
- Switching back to a Subscription Engine after DSH turns starts a fresh thread with the saved Session context and no rebuild notice.
- If the native session is lost, an existing Session detail row announces the rebuild. An Assignment with missing saved records reports failure to its Orchestrator.
- Returning to a DSH model resumes the same DSH Session with the engine turns in its model-visible history.
- `session-model-presentation`: The desktop Session detail header shows the title and progress. An engine Session adds a chip with the external-engine badge, the engine and its account, for example “Codex · ChatGPT Pro”; a native Session has no chip. At narrow widths the DSH Session header shows the same chip beside “Back to” the Bot. The marker, composer trigger, Group work row and phone Session row carry the same badge. Its timeline marks only Turns where the recorded model changed and shows the Routing Group fallback reason when available. Check the short catalog name, brand logo and Sub or API badge. Models without a catalog entry display their ID. The phone conversation shows the Turn marker on its first visible reply, and the message menu retains time and the full model path.
- `session-model-choice`: Open a root Session in the desktop Sessions panel and use Model Choice in its composer. Pick a Model Choice (a model or Routing Group) while a Turn runs. The chip says “Next turn” with the selected name. When the current Turn completes, send the next prompt and verify the model switch. Use “Use Bot default” to clear and verify the next Turn returns to its default. Repeat for an Assignment when its composer is available. A Team member’s list and Host mutation require grants for the choices. Use `session-model` and `session-transcript` to compare the saved choice, the active Turn’s choice and recorded model switches.
- `session-human-input`: Send a DM and a Group mention to an engine-backed Bot. Open its Orchestrator Session from Sessions and check that the title and each input use the Human text. Repeat with a message steered into an active turn and compare to the inputs in `session-transcript`.

## How to get to it (user POV)

Open a Bot's DM on a local Host. Switch its Orchestrator between a DSH model and a signed-in Subscription Engine, and ask it to recall facts from earlier turns.

## Driving it with verify-app

On an isolated, signed-in Host running the change, create a disposable Bot with a working DSH default and no Session Model Choice override. Check `deepseekbot engine status` for an available Codex subscription. Add “Do not call Channel history or Memory tools” to each DM. Let each turn settle before changing the engine.

1. Run `deepseekbot engine use <bot> none --role orchestrator`. DM “Remember ORCHID-37. Reply only ACK.” Expect `ACK`.
2. Run `deepseekbot engine use <bot> codex --role orchestrator --fallback off`. DM “Remember AMBER-19. Reply with the first code only.” Expect `ORCHID-37`.
3. Run `deepseekbot engine use <bot> none --role orchestrator`. DM “Remember COBALT-51. Reply with the code from the previous turn only.” Expect `AMBER-19`.
4. Run `deepseekbot engine use <bot> codex --role orchestrator --fallback off`. DM “Reply with all three codes in the order I gave them.” Expect `ORCHID-37`, `AMBER-19`, and `COBALT-51` in one reply.
5. Run `deepseekbot bot-sessions <bot> --limit 20` and `deepseekbot session-transcript <bot> --session <id>`. Confirm one Orchestrator Session across the four turns, the expected targets, no Channel history or Memory reads, and no rebuild notice. Check `deepseekbot channel-timeline <dm-channel-id> --limit 30` for one reply per DM.
6. Repeat with a fresh Bot and replace `codex` with `claude` in the engine commands.

### Idle and lost native sessions

1. In a task-owned isolated Profile, send a synthetic fact to a subscribed Orchestrator. After the turn settles, record the engine child PID and the saved native ID. Wait for 30 seconds of idle time and confirm the PID exited. Send a second DM and confirm the engine process reopened with the stored native ID and remembered the fact.
2. With the child process stopped, move the disposable native conversation file aside within that Profile. Send another DM asking for the fact. Verify the reply, a new native ID, and the rebuild notice in `session-transcript` under the original Bot Session ID. Use the same procedure for an Assignment and send its next request through `bot-tool`.
3. As a separate destructive fixture confined to the disposable Profile, withhold the Assignment's saved Session events too. The next request should lead to a failed Assignment Report in its Orchestrator's Inbox. Check the Assignment and `activity` using the same Session ID.
4. Verify the shared Assignment Concurrency Limit by keeping one engine Assignment working at a limit of one and trying to create another Assignment. Require a capacity refusal. Confirm the next create succeeds after the first engine child exits and its Assignment settles.

## Gotchas

- The Codex sign-in belongs to the isolated Host's engine home. Authenticate it through the existing Codex login flow.
- A replay can verify the seed at the app-server boundary. The subscription account is required for a live Codex recall result.

## Managed CLI from the engine shell

On a local isolated Host with a signed-in subscription, give the Tob Orchestrator a Windows PowerShell or POSIX Shell command such as `deepseekbot group-create "CLI probe" --operation-key engine-cli-probe-001` in its Human DM. Approve the engine's Shell request if it asks. Confirm that the DM then has a `deepseekbot group-create` operation approval and that the Group is absent before the decision. Allow it once, check the Group's canonical record via CLI and correlate it to the original Shell call in the Session transcript. Run with a fresh key for each engine. Without a subscription, run `pnpm exec vitest run --maxWorkers=1 packages/core/test/engine-cli-shell.test.ts` for the engine launch and broker boundary.

On Linux and macOS with Codex, set the Tob chat mode to `workspace-write`. In the same Shell call, run `deepseekbot settings botharness-client` before the group write. Check that the read returns settings, the write waits for the Tobs card, and the Group appears after **Allow once**. Save the read and write results and the native Codex rollout's applied policy with `network_access: false`. Verify that a direct write to a disposable path outside the workspace and permitted temporary roots is refused, and that direct connections to a public URL and the test Host's listening loopback port are refused.

With the same engine Session open, revoke the management grant and run `deepseekbot capabilities` in the Bot's Human DM. Restore the grant and repeat the command in that Session. Expect a refusal before the grant is restored and success afterward. The retired Claude subagent regression is in `packages/core/test/engine-subagents.test.ts`.
- Phone Session header (#4559): open an engine Session on iOS and Android. The line under the title shows the computer, the folder and `session-header-engine` with the engine and plan ("Codex · Pro"), never an email or account id; a DSH Session shows no engine text. The title's accessibility label and the title menu header end with the same text.
