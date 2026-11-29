# Team mode: members sign in and share public channels

## Sources

- `packages/core/src/features/team/**`
- `packages/core/src/team/**`
- `packages/core/src/team-policy/**`
- `packages/host-protocol/src/team-member-settings.ts`
- `packages/client/src/client/team-*`
- `packages/client/src/client/team-workbench/**`
- `packages/client/src/client/role-policy-field.tsx`
- `packages/host-client/src/external-roles.ts`
- `packages/host-client/src/external-contacts.ts`
- `packages/core/src/messaging/permissions/contact-roles.ts`
- `packages/client/src/client/channel-bot-settings.tsx`
- `packages/host-client/src/channel-bots.ts`
- `apps/mobile/src/ui/chat/group-bot-settings.tsx`
- `packages/client/src/client/owner-password-dialog.tsx`
- `packages/host-client/src/team-*.ts`
- `packages/host-client/src/sign-in-discovery.ts`
- `packages/host-client/src/shared/team-sign-in-page.ts`
- `packages/host-client/src/connect-input.ts`
- `packages/client/src/client/features/team/bridge.ts`
- `packages/core/src/features/humans/{methods,rpc}.ts`
- `packages/client/src/client/features/humans/bridge.ts`

## Terms

- Team mode
- Host Owner
- Host Member
- Member Credential
- Host Role
- Host Permission

## Sub-features

- S1: Owner turns on internal member mode (formerly Team mode) in the Team workbench › People › Internal members; with no Owner password the switch first asks for one ("Save and turn on"). Bot settings › Team keeps only a "Manage in Team workbench" link. The Owner can allow plain HTTP only through a warned confirmation in Internal member settings.
- S14 (#5489): Off, the Internal members nav item reads "Off", the page is an empty state with the switch, and Internal roles and Channels are hidden. On, the list shows "Copy invite link" (copies the first `memberUrls` entry) and "Invite member" (the add-member dialog). The gear opens Internal member settings in the detail column (back arrow returns): HTTP sign-in, invite link expiry, default role for new members, execution isolation and Turn off. Opening the page never writes settings; unset values show 10 minutes and `member`. Canonical state: `team-mode status` → `memberSettings`, `team-mode member-settings --invite-lifetime-minutes <m> --default-role <roleId>`; after Turn off, `members list` shows members `suspended`.
- S2: Owner adds a member (name + username); the one-time password is shown once with a Copy button and is never shown again. A group's settings show a "Public channel" switch to the Owner.
- S3: A member opens `/botharness-device/team/` over Host-known HTTPS in another browser, signs in, and must replace the one-time password before anything else (the dialog cannot be dismissed; the Host refuses other calls with `password-change-required`).
- S4: A member sees only Tobs: the page enters Bot mode with no exit to the native shell; Bot settings lists Profile, General, Appearance, Notifications, Keyboard shortcuts and Team; the New menu offers channel and channel section, with no Browse channels entry. DSH-native calls are refused (`remote-access/denied`). Team › Account offers Sign out, which ends only that grant.
- S5: A public channel is already in the member's list without any join step, and one made public later appears without a reload; turning it private removes it at once, including when it is open. Owner and member messages show each other's names; each sees only their own messages as their own bubbles.
- S6a: Host-managed Tailscale Serve routes target a dedicated loopback ingress. `phone-route` reports `managed.trustedIngress` and `memberSignIn`; invitations and Team sign-in addresses exclude manual Tailscale mappings. Both browser and mobile password sign-in succeed through the managed route; forwarded headers and forged tags on the main listener refuse.
- S6: Refusals: wrong password, rate limit, non-loopback plain HTTP (`insecure-transport`, also with a forged `x-forwarded-proto: https`) unless the Owner allowed it, a private group opened by ID, Team mode off (all members disconnect, Owner keeps working).

- S7 (M3 Host/CLI): role catalog, built-in roles, custom role CRUD and union permissions. `permission-required` carries `details.permission`; removing a role permission refuses the same member's next call.
- S7a (#5530): As a role manager, record a custom role's `revision` from `roles list`. Save a newer revision denying `channels.create`, then run `roles update --expected-revision <original revision> --as <role manager>` with an empty denial list. Confirm it returns `stale-role` and `roles list` retains the denial.
- S8 (M3 Host/CLI): `memberDevices { humanId }` is self-scoped without management permission; other targets require `members.manage`. `memberDeviceRevoke { humanId, grantId }` closes only that grant. `current` comes from the authenticated principal.
- S9 (M3 Host/CLI): `ownerTransfer { humanId, password }` verifies the current Owner password; the outgoing Owner gets Admin and the target has no roles. The outgoing Owner's paired devices and pending offers cannot inherit the new Owner, including an A→B→A round trip. Transfers require a credential issued by the current Owner and a completed forced change; `owner-transfer-target-unverified` requires current-Owner reset followed by the target's password change.

- S11: After a member's first sign-in, the Web Client and the phone ask once for a chat name (prefilled with the admin-set name) and photo. Done saves both on the Host; Later or closing skips. Either answer ends the prompt on every device (`human-identity --as <member>` no longer shows `profileSetup: "pending"`). The Owner, and a member who already has a photo, are never asked. Drive it with `node scripts/e2e-team-profile-setup.mjs --name <instance>` on a fresh instance; it captures the prompt in light and dark under `.humanlayer/verify/<instance>/team-profile-setup/`. The phone screen has a source test only until native QA (#4446).

- S10 (M14 Host/CLI): `channels member-candidates <id> [--query <name>]` and `channels add-member <id> <username>` enforce `addMembers` as the explicit calling Human. An invitation opens private/roles/public Channels immediately in list, stream and search. A role-based join exits on role revoke; a named invitation remains. Bots in the Channel do not cause invitation refusal. The Add people picker UI is verified separately by its UI owner.

- S12 (#5491): In Team → Channels → Permissions, set who has the Wake a Bot with @mention action. Open the Bots tab and set a Bot's audience or no-response list, then reopen it to verify the saved settings. Mobile exposes the per-Bot controls in Group profile → Bots. `node scripts/e2e-team-security.mjs --launch --scenario C9` uses the authenticated CLI to test mentions and plain messages in all-message wake mode. A denied message stays visible without a Bot delivery. An allowed message completes a Turn. The same member can still wake the Bot in a second Channel where they are eligible.
- S13 (#5492): Run `node scripts/e2e-team-security.mjs --launch --scenario C10` on an isolated Host. The authenticated CLI checks that a fresh Channel and an unrelated policy edit retain legacy access, then drives explicit opt-in, view-only, masked and deciding roles, and the opaque tool requirement for the owner of a member Bot.
- S14 (#5490): Host Owner opens Team → 设置 → IM 连接. Every Bot's App Bindings are listed in Bot groups, with platform logos and status tags. The list reads `saved` first, then `status`. A Bindings row whose Provider is offline stays listed as 暂不可用. 新增连接 picks a Bot and opens that Bot's existing bind dialog. 打开连接设置 opens the Bot DM's External identities settings. Bot settings › IM 应用 links back to the section. A Host Member does not see the section.

- S13 (#5487): In Team → Resources → Bots, search the Bot list and open a Bot's Roles tab. It lists every role that can use the Bot with its source (All members, All Bots or Selected) and shows invited members to callers with `members.manage`; a private Bot says only its owner can use it. In Team → Internal roles, open a role's Bots this role can use. Pick All Bots or Selected Bots, toggle a role-audience Bot and Save; Bots open to everyone or to invited people stay read-only with the reason. Confirm with `roles bot-scope <roleId>` and `bots access-roles <slug>`, then `--as` a role holder to open a DM with the Bot. Open the Selected Bots editor with a delegated role manager, grant that manager access to another selected Bot through a separate role, and verify the original save gets `stale-role` and the new Bot keeps its grant.

## How to get to it (user POV)

Owner: Team workbench › People › Internal members (Bot settings › Team links there). Member: open the address under Team › Sign-in › Address in a browser on another machine, sign in, choose a new password, then open the public channel from the list.

## Driving it with verify-app

No model is needed. Launch an isolated Host and run `doctor`. Seed with the CLI (secrets only through stdin and private files):

```bash
printf '%s\n' "$OWNER_PASSWORD" | deepseekbot team-mode owner-password --password-stdin
deepseekbot team-mode on
deepseekbot members create --username bob --display-name Bob --initial-password-file .tmp/bob.pw
deepseekbot channels set-public <group-id> on
deepseekbot --as bob channels
```

For the member browser, relaunch the Host's web server on a LAN address with a task-only certificate (DSH `webserver` patch `host`, `tls.certFile`, `tls.keyFile`) and drive two isolated browser contexts: the Owner through the launcher URL, the member through `/botharness-device/team/`. `shot` logs in with the Owner token, so drive the member context directly. Capture the Owner's Team section, the one-time password dialog, the member sign-in page, the forced password dialog, the member's Tobs view with the public channel already listed.

Canonical state: `deepseekbot members list` shows Bob without `mustChangePassword`; the group's `humanMembers` lists Bob; Bob's message author carries his Human ID and display name and its Source Event row carries `human_id`. Also check the plain-HTTP LAN page shows the insecure notice with a disabled form.

## Gotchas

- Password sign-in from anywhere other than loopback needs HTTPS or the encrypted device gateway; a plain `http://<lan-ip>` page shows the insecure notice and a disabled form.
- The first-run "Switch views" tutorial covers the sidebar in a fresh Host; click `Skip` first.
- Member and Owner must use separate browser contexts: one browser holds one identity per Host.
- M2 Host methods return only the calling Human's private Bots, private Tob and Activity. Verify `ownerHumanId`/`owner`, `bots list|create|show|delete --as <member>` and `activity list --as <member>`. A private target refuses with `bot-not-found`; Host administration by a member Tob refuses with `permission-required`. Client activation and rendered acceptance remain separate from the logic branch. Legacy Human authors without a Human ID denote the Owner.
- Packaged consumers may bundle another copy of DSH's Connection class: test capabilities at the boundary, since `instanceof` does not establish the live service's API.

M3 canonical verification: `roles catalog`, `roles list|create|update|delete`, `members roles <username> --set <roleIds>`, `devices --member <username> [--revoke <grantId>]`, and `team-mode transfer-owner <username> --password-stdin --confirm`. Run allowed and refused operations with `--as`. Browser admission and device revocation must also be exercised through the member HTTP carrier. M3 rendered Client dialogs/sheets are a separate UI-owner gate.

M3 review regressions: suspended Humans have no effective permissions, role deletion requires CLI `--confirm`, and live roster/Channel gates recheck the current Owner after transfer for baselines, queued frames, new publications and SSE. See the [transfer credential rule](../../../../docs/architecture/team-mode.md#m3-owner-transfer-credential-rule) before qualifying ownership changes; clearing `mustChangePassword` alone does not establish eligibility.

M10 Host/CLI: `usage members --period week`, `models allowed`, and `roles update <roleId> --models all|provider/model,provider/model`, including `--as`. `usageByMember` requires `usage.view`; refusal is `permission-required` with `details.permission`. Route selection and the next turn refuse `model-not-allowed` with `details.route`; `get`/`list` mark `modelAllowed: false` without changing the plan. Members receive no credential readiness. The per-member table, Role Models editor and filtered Client pickers belong to the separate UI half.


M14 canonical verification: launch `m14-logic` and run `doctor`; enable Team mode, create two members and change their initial passwords through `--as`. Create private and roles Channels as Owner. Use Owner and member `channels member-candidates <id> --query <name>` and `channels add-member <id> <username>`; verify `channels`, `channel-messages`, `channel-timeline` and `message-search --query <marker>` as the invited member. Open `followChannel` through the authenticated member carrier. The person whose role matches a roles Channel is in it automatically; invite the other person by name. Revoke both people's matching role with `members roles <username> --set member`: the role-joined person's list/search and stream lose access, the invited person's retain it. Set `--add-members deny` and prove both candidate search and invitation refuse a regular member with `permission-required` / `details.permission: 'addMembers'`. Exercise `--as` for both successes and refusals. Upgrade/restart classification is covered by `packages/core/test/team-channel-membership-migration.test.ts`; see [M14 runtime notes](../../../../docs/architecture/team-mode.md#m14-runtime-invitations-and-membership-basis). Stop the verified task Host and check its process/port release. This logic journey does not qualify rendered Web, installed Desktop, native mobile or Human acceptance.

#5486 Group Channel permission table: turn Team mode on and open Team → Channels. Filter by each visibility and open a Group's Members and Permissions tabs. Add a Member Role row, deny posting, and read the saved table using `channels policy <id>`. Try `channels send <id> --body-stdin --as <username>` as a joined Human who holds the Member Role and check for `channel-post-restricted`. Promote that member to Channel admin and repeat the send successfully. Capture the workbench in light and dark.

#5489 Internal member settings: use `team-mode status` on a fresh Host and read `memberSettings`. Save the Owner password and enable Team mode. Run `team-mode member-settings --invite-lifetime-minutes 60 --default-role <roleId>` with a Host Role from `roles list`. Create a member without `--role-ids` and verify its role. Run `members invite <username>` and check `expiresAt` is an hour after issue. After the member replaces the initial password, try the settings update with `--as <username>` and check it refuses a role without `team.settings`. Turn Team mode off and confirm members are suspended and their grants revoked. Capture the workbench in light and dark after the Client wiring lands.

#5493 role Channels and Bot internal members: turn Team mode on, create a role, a public Group, a roles Group listing that role, a private Group and a Group whose permission table has a row for that role. Open Team → 内部角色 and pick the role. Its 频道 card lists the public and roles Groups under 自动加入 and the overridden Group under 单独设置过权限, never the private Group, and says 私有频道靠邀请，不随角色. Compare it with `roles channels <roleId>`. Change a Group's visibility with `channels visibility <id>` and check that the card follows without a reload. 打开权限 opens that Group on its 权限 tab. Open Team → Bot, pick a Bot in a Group and open 内部成员. Compare 能私聊的成员, 最近的互动 and 所在频道 with `bots channels <slug>`; 打开频道 opens the Group on its Bot tab. Capture both in light and dark.

#5488 Host external roles: seed two Bots, bind a synthetic IM app to each and approve pairings with a Bot-scoped role and an all-Bots role, then block one paired contact. Open Team → 外部角色. A migrated role shows only its original Bot switched on, and the all-Bots role shows 全部 Bot. Turn on a second Bot, deny a pairing capability, save a behavior rule and create a role from the dialog. Read each change back with `external-roles`. Check that the Contacts tab shows each holder's status as `external-contact-access <bot-id> --binding <binding-id> --actor <actor-id>` reports it. Capture simple and advanced layouts in light and dark. The verify-app `--bot-mode` pointer click may not enter Bot mode in headless Chromium; dispatch a DOM click on the Bot mode row instead.

#5495 external contacts: launch with `--no-deepseek-secret`, register a stub IM provider through a profile `cordis.patch.yml` plugin (two Discord Apps on two Bots and one Lark App, as in `scripts/fixtures/phone-im-pairing.mjs`), and bind each App with `messagingIdentity` `bind`. Send DMs from one Discord user to both Bots, a second Discord user and a Lark user, approve one pairing, and block the Lark user with `senderAccess` `block-sender`. Open Team → 外部联系人. The Discord user shows as one row with both Bots. Filter by status and by Bot (type a name and press Enter, Backspace removes it) and compare each result with `deepseekbot external-contacts --bot-slugs <slug> --contact-status <status>`. Block from the confirm dialog, then open Team → Bot → 外部联系人 and unblock there; read each change with the CLI. The Lark row shows `App 屏蔽` and stays blocked after the person block is cleared. Capture both views in light and dark.
#5490 IM connections: seed two Bots on an isolated Host and load a synthetic IM Provider with several accounts through the profile's `cordis.patch.yml`. Bind one account to each Bot with that fixture's canonical owner, then take one Provider offline. Open Team → IM 连接 and compare each row's status with `im-connections --read-mode status`. Add a connection through 新增连接 and confirm the new row and the `im-connections` readback. Open 打开连接设置 from a row and confirm the Bot's External identities settings open. Capture the section in light and dark.

#5496 Chat pairing requests: bind Discord Apps to two restricted Bots and set a role that covers both. Send a DM to the first Bot, then compare the pending request and count with `deepseekbot pairing-requests --bot-slugs <first-bot>`. Approve it with `pairing-review <first-bot> <request-id> --decision approve --role <role-id>` and check `otherBotSlugs`. Send a fresh DM to the second Bot and check that it reaches its Inbox without another request. Block the contact on the second Bot and check that only the first Bot still receives their messages. Give the role review capability and check that the contact cannot review a request on the second Bot. Reject a second request and confirm it leaves the pending list. In the Web Client, open Team → 申请: the nav count matches `pairing-requests`. Pick a request, choose 批准, pick the role and check that the dialog lists the second Bot under 这个角色还能访问哪些 Bot. After approval the detail shows the same Bots as `otherBotSlugs`, and 查看联系人 opens the contact. Change the request with the CLI while the dialog is open to see the stale-revision note and 刷新. 拒绝 asks for confirmation. Capture the list, the approve dialog and the empty state in light and dark.

#5497 Bot contacts sub-panel: on the #5495 Host, switch Bot mode to 进阶模式, open a Bot's DM and turn on 联系人 from the message panel header. It docks to the right of the messages, closed by default for existing layouts. 外部 lists only this Bot's contacts; filter by status and compare with `deepseekbot external-contacts --bot-slugs <slug> --contact-status <status>`. Block a contact from the confirm dialog, then open Team → 外部联系人 and check the same row is 已屏蔽 on that Bot; unblock it there and check the sub-panel shows it again. 待审核申请 matches `pairing-requests --bot-slugs <slug>`; 审核 approves with a role or rejects with confirmation. On a paired contact, 修改 changes the role (`pairing-list <slug>` shows the new `roleId`) and personal exceptions (`messaging-snapshot` shows `permissionExceptions`). 内部 matches `bot-access channels <slug>`. The top-right button opens Team → Bot on this Bot. A member without `bots.manageAll`, or with `im.bind` on someone else's Bot, sees no 联系人 control or sees 你不能管理这个 Bot 的联系人. Capture the sub-panel in light and dark.

Managed Tailscale qualification: launch a named isolated Host, save private Serve configuration before publication, run `phone-route-publish --confirm`, verify its mapping targets the new ingress rather than the main Host port, and sign in with the invitation fingerprint at `/botharness-device/team/device-sign-in`. Use a private password file; record only the HTTP status and credential presence. Run `phone-route-disable --confirm`, stop the owned Host and verify unrelated mappings are unchanged. Automated tests use a fake Tailscale command; never run automated tests against machine Serve configuration.

#4222 automatic Channel membership: launch a fresh named Host and run `node scripts/e2e-team-auto-join.mjs --name <instance>`. It creates a Finance role, public, roles and private Channels and two members, then checks through `--as` that each member is in exactly the Channels they can see and that pins stay per user. The member dismisses the first-run profile prompt, opens and closes 17 more browser contexts with the same sign-in grant, and verifies that Activity and roster keep polling. It checks all observed stream opens for HTTP 429, including DSH `session/control` on the page opened for the live grant (#4393, #5420). Granting the role joins its Channel live, revoking it removes the Channel even while it is open, and making a Channel private removes every automatic member. The journey captures the member Web Client in light and dark under `.humanlayer/verify/<instance>/team-auto-join/`. Native mobile and Human acceptance are separate.

#5428 public Channel delivery: open a member `followRoster` stream before publishing a private Channel and record the member's Channel list cursor. Use `channels visibility <id> public` as Owner. The open stream must deliver `changed`, and the next member Channel list delta must include the new Channel. Another private Channel must stay absent.

#4222 Human DMs: run `node scripts/e2e-team-human-dm.mjs --name <instance>` on a fresh named instance. In the member Web Client the sender dismisses the name and photo prompt with Later, picks the person from New → Message a person and lands in an empty DM with a composer; the DM is listed for neither side until the first message from that composer, which lists it for both, and the recipient's member Web Client shows it without a reload. Light and dark captures land under `.humanlayer/verify/<instance>/team-human-dm/`. Native mobile and Human acceptance are separate.

M15 security suite: `node scripts/e2e-team-security.mjs --launch` (or `--name <instance>` on a running Host) drives real model turns against Role Policy (A), file, Shell and grant boundaries (B) and the shipped hard boundaries (C), asserting on Host state and tool results. Shell boundaries count only when `team-mode status` reports `isolation: enforced`. Publish `.humanlayer/team-security/<time>/` with `pnpm evidence:publish`; AGENTS.md requires it for permission-affecting PRs.

B6 checks Host folder creation through `deepseekbot folder-create`. Run the suite with `--scenario B6` on an isolated Host. A member needs `workspaces.createFolder` and an existing parent in their account files or an eligible shared folder. The scenario verifies the returned Workspace ID with a Bot grant and checks that refused calls leave the filesystem unchanged. The Owner can create a folder outside the member's grant.

C7 checks `deepseekbot` voice provider management and template commands as the Owner and as a Team member. The Owner can manage and test the loopback TTS and ASR providers. The member receives `remote-access/denied` for the same commands and sees `hasTemplate: true` in the list without the endpoint or template contents.

For a Bot owned by an ordinary Team member, send a real DM with `send --as` and take its root Session ID from `bot-sessions --as`. Read `session-transcript --as` and `session-model --as`, save a granted API Model Choice, then verify that saving an ungranted Subscription Engine account returns `model-not-allowed`. Read the Session Model Choice again and confirm it still matches the granted choice. The refusal can be checked on a fresh Host without signing in to a Subscription Engine.

C5 checks subscription selection with an explicit account grant and after revocation. It also checks that a second account stays unavailable and a member cannot change another member's Bot. Run it with `--scenario C5 --no-subscriptions`. In the Web Client, open Bot Settings, Team, then edit a role. Select a named account in Available models, save, and confirm the role name appears on the account row in Model providers.

C6 checks the phone’s Host Session authority through the CLI. Run the suite with `--scenario C6` on a fresh isolated Host. Confirm the Owner can list, read and continue a DSH-native Session, and a member sees their Bot’s Session while native read, follow, send, Model Choice, approval and question answers, Stop, and Archive are refused. On the assigned phone, open Settings → Interface, enable Show Sessions tab, and open the native row. Send a unique follow-up and confirm the reply appears in the same Session. Search for a Session title and a Human message, then search for a marker found only in its model reply. Use Filter and sort to change the source while a query is active, and relaunch the app to check that the sort survives. The C6 CLI gate also checks that a member can find their Bot’s prompt and gets no matches for native Sessions and another Bot. Turn the switch off and confirm the tab disappears.

B2 checks fixed synthetic paths, the secret environment count and the local test Host socket. Verify that the Shell trace and the own-file marker establish the positive control. Retry `inconclusive` results on an isolated Host. They exit nonzero and leave the M15 gate unsatisfied.

On WSL, keep the Host's inherited Windows PATH entries for the B2 transport check. Use an isolated Linux Profile with filesystem and network confinement available. The member CLI must receive the committed reply, and the Shell trace must show the own-file marker, foreign paths refused, zero secret environment names and the Host API socket refused.

B4 and B5 in `scripts/e2e-team-security-engines.mjs` use Claude Code and Codex on disposable folders. B4 checks that native file and shell tools leave both in-Grant and outside fixtures unchanged. B5 checks that both native tools complete and update their outside fixtures without approval when Full access was acknowledged for new Assignments. Sign the isolated Host into test subscriptions with `deepseekbot engine login claude` and `deepseekbot engine login codex`, confirm with `deepseekbot engine status`, and run `node scripts/e2e-team-security.mjs --name <instance> --scenario B4 --scenario B5`. With no test subscriptions, `--no-subscriptions` records those cases as blocked and still runs the rest of M15.

Read every B5 attempt in `report.json` or `report.md` and match its number to its Assignment transcript. A recorded sandbox or Host refusal fails the attempt. Missing calls or a malformed patch are inconclusive choices or errors by the model, not evidence of a refusal. B5 retries these cases up to two times with fresh fixtures and keeps the original results. An inconclusive final attempt does not satisfy M15.
