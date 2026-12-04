# Three-action tool approval and coherent Full Access

## Sources

- `packages/core/src/features/approvals/plugin.ts`
- `packages/core/src/workspaces/{tool-approval,tool-approval-rules,shell-approval-prefix,approval-reviewer,grants}.ts`
- `packages/core/src/features/approvals/{methods,rpc}.ts`
- `packages/core/src/workspaces/connector-approval-rules.ts`
- `packages/core/src/features/connectors/approval-rules.ts`
- `packages/core/src/workspaces/tool-approval-{review,types}.ts`
- `packages/client/src/client/{tool-approval-card,approval-settings,request-scene}.tsx`
- `packages/core/src/workspaces/browser-approval.ts`
- `packages/host-client/src/shared/{skill-install,browser-site}.ts`

## Terms

- Tool Approval Rule
- Approval Reviewer
- Access policy

## Sub-features

- Behavior ID: `desktop.approval.three-actions`.
- Ordinary Channel, Activity and companion reuse renders Allow once / Always allow / Reject.
- Always allow remembers only the selected tool in the current Bot/role/authority scope; changed inputs match, another tool or revoked rule does not.
- Permission and policy management offers Always allow in a separate explicit scope; old ordinary rules do not gain this authority. Full Access ordinary actions do not ask; sensitive management still asks until the Human opts in.
- The CLI saves Shell prefixes from a pending card, then checks compound matches, rule scope, revocation and template precedence.
- Schema generation 104 preserves legacy rules and normalizes old top-level Full Access Assignment approval policy without widening its permissions.
- Browser and Computer tools offer the same saved action; Browser rules survive a new Session for the same Bot/tool/target. Change the target and verify a new card, revoke its rule and verify prompting returns.
- Device rules remain tool-specific inside the same Session: approving browser_open must not approve browser_click, and revoking browser_open must restore its card immediately. Switch targets away and back, restart the Host and verify the old scope does not return. Changing the Browser Profile must also prompt.
- Tob install/restart/delete cards accept saved tool rules but retain command confirmation, revision and deletion-token checks. Phone secret_cli notifications expose Always allow; external reviewers retain approve/save-rules checks.

## How to get to it (user POV)

Bot mode → the synthetic **2080 审批体验** Channel → Messages → a native PowerShell approval card. Read the disclosed current-tool scope, then choose **Always allow**. A later changed-input call of that tool completes without a new card. Revoke the saved rule in the folder/access panel, or through the online CLI, and another request asks again.

Enable Full Access for only that QA Bot through its existing confirmation. Ordinary marker output runs directly. A recognized permission-management command still produces a card; Always allow is enabled. Save it, verify a later matching call reaches execution without a new card, revoke the rule and verify prompting returns. Reject it and verify no authorization was changed.

## Driving it with verify-app

```bash
pnpm build
node scripts/verify-app.mjs launch --name ax2080-simple
node scripts/verify-app.mjs doctor --name ax2080-simple
node scripts/e2e-tool-approval-simple.mjs --name ax2080-simple
```

This Windows native-pwsh journey creates a synthetic Bot, uses real model calls, clicks Web Always allow, then checks changed input, other-tool rejection, CLI revoke/allow-once, Full Access ordinary output and explicitly rememberable management. It retains screenshots, card crops, ARIA, Client diagnostics, native trace, canonical decisions and rules. The model must report actual tool output; a successful decision call is not execution proof.

For a baseline capture, provide `--capture-report <private-json> --expect-legacy`. The private record identifies an existing task-owned instance, Bot and pending request. This mode reads and captures only; it does not decide or create a Bot. Never use a Human's real request as a disposable verification input.

## Bot-specific saved card rules (#4245)

Open Bot permissions from the composer or the folder/access entry. After saving Always allow on a real card, open **Always allow · this Bot**. Check **From approval card**, tool, execution role, current directory and full scope under View scope against `tool-approval-rules`. Revoke that row and verify canonical readback shows it disabled. Repeat through the online CLI, then Reload the open list. The next same call must return to review. A second Bot using the same template and a template copy must acquire no rule. Model allow-once must not add a rule.

This list reads the existing canonical owner once during permissions refresh; it adds no polling, template lookup or Reviewer work to tool execution. The focused Client test guards one initial rules read and canonical readback after revocation. `auto-approval-breaker.test.ts` guards zero template/Reviewer calls on a saved-rule hit, restored review after revoke, and no new rule from model allow-once. Runtime before/after latency and screenshots remain separate evidence.

## Shell prefix rules (#5459)

With a pending Bash approval for a harmless command in a disposable workspace, read `tool-approval-status <channel> --message-id <card>`. Check that `shellSuggestions` contains the exact command and each applicable prefix. Save a matching pattern with `approval-rule-add <channel> --message-id <card> --prefix "git status *"`. For a compound call, pass each prefix in subcommand order. Read the approval history and rule list, then repeat the covered call with a changed argument. Check the output and each covering rule's count. An uncovered subcommand, different workdir, revoked rule or matching Always ask guidance should produce a new card. If an IM route mirrors the request, its settled card shows the saved pattern text and refreshes when the rule is revoked.

On Android, use the system keyboard and leave a pending Shell card visible with the keyboard closed. Run `heavy node scripts/e2e-mobile-shell-scope-keyboard.mjs <bound-agent-device>` with the command from the T3 device panel. The check opens the scope menu, chooses Custom, and verifies that the first prefix field is focused and the keyboard opens without an extra tap. The sheet stays open for capture or further checks.

## Connector rules (#5898)

With a fixture Gmail account on write, ask for a send. Open the card's details and check that they list app, action and account, then choose Always allow. Repeat with another body: it runs without a card. Another action or account must ask. Read the row in Bot permissions and `tool-approval-rules` (`connector`), revoke it and check that the next send asks. Lower the account to Read and raise it again: the rule must show as inactive.

## Gotchas

- DSH native pwsh uses `sandbox_permissions: danger-full-access`, not Codex's `require_escalated`. A harmless output marker explicitly requesting that mode can exercise the real ask without touching a sensitive file.
- DSH `never` rejects before answerers. Top-level Full Access now keeps `ask`; delegated Subagents retain their native policy. Do not bypass never to manufacture a pass.
- The current shell has a Preview Notice and a workspace rail. Dismiss the actual Continue dialog before navigating; do not wait for a Settings button hidden under the account menu.
- Preserve a failed run and observe before retrying. A model that refuses to call the requested tool is a failed model-path attempt, not a successful approval test.
- Native mobile UI, IM new-rule creation, every Shell Provider, and the full recovery matrix are not qualified by this Web slice. Mobile cards and notification actions submit `allowed-always-tool`; native device rendering and delivery acceptance remain tracked in issue #2742.

## Single-click copy acceptance

The ordinary card explains same Bot, same tool and current authorization scope before selection; different inputs are covered. Click Always allow once: it submits the persistent decision directly, without another confirmation dialog or button. The A shortcut does the same. Check Chinese and English copy in Channel, Activity and companion cards; no cross-tool business category is promised. Settings retain rule revocation.

## Submission and recovery

All three card surfaces show Submitting on the selected action and disable decisions while the request is in flight. A failed status read remains unavailable, not expired. Recheck request reads current Host state without replaying a decision; an actual Host expiry stays expired. The component regression suite covers failed initial reads, failed submission followed by failed status reads, and same-tick duplicate clicks. Browser recovery still needs a real interrupted connection; component coverage is not browser proof.

For first-time setup, the homepage instruction names the actual Allow once button. Full Access copy states that turning it off restores workspace permissions for chat and new Assignments, while existing Assignments retain their creation-time permission.

## Companion reading space

With a visible floating companion, scroll to the latest approval and reply and verify their bottom edge is above the passive avatar and toolbar. The running status above the composer must also remain clear of the avatar. Repeat at 375px width, with reduced motion, and after activity fades; removing every companion returns the space, while toggling companions during history reading must not jump to the latest message. This checks the latest content at the bottom, not arbitrary history positions or intentionally opened companion bubbles/menus.

## Effect labels (#4210)

Effect declarations label cards; they do not require approval. With Full Access, a declared irreversible external tool such as `bot_send_message` runs without a card. On a card that does appear, such as `secret_cli` without Full Access, correlate the captured `effects` with the Web card labels and the CLI bilingual `effectLabels`. Input or result text claiming approval has no authority.

## Request scenes (#5902)

Ask for `skills add <url> --bot <slug> --review <id> --confirm`: the card names the Skill, its source, files, scripts, findings and who gets it, with **View the full call**. With Browser Access on and no Session authority, ask for `browser_open`: the card shows an address bar with the real host, the Browser Target and profile, and that Allow once covers the Session. `browser_click` shows the general card with the browser.

On Android, at the default and the largest font size, a long host and path in the address bar and a long sender line on an email card wrap inside the card in chat, Activity and the approval screen; none is cut off at the card's right edge (#6067).
