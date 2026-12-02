# App connections

## Sources

- `packages/core/src/connectors/*.ts`
- `packages/core/src/features/connectors/*.ts`
- `packages/core/src/cli/cli-connectors.ts`
- `packages/client/src/client/connectors-settings.tsx`
- `packages/client/src/client/bot-connectors-section.tsx`
- `packages/client/src/client/features/connectors/*.ts`
- `packages/client/src/client/connector-request-card.tsx`
- `packages/client/src/client/im-connect-card.tsx`
- `packages/host-client/src/shared/connector-logos.ts`
- `packages/host-client/src/shared/im-connect.ts`
- `apps/mobile/src/ui/chat/connect-request.tsx`
- `apps/mobile/src/ui/chat/request-mark.tsx`
- `apps/mobile/src/ui/chat/{im-connect-actions,approval-port}.ts*`
- `packages/client/src/client/connector-action-card.tsx`
- `packages/client/src/client/connector-scene.tsx`
- `packages/host-client/src/shared/connector-action.ts`
- `packages/host-client/src/shared/connector-{scene,when}.ts`
- `packages/host-client/src/shared/{connector-action-names,host-place}.ts`
- `packages/host-protocol/src/connector-action.ts`
- `apps/mobile/src/ui/chat/connector-action-*.ts*`
- `packages/host-client/src/connectors.ts`
- `packages/host-client/src/shared/connector-request.ts`
- `apps/mobile/src/ui/chat/bot-connector-settings.tsx`
- `packages/client/src/client/features/connectors/*.tsx`
- `packages/client/src/client/{im-connect-action,native-im-setup-dialog,create-app-form}.tsx`
- `packages/client/src/client/provider-app-setup.ts`
- `packages/core/src/features/approvals/im-connect-account.ts`
- `packages/core/src/cli/cli-live-im-control.ts`
- `packages/host-client/src/im-connect-account.ts`
- `packages/client/src/client/app-connections-catalog.tsx`

## Terms

- App connection
- PersonaBot
- Settings

## Sub-features

- Bot Settings › App connections (应用连接), Owner only: one Composio API key row (Add key / Replace; Remove inside the dialog) and a Connected accounts list with status, Disconnect, Open sign-in, Connect an app and Check status.
- Saving a key checks it with Composio first; a rejected key is refused with `invalid-input` and nothing is stored.
- Google Workspace (Owner's own OAuth client): a **Google Workspace › OAuth client** row (Set up / Connect) and an **Own Google client** source in Connect an app. Both open the Connect Google Workspace sheet: step 1 shows the APIs to enable, the redirect URI with a copy button, the In production / Internal limits and the Client ID and Client secret fields (Save client); step 2 takes a Name and **Sign in with Google**. A Google account whose Bot holds Read and write while Google consent is still Read shows **Allow writing**, which reconnects with the write scopes.
- Each Bot's App connections entry: one select per shared or Bot-own account (No access / Read / Read and write). An unused one-time grant shows as "Just this once (Read)"; No access revokes it. Another Bot's own accounts are hidden.
- Chat card for `im_connect` (category **Chat platform**): the Bot's avatar and the platform's logo joined, “Connect <Bot> to <platform>”, what that opens up, the setup action and **Reject**; the title opens the full call.
- Phone chat card for `im_connect` (chat, Activity and the separate approval screen): **Connect <platform>** and **Not now**, never Allow once, Always allow or the approval template chip. Connect uses the only account already bound to the Bot directly; otherwise a native menu (iOS action sheet, Android menu) lists **Use**, **Move … from <Bot>** (asks to confirm), **Reconnect** and **Add another account**. With no account it says to add one on the computer in Settings → IM Bots and turns into **Check again**. A refused account, a failed reconnect or an unreadable account list shows a message on the card. When the Host no longer holds the request (for example after a Host restart), those actions end the card as expired instead. The card ends as **<platform> · Connected** or **<platform> · Not connected**, and Activity rows, conversation previews and alerts say “Asks to connect a chat platform”, never `im_connect`.
- Chat card for `connector_request` (category **App connection**): the app's logo (a neutral mark when the Host does not know the app), “<Bot> wants to use <app>”, the account label, identity, shared or the Bot's own, one access line (Read, Read and write, or **Set by sign-in** for a remote MCP app with no account), and the reason marked as written by the Bot, then **Turn on for this Bot** / **Just this once** / **No**. The Host Owner sees and decides the routed card in the private DM. The card shows the originating conversation and **Latest message from** with a Host-set label: You (Owner), Member, Outside sender, Bot or Unknown sender. A member's username and self-chosen display name follow the Member label. **Messages from** Several people replaces it when the turn's messages have more than one author. Every card adds “The Bot may be acting on earlier messages from others.” A turn that mixed conversations shows Several conversations. A triage turn, snooze return or late-answer turn shows no latest sender and posts no status. When the Bot asks with a `service` and no account fits, **Connect in Settings** opens Settings › App connections. The grant buttons appear once one account of that service connects.
- Approval card for a Google or Composio write (category **App connection**): a title such as **Gmail · Send email**, then Account, To, Cc, Bcc, Subject, Title, Time, Attendees and the opening of the Message. A Composio batch lists each action; writes first; every recipient shows, **Show N more** expands further actions, **Unusual characters** marks a non-ASCII address, **Other fields** names the remaining argument keys and **Batch settings** the batch’s own, and **View the full call** opens the exact arguments in one tap. An account that the selectors don’t settle reads “The account is unclear”, and the Host refuses such a call before it asks. The Channel row reads “Asks to use your Gmail”; a masked viewer, a notification and an external chat never get the fields.
- Approval card for an email (own-client Google or Composio Gmail send, reply and draft): the same card lays the email out as a letter. Subject as the heading; the sender block with the account label and **From account** with its address; **Asks to send as** only when the call names an address; every To, Cc and Bcc address on its own line; the whole message, or its opening with **Show full message** / **Show less** when it is long; **Attachments** by name. An HTML message reads as text under one note (“HTML email, shown as text…”) with **View the full call**; every text is shown, hidden or not, **Link to** and the real target stand beside each link, images and form controls are chips, and **Also contains** counts styles, scripts, comments and the rest. A link whose text names another address is listed above the message, also while it is collapsed. Past 32,000 characters it reads “The rest is in the full call”.
- On the phone, each action of an approval card shows once, before **Details** (**详情**); Details hold only the actions the card folds, the tool by a readable name (for example **Composio · Multi execute tool**) and the working folder with the home part as `~`, never the account name. Action values use the body text face, an email without attachments ends at its message with no empty section, and on Android the Details link lines up with the card text. In Chinese, a duration reads **1 小时 30 分钟**, common Docs and Sheets actions are translated (for example **批量更新**), and chat messages show no raw `*bold*` markers. Activity rows and their spoken labels use the card's words (**Asks to use an app**, **Open a site**) instead of tool names.
- Google Docs create and Google Sheets value writes (#6063): a document shows its **Title** and the opening of its **Text**; a sheet shows its **Range** and up to 20 **Values** rows (cells joined by `|`, the rest counted), instead of listing them under **Other fields**. On the phone each titled action of a batch carries its app logo. The phone approval screen is titled with the request's kind (for example **App connection**), the effect line of an irreversible request (**Irreversible · External effect · Personal data**) shows once, and the question answer field opens the same editor in chat, Activity and on the request screen.
- Approval card for a Google Calendar create, update or delete, and for a Slack, Discord or Telegram message through Composio: an event shows a date block, its written time with the zone, people, place and description; a message shows the app's logo, the destination as given and the whole text. An impossible date or an unknown zone shows the source with no date block. Two destinations, or blocks and embeds, keep the general rows.
- iOS/Android: the same card is decided in place (`connector-turn-on`, `connector-once`, `approval-deny`); the Bot profile has an App connections section with one switch per account (on grants Read, off revokes). Adding accounts stays on the computer.
- Bot tools `connector_catalog` (read) and `connector_request` (always a Human approval card). The `mcp__composio__*` guard refuses ungranted services, writes under a Read grant, remote workbench/bash tools and calls after revocation.
- The Host posts a short status when the accepted events identify one live Group or external IM conversation. The card goes to the Host Owner's private DM. Both grant choices resume the original Session. **No** queues a refusal while the origin is live.
- The App connection request decision supports a single tool invocation in the requesting Session. Use `deepseekbot connector request-decide <channel-id> <message-id> --choice once` on a pending App connection request. Check that the first account tool call works, a second is refused, and `bot-connectors` shows no new durable grant.
- Engine-backed Bots find granted App connection tools through `tool_search` and run them through `tool_call`. Revoke the grant between two calls in the same Session and check the second call is refused. Check a second Bot cannot find the tools unless granted the same account.
- CLI parity: `connectors`, `connector-key-set --key-stdin`, `connector-key-clear --confirm`, `connector-connect <service>`, `connector-refresh`, `connector-grant <bot> <account> --access read|write|none`, `connector-remove <account> --confirm`, `bot-connectors <bot>`, `connector catalog --bot <slug>`, and `connector grant <bot> <account> --explain`.

## How to get to it (user POV)

Bot mode → rail gear (**Bot settings** / **Bot 设置**) → **App connections** / **应用连接**. Searching settings for “connect” lists it first. Per Bot: open that Bot's settings and choose its App connections entry.

## Driving it with verify-app

In an Owner's private chat with Tob, ask how to connect QQ. Verify `connector_catalog` finds QQ and Tob gives the settings, authorization and group steps. Ask Tob to connect QQ and open **Connect QQ**. In a qualified IM Provider Profile, verify the native scan form, handle the QR privately, and confirm the connected app binds to Tob. Repeat using WeChat scan and optional verification, Feishu/Lark credentials, Discord Bot Token, and Slack Bot Token plus App-level Token. Use only authorized test receivers. For each platform, send a uniquely marked message and check the Source Event, accepted binding, and actual reply in the original IM conversation. For group-capable platforms, select the received conversation in **External identities** and verify sync. The Host Owner can exercise the same start through `bot-tool <bot-id> im_connect --args-stdin` and use the matching `im-*` commands. A non-Owner or Group request must not open a setup form.

For account reuse, seed an isolated Profile with connected unbound, bound, and disconnected accounts from a fixture Provider. In the Owner’s DM, open the IM setup card and choose **Use** for an unbound account. Confirm the request settles after one binding and compare with `im-status <bot-id>`. For an account bound to another Bot, check the previous Bot’s name, cancel one confirmation, then confirm a move and check both Bots’ bindings. For a disconnected account, try **Reconnect** and check that the card offers authorization if reconnect fails. For CLI parity, run `im-setup-account <channel-id> --message-id <card-id>`, then pass a listed ID with `--app`. Capture the card in both locales and themes.

Grant-card journey (no provider key needed: a remote MCP account or a store-seeded active account is enough): grant nothing, ask the Bot to use the account so it calls `connector_request`, choose **Just this once**, and check the first account tool call works and the next call asks again. Then choose **Turn on for this Bot** and check `bot-connectors` lists the grant; set **No access** in the Tools tab and check the next call is refused.

```bash
pnpm build
node scripts/verify-app.mjs launch --name <n>
node scripts/verify-app.mjs shot app-connections --name <n> --bot-mode --theme dark --click "Bot settings" --wait-text "App connections" --click-text "App connections" --wait-text "Composio"
node scripts/verify-app.mjs rpc --name <n> botharness/connectors '{}'
```

Canonical proof without a key: `connectors` returns `configured: false` and the catalog; `connector-connect gmail` fails with `connector-not-configured`; an invalid key piped to `connector-key-set --key-stdin` fails with `invalid-input` (“Composio rejected the API key.”) and `connectors` still reports `configured: false`.

For the Group routing journey, register an ungranted test account and create a Group with the Owner and a second member. Use a member-owned Bot to check the Activity item in the Owner's account. Mention the Bot and ask it to use the account. Check for one status in the Group and open the pending card from the Owner's Activity. Verify the Group name, the Member label, the member's username and the caveat on the card. Post one unmentioned member message before the Owner's mention in a digest Group and verify the card says Several people. Check that the member has no Activity item for the card. Choose **Just this once** or **Turn on for this Bot** and verify the Bot replies to the Group. With an ungranted account, choose **No** and verify one refusal in the Group. Compare the Session ID on the approval with the originating turn. Run `packages/core/test/connector-request-routing.test.ts` for the Lark transport and `packages/core/test/team-channel-approval-policy.test.ts` for the push projection.

For live Composio or Google QA, run `node scripts/dev-connectors.mjs check`, then `node scripts/verify-app.mjs launch --name <n> --connectors`. Confirm the launch reports the provider you need. See [AX connector setup](../../../../docs/agents/ax-connectors.md) for missing credentials and Google redirect URIs.

With Composio configured, run `connector-connect gmail`, finish sign-in in the browser, then run `connector-refresh` until `active`. Grant a test Bot Read, ask it “帮我看一下最近的邮件”, and verify a send attempt is refused under Read. Change the grant to Write and ask the Bot to send a test message to a mailbox you control. Verify that a Tool Approval appears before sending, reject it, and verify that no message arrives.

## Google Workspace journey

Connect sheet with fake Google endpoints (no Google account needed): launch with `NODE_OPTIONS=--import=<fake-google.mjs>`, a preload that answers `oauth2.googleapis.com/token`, `openidconnect.googleapis.com` and `oauth2.googleapis.com/revoke` (grant the write scopes when the code starts with `write`) and passes every other URL to the real `fetch`. Then, in Bot settings › App connections: Set up → fill Client ID (`<n>-x.apps.googleusercontent.com`) and Client secret → Save client → Name `Work` → Sign in with Google; the account row reads Waiting for sign-in. Reissue the state with `rpc botharness/connectorGoogleLogin '{"label":"Work"}'` and open `<origin>/botharness/connectors/oauth/callback?state=<state>&code=read-1`; `connectors` shows `active`, `access: read`. Grant the Bot Write with `connectorGrantSet`; the row shows Allow writing. Click it, reissue with `connectorReconnect`, finish with `code=write-1`; `connectors` shows `access: write` and the Bot's App connections entry reads Read and write. Check that `aria.txt` never contains the client secret.

With real Google:

Use an isolated Host launched with `--connectors` and a Google OAuth Web client for a test account. Run `connector setup google` and check the loopback redirect URI and API list. Open the URL from `connector login google --account Work` in a browser on the Host. Run `connectors` and check that the account is active. Sign in with a second account under another label. Verify each Bot reads only its assigned account with `bot-tool <bot-id> google_gmail_search --args-stdin` and compare the account labels in `connectors`. With two eligible accounts on one Bot, pass `account` explicitly. Revoke a grant and verify the next tool call fails.

Search for a Gmail subject, calendar window, and contact name with no matches. The tools return `messages: []`, `items: []`, and `results: []`, respectively. The fake-provider tests cover omitted lists and blank successful bodies.

Grant Write to one Bot while the account still has Read consent. Run `deepseekbot connector grant <bot-id> <account-id> --explain` and check for `storedAccess: "write"`, `effectiveAccess: "read"`, and `google-consent` with a reconnect reason on the denied write capability. Reconnect the account and verify the Google consent includes Gmail draft and primary-calendar write access. Run `--explain` again and check that Write is allowed. Try an event creation and reject the Tool Approval, then read the calendar to confirm there is no event. Approve a second call and read back the event. Restart the same Profile and repeat a read. The fake-provider tests also cover single-use state, PKCE, concurrent refresh, provider failure, multiple Bot grants, and the Write scope gate.

## Gotchas

- Composio sign-in needs write access to Session management, Session tool execution, Connected accounts and Auth configs. A read-only key lists accounts and toolkits.

- The live sign-in and Bot turn need a real Composio key and Google account; they are not scripted.
