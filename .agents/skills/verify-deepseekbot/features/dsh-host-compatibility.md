# DSH compatibility in Channels

## Sources

- `packages/client/src/index.ts`
- `packages/client/src/client/host-compatibility.ts`
- `packages/client/src/client/connection-diagnostics.tsx`
- `packages/client/src/client/bot-sidebar-view.tsx`
- `packages/client/src/client/bot-sidebar-rows.tsx`
- `packages/client/src/client/diagnostic-log.ts`
- `packages/client/src/client/diagnostic-logs-dialog.tsx`
- `packages/host-protocol/src/host-compatibility.ts`
- `packages/core/src/cli/cli-doctor.ts`
- `packages/core/src/diagnostics/connection-analysis.ts`

## Terms

- Channel
- Roster

## Sub-features

- A missing Channel list route or an Activity reconnect surfaces possible causes and four diagnostic actions in the Channel list. A mismatch can explain a missing route even when the core Plugin cannot provide its version.
- The expanded panel and collapsed rail offer the same diagnostic actions. Available Channels remain usable.
- The existing bug-report and log routes provide downloads when available. If the routes fail, the Client offers its recent connection event codes and the offline Host log command.
- The analysis prompt includes detected versions and a bounded excerpt. Opening an issue leaves attachment review and submission to the Human.
- `deepseekbot doctor` reports the same possible causes and points to the evidence commands and its `analysisPrompt`.

## How to get to it (user POV)

Open the isolated Host's Web Client and select Bot mode. Read the connection card below the Channels header. At a medium viewport width such as 800 px, collapse the sidebar and open **Connection diagnostics** from the warning button.

## Driving it with verify-app

1. Start a healthy isolated Host using the pinned DSH release. Open Bot mode and confirm Channels has no diagnostic card. Confirm online `doctor` reports the running versions and a healthy Plugin.
2. Stop that Host before launching a task-owned Profile with DSH `0.2.3-alpha.3` and Node 24.22.3. Follow the `dsh-dev` note for a degraded Profile when core activation fails. Check the real Channel list response for HTTP 404 and capture Channels in English and Chinese in both themes. The card names a mismatch as a possible cause and shows the detected version.
3. Open **View Host and Client logs** and verify the Client events and offline Host command are visible if the Host routes fail. Download both the bundle and the logs. Check that the files contain the connection event and that the bundle records the observed failure and versions. Copy the analysis prompt and check those facts in the clipboard. Open **Report an issue** and verify the issue form and instructions to attach the downloads. Leave the issue unsubmitted.
4. At 800 × 900 collapse the Channel list and check the warning with pointer and keyboard, then open the diagnostic actions and dismiss them with Escape.
5. Run `deepseekbot doctor --host <origin> --token-file <file> --home <isolated home>`. Confirm the 404, the version evidence, the offline log and bundle commands, and the analysis prompt. With ordinary connection errors, the Client still enters the reconnect path and removes its diagnostic card when Activity sync resumes.

## Gotchas

- `verify-app doctor` checks bridge health and can fail on a degraded Profile. Product `deepseekbot doctor` returns a troubleshooting report in that state.
- Web evidence exercises the code shared with Desktop. Verify an installed Desktop build separately.
