# Approval decisions

How a Bot's tool call gets approved: who may answer, in what order, what a saved answer covers, and what an Approval Template and its Reviewer may and may not do. How it works lives in [the architecture](../architecture/botharness-architecture.md); terms live in [`GLOSSARY.md`](../../GLOSSARY.md); DSH permission modes and full access are in [Session decisions](sessions.md#adr-0205); secret tools are in [Secret decisions](secrets.md). Each section states the current decision, the reasons a reader cannot get from the code, and what enforces it. History is in Git: this file replaces ADR-0207, 0238, 0239, 0249 and 0342 and 0346, and each section lists the ADRs it absorbed.

Two rules govern tool approvals:

- **One owner decides, from one pure function.** `ChannelToolApproval` is the only approval owner. Every path it takes (Full Access, a saved rule, the Reviewer, a Human card) comes from `decideToolApproval` in `workspaces/tool-effects.ts`; the Web card, phone card, IM card and online CLI all submit decisions to that owner. There is no second approval queue or permission store.
- **Only a Human loosens policy.** Changing who or what answers approvals (template selection, a template a Bot uses, the Reviewer model, directory write authority) needs a Human decision or a rule the Human saved for exactly that operation. Neither the model Reviewer nor Full Access can answer it.

## 1. A call is answered in a fixed order, and the card is the last resort

_Formerly ADR-0207 (where the Reviewer runs) and the Full Access part of ADR-0239._

Admission comes first: a call DSH runs without asking never reaches the owner, and plugin and Shell tools reach it only when DSH raises an `approval/request` (§4). For a call that does reach it, the owner tries, in order:

1. **Full Access.** An ordinary request in a Session with Full Access is allowed once, and that authority is checked again before execution. Full Access is about file access; it never answers a connector call (§2).
2. **A saved rule** that matches the call's Bot, role, scope and tool. For a connector call, one rule for each action and account that would ask (§2).
3. **The Approval Reviewer**, if the Bot's effective template is on and the template can be read (§6).
4. **A Tool approval card** to the Human, in the Channel the task came from.

Top-level Full Access keeps its execution mode and uses DSH's native `ask` policy, and the owner answers those asks automatically; DSH `never` would reject a request before dispatch and could not keep management calls Human-only. Delegated Subagents keep their own `never` policy ([Session decisions](sessions.md#adr-0205)). A call marked each-use skips Full Access and saved rules. A connector call is marked as one, so it skips Full Access and every ordinary rule whatever else its flags say; a connector call from a delegated Subagent's own Session, or one started with `bot-tool`, goes to the Human only. `bot-tool` runs as the target Bot, so another Bot's Shell under Full Access could otherwise spend that Bot's rule or Template.

Why: a Bot that hits a card stalls until someone clicks, and the @-wake end-to-end runs timed out for exactly that reason. Cheap deterministic answers go first so the model is called only when nothing the Human already decided covers the call, and the card stays as the answer when nothing else may decide.

Enforced by: `approval-authority.property.test.ts` (for any effects and context, a higher path wins over every lower one and a path is chosen only when its condition holds), `tool-effects.test.ts`, `tool-approval.test.ts`, `full-access-inheritance.property.test.ts`.

## 2. Every card offers Allow once, Always allow and Reject

<a id="adr-0239"></a>
_Formerly ADR-0239 (the three actions) and ADR-0249 (saving rules on every card)._

One click (or the A shortcut) both approves the current call and saves a rule, with no second confirmation. The card's details (the info icon on desktop and Web, Details on the phone) explain the scope before the click; the card body carries no scope line or Host access warning, because the Human asked to keep it to the request and the choices. The secret command-line and MCP service cards are the exception: their scope is the warning that the program receives the secret, so it stays on the card. Always allow saves a revocable `tool` rule for that tool within the same Bot, root role and current Grant and cwd, whatever the input; it is never an all-tools rule and never a directory Grant. The rule kinds are `exact`, `prefix`, `tool`, `secret-cli` and `all-opaque` (a connector rule is an `exact` row of its own); a `secret-cli` rule remembers only the program, account and variable names, and remembering an MCP service keeps its own access checks. Rules live in the Operational Database, are listed with their source and scope, and can be revoked. Each authorized call still returns DSH's native allowed-once outcome. A Shell rule can approve later native escalations beyond cwd, and the card's details say so; cwd is not a sandbox. Browser, Computer, permission-policy and Tob management cards offer Always allow too (§3).

The same decision, `allowed-always-tool`, comes from the Web card, the phone card and the online CLI. An external IM reviewer may save a rule only when it holds current approve and save-rules authority and its Provider supports confirmed rule cards; otherwise its control opens the authenticated app.

### Connector calls: one action with one account

<a id="connector-always-allow"></a>
An own-client Google write or a Composio action without a reviewed read asks. Its card offers Always allow, and the Bot's Approval Template may answer it ([#5898](https://github.com/BotHarness/DeepSeekBot/issues/5898)). The account selection and the Read or Write gate run first: an unclear account or a read-only one is refused before any rule, Reviewer or card.

- **What a rule covers.** One exact action (a Composio slug or a Google tool) with one resolved account, for this Bot, this root role and the current Grant scope, whatever the content. Never all Composio calls, a service or a second account. The card's details list the actions and accounts, with provider and account identity, before the click, or name why Always allow is off, and the save writes exactly that list in the same transaction as the Human's decision; a call or list that changed saves nothing. An action that already has a rule keeps that one row, so one revoke ends it.
- **Batches.** A batch runs without a card only when every action that would ask is covered. Otherwise one card shows the whole batch. Always allow is not offered for more than 20 distinct actions, a summary that is cut, incomplete or unavailable, an unclear account, an unusual slug, an account the Bot holds only Just this once, policy text (§3), or a call from a Subagent or `bot-tool`; a rule never answers such a call either.
- **Storage.** A rule is an `exact` row with a `connector:<action>` tool name, its own scope key and the display names as its input. No other rule kind, scope or tool name reaches that key, and the generic rule match refuses the name, so an old, broad `tool`, `exact` or `all-opaque` rule never answers a connector call and a connector rule answers nothing else. A client that does not know these rules shows the row with its action and account, and shows Always allow disabled on the card: the offer travels as `connectorRule`, not `allowAlways`.
- **When a rule stops.** Two mechanisms, both always on. The scope key holds the Host account id, a digest of its provider, app, external id, identity, revision and the Bot's grant time, and the Bot's and the Host's owner, so a changed account, sign-in, access, grant or owner never matches. Revocation keeps it dead when the old state comes back: the Host revokes such a rule when the account, grant, Bot owner, Host owner or a role changes, at startup, and when the list or a call reads it. A replaced or cleared Composio key revokes every Composio rule. Only a definite answer ends a sign-in: a Google outage, rate limit or server error leaves the account and its rules, and a Composio account counts as gone only after two refreshes in a row miss it. A rule row the Host cannot read is ended and breaks nothing else. Changing a grant's access renews its grant time. The same holds when an account signs in as someone else under the same label, and also when the same person signs in again after the sign-in lapsed. A removed account's rule ends because a new account has a new id.
- **Who may save.** A Human who may approve the Bot's calls outside a Channel's own approval policy: the Bot's owner, or a holder of `approvals.opaqueTools`. Others who may decide the card see Always allow disabled with the reason, also in the companion feed. The rule ends when its saver loses that authority. A Bot that answers a card through the CLI needs a Human decision because that command is management (§3); the save also refuses a caller marked as a Bot, which is a second check and not what keeps Bots out.
- **Dispatch.** The execution guard checks the rule, grant, account, access, arguments and Session again directly before dispatch, and a Just this once grant is still used up there. A rule never raises access.
- **Reviewer.** It sees the Host's summary and the input under the existing masking, never results. Its model provider receives both, including an email's recipients, subject and body. It is asked only when it would see everything: the input and the summary each fit 8,000 characters uncut, the summary is whole, and no field in it is omitted, shortened or hidden. So an email whose body the summary shortens (over 280 characters or six lines) goes to the card. Otherwise a long body or a padded batch could carry a recipient it never saw. Any error or doubt goes to the card. It allows this one call and saves no rule. The record names each action's app, action and account, without recipients or text; people who may not decide the Bot's calls see the apps only.
- **No quick approval.** A push, an external chat card and the Android alert save no rule. Push and external chat offer no quick approval either. The Android gap below stays until [#5829](https://github.com/BotHarness/DeepSeekBot/issues/5829).

Why: Full Access is about files, not about a person's mail or accounts, so it stays out. But a scheduled Bot that meets a card waits for a person, and one tool name carries every Composio call, so the unit a person can judge is one action with one account. The key alone would revive a rule when an old state returns; revocation alone would leave a moment between the change and the revocation.

Enforced by: `approval-authority.property.test.ts`, `connector-approval-rules.test.ts`, `connector-approval-team.test.ts`, `connector-approval-reviewer.test.ts`, `connector-approval-google.test.ts`, `connector-approval-bot-tool.test.ts`, `connector-rule-actions.test.ts`, `connector-rule-card.test.tsx`.

Connector Account requests are another exception. A `connector_request` card asks for an account, not a tool call, so it offers Turn on for this Bot, Just this once and No. Turn on for this Bot stores a Connector Account Grant (Read, or Read and write) for that Bot, not a tool rule; Just this once lets the requesting Session make one account call; No rejects. The body names the account, its access and whether it is shared or the Bot's own, because that is the decision itself. When no account of the service fits, the card offers Connect in Settings and No until exactly one active account exists. The decision goes through `connectorRequestDecide` on the Web, the phone and `deepseekbot connector request-decide`; only the Host Owner can make it. Enforced by `connector-request-card.test.tsx` and `connectors.test.ts`.

Connector writes name what they will do. An own-client Google write or a Composio write stores a `connectorAction` summary on its card: the app, the action, the account, recipients, subject, title, time and the opening of the body. The Host derives it from the serialized arguments the approval binds (`tracked.input`), never from a description, `thought` or other text the model wrote about the call.

- **Everything that executes is shown or named.** Every value in the arguments and beside them is either on the card or in **Other fields**, which names up to 12 keys and counts the rest. Known batch metadata (`thought`, `session_id`, `sync_response_to_workbench` and the like) is listed apart as batch settings. Any of these, and anything shortened, opens the full call in one tap. Arguments that are not an object mark the action incomplete. Recipients are never shortened or folded below the Host's bound of 100 per field; the recipient key the action reads comes first. Writes come before reads.
- **Fields are read only for actions the Host knows.** For a listed action slug, subject, title, body and time come only from the keys it reads; when two keys name one field, both raw values show, labelled by key. For any other slug the card names the action and its argument keys and guesses no text or recipient.
- **Host facts can't be forged.** The Account row shows an account only when every selector in the call resolves to the same granted account; otherwise the card says the account is unclear.
- **Values are untrusted text.** They are plain and bounded; control, bidi, ignorable and flooding combining characters are shown as a replacement mark on the card and escaped in the full call. Text with only invisible characters says so. An address with non-ASCII characters is marked. A formatted time keeps the exact value beside it, and an impossible date is never normalised.
- **Details go only to people who may see the card.** The summary is part of `toolApprovalRequest`, so the Team projection removes it with the rest of a masked card. A Channel preview, an Activity row, a Host push and an external chat card get only the app name, and a Host push for such a call has no quick decision because it cannot show what would be approved. A summary the Host cannot build, or a client cannot read, keeps this restricted form and the approval; it never brings back the raw input. A Host push for an approval the Host cannot read has no quick decision either.
- **Gap: Android local alerts.** The connected Android app posts its own alert for every tool approval with the `tool-approval-once` category (`ApprovalAlerts.kt`), so a connector write still offers a quick Allow once there. The alert shows no arguments. Removing it needs a native change and an app build.

Why: the Owner approved these calls without seeing a recipient or an action name. Enforced by `connector-action-summary.property.test.ts`, `connector-action.test.ts`, `connector-action-approval.test.ts`, `connector-action-visibility.test.ts`, `connector-action-card.test.tsx` and `activity-connector-row.test.ts`.

Native Session asks are the exception. A Host Owner's own DSH Session (not a Bot) offers Allow once and Reject only, in Session detail, in Activity and through `session-answer-approval`. The Host decision type is `allowed-once | rejected`; no BotHarness rule owner covers a native Session, because these rules are scoped to a Bot; and DSH keeps its own approval policy for the Session. The phone card keeps Always allow for Bot tool calls.

A Shell card can also save `prefix` rules for the same Bot, root role, current Grant scope and effective command working directory. A literal command prefix ends in one space and `*`. For example, `git status *` matches `git status` and `git status -s` at word boundaries. Compound calls split at `&&`, `||`, `;`, `|`, `|&`, `&` and newlines outside quotes. For prefix approval, each subcommand must be covered by a prefix or a saved exact rule for that subcommand. The Host strips recognized `timeout`, `nice`, `nohup`, `time` and `stdbuf` wrappers. Leading assignments and execution or deletion predicates on `find` cannot match a prefix. Substitutions, heredocs and other unsupported shell syntax prevent prefix approval of the entire call.

The Host refuses every prefix of a program that runs whatever its arguments say: `sh`, `bash`, `zsh`, `env`, `sudo`, `xargs`, `eval`, `exec`, `ssh`, `source`, `command`, `builtin` and the stripped wrappers. For interpreters and launchers (`npx`, `bunx`, `uvx`, `docker`, `python`, `python3`, `node`, `deno`, `perl`, `ruby`, `php`) a prefix must name what they run: the bare program, a flag such as `-c` or `-e`, an assignment, and `docker exec`/`docker run` are refused. It also refuses the two-word package runners `pnpm dlx`, `pnpm exec`, `npm exec`, `npm x`, `yarn dlx`, `yarn exec`, `bun x`, `uv run` and `pipx run`. Saved rules are checked again at match time, so a rule this guard now refuses stops matching. A one-word package-manager prefix skips those runner subcommands. An Approval Template's Always ask takes precedence over a prefix rule. The Reviewer checks the matching rule against the selected template and sends uncertain or unavailable reviews to the Human. Existing `tool` rules keep their established precedence. Protected management and device calls still require explicit rules under §3. [Claude Code permissions](https://code.claude.com/docs/en/permissions.md) informed the prefix syntax, compound matching and precedence.

The existing approval status endpoint exposes suggestions for up to five subcommands. The decision endpoint commits up to five corresponding prefix patterns and the Human answer in one Operational Database transaction. Future calls check the current rules again before execution.

Why: the Human asked for the same three actions on every approval. A rule that remembers the tool, not the input, matches how people think about trust ("this Bot may run tests"); a rule wider than the tool would silently grant things the Human never saw.

Enforced by: `tool-approval-rules.test.ts`, `secret-cli-approval-rule.test.ts`, `lark-approval-standing-rules.test.ts`, `tool-approval-history.test.ts`.

## 3. Management and device calls accept only an explicit Human answer

<a id="adr-0249"></a>
_Formerly ADR-0249 (management and device scope), with the authority rules of ADR-0207 and ADR-0342._

A call is protected when its effects declare `authority: 'management'`, it requires explicit approval, or its input changes approval policy, publishes Bot Memory or deletes a Marketplace Bot (`requiresHumanDecision` in `workspaces/approval-templates.ts`). A protected call is answered only by a Human card or by a rule the Human saved from a card for that tool or exact call. Full Access and the Reviewer never answer it, and an `all-opaque` rule never matches it. Browser and Computer Authorization use the same explicit scope: their rules include the current authorization target, its configuration and a persisted epoch, and Browser rules also include the assigned Browser Profile and the paired Chrome Profile; switching targets rotates the epoch. A saved device rule grants only the native execution token for that call, never a Session-wide device grant, and the Provider checks the current rule again before use. An unreadable target record gets a new epoch, and failing to save it refuses the call.

Publishing or replacing a Marketplace Skill makes selected Project Skill files from Bot Memory public. Those calls and deletion of a Marketplace Skill listing are protected. Tob's CLI broker also requires a Human decision for those writes. The same holds for `settings-set` and `host-preferences-set` when they change developer mode or Session visibility; an untyped `settings-set botharness-client` hides its fields in stdin, so it counts as if it did. `developer-mode-set`, which changes the running gate only, is management too. The Assignment limit stays ordinary. Reporting a listing follows the ordinary tool approval policy.

Rules saved before this scope existed acquire no management or device authority. Tob's broker also requires a committed Human decision or a matched saved rule for sensitive operations; a native allowed-once alone never authorizes a brokered write, and command-specific confirmations, revision checks and deletion tokens stay in force.

Why: a Bot can run the CLI from Shell, so without this a Bot could loosen its own policy through a Reviewer it can influence or through Full Access. Letting the Human save a rule keeps that choice theirs: they may decide that later destructive management calls need no card, and they can revoke it.

Enforced by: `approval-authority.property.test.ts` (for any effects and context, a protected call never takes Full Access or the Reviewer, and a protected or device call takes a saved rule only when it is explicit), `auto-approval-breaker.test.ts` (a global-policy edit stays behind a Human despite Full Access and a broad rule), `device-approval.test.ts`, `tob-cli-approval.test.ts`.

## 4. Admission follows each tool's declaration, not its effect labels

_Formerly the admission amendment of ADR-0342 (confirmed 2026-11-18, restoring the behavior of #4337)._

Each first-party tool declares its effects and an admission class in `FIRST_PARTY_TOOL_EFFECTS`: `native` (DSH decides), `existing` (an existing check decides), `always` (always ask) or `attachment` (ask when writing an original attachment). A request reaches the owner when its class requires it, its effects declare management, or it is protected. Outside `attachment`, effect labels describe the call and appear on its card but never decide admission, so an irreversible external effect alone does not add a card or override Full Access. `attachment` is the one class that reads an effect: opening an original attachment to read (`changes: 'none'`) runs natively unless the call is protected (§3), and any write asks. Secret, Bot-creation, attachment-write and protected-management checks keep their own boundaries, and Browser and Computer keep per-Session authorization instead of a card per action.

Why: a blanket card for every irreversible external effect put a card in front of ordinary messaging, delegation and already-authorized device actions. The Human chose fewer cards and no claim of a universal guarantee for every external effect.

Enforced by: `approval-authority.property.test.ts` (for every class but `attachment`, changing a call's changes and reach never changes whether it is admitted; for `attachment`, exactly the writes and the protected calls are admitted), `tool-effects.test.ts`.

## 5. A Bot uses one Approval Template: the global one, a specific one, or none

<a id="adr-0342"></a>
_Formerly ADR-0207 (the template library) and ADR-0342 (selection, format and deletion)._

An Approval Template is a Profile-wide file, `approval-templates/<name>.md`, of at most 32 KiB. Two built-ins, `cautious` and `get-work-done`, are read-only and can be copied. A Bot inherits the optional global selection (`@global`), selects one specific template, or turns the Reviewer off. A specific template replaces the global one completely; there are no Bot-local extra rows. New Bots inherit; existing Bots keep their specific selection or off.

A template has three natural-language parts: Always ask, Always allow and free text. Always ask wins over Always allow, and free text adds to them without cancelling either. Saved structured content starts with the marker `<!-- botharness:approval-guidance:v1 -->`, a newline and JSON with `alwaysAsk`, `alwaysAllow` and `freeText`. Legacy Markdown without the marker is read whole as free text; its headings are never parsed into rules. Content with the marker that does not decode is unavailable, and a Review then goes to the Human. Creating a template chooses blank or a copy; saving chooses between saving alone and saving and applying to the current Bot.

Deleting a template that Bots use needs one second confirmation that lists those Bots and what each will use next. Bots that selected it fall back to the global selection; if it was also the global default, the default is cleared and inheriting Bots have no Reviewer. A missing or corrupt template is not a deletion: it sends the call to the Human without rewriting any selection.

Writing a new template or editing one no Bot uses needs no card, so a Bot can draft a template that the Human confirms once by selecting it. Selecting, changing the global selection, editing or deleting a template in use, and changing the Reviewer model are management (§3). The CLI is `tobs approval-template list|show|create|edit|delete`, `tobs approval-template-set <bot> <template|inherit|off>`, `tobs approval-template-global-set <template|off>` and `tobs approval-reviewer-model-set <provider/model|bot>`.

Why: one effective template per Bot makes it obvious which policy applies and what a shared edit changes; the earlier global-plus-Bot layering made both unclear. Applying a new default to Bots the Human had turned off would be an implicit opt-in.

Enforced by: `approval-template-library.test.ts`, `approval-template-deletion-persistence.test.ts`, `tool-effects.test.ts` (the inherited global selection stays management).

## 6. The Reviewer allows a call or sends it to the Human, and never rejects

<a id="adr-0207"></a>
_Formerly ADR-0207 (the Approval Review Session and context, and its request-scoped amendment) and ADR-0342 (two outcomes and policy snapshots)._

Each Review is a fresh DSH Session with no tools, no Memory and no Agent Preset, created for one decision and closed after it. Its id starts with `approval-review-`, its title is `Approval review · <bot> · <tool>`, and it lives in `botharness/approval-reviews` under the DSH home, so the Human can read how a call was judged; the session list hides it unless "Show Approval Review Sessions" is on, and a step BotHarness is not driving is refused. It uses the Bot's model unless a Profile-wide Reviewer model is set.

The Reviewer sees the template text, the pending call (tool, input with secret values replaced by placeholder names, cwd, role, Channel) and, for an ordinary model turn, a bounded Session excerpt: up to 8 Human messages and 12 earlier tool calls, never tool results, file contents, web pages or the Bot's prose. An authenticated direct call that borrows a live Orchestrator gets no excerpt, only the template and the call. The Review uses the template version captured when it starts, and the record keeps that template's name and content hash.

It answers **allow** (this call only, no rule saved) or **ask-human** (the card is posted with the reason). A timeout (60 seconds), an error, a missing model or an answer that does not parse goes to the Human. An allowed call leaves a folded `Auto-approved by <template>: <reason>` record in the Channel and sends no notification. For a connector call the record names app, action and account instead of the input (§2). The Reviewer is a convenience, not a security boundary: Workspace Grants, the sandbox and secret masking still apply to every call it allows.

Why: a rejecting Reviewer would take a decision away from the Human for exactly the calls the model would not approve, so an unsure or refusing Reviewer asks instead; with no rejections, the old rejection circuit breaker had nothing to count and is gone. Tool results and fetched content are left out because that is the text an attacker controls. A direct caller must not see, or be steered by, an earlier Human conversation in a Session it only borrows.

Enforced by: `approval-authority.property.test.ts` (any Reviewer answer reads back only as allow or ask-human), `approval-reviewer.test.ts`, `approval-reviewer-model.test.ts`, `auto-approval-breaker.test.ts` (Human rejections never pause later Reviews), `adr-0186-direct-private-tool-approval.property.test.ts`.

## 7. Approving a folder request grants write access in the same commit as the Channel decision

<a id="adr-0238"></a>
_Formerly ADR-0238, which amends the Assignment write rule of ADR-0067._

The Workspace request approval command is the one Host entrance for the Web request card and the online CLI. The Human confirms the exact directory for this Bot, including upgrading an existing read-only Grant. The Grant owner prepares the directory without writing; its commit joins the Channel owner's Operational Database transaction, so the writable Grant, the Grant-linked Human resolution and the resulting Inbox Admission commit or roll back together. The command reads authority back and continues the original task through the existing runtime. A repeated decision reads the existing resolution and Grant; it cannot revive a revoked Grant or schedule a second continuation. An Agent asking through the CLI goes through the Human-only policy gate (§3). A tool's allowed-once is never a persistent directory Grant, and existing read-only Grants are never upgraded silently.

An Assignment cannot bypass its Grant's disabled write permission, and it keeps its own Grant and single cwd; Memory stays the Orchestrator's fixed cwd. Revocation blocks later calls, not effects already dispatched, and a call whose execution is unknown is never replayed as recovery. Reverting code does not revoke what a Human granted; revoke through the owner.

Why: a Human approved a folder and the Bot still could not write, because the Client created a read-only Grant and sent a separate success reply. One transaction makes "approved" and "can write" the same fact.

Enforced by: `grant-request-approval.test.ts`.

## 8. Skill Invocation snapshots text and leaves routing explicit

<a id="adr-0346"></a>

The conversation's `/` menu offers commands before Skills. It lists Host Skills and Project Skills from each eligible PersonaBot's Memory Repository and active Workspace Grants, with one PersonaBot in a DM. Workspace ownership is keyed by the stable Workspace ID. A same-named command keeps the bare name. Automatic model discovery follows the Bot's own catalog and does not pick up the other conversation participants' Skills.

On send, the Host resolves each selected Skill and stores its name, owner, path and text in a typed Channel Message part. Each Bot Inbox recipient gets the same `<skill_invocation>` snapshot. Ordinary Channel routing and explicit mentions still choose recipients. Recipients' present [file access rules](workspaces.md#adr-0067) govern access to the referenced files, and external IM mirrors use the plain `/name`.

Why: An explicit selection fixes the text at send time even if the Skill changes later. Independent routing lets a Human send one Bot the text of another Bot's Skill while keeping file access with its existing owner.

Enforced by: [Host Skill catalog](../../packages/core/test/skill-invocation-catalog.test.ts), [Human DM routing and snapshots](../../packages/core/test/skill-invocation-human-dm.test.ts), [Group Channel Skill Invocation](../../packages/core/test/skill-invocation-group-channel.test.ts), [Workspace Skill lookup and revocation](../../packages/core/test/workspace-skills.test.ts), and [Channel file access](../../packages/core/test/grant-execution.test.ts).
