# Connect a Bot to Lark / Feishu

Install the plugin first using the [illustrated installation guide](/docs/installation), then return here after a local Bot DM works.

Connect a PersonaBot to Lark in three steps: connect the application bot, bind it to the Bot, and send a test message. After binding, DMs to the app and @mentions of it in its groups reach this Bot’s Inbox, and the Bot replies in place. You don’t save a delivery target or authorize each conversation.

This guide starts with **Lark international, an application bot and a test group**. Feishu uses the same sequence, with a Feishu application and the Feishu platform selected.

## Understand the three settings

| Setting                   | Location                                                              | Purpose                                                                                        |
| ------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| IM application connection | Settings → IM Bots → Feishu (overview: Settings → IM & collaboration) | Connect this Host to a Lark / Feishu application bot                                           |
| External identity         | Bot DM → Channel sidebar → External identities → **Bind app**         | Bind the app to this Bot, then manage its conversations: mute, rules, block, sync to a Channel |
| External connector        | Bot DM → Channel sidebar → External connectors                        | Advanced: edit Channel syncs and save send targets for apps that can’t address conversations   |

Where the Bot can speak is decided by the platform: the groups the app was added to and the permissions you published. An app belongs to one Bot; binding it does not lend it to other Bots.

This guide combines actual setup controls with a Profile that completed real Lark connection. Configured captures come from the #823 qualified product (`0.0.0-test.823.6` / Provider `4.32.0-botharness.2`), using the dedicated “BotHarness IM QA #78” group. Empty forms show where to enter values; they are not proof of connection. No App Secret appears in the media. Use the browser image menu to view the original size.

## 1. Prepare your environment

You need:

- Membership in a Lark / Feishu organization and permission to create and publish a company-built application, or an administrator who can help.
- A test group and a Human account that can send messages in it.
- A running BotHarness, a working model and a PersonaBot. Confirm the Bot can answer a local DM first.
- A BotHarness product containing the qualified IM Provider. The product installs Core, Client, Browser, Computer and Provider together; **do not separately install a Lark SDK, Human lark-cli or an arbitrary dsh-im version**.

**The public npm product has not been published.** The reproducible path currently builds local product packages; these test versions are not npm installation commands. If you already have the #823 qualified artifacts, start the same Profile and continue to the next section.

<details>
<summary>Current source preview: build the qualified single-install product</summary>

Use Node ≥22 and pnpm 12.4.2. Pin the qualified revision in a new checkout rather than switching a running checkout:

```bash
git clone https://github.com/BotHarness/BotHarness.git botharness-lark
cd botharness-lark
git checkout c2a1f7cba13d1ba82e1b9e9b3b923babe428c0e7
git clone https://github.com/DoodleBears/dsh-im.git /tmp/bh-lark-provider
git -C /tmp/bh-lark-provider checkout 48e7a35792af5222cd40cfe1ba2607ac55a59df2
npm ci --prefix /tmp/bh-lark-provider --ignore-scripts --no-audit --no-fund
pnpm install --frozen-lockfile
pnpm build
node scripts/product-artifacts.mjs \
  --provider-source /tmp/bh-lark-provider \
  --output /tmp/bh-lark-product \
  --version 0.0.0-test.lark-guide
node scripts/dev-instance.mjs \
  --home "$HOME/.local/share/botharness-lark" \
  --port 32620 --product-artifacts /tmp/bh-lark-product
```

</details>

Open the launcher's private login URL locally; never include it in screenshots or video. Reuse the same `--home` to retain accounts, authorization and message records. Only one Host should receive events for an application. See the [product installation notes](https://github.com/BotHarness/BotHarness/blob/c2a1f7cba13d1ba82e1b9e9b3b923babe428c0e7/docs/product-im-installation.md) for packaging details.

## Video: connect, authorize and verify a message

This is a **step-by-step edit of actual UI screenshots**, not an uninterrupted recording or simulated connection success. Pause, seek or enable English/Chinese captions. The video downloads only when requested.

<video controls preload="none" playsInline poster="/guides/lark/06-connected.webp" style={{width: '100%', maxHeight: '640px'}}>
<source src="/guides/lark/lark-setup-walkthrough.mp4" type="video/mp4" />
  <track kind="captions" src="/guides/lark/lark-setup.en.vtt" srcLang="en" label="English" default />
  <track kind="captions" src="/guides/lark/lark-setup.zh.vtt" srcLang="zh" label="中文" />
</video>

[Download video](/guides/lark/lark-setup-walkthrough.mp4) · [English captions](/guides/lark/lark-setup.en.vtt) · [中文字幕](/guides/lark/lark-setup.zh.vtt)

Chapters: 0:00 App credentials and permissions → 0:32 Local connection → 0:48 Events and publishing → 1:12 Delivery target → 1:20 Identity and group authorization → 1:36 Message source. The video records the earlier flow, which saved a delivery target and authorized the group before binding; binding the app is now enough. The executable steps remain below.

## 2. Prepare an application bot

For Lark, open the [Lark developer console](https://open.larksuite.com/app); for Feishu, open the [Feishu developer console](https://open.feishu.cn/app). The account, organization and application must belong to the same platform.

1. Create a **company-built application** with a recognizable name, such as “Team assistant.” A custom group Webhook bot is a notification mechanism, not the two-way application bot used here.
2. Add the **Bot capability** and find the App ID and App Secret under the application's credentials.
3. Configure message permissions for the **application identity**. Human QR-login permissions cannot replace them.
4. Use a **long connection** for events and subscribe to `im.message.receive_v1`. If the console requires an active connection first, complete the next section, then return to save the subscription.
5. Publish an application version, complete any administrator approval and availability configuration, and add the application bot to the test group.

Enable permissions by purpose:

- `im:message.group_at_msg:readonly`: receive group messages mentioning the bot; needed for the initial intake test.
- `im:message:send_as_bot`: send and reply as the application bot; needed for the initial reply test.
- `im:message:readonly`: read messages and message resources; also required for protected replies, which re-read the original message to verify its sender and conversation before sending.
- `im:message.group_msg`: obtain all group messages; needed for ordinary-message intake, group history and topic following. Request this sensitive permission when needed.
- `im:resource`: upload images and files; needed when sending attachments.

Your organization determines availability and approval requirements. Even with all-group-message permission, BotHarness only takes ordinary messages from groups whose **Rules** allow them; mentions and DMs are admitted on their own. See the official [message receive event](https://open.larksuite.com/document/server-docs/im-v1/message/events/receive) and [message history API](https://open.larksuite.com/document/server-docs/im-v1/message/get-2).

Receiving an event and reading the original message are separate capabilities. If intake and model execution succeed but original-message verification returns `99991672`, check that application-identity `im:message:readonly` is enabled and published. DM/group-mention event scopes plus send permission alone do not qualify protected replies. Keep original-message verification enabled; see [Get message details](https://open.larksuite.com/document/server-docs/im-v1/message/get).

### Compare the actual console configuration

![Fresh onboarding application with only the three initial application scopes added](/guides/lark/18-new-app-minimum-scopes.webp)

_This fresh application was created through the Lark console for the #824 onboarding test. All three scopes use Tenant token, with status Added. The top banner still says Pending release: adding scopes alone does not make them effective. Establish the local connection, save the message event subscription and publish the version before testing group intake. All-group-message access is not enabled in this example._

The following older captures are read-only references from an already published test application. A new app still needs its own capability, scope requests, publication and administrator approval. Do not copy all of this test application's scopes or events.

![Actual credential settings with the App Secret hidden](/guides/lark/09-credentials.webp)

_Open Credentials & Basic Info. Copy the secret privately into local settings; keep it hidden in screenshots._

![Application with the Bot capability added](/guides/lark/10-bot-capability.webp)

_Add Bot under Add Features; the Bot settings entry appears in the sidebar afterwards._

![Application-identity message scopes filtered by Tenant token](/guides/lark/11-message-permissions.webp)

_In Permissions & Scopes, search a scope name and select Tenant token scopes under Type. `im:message.group_msg` is sensitive; request it for ordinary intake, group history or topic following when needed. Pin and reaction scopes shown here are not requirements of this guide._

![Application-identity send permission](/guides/lark/12-send-permission.webp)

_Search `im:message:send_as_bot`; check Tenant token and Added, then publish the change for it to take effect._

![Actual event settings using persistent connection](/guides/lark/13-long-connection.webp)

_Open Events & Callbacks → Event Configuration and choose persistent connection for Subscription mode. The product's Provider owns this connection; a separate SDK receiver process is unnecessary._

![The message receive event is subscribed](/guides/lark/14-message-event.webp)

_Check `im.message.receive_v1` and Tenant token under Events added. Read receipts, reactions and meeting events shown here are not required or used by this guide._

![Published application version](/guides/lark/15-published.webp)

_Create and release a version under Version Management & Release, completing organization approval. Released and the published banner show this example's completed state._

## 3. Connect the application locally

1. Open **Settings → IM Bots → Feishu** at the lower left.
2. Open **Manual setup** and select **Lark (international)**. Select Feishu for Feishu credentials; do not mix platforms.
3. Enter the App ID and App Secret privately, then click **Bind and connect** (绑定并连接 in Chinese).
4. Confirm the account is connected. If you just changed subscriptions or permissions, publish them in the console before checking again.

![Lark manual connection form in IM Bot settings, with empty credentials](/guides/lark/01-provider.webp)

_Figure 1: Select international Lark for a Lark application. Enter secrets only in local settings, never in chat, Git or public screenshots. Feishu QR onboarding and Lark CLI Human login are separate flows; this guide uses application credentials._

![Actual test application connected to the Provider](/guides/lark/06-connected.webp)

_Figure 1b: A green online status (运行正常 in Chinese) proves transport connectivity. Binding the app to a Bot and a correlated message/reply are separate checks._

The account is ready for binding. You don’t need a delivery target to receive or reply; it is only needed for [saved send targets](#advanced-saved-send-targets).

## 4. Bind the app to a PersonaBot

In **Bot mode**, open the intended Bot DM and use the **Channel sidebar** on the right.

1. Under **External identities**, click **+ Bind app**, choose the connected application under **App** and confirm. One Bot can bind several apps, including several Lark apps; an app already bound to another Bot is not offered.
2. The identity row shows **Ready**: DMs to the app and @mentions of it in groups it belongs to now reach this Bot’s Inbox.
3. Choose how **New conversations** are admitted. **Admit automatically** (the default) adds each new DM or group on its first admitted message. **Ask me first** holds it under **Waiting** until you allow it. At most 20 new conversations are admitted per hour and 500 stay active per app; more wait for you.

![Bound Lark app with its conversation list grouped as Waiting, Active, Muted and Blocked](/guides/channel-sidebar/19c-app-conversations-en.webp)

_Each admitted DM or group appears in the app’s conversation list. **Mute** keeps the conversation but stops the Bot from being woken by it. **Rules** sets which group messages are received, for example ordinary messages without a mention. **Block** refuses the conversation durably until you click **Allow again**; nothing sent while blocked is backfilled._

**Bind app** includes a link to this website tutorial. Keep it open in another tab while creating, connecting and binding the app; the sidebar no longer duplicates these instructions in a separate setup guide.

## 5. Optional: sync a conversation into a local Channel

Lark conversations reach the Bot Inbox by default. Adding a new sync from the app is being redesigned: **External connectors** will take a conversation from any connected app, whether or not a Bot has it bound, and stream it into a Channel as context.

Existing syncs keep working: edit, pause or remove them under **External connectors**. A sync uses the same authority as the conversation itself; it does not grant group access or lend the app to another Bot. A Channel can receive several sources, and a source can reach several Channels. **Syncs decide what is received; each member Bot’s Attention / wake policy decides when it is processed.** External messages show the source name above the bubble; clicking it opens details. Ordinary local replies are not broadcast to Lark.

Adjust behaviour after the first successful test:

- Manage global defaults in **Settings → Bot settings**. A group’s **Rules** can inherit or override them; changes affect future messages and do not import past history.
- For ordinary messages without mentions, publish `im:message.group_msg` and the subscription, send an unmentioned message in the group and refresh. Ordinary intake stays unavailable until genuine delivery is verified.
- Receiving unmentioned replies in a topic requires explicitly following that topic.

## 6. Verify the complete path

Start small: **mention the application bot** in a test group and send “Please reply here with LARK-OK.” Avoid testing several Bots at once.

1. The message appears in the Bot DM’s right-hand **Bot Inbox** with the correct Lark group, sender and content, and the group appears under **Active** in the app’s conversation list.
2. Source details show the external message ID, Event ID and topic information when present.
3. Lark receives `LARK-OK` from this Bot’s own app in the original conversation. A topic test replies in the same topic.
4. Send an ordinary unmentioned message and confirm it does not reach this Bot unless the group’s **Rules** allow ordinary messages.

**Lark’s green or gray read circle does not show whether a Bot received a message.** Use the local Inbox source record and the actual reply.

![Real source details, native message ID and Event ID](/guides/lark/08-source.webp)

_In the Bot DM sidebar, expand Bot Inbox → group; if the message is already handled, expand the processed/ignored section too. Click the message to open its Modal, then expand Source details and Message details._

## Advanced: saved send targets

Lark lists and addresses conversations directly, so a Lark app never needs a saved target to receive, reply or post proactively. Saved send targets remain as a fallback for apps whose Provider can’t list or address conversations:

1. In the connected bot’s settings, open **Delivery targets → New target**, choose or enter the conversation, click **Test** and **Save target**.
2. In the Bot DM sidebar, open **External connectors → Save a send target (advanced)**, choose the app and the saved target, and confirm.

![Actual saved group delivery target](/guides/lark/16-delivery-target.webp)

_Screenshot shows the earlier flow, where a target was required before binding._

## 7. Request reviewed IM authority in a Lark DM

For this preview, use the `codex/1027-lark-pairing` revision from [#1027](https://github.com/BotHarness/BotHarness/issues/1027), build it and launch an isolated Profile with `scripts/dev-instance.mjs --im-provider`. The older #823 pinned example above does not contain pairing. Never connect the same application on both a production Host and this preview.

This source-preview slice adds **pairing**, the prerequisite for IM management. Sending approval decisions or answers to native questions from Lark is delivered separately; the capability checkboxes here record which operations the reviewed person may perform once those controls are available. Pairing does not change ordinary chat intake.

1. Connect and bind the intended Bot's Lark identity. For private messages, enable `im:message.p2p_msg:readonly`, subscribe to `im.message.receive_v1` and publish the application version. `im:message:readonly` alone does not enable private-message events. Retain `im:message:send_as_bot` for the acknowledgment.
2. Open **Bot mode → Bot DM → Channel sidebar → External identities → IM administrator pairing**. Confirm **Pairing receiver ready**. An online application account alone is insufficient. Run only one receiving Host for this application.
3. In the application bot's **private conversation**, send the plain text `/pair`. No API token or copied user ID is required. The request records the sender supplied by Lark; a group command cannot grant management authority.
4. In the authenticated Web page, click **Refresh requests**. Check the receiving account, applicant and request reference. Expand the abbreviated applicant identifier to inspect the full platform ID if needed. If Lark supplies no display name, the page says so; it does not invent one.
5. Within 10 minutes, explicitly select capabilities and click **Approve selected capabilities**, or **Reject request**. Nothing is selected by default. The first applicant receives no automatic privilege. The reference identifies a request; it cannot be redeemed as a credential.
6. Use **Revoke authority** to remove the grant. Revocation takes effect immediately; restarting does not restore it. A later `/pair` creates a fresh request requiring review. Pausing the identity or Bot makes its grants unusable while paused; an existing grant can still be revoked from Web.

An approved grant survives a Host restart and covers **this Bot only**. It grants no other-Bot, approver-management, VPS, DSH API or workspace access. The 10-minute timer applies to pending requests, not approved grants. Ordinary chatting and management authority are separate settings.

If a review or refresh fails, the pairing dialog shows an error beside its controls. Refresh and recheck the current request before trying again; an error never grants authority.

### Real pairing walkthrough: #1027

_Screenshots in this section show the earlier Profile layout; pairing now opens from the sidebar's External identities entry._

These captures come from a real Lark private message and the authenticated Web controls on the source preview, using DSH `0.2.0-rc.1` and the qualified Provider. The shared production application was exclusively received by the isolated test Host during an authorized service outage; the production Host and both IM connections were restored afterward. Full applicant IDs remain collapsed.

**Refresh the incoming request.** The first genuine request has no selected capabilities, and **Approve selected capabilities** is disabled. The receiving account is ready; Lark did not supply an applicant display name, so the page states that explicitly.

![Real Lark request awaiting Web review, with no default capabilities](/guides/lark/pairing/after-pending-light.jpg)

**Select only the capability you intend to grant.** This example selected **Answer formal questions**. After Web approval, the record shows **Authorized** with that one capability and a **Revoke authority** control. Selecting a capability records authority; this pairing preview does not yet provide an IM question-answer control.

![Actual Web approval of only the answer capability](/guides/lark/pairing/after-approved-light.jpg)

[View the same approved record in dark mode](/guides/lark/pairing/after-approved-dark.jpg).

**Restart the same Host to check persistence.** A cold restart retained the approved record and exactly the `answer` capability. The receiver automatically returned to ready. This check did not recreate or approve the request.

![Approved authority retained after a real Host restart](/guides/lark/pairing/after-restart-approved-dark.jpg)

**Revoke before requesting access again.** Clicking **Revoke authority** changed the real record to **Revoked**, cleared its capabilities and removed the revoke control.

![Real authority revoked through authenticated Web controls](/guides/lark/pairing/after-revoked-dark.jpg)

**Send a new `/pair` from the same Lark private conversation.** The new request has a different reference, no capabilities and a disabled approve button; the old request remains revoked. Review it explicitly if access is needed again. In this walkthrough it was left unapproved. The Operational Database recorded no ordinary IM Source Event or Inbox Admission for these pairing commands.

![Fresh real request after revocation, with no inherited authority](/guides/lark/pairing/after-repair-dark.jpg)

[View the light-mode restoration capture](/guides/lark/pairing/after-repair-light.jpg): after the automatic test window ended, the local Web page showed a disconnected-state notice and its last observed request. That capture does not prove the receiver remains online.

**Reject the remaining test request after verification.** Production reception was restored while the local receiver stayed disabled. In authenticated Web, **Reject request** changed the fresh record to **Rejected**. The earlier grant stayed revoked; all test records have empty capabilities, with no approved or pending records left.

![Remaining real test request rejected from Web with local reception disabled](/guides/lark/pairing/after-rejected-dark.jpg)

**If the review window expires**, approval controls disappear. This earlier real request expired without approval; its receiver was deliberately offline while production received the shared application.

![Real expired Lark pairing request in the authenticated Web Profile](/guides/lark/pairing/after-expired-light.jpg)

[View the same expired state in dark mode](/guides/lark/pairing/after-expired-dark.jpg).

If no request appears, check the private-message scope, publication, subscription, identity and receiver status. Reconnecting the identity retries receiver setup. With the qualified Provider used here, disconnecting an application is temporary because its supervisor can reconnect it. For exclusive QA, use a dedicated test application or an explicitly authorized service outage, then restore the production Host. Never leave two Hosts competing for one application.

### Recover a failed pairing refresh

These additional captures use the integrated source preview in a fresh isolated Profile with no external IM application connected. Stopping only that local Host produces a real transport failure: **Refresh requests** shows its error beside the pairing controls while the then-current Channel Bridge card (now the External connectors entry) stays collapsed. Restarting the same local Host and refreshing clears the error. This tests Web failure/recovery; it is separate from the genuine Lark request walkthrough above.

![Pairing refresh failure shown beside its controls, light](/guides/lark/pairing/integrated-failed-refresh-light.jpg)

[Dark failure capture](/guides/lark/pairing/integrated-failed-refresh-dark.jpg).

![Pairing refresh recovered after the isolated Host restarted, light](/guides/lark/pairing/integrated-recovered-light.jpg)

[Dark recovery capture](/guides/lark/pairing/integrated-recovered-dark.jpg).

## Onboard a new Lark user: from first DM to limited execution

This is the verified end-to-end path for a person who has never talked to the Bot.

1. **Restrict unknown senders.** In the Bot DM, open **Channel sidebar → External identities → IM pairing**, create a Role such as _Tester_, and turn on restricted senders. CLI: `deepseekbot sender-access <bot-id> --input-stdin` with `{"kind":"create-role",…}` and `{"kind":"policy","restricted":true,…}`.
2. **The person sends a first DM.** It does not run. Lark replies with a request reference and a 10-minute expiry.
3. **Approve in Activity.** The request appears under **Needs you** as “BearDoodle asks to chat with Lark Helper”. Pick a Role and choose **Accept**, or **Decline**. A `/pair` management request appears the same way, with capability checkboxes instead of a Role. CLI: `deepseekbot activity --category action`, then `deepseekbot pairing-review <bot-id> <pairing-id> --decision approve --role <role-id> --confirm`.
4. **Limit this one person.** Create behavior permissions (for example _Run commands_ and _Share memory files_), then a permission group whose only member is this person, allowing the first and denying the second. Deny wins over any Role or other group.
5. **The person asks again.** Lark tells them the pairing was approved; earlier messages never run. Questions are answered in the DM.
6. **Execution still needs you.** A command that asks for wider access shows an approval in Activity (and in a management DM, if one is configured). After **Allow once**, the result goes back to the person's DM.
7. **Denied behavior is refused.** Asking for something the group denies gets a refusal that names the rule.

Behavior permissions are instructions the Bot reads through its sender-permission tool; they are not a sandbox. Capabilities such as approving tools are enforced by the Host. Per-person behavior limits currently use a one-person group.

## Troubleshooting

| Symptom                                              | Check first                                                                                                                                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Application missing or connection fails              | Lark / Feishu selection, organization, App ID / Secret and running Host                                                                                                                          |
| Connected but the app is missing from Bind app       | Qualified Provider, online account; an app already bound to another Bot is not offered (see Settings → IM & collaboration)                                                                       |
| Group missing from the conversation list             | The app was added to the group, a first message @mentioned it, and the conversation isn't waiting (Ask me first or the hourly limit) or blocked                                                  |
| Mention does not enter Inbox                         | Application bot in the group; application permissions, long-connection `im.message.receive_v1` subscription, published version and approval; identity enabled, conversation not muted or blocked |
| Ordinary or unmentioned topic messages do not arrive | `im:message.group_msg`, genuine event delivery verification, group intake condition and explicit topic following                                                                                 |
| History read returns 230027                          | Effective published application group-message permission; Human login permission cannot substitute for it                                                                                        |
| Received but no reply                                | Working model, Inbox / wake state, this Bot's enabled identity; published `im:message:send_as_bot` and `im:message:readonly` for original-message verification                                   |
| No message in local DM                               | Conversations reach the Bot Inbox by default; only an existing sync (see **External connectors**) shows them in a Channel                                                                        |

When requesting help, include the platform, reproduction steps, a public-safe error code and checks already performed. Do not include App Secrets, access tokens or unrelated group messages.

## Fresh application walkthrough: #824

These compressed captures show the actual new application. Version 1.0.0 was released and added only to the designated QA group; account connection, target Test/Save, PersonaBot Binding and exact-group authorization were operated through the UI. The initial single-install product was `0.0.0-test.824.6`; final revalidation with explicit group selection used `0.0.0-test.824.7` (Provider `4.32.0-botharness.2`), with no separate receiver. Earlier #823 images/video remain reference material and do not substitute for this fresh application test.

![New application connected](/guides/lark/19-new-app-connected.webp)

_Online status confirms transport, before canonical Inbox receipt._

![New application event subscription saved](/guides/lark/20-new-app-events.webp)

_Connect locally before saving persistent connection and im.message.receive_v1 if validation fails._

![New application version released](/guides/lark/21-new-app-released.webp)

_Release, approval and availability are separate from local connection._

![New application target tested and saved](/guides/lark/22-new-app-target.webp)

_Confirm the test message in the designated group, then save the target._

![Account, target, identity and authorization confirmed](/guides/lark/23-new-app-guide.webp)

_The earlier five-step guide; the current guide has three steps (app, bind, verify). Steps derive from real configuration; tour clicks cannot mark them complete._

![Native topic mention and own-identity reply](/guides/lark/24-new-app-topic-reply.webp)

_The unmentioned root was not admitted; both designated mentions reached this Bot Inbox and LARK-SETUP-OK appeared under the new identity in the same topic. Unrelated conversations were cropped; external read circles are not canonical receipt evidence._

![Source-bound receipt and reply in the actual guide](/guides/lark/25-new-app-receipt.webp)

_The exact [BH-LARK-SETUP] source ends in f708a3f1; its Inbox admission was handled and its correlated reply was provider-accepted. No own echo was observed, so the guide asks the Human to inspect the original topic._

![Temporary connection and local credentials removed](/guides/lark/26-new-app-cleaned.webp)

_Close/reopen and same-Profile restart retained configuration/history; select the persisted account after reload. Disable, grant revocation, unbind and account removal returned relevant steps to pending. Native Remove integration then stopped reception and deleted local configuration/credentials. The external application remains; external credential reset is an administrator action._

## Open one group to visitors

In the Bot DM sidebar, open the bound App's conversation list and the group's **Rules**.
Enable **Allow unpaired visitors to address the Bot in this group** to accept new mentions under
the existing reception and Wake Policy. Visitors have no paired Role or management powers.
Disable it to return their next restricted mention to reviewed pairing; an approved person's
separate pairing remains valid. The exception does not cover DMs, other groups, Bots or Apps,
and rebinding does not inherit it. Blocking or disabling reception still wins.

Separately choose ordinary-message collection when you want background context. Under pairing
restriction, an unpaired author's ordinary text can be retained without starting a Turn or filling
count/time thresholds. A later eligible request can read that context with individual sender
provenance. It can influence the reply and consume tokens; background authors do not supply a
combined Role. Replies are visible to the group. This is not a current/full membership list.

## Handle tool approvals in a management DM

The #1375 candidate also lets you edit a Role in **IM roles and pairing** and explicitly select
Allow once/Reject capabilities, or assign another Role to an approved ordinary person. Empty
capabilities mean chat without management power. Save checks current revisions; refresh after a
stale-change error. Subsequent permission and directory queries show current state without
rewriting earlier model history. Role text alone cannot approve a tool.

For an ordinary Role-based private approval destination, use a person whose approved pairing
originated in a DM, then choose that person in **Management notifications**. The existing
private-origin check is retained; a group pairing does not create a management destination.
Removing a capability or revoking/reassigning the person refuses delayed decisions. If
reassignment invalidates the route, explicitly select/save its new current destination again.
Legacy `/pair` management grants remain independent and do not enable ordinary chat by themselves.
Group execution-approval destinations and pairing-code issuance are separate work. A management DM with the **Answer formal questions** capability receives native questions as a private form and can also answer in text, either quoting the form or starting with `#<reference>` (`/answer <reference>` still works). Letters pick options (`A`, or `A C` for multiple choice; `全部` and `都不选` select all or none), digits and exact option labels work too, and other text becomes a custom answer. Several questions take one answer per line or `1A 2AC 3 text`. When only one question waits for that person, a reply made only of options needs no quote or reference; ordinary chat never answers. An unreadable reply, such as an option that does not exist, is refused with the reason and the question text, and nothing is submitted ([#5240](https://github.com/BotHarness/DeepSeekBot/issues/5240)). The original session accepts one answer, and an unconfirmed submission is never replayed ([#1031](https://github.com/BotHarness/DeepSeekBot/issues/1031)). Qualification is recorded in [the verification note](dev/verification/lark-1031-native-questions.md).

This slice supports Lark private **Allow once** and **Reject** cards through a qualified Provider. The #1033 source candidate adds the separately confirmed exact-rule path below. Group execution approvals, native question forms and non-blocking native waits are separate slices. The released dsh-im package number alone does not imply card capability; an unavailable Provider remains unavailable.

1. Enable the app's **Events & callbacks → Callback configuration → Long connection** and add `card.action.trigger`, then publish the version. Retain the existing message read/send scopes and add `im:chat:read` so the sender can verify a private conversation. A maintainer must authorize these app changes.
2. Send `/pair` in the Bot's Lark DM. In **External identities → IM administrator pairing**, inspect the real applicant/account and explicitly grant **Approve** and/or **Reject**. Pairing does not create ordinary DM intake or grant VPS/API access.
3. In the sidebar's **External identities → Management notifications**, choose that person's name and receiving account, then **Save destination**. Select **Send test card**; it has no approval buttons and grants nothing.
4. A subsequent native tool approval sends its complete operation to that management DM, with **Allow once** and **Reject**. Check the proposed operation before deciding. A truncated card asks you to inspect the complete operation in Web. The card's acknowledgement only confirms receipt of your click; the final native decision and result are separate.
5. Refresh notifications in that dialog and use **Open native session and complete operation** to inspect the actual native result. **Decision accepted** is not proof that a tool ran. Rejected, revoked, expired, duplicate or mismatched actions cannot approve a new call.

![The actual isolated Profile before a management DM is paired](/guides/lark/approvals/settings-empty-dark.jpg)

This screenshot (earlier Profile layout) shows the running private-route entry point with no paired destination; it is not a real Lark delivery or execution result. Real platform qualification for this slice is recorded with the issue's evidence and Human QA.

If delivery is **Unknown outcome**, check the DM before creating any new request: the sender does not automatically resend. Known-unsent failures can retry at most three times. Card updates may also remain unconfirmed; use Web for the canonical result. Revoking a pairing or changing the destination invalidates old controls. A Host restart expires old pending cards rather than replaying a paused tool. The current native approval still waits; the later Inbox continuation slice owns non-blocking behavior.

Computer and Browser first-use authorization covers a native Session, so its notification has no approval buttons and requires Web review; it cannot be granted by an IM Allow once.

![A reviewed test DM receives a native approval notification](/guides/lark/approvals/route-sent-dark.jpg)

In the earlier isolated 2026-10-07 test, the actual Lark platform accepted both the test card and a native tool approval card. This historical screenshot records **delivery accepted / decision pending**; it does not show an IM decision or tool execution. A later authorized native Windows window qualified BotHarness source `8936777b` with checked Provider source `1422b07f`: the Human's Lark **Allow once** click produced exactly one successful native Node print, and a distinct **Reject** click produced the native rejection error without a replacement call. The Human confirmed the final cards showed **Executed** and **Rejected**. The route was disabled, QA pairing revoked, identity unbound and local receiver stopped before restoring production within the ten-minute limit. The Human then confirmed normal production replies in both Lark and Discord. See [#1029](https://github.com/BotHarness/BotHarness/issues/1029) for the source-specific evidence and recovery checks; this qualification does not update the published Provider pin or deploy the feature.

![Actual recovery: notifications off and the old request expired](/guides/lark/approvals/recovery-dark.jpg)

[Light theme recovery screenshot](/guides/lark/approvals/recovery-light.jpg). After the test authority was revoked and the local Host restarted with its IM Provider disabled, the destination is **Off**, the old request is **Expired**, and the local identity is unavailable. This screen does not prove production availability; production Discord/Lark connections were verified separately after restoration. Do not use the old card for a new test.

### Save an exact rule in a management DM

The #1033 source candidate requires a Provider with the checked rule-card capability. Grant
**Approve** and **Save approval rules** separately through the reviewer's Role, Group or personal
exception. Explicit Deny wins. A natural-language policy or ordinary chat pairing alone cannot
save a rule. Keep the existing private approval destination and App permissions.

On a complete native tool card, **Allow once** remains the one-call choice. To allow future
identical operations, choose **Allow matching operations…**, inspect the complete tool name and
input, Bot execution role and current Workspace Grant scope, then choose **Confirm matching rule**.
The first click only shows the confirmation; **Back** saves nothing. Truncated operations and
native Session-wide authorization require Web review.

The Human accepted the exact-rule interaction on 2026-10-12. These actual QA1 captures show
that slice; grey masks hide only the machine-local directory. They do not qualify the broader
candidate below. Some Lark Web updates required refreshing the designated DM to show final state.

![Independent matching-rule entry for a currently authorized reviewer](/guides/lark/approvals/rules/exact-entry.png)

![Actual exact-rule preview with complete input and explicit confirmation](/guides/lark/approvals/rules/exact-preview.png)

The preview image ends at Confirm; Back was below the visible area in that capture. Back was
tested on the actual refreshed card and saved no rule. After a new preview and confirmation,
the tool returned its real result and the final card removed all decision controls:

![Native execution result and saved exact rule](/guides/lark/approvals/rules/exact-result.png)

A saved exact rule matches the complete input, not similar commands. Each matching call still
records its own native decision, and changed input or Grant scope requires another approval.
The Web **Workspace access → Tool approval rules** list shows the same rule, external creator
and Active/Disabled status. Current approval and rule-saving authority are checked before every
use. Revoking the original pairing, losing effective capability or disabling its App permanently
disables the rule; restoring permission or pairing again requires a newly confirmed rule. If a
second current group still grants the capability and no Deny applies, removing one grant alone
does not disable it. Existing Web Human rules retain their prior behavior.

![Known saved-rule receipt after Web revocation](/guides/lark/approvals/rules/disabled.png)

### All opaque tools in one scope — source candidate

After the accepted exact slice, #1033 adds a separate **All opaque tools in this scope…** entry.
It requires Provider rule-card version 2 and the account's checked all-opaque capability;
version 1 retains the exact-only entry. On 2026-10-12 the Human accepted the actual QA1
all-opaque first slice. The following captures show its separate entry and high-risk preview,
including Confirm and Back; grey masks hide only machine-local paths.

![Separate all-opaque entry](/guides/lark/approvals/rules/all-entry.png)

![Actual high-risk preview with Confirm and Back](/guides/lark/approvals/rules/all-preview.png)

Inspect the displayed Bot execution role, directory and Grant IDs/write revisions. The high-risk
preview applies to **every opaque tool and every input** in that scope; future commands need not
match the current example and may access files outside authorized folders or the network. Choose
**Confirm ALL opaque tools** only for that intended scope. Back saves nothing; use Back before
changing rule kind. An exact confirmation cannot authorize the broader kind.

The same current Approve/Save approval rules checks, creator revocation and native audit apply.
A newly created Bot does not require opening its Web DM before a native approval can be delivered;
the owning Host creates the canonical DM request surface when needed.
A different role, directory or Grant scope needs another approval. Underlying native, Workspace
and Service authority is not enlarged. External rules cannot approve Web-only native Session
authorizations. Web can revoke either kind; restoring capabilities cannot resurrect it.

Back up the Profile before upgrading to database generation 82. Rollback needs a compatible writer
or the pre-upgrade backup.

Actual QA1 calls returned different stdout markers within the same scope, each with its own
native approval record and no second card. Adding a Workspace Grant required new approval;
Reject prevented execution. After revocation and Host restart, the same earlier input required
approval again and Reject prevented execution. The refreshed known receipt displayed fixed
disabled-rule text with no controls. An interrupted revoke-card update was explicitly refreshed
through the same idempotent revoke command; this did not execute a call.

![Actual all-opaque saved-rule execution result](/guides/lark/approvals/rules/all-result.png)

![Revoked rule in the refreshed private conversation](/guides/lark/approvals/rules/all-disabled.png)

Exact source heads and native sequences are recorded in
[#1033](https://github.com/BotHarness/DeepSeekBot/issues/1033). This qualification does not publish
or upgrade the Provider artifact. Group destinations remain separate.

## Work-failure alerts (source candidate)

In **Bot DM sidebar → Management notifications**, use the existing paired management DM destination and enable **Work-failure alerts**. The setting is off by default and revision-checked. **Test failure alerts** sends a clearly labelled test notice; it does not pretend that work failed. Refresh the same settings view to inspect recent delivery state or open the original Session.

The wide dialog uses the same native components as IM roles and pairing. Its left column contains the destination and event/test controls; its right column has **Work failures** and **Tool approvals** delivery tables. Search by event, state or notification reference, sort by recorded time, and select a row to inspect its reference, attempts and original Session. Explanations open from the info icons. On narrow screens, the columns stack and the dialog body scrolls while the close control remains reachable.

This candidate still configures one qualified Lark DM. [#1492](https://github.com/BotHarness/DeepSeekBot/issues/1492) tracks multiple independently authorized destinations and delivery states; group and other-IM qualification remain separate. The generic management-notifications entry does not claim those providers are available yet.
The first source candidate sends a fixed failure notice after the Runtime commits its owned Session failure to the Channel Store. It includes execution role, Session identity and a notification reference. Error details, prompts, tool arguments and credentials stay in Web. Speaking in a source conversation does not select the alert destination, and receiving this notice grants no decision permissions.

A current qualified private destination, checked reply source, receipt and final-send fence are required. Route disable, pairing revoke, App replacement, Bot pause or conversation Block prevents later dispatch. A definite unsent failure can retry at most three times; an unknown outcome requires platform inspection and cannot be resent. Restart does not replay queued or ambiguous alerts. Enabling alerts does not backfill historical failures.

The source candidate's first private-Lark slice passed real-platform QA and Human feedback. It does not qualify group destinations, other Providers or Host/VPS-down monitoring, and this verification does not imply a published release. Back up the Profile before Generation 83 upgrades. See [#1041](https://github.com/BotHarness/DeepSeekBot/issues/1041) for exact-head evidence and the runnable review path.

## Receipt and answer feedback (candidate)

The [#1040](https://github.com/BotHarness/BotHarness/issues/1040) candidate adds optional feedback on the **original incoming message**. After its Source Event and Inbox Admission are durably committed, BotHarness attempts native `GLANCE`. Only after that source's explicit reply is accepted by the external Provider does it attempt native `DONE`. The Human selected these two official types; both rendered on original DM messages in the authorized retest. Neither reaction proves that a Human read the message.

Ordinary unmentioned group traffic, held requests and blocked conversations receive no Admission feedback. Mute still admits silently and may show `GLANCE`; an explicit accepted reply may later show `DONE`. Silence, waiting for clarification, delegation completion, failed or unknown sends and unrelated proactive output do not qualify as an answer.

This requires the optional checked `reactionVersion: 1` / `reaction-write-checked` Provider capability. An older Provider remains usable for normal messaging and reports feedback unavailable. The qualified Provider pin is unchanged. The [official create-reaction API](https://open.larksuite.com/document/server-docs/im-v1/message-reaction/create) requires reaction write permission or an existing broader message permission, plus access to the source conversation. A maintainer must review any missing permission; this candidate does not expand app scopes or subscribe to reaction events automatically. See the [official reaction types](https://open.larksuite.com/document/server-docs/im-v1/message-reaction/emojis-introduce).

Feedback runs separately with a four-second deadline and bounded concurrency. Permission failures, missing/deleted sources and unavailable transport do not block Inbox receipt, model work or replies. Attempts are retained without automatic retry, including after restart or reconnect; enabling a permission later does not replay historical messages. The authenticated `messagingSnapshot` management API exposes `reactionSupported` and recent `feedback` attempt states: `attempted`, `accepted`, `unavailable`, `failed` or `unknown`. In Web, open the existing Lark identity editor to inspect feedback capability and the five most recent source attempts; refresh external identities to update them. An interrupted `attempted` or `unknown` record is not success.

Use the [candidate QA runbook](https://github.com/BotHarness/DeepSeekBot/blob/main/docs/agents/qa-lark-feedback.md) for preparation, exact tested sources and recovery. After the first window exposed missing permission, the Human authorized and added `im:message.reactions:write_only`. The guarded 2026-10-09 retest verified two distinct DM replies with original-source `GLANCE` / `DONE`, and a silent DM with `GLANCE` only, using the signed-in Codex in-app browser. A further authorized window verified real group-mention receipt/reply states, receipt-only muted Admission, retained feedback across Provider reconnect, and matching post-merge Web light/dark captures; the Human sent messages from their working client when the web mention chooser failed. Production was restored and the Human confirmed normal Lark and Discord replies. A later guarded window verified a real same-Profile Host restart followed by a new accepted reply, retaining the identity and historical feedback. Its blocked DM was sent inside the window with no reply or reaction; a single official delivery record falls within the reported minute, but exact marker correlation remains unproven. The Human subsequently supplied the exact `BH1040-R3-GROUP` original-message screenshot showing both reaction chips attributed to DeepSeekBot and the matching reply, completing group rendering evidence. Exact blocked-marker correlation, the earlier Web failure with an unverified trigger and unexercised cases remain unresolved. Source PRs have merged; remaining cases gate broader qualification and Provider pin promotion. Older guide screenshots above are not feedback evidence.

## Images in Channel history

In the image-capable #1021 candidate, an authorized Lark image or supported image-bearing post appears inside its original Channel bubble. The source name above it still opens source details. Images load when visible; select an image to enlarge it, and use **Retry** after a failed load. Text and multiple images stay in their native order in one message.

This requires the conversation to be synced to a Channel. Inbox-only reception does not place images in Channel history. Keep the application's existing message permissions: a mentions-only group source still requires a real Bot mention in a supported native post. This feature does not enable ordinary group-message access.

Pausing the sync keeps already acquired images readable but stops new image acquisition. Unbinding its identity or revoking source authorization makes that path unavailable, including cached images. A separately valid source path remains independent. Refresh and restart retain authorized acquired images; purged or missing originals are not downloaded again. Previews support PNG, JPEG, GIF and WebP up to 25 MiB. An unsupported format or oversized image shows an explicit state.

Human image viewing does not make the Bot understand images or change its attention, model context or permissions. Real platform acceptance and screenshots for this candidate are tracked in [#1021](https://github.com/BotHarness/BotHarness/issues/1021); they are not implied by the older onboarding evidence above.

## Referenced files in Channel history (candidate)

The #1022 candidate reuses the shared Channel file card for a checked Lark parent file. In the native group, reply to the file with a real Bot mention and text, with that conversation synced to a Channel. The card belongs to that checked request bubble and references its exact parent file. Current Provider support is one referenced file; direct file messages, multiple files and mixed text/file ordering are not qualified by this slice.

Select the filename to download the original. The card shows its known filename and size; absent MIME and size remain unknown. Download starts only on explicit action, shows progress or a refusal, and offers **Retry**. The default limit is 25 MiB. When the Host supports native file opening, the card also offers the existing detected-application menu. Choosing an application opens the acquired Host copy; it never uploads edits to Lark. Unsupported devices retain download.

Every action checks current Human Channel membership, the original placement and source, receiving identity and independent valid source paths. Pausing sync prevents new acquisition through that path while retaining authorized acquired files. Unbind or revocation prevents acquisition and cached access through that authorization. Refresh and restart preserve acquired history; missing or purged bytes are not reconstructed. Human access adds no Inbox admission, model work or external send authority. Real Lark/file/Client verification remains a separate gate tracked in [#1022](https://github.com/BotHarness/DeepSeekBot/issues/1022).

## Referenced video in Channel history (candidate)

The first #1023 slice uses a native Lark video sent with **Image & video**, quoted by a text request with a real Bot mention. With the conversation synced to a Channel, the request bubble offers original download and **Prepare video**. A file named `.mp4` remains a file unless Lark identifies its parent as native video.

Preparation acquires up to 25 MiB under current source authorization. Playback then requires a separate manual action; it never starts automatically. Known duration is labeled **Platform duration**. A cover appears only if the native parent supplies one and it loads successfully; cover absence or failure does not block playback. Unsupported formats and transfer failures have separate messages, and the original remains downloadable. Refreshing requires preparation again; already acquired originals remain in the existing authorized Attachment store. Stop, unbind and revocation follow the file rules above.

This is a draft video tracer. Native intake, decoded playback, installed-product E2E, matched-theme captures and Human feedback remain pending in [the verification checkpoint](dev/verification/lark-1023-channel-video.md). Audio, direct media messages, runtime transcoding, generated covers and model transcription are not delivered by this slice. The mobile app currently offers the original as a file action.

Opening the Bot Inbox's source details does not fetch this video or its cover. That inspector retains explicit original-download actions; prepare playback from the Channel bubble.

## Referenced voice message in Channel history

A Lark voice message quoted by a text request that really mentions the Bot appears in the Channel bubble as an audio card with **Prepare playback** and an original download. Preparing fetches the voice (up to 1 MiB) under the same source authorization and converts its Opus audio to WAV on the Host; playback then starts only when you press play. Lark gives no transcript, so the bubble marks it as unavailable; a known length shows as the platform duration. Formats other than Ogg Opus are refused with the original still downloadable. Stop, unbind and revocation follow the file rules above. The Bot Inbox's source details also prepare audio only on an explicit action.
