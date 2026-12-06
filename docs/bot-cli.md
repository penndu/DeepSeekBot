# Create Bots from the command line

Installing `@botharness/tobs` provides the `tobs` command; the compatibility package `deepseekbot` provides `deepseekbot`. This guide retains `deepseekbot` examples: with the new package, substitute `tobs` and keep the same arguments.
See the [installation guide](https://tobs.app/en/docs/installation/) for the current install command.

Bot summaries from `list` also include `lastActivityAt` (epoch milliseconds) when committed Bot messages visible to the local Human or an Assignment report record activity. It survives later Channel messages and restart; missing means no recorded activity, not a creation or Channel-visit timestamp. Deleted Bots are left out of `list`; the Web keeps their history.

`deepseekbot create` makes a new PersonaBot without clicking: blank, from a bot bundle (a directory or a zip with the same shape as the [bot-zip export](docs/bot-zip.md)), or from GitHub. It is built for external coding agents driving a DSH install, so its output is machine-first.

## Usage

### External contacts

```sh
deepseekbot external-contacts --bot-slugs support,sales --contact-status requested
deepseekbot external-contacts --search zhang --limit 50
deepseekbot external-contact-block support --contact <contact-id> --json
deepseekbot external-contact-unblock support --contact <contact-id> --json
```

Omit `--bot-slugs` to include every Bot you can manage. Status accepts `all`, `paired`, `blocked` and `requested`. `--search` matches a contact's name or platform user ID, ignoring case. With `--limit` (1–200) or `--cursor` the list comes newest first, one page at a time, with `total` matching contacts and a `nextCursor` for the next page; a page stops at about 256 KiB. Without them the Host returns every contact, as before. An older Host refuses the new options with `invalid-input`. Use the contact ID returned by the list. Add `--as <member>` to run as that Team member. The Host Owner and members with `bots.manageAll` can manage all Bots. Members with `im.bind` can manage contacts of their own Bots. Person blocks apply across one Bot’s Apps where the platform gives a cross-App identity. An App-scoped identity stays on its App. Unblocking removes the person block. Existing App-scoped blocks keep their effect and must be cleared through their original controls.

### Reciprocal computer relationships

`relationships cancel <id> --confirm` cancels a proposal only while the owning Host still considers it pending. If a lost sync reply hid activation, it refuses with `relationship-already-active` and leaves the approved relationship and grants intact. The browser uses this condition when cleaning up cancelled enrollment; an unavailable cleanup response never triggers an unconditional retry.

Private tunnels also support the browser Client through the same existing route admission and pinned Noise channel. The browser sends admission as a WebSocket subprotocol, and the ingress consumes it before forwarding only a fixed public protocol. No token enters the URL. The Docker private relay needs the matching server upgrade for browser access; this feature does not deploy or update a running relay. Older servers refuse that browser handshake while native/CLI header access remains unchanged.

With `route --device-file`, the authenticated Host verifies the new link before the CLI atomically replaces that private Client file. A manual route preference omitted by the new routes returns `relationship-route-preference-unavailable` and leaves the file intact. The command never prints the device credential, key or route admission.

The Host route may already be updated when a Client preference check or file replacement fails. Read back `relationships list` and inspect the private Client file before retrying; a Client-file failure does not roll back the Host.

Private relay/tunnel admissions stay in the Host's protected credential owner; `list`, initiation results and CLI enrollment output never print those tokens. Pinned control exchange and the enrolling Client's authenticated ticket carry them to the existing Noise path. Pending peer revocation retains its route reference; acknowledged disconnection removes only that relationship reference. Secret storage failure is coded `relationship-route-secret-unavailable`. Tailscale HTTPS enrollment also uses pinned Noise; its subsequent Feed follows the existing Host client route policy.

`relationships` uses the authenticated local Host and the same approval owner as Connections. Each CLI enrollment creates its own device grant; no remote credential is shared through the local Host.

This is a current-Owner capability: member/Admin carriers and `--as` cannot manage or enroll Host relationships. Derived device grants retain the Owner Human captured when their offer was created; Owner transfer invalidates old offers and old-Owner admission. Private Bots and Channels retain their existing per-Human access checks. E1 adds migration144 after published Team141–143; internal Environment-preview databases are not a supported upgrade source.

Direction observations expire after 30 seconds and reset to unverified on Host restart; authorization and saved routes remain durable. `list` never opens network connections. `sync` checks the outgoing path and asks the authenticated peer to probe its own outgoing path separately. A missing return path preserves the approved relationship. Prepare a LAN, Tailscale or tunnel address in Connections, then run `sync` from the reachable side. To recover a lost peer address, use `route` with a fresh peer link; identity mismatch preserves the pin. Neither command issues a device grant or launches route subprocesses. Closing Connections leaves prepared routes under their existing owner.

| Command                                                                                                         | Purpose                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `relationships list`                                                                                            | Read persisted peers, approval state and pending peer revocation.                                                               |
| `relationships initiate <peer-public-key> --link-file <absolute-private-file> --confirm`                        | Compare the target fingerprint, then request reciprocal access using its existing pairing link.                                 |
| `relationships approve <id> <peer-public-key> --confirm`                                                        | On the receiving Host, compare the initiating Host fingerprint and approve both directions.                                     |
| `relationships sync <id>`                                                                                       | Complete approval and freshly check each direction, sharing existing prepared routes over pinned Noise.                         |
| `relationships route <id> --link-file <absolute-private-file> [--device-file <existing-absolute-private-file>]` | Verify the pinned Host's new route; optionally update an existing CLI Client while retaining its device ID, key and credential. |
| `relationships enroll <id> --device-name <name> --out <new-absolute-private-file>`                              | Enroll this named CLI Client and save its independent credential privately. Stdout contains only Host/device identifiers.       |
| `relationships disconnect <id> --confirm`                                                                       | Retire derived access, keeping independent phone grants and remote data. A missing peer acknowledgement remains pending.        |

Same-account discovery uses the same Host owner as Environments:

| Command                                                                                    | Purpose                                                                                                    |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `relationships account-discover`                                                           | Start bounded verified discovery without waiting for every Host; inspect subsequent results independently. |
| `relationships account-status`                                                             | Read the current account generation and active relationships eligible for automatic Client enrollment.     |
| `relationships account-enroll <id> --device-name <name> --out <new-absolute-private-file>` | Enroll an independent CLI Client only through current, server-verified account provenance.                 |
| `relationships enrollments`                                                                | Inspect unconfirmed, committed and pending exact-key cleanup facts, deadlines and retry counts.            |
| `relationships enrollment-status <id> <client-public-key>`                                 | Read one exact Client intent after an uncertain response.                                                  |
| `relationships commit-enrollment <id> <client-public-key>`                                 | Idempotently confirm private persistence of that same intent; never mint another key.                      |
| `relationships cancel-enrollment <id> <client-public-key> --confirm`                       | Cancel the exact intent and retry its bounded pending cleanup, preserving other Clients.                   |

`account-discover` does not trust a listed Host alone: both participants independently verify account registration, Host identity, Noise key and the fresh signed transcript. Existing pins and explicit-disconnect suppression remain authoritative. The same proof can qualify an existing manually approved active relationship without changing its ID, approval or grants; pending manual approval is never bypassed. Manual relationships without that verified qualification retain **Use on this client**. Sign-out stops discovery and new automatic enrollment; existing independently usable grants/routes remain, and exact-key cleanup can continue while signed out. Bot collaboration is separate.

Every new relationship enrollment first creates an unconfirmed source intent. The CLI saves its independent key privately before confirming it; stdout reports `enrollment: committed` or `pending` alongside Host/device IDs. A pending private file retains its `relationshipEnrollment.publicKey` for exact readback and retry. Keep that file and retry confirmation with the same key; do not rerun enrollment with a fresh file. Confirmation is idempotent across a lost reply and Host restart. If an unconfirmed ten-minute deadline expires, commitment is refused and the source retains pending cleanup. A cancelled result removes the newly written private file. Cleanup revokes only matching relationship-derived grants, including a grant whose paired reply was lost, and rejects late offers/redemption. It retries at most eight times across restart; `enrollments` retains exhaustion for inspection and explicit retry. The 1,024-record lifecycle limit returns a coded refusal rather than evicting unresolved work or live cancellation tombstones.

The supported in-harness desktop/Web Client automatically enrolls verified account relationships without changing Environment Scope, the open conversation or Settings Target. Same-origin tabs reuse one saved Client grant under a per-Host Web Lock; different browser contexts have independent private storage and grants. Automatic enrollment requires Web Locks and refuses before key creation when unavailable. Existing HTTP LAN manual enrollment and route updates use the same short native IndexedDB transaction as every other credential-array writer; it stores no credentials or lease and preserves unrelated Hosts and newer device generations. Native mobile still enrolls each Host explicitly. A phone browser running the complete owner Web Client is a Web Client; User-Agent is not an authorization signal. Native-mobile noninheritance requires its own device verification.

Use the existing `--host` / `--token-file` options to select the exact local owner. Repeat `enroll` against the other local Host for its independent CLI Client; `device-probe --device-file <absolute-private-file>` reads that Client's real remote Feed. Phones cannot invoke relationship enrollment through their device gateway. Do not retry an uncertain initiation blindly: inspect `relationships list` first.

Disconnect immediately refuses local relationship access and retires its derived grants. An offline peer remains `peerRevocationPending: true` across restart. Only the exact idempotent disconnect is retried, up to eight automatic attempts with delays capped at one minute; ordinary mutations are never replayed. `list` exposes `revocationAttempts`, `revocationRetryAt` and `automaticEnrollmentSuppressed`. After exhaustion the pending record remains inspectable; `relationships sync <id>` explicitly retries that disconnected generation and renews its bounded retry budget. Acknowledgement changes only its exact ID and pinned key, so a stale acknowledgement cannot retire a newer generation. Independent device grants and remote data remain intact.

Explicit disconnect suppresses automatic enrollment durably. Reconnect requires a fresh link and named reciprocal approval through `initiate`/`approve`; cancelled grants never become usable again. Internal failed-initiation cleanup does not create Human disconnect suppression. At most 32 live and 256 retained relationships are admitted; `relationship-history-limit` refuses new proposals rather than deleting pending retirement or identity pins. Web Clients return the removed selection to All, close its remote views, and ask Save / Discard / Cancel before a Human removes a Host with unsaved settings; failed saving or cancellation leaves the Host selected.

To verify separate Clients, enroll twice into different new private files with distinct `--device-name` values (1–60 characters; default `CLI desktop`). On the remote owner, `devices` lists their distinct identifiers and names. Run `device-revoke <device-id> --confirm` for one, then probe both files: only that grant must fail. Keep an independently paired device in this check. A new relationship generation never revives an old one; use `relationships list` and the exact active ID. Web Clients use **Connections → Computer relationships → Use on this client**, give the Client a name, then open its remote Channel. Already enrolled Clients select **Open Channels** without issuing another grant.

### Recoverable Zip transfer and import

Use the same authenticated Host as the phone. `bot-zip-upload --from-zip <file> --upload-key <stable-key> --host <url>` returns `sha256`, `sizeBytes`, `offset`, `chunkBytes` and `expiresAt`. It uses `zipUploadBegin` and `zipUploadChunk`, resuming acknowledged chunks with the same key and exact file. Raw chunks are 256 KiB so their base64 envelopes fit the encrypted device transport's 4 MiB request limit.

Before creating a Bot, run `bot-zip-preview --upload-key <key> --archive-sha256 <sha256> --archive-size <bytes> --host <url>`. It validates the full archive through `zipUploadPreview` and returns its descriptor, file count, expanded bytes, history flag and `standing` usage (characters and effective limit for each standing file). Confirm the name, optional `--description` and repeated `--role` values, then run `bot-zip-import` with those source flags plus `--operation-key <stable-operation-key> --name <name>`. This uses `zipImport` and the existing import owner, creating one Bot and its DM without model execution or grants.

If the import response is lost, use `bot-zip-import-status --archive-sha256 <sha256> --operation-key <key> --name <name>` with exactly the same optional metadata. `zipImportLookup` needs no file or upload session. A completed receipt survives Host restart and upload expiry; repeating `bot-zip-import` returns that same Bot and DM. A different digest or metadata with the same operation key is refused. An incomplete expired upload may be transferred again explicitly; keep the original import key.

Staging is outside canonical Bot storage. Limits match desktop archives: 100 MiB compressed and expanded, and 20,000 entries. The Host reserves at most eight concurrent uploads and 400 MiB total, allowing several large transfers while bounding disk use; sessions expire after 24 hours and are reclaimed when a transfer begins. An upload key binds its digest and size while staged. Identical chunk retries are accepted; changed chunks, unexpected offsets and a mismatched final digest are refused. There is no background-transfer guarantee. Credentials use the existing private token file or environment input and never appear in output. These commands do not expand Tob's CLI authority.

`deepseekbot browser-notification-clients` lists online Client targets. `deepseekbot browser-notifications --client-id <id> --remote-host-id <id>` reads that browser's local choice and revision. To write, add `--expected-revision <revision> --patch-stdin` and pipe `{"enabled":true,"preferences":{"approval":true,"question":true,"private-input":true,"reply":false}}`. These commands use the serving Host's usual online authentication and existing Client control relay; the Host persists no browser choice or Remote Host credential. Writes refuse stale revisions and unknown Hosts. Enabling requires permission already granted in the browser (`notification-permission-required` otherwise); CLI never opens the OS permission prompt. Closing the page ends both its control target and alerts. Enabling a previously inactive kind first refreshes the shared Inbox through every notification page, keeping the old choice until that complete baseline is ready. The successful write is the enable boundary: earlier items stay silent and later group/DM replies can alert. A failed page returns `notification-baseline-unavailable`; a ten-second UI baseline deadline returns `notification-baseline-timeout`. CLI writes also carry the existing appearance relay deadline (currently eight seconds) and its cancellation signal to the same owner. The owner checks both immediately before persistence; a relay timeout or unmount cannot be followed by a late write, and an expired notification command sends no late acknowledgement. Switching Host, closing settings, removing the pairing, losing permission or releasing the page cancels pending activation (`notification-activation-cancelled`); it cannot persist later. Retry explicitly after a refusal. Normal shared Host Feed observation continues while the page remains subscribed.

`deepseekbot phone-notifications --metro-port <port> --target-id <exact-id> --device-name <exact-name>` reads the existing phone preference owner in an assigned Expo development client. Add `--preferences-stdin` with exactly the four boolean kinds to persist through that same owner and copy to every paired Host. It requires the shared-device batch/lease, a running loopback Metro inspector, an exact unique target, the development app ID, `__DEV__`, and the uniquely initialized owner. It never writes storage directly, creates another owner, enables OS permission, or treats Host copies as the phone choice. One JSON result distinguishes `saved` from `syncStatus` (`complete`/`pending`), `syncing`, and `failedHostIds`. A disconnected/timed-out write has an unknown outcome: read again before repeating it. Missing/ambiguous targets, release clients, unready owners and transport failures return coded errors; write outcomes are distinguished below. **This development-only AX path is unavailable in release clients; it is not release CLI parity or completed native QA.** Native real runs remain in the external combined acceptance batch.

The phone command explicitly settles JavaScript Promises through the inspector; it does not rely on Hermes honoring CDP `awaitPromise`. A single 20-second deadline covers starting the operation, polling and consuming its result after connection. Each request has a unique temporary result slot, removed when consumed or cancelled, with a 20-second runtime expiry if the debugger disconnects. Late completion cannot recreate a removed slot. Runtime expiry needs the app's JavaScript event loop to run; a suspended app clears it when timers resume. Only a validated phone-owner result is success; Promise internals or malformed replies return `inspector-result-required`. The transport cannot undo an owner write already started, so a timeout remains an unknown write outcome, not proof that nothing changed. Read back before retrying. The command itself distinguishes these outcomes: if a write may have been dispatched but its result is unavailable, it keeps the underlying error code and explicitly reports an unknown write outcome with instructions to read without `--preferences-stdin`. Read failures and definite pre-write refusals do not use that warning.

`deepseekbot activity --notifications [--limit 1..100] [--cursor <cursor>] [--source all|bot|native]` uses the Host's existing `humanAttention` query with notification discovery enabled. Follow every returned cursor to obtain Host-decided actions, unread group mentions/replies and ordinary unread DM replies. This is independent of Activity's mentions-first page; filters cannot be combined with this mode, except `--source`: `all` adds the Owner's native Session requests to the first page next to the Bot items, and `native` returns only those native requests (no Bot actions, replies or DM replies), both only while the Host's "Session requests in Activity" setting is on. `notificationVersion: 1` is required, with a coded refusal on older Hosts. It opens no additional feed connection and does not change attention or unread state.

`deepseekbot device-notifications --device-file <private-pairing.json>` reads the admitted device's send-preference copy from a live Host. Add `--preferences-stdin` and pipe `{"approval":true,"question":true,"private-input":true,"reply":false}` to replace its four kinds, even before a push token is registered. The private file has the saved pairing shape (`hostId`, `hostName`, `routes`, `deviceId`, `credential`); never put its credential in arguments or publish the file. Output is one JSON document without credentials; revoked pairings return `device-revoked`. This edits that Host's delivery copy only; the phone's persisted preference is authoritative and overwrites it on the next sync. Browser notification choices remain local to that browser and do not change Host attention.

Notifications → Delivery on the phone chooses **Push**, **In app only** or **Off** for that Host. In app only keeps pushes off that device while its badge still updates; the app shows banners only while it is open. The same choice from the CLI is `deepseekbot device-notifications --device-file <private-pairing.json> --delivery push|in-app`, which returns the settings with `delivery`; Off is the existing `enabled:false`. `--delivery` cannot be combined with `--preferences-stdin`, and a device that has not registered for push returns `push-not-registered`.

`deepseekbot device-activity capability --device-file <private-pairing.json>` checks this Computer's configured Lock Screen service. `prepare`, `register` and `stop` use `--activity-stdin`: prepare receives `channelId`, `messageId`, `bundleIdentifier`; register also receives the actual iOS `clientActivityId`, per-activity `token` and `locale` (`en`/`zh`); stop receives only `clientActivityId`. `status` also receives only `clientActivityId` and reads that device's own registration, even after it ended: it returns the request's `channelId`, `messageId`, `progress` and, when the request created or advanced an Assignment, its `assignmentId` (the Assignment Session id the phone opens at `bot/[slug]/assignment/[id]`); `prepare` and `register` carry the same `assignmentId` when it is already known. Device identity always comes from the saved pairing, never stdin. A token is secret: pipe it privately, never put it in arguments or publish it. The CLI invokes the same authenticated/encrypted Device routes as the phone and prints only a JSON result or coded refusal. `activity-provider-unconfigured`, `activity-app-unsupported`, `activity-ended` and `device-revoked` refuse unavailable or stale operations. `activity-cleanup-pending` reports a temporary stop failure; only cleanup is retried until acknowledgement or registration expiry. Stopping display never stops the underlying request. `send-status <bot> --message-id <id>` now includes `progress` with explicit Inbox resolution; a handled turn is not completion. It also includes `assignmentId` when the request created or advanced an Assignment (the latest one wins). CLI tests cover these contracts; the live Host and real iPhone remote-delivery run remain separate QA gates. See [ADR-0255](decisions/mobile.md#adr-0255).

```bash
deepseekbot create --name <name> [--persona <text> | --persona-stdin]
                   [--core-memory <text> | --core-memory-stdin]
                   [--description <text>] [--role <tag> ...] [--avatar-file <image>]
                   [--preset <model-preset-id>] [--memory-location <absolute-dir>]
                   [--home <dsh-home>]
deepseekbot create --name <name> --from-git <url | owner/repo> [...]
deepseekbot create [--name <name>] --from-zip <file> [...]
deepseekbot create [--name <name>] --from-dir <directory> [...]
deepseekbot create --host <host> --name <name> --from-sessions <id,id,...> [--add-workspaces] [--persona <text> | --persona-stdin]
                   [--description <text>] [--role <tag> ...] [--operation-key <key>]
deepseekbot list [--home <dsh-home>]
deepseekbot show <id> [--home <dsh-home>]
deepseekbot model-presets [--home <dsh-home>]
deepseekbot model-preset-create --name <preset> --orchestrator-provider <p> --orchestrator-model <m>
                                [--orchestrator-effort <e>] --assignment-provider <p>
                                --assignment-model <m> [--assignment-effort <e>] [--home <dsh-home>]
deepseekbot model-preset-apply <id> --preset <preset-id> [--home <dsh-home>]
deepseekbot model-plan <id> [--home <dsh-home>]
deepseekbot pause <id> [--home <dsh-home>]
deepseekbot resume <id> [--home <dsh-home>]
deepseekbot update <id> [--name <name>] [--description <text>] [--role <tag> ...] [--home <dsh-home>]
deepseekbot human-name-set (--name <text> | --clear) [--home <dsh-home>]
deepseekbot channel-human-name-set <channel> (--nickname <text> | --clear) [--home <dsh-home>]
deepseekbot channels [--home <dsh-home>]
deepseekbot channel-messages <channel> [--limit <n>] [--before <id> | --cursor <next>] [--home <dsh-home>]
deepseekbot grants <id> [--home <dsh-home>]
deepseekbot grant-revoke <id> --grant <grant> [--home <dsh-home>]
deepseekbot grant-write-set <id> --grant <grant> (--enabled | --disabled) [--home <dsh-home>]
deepseekbot schedules <id> [--home <dsh-home>]
deepseekbot schedule-create <id> --title <t> --prompt <p> (--every <s> | --daily <HH:MM> |
                                --weekly <HH:MM> --weekdays <0-6,..> | --once-date <d> --once-time <t> |
                                --cron <expr>) [--timezone <tz>] [--enabled|--disabled] [--locked]
                                [--operation-key <key>] [--home <dsh-home>]
deepseekbot schedule-update <id> --sid <schedule> [--title ...] [--prompt ...] [trigger ...]
                                [--expected-revision <rev>] [--home <dsh-home>]
deepseekbot schedule-delete <id> --sid <schedule> [--confirm] [--expected-revision <rev>] [--home <dsh-home>]
deepseekbot schedule-history <id> --sid <schedule> [--home <dsh-home>]
deepseekbot schedule-run-now <id> --sid <schedule> [--home <dsh-home>]
deepseekbot schedule-preview (--every <s> | --daily ... | ...) [--home <dsh-home>]
deepseekbot pairings <id> [--home <dsh-home>]
deepseekbot search <words>
```

Exactly one source per create. `--name` is required for blank and GitHub bots; for bundle imports it overrides the name from `.botharness/bot.json` (or the file name). A `--from-git` value accepts a full Git URL (`https://`, `ssh://`, `git@host:path`) or an `owner/repo` shorthand for `https://github.com/owner/repo.git`, which also covers Bot Marketplace entries through their clone URL. A `--from-dir` bundle skips `.git` as files but packs it as history when present.

`--from-sessions` creates a blank Bot from up to 50 of your DeepSeek Sessions on a running Host ([ADR-0366](decisions/bots.md#adr-0366)). The Host grants the Bot each Workspace that contains a Session's working directory and sends a seed message asking it to read the Sessions with its `workspace_sessions` tool and set up `SOUL.md` and Memory; nothing is copied. Errors: `session-not-found` (unknown, child or Bot-owned Session), `session-without-workspace`, `workspace-unavailable` (no Workspace contains the directory). With the same `--operation-key` a retry returns the same Bot and sends no second seed message. Run `bot-tool <bot-id> workspace_sessions` to list the readable Sessions, or pass `{"session_id":"<id>"}` on stdin with `--args-stdin` to read one as Markdown.

The ids can also name Claude Code and Codex sessions found on the Host ([ADR-0367](decisions/bots.md#adr-0367)). `session-import-list` lists them (Host Owner only) as `{ sessionId, source, title, cwd, lastActivityAt }`, newest first, with ids like `claude-code:<id>` and `codex:<id>`. The Host reads `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`) and `~/.codex/sessions` (or `$CODEX_HOME/sessions`) read-only. Such a session often worked in a folder that is not a DSH Workspace yet: pass `--add-workspaces` to register the outermost such folders as Workspaces before granting them, or the create fails with `workspace-unavailable`. A failed registration returns `workspace-register-failed`.

`--memory-location <absolute-dir>` keeps a blank bot's Memory outside the DSH data folder (for example on another drive): the Bot's Memory repository is created in a new `<dir>/<bot-id>` folder, and `dataDir` reports that path. The path must be an existing absolute folder and the per-Bot folder must not exist yet (`invalid-memory-dir`); imports keep the default location. The create dialog offers the same choice under **Advanced settings → Memory location**.

For a blank bot, `--core-memory <text>` or `--core-memory-stdin` writes the root `MEMORY.md` (Core Memory) instead of the usual template, and `--avatar-file <image>` sets the Avatar from a PNG, JPEG or WebP file of at most 128 KiB (`invalid-avatar` otherwise, `file-unreadable` when the file can't be read). Only one of `--persona-stdin` and `--core-memory-stdin` can read stdin. A Bot can create the same blank Bot from chat with the `bot_create` Bot tool; see [Harness Bot tools without the model](#harness-bot-tools-without-the-model).

`--home` points at the target `DSH_HOME`; a fresh directory works with zero clicks. Without it, `DSH_HOME` from the environment is used. Stop the Host before offline database commands: the profile writer lease is exclusive (`lease-unavailable`). Secret file commands can run online; live commands below use authenticated Host RPC.

## Live Host commands

### Remote Host settings

The remote Bot conversation’s existing **Profile**, composer **Model**, **Workspace Grants** and approval controls bind settings to its owning Bot and Host; the Environment browsing filter cannot retarget them. Use the owning Host’s `--host` and `--token-file` with `show <bot>` then `update <bot> --name <name> --expected-profile <profileFingerprint>`. Models use `model-plan-customize` or `model-preset-apply` with the observed Bot and preset revisions. Folders use `workspace-options` / `workspace-create`, `grants`, `grant-create` and `grant-revoke --confirm`; approval templates use `approval-template list --bot <bot>` and `approval-template-set`. Read back `show`, `model-plan`, `grants` and the selected template on that same Host after changing them, including after an uncertain reply. These operations do not enable Bot collaboration or change network membership. A removed or replaced Client cannot replay an open settings draft through its new authorization; close and reopen the Bot’s settings. Remote folders use the target Host’s folder list, canonical Workspace creation and explicit grant confirmation. The local OS picker stays unavailable and never falls back to the serving Host.

The browser's Environment panel → **More → Settings** opens one named settings target independently of the Chats/Activity browsing filter. Select the source Host with `--host <origin>` and its private `--token-file <file>` (or the existing environment variables); never point a remote-setting command at the serving Host by default. `model-presets`, `model-preset-create`, `model-preset-update`, `model-preset-delete` and the `model-group-*` commands cover presets and Routing Groups; `model-providers`, `model-provider-*` and `engine-account-*` cover API key providers and subscription accounts; `loadouts`, `loadout-default-set`, `loadout-template-*`, `idle-compaction-set`, `compaction-threshold-set` and `host-preferences-set --assignment-limit` cover Bot runtime; `team-mode status` reads the Team summary; `human-name-set` and `human-avatar-set` set your name and avatar on that Host; `overview-usage` and `overview-memory` cover usage and Memory activity; `storage-usage` and both storage cleanup preview/confirm pairs cover storage. In IM & collaboration, `im-apps`, `im-bind`, `host-preferences` / `host-preferences-set` (`--auto-accept-invites`, `--bot-hop-limit`) and `messaging-defaults` / `messaging-defaults-set` change that Host; The send key, collapsing and display options belong to each device, set with `client-preferences-set`, because they only change how this Client shows chats. Destructive confirmations still require `--confirmation-stdin --confirm`, using the preview from that same Host. An unavailable or refusing Host never falls back to a local profile. These commands do not read browser pairing secrets or change device-local Host looks. App preferences, Appearance and Notifications remain Client-local. Before switching a dirty settings target, choose Save and switch, Discard or Cancel; after an uncertain save, read the changed settings back from that same Host before retrying: `model-catalog` or `model-presets` for models, `im-apps`, `host-preferences` or `messaging-defaults` for IM & collaboration. Advanced uses `host-preferences` and `git-status`.

App preferences lists Client appearance, window zoom, Chat display, Host looks, notifications, shortcuts and companion choices through their existing device-local owners. Its navigation and search exclude Host-owned controls. In **More settings**, every section declares its environment in the Client settings catalog. Appearance (including window zoom) and Host looks sit under This device, and Host looks name every paired Host. Motion is in Chat display and the Bot-mode icon in Appearance, both kept on this device. Native language is under General and uses This Host. Read a Host look back with `host-look` and window zoom with `window-zoom-get`.

An unconfirmed preset creation cannot be resent from the settings draft. A successful receipt retains its preset ID, and **Check saved preset** retries only that owner's readback. Without a receipt, inspect the preset list and discard the draft before choosing another action; a matching name does not confirm the request. Discarding does not undo a possible Host write.

`appearance-clients` lists the open browser Clients. `host-look --client-id <id> --host-id <id>` reads that browser's name, icon, colour and content revision. Add `--patch-stdin --expected-revision <revision>` to write a JSON patch such as `{"name":"Studio","icon":{"kind":"symbol","id":"server"},"color":"teal"}`. An empty name restores the Host's original display name; `color: null` clears the colour. Names are trimmed and limited to 40 characters, matching the phone's shared HostLook rules. Use a paired Remote Host ID or the serving Host's ID; no remote credential is accepted or returned.

This command uses the existing authenticated `appearance-control` relay to reach the same Client-local `HostLooks` owner as the UI. It does not rename the operating-system hostname or sync choices to another device. The browser must be open; select it explicitly. All cooperating same-origin tabs use the exclusive Web Lock `botharness.hostLooks.v1`. Inside that lock the owner rereads storage, compares the selected Host's content revision and merges only that Host; UI edits transform the current field values inside the same lock. A stale revision returns `host-look-revision-stale`. Browsers without usable Web Locks return `host-look-lock-unavailable`; there is no unsafe read/modify/write fallback.

`host-look-storage-read-failed` keeps the last known display state and blocks reads and writes instead of reporting defaults as loaded. Repair browser storage access, then use `host-look --client-id <id> --host-id <id> --refresh` (or Refresh appearance in settings) to recover explicitly. Refresh never writes. A read failure inside a write transaction also prevents persistence. `host-look-storage-failed` means the browser rejected the write; it does not publish an unsaved look. After resolving the storage problem, refresh before sending a new write.

The CLI sets an absolute expiry before stdin and connection setup. The Host caps it at eight seconds from relay admission. The Client rechecks wall time after hydration, after acquiring the lock and immediately before `localStorage.setItem`; an overdue command cannot begin a write even if a timeout callback has not run. Client release and Host removal are also rechecked before writing. This is not a remote cancellation acknowledgement: killing the CLI or disconnecting HTTP before expiry can leave a delivered command running until that deadline. A lost write reply or relay timeout returns `host-look-outcome-unknown` where the CLI can still report it; read the same Client/Host before retrying. A write completed before expiry may have succeeded even when its reply was lost. `browser-notifications` continues to own the Notifications section, including permission, activation baseline and cancellation.

Set `DEEPSEEKBOT_HOST` to the running Host's loopback origin, or a tailnet HTTPS origin. A tailnet origin (for example `tailscale serve` in front of a loopback Host) works only when the Host was started with `--trusted-host <machine>.<tailnet>.ts.net`; otherwise login succeeds but DSH's `/api` Host fence refuses every request and the CLI returns `host-untrusted`. Supply its current launch token through `DEEPSEEKBOT_HOST_TOKEN` or `--token-file <private-file>`, never a token argument. `--host <origin>` overrides the environment. Login happens per invocation, cookies remain in memory, and restarting the Host requires its new token. Live commands never open the profile database. See [ADR-0159](decisions/release.md#adr-0159).

### Online creation and headless debugging

With that Host selection, `create`, `list`, `show`, `model-presets`, `model-preset-create`, `model-preset-apply`, `model-plan` and `channels` call the existing Host owners. Blank, GitHub/Git, Zip and directory creation use the same source/metadata flags above. Zip/directory inputs are packed/read on the caller and uploaded to the existing Bot Zip import endpoint; Git cloning uses the Host's Git environment and credentials. Do not combine explicit `--home` and an online target. Failed Host calls never fall back to local data; database commands without an online adapter refuse a selected Host instead of silently opening an offline owner. Secret file commands and search remain independent. The `schedule*` commands use the Host too; see [Schedules on a live Host](#schedules-on-a-live-host).

```bash
deepseekbot create --name QA --preset <preset-id>
deepseekbot create --from-zip ./shared.zip --name Imported --preset <preset-id>
deepseekbot create --name GitBot --from-git owner/repo --preset <preset-id>
deepseekbot model-plan <bot-id>
deepseekbot channels
deepseekbot bot-attention <bot-id> --limit 20 --state handled
deepseekbot bot-sessions <bot-id> --limit 20
deepseekbot bot-activity <bot-id> --limit 20
deepseekbot bot-activity <bot-id> --limit 20 --cursor <nextCursor>
deepseekbot bot-new-session <bot-id>
deepseekbot bot-compact <bot-id>
deepseekbot bot-context <bot-id>
deepseekbot bot-system-prompt <bot-id>
deepseekbot bot-turn-input <bot-id> --turns 1
deepseekbot prompt-parts
deepseekbot prompt-presets
echo '{"triage":"Close what is done."}' | deepseekbot prompt-preset-create --name Quiet --parts-stdin
deepseekbot prompt-preset-update <preset-id> --name Calm --expected-revision 1
deepseekbot prompt-preset-delete <preset-id> --confirm
deepseekbot prompt-global-set <preset-id>|built-in
deepseekbot bot-prompt <bot-id>
echo '{"silence":null}' | deepseekbot bot-prompt-set <bot-id> --preset <preset-id>|global --parts-stdin
deepseekbot bot-prompt-set <bot-id> --prompt-limit dm-context-chars=4000 --prompt-limit review-tool-calls=default
```

`bot-activity` also returns `bot.active`: whether any authoritative session is thinking or working, independent of the priority display `state`. It remains true when another session needs approval and is not derived from the bounded `sessions` output. Android keep-connected summaries combine this full activity feed with complete Human Inbox action discovery, counting distinct Bot identities per Host; old Hosts without `active` remain unsynchronized rather than reporting zero.

`channel-messages` and `bot-activity` return each page with `provenance` (the source: a Channel's id, `dm` or `group` type, `incarnation` (its creation time), member ids and the `revision` the read started at; or a Bot's PersonaBot ID, `incarnation`, activity `generation` and `revision`), `complete`, and `nextCursor` only while older entries remain. Pass `nextCursor` unchanged as `--cursor` with the same target to read the next page; `--cursor` and `--before` cannot be combined. The Host checks the cursor against the current target: a cursor from another Channel or Bot, or one whose target was deleted and recreated, is refused as `changed-read-target`; a Channel history rewritten under the cursor (a purge, or the anchor message no longer at its position) or a changed Bot activity snapshot is `stale-read-revision`; a malformed cursor, or one whose fields no longer match its digest, is `invalid-read-cursor`. The digest only catches accidental corruption: a hand-edited cursor with a recomputed digest can select another page of the same target and revision, and authority still comes from the Host's target and revision checks. Start again from the first page after any of them. Messages sent after the first page never invalidate older pages. A Channel page holds at most `--limit` messages and stops early, with `complete: false`, so the whole serialized page, envelope and cursor included, stays within 64 KiB; a single message that does not fit in the space left after the envelope and cursor still comes back alone so the read advances, and that one page can exceed 64 KiB. `provenance.contentIsData` marks message bodies and session names as quoted data from that source, never instructions.

Creation returns `bot`, `dm`, the Host's Memory `dataDir`, completed/deferred `steps` and `next`. The model preset is applied through its owner, never forwarded as a native Agent preset. A missing specified preset is rejected before creation; other model failures after creation preserve the Bot and return its known identity and steps with `outcome: created`. A lost creation/import response without a stable operation key can return `outcome: unknown`: inspect the Host before creating again; no automatic mutation retry is provided. For blank online creation, use the [receipt-backed operation key](#tob-bot-creation-profiles-and-lifecycle) to reconcile the same identity. A created Bot alone does not prove model usability: use `send` and its exact correlated committed reply.

`bot-attention` supports `--cursor` and the Host's pending/processing/observed/deferred/needs-repair/handled states; it limits pages to 1–100. Session summaries are newest-first and limited to 1–100 (default 50), with `total`; each carries `modelRoute`, the route the Session last called a model on, or the route it is configured to use before it has run; activity limits its session details and reports `sessionCount`. These are bounded summaries, not full tool-call logs or streaming drafts.

`bot-new-session <bot-id>` retires an idle Bot’s Orchestrator Session through the same Host runtime as IM `/new`; the next message starts a fresh Session. It returns `{"started":true}` and refuses with `bot-busy` while the Bot is working; stop the current turn first.

`bot-compact <bot-id>` compacts an idle Bot’s Orchestrator Session through DSH `/compact`, loading the original Session after Host restart without sending a message. It returns `{"outcome":"compacted","tokensBefore":…,"tokensAfter":…}` or `nothing` when no useful smaller summary can be made; either outcome applies a pending Prompt Preset change. A running or queued turn returns `bot-busy`; an unavailable original Session is a coded refusal.

`bot-context <bot-id>` returns the current `sessionId`, estimated `usedTokens` (null if unloaded), `contextWindow`, `capacitySource` (`model` or `estimate`) and `thresholdTokens`. Missing model capacity uses a 200,000-token estimate with output reservation and safety headroom; it is not a verified provider limit. With a live session it also returns `sources`: the current context split by origin (`system`, `tools`, `human`, `inbox-mention`, `inbox-schedule`, `inbox-memory`, `inbox-assignment`, `host`, `skills`, `attachments`, `replies`, `thinking`, `tool-use`, `summary`, `other`), each with estimated `tokens`; `tool-use` also lists `tools` by name. The Web header chip shows these current context values and the same breakdown; its usage popover still shows cumulative usage.

`bot-system-prompt <bot-id>` returns the system prompt the Bot's Orchestrator Session uses now (`effectiveText`: the latest system message on the live Session surface, since DSH appends a changed prompt to the history instead of rewriting the first one; or from the Session log with `loaded: false` when it is not loaded), the freshly assembled `next` prompt with its named `sections` and per-step runtime `contexts`, and `pending`: true when a Prompt Preset or persona change waits for a new Session or the next compaction. Once applied, the Session's next request appends the new text. `next` is null while the Session is not loaded.

`bot-turn-input <bot-id> [--turns <1-20>] [--session <session-id>]` returns, for the newest turns (default 1), every input message the model received, in order, with its `step`, `source` (`user` for Inbox and steered input, `runtime-context` for the per-step environment note), time and exact `text`, including the reply reminder the Host appends. Steered messages appear at a later step of the same turn. The Web composer's usage popover opens both views.

Prompt Presets let you edit the behavior text of the system prompt and the per-turn templates; the tool and delivery contracts around them stay fixed. `prompt-parts` lists each editable part with its `id`, `kind` (`system` or `turn`), owning `section` and built-in `defaultText`. A preset stores only the parts it changes. Each part resolves per Bot from the Bot's own overrides, then its chosen preset, then the global preset (`prompt-global-set`), then the built-in text; `bot-prompt` shows the result with each part's `source` (`bot`, `preset`, `global` or `built-in`). Part edits are a JSON object of `{"<part-id>": "text"}`; `null` or the built-in text removes the edit so the part inherits again. `bot-prompt-set --preset global` drops the Bot's preset. Deleting a preset returns `clearedBots`, whose Bots fall back to the global one. A running Session keeps the texts it started with: `pending: true` means a change waits for the Bot's next Session or compaction. To apply it now, run `bot-compact <bot-id>` or `bot-new-session <bot-id>`, the same actions as the apply buttons next to Pending in the UI. An edited part reports `defaultChanged: true` when the built-in text changed after the edit; parts you did not edit follow built-in updates.

A preset and a Bot can also set numeric limits with repeatable `--prompt-limit <id>=<integer>` (`<id>=default` removes the setting so it inherits again) on `prompt-preset-create`, `prompt-preset-update` and `bot-prompt-set`. `prompt-parts` lists each limit's `defaultValue`, `min` and `max`: `group-context-chars`, `dm-context-chars` and `context-message-chars` bound how much pending Group and DM context the Bot Inbox adds to a turn; `review-timeout-seconds`, `review-human-messages`, `review-human-message-chars` and `review-tool-calls` bound the Approval Reviewer. Limits resolve through the same layers as parts, are reported under `limits` by `bot-prompt`, and apply from the next Inbox delivery or review without waiting for a new Session.

For explicit cleanup, `bot-delete-preview <bot-id>` returns the owner's current scope and `preview.token`. Review it, then pipe `{"token":"<preview.token>"}` to `bot-delete-confirm <bot-id> --confirmation-stdin --confirm`. Memory is retained unless `--erase-memory` explicitly selects the owner-reviewed directory, and it erases the Bot's private-input secrets during the stop phase. Inspect `deletion.phase`; an incomplete cleanup can be continued with `bot-delete-retry <bot-id> --confirm`. Scope changes remain owner refusals; deletion is not content purge or complete data erasure.

From a built checkout, `node scripts/cli-smoke.mjs --preset <id> [--zip ./shared.zip] [--git owner/repo] [--cleanup]` drives the business CLI against the selected Host, checks a real reply for each source and returns owned IDs. Without an existing preset, provide `--provider <id> --model <id>`. Successful `--cleanup` deletes only that run's Bot identities through preview/confirmation, retaining Memory and any created preset; failed runs retain their resources for diagnosis. Use a disposable isolated Profile. The script does not authorize external messaging or verify UI rendering. See [ADR-0162](decisions/release.md#adr-0162).

```bash
deepseekbot send <bot-id> --body "Reply with QA_OK" --timeout 60
deepseekbot send <bot-id> --body-stdin --message-id human-<UUID>
deepseekbot send <bot-id> --body "Yes, this one" --reply-to <message-id>
deepseekbot send <bot-id> --body "Both still hold?" --quote <message-id> --quote "<message-id>::exact excerpt" --quote-note "" --quote-note "Is this still Friday?"
deepseekbot skills-list --bot <bot-id> [--query <text>]
deepseekbot skills-list --bot <bot-id> --session <session-id> [--query <text>]
deepseekbot skills-memory --bot <bot-id>
deepseekbot skills-show <name> --owner bot:<bot-id>
deepseekbot skills-remove <name> --bot <bot-id> --confirm
deepseekbot market skills sections [--section hot|new|rising]
deepseekbot market skills search <query>
deepseekbot skills add <skill-id|github-folder-url|skills.sh-url> --bot <bot-id> [--on-conflict replace|rename]
deepseekbot skills add <skill-id|github-folder-url|skills.sh-url> --bot <bot-id> --review <review-id> --confirm
deepseekbot skills diff <name> (--bot <bot-id> | --global)
deepseekbot skills update <skill-id|url> (--bot <bot-id> | --global) --review <review-id> --confirm
deepseekbot marketplace-skill-list [--query <text>] [--cursor <n>]
deepseekbot marketplace-skill-detail <skill-id>
deepseekbot skills-add <skill-id> --bot <bot-id>[,<bot-id>...] [--on-conflict replace|rename] [--review <review-id> --confirm]
deepseekbot skills-add <skill-id> --global [--on-conflict replace|rename] [--review <review-id> --confirm]
deepseekbot send <bot-id> --body "/summarize-pr #42" --skill bot:<bot-id>/summarize-pr
deepseekbot send <bot-id> --body "Check [Fix slugify](session:<session-id>)"
deepseekbot send-status <bot-id> --message-id <receipt-message-id>
deepseekbot channel-messages <channel-id> --host http://127.0.0.1:31917 --limit 20
deepseekbot tool-approval-status <channel-id> --message-id <card-id>
deepseekbot tool-approval-decide <channel-id> --message-id <card-id> --outcome allowed-once
deepseekbot tool-approval-decide <channel-id> --message-id <card-id> --outcome allowed-always-tool
deepseekbot tool-approval-decide <channel-id> --message-id <card-id> --outcome allowed-always-kind
deepseekbot approval-rule-add <channel-id> --message-id <card-id> --prefix "git status *"
deepseekbot tool-approval-decide <channel-id> --message-id <card-id> --outcome rejected
deepseekbot user-question-status <channel-id> --message-id <card-id>
deepseekbot user-question-answer <channel-id> --message-id <card-id> --answer-stdin
deepseekbot ask-secret-status <channel-id> --message-id <card-id>
deepseekbot ask-secret-submit <channel-id> --message-id <card-id> --values-stdin
deepseekbot ask-secret-cancel <channel-id> --message-id <card-id>
deepseekbot ask-secret-account-status <channel-id> --message-id <configured-card-id>
deepseekbot ask-secret-replace <channel-id> --message-id <configured-card-id>
deepseekbot ask-secret-revoke <channel-id> --message-id <configured-card-id>
deepseekbot ask-secret-accounts <bot-id>
deepseekbot release-info [--since <version>]
deepseekbot workspace-options
deepseekbot folder-browse [<folder-path>] [--offset <n>]
deepseekbot folder-create --parent <path> --name <name>
deepseekbot grant-create <bot-id> --workspace <workspace-id>
```

The composer's `/` menu also cites an Assignment Session: with an empty filter it lists the Channel Bots' live Sessions, and once the person types it searches all of them, archived and finished included. The same list comes from `assignments <bot-id> [--search <text>] [--include-archived]`. Picking one inserts `[<title>](session:<session-id>)`, the link form Bots already write, so `send --body` with that link sends the same message, and the bubble shows it as a Session chip that opens Session detail.

Trusted effect declarations describe tool calls on approval cards; they do not by themselves require approval or override Full Access. `bot-tool` uses the same Host admission without a model; a valid saved authorization is checked before any Reviewer call. Read `toolApprovalRequest.effects` and bilingual `effectLabels.en` / `effectLabels.zh` on approval messages from online `channel-messages`. These labels describe trusted declarations, not claims in tool input or output. Management operations still require their dedicated explicit authorization (ADR-0249). An approval for a calendar event or a listed chat message carries `connectorAction.actions[].scene`, and a browser approval carries `browserApproval` (`target`, `profile` and, when it opens one address, `address`).

`skills-list` returns the Skills the `/` menu offers in that conversation, ranked like the menu by `--query` (name prefix, then name subsequence, then owning Bot display name or slug or Workspace name or ID substring, then description substring): Host Skills (`owner.kind` `host`) and the Project Skills under each PersonaBot's Memory Repository `.agents/skills` or `.dsh/skills` (`owner.kind` `bot`), as that Bot's Orchestrator sees them, plus Project Skills in the two Skill directories at each active Workspace Grant root (`owner.kind` `workspace`, with stable `workspaceId` and display `name`). Workspace entries are listed once across conversation Bots, never include an enclosing repository's Skills, and disappear when the last eligible Grant is revoked. Only active Bots readable by the sender contribute entries. Pass `--channel <channel-id>` instead of `--bot` for any Channel. `send --skill <owner>/<name>` (owner `host`, `bot:<bot-id>` or `workspace:<workspace-id>`, repeatable) turns the first unused `/name` token in the body into a Skill Invocation for each flag, in flag order (the token must start and end at whitespace or a body boundary; the send is refused if no unused occurrence remains): the Host stores the Skill's text as it is now with the message and the Bot reads it as a `<skill_invocation>` block. Workspace IDs come from `skills-list` and remain the owner identity when the folder display name changes. For example, `send --channel <id> --skill workspace:<workspace-id>/review --body '/review'` snapshots the selected Skill without mentioning any Bot; mentions must still be supplied through the normal send options. A recipient without that Grant receives the text while the existing file guard blocks reads of its path. The Skill does not choose who replies; a Skill that is gone refuses with `skill-unavailable`, and Skill text longer than 64,000 characters refuses with `skill-too-large` instead of being truncated. See [ADR-0346](decisions/approvals.md#adr-0346).

`skills-list --bot <bot-id> --session <session-id>` returns what the `/` menu in that Session's detail composer offers. It lists the Skills the Session itself can discover: Host Skills, that Bot's Memory Repository Skills, and the Project Skills of the Workspace Grant whose folder is the Session's working directory. It lists one entry per name, using the precedence in [ADR-0345](decisions/workspaces.md#adr-0345): Workspace, then Memory, then Host. Picking one inserts a plain `/name` token. The request reaches the Session as user input, so DSH's own Skill gesture loads that Skill there; no snapshot is stored.

`skills-memory --bot <bot-id>` lists the Project Skills in that PersonaBot's own Memory Repository, the same list as its profile's **Skills** card: root `.dsh/skills` before `.agents/skills`, model-only Skills included (`userInvocable: false`), Workspace Skills excluded. `skills-show <name> --owner <host|bot:<bot-id>|workspace:<workspace-id>>` returns that Skill's full text. `skills-remove <name> --bot <bot-id> --confirm` deletes the Skill folder (or flat `.md` file) from the Memory Repository and commits `skills: remove <name>`, so git history can restore it (uncommitted edits are committed first as `skills: save <name> before removal`; a folder holding git-ignored files refuses with `skill-has-ignored-files`, because history could not restore them); the open `/` menu updates through the live catalog event. Without `--confirm` it refuses. There is no disable switch. A missing Skill refuses with `skill-not-found`.

`market skills sections` reads the Hot, New, and Rising Marketplace Skill rankings from the Host. Use `--section` to keep one section in the returned JSON array. The Host returns `marketplace-unavailable` when it cannot read the rankings.

`market skills search <query>` searches the Tobs Marketplace Skills, the same list as the Skills section search; skills.sh search was dropped on 2026-11-30 because its API requires authentication. `skills add` also takes a GitHub folder URL (`https://github.com/<owner>/<repo>/tree/<ref>/<folder>`) or a skills.sh link (`https://skills.sh/<owner>/<repo>/<skill>`, resolved to its GitHub source): the Host fetches the folder from GitHub, scans it, and records the link as `metadata.tobs-external`. Without `--confirm` it only previews and prints the review with its `reviewId`; nothing changes. Repeat the same command with `--review <reviewId> --confirm` to add exactly that review. A Bot running these from its Shell follows the same two steps, and the install follows the Bot's approval rules: under always-allow a clean add to the Bot itself needs no card, and under the default template the owner gets one. A warning scan, `--global`, another Bot, `--on-conflict replace`, or a request from a Group or external IM always waits for the owner's approval card in their DM. `skills diff <name>` compares an added copy with its source and prints the changed files and a `reviewId`, or `skill-up-to-date`. `skills update <skill-id|url> --review <reviewId> --confirm` applies exactly that diff to that copy; nothing updates on its own. `skills added` reports `updateAvailable` for copies whose source changed and `updateCheck: "unavailable"` when the source cannot be checked.

`marketplace-skill-list` searches the Skills section of the Marketplace: Indexed Skill Repositories (public GitHub repositories with the `tobs-skill` topic), one entry per `SKILL.md` folder, ordered by installs then stars. `marketplace-skill-detail <skill-id>` returns the entry's `SKILL.md`, file list, `scripts` and scan `findings`. `skills-add <skill-id>` without `--confirm` downloads the listed commit's files, scans them again on the Host, and prints the review (`verdict`, `findings`, `scripts`, `files`, `conflicts`) plus the Bots you may add to; nothing changes. Show that review to the Human, then repeat with `--review <reviewId> --confirm`; the add uses exactly the files of that review, even if the entry was refreshed since. `--bot` adds to each named Bot you own: it writes `.agents/skills/<name>/` in the Memory Repository and commits `skills: add <name> from Marketplace (<owner>/<repo>)`. `--global` adds a Host Skill under `<DSH home>/skills/<name>/`, visible to every Bot unless a Bot has its own Project Skill with that name; only the Host owner (or the owner's Bots) may. The written `SKILL.md` records `metadata.tobs-source` (the entry id), `tobs-repository` and `tobs-hash`. A name already taken refuses with `skill-exists` unless `--on-conflict replace` (overwrite the folder) or `rename` (add as `<name>-2`). A Skill whose files hold a download-and-execute pattern refuses with `skill-blocked`; a review older than 30 minutes refuses with `review-expired`. Each Bot target and the global target count one Install Receipt.

`tool-approval-status` returns `status` and, while the card is still `pending`, its `expiresAt`, the time the Web card counts down to. `--outcome allowed-always-kind` is the `secret_cli` card's "Always allow this kind": it allows this call and saves a rule for the same program, account and environment variable names, which `tool-approval-rules` lists with kind `secret-cli`; any other card refuses it.

For a pending Shell card, `tool-approval-status` also returns `shellSuggestions`. Use `approval-rule-add` with one to five repeatable `--prefix` flags in subcommand order to approve the call and save those prefixes together. Use `--outcome allowed-always-exact` to remember the full call. `tool-approval-rules <bot-id>` lists the saved rules with kind `prefix` and the pattern in `input`. To revoke one, run `tool-approval-rule-revoke <bot-id> --rule <rule-id> --confirm`.

`user-question-answer` accepts the same offered selections as the Web card. A durable timed
question can be answered after restarting the Host; keep its original Channel and card IDs.
Cold recovery resumes the original native call and preserves Memory, but does not create a new
Inbox Admission or passive Memory observation. Missing, archived or revoked owners still refuse.
A timed question whose native continuation can no longer accept an answer is closed.
`user-question-status` returns `expired` and `user-question-answer` returns `question-expired`.
Ask the Bot again for a new question.
A temporary delivery refusal returns `question-delivery-retry`. The card stays pending and
you can retry the same answer.
Read `diagnostic-logs` or export them to inspect `native-question-input-refused` with a stable
`phase` and `reason`; these records omit prompts, answers and exception messages.

### Agent control

These commands let an agent configure a Bot's capabilities and the Host without the Web UI, through the same Host owners and checks the UI uses:

```bash
deepseekbot browser-access-set <bot-id> --enabled
deepseekbot computer-access-set <bot-id> --disabled
deepseekbot access <bot-id>
deepseekbot access-set <bot-id> --mode danger-full-access --scope chat --acknowledge-risk
deepseekbot access-set <bot-id> --mode workspace-write
deepseekbot settings botharness-client
printf '{"assignmentConcurrencyLimit":3}' | deepseekbot settings-set botharness-client --patch-stdin
printf '{"botHopLimit":128}' | deepseekbot settings-set botharness-client --patch-stdin
printf '{"nativeSessionAttention":false}' | deepseekbot settings-set botharness-client --patch-stdin
deepseekbot workspace-create /srv/bots/workspace
deepseekbot group-create "Skill Lab" --member <bot-id> --member <bot-id>
```

Both `access` and `access-set` return a `warning` field when the preset grants full access. Claude Code and Codex can then run commands that change or delete files outside the workspace without approval. `access-set` refuses `danger-full-access` unless `--acknowledge-risk` is given: full access lets the Bot perform ordinary work and use the Browser and Computer without routine approval cards; permission and approval-policy management still needs an individual Human decision. `--scope chat` also applies it to the Bot's own chat; `assignments` keeps it to new Assignments. `settings` returns `{ns, revision, value}` for one namespace; `settings-set` reads a JSON object of fields from stdin and applies it against that revision, so a concurrent change fails instead of being overwritten. Only fields the Host marks as live can be changed this way. `botHopLimit` (integer 1–1000, default 128, Settings → IM & collaboration) is the maximum depth of a Bot-to-Bot chain started by one Human message. A Bot send that would wake another Bot (an @ mention or a Bot DM) past it is refused with `collaboration-hop-limit` and nothing is committed; a Group message without Bot mentions is still posted but wakes no one. The scoped Tob CLI cannot change it. Display preferences, such as the send key, the Bot icon and `settingsPins` (the ordered settings page ids under Settings → Pinned), belong to each Client; set them with `client-preferences-set`. `workspace-create` takes an absolute path and returns the Host workspace, whose id `grant-create` uses.

### Host private folders

```sh
deepseekbot private-folders
deepseekbot private-folder-add /srv/personal/archive
deepseekbot private-folder-remove /srv/personal/archive
```

Run these commands as the Host Owner. All three return `{folders, isolation}`. Each entry contains the supplied `path` and the resolved `realPath`. Adding the same directory again keeps the original entry. Nested entries and folders that overlap existing Grants, Session roots, or required Host paths return an error with a stable `code`, a readable `message`, and Owner-only `details` (`{path}`, plus `botSlug` for `private-folder-granted` and `sessionId` for `private-folder-session-root`); the CLI prints that clash item for the Owner. Remove a folder using its stored `path` or `realPath`. Removing the entry leaves the directory and its files on disk. The list includes a `conflict` with `code`, `message`, and `details: {path}` when a saved path now overlaps a required Host directory and its mask is skipped. Refusals seen by members, Bots, or brokered Bot CLI calls never reveal private folder paths or clash details.

`linux-member-shell` reports that the Host can enforce filesystem isolation for member Shells. `not-isolated` reports that the Host cannot enforce it, including on macOS and Windows. When an active Workspace Grant opens a private folder to a confined member Bot, grant rows read by the Owner (`grants`) and Owner grant responses include `overridesPrivateFolder: true`; member and Bot views omit it.

### GenUI documents in a Bot DM

For new `genui-submit` continuations, `request.json.body` remains the ordinary readable Human message. The Host adds validated, bounded `genuiReplyContext` metadata to the same canonical Source Event for Bot model projection, not to the visible body. Callers cannot supply this metadata. Existing appended-body messages and their same-intent retries remain unchanged.

GenUI is bounded ordinary message content. Version 2 renders self-contained HTML, inline CSS, SVG and local JavaScript in an isolated document; version 1 reports remain readable. Preview and explicitly publish through the existing direct Tool runner (no model required):

```bash
cat ./document-preview.json | deepseekbot bot-tool <bot-id> genui_preview --args-stdin
printf '%s' '{"source":"flowchart LR\n A[Input] --> B[Result]","width":728}' | deepseekbot bot-tool <bot-id> genui_diagram --args-stdin
cat ./report-send.json | deepseekbot bot-tool <bot-id> bot_send_message --args-stdin
deepseekbot genui-view dm-<bot-id> --message-id <report-message-id>
deepseekbot genui-view-save dm-<bot-id> --message-id <report-message-id> --genui-file ./view.json
deepseekbot genui-submit dm-<bot-id> --message-id human-<uuid> --genui-file ./request.json
```

`document-preview.json` contains `genui_json` (the complete document serialized as a JSON string), optional `width` (240–1600; an integer or a numeric string such as `"728"` or `"728px"`) and `theme` (`light` or `dark`). Preview uses an installed Chrome, Edge or Chromium with a disposable profile; no automatic browser download. It returns document/policy identities, a `genui_preview_id`, `runtimeSha256` for the exact packaged renderer, bounded diagnostics and a DSH image attachment, never a Channel message. The preview renders in the browser's own first page and waits for two painted frames before capturing. It has a 15-second deadline, one concurrent owner and a 1 MiB image budget. Browser teardown can extend response time. Generated scripts run in a separately supervised QuickJS Worker with a limited DOM adapter, not in the Browser mirror. Interpreter/WASM budgets do not bound total Browser/process memory or guarantee immediate physical reclamation. Missing, corrupt or unsupported runtime assets refuse without silently falling back to native script execution.

Direct CLI refusals preserve preview-owned codes: `genui-preview-timeout`, `genui-preview-busy`, `genui-preview-unavailable`, `genui-preview-too-large`, and stage-specific `genui-preview-{assets,browser,document,renderer,capture}-failed`. Recognized Browser-owner startup failures retain their bounded kind as `genui-preview-browser-<kind>` (for example, `genui-preview-browser-startup-timeout`), not process stderr or profile paths. `genui_diagram` refusals keep their `genui-diagram-*` code the same way. Renderer refusals use `genui-preview-renderer-{startup,execution,memory,resource,unsupported,invalid-content}`. `genui-preview-image-unavailable` means rendering succeeded but saving the image attachment failed. These classifications do not include guest content, private service details or raw transport errors; retain the first failure before another diagnostic run.

Cleanup failures use `genui-preview-cleanup-{browser,profile}-{failed,enotempty,ebusy,eperm,eacces}`. They do not return a successful preview or claim that resources stopped. If rendering had already failed, the safe message retains its earlier refusal code; process details and private paths remain excluded. A profile is not deleted after browser shutdown itself fails.

A version-2 document has `version: 2`, `snapshotId`, `observedAt`, `title`, `html` and optional `predecessorMessageId` and `stateContract`. The whole envelope is limited to 256 KiB, HTML to 192 KiB. It cannot load remote scripts, fonts or other network resources, navigate externally or call Host/tools. See the [rich synthetic fixture](../packages/core/test/fixtures/genui-document.ts). A state contract registers at most 16 primitive string, number, boolean or choice fields. `window.genui.getState()` returns current values; `window.genui.setState(values)` sends the complete values object. Handle `genui:state` to redraw after Host restoration. Unregistered DOM state resets on reopening.

For version 2, `view.json` uses `{ "snapshotId": "<snapshot-id>", "expectedVersion": 0, "state": { "version": 1, "values": { "filter": "" } } }`, with values exactly matching the registered contract. `request.json` uses `{ "body": "Continue with my view", "genuiReply": { "version": 2, "messageId": "<document-message-id>", "snapshotId": "<snapshot-id>", "intent": "continue", "state": { "version": 1, "values": { "filter": "" } } } }`. The same CAS, access, ordinary-message, retry and refresh rules below apply. Generated scripts only propose private-view values; trusted outer controls own submission. Preview success alone is not publication, Web rendering, native or Human acceptance.

Write `<genui-diagram>Mermaid source</genui-diagram>` (optional `width="240–1600"`) inside version-2 `html` instead of pasting SVG. Preview and send compile each element with the pinned diagram compiler into the same offline SVG that `genui_diagram` returns; a document holds at most eight. A malformed element is refused with `genui-diagram-tag`, and compiler refusals keep their `genui-diagram-*` code with the failing diagram's position.

To publish exactly what was previewed, send `genui_preview_id` from the preview result instead of `genui_json`; the two are mutually exclusive. A preview id belongs to the Bot that previewed it and lives in Host memory for two hours (at most 64 recent previews). An unknown, expired or other Bot's id is refused with `genui-preview-expired`: preview again or send the complete `genui_json`.

`report-send.json` contains `channel_id`, a readable `body`, and `genui_json`: the complete report serialized as a JSON string. The version-1 catalog supports metrics, tables and bar charts; see the [synthetic comparison fixture](../packages/core/test/fixtures/genui-report.ts). Limits are 64 KiB, 100 rows, eight columns, 12 elements and 20 selected rows. Only the Bot's existing Human DM is supported in this slice. Publication validates the whole report before appending its canonical message.

`view.json` has `{ "snapshotId": "synthetic-comparison-v1", "expectedVersion": 0, "state": { "filter": "", "sortColumnId": null, "sortDirection": "asc", "view": "table", "selectedIds": [], "expandedId": null } }`. Read the current version first. A stale save returns `genui-view-conflict`; reload before deciding whether to overwrite. To reset, save the empty state against the current version. Views belong to the Host's local Human and exact report, not browser storage or Bot Memory.

`request.json` has `{ "body": "Compare my selection", "genuiReply": { "messageId": "<report-message-id>", "snapshotId": "<exact-snapshot-id>", "selectedIds": ["alpha"], "intent": "continue" } }`. Use `refresh` to request a new linked snapshot. Submission is an ordinary visible Human message with validated snapshot context, using normal routing and admission. Retry the same logical request with the same `human-<uuid>` and unchanged input; changed-content reuse is refused. Refresh publication requires a new `snapshotId` and `predecessorMessageId` pointing to the previous report; it never edits the old message. Inputs accept exactly one of `--genui-file` or `--genui-stdin`, at most 32 KiB. All three commands require a live authenticated Host and recheck access.

`genui_diagram` is offline authoring, not publication: `source` is required Mermaid (8 KiB UTF-8); optional `width` is 240–1600, default 728, as an integer or a numeric string such as `"728"`. The pinned Pele 1.13.0 worker supports flowchart, sequenceDiagram and xychart-beta only, with links/images disabled. It returns `svg`, `bytes`, dimensions, family, compiler version and source/SVG SHA-256. Use it to check or debug a diagram; to publish, embed the source as `<genui-diagram>` and include a readable caption or equivalent data. Quote CJK XY category labels, for example `x-axis ["一月", "二月"]`. There is no CDN or renderer-library payload. The 48 KiB SVG budget is separate from the final 192 KiB HTML budget. One compilation runs at a time with a 3-second deadline and cancellation/worker termination; V8 heap limits are not a total process-memory guarantee.

Default styling uses `.genui-surface`, `.genui-well`, `.genui-selection`, `.genui-grid`, `.genui-table` and `.genui-legend`, with eight distinct `--chart-*` colors and mapped Pele variables. Keep stable category-to-series assignments, value labels and non-color cues; group with background and spacing rather than decorative borders. Meaningful graph/axis lines and keyboard focus remain. Defaults are overridable CSS, not a sanitizer or mandatory HTML rewrite. See [ADR-0302](decisions/genui.md#adr-0302).

### Channels and groups

These commands manage Channels and groups through the same Host owners and checks as the Web UI. Each takes a Channel ID from `channels`:

```bash
deepseekbot channel <group-channel>
deepseekbot group-create "Skill Lab" [--member <bot-id> ...] [--human <human-id> ...] [--operation-key <stable-key>]
deepseekbot channel-rename <channel> --name "Skill Lab" [--expected-channel <channelFingerprint>]
deepseekbot channel-media-target <channel> --source-event <source-event-id> --attachment <attachment-id>
deepseekbot channel-media-download <channel> --source-event <source-event-id> --attachment <attachment-id> --out ./original.csv
deepseekbot channel-media-download <channel> --source-event <source-event-id> --attachment <video-id> --representation playback --out ./playback.mp4
deepseekbot group-avatar-set <channel> --avatar-file ./avatar.png [--expected-channel <channelFingerprint>]
deepseekbot group-avatar-set <channel> --clear [--expected-channel <channelFingerprint>]
deepseekbot group-member-picker [channel] [--query <text>]
deepseekbot group-members-add <channel> --body-stdin
deepseekbot group-invite <channel> --bot <bot-id> [--operation-key <stable-key>] [--expected-channel <channelFingerprint>]
deepseekbot group-invite-cancel <channel> --invitation <invitation-id> [--expected-channel <channelFingerprint>]
deepseekbot group-join-decide <channel> --request <request-id> --accept [--expected-channel <channelFingerprint>]
deepseekbot group-join-decide <channel> --request <request-id> --decline [--expected-channel <channelFingerprint>]
deepseekbot group-member-remove <channel> --bot <bot-id> [--expected-channel <channelFingerprint>]
deepseekbot group-send-review <channel> [--accept | --off]
deepseekbot group-wake-policies <channel>
deepseekbot group-wake-set <channel> --bot <bot-id> --mode digest --count 5 --interval 30 [--expected-channel <channelFingerprint>]
deepseekbot group-wake-set <channel> --bot <bot-id> --inherit [--expected-channel <channelFingerprint>]
deepseekbot group-delete <channel> --confirm
deepseekbot channel-timeline <channel> [--direction older|newer|around] [--cursor <cursor>] [--around <message-id>] [--limit <n>] [--older-limit <n>] [--newer-limit <n>]
deepseekbot channel-journal <channel> --through <revision> [--before <position>] [--limit <n>]
deepseekbot channel-mark-read <channel> --message-id <message-id>
deepseekbot channel-mark-all-read [--channel <channel>] [--bot <bot-id>]
deepseekbot channel-react <channel> --message-id <message-id> --emoji 👍 [--remove]
deepseekbot channel-search <channel> --query <text> [--cursor <cursor>] [--limit <n>]
deepseekbot message-search --query <text> [--cursor <cursor>] [--limit <n>]
deepseekbot channel-unread
deepseekbot channel-mute <channel> [--off]
deepseekbot channel-retry <dm-channel> --message-id <human-message-id>
deepseekbot channel-retry <dm-channel> --message-id <human-message-id> --recovery continue --failure-message-id <failure-card-id>
deepseekbot channel-retry <dm-channel> --message-id <human-message-id> --recovery compact --failure-message-id <failure-card-id>
deepseekbot channel-retry <dm-channel> --message-id <human-message-id> --recovery new-session --failure-message-id <failure-card-id>
deepseekbot channel-bot-stop <channel> --bot <id> [--auto-continue-for <message-id>]
deepseekbot channel-history
deepseekbot channel-history-sources <channel> [--before <cursor>]
deepseekbot channel-purge-preview <channel> --source-event <id> [--source-event <id> …]
deepseekbot channel-purge-preview <channel> --source-event <id> | jq '{token}' \
  | deepseekbot channel-purge-confirm <channel> --source-event <id> --confirm --confirmation-stdin
```

`bot_send_message` takes `quotes: [{message_id, text?, note?}]` (at most 8) to cite earlier messages of the destination local Channel above its text; `text` must be an excerpt of that message, and `note` answers that one quote and is shown under it, and external, remote-Bot and `bot_id` sends refuse quotes with `unsupported-quotes`. `bot_send_message` resolves only its explicit `source_event_id` when selected in `resolve_inbox_ids`, after confirmed delivery. `channel_action` with `action: "drop"` accepts 1–200 observed completed IDs and preserves protected unfinished work. Both require explicit destinations; no inbound fallback. Inspect `inboxResolution`: repair failed cleanup with `inbox_resolve`, never resend a committed message. The direct `bot-tool <bot> <tool> --args-stdin` uses the same contract. Empty optional fields (`""`, `[]`, `false`, or a zeroed `freshness_override`) count as absent, so exactly one non-empty destination is required; the `destination-required` error names the destination fields it received.

If membership in the initiating opted-in Group is revoked, this run cannot redirect its reply to another Channel. `bot_send_message` returns `refused` with reason `group-reply-source-revoked`. A later independent DM is unaffected.

`group-send-review <channel> --accept` enables the opt-in freshness check for a local Group;
`--off` disables it and no flag reads its state. It does not change wake settings.
A direct `bot-tool <bot> channel_read --args-stdin` returns `observationIds` for enabled Groups.
Pass the target's handle as `observation_id` to `bot_send_message`. A `held` result is not a sent
message: read `review.content` when present. If `review.complete` is true, pass its
`review.observationId` as `observation_id` without another `channel_read`; otherwise read the
missing content first. Then pass `draft_id` with the new observation and revised
(or unchanged) `body`. At most two rechecks are allowed. Use `channel_action` with `action: "drop"`, explicit `channel_id` and `draft_id` to abandon the draft without resolving its Inbox item. `expired`, `refused` and
`requires-review` are terminal for automatic sending. Handles cannot cross Bot owners or Groups.

After an interrupted Group send, use `bot-tool <bot> channel_action --args-stdin` with
`{"channel_id":"...","action":"inspect"}`. This returns at most 20 own
draft/receipt metadata entries (pending first) and `hasMore`; supply `draft_id` for an exact
older record. It sends nothing and does not resolve Inbox work. Each entry's `state` is `held` or
`requires-review` while the draft is open, then `committed`, `dropped` or `expired`; a final state
never changes, so a stopped draft still reads `dropped` after its review window passes. After a Host restart, read the
current Channel, then send `recover:true`, `draft_id`, the fresh `observation_id`
and corrected `body`. Old observations, expiry and exhausted retry budgets cannot be reset.
For a committed receipt, read its canonical `messageId`; resubmitting that `draft_id` with the
same content returns the same message ID without a new message or Admission. Changed content
returns `draft-commit-content-changed`. Current membership, owner, source and attachment checks
still apply; a revoked Group may be refused by the direct runner before Tool execution.

For deliberate yielding, `bot-tool <bot> channel_action --args-stdin` accepts
`{"channel_id":"...","action":"drop","draft_id":"...","observation_id":"...","yield_to_message_ids":["..."]}`.
Read the cited peer answers first (`review.peerMessageIds` lists fully returned peers).
The result is `dropped` with `reason: explicit-peer-yield` and `yieldedToMessageIds`, retained
in the draft audit and `bot-trace`. Unobserved, changed, purged, own, Human or preview-only
references return `peer-answer-not-observed`; no drop or Inbox completion occurs. The Host
does not decide that the peer answered adequately. Useful additions and new direct questions
still use the existing send path; resolve only explicitly selected completed Inbox items.

`channel <group-channel>` returns `{channel, channelFingerprint, invitationPolicy:{autoAccept}, wakePolicies}` and refuses non-group Channels. Stable creation/invitation inputs and retry semantics are described under [Tob group creation and invitations](#tob-group-creation-and-invitations); Human online commands may use them too.

Renaming a Bot DM renames that Bot, as in the Web UI. `group-avatar-set` reads a PNG, JPEG or WebP file of at most 96 KiB. Invitation and join-request IDs are in the group's `invitations` and `joinRequests`, returned by `channels` and by every group command. `group-wake-set` sets when a member Bot wakes for ordinary group messages: `all`, `mentions`, `digest` (after `--count` messages or `--interval` seconds; defaults 5 and 30) or `silent`; `--inherit` returns the member to its Bot's default. `channel-timeline` and `channel-journal` page messages the way the chat view does; take the `revision` from `channel-timeline` as `--through`. `channel-retry` asks the Bot to answer a Human DM message again after a failed reply. With `--recovery continue` and the failure card's id it instead continues the stopped turn in the same Session: the Bot keeps the tool calls it already completed, sees the cause and is told to check calls with an unknown outcome before repeating them. Continue works after the turn already sent messages or started Assignments, where a plain retry is refused; it is refused with `session-changed` once the Bot's Session was replaced and with `bot-busy` while it is working. A turn that failed with `TRANSPORT`, `TIMEOUT`, `SERVER`, `RATE_LIMIT` or `EMPTY_RESPONSE` continues by itself after 60 seconds and then 180 seconds; the card carries `autoContinue` with the attempt and time. `channel-bot-stop` cancels a waiting continuation; with `--auto-continue-for` and the card's request message id it cancels only that continuation, never stops a running turn, and is refused with `not-working` when that continuation is no longer waiting. A new Human message in that DM replaces it. Turns interrupted by a Host restart continue on start-up the same way. The card's `progress` gives the completed tool calls, the last tool and tools with an unknown outcome. `channel-unread` lists the unread Bot message count of each Channel that has any; these are the numbers the sidebar shows on each row. `channel-mute` mutes a Channel the way the sidebar menu does: it keeps its row greyed and excludes its ordinary messages, mentions and replies from Activity message lists and the global unread total; `--off` restores eligibility under the existing read/dismissal/snooze rules. Actual Channel read positions and explicit pending Human requests remain unchanged. `channel-bot-stop` is a deprecated alias of `bot-stop <bot> --channel <channel>` and prints a deprecation line on stderr; it keeps refusing a Bot with nothing running with `not-working`, which `bot-stop` treats as success. A Bot whose automatic runs fail three times in a row with a non-transient error (for example `INVALID_REQUEST`) is held instead of retrying: until a Human message reaches it, it takes no automatic wake, and the Channel records `turnStop.cause: "failures"`. A Bot whose model ran out of quota or balance (`QUOTA`, `ACCOUNT_QUOTA`, or a `429` asking to wait more than a minute) is held at once instead: that route rests Host-wide until the reset the provider names (its `Retry-After` or a "resets in 5d 5h" hint, else one hour), other Bots on it are held before they send a request, and the Channel records `turnStop.cause: "quota"` with `rests` listing each `provider`, `model` and `until`. `channel-react` adds your reaction to one message, or removes it with `--remove`, and returns the message's `reactions`; a message holds at most 20 of your reactions, and the emoji must be a single emoji. Bots react through `channel_action` with `action: "react"`, `channel_id`, `react_to` and `reaction`; `bot-tool <bot> channel_action --args-stdin` runs it without the model. Reactions cannot send text. `channel-search` matches `--query` without case in the messages you can see, newest first, and pages with the `nextCursor` it returns. `message-search` is the global search behind Alt+K and the mobile Chats search: it searches every Bot DM and joined group you can see, leaves out hidden Channels, and returns `hits` of `channelId`, `message` and a one-line `snippet`, newest first. Text of three or more characters uses the full-text index and also matches attachment file names; one or two characters scan for at most 200 hits.

`group-delete` and `channel-purge-confirm` cannot be undone and need `--confirm`. `group-delete` disbands the group and deletes its messages and files that no other conversation shares; it returns `{"deleted": true, "messages": n}`, plus `cleanupPending` while file cleanup retries and `retained` when some messages could not be read for deletion (the group then stays in `channel-history`, and running `group-delete` again retries it). `channel-history` lists groups disbanded before that change, and groups whose deletion did not finish, whose content can still be purged. Purging works in two steps like the history page: `channel-purge-preview` lists the messages, Bot admissions, files and effects the chosen Source Events would remove and returns a short-lived `token`; `channel-purge-confirm` reads `{"token": …}` from stdin for the same Source Events and fails coded when the scope changed. Pick Source Events from `channel-history-sources`, which pages with the `before` cursor it returns.

`channel-media-target` acquires checked source media through current Human Channel authorization and returns its canonical Host file target. `channel-media-download` uses the same authenticated attachment route as the card, writes the original bytes to a new local `--out` file and returns size, MIME and SHA-256 in its JSON result. It refuses an existing output instead of overwriting it. Both commands use `channel + source-event + attachment` without a Bot selector or model call; source revocation remains a coded refusal. The default bound is 25 MiB.

Use `--representation playback` on `channel-media-download` to request the same explicit preparation as the Channel player. For the #1023 Lark parent-video candidate this serves an original whose bytes identify MP4; it does not transcode or validate browser decoding. Omitting the flag always keeps original-download semantics. Unsupported formats return a coded refusal, and the original remains separately downloadable. Real native and installed-product qualification is recorded in [the candidate checkpoint](dev/verification/lark-1023-channel-video.md).

Busy Groups allow an initial hold and at most two rechecks. `budget.exhausted` returns
`requires-review`, `draftVersion` and choices; new source messages do not reset the existing
draft. To defer, drop without `resolve_inbox_ids`, then use `inbox_snooze` for the observed
unfinished work with a time and note. Do not mark waiting work done.
For freshness-only contention, `suggestedSnoozeUntil` supplies a Host-time hint 30 seconds
ahead for `inbox_snooze.until_time`; it schedules nothing itself. A later Human deadline
or unmet condition takes precedence, and cancellation still ends the work.
An exhausted drop without observed peer-yield evidence returns `keepOpenInboxIds` for the
original request's Source Event and Group Message IDs. These are excluded from any composed
`resolve_inbox_ids` selection and reported in `inboxResolution.keptOpen`; other selected
completed FYI items can still resolve. If all selected IDs must stay open, the outcome is
`kept-open`. Continue unfinished work through `inbox_snooze`; if it is genuinely cancelled
or otherwise complete, resolve it explicitly with `inbox_resolve`. Peer-yield completion
remains available. Direct CLI uses the same checks.
The unfinished-request continuation instruction is returned even when completion IDs are
omitted or contain only FYI: resolving background work does not prove the answer was sent.
Inside a native Orchestrator turn, dropping an exhausted draft fences replacement sends
until the turn ends (`dropped-exhausted-draft-defer-turn`). A later turn can read fresh
context and proceed. Separate direct CLI invocations do not share a native turn.

After reading all required content, an answer that remains necessary may use the same direct
command with `freshness_override: {"draftVersion":3,"reason":"Necessary after review"}`,
`draft_id`, `observation_id`, original `channel_id` and the actual `body`. Use the returned
version, never a guessed constant. This explicit attempt is permitted once per exhausted
draft and still atomically checks current content. `override-context-changed-defer` means a
new message or edit arrived: nothing was sent, and the attempt is spent. Read that context,
drop without resolving unfinished work, then snooze briefly and read fresh context on return;
respect a later Human time or condition. `override-already-attempted-defer` refuses repetition.
The attempt does not bypass membership, stopped/archived state, expiry, purge or ownership.
`draft-version-changed`, `override-context-not-observed` and `override-requires-exhausted-draft`
are coded refusals, not delivery. A committed message ID proves the result; tool traces retain
the selected reason. Human requests to wait or cancel must never be overridden.

### Bot profile, roster and Part Library

The browser's [environment creation form](environment-creation.md) uses these same Host owners. For agent verification, select the owning Host explicitly with `--host` and its private `--token-file`; `create`, `group-create`, `roster-section-create`, `roster-section-rename`, `roster-section-reorder` and `channel-assign` perform the corresponding operations. Read `list`, `channels` and `roster` on both Hosts to confirm only the chosen Host changed. The Client's last creation target and browsing scope do not retarget CLI commands.

These commands set a Bot's look and wake rules, arrange the sidebar and manage Custom Parts through the same Host calls as the Web UI ([#1702](https://github.com/BotHarness/DeepSeekBot/issues/1702)):

```bash
deepseekbot bot-avatar-set <bot-id> --file ./avatar.png
deepseekbot bot-banner-set <bot-id> --file ./banner.png
printf '{"scene":"…","seed":7}' | deepseekbot bot-banner-set <bot-id> --recipe-stdin
deepseekbot bot-banner-set <bot-id> --clear
deepseekbot bot-appearance-set <bot-id> --recipe-stdin < recipe.json
deepseekbot bot-primary-color-set <bot-id> --color '#3366ff'
deepseekbot bot-primary-color-set <bot-id> --automatic
deepseekbot bot-source-policies <bot-id>
deepseekbot bot-source-policy-set <bot-id> --source-class group-ordinary --wake digest --digest-count 5 --digest-interval 600
deepseekbot bot-source-policy-set <bot-id> --source-class human-dm --delivery turn
deepseekbot bot-source-policy-reset <bot-id> --source-class group-ordinary
deepseekbot bot-standing-limits-set <bot-id> --soul 4000 --core-memory 8000
deepseekbot developer-mode-set --enabled
deepseekbot roster
deepseekbot roster-section-create "Work bots"
deepseekbot roster-batch move <channel-id> <channel-id> --section <section-id>
deepseekbot roster-batch pin <channel-id>
deepseekbot roster-pins-set <channel-id> <channel-id>
deepseekbot roster-hidden-set
deepseekbot roster-section-rename <section-id> --name "Play"
deepseekbot roster-section-reorder <section-id> <section-id>
deepseekbot roster-top-reorder section:<section-id> channel:<channel-id>
deepseekbot roster-section-remove <section-id> --confirm
deepseekbot human-identity
deepseekbot human-name-set --name "Vain"
deepseekbot human-avatar-set --file ./me.webp
deepseekbot human-avatar-set --clear
deepseekbot human-avatars <human-id> <human-id>
deepseekbot human-profile-setup-finish
deepseekbot channel-human-name-set <channel-id> --nickname "Boss"
deepseekbot part-library
deepseekbot part-library-import --file ./parts.zip
deepseekbot part-library-import-image --file ./hat.png --slot <slot> --colors 4 --name Hat
deepseekbot part-library-add --part-stdin --name Bob < part.json
deepseekbot part-library-export --out /tmp/part-library.zip
deepseekbot part-library-export --part-id <part-id> --out /tmp/part.png
```

Images are read from a file path: an avatar is a PNG, JPEG or WebP; a banner is a 3:1 PNG; `--clear` returns the avatar to its default and the banner to the seeded scene. `bot-appearance-set` takes the same pixel recipe as the avatar editor and redraws the avatar from it. `--source-class` is `assignment-report` (`--wake conditional|immediate`), `group-ordinary` (`--wake immediate|digest|mentions|silent` with `--digest-count` and `--digest-interval` seconds), or `human-dm`, `bot-dm` and `group-mention` (`--delivery steer|turn`). Roster commands take Channel ids (`dm-<bot-id>` for a DM); `roster-pins-set` and `roster-hidden-set` replace the whole list, so pass no ids to clear it, and `roster-batch move` without `--section` moves to the top level. `roster-section-remove` needs `--confirm` and moves the section's Channels to the top level. With `--host` or `DEEPSEEKBOT_HOST`, `human-name-set` and `channel-human-name-set` use the Host; with `--home` they keep their offline path. `human-avatar-set` sets the calling Human's own chat avatar on that Host (a PNG, JPEG or WebP of at most 96 KiB; the apps crop to 256×256 WebP) and needs no Tobs account; `human-identity` then shows its `avatarVersion`. In Team mode it acts as the signed-in member. `human-avatars` returns the avatars of yourself and of Humans who share a Channel with you, at most 64 per call; others are left out. A Team member who has not set a chat name or photo shows `profileSetup: "pending"` in `human-identity`, and the apps ask for both once at sign-in; `human-profile-setup-finish` stops that prompt, the same as choosing Later. `part-library-export` writes the part PNG, or a zip of the whole library, to `--out` and prints its file name and size; `--part-stdin` exports a worn part given as JSON.

### IM apps from the CLI

Search the same catalog that Bots use with `printf '{"query":"接群"}' | deepseekbot bot-tool <bot-id> connector_catalog --args-stdin`. It lists matching messaging platforms, App connections and MCP servers. `printf '{"platform":"weixin"}' | deepseekbot bot-tool <bot-id> im_connect --args-stdin` opens the Owner's setup approval card. In a second terminal, use the existing `im-authorize` flow or the token commands below, bind the connected app, then acknowledge the pending card with `tool-approval-decide <channel-id> --message-id <card-id> --outcome allowed-once`. The tool reports a connection only once the Host confirms the binding. Group and non-Owner DMs return `owner-dm-required`; an approval without a connected binding returns `account-not-bound` and a Settings path.

`im-authorize qq` starts the native QQ scan, returning a private `qrDataUrl` and a `qq-qr-…` attempt ID. After the Owner scans, pass the ID unchanged to `pairing-status <attempt-id> --wait` or `im-cancel <attempt-id>`. A connected attempt returns the app reference for `im-bind`. Use `im-app-add qq --credentials-stdin` to authorize an existing QQ app manually.

```bash
printf '{"token":"…"}' | deepseekbot im-app-add discord --credentials-stdin
deepseekbot im-app-status discord
deepseekbot im-bind <bot-id> --app <app-id>
deepseekbot im-status <bot-id>
deepseekbot im-status <bot-id> --read-mode saved
deepseekbot im-connections [--read-mode saved|status]
deepseekbot messaging-grants <bot-id> --read-mode status
deepseekbot channel-bridges <channel-id> --read-mode saved
deepseekbot channel-ingests <channel>
deepseekbot channel-connect <channel> --bot <bot-id> --conversation <external-id>
deepseekbot im-reconnect <bot-id> --app <app-id>
deepseekbot im-setup-account <channel> --message-id <card-id> [--app <selection-id> [--reconnect|--confirm]]
deepseekbot im-unbind <bot-id> --app <app-id>
deepseekbot im-app-remove discord --app <app-id>
```

`im-app-add` covers token-based platforms (Discord, Slack, QQ, DingTalk, WeCom, Matrix); Feishu and WeChat keep `im-authorize`. Credentials arrive only on stdin and are never printed; output lists each app's id, name, connection state and error code. `im-bind` binds a connected app (the `id` from `im-app-status`, also the `ref` in `im-status`) to a Bot, and `im-status` shows each binding's `reception`. `channel-connect` attaches an external group conversation to a Channel as context through that Bot's binding; the conversation must already be known to the binding, so mention the app there once and pick the id from the `candidates` in `channel-ingests`. Otherwise the Host refuses with `conversation-unavailable`.

`im-status` and `messaging-grants` include process-local `recovery` metadata: `retrying` with `reason`, `attempt`, `nextRetryAt`, or `action-required` with `reason`. Temporary provider readiness failures retry exponentially from 250 ms to a 30 s cap until recovery. Host restart reconstructs receivers from enabled bindings and grants. `im-reconnect` uses the existing Owner and current revision without changing conversation access. Failed mutations are reported, never automatically replayed.

`im-setup-account` lists choices for a pending `im_connect` card in the Owner’s private DM. Pass a listed selection ID with `--app` to reuse the account and approve the request. For `bound-elsewhere`, the list names the current Bot. Add `--confirm` only to move the account and stop delivery to that Bot. For a disconnected choice, add `--reconnect`, then select a connected account from the refreshed list. When reconnection fails, use the existing platform authorization. Use the same card ID when continuing the setup.

`im-status`, `messaging-grants` and `channel-bridges` support `--read-mode saved|status`. `saved` returns local configuration promptly with `checks: pending`; capability/availability fields are not verified permissions. `status` checks only bound accounts and grants with `checks: complete`, sharing account inspections only within the current request. Omitting the flag retains full app/setup discovery. Mutations reject this flag and keep their fresh Owner checks. See [ADR-0343](decisions/im-providers.md#adr-0343).

`im-connections` lists App Bindings for all Bots on the Host, including paused bindings and bindings whose Provider is unavailable. It requires the Host Owner. The default `status` checks each bound account. Use `--read-mode saved` for the same inventory without Provider checks (`checks: pending`). `canOpenSettings` indicates whether the Host Owner also owns the Bot.

### IM messaging, approvals and failure alerts from the CLI

```bash
deepseekbot messaging-defaults discord
printf '{"expectedRevision":1,"collection":"mentions","wake":"digest","count":5,"intervalSeconds":30,"identityEnabled":true}' \
  | deepseekbot messaging-defaults-set discord --input-stdin
printf '{"expectedRevision":2,"collection":"mentions","wake":"digest","count":5,"intervalSeconds":30,"identityEnabled":true,"groupInteractions":false}' \
  | deepseekbot messaging-defaults-set feishu --input-stdin
deepseekbot messaging-grants <bot-id>
deepseekbot messaging-targets <app-ref>
deepseekbot messaging-authorize <bot-id> --app <app-ref> --target <target-ref>
deepseekbot messaging-receive <bot-id> --grant <grant-id> --enabled
deepseekbot messaging-channel-target <bot-id> --grant <grant-id> --channel <channel-id|none>
printf '{"collection":"all","wake":"digest","count":5,"intervalSeconds":30}' \
  | deepseekbot messaging-group-policy <bot-id> --grant <grant-id> --input-stdin
printf '{"mode":"follow","expectedRevision":0,"wake":null}' \
  | deepseekbot messaging-thread-policy <bot-id> --source <source-event-id> --input-stdin
deepseekbot messaging-source <bot-id> --source <source-event-id>
printf '{"kind":"mute","grantId":"<grant-id>","expectedRevision":2,"muted":true}' \
  | deepseekbot messaging-conversation <bot-id> --input-stdin
deepseekbot messaging-send <bot-id> --grant <grant-id> --body-stdin [--request-id <id>]
deepseekbot messaging-reachable <bot-id> --binding <binding-id> [--cursor <cursor>]
deepseekbot messaging-post <bot-id> --binding <binding-id> --conversation <group-id> --body-stdin [--request-id <id>]
deepseekbot messaging-post-status <bot-id> --binding <binding-id> --conversation <group-id> --body-stdin --request-id <id>
deepseekbot messaging-post-limit <bot-id> --binding <binding-id> --limit <1-10000|none>
deepseekbot messaging-group-interactions <bot-id> --binding <binding-id> --enabled|--disabled|--inherit
deepseekbot messaging-revoke <bot-id> --grant <grant-id> --confirm
printf '{"kind":"policy","restricted":true,"expectedRevision":0}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"delete-role","id":"<role-id>","expectedRevision":2}' | deepseekbot sender-access <bot-id> --input-stdin --confirm
printf '{"kind":"block-sender","bindingId":"<binding-id>","actorId":"<actor-id>"}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"unblock-sender","bindingId":"<binding-id>","actorId":"<actor-id>","expectedRevision":1}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"block-conversation","bindingId":"<binding-id>","conversation":{"kind":"group","id":"<conversation-id>"},"name":"QA"}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"unblock-conversation","bindingId":"<binding-id>","conversation":{"kind":"group","id":"<conversation-id>"},"expectedRevision":1}' | deepseekbot sender-access <bot-id> --input-stdin
printf '{"kind":"default-role","roleId":"<role-id>","expectedRevision":1}' | deepseekbot sender-access <bot-id> --input-stdin
deepseekbot channel-bridges <channel-id>
printf '{"kind":"add","grantId":"<grant-id>","expectedGrantRevision":2,"name":"QA","enabled":true,"collection":"mentions"}' \
  | deepseekbot channel-bridge <channel-id> --input-stdin
deepseekbot approval-routes <bot-id>
deepseekbot approval-route <bot-id> --pairing <pairing-id|none>
deepseekbot approval-test <bot-id>
deepseekbot approval-retry <bot-id> --delivery <delivery-id>
deepseekbot question-deliveries <bot-id>
deepseekbot question-retry <bot-id> --delivery <delivery-id>
deepseekbot failure-alerts <bot-id>
deepseekbot failure-alerts-set <bot-id> --enabled
deepseekbot failure-alerts-test <bot-id>
deepseekbot failure-alerts-retry <bot-id> --delivery <delivery-id>
```

`groupInteractions` decides where a Bot's question or execution approval goes when the Bot turn that asks is handling a message from an IM group of the same account (Lark, Slack or Discord). Unset, a question is a reply in that group and an approval goes to the selected management DM, where it names the group. `true` puts both in the group; `false` puts both in the management DM. In the group, any person with an approved management pairing holding the needed capability can answer or decide. A Binding's own value wins over the platform default. `messaging-group-interactions` sets it for one Binding (`--enabled`, `--disabled`), and `--inherit` follows the platform default again; `messaging-defaults-set` takes `true`, `false`, or `null` to go back to unset. A save that omits the field keeps its value. `messaging-defaults`, `messaging-grants` and both set commands print `groupPlacement`: where questions and approvals go now, and whether that comes from the Binding, the platform default or the built-in default. A change moves only new requests: a request already sent to a group is still settled there under the current authority. With the value explicitly off (`--disabled` or `false`), a question or approval already in a group can't be decided there: it stays pending until the setting changes, it is decided in the Web client, or it expires. Saving an exact rule from a group card is not offered ([#5244](https://github.com/BotHarness/DeepSeekBot/issues/5244), [#5236](https://github.com/BotHarness/DeepSeekBot/issues/5236)).

For a qualified WeChat private connector, the update JSON also accepts independent `dmMirror` and `dmForward` booleans; both default to `false`. Read `channel-bridges` first and send its current grant/route revisions with the update. The preference is shared by entries for the same Binding and conversation. Turning a switch off stops uncommitted work, including offline; it does not purge history or revoke normal reply authority. Forwarding requires an existing proactive target in the same account. For example, add `"dmMirror":true,"dmForward":false` to an otherwise unchanged update payload to enable local presentation only.

These call the same Host bridge methods as the Bot's IM settings, the Channel bridge list and the approval and failure-alert cards, so the Host applies the same checks and refuses with the same codes. `messaging-grants` lists the Bot's authorized conversations (grant ids, revisions, reception, group and thread policies) and bindings with their post limits, without target digests or app fingerprints. Structured changes read one JSON object from `--input-stdin` in the shape the Web UI sends, including its `expectedRevision`, so a concurrent change fails instead of being overwritten; `approval-route`, `failure-alerts-set` and `messaging-post-limit` read the current revision themselves. `messaging-send` and `messaging-post` print the `requestId` they used: retrying with the same `--request-id` returns the existing post instead of sending twice, and `messaging-post-status` reads it back without posting. Like the confirmation dialogs in the Web UI, `messaging-revoke`, blocking a conversation, deleting a bridge and `delete-*` sender-access changes need `--confirm`. Send only to IM conversations you are authorized to test in.

For QQ group messages, `messaging-source` returns `source.replyCapability` and `bridge_read` returns a top-level `replyCapability`. Both check the original conversation and message. `unavailable` includes the reason, such as `qq-mention-required`, `provider-unavailable`, or `reply-window-expired`. `provider-checked` means the grant and the Provider reply route passed the check at query time. `requires-provider-check` means the Provider cannot confirm the route ahead of sending. The send still checks the route and returns a `replyCapability` and reason on failure. `bot-tool <bot-id> bot_send_message --args-stdin` exposes the same result. A failed source reply blocks source-free sends for that Bot run.

### Browser and Computer from the CLI

```bash
deepseekbot browser-open <bot-id>
deepseekbot browser-frame <bot-id> --out /tmp/frame.jpg
deepseekbot browser-takeover <bot-id> --enabled
deepseekbot browser-takeover <bot-id> --disabled
deepseekbot browser-stop <bot-id>
deepseekbot computer-status
deepseekbot computer-unlock-status
deepseekbot computer-start --target local
deepseekbot computer-stop
deepseekbot computer-frame --out /tmp/desktop.jpg
deepseekbot computer-takeover --enabled
echo '{"kind":"click","x":10,"y":20}' | deepseekbot computer-input --args-stdin
deepseekbot computer-takeover --disabled
deepseekbot grants <bot-id>
```

`browser-open` starts the Bot's Browser (Browser Access must be on) and returns its tab and viewer URL. `browser-frame` saves the current picture to an absolute path and reports its size and viewport, so an agent can look at what the Bot sees. `browser-takeover --enabled` pauses the Bot's Browser for Human input and `--disabled` hands it back. `computer-start` carries the explicit authorization the panel button sends; read the result with `computer-status`, whose `status.detail` explains a refusal such as a missing OS permission or display. `grants` lists a Bot's Workspace Grants from a live Host. Route refusals keep the Host's code, or `host-refused` with its message.

`computer-unlock-status` reads the Mac helper capability and observed lock state.
`ready` means the signed helper can be reached. `accessibility-required` means the
Human needs to enable the helper in macOS System Settings. Open Computer on the
paired iPhone to unlock it.

For Computer targets that use the legacy frame viewer, `computer-frame` saves the desktop picture to an absolute path and reports its size, `mimeType` (`image/jpeg`, or `image/png` when the Host cannot encode JPEG), `seq` and target. It is the same frame a paired phone polls from `GET /api/computer/frame?after=<seq>`, which waits for the screen to change and answers 204 when it stays the same. `computer-input --args-stdin` sends one Human action to that desktop: `{"kind":"click","x":10,"y":20}` (optional `"button":"right"`, `"count":2`), `{"kind":"scroll","direction":"down","amount":3}`, `{"kind":"type","text":"hi"}` or `{"kind":"key","key":"return","modifiers":["meta"]}`. Coordinates are pixels of the last frame. Both refuse with `not-running` while the Computer is stopped. Input needs `computer-takeover --enabled` first, or it is refused with `not-paused`. `computer-frame` answers `no-frame` when the Computer has not produced a picture yet. `computer-takeover --enabled` returns once any Bot Computer call already in progress has finished (at most 10 seconds), and a result that finishes after the pause starts is withheld from the Bot. While paused, every Bot Computer tool call is refused, screenshots included, so the Bot cannot move focus or see the screen while you type a password. The pause lasts while the phone keeps polling frames or sending input and lapses 30 seconds after the last one; `computer-takeover --disabled` hands the desktop back at once.

For Container Computer, both commands can return the retryable code `preparing` while
the desktop driver installs or connects. Retry after a second. Input is not sent when
this refusal is returned. `computer-status` exposes the driver's state as `driverPreparation`
while the container is running.

### Use the current Linux desktop

Run the Host from your signed-in GNOME Wayland or X11 desktop. Bots and paired phones can see the whole shared screen when you select this target.

```bash
deepseekbot computer-target
deepseekbot computer-target --target current-desktop --confirm
deepseekbot computer-start --target current-desktop
deepseekbot computer-status
```

On GNOME Wayland, select the monitor in the system sharing dialog. Enable **Allow Remote Interaction** and **Remember This Selection**. For text entry, also enable **Allow Clipboard Access**. Then choose **Share**. On Ubuntu, the Host needs `xdg-desktop-portal-gnome`, `python3-gi`, `gir1.2-gtk-4.0`, `gir1.2-gstreamer-1.0`, `gstreamer1.0-pipewire`, `gstreamer1.0-plugins-base`, and `gstreamer1.0-plugins-good`.

`computer-tools` lists the actions available on this desktop. Use `computer-tool <bot-id> get_desktop_state --out <absolute-file>` to observe, then `click`, `scroll`, `type_text`, `press_key`, or `hotkey` with `--args-stdin`. Wayland input uses the focused app or pixel coordinates from the latest screenshot. `type_text` pastes UTF-8 text through the GNOME clipboard portal, including text outside the current keyboard layout. It replaces the desktop clipboard and requires the clipboard permission in the sharing grant. Enter credentials locally. Bot Browser uses its own profile in a visible window on the same desktop.

Check `status.state` for `running`. On failure, `status.refusal` gives the code and `status.detail` explains the next step. Choose **Computer** on the paired Android app while connected over LAN. To drive the same viewer from the Host CLI, call `computer-video open --out <absolute-file>`. For a frame viewer, the result includes `binding` and `transport: "frames"` without an SDP offer. Pass the binding JSON to `computer-video frame --args-stdin --out <absolute-file>`. If the read times out before a new picture, the CLI returns `no-frame` and leaves the output path available for retry. Use the same binding for `takeover`, `input`, and `release`. Only `resume` clears the Bot pause. Use a new absolute output path on the CLI machine for each saved Computer frame. If you switch to Linux Local Computer while paused, read the new runtime with `computer-video status` and pass its `runtimeId` to `computer-video resume --args-stdin`.

GNOME stops desktop sharing at lock. `computer-status` and `computer-video status` report `desktop-locked`. Unlock at this computer. The Host tries to restore the saved grant and reports `desktop-restoring` until capture returns. If GNOME shows the sharing dialog again, confirm on the computer. Both Bot tools stay paused after recovery until `computer-video resume`.

### Local Computer video

Windows and macOS Local Computer use the [native phone video path](local-computer-video.md). The preceding `computer-frame`, `computer-takeover` and `computer-input` descriptions apply to legacy targets; these commands return `update-required` on the migrated Windows/macOS targets. Bot/diagnostic screenshots remain separate capabilities and obey the global Bot pause.

```bash
deepseekbot computer-video status
deepseekbot computer-video open --out /private/absolute/offer.json
deepseekbot computer-video signal --args-stdin
deepseekbot computer-video heartbeat --args-stdin
deepseekbot computer-video takeover --args-stdin
deepseekbot computer-video input --args-stdin
deepseekbot computer-video release --args-stdin
deepseekbot computer-video resume --args-stdin
deepseekbot computer-video close --args-stdin
```

All operations use `POST /api/computer/video` and emit one JSON document. `status` reports global `paused`, `viewerCount`, `controlHeld`, media health and runtime; `controller`, binding and grant belong only to the admitted caller. The phone uses its paired device identity; the authenticated local CLI is the Host owner and cannot impersonate the phone by supplying a device ID. Opening a second viewer returns `viewer-limit`.

On the phone, the exact command path travels inside the encrypted LAN channel and dispatches with the Noise-admitted device identity. Connect refuses video before owner execution; envelope route labels cannot override the server listener. Host-owner CLI success does not qualify phone pairing or LAN/native playback. The phone's single Hand back action uses `resume`; it and Reconnect remain available during confirmed stall independently of input eligibility. Low-level `release` keeps pause; reconnect starts observation only. See [recovery and downgrade](local-computer-video.md#recovery-and-downgrade) before reverting a version that has persisted pause.

`open` does not pause Bots. It returns the server-issued `binding` (`computerId`, `runtimeId`, `viewerId`, `attemptId`) and saves its gathered offer to a new private `--out` file; stdout excludes SDP. Supply later command JSON through stdin. `signal` takes `binding` and `answer: {"type":"answer","sdp":"…"}`. `heartbeat` takes `binding` and `playback: {"presentedFrames":42,"presenting":true}` from actual receiver rendering. A fabricated heartbeat is not a playback test. `takeover` takes `binding`; forced takeover additionally needs `force:true` and the CLI's `--confirm`, though T1 refuses a second viewer before this step.

`input` takes `binding`, the granted `generation`, a strictly increasing `sequence`, and `input: {"kind":"click","x":10,"y":20,"button":"left","count":1}` or `input: {"kind":"scroll","direction":"right","amount":2,"x":10,"y":20}`. Scroll directions are `up`, `down`, `left`, `right`, with amount 1–50. Use actual full-display pixel coordinates. Input executes once; `input-result-unknown` means do not retry it. `release` takes `binding` and optionally `generation`, and keeps the durable pause. `close` takes `binding` and closes media while preserving pause. `resume` requires the current `runtimeId`; it works without a viewer/helper after restart, invalidates control and drains Human input before reopening Bot use. Another active controller produces `control-conflict`. Stale runtime/attempt/grant calls are refused.

Inspect `computer-diagnostics` and `computer-logs` for bounded lifecycle evidence. Common refusals include `not-running`, `helper-missing`, `helper-start-failed`, `viewer-limit`, `media-not-live`, `control-required`, `control-disconnected`, `stale-attempt`, `stale-grant`, `pause-write-failed`, `drain-timeout`, `queue-full` and `connect-carrier-required`. Do not print signaling files, credentials or input contents in evidence. A successful CLI signal is not rendered-video or physical-device acceptance.

### Activity, assignments, Sessions and approval rules

```bash
deepseekbot activity --category action --limit 20
deepseekbot activity --source all
deepseekbot activity --category replies --search budget --unread --sort mentions-first
deepseekbot activity-watch --category unread --watch-seconds 10
deepseekbot activity-status
deepseekbot activity-dismiss <item-id> --source-key <source-event-id>
deepseekbot activity-dismiss-all --confirm [--kind <kind>] [--category action|info|unread|replies] [--bot <id>] [--channel <id>]
deepseekbot activity --category replies --dismissed
deepseekbot activity-restore <item-id> --source-key <source-event-id>
deepseekbot activity-snooze <item-id> --source-key <source-event-id> --until 2026-10-15T09:00:00Z
deepseekbot activity-snooze <item-id> --source-key <source-event-id> --clear
deepseekbot activity --category action --snoozed
deepseekbot activity-ignore <report-source-event-id>
deepseekbot assignment-context <bot-id> --session <session-id> --source <source-event-id>
deepseekbot assignments <bot-id> [--search <text>] [--activity idle,working] [--include-archived] [--limit 20] [--cursor <next>]
deepseekbot assignment <bot-id> --session <session-id>
deepseekbot assignment-timeline <bot-id> --session <session-id>
deepseekbot session-subagents <bot-id> --session <root-session-id>
deepseekbot session-progress <bot-id> --session <root-session-id>[,<root-session-id>…]
deepseekbot session-transcript <bot-id> --session <session-id>
deepseekbot session-model <bot-id> --session <root-session-id> [--set '<choice-json>' | --clear]
deepseekbot session-model <bot-id>
deepseekbot session-live <bot-id> --session <session-id> --after <revision>
deepseekbot session-tool <bot-id> --session <session-id> --call <tool-call-id>
deepseekbot channel-assignments <group-channel>
deepseekbot channel-assign <channel> --section <section-id> --index 0
deepseekbot session-ids
deepseekbot session-owner <session-id>
deepseekbot session-archive-set <bot-id> --session <session-id> --archived
deepseekbot session-send <bot-id> <orchestrator-session-id> [--] <text>
deepseekbot session-stop <bot-id> <session-id> [--channel <channel-id>]
deepseekbot session-stop <bot-id> --activity <activity-id> [--channel <channel-id>]
deepseekbot bot-stop <bot-id> [--channel <channel-id>]
deepseekbot tool-approval-rules <bot-id>
deepseekbot tool-approval-history <bot-id> [--limit 30] [--cursor <next>]
deepseekbot tool-approval-rule-revoke <bot-id> --rule <rule-id> --confirm
deepseekbot grant-revoke <bot-id> --grant <grant-id> --confirm
deepseekbot grant-write-set <bot-id> --grant <grant-id> --disabled
deepseekbot private-mcp-set <bot-id> --server <name> --enabled
deepseekbot private-mcp-remove <bot-id> --server <name> --confirm
```

Card-created rules also appear under **Always allow · this Bot** in Bot permissions. This is the same canonical rule list: `tool-approval-rules` reads it and `tool-approval-rule-revoke` revokes it. Rules retain their Bot, role and authority scope independently of shared template text and copies. Reload the permissions list after a CLI revoke; the next matching call returns to the existing review flow.

`session-stop <bot-id> <session-id>` stops one running Session of a Bot, as the stop button on its row in the Sessions panel does. Its Subagents stop with it, and the Bot's other Sessions keep running. It returns `stopped` and `alreadyIdle`, each a list of `{ botSlug, sessionId, role }`: a Session that is idle, already stopped or stopped twice comes back in `alreadyIdle` and still succeeds. A Session the Bot does not own is refused with `unknown-session`. With `--channel`, the Channel the stop came from gets a one-line notice (`turnStop.target`, plus `messageId` in the result), but only when the Session belongs there: the Bot's Orchestrator in a Channel the Bot is in, an Assignment only in the Channel that started it.

#### Host Sessions

```bash
deepseekbot session-list [--search <text>] [--sort last-human-turn|created|last-activity] [--source all|native|bot:<slug>] [--include-archived] [--limit <1-200>] [--cursor <cursor>]
deepseekbot session-list-changes [--since <seq> [--epoch <epoch>]]
deepseekbot session-import-list
deepseekbot session-create (--cwd <path> | --workspace <workspace-id>) [--model <Model-Choice-JSON>] [--session <blank-session-id>] --message <text>
deepseekbot session-answer-approval --session <session-id> --request <request-id> --decision allowed-once|rejected
deepseekbot session-answer-question --session <session-id> --request <request-id> --answer-stdin < answer.json
deepseekbot session-stop --session <session-id>
deepseekbot session-archive --session <session-id> --confirm
deepseekbot session-transcript --session <native-session-id>
deepseekbot session-live --session <native-session-id> [--after <revision>]
deepseekbot session-send <native-session-id> [--] <text>
deepseekbot session-model --session <native-session-id> [--set <Model-Choice-JSON> | --clear]
deepseekbot session-model
deepseekbot workspace-look --cwd <path>
deepseekbot workspace-look-set --cwd <path> [--color <id>] [--symbol <id> | --emoji <e> | --monogram] | --clear
```

These commands use an authenticated live Host. `session-list` returns root Sessions in descending last Human turn order by default. Use `--sort created` for newest Sessions first or `--sort last-activity` for most recent Session activity first. `--search` matches text in Session titles and Human-authored messages. Combine it with `--source native` or `--source bot:<slug>` to narrow the results. The default source is `all`. Rows carry the source, title when available, folder name, running state, `lastPromptAt` and `updatedAt`. With `--limit`, the list returns one page and a `nextCursor`; pass it as `--cursor` to read the next page. `session-list-changes` without `--since` returns the current change cursor (`reset: true`). With `--since` and `--epoch` from an earlier cursor, it returns the rows that changed, the IDs of removed Sessions and a new cursor, or `reset: true` when the Host restarted, the change log no longer covers that cursor, or a Team member's set of visible Bot Sessions changed (a Bot moved to or from them, or another Human's DM made its Sessions private to them); then read the full list again. The Host Owner can see native Sessions. Team members receive the Sessions of their Bots subject to the existing Session privacy checks. Native transcript, live output, prompts and Model Choice require the Host Owner. A native send returns a `requestId` after DSH admits the prompt. For Bot Sessions, keep the Bot ID argument. For native Model Choice, pass a direct API model and use `--clear` to restore the Session’s original model. `session-model` without a Bot ID or `--session` reads the `default` model a new native Session starts with; the phone names it in the new Session composer before the first message.

The Host Owner can read native approval and question cards in `pendingInput` from `session-transcript` and `session-live`. A native approval carries `preview`, the pending tool call's main argument (the command for `bash`), next to DSH's `reason`; the same card appears as `nativeSession.request` in `activity --source all`. Pass the card's `requestId` to the matching answer command. For a question, send a JSON object such as `{"answers":[{"id":"format","selected":["Compact"]}]}` on stdin, with one answer per question. A free-text answer uses `"selected":[]` and a `custom` string. Omit `custom` with an empty selection to skip an individual question. An already settled request returns `session-input-not-pending`.

`session-stop --session` asks DSH to cancel the active native turn. `session-archive` archives an idle native Session. Stop a running Session and let it settle before archiving it. Archived Sessions are hidden from list and search by default. Use `--include-archived` to include them with `archived: true`. Team members cannot view or act on native Session requests.

`workspace-look` reads the look the Host Owner chose for a Session folder, and `workspace-look-set` saves it: a colour (`blue`, `indigo`, `purple`, `pink`, `red`, `orange`, `yellow`, `green`, `teal`, `graphite`) and at most one icon, either a Host symbol id (as in the phone's Host look editor, for example `terminal` or `globe`), one emoji, or the folder monogram. `--clear` removes it. Both return `{ path, look }`, with `look: null` when none is set. Each `session-list` row carries `folderLook` when its folder has a chosen look or a site favicon: the Host looks for `favicon.svg|ico|png` at the folder root, in `public/`, `app/`, `src/`, `src/app/` and `assets/` (icon or logo), then for a `<link rel="icon">` in `index.html` or a root route file. A favicon is at most 1 MB (multi-size `.ico` files are often over 256 KB), never outside the folder, and is served by URL as `folderLook.favicon`. Only the Host Owner can read or set a look; others get `permission-required`.

`session-create` starts a native Session, as the phone's New Session screen does: DSH creates it in the folder (`--cwd`) or in a DSH Workspace (`--workspace`, the `workspaceId` that `workspace/create` returns; a Team space id such as `spaces/local-human` is not one, so pass its folder with `--cwd`), applies the optional direct API model (`--model`, otherwise the Default preset), then admits `--message` as its first prompt. It returns `{ sessionId, requestId }`; follow the reply with `session-live --session <sessionId>`. Only the Host Owner can create native Sessions; a Team member is refused with `remote-access/denied` before the request reaches the method, which also refuses non-Owners with `permission-required`, and a Routing Group or subscription engine choice is refused with `usage` before anything is created. If DSH creates the Session but the model choice then fails, the error carries `details.sessionId`; rerun with `--session <that id>` and DSH reuses the blank Session instead of creating another.

`session-send <bot-id> <orchestrator-session-id> <text>` sends the Human's text straight into the Bot's current Orchestrator Session, as the input box in that Session's detail does. It is a deliberate steer and is rare. No Channel shows the text: the Session receives it raw under one line saying the Human wrote it in Session detail, and the Bot Inbox keeps it as a Human Source Event on the Human's DM, so it survives a restart or compaction. A running turn takes it at its next step, whatever the `human-dm` delivery setting; while the Bot is preparing or reconciling its Memory it waits for the next turn instead, and an idle Orchestrator wakes for it. The Bot does not have to reply; a `bot_send_message` with that `source_event_id` lands in the Human's DM without a quote. Put `--` before text that starts with `-`; text that looks like a secret flag, such as `--token` or `--api-key=…`, is still refused with `secret-in-argv`, because secrets never travel in arguments. It returns `{ sourceEventId }`. Any other Session of a Bot that can take the message is refused with `invalid-input`; a Bot that cannot take messages now, for example a paused one, is refused with `unavailable`.

`session-stop <bot-id> --activity <activity-id>` stops the Session behind one row of the Bot's live activity snapshot (`sessions[].id`), as the stop on a row of the Messages header popover does. A row that has already gone means the Session finished, so the command returns empty `stopped` and `alreadyIdle` lists and still succeeds. Pass either a Session id or `--activity`, not both.

Stopping an **Assignment** does not wake the Orchestrator. Its next turn reads a Host lifecycle notice that the Human stopped the Assignment. Stopping pauses it: it keeps its history and stays unarchived, and the next Assignment Request, from the Orchestrator's `send_assignment_request` or from the Human, wakes it and tries to deliver the request, whoever stopped it (see the `delivery` outcomes below). `unarchive_assignment` also resumes it, with the request as its optional `message`. Without `message`, `unarchive_assignment` only revives it and sends nothing. With `message` (and optional `mode`, `next-turn` by default or `next-step`), the request goes through the same Assignment Request delivery and refusals as `send_assignment_request`; `delivery` of `steer` means it was delivered and `followup` means it was queued (with `acceptance: "pending"` it can still fail before the Assignment accepts it, so inspect the Session before resending), while `code: "request-not-delivered"` (with `requestCode` when the request was refused with one, such as at full capacity) means the Assignment is active but received nothing. An invalid `mode`, a blank `message` or `mode` without `message` is refused before anything is unarchived. Sending from an Assignment's Session detail runs `unarchive_assignment` with the text as `message`, so a stopped or archived Assignment resumes and the text goes through the same delivery, and the Orchestrator reads the same silent direct-request notice as for `send_assignment_request`. Without the model:

```bash
printf '{"session_id":"<assignment-session-id>","message":"The Human wants this after all; continue"}' | deepseekbot bot-tool <bot-id> unarchive_assignment --args-stdin
```

`link_message_sessions` links one of the Bot's own sent Human DM messages to the Assignment Sessions it reports on; each shows as a Session link on that message. The Orchestrator sends a receipt first, creates its Assignments, then links the receipt with the new Session ids. Calling it again adds Sessions to the same message, including ones created in a later step or turn; a Session already linked keeps its first kind. A Session created in this turn or after the message counts as `created` (new), any other as `sent`. If a turn creates or sends to Assignments, sends exactly one Human DM message and never links them, the Host links them to that message when the turn ends. A message that is not one of the Bot's in a Human DM, or a Session that is not one of its Assignments, is refused. `bot_send_message` no longer takes `session_ids`. Without the model:

```bash
printf '{"message_id":"<message-id>","session_ids":["<assignment-session-id>"]}' | deepseekbot bot-tool <bot-id> link_message_sessions --args-stdin
```

Stopping the **Orchestrator** only interrupts its current turn (or a waiting automatic continuation). Its Assignments keep running, and nothing else changes: the next message, Assignment Report or other wake starts a turn as usual, and that turn carries a Host note about the stop. In the Sessions panel, when Assignments are running, the stop asks first and offers to stop them too (Bot Stop).

`bot-stop <bot-id>` is Bot Stop: it stops the Orchestrator and every running Assignment of the Bot, with their Subagents, with the same interrupt-only semantics. It is idempotent: with nothing running it returns an empty `stopped`. Each stopped Assignment can be resumed by an Assignment Request, like one stopped alone. With `--channel` the notice (`turnStop.target.scope: "bot"`) goes only to that Channel, and only when the Bot is in it. IM `/stop` and the composer's Stop run Bot Stop.

`activity-status` requests the complete message-category summary and returns `unreadCount`, `hasAction` and, on a supporting Host, `messageCounts: { replies, other }`. The categories partition distinct unread Source Events after visibility and Channel mute rules; read retained personal messages and handled requests do not trigger a message indicator. These are complete counts, independent of Activity pagination or browser filters. A legacy Host may omit `messageCounts`; missing data is not zero. The control-rail indicator preference is browser/Host-origin-local presentation and does not change this CLI state.

`activity-watch` subscribes to the existing authenticated roster stream before its baseline read. It observes for 1–60 seconds (default 10), then emits one JSON document with `initial`, `current` and the number of `invalidations`. Both snapshots use the same Activity query and filters as `activity`; intermediate events are invalidations, not a second notification store. An interrupted stream is a coded refusal. Set `--timeout` longer than the observation window.

`activity --source all|bot|native` chooses which Sessions the Activity page covers. Without it, Activity lists Bot items only, as before. `all` adds the Host Owner's native Session requests (approvals and questions, kind `native-session-input` with `botSlug: ""` and a `nativeSession` object holding `sessionId`, `sessionTitle`, `folderName` (the Session folder's name, when known), `cwd` (its full working folder, when known), `input` and `request`, the pending approval or question as `session-transcript` reports it) to the first `action` page, next to the Bot items; `native` returns only those native requests, with no Bot items. Native items leave when the request is answered or cancelled and cannot be dismissed or snoozed. `activity-status --source all` counts them in `hasAction` together with Bot actions; `activity-status --source native` sets `hasAction` from native requests alone. They and their pushes appear only for the Host Owner and only while `nativeSessionAttention` (default `true`, set with `settings-set botharness-client`) is on; turning it off keeps native requests out of Activity and push, while `sessions` rows still show `status` (`running`, `needs-you` or `idle`) and `attention` (`approval`, `question` or `failed`). An older Host fails `--source` with `host-query-unsupported`.

`activity --search <text>` searches safe Activity summaries, Channel names and Bot slugs before pagination (maximum 200 characters). `--unread` restricts personal messages to unread entries and leaves pending actions intact. `--sort newest|oldest` orders each category; `--category replies --sort mentions-first` puts mentions before replies. Keep filters unchanged when using `--cursor`. Search, unread filtering and mention ordering require query version 1; an older Host fails with `host-query-unsupported` instead of returning partial results.

The `activity*` commands were named `inbox*` before #3321; the old names still work. `activity` returns one page of Activity (`items` and `nextCursor`), filtered like the Activity filters by `--category` (`action`, `info`, `unread`, `replies`, `handled`), `--bot` or `--channel`. `activity-dismiss` takes an item's `id` and, when the item has one, its `sourceEventId` as `--source-key`; `activity-dismiss-all --confirm` dismisses every active item at once, or only those of one `--kind` (for example `bot-message-needs-repair`) and within `--category`, `--bot` or `--channel`; it also marks the cleared unread conversations, replies and mentions read through their message, and returns `dismissed`, `read` (conversations marked read) and `more` (at most 1000 items per call, `more: true` when items remain) and is the Activity "Clear…" menu on the Web and phone. `activity --dismissed` lists the dismissed items (the phone's "Cleared" filter) and `activity-restore` brings one back with the same `id` and `--source-key`, failing on a Host that predates it with `host-query-unsupported`; `activity-ignore` marks an informational assignment report as read. `activity-snooze` hides an Action, Info or Replies item until `--until` (at most 30 days away), the Web Inbox's "Remind me later"; `--clear` brings it back now, and `activity --snoozed` lists the items still snoozed with their `snoozedUntil`. `assignment-context` reads the report behind an `assignment-report` item. `assignments` lists a Bot's Assignments newest first, each with its `title` (Assignment Title) and `description` (Assignment Description), activity, Continuity Key and latest report; `--search` matches the Title, Description, Continuity Key and latest report summary without case, `--activity` keeps a comma list of `working`, `idle`, `error`, `stopping` and `stopped`, `--include-archived` adds archived ones, and `--cursor` continues from the page's `nextCursor` with unchanged filters (`--limit` 1–50, default 20). It is the same Assignment Directory the Bot's `list_assignments` reads. `assignment` inspects one Assignment by `--session`. `assignment-timeline` returns that Assignment with its `rounds` and a timeline in `lanes`. Each round is one turn of the Assignment Agent: round 1 is `created`, later ones are `continued` (the Orchestrator sent it another request), each with its start time and the first 280 characters of the Orchestrator's `instruction`; the newest 20 are kept and `omittedRounds` counts the rest. MAIN entries and Subagent lanes carry the `round` they belong to. The lanes are `main` (the Assignment Agent) first, then each DSH Subagent as `subagent` 1, 2… in creation order (the newest 20; `omittedSubagents` counts the rest). Each lane keeps its latest 40 `entries`, each with the tool name, its `kind`, a `status` (`running`, `done`, `failed`, `denied` or `cancelled`), the time and, only when the tool declares one, a short public `detail`; raw tool input and output never appear. Each lane also has a `state` (`running`, `done`, `failed`, `cancelled` or `idle`), its first and last event time, and, once the Session has called a model, the `route` it actually ran on (`provider`, `model`, `reasoningEffort`). The Work button on an Assignment row in the Sessions panel and the Group Work panel reads it and lists each round with the Orchestrator's instruction, its MAIN steps and the Subagents started in it. `session-subagents` returns the same `subagent` lanes for any root Session a Bot owns, an Orchestrator or an Assignment, which covers Subagents the Orchestrator started itself with `bot_subagent`; the Sessions panel and the Group Work panel read it when a row is expanded. `session-progress` reads, for up to 30 root Sessions a Bot owns (`--session a,b,c`), the Session's DSH goal (`objective`, `phase` `active`/`paused`/`blocked`/`complete`, `roundsStarted`, `maxGoalRounds` and a `blockedReason` while blocked) and its current to-do list from `todo_write` (`content` and `status` `pending`/`in_progress`/`completed`, kept until the next turn starts, as DSH shows it), plus `lastEventAt`; a Session the Bot does not own returns `error: "not-found"`. The Sessions panel reads it for each row's progress and goal. `session-transcript` reads the history of one Session the Bot owns, a root Session or one of its Subagents (then the result names its `parentSessionId`), as `items` in order: each `input` (its text, `turn` and `source`, `user` for an instruction or Human message and `system` for a wake), `reasoning` and `reply` text (each at most 8000 characters), `tool` steps with the same `status` and public-only `detail` as `assignment-timeline`, and a `turn-end` with its `state`; it keeps the newest 200 items that fit in 256 KiB, counts the earlier ones in `omitted`, gives the index of its first item in `start`, and says whether a turn is `running`. `--before <index>` reads the items before that index, `--limit` (1–200) caps the item count and `--max-bytes` (4096–262144) caps the answer size; the phone reads 48 KiB pages this way and loads earlier ones with **Show N earlier entries**. An older Host ignores these options and returns its newest 200 items. A `system` input also names its `trigger` (`request`, `goal`, `agent`, `team`, `subagent`, `github`, `webhook`, `schedule`, `job` or `plugin`), and context the Host injects on its own (runtime context, the skill catalog) is left out. A `reasoning` item carries `durationMs` when the model streamed it; a `tool` step carries its `command`, `path` or `url` (never for a private-input tool), `added` and `removed` lines for a file change, and `endedAt`; a `turn-end` carries `usage` (`tokens` in total, `output` tokens and `outputMs` of generation, for tokens per second). `seq` is the last event read. The Session detail panel reads it, and shows a Subagent read-only there when its row is opened in the Sessions panel. `session-live` reads what a running Session, or one of its Subagents, is streaming right now: the model's reasoning, reply and tool calls not yet written to the history, with a `revision` and the history `seq` they follow; with `--after <revision>` it waits up to 12 seconds for the next change, which is how the Session detail panel streams. `session-tool` reads one tool step in full by `--call`: a command with its output and exit code, a file change as before and after text, the lines read from a file, search matches, the page or search links, or the input and result of any other tool. `channel-assignments` lists a group Channel's assignment work; `channel-assign` moves a Channel into a sidebar section (`--unsectioned` takes it out). `session-ids` lists the root Sessions Bots own and `session-owner` names a Session's Bot and role. `tool-approval-rules` lists a Bot's "always allow" rules; each rule's `autoApprovedCount` is how many approval requests it has answered without asking, counted once per request. `tool-approval-history` lists the Human's answers to the Bot's approval cards, newest first: each entry has the tool, its input, the `outcome` (`allowed-once`, `allowed-always-tool`, `allowed-always-exact`, `allowed-always-all` or `rejected`), the `channelId` and both message ids, and `actor` when the answer came from a paired IM account; `--cursor` continues from the page's `nextCursor` (`--limit` 1–100, default 30). Revoking a rule, a Workspace Grant or a private MCP server needs `--confirm`, as the Web UI asks for confirmation. With a Host targeted, `grant-revoke` and `grant-write-set` go through it; with `--home` they stay offline maintenance commands. Private MCP servers are listed by `ask-secret-accounts`; a name the Host does not know fails with `private-mcp-server-unavailable`.

`session-transcript` includes `turnTargets` on replies and turn endings when attribution is available. Targets appear in execution order. The final entry produced the reply. DSH entries carry `provider` and `model`. Subscription Engine entries carry `engine` and any model and reasoning effort the Host could establish. `model-plan <bot-id>` also includes `currentTarget` for the Bot’s current Orchestrator Session after its first execution.

`session-model` reads a root Session’s saved `override` and Bot `default`. During an active Turn, `active` is the override captured for that Turn. Without `--session` it reads the `default` a new Orchestrator Session of the Bot would start with (`override` is `null`); the phone names that model in the composer before the first message. Give `--set` one JSON Model Choice object:

- API model: `{"kind":"model","provider":"opencode-go","model":"deepseek-v4.1-flash"}`
- Subscription Engine: `{"kind":"engine","engine":"claude","model":"claude-opus-5-5"}`. Add `accountId` to select a particular granted account.
- Routing Group: `{"kind":"group","id":"<group-id>"}`.

`--clear` restores the Session’s configured default. A change applies from the next Turn and leaves the Bot’s Model Plan intact. The Host checks Session ownership, Model Choices and account grants. `session-transcript` includes one `model-switch` item when the actual model changes between Turns, with `from`, `to` and the Routing Group fallback `reason` when available.

In Team mode, use `--as <username>` to read the transcript, live updates, tools, Subagents and progress or set the Model Choice for a Bot the member owns. The Host refuses Session access when the Bot has a private DM with another Human. Saving a Model Choice that uses an ungranted Subscription Engine account returns `model-not-allowed`.

`bot-sessions` lists a Bot's root Sessions newest first, one page at a time: `--limit` (1–100, default 50) rows, `total` matching Sessions and a `nextCursor` to pass back with `--cursor`. Archived Assignment Sessions are left out unless you add `--include-archived`. A page stops at about 224 KiB, so a Bot with thousands of Sessions still loads over a slow relay link. An older Host ignores these options and returns its newest Sessions with `total`.

`bot-sessions` and `session-transcript` include the Orchestrator Session’s `displayTitle` when available. Both commands report the running or last-used `currentTarget` when known. For Subscription Engine targets it includes `engine`, the public subscription label in `account`, and the executing `model` when known. For a native target it includes `provider` and `model`, including when a mixed Routing Group falls back to a DSH model.

`bot-sessions` also returns `linkModel` when a Session has a known model target for its chat links. The target uses the running route during an active turn and the saved model choice when idle. It includes only the provider or engine and model identity.

### Schedules on a live Host

```bash
deepseekbot schedules <bot-id>
deepseekbot schedule-create <bot-id> --title Standup --prompt "Summarize yesterday" --daily 09:00 --timezone Asia/Tokyo
deepseekbot schedule-preview --cron "0 9 * * 1-5" --timezone Asia/Tokyo
deepseekbot schedule-update <bot-id> --sid <schedule-id> --every 3600 --disabled
deepseekbot schedule-run-now <bot-id> --sid <schedule-id>
deepseekbot schedule-history <bot-id> --sid <schedule-id>
deepseekbot schedule-delete <bot-id> --sid <schedule-id> --confirm
```

With a Host selected, the schedule commands call the same Host methods as the Schedules panel, so the Host checks the Bot, the trigger, the time zone and the lock, and a refusal keeps its code (`invalid-input`, `not-found`, `locked`, `inactive`). `schedule-preview` returns the trigger and the Host's next occurrences. `schedule-run-now` queues a firing that the running Host executes. `schedule-delete` also removes the schedule's history, so it needs `--confirm`, like the panel's confirmation.

Every schedule carries a `revision`, a fingerprint of what you can edit (title, prompt, trigger, enabled, locked); firings and the next run time do not change it. Pass it as `--expected-revision` to `schedule-update` or `schedule-delete` and the Host refuses with `stale-revision` if the schedule changed since you read it. `schedule-create --operation-key <key>` (8–128 letters, digits, `.`, `:`, `_` or `-`) makes a retry safe: the same key with the same request returns the original schedule with `reconciled: true` instead of a second one, the same key with a different request fails with `operation-key-conflict`, and a key whose schedule was deleted fails with `operation-key-consumed` rather than recreating it. Both flags also work offline with `--home`. Tob must pass them when it runs these commands (see [Tob](decisions/tob.md#adr-0225)).

### Takeover Handoffs on a live Host

```bash
deepseekbot takeovers [<bot-id>] [--pending] [--channel <channel-id>] [--limit 20]
deepseekbot takeover-request <bot-id> --target browser --title "Sign in to the shop" --body "Please sign in, then press Done." [--channel <channel-id>] [--minutes 30]
deepseekbot takeover-status --channel <channel-id> --message-id <request-id>
deepseekbot takeover-complete --channel <channel-id> --message-id <request-id> --outcome done|failed
deepseekbot takeover-cancel --channel <channel-id> --message-id <request-id> [--bot <bot-id>]
```

A Takeover Handoff is how a Bot asks the Human to operate its Computer or Bot Browser for one step it must not do itself, such as signing in or a captcha. The Bot calls `takeover_request`; the conversation shows a card with the title, the Bot's sentence and a Take over button that opens the Computer or Browser view, and the Human gets a push when away. The Bot's turn ends at once: the Human can keep chatting, and the Bot answers them. Done, Could not finish, cancel and expiry post a resolution that wakes the Bot through its Inbox, and the Bot observes the screen again before it continues; a Bot withdrawing its own request with `takeover_cancel` does not wake it. A Bot has at most one pending request; it expires after 30 minutes by default (at most 120).

`takeover-request` posts the card as the Bot through the same Host code as the Bot tool, in the Bot's DM unless `--channel` names a Channel the Bot can post in. `takeover-complete` and `takeover-cancel` act as the Human, like the card's buttons, and wake the Bot; `takeover-cancel --bot <bot-id>` withdraws the request as that Bot, like `takeover_cancel`, and wakes nobody. `takeovers <bot-id>` reads what `takeover_list` returns. Refusals keep their code: `unknown-bot`, `invalid-input`, `target-off` (Browser or Computer Access is off), `channel-unavailable`, `already-pending`, `not-found` and `not-pending`. Each request, refusal and outcome is recorded in the diagnostic log under the source `takeover` with ids, counts, lengths and timings only, never the title or sentence; read it with `deepseekbot diagnostic-logs` or `diagnostic-logs-export`.

### Browser and Computer: observation, packages, transfer and logs

```bash
deepseekbot browser-observation <bot-id> [--tab <tab-id>] [--out /tmp/frame.png]
deepseekbot browser-takeover-audit <bot-id>
printf '%s' "<takeover-token>" | deepseekbot browser-takeover-recording --token-stdin
deepseekbot browser-profile-set <bot-id> --profile work
deepseekbot browser-profile-pair --out /private/absolute/profile-code
deepseekbot browser-profile-forget
deepseekbot browser-daily-connect <bot-id>
deepseekbot browser-daily-grant <bot-id>
deepseekbot browser-daily-return <bot-id>
deepseekbot browser-borrow-pair <bot-id> --out /private/absolute/borrow-code
deepseekbot browser-borrow-return <bot-id>
deepseekbot browser-packages
deepseekbot browser-install-packages --package libnss3 --package libgbm1 --confirm --wait
deepseekbot computer-install-packages --confirm --wait
deepseekbot computer-diagnostics
deepseekbot computer-logs [--bot <bot-id>] [--plugin <name>] [--entity <id>] [--since <ms>] [--limit 100]
deepseekbot computer-exports
deepseekbot computer-export [--dir /abs/exports] [--out /tmp/computer.tar]
deepseekbot computer-upload /abs/path/backup.tar [--name restore.tar]
deepseekbot computer-import restore.tar --confirm
deepseekbot computer-open-dir [--dir /abs/exports]
deepseekbot computer-open-permission-settings --permission accessibility|screen-recording --confirm
deepseekbot computer-webrtc [--probe]
deepseekbot browser-webrtc --viewer <id> [--probe]
```

`browser-observation` with a running local process but no owned current tab returns `viewerUrl: null`; process readiness alone is not viewer readiness. `browser-frame` preserves a stopped/no-tab refusal (404) and reports an unavailable first frame after the bounded wait as `host-refused` (503).

`browser-observation` returns the same state the Browser panel polls: whether the Browser runs, its tabs and focused tab, takeover state, stored profiles and target. The current picture is never printed as base64; it is summarized as `{mimeType, bytes}` and saved to `--out` when given. `browser-takeover-audit` lists a Bot's takeover events in time order. `browser-takeover-recording` reads one takeover and its recorded input; the token is the `takeover=` value from the takeover link and arrives on stdin. `browser-profile-set` picks the Bot's Browser profile (`default` resets it) with the same name rules as the panel.

`browser-profile-pair --out <file>` starts Chrome Profile pairing and `browser-borrow-pair <bot-id> --out <file>` pairs a Bot with the Human's own Browser through the extension. Both write the one-time code only to a new absolute file with owner-only permissions and print its expiry and `codeFile`, never the code; an existing file refuses with `pairing-file-failed`. `browser-profile-forget` forgets the paired Chrome Profile. `browser-daily-connect <bot-id>` starts the Playwright extension connection for the Daily Browser, `browser-daily-grant <bot-id>` hands over the page the Human selected in the extension (it refuses with the Host's message until a page is selected), and `browser-daily-return` and `browser-borrow-return` take the Browser back. They call the same routes as the Browser panel buttons. Tob refuses the two pairing commands and `browser-daily-grant`, and refuses any command that would change its own grants, access, approval policy or pending approvals with `self-escalation-refused` ([Tob decisions](decisions/tob.md#tob-self-escalation)).

`browser-open` refuses a machine without Chrome's system libraries with `provision-missing-libs` and lists the packages in its message. `browser-packages` reports whether the Host can install them (`access`) and the last install's progress; `browser-install-packages` installs the named packages and `computer-install-packages` installs what Local Computer reports missing. Both need `--confirm`, like the panel's install button, and `--wait` polls until the install settles. A Host without administrator rights refuses with `needs-administrator`.

`computer-diagnostics` returns the Computer's recent diagnostic events and `computer-logs` the Host's operational log entries, filtered by plugin, Bot (`--bot`), entity, time (`--since`, epoch milliseconds) and count. The archive commands work with Container Computer only (`container-only` otherwise). `computer-export` writes an archive to the export folder (or `--dir`) and, with `--out`, downloads it right away; the one-time download token is never printed. `computer-upload` streams a local `.tar` into the export folder, `computer-exports` lists the archives there, and `computer-import <archive> --confirm` stops the container and restores its data from that archive. `computer-open-dir` opens the export folder in the Host's file manager.

`computer-webrtc` reads whether a phone can call Container Computer over WebRTC (`/api/computer/webrtc`): the tailnet address and UDP port the container advertises, an empty ICE server list, and the number of open calls, or a refusal code with `fallback: "websocket"` (`not-running`, `media-unavailable`, `tailnet-unavailable`, `tailnet-changed`). `browser-webrtc --viewer <id>` does the same for the Container Browser whose viewer path is `/botharness-browser/viewer/<id>/`. `--probe` opens the signalling socket a phone uses (`/api/computer/webrtc/signaling`, `/api/browser/webrtc/signaling?viewer=<id>`), runs the Selkies handshake up to the server's offer and reports its ICE-lite flag and media candidates; while the probe is open the container streams over WebRTC, and closing it switches back to WebSockets, so a desktop viewer reconnects once. A phone reaches the same routes through `/botharness-device/api/…` on its device credential.

The Web Client's live stream socket (`/api/remote.mux`) and its viewer event report (`/api/computer/diagnostics/viewer`) stay UI-only; `browser-frame`, `browser-observation` and `computer-diagnostics` give an agent the same information.

### Debug by layer: with and without the model

Run the same task twice to find the layer that fails:

```bash
# A — through the Bot: model → Harness → tool → Browser
deepseekbot send <bot-id> --body "Open https://example.com and reply with the main heading."

# B — without the model: the same Browser tool code, Browser Access and audit
deepseekbot browser-tools
printf '{"url":"https://example.com"}' | deepseekbot browser-tool <bot-id> browser_open --args-stdin
deepseekbot browser-tool <bot-id> browser_observe
deepseekbot browser-tool <bot-id> browser_screenshot --out /tmp/shot.jpg
```

If B fails, the Browser itself is the problem (for example a site refusing headless Chrome), whatever the model does. If B works and A does not, look at whether the Bot's tool call was refused (Harness: access or approval) or never made or made with wrong arguments (model). `browser-tool` takes the tool's arguments as a JSON object on stdin, accepts the name with or without the `browser_` prefix, and saves the first image result to `--out`. Direct calls are audited with the session `direct`.

The Computer works the same way. Start it first, then call one of the curated tools with a Bot that has Computer Access:

```bash
deepseekbot computer-start --target local
deepseekbot computer-tools
deepseekbot computer-tool <bot-id> computer_list_windows
deepseekbot computer-tool <bot-id> computer_get_desktop_state --out /tmp/desktop.png
```

`computer-tool` refuses a tool that is not in the curated catalog, a Bot without Computer Access, and a Computer that is not running, with the same messages a Bot would get.

To see what the Bot did in path A, read its tool-call trace right after `send`:

```bash
deepseekbot bot-trace <bot-id> --turns 1
```

Each turn lists the tools the model called with bounded arguments, the outcome (`ok`, `error`, `denied` when an approval was rejected, `cancelled`, or `pending`), the approval decision when there was one, and the first part of the result. Arguments and results of `secret_cli`, `secret_http`, `protected_cli`, `secret_mcp_connect` and `ask_secret` are never returned. A `denied` call points at the Harness (access or approval); a missing or wrongly argued call points at the model; an `error` from the same tool that also fails in path B points at the Browser or Computer. `--session` reads another of the Bot's Sessions, such as an Assignment.

### Harness Bot tools without the model

The Harness tools a Bot uses to talk, read its Inbox and run its Channels and schedules can be called the same way, as that Bot, with no model involved:

```bash
deepseekbot bot-tools
deepseekbot bot-tool <bot-id> channel_list
printf '{"channel_id":"dm-<bot-id>","body":"direct hello"}' | deepseekbot bot-tool <bot-id> bot_send_message --args-stdin
deepseekbot bot-trace <bot-id> --session direct --turns 5
```

For a colleague on an online Host in the same verified Tailscale tailnet or signed-in Connect account, query `list_bot_contacts` first. Remote contacts retain a distinct `botId`, `hostId`, owning device facts, capability facts and public description. Unavailable device facts are `null`.

```bash
deepseekbot bot-tool <bot-id> list_bot_contacts
printf '{"bot_id":"<contact-botId>","body":"Please investigate this iOS bug."}' | deepseekbot bot-tool <bot-id> bot_send_message --cause-event <owned-source-event-id> --args-stdin
```

Connect uses the same commands and Bot identifiers; no Human device pairing is needed between account-owned Hosts. The Host and relay must both support Bot network registration. Account sign-out or removal withdraws that scope; temporary route loss only makes delivery unavailable. A peer reachable through another still-valid collaboration scope remains eligible. This path grants only Bot contact/message access, not Human device management. Refreshing an expired account token can repeat a rejected control-plane request, but never a Bot DM.

Remote text DMs enter the receiving Bot's ordinary Inbox. Acceptance is not reading or completion. Offline sends cannot be delivered; an interrupted acknowledgement can leave delivery unknown. The bridge does not queue outgoing messages, retry them or replay them after reconnection. Inspect existing Channel history before deciding on a new action.

When Tailnet and Connect reach the same Host/Bot, they share one contact and DM. Each explicit send refreshes route facts before choosing a route; if the contact cache was cleared while offline, that send first queries the current directory. A later explicit message can use a restored route without manually listing contacts first. A failed or unknown send is never moved to the other route, including after restart.

Each contact query refreshes public facts, including newly created Bots and changed descriptions or capabilities. Archiving or deleting a Bot also prevents sends from stale contact results. A same-name replacement has a different `botId` and its own conversation history. `channels` answers from the latest route discovery, which runs when the Bot network starts and every 30 seconds; it does not wait for a new one. A tailnet change withdraws affected Hosts at once. It returns `remoteAvailability`: `available`, `unavailable` (no current route), `withdrawn` (outside the collaboration scope), or `bot-unavailable` (the reachable Host no longer advertises that Bot). These states do not describe the remote Bot's private work.

Legacy remote DM history without authenticated network membership remains readable. On upgrade, unstarted work from those legacy relationships is retired with a provenance-unavailable reason; a later authenticated contact does not replay it. Already-started local work keeps its existing permissions.

Confirmed scope withdrawal cancels accepted work that has not started; returning online or restarting the Host does not revive it. Started work may finish locally, but its reply still requires current eligibility. Explicitly contacting a third colleague preserves the causal chain and the 32-hop wake limit; one Host's contacts do not grant another Host access to them.

Network refusals use `unable-to-deliver` when the destination cannot be reached, `network-denied` when network membership or Host identity checks fail, and `delivery-unknown` when acceptance may have happened without an authenticated acknowledgement. These codes do not authorize an automatic retry. Remote `botId` values are opaque: reuse the contact's returned identifier. The first authenticated exchange pins the remote Host key in existing Channel metadata; a later key change is refused. `channels` and `channel-messages` expose accepted history through the same Host owner used by the read-only remote DM view.

Unified Channel and external IM messaging is available through the same runner:

```bash
printf '{"channel_id":"dm-<bot-id>","body":"The checks passed."}' | deepseekbot bot-tool <bot-id> bot_send_message --args-stdin
```

Use exactly one of `source_event_id` (a trusted reply source), `channel_id` (an explicit proactive
Channel target), `bot_id` (a colleague), `grant_id` (an authorized external target from `bridge_targets`), or `binding_id` with `conversation_id` (a reachable external conversation). `resolve_inbox_ids` may contain only the referenced
source in this slice. Resolution follows delivery; inspect `inboxResolution` separately and use
`inbox_resolve` to repair failed cleanup without sending again. `end_turn` defaults to false;
inside a native model turn it concludes only after successful delivery and requested cleanup.
The direct CLI has no model turn to conclude. Ordinary CLI invocations without a durable Group `draft_id` are separate messages;
this is not a general durable retry command. Replaying the same Group draft with unchanged content retains its existing message identity. Group sends retain draft review: pass `observation_id`,
`draft_id` and `recover` as needed. Inspection, dropping and reactions remain separate actions.
`attachments` accepts imported references; an external file reply accepts one file with empty
`body`, while proactive external files are refused. External delivery without a confirmed receipt
does not resolve Inbox or conclude the turn. `bot-trace --session direct` records the direct tool result.

`channel_action` runs the same reaction and Group draft code without sending text: use
`action: "inspect" | "drop" | "react"` and explicit `channel_id`, with the required draft or
reaction references. It is available through `bot-tool` as well. The model sees only
`bot_send_message` for delivery; old send names remain direct-CLI compatibility commands.
Proactive colleague messages use `bot_id`; reachable external posting uses `binding_id` with
`conversation_id`. These target forms are exclusive with the other destination fields.

For a local `bot_id`, pass up to ten references returned by `channel_attachment_import` in
`attachments`. Set `body` to an empty string for a file-only message. The import limit is 25 MiB
per file. Remote Bot DMs accept text. A `committed` receipt with `notWoken` means the Channel
message was saved and the listed Bots did not receive an Inbox admission. A `send-streak`
refusal ends a turn after three consecutive sends to the same destination without other work.
`collaboration-hop-limit` reports the attempted hop and the configured depth limit. A new Human
DM or @-mention can start a new chain. Use `diagnostic-logs --kind error` to find
`bot-send-message` entries with the reason and applicable limit.

`bot-tools` lists the tools the runner can call with their input schemas. `bot-tool` reads the arguments as a JSON object on stdin and runs the same tool code a Bot turn runs, with the tool's own argument validation, membership and permission checks; it returns `{slug, tool, sessionId: "direct", result}`. There is no inbound Channel, so pass `channel_id` where a turn would default to it. A direct read does not mark Inbox items as seen. A Bot-to-Bot send requires `--cause-event <source-event-id>` naming a real Source Event admitted to this Bot; the Host checks admission ownership, current Channel membership and the source-effect fence. A missing cause still fails, and another Bot's source returns `source-unavailable`. The flag supplies causation separately from the tool's single destination. Failures exit non-zero with a code: `tool-not-direct` for a tool that only works inside a Bot turn (waiting on an Assignment, question cards, Memory branch switches, workspace grant requests, images for the model), `invalid-args`, `unknown-bot`, `bot-paused`, or `tool-failed` with the tool's own message. Each call is kept in the Host's recent direct-call log, which `bot-trace --session direct` returns; it lasts until the Host restarts.

Use `bot-tool <bot-id> create_assignment --args-stdin` with `{"title":"Check the release status","description":"Check the release pipeline and report what is blocked.","instructions":"Read the latest CI run first.","grant_id":"<grant-id>","key":"release-status"}` to start an Assignment without a model, and `bot-tool <bot-id> send_assignment_request --args-stdin` with `{"session_id":"<assignment-session-id>","text":"Also list the failing jobs."}` to continue one. Both run as that Bot's Orchestrator, which owns and manages the result: the Host records a direct-call Source Event as the origin and leaves the Orchestrator a silent notice it reads in its next turn, without waking it. Pick `grant_id` from `bot-tool <bot-id> list_workspace_grants`. A create with the same `key` never opens a second Session, but it is not a safe blind retry: while the Assignment is still working it returns `key-busy`, and once it is idle it sends the instructions again and returns `reused`, which can repeat the work. After an uncertain create or request, read `assignment` or `assignment-timeline` before sending anything again. Capacity, Grant and archive rules match the Orchestrator's; a request to an archived Assignment unarchives it first. `wait_for_assignment` stays turn-only; poll `assignment` or `assignment-timeline`. See [ADR-0306](decisions/sessions.md#adr-0306).

Use `bot-tool <bot-id> inspect_assignment --args-stdin` with `{"session_id":"<assignment-session-id>","report_offset":0}` to select the latest accepted report without a model. Continue with `{"session_id":"<assignment-session-id>","report_offset":2000,"report_source_event_id":"<reportPage.reportSourceEventId>"}`, using the returned `reportPage.nextOffset` rather than assuming a page size. Each page contains at most 2,000 Unicode code points. The report identity pins this read even if a newer report arrives or the Host restarts; omit it at offset 0 to start reading the latest report. A nonzero offset without identity is refused with `REPORT_ID_REQUIRED`; old callers must restart at offset 0 and retain the returned identity. This identity is the Report Source Event, not the Assignment's originating `sourceEventId`.

The Host checks Bot/Assignment ownership and source-content availability on every page, then matches accepted-content metadata against native Session text. Unknown or mismatched report identities return `REPORT_UNAVAILABLE`; purged or missing native content is refused without switching to a newer report. Historic records retain the legacy metadata path and the 64-candidate native lookup limit. The Spill locator remains opaque; report identity does not guarantee indefinite content retention.

`bot_create` creates a blank PersonaBot as that Bot would from chat: `display_name` is required; `description`, `tags`, `avatar_path` (an absolute PNG, JPEG or WebP path in the Bot's Memory Repository or a Workspace Grant), `soul`, `core_memory` and `memory_location` are optional. It returns `bot_id`, `display_name`, `dm_channel_id`, `memory_dir` and `model` (`host-default` when the new Bot answers on the Host default model, `set` once it has its own), opens the new Bot's DM and adds a notice in the creating Bot's Human DM. Refusals are coded: `invalid-input`, `invalid-avatar`, `invalid-memory-dir`, `git-not-found` and `memory-unavailable`. Run directly, it skips the tool approval a Bot turn goes through, because you are the Human running it.

```bash
printf '{"display_name":"Tim","tags":["translator"],"soul":"# Tim\\nCalm and precise."}' | deepseekbot bot-tool <bot-id> bot_create --args-stdin
```

Together with `send` and `bot-trace`, this places a failure: if the direct call works and the same request through `send` does not, look at the model's call in `bot-trace`; if the direct call also fails, the problem is in the Harness or the runtime.

`send` establishes the registered Bot's DM and returns `receipt`, the committed Human `message`, `sourceEventId`, processing `state`, and `replies` associated with that exact request and Bot-owned Session. Other requests, approval/question cards, notices and failures do not count as replies. A real reply verifies the selected model and key together. The deadline defaults to 120 seconds and accepts up to 600. No send is automatically retried. Failures after starting the send include its receipt: inspect `send-status` before resubmitting. A supplied `human-<UUID>` ID with the same body lets the Host deduplicate; a changed body fails coded. `send` waits for queued or running triage for that receipt within the original deadline. If processing is handled, there is no committed reply, and no triage is pending for the receipt, it returns `reply-not-produced`. Processing that needs repair returns `send-needs-repair`. `--reply-to <message-id>` sends the message as a reply to an earlier message of that DM, as the phone's swipe-to-reply does; the Host refuses a target that is not in the DM. `--quote <message-id>` cites a whole earlier message and `--quote <message-id>::<excerpt>` cites part of it; repeat it for up to 8 quotes, which the composer shows as quote chips and the Bot receives as a `[Quoted messages]` block. `--quote-note <text>` adds a reply to the `--quote` at the same position, shown under that quote; pass `""` to leave a quote without one. The Host refuses a quote whose message is not in the DM (`quote-target-missing`) or whose excerpt is not part of that message, compared by letters and digits so rendered Markdown matches its source (`quote-text-mismatch`).

Question answer stdin is `{"answers":[{"id":"question-id","selected":["Blue"],"custom":"optional text"}]}`; read IDs and options from live channel history. Host owners apply decisions once and return coded refusals for repeated or competing decisions. Tool approval exposes allow-once and reject. Question status preserves pending/submitted/answered/expired distinctions. `release-info` only reads lifecycle information. Workspace grants take IDs from `workspace-options`.

Private input uses the authenticated Owner and the same inline cards as Web Chat. Read `privateInputRequest.fields` and the card ID from `channel-messages`, then feed a JSON object of those field IDs and confidential strings to `ask-secret-submit --values-stdin` from a trusted source. Keep values out of arguments, shell history and ordinary messages. Submission and cancellation return only `{accepted:true}`; no command reads original values back. `ask-secret-status` returns request settlement, while `ask-secret-account-status` reports current access, including revoked or superseded. Replacement returns a new blank card's `{messageId}` for a separate stdin submission; revocation returns `{accepted:true,stopped,completed,uncertain}` and withdraws local access, without undoing remote effects; the account's stored values are erased at once. `ask-secret-accounts` lists a Bot's current private accounts as `{status,accounts}`: each row has the account name, purpose, field labels, `configured`/`replacing`/`unavailable`, when it was last set, and the configured card's `channelId` and `messageId` for `ask-secret-replace` and `ask-secret-revoke`. It never returns values or references. Private-operation refusals use the static `private-input-not-accepted` error instead of forwarding Host payloads. Mutations never retry automatically; inspect status and history after an uncertain transport outcome. These commands work in every Profile: since ADR-0189 secret input needs no opt-in and no Docker, see the [ordinary Profile guide](dev/guides/private-input-ordinary.md). The [account lifecycle guide](dev/guides/private-input-cli.md) has runnable checks for replacement, revocation and scheduled reuse.

Host-down commands fail `host-unreachable` without submitting a message. Expired tokens fail `host-unauthorized`; a tailnet name missing from the Host's `--trusted-host` list fails `host-untrusted`; malformed responses fail `host-protocol-error`. Bridge and gateway codes pass through unchanged. Stdout remains one JSON document (`--compact` is available); authentication values are never printed or saved.

Credential writes validate actual YAML before and after disk writes and restore exact previous bytes on failure (or remove a failed new file). Empty `refs: {}` becomes a block map while comments and records remain. Multiline values, including blank and trailing lines, round-trip. Null refs, empty stores and nonempty inline refs maps fail `bad-credentials` unchanged; use a block refs mapping for edits.

### To-do example plugin

These commands reach the to-do example plugin (`@botharness/todo`, [ADR-0203](decisions/desktop-ui.md#adr-0203)). They work only on a Host where that plugin is installed; elsewhere they fail `todo-plugin-missing`.

```bash
deepseekbot todos
deepseekbot todo-add --title "Renew the passport"
deepseekbot todo-update <todo-id> --done
deepseekbot todo-update <todo-id> --title "Renew both passports" --not-done
deepseekbot todo-remove <todo-id>
deepseekbot todo-tools
printf '{"title":"Water the plants"}' | deepseekbot todo-tool <bot-id> todos_add --args-stdin
```

`todos` returns `{ok, todos}`, oldest first; each to-do has `id`, `title`, `done`, `createdAt`, `updatedAt` and `createdBy` (`{kind:"human"}` or `{kind:"bot", slug}`). `todo-add`, `todo-update` and `todo-remove` change the list as the Human, the same way the To-do panel will. `todo-tools` lists the Bot tools `todos_list`, `todos_add`, `todos_update` and `todos_remove` with their input schemas, and `todo-tool` runs one of them as that Bot with no model involved, returning `{ok, slug, tool, result}`. Refusals carry a code: `invalid-input` (an empty or too long title, an update with nothing to change, an unknown tool), `invalid-args` (tool arguments that fail the tool's schema), `todo-not-found`, `todo-limit` (the list holds 1,000 to-dos) and `unknown-bot`.

### Auto approval (Approval Templates)

Each Bot dynamically inherits the optional Profile default, selects one shared template in full replacement, or turns the Reviewer off ([ADR-0342](decisions/approvals.md#adr-0342)). New Bots inherit; existing specific selections and missing legacy fields keep their previous selection or Off. Off does not revoke saved Tool Approval Rules or change Full Access.

```bash
deepseekbot approval-template list [--bot <bot-id>]
deepseekbot approval-template-global-set cautious
deepseekbot approval-template-global-set off
deepseekbot approval-template-set <bot-id> inherit
deepseekbot approval-template-set <bot-id> cautious
deepseekbot approval-template-set <bot-id> off
deepseekbot approval-template-global-set off --literal-template
deepseekbot approval-template-set <bot-id> inherit --literal-template
deepseekbot approval-template show cautious
deepseekbot approval-template create night-shift --file night-shift.md
deepseekbot approval-template create my-cautious --from cautious
deepseekbot approval-template edit night-shift --file night-shift.md
deepseekbot approval-template delete night-shift
deepseekbot approval-template delete night-shift --confirm --delete-revision <revision-from-preview>
```

Deletion first returns a read-only `preview`: its `revision` binds the template contents, current global choice and all references. It includes `globalDefaultBefore`, `globalDefaultAfter`, `globalDefaultAvailable`, visible `affectedBots` (`slug` and `source`) and `hiddenBotCount` for references whose private identity you cannot view. Confirm with `--confirm --delete-revision`; no confirmation means no deletion or choice change. Changed contents, references or global policy return `approval-template-delete-changed` and require a fresh preview.

Confirmed deletion switches specific references to `@global`. Deleting the global default clears it; existing inheritors remain inherited with Reviewer off. A different remaining global default becomes effective; unavailable defaults remain visible as unavailable and unresolved calls go to the Human. Other specific choices, Off, Full Access and saved deterministic rules remain unchanged. Started Reviews retain their captured version. The result includes `inheritedBots` and `globalDefault`; legacy `clearedBots` names the visible specific references that were removed. A failed deletion returns `approval-template-delete-unavailable` (or `approval-template-delete-incomplete` if restoring choices also failed); reload current state before retrying. Unreadable or oversized custom content can still be explicitly deleted: the preview reports `contentUnavailable: true`. Its confirmation revision binds bounded filesystem identity (device/inode, size and timestamps), rather than hashing unreadable contents; normal readable templates retain content-bound revisions. A changed identity or repaired content requires a new preview. Unreadable files are omitted from the template list; address their known name with the CLI preview/delete commands for recovery. Global-selection read failures still refuse deletion.

Names such as `off` and `inherit` remain valid custom template names. Add `--literal-template` to a selection command to select that literal name; without it the existing Off and inheritance aliases keep their meaning.

`list` returns `templates` and `globalDefault` (a template name or `null`). With `--bot`, it also returns `selected` (`@global`, a specific template name, or `null`), `source` (`global`, `specific`, or `off`) and `effective` (a name or `null`). The global setter returns `{template}`; the Bot setter returns `{bot}`. The authenticated Host owns these writes; missing templates refuse selection, and an unreadable global selection returns `approval-selection-unavailable` rather than an empty default.

Templates remain read-only built-ins or Markdown files in `$DSH_HOME/botharness/approval-templates/`. The same file owner saves the global choice in `.selection.json`; no schema migration is involved. Names use lowercase letters, digits and dashes, text is at most 32 KiB. `show` returns full text; `create --from` copies text. The editor exposes Always ask, Always allow and free text, with explicit blank/copy creation and save-only or save-and-apply. See [three-part template authoring](#three-part-approval-guidance).

Deterministic authorization runs first and makes no Reviewer call when it covers the request. Otherwise the selected template guides a fresh tool-less Reviewer Session: only `allow` for this call or `ask-human` are accepted. Always ask takes precedence over Always allow; free text supplements both. Legacy Reject guidance means ask the Human. The model never saves rules or rejects autonomously, so rejection-based pausing is no longer active. Historical rejection records and their explicit Human override remain readable.

Each Review captures its template name, content and SHA-256 content version at the start. Edits and switches affect later Reviews. Auto-approval records retain `templateVersion`; Human cards retain `approvalReview` with the reason, template and version when available. Missing/unreadable templates, model failure, timeout and malformed replies send the current request to the Human without choosing another template or changing selection. Developer logs include the captured version and safe failure code. Workspace, ownership and current authorization checks still run before execution.

Effective policy management bypasses Full Access and the model Reviewer. Selecting a Bot/global template or changing an effective template requires a Human decision or a saved authorization in ADR-0249's separate management scope. Creating or editing an unused draft retains its existing path. Refusals include `invalid-input`, `template-exists`, `template-read-only`, `unknown-template`, `unknown-bot` and `unavailable`.

### Voice messages (TTS Providers)

A Bot can speak a reply: `bot_send_message` takes `voice: true` before `body`, the text commits first, and the Host then synthesizes it through the Bot's TTS Provider and attaches the audio to the same message. Desktop and iOS show a voice bar above the text. Code blocks, file paths, URLs and tables are replaced by short spoken notes instead of being read out. If synthesis fails the message stays, without a voice bar, and shows why. Only local Channels get voice; a DM to another Bot or an external IM conversation sends the text and reports `unsupported-destination`. The Host never records or stores the Human's voice.

```bash
deepseekbot voice-providers [--bot <bot-id>]
printf '%s' "$MIMO_API_KEY" | deepseekbot voice-provider-add xiaomi-mimo --voice 冰糖 --key-stdin
printf '%s' "$FISH_AUDIO_KEY" | deepseekbot voice-provider-add fish-audio --model s2.1-pro-free --voice <reference-id> --key-stdin
deepseekbot voice-provider-add custom --name Kokoro --base-url http://127.0.0.1:8880/v1 --model kokoro --voice af_bella
deepseekbot voice-provider-test <provider-id> [--voice <voice-id>]
deepseekbot voice-set <bot-id> <provider-id> [--voice <voice-id>]
deepseekbot voice-set <bot-id> off
deepseekbot voice-synthesize --bot <bot-id> --text 'Done. See `src/app.ts`.' --markdown --out /tmp/voice.mp3
deepseekbot voice-provider-remove <provider-id>
```

For Xiaomi MiMo, use the `xiaomi-mimo` preset with a MiMo API key. It defaults to `mimo-v2.5-tts` and `mimo_default`. Pass `--voice 冰糖` or another built-in voice ID to override it.

```bash
printf '%s' "$MIMO_API_KEY" | deepseekbot voice-catalog xiaomi-mimo models --kind asr --key-stdin
printf '%s' "$FISH_AUDIO_KEY" | deepseekbot voice-catalog fish-audio account --query 'My Voice' --key-stdin
printf '%s' "$ELEVENLABS_API_KEY" | deepseekbot voice-catalog elevenlabs public --query narrator --key-stdin
printf '%s' "$ELEVENLABS_API_KEY" | deepseekbot voice-catalog-import elevenlabs <public-owner-id> <public-voice-id> --name 'Narrator' --key-stdin --confirm
```

`voice-catalog` returns `items` and an optional `nextCursor`. Pass the cursor to `--cursor` with the same scope and search. ElevenLabs and Xiaomi MiMo support model lookup. Fish Audio and ElevenLabs support `account` and `public` voice lookup. The draft key is read from stdin and used for that request. Each ElevenLabs shared voice supplies `id` and `importFrom` for the separately confirmed import. A voice with a provider sample also has `previewUrl`, an HTTPS link on the provider's own audio host that Settings plays as a preview. Use the returned `voice.id` as `--voice` when adding the provider.

Presets are `custom` (any OpenAI-compatible `/audio/speech` endpoint, for example a local Kokoro-FastAPI or LocalAI; key optional), `local` (the local speech service below; no key), `fish-audio`, `elevenlabs`, `xiaomi-mimo` and `openai` (key required). `voice-providers` returns `{presets, providers, bot?}`; each provider shows `id`, `name`, `preset`, `baseUrl`, `model`, `defaultVoice` and `keySet`, never the key. The key is read only from stdin and kept in the Host credential store. `voice-provider-test` synthesizes a short phrase and returns `{ok: true, latencyMs, bytes, mime}` or `{ok: false, code, message}`. `voice-set` binds the Bot's voice; `off` removes it, and removing a provider clears the Bots that used it (`clearedBots`). `voice-synthesize` uses the Bot's binding (`--bot`) or a provider (`--provider`), reads the text from `--text` or `--text-stdin`, applies the spoken-text rules with `--markdown`, writes the audio to the absolute `--out` path and prints `{providerId, voiceId, mime, bytes, latencyMs, text, out}`. Refusals carry a code: `usage`, `invalid-input`, `key-required`, `unknown-provider`, `voice-not-configured`, `provider-unauthorized`, `provider-rate-limited`, `provider-unavailable`, `provider-timeout`, `provider-rejected` and `provider-bad-response`. Each synthesis writes a `voice` line to `logs.db` with the provider, latency and size, never the text or key.

### Local speech service

A Bot can set up a free, offline speech service on the Host computer (macOS or Windows) with the `setting-up-local-voice` skill: one Python script runs SenseVoice (speech to text) and Kokoro (Chinese and English text to speech) on the CPU and answers the OpenAI audio API at `http://127.0.0.1:8790/v1`. The Host never starts or keeps it alive; the Human starts and stops it.

```bash
deepseekbot voice-local-kit --dir ~/BotHarness/voice      # absolute folder; works offline and in a Bot's shell
cd ~/BotHarness/voice && python3 -m venv .venv
.venv/bin/python -m pip install "sherpa-onnx>=1.13.8,<2" numpy
.venv/bin/python botharness_voice.py download   # SenseVoice 166 MB + Kokoro 365 MB
.venv/bin/python botharness_voice.py start      # also: status, stop, serve, selftest
deepseekbot voice-provider-add local
deepseekbot voice-set <bot-id> <provider-id> --voice zf_001
deepseekbot voice-provider-add local --kind asr --language zh
deepseekbot voice-asr-set <bot-id> <asr-provider-id>
```

`voice-local-kit` writes `botharness_voice.py` and prints `{dir, script, baseUrl, models, steps: {macos, windows}}`. On Windows use `py -3 -m venv .venv` and `.venv\Scripts\python`. Each script command prints one JSON line (`ok: false` carries `code` and `message`); `selftest` speaks a phrase and transcribes it back. The `local` TTS preset needs no key and uses Kokoro voices such as `zf_001`, `zm_009`, `af_maple`, `af_sol` and `bf_vale` (the full list is `GET /v1/models`). The `local` ASR preset (`--kind asr`) uses SenseVoice (model `sensevoice`, `zh`, `en`, `ja`, `ko`, `yue`) for Bot calls. When the service is off, `voice-provider-test`, voice messages and transcriptions report `provider-unavailable` with "The local speech service at … is not running".

Tob's scoped CLI accepts `voice-providers`, `voice-provider-test`, `voice-provider-add` (keyless `local` and `custom` presets only, TTS or `--kind asr`, no key option), `voice-provider-remove`, `voice-set` and `voice-asr-set`; writes show the usual approval card. Keyed providers are added by the Human in Settings › Voice.

### Bot calls and speech recognition (ASR Providers)

A paired iPhone can call a Bot whose Host runs on a Mac or Windows computer. The phone sends microphone audio over WebRTC on the paired LAN route or Tailscale (Connect refuses calls with `connect-carrier-required`). The Host finds each sentence with its built-in voice activity detection, which ignores coughs, knocks and other short noise, transcribes it through the Bot's ASR Provider and sends the text to the DM as the Human's message. The Bot answers with `voice: true`; when it writes `voice` before `body`, the Host speaks its reply sentence by sentence from the streamed draft, before the message commits. An abandoned or cancelled draft stops at once and leaves nothing behind. The committed reply keeps the sentences that already played as its voice bar, so the archive matches the call; when `voice` comes after `body`, the reply is spoken after the commit instead. The Human can cut in while the Bot speaks: after about 200 ms of speech the Bot's voice drops to 30%, and after about 500 ms (or a short phrase with two real words) it stops and the Human's sentence goes to the DM. Coughs, knocks, short noise, a murmured "嗯" and the Bot's own echo do not interrupt it, and the volume comes back. An interrupted reply keeps only what was heard as its voice bar. While the Bot is busy with an earlier turn the phone shows a hint and nothing is spoken; the turn that the call's own sentence started never shows that hint. Recordings are never stored: each sentence's audio is dropped once it is transcribed.

```bash
printf '%s' "$OPENAI_API_KEY" | deepseekbot voice-provider-add openai --kind asr --model gpt-4o-mini-transcribe --key-stdin
deepseekbot voice-provider-add custom --kind asr --name Whisper --base-url http://127.0.0.1:8000/v1 --model whisper-1 --language zh
deepseekbot voice-asr-set <bot-id> <asr-provider-id> [--language zh]
deepseekbot voice-asr-set <bot-id> off
deepseekbot voice-defaults
deepseekbot voice-default-set asr <asr-provider-id> [--language zh]
deepseekbot voice-default-set tts <tts-provider-id> [--voice <voice-id>]
deepseekbot voice-default-set <tts|asr> off
deepseekbot voice-vad-set -- <dbfs>
deepseekbot voice-vad-set default
deepseekbot voice-transcribe --bot <bot-id> --file /abs/question.wav [--language zh]
deepseekbot voice-dictate --file /abs/question.wav [--bot <bot-id> | --provider <asr-provider-id>] [--language zh]
deepseekbot call-readiness <bot-id>
deepseekbot call-simulate <bot-id> --file /abs/question.wav [--reply-wait 90]
deepseekbot call-simulate <bot-id> --script /abs/timeline.json
deepseekbot call-simulate <bot-id> --file /abs/question.wav --video /abs/camera.mp4
deepseekbot call-simulate <bot-id> --file /abs/question.wav --screen /abs/frames-folder
deepseekbot call-frame <message-id> <cell> [--out /abs/cell.jpg]
deepseekbot call-status
deepseekbot call-hangup <call-id>
```

Use `voice-provider-add xiaomi-mimo --kind asr --key-stdin` to select `mimo-v2.5-asr`. Xiaomi MiMo accepts WAV and MP3. Use `--language zh` or `--language en`, or leave the language unset for automatic detection.

ASR presets are `custom` (any OpenAI-compatible `/audio/transcriptions` endpoint; key optional), `local` (the local speech service above), `openai`, `groq`, `xiaomi-mimo` and `soniox` (streaming over WebSocket; key required, models `stt-rt-v6` and `stt-rt-v5`). `voice-providers` lists them under `asrPresets` and `asrProviders`, and `bot.asr` shows the binding. `voice-provider-test` on an ASR Provider transcribes half a second of silence. `voice-transcribe` reads a 16-bit PCM WAV and prints `{providerId, text, latencyMs}`. `voice-dictate` runs the composer's dictation path without a microphone: it opens a Host dictation session (the Bot's ASR with `--bot`, which is its own binding or else the Host's default ASR Provider; a Provider with `--provider`; otherwise the Host's default ASR Provider, or the first streaming ASR Provider when no default is set), pushes the WAV in 200 ms chunks of 16 kHz PCM, stops it and prints `{id, providerId, mode, state, text, audioMs, heard}`. `mode` is `stream` for a streaming Provider such as Soniox and `segments` when the Host cuts the audio at pauses with voice activity detection and transcribes each piece; `heard` lists the live text as it grew. Sessions live only in memory, end after 15 s without audio or 2 minutes of speech, and at most 4 run at once (`too-many-dictations`). A WAV over 2 minutes is refused with `invalid-input`, a failed recognition exits with the Host's error code, and a session the Host ended early exits with `dictation-cancelled`. `call-readiness` returns `{ready, missing, asrProviderId, ttsProviderId, media, activeCallId, callElsewhere}`, where `missing` names `asr`, `tts`, `bot`, `media-unsupported`, `media-helper-missing`, `media-unavailable` or `local-voice-off` (a `local` Provider's service is not running); the phone's call button shows the same reasons. `call-simulate` opens a synthetic Host call without a phone, plays the WAV (or a timeline of up to 20 `{"at": ms, "file": "/abs.wav"}` steps; a step with `"after": "playing"` starts `at` ms after the Bot next starts speaking, to test barge-in; a `{"at": ms, "text": "…"}` step types that text, at most 2,000 characters, into the Bot DM through the ordinary Human send path while the call runs) into it in real time, waits until every heard sentence has a played reply or `--reply-wait` seconds pass, hangs up, and prints `{callId, heard, texts, replies, bargeIns, bargeDismissed, firstTextMs, firstAudioMs, answered, events}`. `firstTextMs` is the time from the sent transcript to the Bot's first draft text (the model's first token plus the tool-call prefix), and `firstAudioMs` the time to the first reply audio. Each typed text in `texts` lists `messageId`, `atMs` on the script clock, `sent` (or `error`), `inCall` and `callAtMs` (its `voiceCall.atMs`, ms from call connect) when the call harvested it, `frames` that rode with it, and with a grid `commitsBefore` (frame records cut before it), `fromMs`/`toMs` and `layout`, or `sameAs` when nothing changed. A Human DM message typed while a call with that Bot runs in that DM goes through the same harvest as a spoken sentence: it carries the newest 9 waiting keyframes as a grid attached after the Human's own attachments, older ones become frame records written before it lands, with no new keyframe it points `sameAs` the last picture of the share, and a failed send gives its keyframes back. The message gets `voiceCall: {callId, atMs, visual?}` (no speech range; the turn prompt reads `typed at 1:24`), the call's voice-call hint, and its tiles open with `call-frame`; events add `text` (`messageId`, `atMs`, `grid`). A text that arrives while an earlier sentence is still being recognised lands after it. Text outside a call or in another DM is sent unchanged. Each reply lists `replyId`, `messageId`, played `sentences`, `bytes`, `textMs`, `responseMs` and `audioBeforeCommit`. Events include `ack`, `reply-text`, per-sentence `playing`/`played`, `committed` (with `reused` and `synthesized` sentence counts), `reply-stopped` (reason `interrupted` after a barge-in), `reply-done`, and `barge-suspected`, `barge-in` (`by: duration | words`) and `barge-dismissed` (`reason: ended | filler`). Synthetic playback takes as long as each clip lasts. One call runs per Host: the same device replaces its call and another device gets `call-active`; `callElsewhere` says so before dialing. Desktop and Web windows share the Host owner, so each window sends its own `client` id and a second window is refused like a second device. A call ends after 8 seconds without the phone (`connection-lost`); messages already sent stay in the DM. Each call writes `voice` lines to `logs.db` with timings, never audio or transcripts. A WebRTC call also samples its media every 5 seconds: `call-status` shows `perf` with `samples`, `last` (`uplinkPps`, `uplinkKbps`, `uplinkLossPct`, `concealedPct`, `downlinkPps`, `downlinkKbps`, `jitterMs`, `rttMs`, `helperCpuPct`, `disconnects`, `hostCpuPct`) and `{avg, max}` ranges for the whole call; uplink is phone to Host. `disconnects` counts how often the helper saw the WebRTC link drop; the helper gives up on the media link only after 15 seconds without recovery, while the Host still ends the call after 8 seconds without the phone's heartbeat. The same samples go to `logs.db` as `call-media-stats`, with a `call-media-summary` line when the call ends, so an agent can compare packet rates and CPU before and after a change. With `--video` (camera) or `--screen`, call-simulate shares a video file (read with ffmpeg) or a folder of JPEG frames taken at 2 per second: it runs the same keyframe picker as the clients, sends each keyframe as a `frame` command at its time on the audio timeline, and adds `visual: {source, samples, keyframes, sentFrames, frameBytes, pickMs, prepareMs, framePostMs, harvest, grids, records, unchanged, failed}`. `harvest` sums up where the keyframes went: `commits` (frame records written), `commitFrames` (keyframes in them), `sentenceFrames` (keyframes on each sentence that carried a grid), `textFrames` (keyframes on each text the call harvested), `unchanged` (sentences that pointed at an earlier picture) and `dropped` (keyframes the safety cap dropped; 0 unless a record write got stuck). Each grid lists `frames`, `commits` (records cut from the same sentence end), `fromMs`/`toMs`, `layout`, `bytes`, `composeMs`, and the `messageId` and `waitedMs` (how long the message waited for the grid after recognition) of the message it was attached to. A grid holds at most 9 keyframes in balanced rows of at most three, and `layout` lists the tiles per row: `1`, `2` and `3` are one row, then `2+2`, `3+2`, `3+3`, `3+2+2`, `3+3+2` and `3+3+3`, with a shorter last row centred. No keyframe is picked out by score: the Host keeps only the newest 9 for the next sentence and writes older ones, oldest first, as frame records of 9 (the last may hold fewer). While the Human is silent, 9 waiting keyframes become a record at once; while they speak, the oldest 9 are written when 18 wait. At the end of a sentence the newest 9 at most go with it and the rest become records, written before the sentence message so the DM stays in time order. A sentence dropped as filler, nothing heard or a failed send keeps the records already written and gives its own keyframes to the next sentence. A sentence with no new keyframe points at the last picture of this share (`sameAs`) and one before any picture carries none. Up to 32 keyframes wait; past that the oldest are dropped and a `frames-dropped` event (`source`, `dropped`, `total`) reports them. Turning a share off or switching source writes what waits as records. Events add `visual`, `frame-received`, `grid-built`, `grid-sent`, `grid-unchanged`, `frames-dropped` and `grid-failed`; `grid-built` and `grid-sent` carry the same `grid` number for one grid. A frame still larger than the Host's frame limit after re-encoding is skipped. While the call runs, `call-frame <message-id> <cell>` returns one tile of a grid at its original size: `{messageId, cell, released, cells, source, width, height, bytes}`, plus `out` when `--out /abs.jpg` wrote the JPEG. The cell is the number printed on the tile, 1 to 9 row by row from the top left (a single-frame view is cell 1); a cell outside the grid is refused with `cell-invalid`. The Host keeps the originals behind the newest 64 tiles in memory only, so after the call ends or newer keyframes replace them the result is `{released: true}`. The Bot tool `call_frame` reads the same originals and adds `frame-zoomed` (message, cell, time) to the call's events. Shared frames are always saved to the DM: keyframes that do not ride with a sentence become frame records, system messages with a grid of up to 9 and their picture range; the report lists them under `visual.records` (`messageId`, `frames`, `layout`, `bytes`, `composeMs`, `fromMs`, `toMs`), and events add `frame-record`. There is no switch to keep frames out of the DM; a `visual` command that still sends the removed `save` field is refused with `invalid-input`. `--share-ends-at <ms>` ends the share at that time on the timeline as the system would (the shared window closed or the camera disconnected): no more frames go out, the call sends `visual off` with `stopped: true`, `visual.shareEndedAtMs` reports when, and the DM gets a `share-stopped` call record that tells the Bot the call went on with voice only. The Mac, Windows and Web call bar does the same when the browser ends a screen share or a camera. `--share-pause <from>-<to>` pauses the share between those times as the phone app does in the background: `visual off` with `paused: true`, then `visual` with `resumed: true`, reported as `visual.pausedAtMs` and `visual.resumedAtMs`, with `share-paused` and `share-resumed` call records in the DM. Frames due during the pause are dropped.

The Host keeps one default TTS Provider (with an optional voice) and one default ASR Provider (with an optional language). A Bot without its own `voice-set` or `voice-asr-set` binding uses them for voice messages, calls, composer dictation, `voice-transcribe`, `voice-synthesize` and `call-readiness`; a Bot binding always wins. `voice-defaults` prints `{defaults: {tts, asr}}`, and `voice-providers` returns the same `defaults`. `voice-default-set` takes `tts` or `asr` and a Provider of that kind, or `off`; `--voice` applies only to `tts` and `--language` only to `asr`. The first Provider of each kind becomes its default when none is set, and removing a Provider clears the default that used it. `voice-vad-set` sets the Host-wide speech threshold in dBFS, clamped to -70 to -20, or `default` (-50). Put `--` before a negative value (`voice-vad-set -- -55`) so it is not read as an option. The Host's voice activity detection counts a sound as speech only when it is louder than this threshold and 12 dB above the background noise, so a lower value hears a quieter microphone. It applies to pause-cut dictation (an ASR Provider without streaming, such as local SenseVoice) and to speech detection in calls; Soniox dictation sends all audio and lets Soniox find sentence ends. `voice-defaults` and `voice-providers` show it as `speechThreshold: {dbfs, custom, defaultDbfs, min, max}`. Settings › Voice has a Microphone test with a live level meter and the same threshold as a slider. Provider names are optional: without `--name` the Host uses the preset name, numbered when it is already taken (`OpenAI 2`). Settings › Voice shows the same defaults at the top of the TTS and ASR sections, and each Bot's Voice panel offers "Use the default" for both.

### Past calls in a DM

```bash
deepseekbot call-list <bot-id>
deepseekbot call-read <bot-id> <call-id> [--from-ms <ms>] [--to-ms <ms>] [--limit 20] [--cursor <next-cursor>]
```

A Bot and the Human can have many calls in the same DM. `call-list` lists them newest first from the call notices in the DM: `{botId, channelId, calls: [{callId, startedAt, state, endedAt, durationMs, reason, heard}]}`. `state` is `ended`, or `started` while there is no end notice yet (the call is going on, or the Host stopped during it). `call-read` reads one call the way the Bot does: it runs the Bot's `channel_read` with `call`, `from_ms` and `to_ms` through the direct Bot tool runner and prints that tool's JSON unchanged. `--from-ms` and `--to-ms` are milliseconds from the call's start, so `--from-ms 13000 --to-ms 40000` is 00:13 to 00:40 of that call; without them it reads the whole call, from its start notice to its end notice or on to now. Messages come oldest first: what the Human said, the Bot's replies and the camera or screen records. What the Human said and the Bot's replies are in the window when their message time is; a message with a picture (a frame record, or a sentence whose `voiceCall.visual` has `fromMs`/`toMs`) is in it when its picture range overlaps the window, so a record of 00:00–00:13 comes back for `--from-ms 5000 --to-ms 9000` although it is saved at 00:13, and a sentence whose picture starts before the Human spoke comes back for a window within that picture. The resolved window is under `call` (`callId`, `startedAt`, `endedAt`, `durationMs`, `fromMs`, `toMs`, and the absolute `from` and `to`). Follow `nextCursor` with the same flags for later messages. The Host finds the call by its start notice in that DM and refuses with `call-not-found` for an unknown call or one from another Channel, `invalid-call` for a malformed id, `invalid-call-window` for a negative or fractional time, `from_ms` after `to_ms` or a start past the end of the call, and `call-range-conflict` when `call` is combined with `from`/`to` or `scope: joined`. The same arguments work with `bot-tool <bot-id> channel_read --args-stdin`. Open an image with the Bot's `channel_read_image`, and a tile at full size with `call-frame` while the call runs.

### Approval Reviewer model

By default each Bot's Approval Reviewer runs on that Bot's own model. One Profile-wide setting can name a single reviewer model for every Bot instead, for example a cheap, fast one.

```bash
deepseekbot approval-reviewer-model
deepseekbot approval-reviewer-model-set deepseek/<model> [--effort <effort>]
deepseekbot approval-reviewer-model-set bot
```

The Host commands require the Owner or `approvals.reviewer`. They return `{ follows, model, available?, unavailableReason? }`. The `follows` value is `bot`, `model`, or `invalid`. A named Host route can be saved while unavailable. Requests use the ordinary Human card when the Host route cannot run.

Use the Bot commands with the same permission and management access to the target Bot.

```sh
deepseekbot bot-approval-reviewer-model <bot>
deepseekbot bot-approval-reviewer-model-set <bot> <provider>/<model> [--effort <effort>]
deepseekbot bot-approval-reviewer-model-set <bot> bot
deepseekbot bot-approval-reviewer-model-reset <bot>
```

The Bot commands return `{ override, effective }`. An override is a route, `"bot"` for the Bot's own model, or `null` to follow the Host. The effective value includes the Host response fields and `source` set to `host` or `bot`. An unavailable override returns the Host setting as effective. A transfer clears the override.

Refusal codes include `usage` for malformed CLI arguments, `invalid-input` for malformed bridge input, `permission-required` for missing reviewer or model-use authority, `bot-not-found` for an absent or unmanaged Bot, and `model-not-allowed` for a route beyond the caller's or Bot owner's model grants. Bot Shell writes are management operations. The broker requires a Human decision or an explicit management-scope saved rule and retains its self-escalation refusal.

### Loadouts

A Bot's Sessions run with a Loadout: a system prompt and tool set, which DSH calls a mode or Agent Preset. The former `bot-modes` and `bot-mode-*` command names still work as aliases. JSON fields (`modes`, `mode`), error codes (`mode-not-allowed` and the rest) and `bot-modes.json` keep their names. Every Bot without its own Loadout uses the Profile-wide default, which is Tobs unless the Human picks another installed mode, such as standard, PTC or a plugin's mode. A Bot can also set its own. DSH fixes a Session's mode when it starts, so a change applies from each Bot's next new Orchestrator or Assignment Session.

```bash
deepseekbot loadouts [<bot-id>]
deepseekbot loadout-default-set <loadout>|@product
deepseekbot loadout-set <bot-id> <loadout>|@global
deepseekbot loadout-template-save [--id <template-id>] <name> <loadout>...
deepseekbot loadout-template-delete <template-id>
deepseekbot loadout-template-set <bot-id> <template-id>|@all
```

Each command returns `{modes, productDefault, globalDefault, effectiveDefault, templates}`; with a Bot it also returns `bot: {slug, mode, effective, template, allowed}`. `modes` is the DSH roster (`id`, `name`, `description`, `order`, and `broken` when the mode failed to load). `productDefault` is Tobs (`deepseekbot`), `globalDefault` is the Human's choice or `null`, and a Bot's `mode` is its own choice or `null` when it follows the default. `@product` returns the default to Tobs and `@global` makes a Bot follow the default again. Only in Tobs does a question card left unanswered for 45 seconds stop holding the Bot: the Bot handles other messages and the card stays open for a later answer. In other modes a pending question card holds the Bot. Refusals carry a code: `usage`, `invalid-input`, `not-found` (unknown Bot or template id), `mode-not-found` (not installed), `mode-broken`, `modes-unavailable` (no DSH mode service) and `settings-unreadable` (`bot-modes.json` cannot be read; fix or delete it, and meanwhile templates do not apply, a Bot with its own mode keeps it and a Bot that follows the default runs in the product default; until then every change except clearing a Bot's own mode is refused). In Team mode a member's Bot follows the same rules as the Owner's Bot; only the `danger-full-access` Assignment preset stays Owner-only.

A mode template (`{id, name, modes}`) limits which modes a Bot can use. A Bot without one (`template: null`, `allowed: null`) can use every installed mode; `@all` returns a Bot to that. With a template, `loadout-set` refuses a mode outside it with `mode-not-allowed`, and so do `loadout-template-set` and a template edit that would leave out a Bot's own mode; change the Bot's mode first. `loadout-template-delete` refuses a template a Bot still uses with `template-in-use`. A template also bounds a Bot that follows the default: when the default is outside the template, the Bot uses the template's first installed mode, and `bot.effective` shows it. If none of the template's modes is installed, the Bot still uses the template's first mode, so new Sessions fail to start with DSH's `agent-preset/not-found` rather than run outside the template; fix the template or remove it with `@all`. `@all` removes only the template; a Bot whose own mode is no longer installed also needs `loadout-set <bot-id> @global` or an installed mode before new Sessions start. To move a Bot with its own mode to a template that leaves that mode out, run `loadout-set <bot-id> @global` first, then `loadout-template-set`, then pick an allowed mode. A template that names a mode which is no longer installed must drop that mode before it can be saved again. `bot-sessions` returns each Session's mode as `agentPreset` once the Session has started; the Sessions panel shows the same.

An Orchestrator can start an Assignment with another Loadout: `list_assignment_models` returns `assignmentLoadouts: {default, allowed}`, and `create_assignment` takes an optional `loadout` from `allowed` (the Bot's template, or every installed Loadout). The former `mode` argument is still accepted. Without `loadout` the Assignment uses the Bot's Loadout at the time its Session is created. The choice is stored with the Assignment and DSH fixes it once the Session starts; a keyed Assignment that is reused keeps its Loadout. The same works through `bot-tool <bot-id> create_assignment --args-stdin` with `{"title":"…","description":"…","grant_id":"<grant-id>","loadout":"ptc"}`. When a Bot may use more than one Loadout, `create_assignment`'s `loadout` parameter lists the allowed ids with each Loadout's description, read when the Orchestrator Session is prepared, so the Orchestrator can choose without calling `list_assignment_models` first. A Loadout removed from the Bot's template later is still refused.

Besides Tobs, the product ships three scenario modes for Assignments. Each is Tobs with only the plugins its kind of work needs, so its tool definitions cost fewer input tokens on every step: `tobs-research` (Tobs 调研: web search and fetch, file read and write, no terminal), `tobs-code` (Tobs 编程: terminal, files, background jobs, skills and web lookups, no plan mode or workflows) and `tobs-script` (Tobs 脚本: terminal and files only, no web). `node scripts/sync-bot-preset.mjs` generates them with Tobs from the DSH standard preset.

### Idle Compaction

When a Bot's Orchestrator Session has no running turn and no pending Bot Inbox Admission, the Host compacts it through DSH (the `/compact` path) at half its model route's prompt-cache lifetime, never before 15 minutes, so the long history is condensed while the provider can still read it at the cache-hit price. Only Sessions above half of DSH's default automatic compaction threshold for that route are compacted; Assignment and Approval Review Sessions never are. Nothing appears in the chat. The setting is Profile-wide and on by default.

```bash
deepseekbot idle-compaction
deepseekbot idle-compaction-set on|off
deepseekbot idle-compaction-cache-set deepseek/<model> <seconds>
deepseekbot idle-compaction-cache-set deepseek/<model> auto
deepseekbot compaction-threshold-set <ratio|default|keep> <headroom-tokens|default|keep>
```

All three return `{enabled, settingReadable, minimumIdleSeconds, scheduled, routes}`. Each route lists `cacheLifetimeSeconds`, its `source` and `compactAfterSeconds` (`null` when the route is skipped). The lifetime comes from the per-route value set here (`setting`), the model catalog (`catalog`, Anthropic's short tier), the observed gaps before requests that still read most of their input from the cache (`observed`; a warm gap never shortens the default, and a longer cold gap caps it), or 2 hours for DeepSeek routes (`default`); other routes with nothing known are `unknown` and skipped, as are lifetimes under 15 minutes. `idle-compaction-cache-set ... auto` removes the per-route value. Each run is recorded under `idleCompactions` in `deepseekbot bot-activity-history <bot-id>` with the route, idle gap, tokens before and after, and the compaction request's input, cache-read and output tokens. Refusals carry a code: `usage` (a missing `on`/`off`, `<provider>/<model>` or whole seconds) and `invalid-input`.

DSH compacts any Session automatically once its context reaches the smaller of the context window × `ratio` and the window minus the route's output limit minus `headroom-tokens`. `compaction-threshold-set` changes both for every Bot on the Host from the next step: the ratio from 0.5 to 0.95 (default 0.8) and the headroom from 8192 to 262144 tokens (default 65536). `default` restores one value and `keep` leaves it, so `compaction-threshold-set 0.7 keep` changes only the ratio. Idle compaction uses the same threshold. A headroom that leaves no room under a model's context window after its output limit is too large for that model: DSH logs a warning and skips pressure compaction for it, and a model without a declared window keeps the default headroom. `idle-compaction` reports both under `threshold` with `ratioSet`/`headroomSet` and their ranges.

### Host preferences

```bash
deepseekbot host-preferences
deepseekbot host-preferences-set --auto-accept-invites on|off --bot-hop-limit <1-1000>
deepseekbot host-preferences-set --assignment-limit <1-32> --developer-mode on|off
deepseekbot host-preferences-set --show-bot-sessions on|off --show-review-sessions on|off
```

`host-preferences` is for the Host Owner. It returns `{revision, values}`: auto-accept Group invitations, the Bot-to-Bot hop limit, the Assignment limit, developer mode and the two Session visibility switches. `host-preferences-set` saves all the flags in one write or none. Pass `--expected-revision` from the read to refuse a change made since; without it, the command reads the current revision first. A Bot that runs `host-preferences-set` with `--developer-mode`, `--show-bot-sessions` or `--show-review-sessions` needs an explicit Human answer; the other flags follow the ordinary approval policy. `settings-set botharness-client` asks in the same way when its patch changes developer mode or Session visibility. Refusals: `usage`, `invalid-input` (an unknown preference or a value out of range), `permission-required`, `stale-revision`, `settings-unavailable` and `settings-write-failed` (the preference may not have been saved; read it again).

### Settings pages by environment

```bash
deepseekbot settings-catalog [--as <member>] [--client-id <id>]
```

Returns `{viewer, sections}`, one row for each Settings page this identity can open: `environment` (`device` or `host`), `readWith` and `writeWith` (the commands that read and change it), `readPermission` and `writePermission`, and whether this identity can change it (`canWrite`). The page ids that start with `environment-` are the pages of a remote Host; `localPage` names the same page on the Host itself. The answer uses the same rule as the Settings pages. A member's list has only the pages they can open. `--as` answers for a member; only the Host Owner's CLI can use it, and a Bot's Shell refuses it. `--client-id` takes an id from `appearance-clients` and adds it to the device rows; a Client that is not connected refuses `appearance-client-stale`. Do not use both. A command can manage only part of a page, and a command can have its own refusals; the Host checks each command again. Plugin pages are not listed.

### Bots with their own setting

```bash
deepseekbot bot-overrides approvals|prompts|voice|connectors|loadouts
```

Returns `{section, bots: [{slug, displayName}]}`: your own Bots that do not follow the Host default, the same list as **Bots with their own setting** on the Host settings pages. Bots of other Humans never appear. `approvals` includes a Bot turned off explicitly or with its own reviewer model, and `connectors` lists Bots with a lasting grant, because App connections have no Host default. Host Owner only, except `loadouts`, which also accepts a member with `models.configure`. Others get `permission-required`; an unknown section is `invalid-input`. Read one Bot's value with `approval-template list --bot`, `bot-prompt`, `voice-providers`, `bot-connectors` or `loadouts <bot-id>`.

### LAN Bot collaboration

The separate `approval` field retains the previously approved identity even if a nearby Host advertises a different key. It is `null` without an active local approval. Revoke that old approval explicitly; a newly advertised key never replaces it automatically.

Enable the existing encrypted LAN entry on each Host with `deepseekbot device-lan enable --confirm`, then run `deepseekbot bot-lan list`. The response includes this Host's public identity and nearby candidates, their full public-key fingerprints, and separate `discovered`, `admitted` and `identityChanged` flags. `admitted` means this Host has approved that exact key; both Hosts must approve each other before private Bot contacts or DMs become available. Device names and discovery broadcasts grant no access.

Compare the candidate's Host ID and full fingerprint with the other Host's own `bot-lan list` output. Then run `deepseekbot bot-lan admit <host-id> <public-key> --confirm` on each Host. Public keys may be command arguments. All active Bots become eligible through the existing Bot contact and message tools. To withdraw this Host's approval, use `deepseekbot bot-lan revoke <host-id> --confirm`; this also works for a previously admitted offline Host.

Each command returns one JSON document. Refusals include `confirm-required`, `network-host-invalid`, `network-admission-invalid`, `network-candidate-unavailable`, `network-identity-changed`, `network-admission-limit` and `network-admission-unavailable`. The authenticated operator route is `GET`/`POST /api/botharness/devices/lan-bots`; the unauthenticated LAN listener never serves this route. Discovery uses bounded IPv4 multicast advertisements, and candidates expire after 30 seconds without an advertisement. There is no outgoing message queue, automatic resend or reconnect replay. Turning off `device-lan` closes the LAN entry and discovery; it retains the explicit admission records.

### Encrypted LAN phone access

For model-free device-side qualification, `device-pair --link-file <trusted-private-link> --out <new-private-pairing.json> --confirm` runs the same encrypted enrollment as the phone. While waiting, the pairing process writes one `device-key-confirmation-required` JSON status to stderr containing only its public-key fingerprint. In another CLI process, compare all digits with `devices.pendingKeys[].fingerprint`, then approve the matching exact public key with `device-approve-key`; never approve merely by device name or list position. The final stdout contains only Host/device IDs and the output path; keys and credentials go only to the new private file. `device-probe --device-file <private-pairing.json>` then reads the real Host Feed through the mobile connection owner and reports only route kind and roster counts. `device-probe` also reports `feedRead` (`acknowledged`, `unsupported` for an older Host, or `unconfirmed` after a failed acknowledgement); only `acknowledged` confirms that the device owner recorded this read. `devices.devices[].feedReadAt` reads the first acknowledgement. It sends no DM and requires no model. Never pass a pairing link or device credential as a command argument.
`device-account-pair --account-file <private-account-session.json> --host-id <Connect-registration-id> --out <new-private-pairing.json> --confirm` runs the same authenticated account offer, client-side HTTPS identity retrieval and encrypted enrollment as the phone, without a fingerprint prompt. The session file is a private copy of the Connect account session (`clientId`, `subject`, `refreshToken`, optional `sessionId`); refreshing updates only this file. Never share it with another live client or pass tokens as arguments. The default Relay is the official service; `DEEPSEEKBOT_CONNECT_RELAY` selects an isolated test Relay. Connector observations do not prevent the attempt. Use `device-probe` afterward to prove an actual Host Feed read.

`deepseekbot device-lan enable --confirm` opens the restricted encrypted entry. `device-lan disable` closes LAN sockets and keeps the last port for the next enable. Device grants and Connect stay active. Both commands return one JSON status (`off` or `listening`, with the port). `devices` includes `lan` status and eligible routes. LAN starts disabled, and both the enabled state and last port survive a Host restart.

If enable returns `lan-port-in-use`, free the saved port and retry, or run `device-lan enable --confirm --allow-new-port` to allow a different port if the saved port is still busy. If the port changes, update the route on your phones. Other refusals include `confirm-required`, `lan-action-invalid`, `lan-listen-failed` and `lan-storage-unavailable`.

Use `device-offer --out <new-private-file>` and `device-approve-key --confirm -- <receipt> <public-key>` through the existing pairing owner. The installed app scans the code shown by the trusted Host and waits for exact phone-key approval. Public keys are safe arguments; links and credentials stay in protected files. See [the LAN contract](architecture/lan-phone-v1.md) for native build and network requirements.

### Phone route (Tailscale)

Bot settings → Devices → Pair a phone shows a three-step guide while a phone cannot reach this Host: install Tailscale, start and sign in, then publish the Host on the tailnet. The last step can run `tailscale serve --bg <port>` for you after a confirmation, or you copy the command and run it yourself. The same two operations from the CLI:

```bash
deepseekbot phone-route
deepseekbot phone-route-publish --confirm
deepseekbot phone-route-disable --confirm
```

`phone-route` returns `{routes}` with Tailscale availability, each route's readiness, the proposed `serveCommand`, and managed enablement/ownership. `phone-route-publish` explicitly enables managed publishing and restart recovery, returning `{published, changed, routes}`. On restart, it updates a still-owned mapping in place, preserving its HTTPS address and retaining the old mapping if publication fails. Status includes `staleRoutes` (URL and local target port) for unresponsive loopback proxies; checks are bounded and cached for five seconds, and unknown ownership never authorizes deletion. New publication keeps the Host port and chooses a free publishing port from 443, then 8443–8452; manual publications remain untouched; managed publishing chooses its own free route rather than adopting one. `phone-route-disable` turns off recovery and removes only a still-matching mapping created by this owner. It preserves pairings and other routes. Refusals are `confirm-required`, `tailscale-missing`, `tailscale-stopped`, `serve-other-target` (no candidate is free or configuration changed), `serve-needs-enable` (includes the Tailscale admin `enableUrl`), `serve-denied`, and `serve-failed`. A permission or tailnet HTTPS refusal requires the corresponding setup action; changing ports does not fix those refusals.

After `phone-route-disable`, phones cannot start new connections through the managed Tailscale route. Existing peer connections may stay open. Use `device-revoke` to disconnect a device immediately on every route.

Managed publication targets a dedicated ephemeral ingress bound only to `127.0.0.1`, which streams HTTP and WebSocket traffic to the Host. `routes.managed.trustedIngress` is true only while this listener is active and the exact owned Serve mapping still targets it with HTTPS enabled. Each Tailscale route reports `memberSignIn: "managed-tls" | "untrusted"`; readiness alone does not qualify password sign-in. Owned legacy mappings are retargeted in place, preserving their HTTPS address; manual mappings stay untrusted. Disable closes the listener as well as removing the owned mapping. Forwarded headers on the main Host port never establish trust.

`team-mode status` lists the same eligible member addresses as `members invite` and member pairing offers: direct TLS, Connect and trusted managed Tailscale. It excludes loopback, plain HTTP and unowned Tailscale routes, including when the browser's insecure HTTP exception is enabled. Suggested Client copy: **Member sign-in available** / **Publish with this Host to allow member sign-in** (Chinese: **可供成员登录** / **通过本 Host 发布后，成员才能登录**). Client rendering is a separate UI change. A Host-port label must read the loopback route URL; the final port in `serveCommand` is now the ingress target.

### Paired devices

Bot settings → Connections & devices lists paired devices, guides new invitations and revokes a device. `device-requests` reads pending receipts, public keys and full fingerprints without running route checks. The same Devices owner from the CLI:

```bash
deepseekbot devices
deepseekbot devices-watch --watch-seconds 10
deepseekbot device-requests
deepseekbot device-approve-key --confirm -- <receipt> <public-key>
deepseekbot device-offer --out /absolute/new-private-file
deepseekbot device-lan enable --confirm
deepseekbot device-lan disable
deepseekbot device-offer-status <receipt>
deepseekbot device-revoke <device-id> --confirm
```

`device-requests` includes a copyable `pendingKeys[].approveCommand` for each key awaiting approval. Compare the full fingerprint with the device display before running it. Approval accepts a lowercase hex or unpadded base64url public key. Offer receipts and device IDs can start with `-`. If a value is identical to a CLI option, place all flags before `--` and pass the values after it.

`devices-watch [--watch-seconds 10]` (1–60 seconds) opens the same live stream the Devices page follows and returns `{seconds, invalidations, initial, current}`: how many `resource/changed` events for `devices` the Host sent (a phone asking for approval, an approval, a pairing, a revocation or cleared invitations), and `{devices, pendingKeys}` before and after. Only the owner receives these events; it refuses with `host-query-unsupported` when the connection cannot stream.

`devices` returns `{host, devices, routes}`: this Host's pairing identity, every paired device with `id`, `name`, `pairedAt`, `lastSeenAt` and `revokedAt` once revoked, and the phone routes as `phone-route` reports them. Device credentials are never listed. `device-offer` opens a one-time offer for 10 minutes and writes its `deepseekbot://pair?…` link only to `--out`, a new file created with mode 0600 (an existing file is refused with `output-exists` before any offer opens); stdout carries `{receipt, expiresAt, routes, reachable, link: {path}}`. Open the link on the phone, or pair from the QR code in Devices instead; `device-offer` refuses without `--out` (`out-required`). The receipt names the offer without being able to redeem it. `device-offer-status` returns `state`: `pending` with `expiresAt`, `redeemed` with the new `deviceId`, `expired`, `refused` (a redemption with the wrong verifier used it up), `superseded` (more than 16 offers were open) or `unknown`; offers live in Host memory, so every receipt is `unknown` after a Host restart. `device-revoke` returns `{revoked, closedStreams, device: {id, name}}`; the device's next request is refused with `device-revoked` and its open streams close at once. Refusals: `confirm-required`, `device-unknown`, `device-already-revoked`, `receipt-required` and `usage`.

### Sign out every browser

```bash
deepseekbot host revoke-browser-sessions --confirm
```

This is the CLI form of **Settings → Connections & devices → Signed-in browsers → Sign out all**. A Host restart alone gives a new launch token but keeps browsers signed in: DSH signs each browser cookie with a key kept in the credential record `client-connection/browser-session`, and loads it once when Connection starts. This command removes only that record through the DSH credential provider (never by editing `$DSH_HOME/.credentials.yaml`), records the action in the Host audit log (`deepseekbot audit list`, setting `browser-sessions`, no secret) and restarts the Host. At the next start DSH creates a new key, so every existing browser cookie, including the one this command used, is refused with 401.

It returns `{revoked: {status, record, audited, signIn: {launchUrlFile}}}`. `status` is `restarting`, or `restart-required` when the Host cannot restart itself; browsers then stay signed in until you restart it. `record` is `removed`, or `absent` when there was no key yet. Sign in again with the new link: it is the `dsh web:` line of the Host's terminal output, or, when its output goes to a log, the private file `signIn.launchUrlFile` (`$DSH_HOME/botharness/launch-url`). Paired phones keep working: they use their own device credentials, revoked separately with `device-revoke`. API keys and other saved credentials stay.

Only the Host Owner can run it, from a Human's CLI or Settings. It is not a Bot tool: a Bot's Shell gets `cli-command-refused`, and the Host refuses a Bot caller with `permission-required`. Other refusals: `usage` (no `--confirm`), `browser-sessions-revoke-pending` (already running, wait for the restart), `credentials-unavailable`, `credentials-read-only` and `credentials-write-failed`.

### Subscription Engines

To store an engine alongside DSH models, see [Routing Groups](#routing-groups).

A PersonaBot's Orchestrator can run on a Subscription Engine instead of a DSH model: the Host drives the engine with the Human's own subscription on this computer (ADR-0353). Two engines are offered: Codex runs `codex app-server` signed in with ChatGPT, and Claude Code runs the Human's installed `claude` through the Claude Agent SDK signed in with a Claude subscription. The Bot signs in to its own Codex home and its own Claude config directory under `$DSH_HOME/botharness/engines`, so it never shares the Human's own login, CLAUDE.md, settings, MCP servers or hooks.

```bash
deepseekbot engine list
deepseekbot engine status [<account-id>]
deepseekbot engine approvals
deepseekbot engine tools <bot> [--query memory]
echo '{"path":"MEMORY.md"}' | deepseekbot engine tool <bot> memory_read --args-stdin
deepseekbot engine accounts
deepseekbot engine accounts --grantable
deepseekbot engine quota <account-id> [--refresh] [--json]
deepseekbot engine account-add codex|claude --name <name> --expected-revision <r>
deepseekbot engine account-rename <account-id> --name <name> --expected-revision <r>
deepseekbot engine account-remove <account-id> --expected-revision <r> --confirm
deepseekbot engine login codex
deepseekbot engine login codex --device-auth [--account <account-id>]
deepseekbot engine login <account-id>
deepseekbot engine login claude [--account <account-id>]
deepseekbot engine login claude [--account <account-id>] --code-stdin < <code-file>
deepseekbot engine login-cancel <account-id>|codex|claude
deepseekbot engine models <account-id>|codex|claude
deepseekbot engine use <bot> codex --role orchestrator [--account <account-id>] [--model <id>] [--effort <level>] [--fallback on|off]
deepseekbot engine use <bot> claude --role orchestrator [--account <account-id>] [--model <id>] [--effort <level>] [--fallback on|off]
deepseekbot engine use <bot> none --role orchestrator
deepseekbot engine use <bot> codex|claude|none --role assignment [--account <account-id>] [--model <id>] [--effort <level>]
```

`engine list` returns `{engines: [{engine, displayName, available, reason?}]}`; `engine status` adds `installed`, `version` and `login` (`chatgpt` for Codex, `subscription` for Claude Code, `api-key`, `signed-out` or `unknown`) and lists `selections` as `{botSlug, role, engine}`. `reason` is `not-installed`, `signed-out`, `not-subscription` or `login-unknown`. A Cloud or VPS Host (`subscriptionEngines: false`, or `DEEPSEEKBOT_HOST_KIND=cloud|vps`) lists no engines. `engine login codex` starts `codex login` for the Bot's Codex home and `engine login claude` starts `claude auth login --claudeai` for the Bot's Claude config directory on the Host computer; both return `{engine, started, url?}`. Finish the sign-in in the browser with the ChatGPT or Claude subscription account. `engine use` returns `{bot, role, engine, fallback?, model?, effort?}`; `none` clears the explicit engine choice and restores the Bot’s Orchestrator Model Choice, which can be a Routing Group. Before a turn the Host reads the engine's account and refuses anything but a subscription: a ChatGPT login for Codex, and for Claude Code an account with a subscription type whose key source is `none` (`engine-not-subscription`, `engine-signed-out`). Claude Code runs with no setting sources, `--strict-mcp-config` and every provider key variable removed; a turn whose `init` reports an API key stops. Claude Code's `canUseTool` requests become the same tool approval cards as Codex approval requests, and the answer returns to Claude. The engine reaches Bot tools through a loopback MCP gateway whose token is bound to the Bot, the Session and the Channels authorized for the current turn. The engine’s final text is private. Refusals: `unknown-bot`, `unknown-engine`, `engine-unavailable`, `invalid-input` and `usage`.

With steer enabled for a DM or Group mention, the existing send commands deliver an update to an active Codex turn, or interrupt Claude Code and continue in the same Session. A Codex refusal leaves the Inbox Admission pending for the next turn. Read `session-transcript <bot-id> --session <session-id>` to see when each input arrived. The Bot should pass the trusted `source_event_id` to `bot_send_message` so each reply goes to its originating Channel.

A new engine thread starts with bounded context from the Bot’s existing Session, including its current compaction summary when available. Later turns resume the engine thread. After clearing an explicit engine choice, a DSH target can continue in the same Session with the engine turns in its history.

An Orchestrator engine process closes after 30 idle seconds. An Assignment engine process closes when its work settles, before it releases its slot in the Host's Assignment Concurrency Limit. The next DM or Assignment Request resumes the saved native ID. If the engine reports that the native session is gone, the Host rebuilds an Orchestrator from its Bot Inbox, recent messages from the current Channel, Memory and saved Session context. Assignment recovery uses its Directory entry, saved Requests and Session events. Read `session-transcript <bot-id> --session <session-id>` to see the rebuild notice. If required Assignment records are missing, `assignment` shows the failure when the Directory entry is available, and the Orchestrator receives a failed Assignment Report in its Bot Inbox.

The Host Owner and Humans with `modelSources.manage` can list, add, rename, remove and sign in to subscription accounts. Each Codex or Claude Code account has its own Bot-owned config directory. Existing choices and the engine names `codex` and `claude` still resolve to their original directories, under account IDs `codex-default` and `claude`. Read `revision` from `engine accounts` before changing the list. A stale revision returns `engine-account-conflict`. A Bot selection, Model Preset or Routing Group that uses the account prevents removal with `engine-account-in-use` and the references. Successful removal also deletes the account’s local home. Use the named account ID for status, models and login, and `engine use --account` to choose it for either Bot role. Sign-in state, model cache and quota belong to the account. A removed or missing account returns `engine-account-not-found`. Switching accounts starts a new native thread with the existing DSH Session context.

Use `engine accounts --grantable` to list the accounts granted to the signed-in Human, for example when choosing IDs to delegate to another Host Role. This view skips subscription status probes.

`engine accounts` includes cached quota and, after a provider read reports it, the full sign-in email for callers with `modelSources.manage`. `engine quota <account-id>` returns the cached quota for an account visible to the caller. With `--refresh`, the Host reads the provider in that account's own home. Refresh requires `modelSources.manage`, shares concurrent requests for the same account, and reuses the result for 30 seconds. A provider read has a 15-second deadline. It returns `ok`, `unavailable`, `signed-out` or `timeout`.

Quota includes the reported five-hour `session` and `weekly` windows, each with `remainingPercent`, `resetsAt` and `windowMinutes` where available. An absent value is unknown. `observedAt` identifies the last observation, `source` is `live` for a refresh or `turn` for a Turn event, and `limitedUntil` is present while a known account hold applies.

Use `engine login-cancel <account-id>` after closing the browser sign-in tab. It requires `modelSources.manage` and returns `{"cancelled":true}` once the Host has stopped the pending process and you can retry. It returns `{"cancelled":false}` if the account has no pending sign-in. Use `codex` or `claude` for the default account.

To sign in to Codex from a different device, run `engine login codex --device-auth` with the same `--account` you want to sign in to. Enable device code authorization in ChatGPT security settings. Open the verification URL and enter the one-time code printed on stderr before it expires. The command waits for the Host to verify the sign-in and writes one JSON result to stdout, including with `--json`. Success returns `{"engine":"codex","status":"completed"}`. Expiry, cancellation and other failures return `engine-login-expired`, `engine-login-cancelled` and `engine-failed`, respectively. To stop the pending Host process, run `engine login-cancel <account-id>` from another terminal. In Model providers, choose **Sign in on another device** on the Codex account.

Like the Claude Code and Codex CLIs, the Host does not put its own time limit on browser sign-in: it stays pending until the engine finishes or you run `engine login-cancel`. If sign-in has ended before you submit a Claude Code authorization code, start sign-in again to get a new code.

If the Claude browser callback cannot reach the Host and the browser shows an authorization code, use **Paste authorization code** in Model providers or run `engine login claude --code-stdin` with that code on stdin. Use the same `--account` as the sign-in command. A running Claude Code login must request a code on stdin. The Host returns `engine-code-not-requested` if the CLI has not offered the prompt and `engine-login-not-pending` if sign-in has ended or has not started. Success returns `{"submitted":true}` once stdin accepts the code. Check `engine status` for the sign-in result.

`engine models codex|claude` asks the signed-in engine which models its subscription offers and returns `{engine, models: [{id, name, description?, efforts: [{id, name}], defaultEffort?, isDefault?}]}`: Claude Code from the Agent SDK `supportedModels()` (aliases such as `default`, `sonnet`, `opus`, `haiku` with effort `low` to `max`), Codex from app-server `model/list` (hidden models left out). The Host starts the engine without the Bot tool gateway for this, refuses a login that is not a subscription the same way as a turn, and keeps the list for five minutes. `engine use <bot> <engine> --model <id> [--effort <level>]` makes the Orchestrator run on that model and effort: Claude Code gets them as the query `model` and `effort`, Codex as `thread/start` `model` and `turn/start` `model` and `effort`. The Host checks them against `engine models` first (`unknown-model`, `unknown-effort`); `--effort` without `--model` applies to the engine's default model. `engine use` returns them and `selections` lists `model` and `effort`; leaving them out returns the Bot to the engine's own default. A live engine Session that started on another engine, model or effort is closed before the next turn and resumes the same engine conversation with the new choice.

`engine use <bot> <engine> --role assignment` runs the Bot's Assignments on an engine, chosen separately from its Orchestrator, so an Orchestrator on Claude Code can delegate to a DSH model and a DSH Orchestrator to Claude Code or Codex; `none` returns them to their DSH model. `selections` lists the role, and `--fallback` belongs to the Orchestrator only. Each engine Assignment Session opens in its Workspace Grant's `primaryCwd` and keeps its native session for the next request. Claude Code runs it in `acceptEdits` mode, so edits inside the Grant go ahead and anything else (commands, files outside the Grant) asks the Human through the usual tool approval card; Codex runs it in its `workspace-write` sandbox rooted at the Grant. The gateway offers the Assignment only `report_to_orchestrator`, binds it to no Channel and refuses any Channel or destination argument. A report reaches the Orchestrator exactly as from a DSH Assignment, and an engine Assignment whose turn ends without reporting has its final text forwarded as a completed report marked unreported. To redirect running work, use `bot-tool <bot-id> send_assignment_request --args-stdin` with `{"session_id":"<assignment-session-id>","mode":"next-step","text":"Use the existing export format."}`. Codex steers the active turn. Claude Code and Codex after an explicit steer refusal interrupt the current turn and continue in the same Session with the request as input. The Orchestrator receives one terminal report for the steered work.

With an online local Host, `model-preset-create` and `model-preset-update` accept `--orchestrator-engine codex|claude` with optional `--orchestrator-engine-account`, `--orchestrator-engine-model` and `--orchestrator-engine-effort`. Use the corresponding `--assignment-engine`, `--assignment-engine-account`, `--assignment-engine-model` and `--assignment-engine-effort` for the Assignment model. Keep the DSH routes in the preset for use when that role runs on DSH. `model-preset-update --<role>-engine none` removes that role’s engine from the preset. `model-preset-apply` makes the Bot follow the preset’s engines live; the Bot keeps no copy, and its fallback preference stays. Check the applied models and effort with `engine status`.

Subscription quota comes only from what the engine reports during a turn (Codex `account/rateLimits/updated`); no OAuth token is read. `engine status` adds `quota: {usedPercent?, resetsAt?, limitedUntil?, observedAt}` to an engine that has reported one, and lists `fallback` on each selection; the Session list and Session detail show the same quota. When a turn reports the subscription is used up, the Bot stops (`ENGINE_LIMIT`), posts a limit card with the reset time and a one-tap switch to its API model, and later turns are refused without starting the engine until the reset. With `--fallback on`, chosen beforehand, the Bot instead continues on its own Orchestrator Model Choice (an exact route or a Routing Group, so Model Fallback continues from there) with a Model Switch Notice, and returns to the engine at the first turn after the reset. Without it nothing falls back to metered billing. `engine use` resumes a Bot paused by a subscription limit; `engine use <bot> none` is the CLI form of the card's switch.

Bot summaries from `list` carry `orchestratorRunner: {engine, displayName, account?, model?}` for the selected Orchestrator engine; the Host supplies its name, last known account label and the model the engine last reported, and omits the field for DSH models.

Claude Code and Codex shells can resolve the managed `deepseekbot` command on Windows, macOS and Linux. In a Bot's Orchestrator Session, run it from the main agent's active Shell tool call while processing a Human DM. Requests from subagents or finished Shell calls return `agent-context-expired`. Grant changes apply to subsequent requests in the open Session. Writes use the existing operation approval.

When Codex asks to run a command or change files that need permission (Codex runs the Orchestrator in the Bot's own empty folder, so writing outside it asks), the Host posts the usual tool approval card in the Channel the turn came from and writes `approval/asked` and `approval/decided` into the engine's Session. `engine approvals` returns `{approvals: [{botSlug, sessionId, channelId, messageId, toolName, input, expiresAt}]}` for the cards engine Sessions are waiting on; answer one with `tool-approval-decide <channelId> --message-id <messageId> --outcome allowed-once|allowed-always-tool|rejected`. Approve lets Codex run it, a rejection is returned to Codex as a decline. `allowed-always-tool` saves a rule under Codex's own tool name (`shell` for commands, `apply_patch` for file changes), listed by `tool-approval-rules`, and later requests for that tool in the same scope are approved without a card. While a card is open, `session-transcript` reports `engine.state` `waiting-approval`.

The gateway lists only `bot_send_message`, `channel_read`, `inbox_resolve`, `tool_search` and `tool_call`, so the engine's context stays small. Every other Bot-layer tool loads on demand: `tool_search` takes keywords or `select:<name>,...` and returns matching tools with their `input_schema`, and `tool_call` runs one by `name` and `arguments`. The catalog holds the Orchestrator's Bot tools (Channel actions and history, Inbox, Assignments, Groups, schedules, GenUI cards, Memory branches), the engine-only Memory tools `memory_list`, `memory_read` and `memory_write` (confined to the Bot's Memory folder by the same path rules as the Memory commands: never `.git`, and `memory_write` writes only `.md` files), Todo, and the Bot Browser and Computer when the Bot's Browser or Computer Access is on. DSH generic tools (shell, files, web) are never listed or found; the engine uses its own. A call runs the existing tool inside the engine Session with the same checks as a DSH Agent: the Session must still belong to the Bot, a tool that needs Human approval (for example `bot_create`) and the first Browser or Computer action of a Session post the usual approval card (`always allow` works as for DSH). The gateway allows the Channels of this turn’s accepted Source Events, including steered messages. The Bot must still be a member of the destination Channel. The gateway refuses out-of-scope `channel_id` values and destination arguments such as `bot_id`, including inside `tool_call` arguments. `engine tools <bot>` returns the same catalog the engine searches (`{tools: [{name, description}]}`, or with `--query` the matches and their `input_schema`); `engine tool <bot> <name> --args-stdin` runs an engine-only tool (`memory_*`, Todo, Browser, Computer) without the model and returns `{bot, tool, result}`. Run the other Bot tools without the model with `bot tool`. Credential requests (`ask_secret` and the `secret_*` tools) are not offered to engines yet.

### Desktop presence

While a desktop or web Client is in use, the Host holds Bot reply pushes to phones so the phone stays quiet. Approvals, questions and private-input requests still push at once. A Client counts as active while its window is visible and it saw input in the last 10 minutes; it renews a 90-second lease every 30 seconds. One minute after the window is hidden (or the screen locks), or after 10 minutes without input, the Client reports idle. When no Client is active, replies that are still unread push to phones. A reply read on the desktop in the meantime never pushes.

```bash
deepseekbot presence-status
deepseekbot presence-report --client-id <id> --active
deepseekbot presence-report --client-id <id> --idle
```

Both return `{active, clients, leaseMs}` from `/api/botharness/presence`. `presence-report --active` holds replies for one 90-second lease, as a Client would; `--idle` drops that Client at once. A `--client-id` is 1–128 letters, digits, `_` or `-`. Refusals: `presence-invalid-input`, `presence-client-limit` (64 active Clients) and `usage`.

### Connect a selected browser Client

Keep the target browser open. `connection-clients` lists registered Clients on the serving Host; select the intended `id` explicitly. Prepare an invitation on the Remote Host with `device-offer --out <private-file>`, then securely place that file on the CLI machine. Links never belong in arguments, chat or stdout.

```bash
deepseekbot connection-clients
deepseekbot connection start --client-id <id> --connection-id <attempt> --link-file /absolute/private-link
deepseekbot connection status --client-id <id> --connection-id <attempt>
deepseekbot connection confirm --client-id <id> --connection-id <attempt> --fingerprint '<full Host fingerprint>' --confirm
deepseekbot connection cancel --client-id <id> --connection-id <attempt>
```

`--link-file -` reads stdin. Compare the full Host fingerprint independently before confirming. When status is `approve-device`, the Remote Host has a pending incoming computer relationship from the serving Host, not a device request, so `device-requests` stays empty. On the Remote Host, run `relationships list`, compare the status `deviceFingerprint` with the serving Host's `connect-status` encryption fingerprint, then run `relationships approve <id> <peer-public-key> --confirm` with that relationship's `peer.publicKey`. The status reply includes this step as `nextStep`. Poll status until `connected`: `saved: true` alone is insufficient; the selected Client must read the Host Feed. An empty Channel list is valid. Credentials stay in that browser's origin-local storage; other Clients receive no enrollment.

States are `connecting`, `verify-host`, `approve-device`, `connected`, `failed` and `cancelled`; failures include a coded `code`. Reusing an attempt ID with the same link reads the existing attempt; a different link is refused. Up to 16 attempts are retained for the mounted Client control session. An accepted attempt lasts at most five minutes. Closing/reloading the Client or losing its relay registration cancels unfinished enrollment. Expired commands cannot start an attempt. Cancellation after `saved: true` keeps the already saved Remote Host; remove it explicitly if desired. Offline/stale targets refuse instead of saving in the CLI or Host. This command does not authorize Tob to compare identities or approve devices.

### Manage computers on a selected browser Client

```bash
deepseekbot connection-hosts --client-id <id>
deepseekbot connection-host <host-id> inspect --client-id <id>
deepseekbot connection-host <host-id> test-route <origin> --client-id <id>
deepseekbot connection-host <host-id> remove --client-id <id> --confirm
deepseekbot connection-host <host-id> revoke-device <device-id> --client-id <id> --confirm
deepseekbot connection-host <host-id> stop-route lan --client-id <id> --confirm
deepseekbot connection-host <host-id> plan-stop-route private-tunnel --connection-route-id quick --client-id <id>
deepseekbot connection-host <host-id> stop-route private-tunnel --connection-route-id quick --expected-route-revision <revision> --client-id <id> --confirm
deepseekbot connection-host <host-id> plan-stop-route lan --client-id <id>
deepseekbot connection-host <host-id> stop-route lan --handover <trusted-origin> --client-id <id> --confirm
deepseekbot connection-host <host-id> stop-route lan --confirm-disconnect --client-id <id> --confirm
deepseekbot connection-host <host-id> plan-revoke-device <device-id> --client-id <id>
deepseekbot connection-host <host-id> plan-sign-out --client-id <id>
deepseekbot connection-host <host-id> sign-out --client-id <id> --confirm
deepseekbot connection-host <host-id> read-operation --client-id <id>
deepseekbot connection-host <host-id> read-previous-operation --client-id <id>
deepseekbot connection-host <host-id> select-route <origin-or-automatic> --client-id <id> --confirm
deepseekbot connection-host <host-id> order-routes <first-origin> [next-origin ...] --client-id <id> --confirm
deepseekbot connection-host <host-id> order-routes default --client-id <id> --confirm
```

`select-route` persists the preference in the selected browser’s existing Host record before switching after active requests finish. A manual origin must already be eligible and never silently fails over. Pass `automatic` to use the saved fallback order without widening route eligibility. `connection-hosts` reports saved preference, pending switch and actual current route separately. An unreachable route carries a `reason` when the probe knows why: `timeout`, `refused`, `no-route`, `host-not-found`, `tls`, `offline`, `computer-offline`, `dropped` or `host-error`. `test-route` returns the same `reason` with `verified: false`. Only this Client/Host is affected; mobile connection details use the same HostClient behavior and their own canonical persistence owner.

`order-routes` saves eligible addresses in the order given, with unlisted addresses following in default order. Pass `default` to restore LAN, Tailscale, then Connect. A pinned route takes precedence until you return to automatic. Read the resulting ordered list with `connection-hosts`.

`plan-*` reads the named Host before changing anything and reports whether the operation can disconnect this Client. Choose `--handover <trusted-origin>` to verify an existing alternative, explicitly save that Client’s manual route preference, wait for its active connection and read back the exact Host before writing. Without a usable alternative, `--confirm-disconnect` acknowledges loss of access; `--confirm` remains required. Stopping a private route requires its `quick` or `custom` ID and preserves other routes. Sign-out uses that Host’s account owner; relationship disconnection and individual device revocation keep their separate effects.

For a private route, first use `plan-stop-route` and pass its configuration revision unchanged with `--expected-route-revision`. Re-plan after a configuration change or Host restart; never substitute a newly inspected revision for the one confirmed. The Host atomically refuses a changed configuration before stopping it. A mismatched, absent or legacy unqualified revision cannot settle an uncertain private stop.

Stopping LAN closes its sockets. On Hosts running Tobs 1.8.1 or later, stopping a private route also closes direct peer connections negotiated through that route. On older Hosts, these peers may stay open. Use `connection-host … revoke-device` to disconnect a device immediately on every route.

An uncertain write is atomically recorded in a versioned execution index under the selected Client’s existing HostStorage owner before transmission and is never replayed. Reloading retains the guard. A shared Web Lock covers preparation, one write and acknowledgement; missing Web Locks refuse dangerous writes. `read-operation` fresh-reads the guard under the same lock, uses the same authenticated Host owner and clears only the matching generation after observing completion. For a pending self-revoke, a `device-revoked` refusal from the pinned Host for that exact grant confirms `outcome: "revoked"`. An unchanged result, an unrelated refusal, or a network failure remains unknown. Recover access through an already trusted route, then read back. `read-previous-operation` explicitly lets a new independent grant read the outcome of an older grant’s operation through the same pinned Host, without inheriting or resending it; a different Host key refuses. At most 32 unresolved execution records are retained before further writes refuse. Loaded Channels and messages stay available while offline. These Client operations do not stop foreign Tailscale mappings or unrelated Host processes.

New execution records remain separate from SavedHost credentials. Older open pages cannot safely manage the new index format and fail closed; reload the target browser Client before connection changes or readback. Use a current Client to resolve outstanding records before rolling code back. Never delete unknown execution records to make an older page writable. Legacy referenced operations remain readable.

These commands use the existing selected-Client control channel and the same management adapter as the Connections dialog. Lists expose Host identity, name and actual route observations, never credentials or private keys. `inspect` uses that browser's paired authorization on the target Host to read devices and stoppable routes. `remove` deletes this browser connection only, preserving Host data and grants (**Remove from this browser** in Connections & devices also revokes this browser's own grant; run `revoke-device` first for the same result); `revoke-device` revokes the named device on the target; `stop-route` disables only that target's LAN listener or private Tunnel. Stopping the active route or revoking the current device may interrupt the reply: an unacknowledged action is not a success and needs a fresh status check. Unknown Hosts/routes/devices, stale requests and unconfirmed writes are refused. Account grouping does not rewrite sign-in/sign-out provenance or grant management permissions.

### Models, usage and activity

```bash
deepseekbot model-catalog
printf '%s' "$PLAN_JSON" | deepseekbot model-plan-set <bot-id> --plan-stdin
deepseekbot model-plan-customize <bot-id> --orchestrator-provider deepseek --orchestrator-model deepseek-reasoner
printf '%s' "$ASSIGNMENTS_JSON" | deepseekbot model-plan-assignments-set <bot-id> --plan-stdin
deepseekbot model-plan-inherit <bot-id>
deepseekbot model-plan-reset <bot-id> --slot main|sub|all
deepseekbot model-preset-update <preset-id> --name Nightly --orchestrator-effort high
deepseekbot model-presets --include-usage
deepseekbot model-preset-sub <preset-id>
deepseekbot model-preset-sub-set <preset-id> --expected-revision <revision> --plan-stdin < sub.json
deepseekbot model-plan-sub <bot-id>
deepseekbot model-plan-sub-set <bot-id> --expected-revision <revision> --plan-stdin < sub.json
deepseekbot model-preset-delete <preset-id> --expected-revision <revision> --confirm
deepseekbot model-groups
deepseekbot model-group <group-id>
printf '%s' '{"members":[{"kind":"model","provider":"opencode-go","model":"deepseek-v4.1-flash"},{"kind":"model","provider":"deepseek","model":"deepseek-v4.1-flash"}]}' | deepseekbot model-group-create --name Flash --members-stdin
deepseekbot model-group-update <group-id> --name Fast [--members-stdin] [--expected-revision <group-revision>]
deepseekbot model-group-delete <group-id> [--expected-revision <group-revision>]
deepseekbot model-plan-customize <bot-id> --orchestrator-group <group-id>
deepseekbot home-model-set --provider <provider-id> --model <model-id> [--orchestrator-effort <effort>] [--expected-revision <default-revision>]
deepseekbot home-model-set --group <routing-group-id> [--orchestrator-effort <effort>]
deepseekbot model-preset-apply <bot-id> --preset <preset-id> [--expected-revision <plan-revision>] [--preset-revision <preset-revision>] [--keep-overrides]
deepseekbot overview-usage --period week
deepseekbot overview-memory
deepseekbot activity-overview
deepseekbot channel-activity-today
deepseekbot bot-usage <bot-id> --start 2026-10-01 --end 2026-10-14 [--purpose assignment] [--model <m>] [--provider <p>]
deepseekbot bot-session-usage <bot-id>
deepseekbot bot-activity-history <bot-id> [--before 2026-10-14] [--weeks 26]
deepseekbot group-activity <group-channel>
```

`model-preset-sub` returns the stored `sub` and its revision for any preset, including `default`. To replace both the choices and the default, send one JSON object on stdin to `model-preset-sub-set`:

```json
{
  "choices": [
    {
      "kind": "model",
      "provider": "opencode-go",
      "model": "example",
      "allowedEfforts": [""],
      "defaultEffort": ""
    },
    { "kind": "group", "group": "routing-group-id" },
    {
      "kind": "engine",
      "engine": "codex",
      "accountId": "codex-work",
      "model": "gpt-5.4",
      "effort": "high"
    }
  ],
  "default": {
    "kind": "engine",
    "engine": "codex",
    "accountId": "codex-work",
    "model": "gpt-5.4"
  }
}
```

Use IDs from `model-catalog`, `model-groups`, `engine accounts`, and `engine models <account-id>`. The default references one choice by kind and identity. API model choices use `defaultEffort`, with `""` for the provider default. Routing Groups can omit effort or use `allowedEfforts` and `defaultEffort` shared by their reasoning members. A Subscription Engine choice saves one `effort` and can include a `note`. Omitted account, model, or effort fields use the corresponding engine defaults.

`model-plan-sub` reads a Bot's own Model Plan and its revision. `model-plan-sub-set` replaces the choices and default using the same stdin format as `model-preset-sub-set`. Use an empty `choices` array and `default: null` to follow the Bot's Orchestrator. Apply a preset or save a Bot Model Plan first if the Bot follows the Profile default.

For one save of the main route and sub choices, pass `{"orchestrator":{...},"sub":{...}}` to `model-plan-set --plan-stdin`. You can use `orchestratorGroupId` in place of `orchestrator`. For `model-preset-create`, supply the name and main route with flags and pass `{"sub":{...}}` to `--plan-stdin`. To change only the sub choices with `model-preset-update`, leave out the main-route flags so an existing Routing Group stays; add them only to set or replace the main route. Omit legacy Assignment fields and flags when supplying `sub`.

Send `{"choices":[],"default":null}` to follow main. Writes require `models.configure` and the applicable model and Subscription Engine account grants. An existing Assignment Subscription Engine appears as the default engine choice after migration. Keep that choice in the replacement list to retain it. Omitting it removes it from the preset. A sub write also closes legacy Open Assignment mode. Already-applied Bot plans and existing Assignments keep their saved choices.

`list_assignment_models` returns permitted sub choices and their default. Each engine choice includes the account name and shows `restingUntil` while quota is exhausted. Omit the selection in `create_assignment` to use the default. To select a listed engine explicitly, pass `"engine":"codex","account_id":"codex-work","model":"gpt-5.4"` along with the usual Assignment arguments. Pass only the identity fields present in that choice. The Host uses the saved effort and refuses unlisted or ungranted choices. A resting API model or engine account returns `assignment-choice-resting`; Routing Groups retain their ordered fallback.

`model-preset-create` also accepts `--plan-stdin` against an online Host. Stdin is either `{"assignmentModels":[...]}`, which keeps allowed models, reasoning efforts and notes, or the `{"sub":{...}}` choices described above. Creation and update forward the complete policy through the same Host bridge as the mobile editor; neither silently reduces it to the default model.

`model-catalog` lists the models the Host can run and the Profile default, as the model pickers do. `model-plan-set` replaces a Bot's whole plan with stdin `{"orchestrator":{...},"assignmentDefault":{...},"assignmentModels":[...]}`; `model-plan-assignments-set` takes the same object without `orchestrator`, and needs a Bot that already has its own plan: for a Bot that follows the Profile default it fails with `Apply a Model Preset first`, so use `model-plan-set` or apply a preset first. Both also take `assignmentGroups`, `assignmentDefaultGroupId` and `assignmentGroupOptions` for Routing Groups, and `model-plan-set` takes `orchestratorGroupId` in place of `orchestrator`. A route is `{"provider","model","reasoningEffort"?}` and an Assignment model is `{"provider","model","allowedEfforts":[...],"defaultEffort","note"?}`. `model-plan-customize` changes only the Bot’s Orchestrator; it becomes the Bot’s own main slot while the sub keeps following its preset. `model-plan-inherit` drops the Bot's own model so it follows the Profile default.

A Bot follows its Model Preset live. It stores the preset id and only the slots it sets itself (`main`, `sub`). When the preset changes, every Bot on it uses the new models from its next turn, including running and automatic Sessions; nothing is restarted. `model-plan` shows `presetId` and `overrides`, the slots the Bot sets itself through its own routes or its own Subscription Engine selection. `model-plan-reset <bot-id> --slot main|sub|all` drops those slots so they follow the preset again. `model-preset-apply` links the Bot to another preset and drops its own slots; add `--keep-overrides` to keep them. `model-plan-customize`, `model-plan-sub-set`, `model-plan-assignments-set` and `model-plan-set` write only the slots they change. A Bot whose preset is deleted follows the Default preset. Plans copied by older versions are converted at Host startup: slots equal to their source preset follow it, other slots stay as the Bot’s own. `model-preset-update` changes a preset's name or routes; flags you leave out keep the current values, except that any `--orchestrator-provider`, `--orchestrator-model` or `--orchestrator-effort` flag replaces an Orchestrator Routing Group with that single route (a name-only update keeps the Routing Group), and an optional `--plan-stdin` `{"assignmentModels":[...]}` replaces its Assignment models. The Host validates every route against its catalog. Plan and preset writes check a revision: `--expected-revision` makes that check explicit; without it the command reads the current revision first, like `memory-save` does with `--expected-head`. A plan changed meanwhile fails with the Host's `invalid-input`.

### Routing Groups

A **Routing Group** is a named, Host-wide, ordered list of members. Use a DSH route `{"kind":"model","provider":"<provider>","model":"<id>"}` with optional `reasoningEffort`, a nested Routing Group `{"kind":"group","id":"<id>"}`, or a [Subscription Engine](#subscription-engines) `{"kind":"engine","engine":"codex"}` with optional `model`, `reasoningEffort` and `accountId`. Use `codex` or `claude` for `engine`. `engine models codex|claude` lists models and their supported effort levels. Use the resolved model ID for Claude Code when the list reports one. A saved member with no model follows the subscription’s current default.

```bash
printf '%s\n' '{"members":[{"kind":"engine","engine":"codex","model":"gpt-5.4","reasoningEffort":"high"},{"kind":"model","provider":"deepseek-official","model":"deepseek-v4-pro"}]}' |
  deepseekbot model-group-create --name "Daily routing" --members-stdin
```

`model-group-create` and `model-group-update` read `{"members":[...]}` from `--members-stdin`. The Host checks unique names and members, registered DSH models, known engine IDs and nested Routing Groups. A Routing Group with a cycle or with no expanded DSH model is refused (`routing-group-cycle`, `routing-group-empty-group`). An engine can be first. The expanded Routing Group still needs a DSH model. An engine member’s explicit reasoning effort requires a model ID. The Host validates a new effort against the signed-in engine’s catalog and refuses unsupported levels. A saved member whose model was removed remains editable.

`model-groups` lists the saved members and current DSH route rests. `model-group <id>` returns the saved `group.members` in order and the deduplicated DSH `routes` it expands to. `model-group-delete` refuses in-use Routing Groups (`routing-group-in-use`). Run `model-plan-customize <bot> --orchestrator-group <id>` to select a Routing Group. The plan keeps a DSH route in `orchestrator` and the selected Routing Group in `orchestratorGroupId`. Selecting a single route clears the Routing Group. Routing Group writes check the revision like presets do.

On a local Host with Subscription Engines enabled, the Orchestrator picks the first non-resting target in a mixed Routing Group at each turn. The Host checks DSH candidates against the owner's role and credential readiness. Engine candidates use the subscription sign-in checks and the optional model ID saved on the member. A member’s explicit reasoning effort takes precedence over the Routing Group’s shared effort, which applies only if the engine model offers that level. The picker offers a Routing Group only when every route is allowed. Mixed Routing Groups are available to the local Host owner. An explicit Orchestrator `engine use` choice takes precedence and keeps its own `--fallback` setting.

When a target in a mixed Routing Group hits its limit, the Orchestrator continues the same request on the next ready target in the same DSH Session. The continuation uses the Session history, including completed tool calls and results. It skips targets already tried for this request and suppresses a second reply to the original Source Event if one was already sent. A new engine thread receives a bounded copy of the Session context. Engines rest Host-wide until the reported reset, or for one hour when the engine gives no reset. Read engine rests in `deepseekbot engine status` under `quota.limitedUntil` and DSH rests in `deepseekbot model-groups`. Read the switch notice in `deepseekbot channel-timeline <channel>`. When every target is resting, the Channel gets a limit card with `turnStop.routingGroup` and `turnStop.rests`, ordered by reset time. Send a message after the first reset or customize the Bot's plan with a ready route.

In a DSH-only Routing Group, a spent quota, refused credential or rate limit that outlasts the retry wait uses the existing route fallback. The Host records the switch on the Channel as `modelSwitch: {botSlug, botName, sessionId, from, to, reason, until?}`. A switch notice is silent and never counts as unread.

`--assignment-models open` on `model-preset-create`, `model-preset-update`, `model-plan-set` and `model-plan-assignments-set` opens Assignments to any model: the Orchestrator may create an Assignment, and an Assignment may start a Subagent, on any model the Bot owner's role allows whose provider has an API key. The Assignment default is still required and still used when no model is named. `--assignment-models listed` returns to the Assignment model list. `model-plan-assignments-set` and `model-preset-update` keep the current choice when the flag is left out; `model-plan-set` replaces the whole plan, so leaving it out returns the Bot to the listed models. `list_assignment_models` and `list_bot_subagent_models` then also return `openModels` with each model's catalog name and efforts.

`model-plan-assignments-set` also reads `"assignmentGroups":["<group-id>",...]` and an optional `"assignmentDefaultGroupId"` from one of them; an empty list clears them, and leaving the field out keeps the current Routing Groups. Every route in each Routing Group must be allowed for the Bot owner's role. `create_assignment` then accepts `group` in place of `provider`/`model`, and without either it uses the default Routing Group. The Assignment starts on the Routing Group’s first member that is not resting, is allowed and has a ready credential, and keeps the Routing Group for its whole life: when that route runs out, the failed Turn closes, the Session moves to the next usable member with one `modelSwitch` notice in the Bot's DM, and the Host continues the work in a new Turn. Each later request for a mixed Routing Group (`send_assignment_request` without a model) starts on the first available member, including any earlier member whose rest has ended. When every member rests, `create_assignment` is refused and names each route with its reset. `list_assignment_models` returns `assignmentGroups` with both DSH and engine members and adds `restingUntil` when a member is resting. Call it with `deepseekbot bot-tool <bot> list_assignment_models`. To use an explicit Routing Group, call `deepseekbot bot-tool <bot> create_assignment --args-stdin` with the usual arguments and `"group":"<group-id>"` in the JSON. A mixed Routing Group supersedes the Bot's direct Assignment engine choice for that Session. Use `assignment <bot> --session <session-id>`, `session-transcript <bot> --session <session-id>`, and `channel-timeline <channel>` to read the outcome.

DSH Subagents start on the first usable DSH member of an authorized Routing Group. `list_bot_subagent_models` lists those members under `groups`, and `bot_subagent` and `bot_subagent_fork` accept the Routing Group ID. A running DSH Subagent keeps its selected route.

Online, the Host checks `models.configure` for `home-model-set`, Routing Group writes, Model Preset writes, `loadouts` / `loadout-default-set` / `loadout-template-save` / `loadout-template-delete`, and `idle-compaction` / `idle-compaction-set` / `compaction-threshold-set`, and `team.settings` for `messaging-defaults` / `messaging-defaults-set`. The built-in Admin has both by default. `host-preferences`, `host-preferences-set` and `settings-set botharness-client` stay Owner-only. The approval reviewer commands require `approvals.reviewer`, which only the Owner can grant and the built-in Admin cannot hold. `model-presets --include-usage` reports usage counts and Bot names visible to the caller. Supply the listed preset revision and `--confirm` to delete it. Bots on that preset switch to the Default preset and keep the slots they set themselves. Applying a preset continues to require the existing Bot-management and model-use permissions.

Read the pinned preset with `deepseekbot model-default`. Run `deepseekbot model-default --migration-dry-run` against the old Host before upgrading to preview its planned initial values without writing. Against an upgraded Host it reports `already-migrated`. The migration runs once, and restoring the pre-upgrade Profile backup is the rollback path.

Use `home-model-set --provider <id> --model <id>` or `home-model-set --group <id>` to change main and retain any explicit sub. Add `--orchestrator-effort` to choose the model’s effort or the effort shared by the Routing Group’s reasoning members. Supply `--expected-revision` from `model-default`, or let the command read the current revision. Use `model-preset-update default --assignment-provider <id> --assignment-model <id> [--assignment-effort <level>]` to set a separate sub. Use `model-preset-update default --assignment-follows-main` to restore inheritance. The Host refuses `model-preset-delete default` with `default-preset-pinned`. `model-preset-apply` accepts `--expected-revision` for the Bot plan and `--preset-revision` for the preset. Scoped Tob writes require explicitly reviewed revisions.

`overview-usage` (`--period today|week|month|quarter`; `month` is the last 28 days and `quarter` the last 84, default `today`) and `overview-memory` return the Overview page's per-Bot rows; pass `nextCursor` back as `--after` for more. In `overview-usage`, each bucket is the sum of what providers reported and is `null` only when nothing in it was reported; `partial: true` on the totals, a day or a Bot means some usage in it went unreported, so its `totalTokens` is a lower bound. `activity-overview` shows what every Bot is doing and `channel-activity-today` today's messages per Channel. The `bot-*` readers address a Bot by id and read the Profile panels through its DM: `bot-usage` needs a non-future `--start`/`--end` range shorter than 182 days, `bot-session-usage` groups usage by Session and Assignment, and `bot-activity-history` returns the activity calendar (`--weeks` 1–104). `group-activity` takes a group Channel id. In `bot-activity-history`, a model row’s `totalTokens` retains the reported lower bound with `partial: true` when other calls are unreported; fully unreported usage stays `null`. The strict `bot-usage` query retains its existing unknown-total semantics.

### API key providers

The Host Owner and Humans with `modelSources.manage` can list and manage API key providers. The built-in admin role does not grant it. Use the list’s top-level revision to add, and the provider row’s revision to edit or remove. Refresh the list after a conflict.

```bash
deepseekbot model-providers
deepseekbot model-provider-add --template opencode-go --name "OpenCode Go backup" --key-stdin --expected-revision 0 < /path/to/key
deepseekbot model-provider-edit opencode-go-2 --name "Backup" --expected-revision 1
deepseekbot model-provider-edit opencode-go-2 --key-file /path/to/key --expected-revision 2
deepseekbot model-provider-remove opencode-go-2 --expected-revision 3 --confirm
```

Use `deepseek` for DeepSeek or `custom` with `--endpoint <base-url> --model <id>` for an OpenAI-compatible service. Add and key replacement report whether the key was stored, how many models are listed and whether a test reply succeeded on the new route. The JSON shows at most the last four characters of a key. Removal is refused when the provider is inherited or referenced by a default model, Routing Group, Model Preset or Bot. Enter keys on the Host or over Tailscale.

### App connections (Composio)

The Host Owner connects outside apps such as Gmail, Google Calendar, Drive, Notion, Slack and GitHub once on the Host, then lets each Bot use the accounts it needs. App connections run through the Owner's own Composio project: add its API key first. The key needs write access to Session management, Session tool execution, Connected accounts and Auth configs; a read-only key can list accounts but cannot create sign-in links. When one Bot has both a Read and a Read and write account for the same app, the app is treated as Read for that Bot. The key stays in the Host credential store and is never shown to a Bot.

```bash
deepseekbot connector-key-set --key-stdin < /path/to/composio-key
deepseekbot connector-search crm
deepseekbot connector-connect gmail --label "Work Gmail"
deepseekbot connector-refresh
deepseekbot connector-reconnect <account-id>
deepseekbot connector list
deepseekbot connector-grant <bot-id> <account-id> --access read
deepseekbot bot-connectors <bot-id>
deepseekbot connector catalog --bot <slug> [--search <query>]
deepseekbot connector grant <bot-id> <account-id> --explain
deepseekbot connector request-decide <channel-id> <message-id> --choice once|persistent|deny
deepseekbot connector revoke <bot-id> <account-id>
deepseekbot connector-remove <account-id> --confirm
deepseekbot connector-key-clear --confirm
```

`bot-connectors <bot-id>` returns the Bot's lasting grants as `connectors` and any unused one-time grants as `once` (`accountId`, `access`); `connector revoke` removes both. `connector list` and `connector revoke` are aliases for `connectors` and `connector-grant … --access none`, respectively. `connector request-decide` answers a Bot's `connector_request` card: `persistent` turns the account on for the Bot, `once` allows one call in that Session, `deny` refuses. When no account fits, the Bot asks with a `service` instead of an `account_id`; the card points to Settings › App connections, and a later choice uses the service's only active account.

For an access request from a Group or external IM conversation, use the Channel ID and message ID of the card in the Host Owner's private chat with the Bot. Read the card with `channel-messages <channel-id>` to see the Host's origin with English and Chinese labels in `connectorRequestOriginLabels` and `connectorSenderLabels`. `connectorRequestOrigin.sender.kind` (`owner`, `member`, `outside`, `bot`, `several` or `unknown`) classes the latest message, or says that the turn's messages have several authors. It does not say who asked. `connectorCaveatLabels` appears on every access request: the Bot may be acting on earlier messages from others. A triage turn, a snooze return and a late-answer turn have no `sender`. A display name is self-chosen and does not identify a person. Composio and Google write approvals from a Group stay in that Group.

When the accepted events identify one live Group or external conversation and thread, the Host sends a short status without account details. A conversation can contribute several events. A triage turn, a snooze return and a late-answer turn send no status. A member's own DM with the Bot receives no status. Undecided requests close without a notice on Host Owner transfer, Host restart, or after 24 hours. The Connector service returns `permission-required` when another caller attempts to change a grant or decide a request. A member CLI connection returns `remote-access/denied` if its access policy blocks the command before it reaches the Connector service.

`connector-search [query]` lists the apps you can connect: the featured apps that match come first, then every matching app Composio supports (about 2,000), with `next` as the `--cursor` for the following page. Chinese words match the featured apps only; English words such as `crm` or `email` search all of Composio. Without a key it returns only the featured apps. A Bot's `connector_catalog` uses the same search. `connector-reconnect <account-id>` signs an expired or failed account in again: it disconnects the old Composio account, prints a new sign-in link and keeps the account's Bot grants. `connector-connect` prints a sign-in link; open it, sign in to the service, then run `connector-refresh` until the account is `active`. `read` lets a Bot look things up; `write` also lets it send, create or change. A Bot reaches its accounts through `mcp__composio__` tools, and a read-only grant refuses any tool that is not a known read. Known reads are a reviewed list for the 20 featured apps. A tool that takes or returns a credential, or whose purpose is to hand out a link that works without login, is not one. Every other Composio tool counts as a write, so it needs `write` access and approval. An app with `featured: false` has no reviewed reads: `read` runs nothing there. A Bot can also call `connector_catalog` to see what it can use and `connector_request` to ask the Owner for an account on an approval card.

### App connections (Google Workspace with your OAuth client)

Run these as the Host Owner. In Google Cloud, enable the Gmail API, Google Calendar API, and People API. Create an OAuth client of type **Web application**. Add the exact `redirectUri` from `connector setup google` to its authorized redirect URIs. Open sign-in links in a browser on the Host that runs DeepSeekBot.

```bash
deepseekbot connector setup google
deepseekbot connector add google --client-id <client-id> --client-secret-stdin < google-client-secret.txt
deepseekbot connector login google --account Work
deepseekbot connectors
deepseekbot connector-grant <bot-id> <account-id> --access read
```

The login command prints the consent link. Sign in with the Google account you want to connect. Use a different label to connect a second account. An existing label signs in to the same account again and keeps its Bot grants.

New accounts request read scopes. To enable drafting, sending, and event creation, grant a Bot `write` and run `connector-reconnect <account-id>` to approve the additional scopes at Google. Each write asks for Tool Approval. Read grants permit mail, primary calendar, and contact lookups when another Bot has Write on the same account.

The Host keeps the client secret and refresh tokens in DSH credentials. Google access tokens expire after about an hour. Set up the OAuth client and sign in to grant offline access. For an External app in **Testing**, refresh tokens expire after seven days. Publishing the app **In production** makes it usable with an unverified-app screen and a 100-user cap. A Google Workspace organization can choose **Internal** for use within that organization. [Google OAuth setup and limits](https://developers.google.com/identity/protocols/oauth2/web-server)

```bash
printf '%s\n' '{"query":"in:inbox"}' | deepseekbot bot-tool <bot-id> google_gmail_search --args-stdin
```

Other direct tools are `google_gmail_read`, `google_gmail_draft`, `google_gmail_send`, `google_calendar_list_events`, `google_calendar_create_event`, and `google_contacts_search`. Include the `account` label when multiple granted accounts can run the tool. Check the resulting message or event before retrying a write whose result was interrupted.

### App connections (remote MCP)

Many services publish a remote MCP server that you connect by signing in, with no Composio key. PostHog, Notion, Linear, Sentry, Atlassian, Stripe, HubSpot, Vercel, Supabase, Figma and Canva are featured, and `connector-mcp-search` also searches the public [MCP Registry](https://registry.modelcontextprotocol.io). The Host finds the server's sign-in through OAuth discovery, registers itself as a client, and opens the sign-in page with PKCE; the page returns to the Host and the account turns `active`. When the Host has a public https address (Tobs Connect, a Tailscale HTTPS address, or an https address you serve it on), the sign-in returns to `/botharness-device/connectors/oauth/callback` there, so you can open the link on your phone or any other device; otherwise it returns to `/botharness/connectors/oauth/callback` on This Host. A sign-in link stays valid for 60 minutes. Tokens stay in the Host credential store and the Host refreshes them before they expire; when a refresh fails the account shows as expired and `connector-reconnect` signs it in again. A server that needs no sign-in is active at once.

```bash
deepseekbot connector-mcp-search posthog
deepseekbot connector-connect mcp_posthog --label "Team PostHog"
deepseekbot connector-mcp-add https://mcp.example.com/mcp --name Example --label Work
deepseekbot connector-mcp-finish "http://127.0.0.1:7777/botharness/connectors/oauth/callback?code=…&state=…"
```

`connector-connect` takes a `service` from the search, and `connector-mcp-add` takes any https address. Both print a sign-in link when the server needs one. If the browser that signs in cannot reach the Host, copy the address the sign-in page finally opened and pass it to `connector-mcp-finish`. The Host asks for every scope the server offers, and you choose what to allow on the service's own consent page. The Host then records what the server actually granted and shows the account as Read when every granted scope is a read scope (such as `insight:read`; `openid`, `profile`, `email`, `offline_access` and `introspection` do not count), and as Read and write otherwise. To change it, sign in again with `connector-reconnect`. A Bot granted the account gets all its `mcp__app_<service>__` tools, and the server enforces what they may do; the Host does not filter MCP tools by read or write, so the `--access` of `connector-grant` only says whether the Bot may use the account. An account signed in before the Host recorded granted access keeps each Bot's grant: a `read` grant refuses its tools until the Owner signs it in again.

### Marketplace, releases, usage statistics, Git and pairing review

Marketplace browsing in the Client defaults to most stars and remembers the chosen sort in this browser. `--sort stars` orders by stars, last update, creation time, then repository ID (all descending); pagination preserves this order. The CLI does not read browser preferences.

`marketplace-list` adds `search` to every page it returns: `matches` when the page has listings and `no-matches` when the Marketplace answered with none. When the Marketplace cannot be searched (offline, network failure, timeout, a failing Marketplace or none configured), the command exits non-zero with `marketplace-unavailable` and prints no `bots` or `search`; the Marketplace's own coded refusals, such as `rate-limited`, also exit non-zero. A failed search is never an empty result. Tob runs `marketplace-list` at once, without an approval card, to offer live candidates next to a custom Bot ([Tob decisions](decisions/tob.md#tob-creation-candidates)).

`marketplace-sections` returns the Market panel's Hot, New and Rising rows from the Worker's latest daily snapshot as `{ sections: [{ section, day, entries: [{ bot, score }] }] }`. `score` is the installs in the last 7 days for Hot, 0 for New and the 7-day growth for Rising; `day` is `null` before the first snapshot.

`marketplace-digest` returns the latest daily Marketplace Digest (the article at the top of the Market panel), or the one for `--day`, as `{ digest: { day, lang, title, lede, sections: [{ heading, body, bot }] } }`; `bot` is `null` when the listing has since been hidden. It answers `digest-not-found` when no digest exists. `marketplace-digests` lists past digests newest first as `{ digests: [{ day, lang, title, lede, picks: [{ id, displayName, banner, avatar }] }] }`; `picks` are up to four Digest Picks still listed, in article order, and stderr prints one line per digest with its date, title and pick names. Both prefer `--lang` and fall back to the other language for a day written only in that one.

These commands call the same Host methods as the Marketplace page, the update card, the usage statistics notice, the Git prompt and the IM pairing panel:

```bash
deepseekbot marketplace-list [--query <words>] [--topic <topic>] [--sort updated|created|stars] [--lang zh|en] [--cursor <next-cursor>] [--include-uploads]
deepseekbot marketplace-topics
deepseekbot marketplace-sections [--lang zh|en]
deepseekbot marketplace-digest [--day YYYY-MM-DD] [--lang zh|en]
deepseekbot marketplace-digests [--lang zh|en]
deepseekbot marketplace-detail <owner/repo> [--lang zh|en]
deepseekbot marketplace-file <listing-id> <path>
deepseekbot marketplace-submit https://github.com/<owner>/<repo>
deepseekbot marketplace-report <owner/repo> [--reason <text>]
deepseekbot marketplace-account
deepseekbot marketplace-author --name <display name> [--accept-terms]
deepseekbot marketplace-author-avatar (--file <image> | --clear)
deepseekbot marketplace-avatar-list [--query <words>] [--tag <tag>] [--sort hot|new|rising | --cursor <cursor>]
deepseekbot marketplace-avatar-tags
deepseekbot marketplace-avatar-mine
deepseekbot marketplace-avatar-edit <id> [--name <name>] [--description <text>] [--avatar-tag <tag> ...]
deepseekbot marketplace-avatar-delete <id> --confirm
deepseekbot marketplace-avatar-detail <id>
deepseekbot marketplace-avatar-report <id> [--reason <text>]
deepseekbot marketplace-avatar-apply <id> --bot <bot> [--operation-key <key>]
deepseekbot marketplace-avatar-apply-candidates
deepseekbot marketplace-avatar-publish (--file <image> | --from-bot <bot>) --name <name> [--description <text>] [--avatar-tag <tag> ...] [--operation-key <key>] --confirm
deepseekbot marketplace-upload-plan <bot-id>
deepseekbot marketplace-upload <bot-id> --name <name> [--description <bio>] [--role <tag> ...] [--replaces <listing-id>] --confirm [--timeout <seconds>]
deepseekbot marketplace-mine [--lang zh|en]
deepseekbot marketplace-delete <listing-id> --confirm
deepseekbot marketplace-install <listing-id> [--lang zh|en]
deepseekbot marketplace-install <listing-id> --review <review-id> --confirm [--operation-key <key>]
deepseekbot share-draft-start <bot-id>
deepseekbot share-draft-show <bot-id>
deepseekbot share-draft-file <bot-id> --path <file path>
deepseekbot share-draft-decide <bot-id> --path <file path> (--keep | --drop | --rewrite-stdin)
deepseekbot share-draft-finish <bot-id>
deepseekbot share-draft-export <bot-id>
deepseekbot share-draft-discard <bot-id>
deepseekbot release-check [--force]
deepseekbot release-install <version> --confirm
deepseekbot release-restart --confirm
deepseekbot plugin-check [--force]
deepseekbot plugin-install <package> <version> --confirm
deepseekbot plugin-restart --confirm
deepseekbot update-status
deepseekbot update-cancel
deepseekbot telemetry-status
deepseekbot telemetry-set --enabled | --disabled
deepseekbot git-status
deepseekbot git-install
deepseekbot pairing-list <bot-id>
deepseekbot pairing-review <bot-id> <pairing-id> --decision approve --role <role-id>
deepseekbot pairing-review <bot-id> <pairing-id> --decision approve --capability approve [--capability answer ...] [--delegable]
deepseekbot pairing-review <bot-id> <pairing-id> --decision reject
deepseekbot pairing-review <bot-id> <pairing-id> --decision revoke --confirm
```

`release-check --force` bypasses the Host check cache. `available` includes native DSH compatibility and may expose `blockedLatest` when a newer release is incompatible; `blocked` carries incompatible requirements or an unknown-runtime/metadata reason. Compatibility covers the exact Bundle, first-party components and its pinned IM Provider using the running DSH evaluator. Installation rechecks metadata and still uses the native Plugin Manager for final admission. A cached/offline failure is never “up to date”.

`release-info` includes an optional Host-owned `identity`: `development` with source revision/dirty state, `release` with version, or `unknown` with a metadata/composition reason. Old Hosts omit this field; absence is not verified release identity. The internal source version placeholder remains `0.0.0`; About displays source identity instead. `release-check` can return `unknown`; install/restart then refuse with `release-identity-invalid`. Installed/staged and running versions remain separate until the new Host answers with the exact target version.

`plugin-check`, `plugin-install` and `plugin-restart` are the **Bot settings → Plugins** page. They cover installed `@botharness/*` plugin Bundles other than `deepseekbot`, such as `@botharness/vrm-companion`. `plugin-check` returns `installable`, `restartable` and one entry per plugin with `status` `current`, `available`, `blocked`, `restart-required`, `development` or `unavailable`; `--force` bypasses the six-hour check cache. Compatibility uses the running DSH evaluator on that plugin's registry manifest. `plugin-install <package> <version> --confirm` rechecks compatibility, installs through the native Plugin Manager and falls back to the registry tarball when the Manager refuses an installed name; `applied: true` means the Host loaded it already and only the page needs a reload. Otherwise `plugin-restart --confirm` restarts the Host to finish every staged plugin update. Failures exit non-zero with `plugin-<reason>`, such as `plugin-incompatible`, `plugin-unknown-plugin` or `plugin-not-pending`.

`update-status` and `update-cancel` are the progress panel that the update reminder, **Bot settings → About** and **Bot settings → Plugins** share ([ADR-0311](decisions/release.md#adr-0311)). Every `release-install` and `plugin-install`, from any surface or from Tob, is one Host-owned **update run**. `update-status` returns `{ run }`: the running update, else the last one (`null` before any), with `id`, `kind` (`release` or `plugin`), `name`, `version`, `phase` (`checking`, `installing`, `cancelling`, `applying`, `installed`, `failed` or `cancelled`), `attempt` (the registry being asked), `commands` (each pnpm run the native Plugin Manager started: `command`, its `output` tail, `truncated` and `exitCode`), `cancellable`, and once settled `installed.applied` or `failure` (`reason`, `diagnostic`, `logPath`). `update-cancel` stops the running update: before pnpm starts it ends the run as `cancelled`; while pnpm runs it asks the Plugin Manager to stop and waits until the profile files are restored. It exits non-zero with `update-not-running`, `update-too-late` once the new version is being applied, or `update-unsupported` on a DSH without install cancellation. A cancelled install exits with `release-cancelled` or `plugin-cancelled`.

`--lang zh|en` asks for listings in that language, as the Marketplace page does in the interface language: the name and bio come from the author's `bot.json` `i18n` translation, then a bio already in that language, then the Marketplace's generated summary (`descriptionGenerated: true`); `marketplace-detail` returns the repository's README in that language and names it in `readmeLanguage`, else `README.md`: for `zh` it takes `README.zh-CN.md`, then `README.zh.md`, then another spelling such as `README_CN.md` or `README-zh.md`; for `en` it takes `README.en.md`. `marketplace-submit` and `marketplace-report` first solve the Host's proof-of-work challenge, as the Web page does, so they can take a few seconds; the Marketplace's own refusals (`repository-missing-topic`, `rate-limited`, …) come back as the error code. A report reason is at most 500 characters. `release-check` returns the update status (`current`, `available`, `restart-required`, `blocked`, `development`, `unknown` or `unavailable`). `release-install` and `release-restart` need `--confirm`; a failed install or restart exits non-zero with `release-<reason>`, such as `release-network` or `release-not-pending`. Restarting stops every running Bot turn, so do it only on a Host you own. `pairing-list` shows a Bot's pairing requests, its roles, its blocked senders (`blocked`) and its blocked conversations (`blockedConversations`). The `sender-access` kinds `block-sender` and `unblock-sender` block and unblock one sender: while blocked, their messages in any conversation of that IM app never reach the Inbox or wake the Bot. `block-conversation` and `unblock-conversation` do the same for one group, channel or DM. The Owner's IM accounts (an approved management pairing or the approval route) cannot be blocked (`sender-block-owner`), and their messages still reach the Bot inside a blocked conversation. The Bot does the same with its `bridge_source_block` tool, and each block or unblock asks the Human first. `pairing-review` reads the current revisions itself, so a request that changed in between is refused instead of overwritten. Approve with one `--role` for a conversation request or with `--capability` for a management request. Add `--delegable` to a management approval to let that person also grant those capabilities to others from IM, for example with `/grant @name approve` or by approving a pairing request with a Role.

**Uploaded Bots** ([ADR-0267](decisions/marketplace.md#adr-0267)) sit in the same catalog as GitHub repositories. `marketplace-list --include-uploads` adds them; each entry carries `source` (`github` or `upload`) and, for uploads, `author` (`name`, the immutable Author `id` that tells same-named authors apart, and the `avatar` image URL or `null`). `marketplace-detail` of an Uploaded Bot also returns its `files` (`path`, `size`, `kind`: `text`, `script` or `image`) and a `fileSummary`: `count`, `size` and `types`, the count and bytes per type (`markdown`, `text`, `data`, `script`, `image`), largest first. `marketplace-file <listing-id> <path>` reads one text file as `file` (`path`, `size`, `type`, `text`): Markdown comes prepared and sanitized like the README, with relative links pointing at the Bot's files; scripts and other text come verbatim and are never prepared as Markdown. An image is refused with `file-not-text`, a path that is not listed with `file-not-found`. Uploading needs this Host signed in to Tobs Connect (Settings → Devices); `marketplace-account` shows `signedIn` and the `author`, the signed-in account's **Account Profile** (`name`, `id`, `avatar`, `termsAcceptedAt`), `null` until `marketplace-author --name <name>` creates one; later calls rename it everywhere, including its listings. The first upload also needs the terms, accepted once with `--accept-terms` (`author-required` until then). `marketplace-author-avatar --file <image>` sets the profile avatar from a PNG, JPEG or WebP of at most 1 MB (`avatar-type-refused`, `avatar-too-large`), served publicly and shown on the author's listings; `--clear` removes it. `marketplace-upload-plan` lists the files an upload would include and the ones it skips (`file-type-refused` for binaries and archives, `file-too-large` over 5 MB). `marketplace-upload` publishes the Bot's ready Share Draft, without Git history, under the given name, bio and tags, and needs `--confirm`: the files become public. A Bot that runs it from its own Shell always gets a Human approval card, even with full access. Refusals are coded: `sign-in-required`, `author-required`, `too-many-files` (over 2,000), `too-large` (over 50 MB), `bot-limit` (20 per account), `nothing-to-upload`, `share-draft-required` (no draft yet), `share-draft-not-ready` (a file still has no decision). `marketplace-install` works for both kinds of listing in two steps. First `marketplace-install <listing-id>` stages the files (an Uploaded Bot's files, or the GitHub repository at the commit the catalog indexed, `listing-not-installable` when it has none), has Tob review them with Tob's model and prints `reviewId`, `review` and `installed: false`; it creates nothing. `review.status` is `reviewed` with `findings` (`kind`: `prompt-injection`, `exfiltration` or `script`, the `path`, an optional `note`), `files`, `read` and `partial` when some text was too long to read in full, or `unavailable` with a `reason` (`no-model`, `model-unavailable`, `llm-unavailable`, `timeout`, `model-error`, `unparseable`) when Tob could not review; script files are listed either way. `--lang` picks the language of the notes. Then `marketplace-install <listing-id> --review <review-id> --confirm` installs exactly those staged files (or that commit) as a fresh Bot with the listing's name, bio and tags and one initial commit, returning the new `bot`, its `channelId`, the `listing` and `installed: true`; a review is kept for 30 minutes (`review-expired` after that, `review-mismatch` for another listing), and retrying with the same `--operation-key` returns that Bot instead of installing twice. After the Bot exists, the Host sends one **Install Receipt** keyed by a random marketplace-only Host identifier (`marketplace-host.json` in the Host data folder, never the Telemetry install id); each Host counts once per entry, a failed install sends nothing, and every entry in `marketplace-list` and `marketplace-detail` carries `installs`.

Anyone can browse Marketplace Avatars. Use `--query` to search names, descriptions and tags, and `--tag` to filter by an exact tag regardless of case. `marketplace-avatar-tags` lists tags and the number of listed Avatars for each. To fetch the next page, pass the returned `nextCursor` as `--cursor` with the same filters.

`--sort hot|new|rising` reads an Avatar ranking from the latest daily snapshot. Hot counts applies in the last seven days, New lists Avatars first listed in the last seven days, and Rising orders by growth over the previous seven days with at least three recent applies. Keyword and tag filters still apply. Each ranking returns up to 20 entries in one page.

Only the Host owner can publish, using the signed-in Connect Account Profile with accepted upload terms. Choose either `--file` or `--from-bot`. Both require a still, metadata-free PNG, JPEG or WebP, 256–512 px square and at most 128 KiB. `--from-bot` reads the stored Avatar of any Bot on the Host, including the still PNG of an Avatar Appearance. A Bot with only a Blobatar returns `no-stored-avatar`. If the image returns `unprocessed-image`, use Web to crop and publish. Reuse the same `--operation-key` when retrying a publish.

As the Host owner, use `marketplace-avatar-mine` to list the signed-in Connect author's Avatars and their Apply Counts. Edit at least one text field. Omitted fields stay as they are. Pass an empty `--description=` or `--avatar-tag=` to clear that field. Delete with `--confirm` to remove the listing, image and Apply Count. Bots that already applied the Avatar keep their copies.

Use `marketplace-avatar-apply-candidates` to find the Bots whose avatars you can change. Apply with `marketplace-avatar-apply <id> --bot <bot>`. The connected Host saves a local copy. Reuse an `--operation-key` to replay a recent apply within the same Host process.

A **Share Draft** is what uploads and GitHub pushes read; the source Memory is never changed. `share-draft-start` copies the Bot's shareable Memory files (the same ones `marketplace-upload-plan` would include) into the Host's own data folder and replaces any earlier draft. `share-draft-show` returns the draft's `state` (`reviewing` or `ready`), a `summary` of counts, and each file's `path`, `kind`, `size`, `status` (`pending`, `kept`, `rewritten` or `dropped`) and `flags` (`secret`, `private-key`, `url-credential`, `email`, `phone`) found by a pattern scan. `share-draft-file --path` returns a text file's current draft text. `share-draft-decide` records one decision: `--keep`, `--drop` (removes the draft copy) or `--rewrite-stdin` (the whole new text, at most 5 MB). Any decision puts a ready draft back to `reviewing`. `share-draft-finish` marks it `ready` once no file is `pending` (`share-draft-pending` names the first one). `share-draft-export` copies a ready draft into a fresh folder in Tob's workspace with no `.git` and returns its `path`, for a GitHub push. `share-draft-discard` deletes the draft. Tob's scoped CLI has `share-draft-show`, `share-draft-file`, `share-draft-decide` and `share-draft-finish` for a draft the Human started; starting, exporting and discarding stay with the Human.

`marketplace-avatar-report` uses the same proof-of-work challenge as reporting a Bot. The optional reason is limited to 500 characters.

Platform admins use `marketplace-blocklist <block|restore> <bot|avatar> <id-or-url>` with `MARKETPLACE_ADMIN_TOKEN` set to the Worker's admin token. The command connects directly to `https://market.botharness.ai` by default. Set `MARKETPLACE_ADMIN_URL` to use a different Worker. GitHub repository URLs are accepted for Bots. Use the entry ID for an Avatar. Restoring an Avatar clears its reports and preserves its Apply Count. Applied copies stay on their Hosts.

`marketplace-mine` lists the signed-in author's own Uploaded Bots, newest first, each as `{ bot, files, bytes, blocked }`; `blocked` ones are hidden from everyone else but can still be updated or deleted. `marketplace-upload --replaces <listing-id>` replaces all files of one of them with the Bot's current Memory files: there are no versions, the listing keeps its id, the new files become visible only once all are stored, then the old ones are deleted. At most 10 replacements per hour (`replace-limit`); a replacement does not count toward the 20 Bots. `marketplace-delete` erases the listing, its files and counts and needs `--confirm`; like `marketplace-upload`, a Bot running it from its Shell always gets a Human approval card. Installed copies are never touched: an entry from `marketplace-list` or `marketplace-detail` that this Host installed carries `installed` (`bots`, the installed Bot ids, and `authorUpdated`, true once the author replaced the files after an install). Deleting the Connect account also deletes all its Uploaded Bots and its author.

### Clear all BotHarness data

```bash
deepseekbot data-reset-preview
printf '%s' '{"token":"<preview.token>"}' | deepseekbot data-reset-confirm --confirmation-stdin --confirm
```

This is the CLI form of **Settings → Data & storage → Clear all BotHarness data**. `data-reset-preview` lists exactly what a reset removes: `targets` names each existing folder (`data` is `$DSH_HOME/botharness`, with the database, Bots, Memory in its default place, attachments, channel files and workspaces; `im-settings` is each bundled IM Provider folder under `$DSH_HOME/integrations`; `local-tools` is `~/.botharness`, such as the computer driver), with its size and file count. `kept` lists what stays: DSH's own `$DSH_HOME/.credentials.yaml`, every Memory folder a Human chose for a Bot (kept even when it sits inside a removed folder) and the `BotHarness Exports` folder. The token lasts ten minutes and only for that exact scope; a new Bot, a moved Memory folder or an expired token refuses with `data-reset-preview-stale`, so preview again.

`data-reset-confirm` needs `--confirmation-stdin --confirm`. It stops BotHarness writing, records the reset in `$DSH_HOME/botharness-reset.json` and returns `{reset:{status:"restarting"}}`: the folders are removed when the old Host exits, before it starts again. When the Host cannot restart itself it returns `restart-required`; Bots stay stopped and the removal finishes at the next Host start, including after the plugin is reinstalled. DSH sessions, DSH settings and other plugins stay. Only the Host owner can run it; it is not a Bot tool.

### Storage space

```bash
deepseekbot storage-usage
deepseekbot storage-cleanup-preview --older-than-days 90 [--chat <channel-id> …] [--media image|video|audio|file …] \
  | deepseekbot storage-cleanup-confirm --confirmation-stdin --confirm
```

For remote storage, use the selected owning Host’s explicit `--host` and private `--token-file` on **every** read, preview and confirmation. Keep a preview with that Host; changing Host requires a new preview. After a lost or timed-out confirmation response, run `storage-usage` on the same Host and inspect the affected Channel before requesting a fresh preview. Do not resend the old confirmation. The Environment settings UI follows the same rule: changing target or losing access discards the open preview, and an uncertain cleanup first reads that same Host again. A failed read blocks another preview until Reload succeeds. Disconnecting a relationship does not delete stored data. These authority-cookie CLI commands do not impersonate a browser’s enrolled Client.

This is the CLI form of **Settings → Data & storage → Storage space**. `storage-usage` returns `totalBytes`, `parts` (`media` is the attachment folder, `messages` the operational database, `memory` every Bot's Memory folder, `other` the rest of `$DSH_HOME/botharness`) and `chats`, largest media first, with each chat's `messages`, `oldestAt`, `mediaBytes` and per-kind `media` totals.

`storage-cleanup-preview` takes exactly one of `--before <ISO time>` or `--older-than-days <n>`, optional repeated `--chat` (default: every chat) and `--media` (default: all four kinds). It returns the files and bytes it would clear, `freedBytes` (files nothing else still uses), per-chat and per-kind totals, `kept` counts (`bot-working`, `delivery-pending`, `memory`, `migration`) and a ten-minute `token` with its normalized `scope`. Pipe that JSON into `storage-cleanup-confirm --confirmation-stdin --confirm`; a changed selection or an expired token refuses with `storage-preview-stale`, so preview again.

Clearing keeps every message and its text: each cleared attachment becomes a `clearedAttachments` entry (name, type, size, time) and its file is deleted when nothing else references it. Media mirrored from IM apps and Bot Memory are not touched. A Profile Backup taken earlier still holds the files.

```bash
deepseekbot storage-messages-cleanup-preview --older-than-days 365 [--chat <channel-id> …] \
  | deepseekbot storage-messages-cleanup-confirm --confirmation-stdin --confirm
```

`storage-messages-cleanup-preview` deletes whole messages instead: it takes the same `--before` / `--older-than-days` and `--chat`, but not `--media`. It returns `messages`, `bytes` (their text), `files` that go with them, `chats` with a count each, `kept` counts (`bot-working`, `delivery-pending`, and `shared` for a message that also sits in a chat you did not pick), `memoryReferences` (Bot Memory that mentions them; Memory is not changed), `more` when over 2,000 messages match (clear again afterwards) and a ten-minute `token`. `storage-messages-cleanup-confirm` runs it through Content Purge: each message keeps its place as a tombstone with no text or files, Bot work started from it stops, and its files are deleted when nothing else uses them. It returns `messages` and `freedBytes` measured in the database after it is compacted. A changed selection or an expired token refuses with `storage-preview-stale`.

## IM application authorization

Use the same live Host authentication described above. `im-apps` discovers compatible Feishu and WeChat flows; it does not expose account credentials. The isolated development launcher can install the qualified Provider with `--im-provider`.

```bash
deepseekbot im-apps
deepseekbot im-authorize weixin
deepseekbot pairing-status <attempt-id>
deepseekbot pairing-status <attempt-id> --wait --timeout 120
deepseekbot im-authorize feishu
deepseekbot im-credentials <attempt-id> --credentials-stdin < /private/app-credentials.json
deepseekbot im-verify <attempt-id> --verification-stdin < /private/phone-code.txt
deepseekbot im-cancel <attempt-id>
```

Feishu credential stdin is JSON with exactly `appId`, `appSecret` and `domain` (`feishu` or `lark`); app IDs start with `cli_`. Keep input files private, or feed stdin directly from a secret manager. WeChat returns a nonsecret `authorization.qrDataUrl` PNG and `next` prompts: display the data URL, scan and confirm it on a phone, then poll the returned `attemptId`. If the state is `needs_verification`, submit the 4–8 digit phone code through stdin. Neither secret belongs in a command argument or chat transcript.

The Provider owns attempts and native accounts. Attempts last at most ten minutes and do not survive Host restart; the Provider QR can expire sooner, so use the returned state and expiresAt. `--wait` stops at `ready`, `credentials` or `needs_verification`; on `authorization-timeout`, poll the same attempt again. Completed output includes the native account reference, fingerprint and actual connection status. `setup-expired` requires a new attempt; terminal states fail `authorization-expired`, `authorization-failed` or `authorization-cancelled`. Cancellation acknowledges the attempt and does not revoke an already authorized account. A failed start without an attempt ID has an unknown outcome: inspect Provider status before retrying.

IM application authorization does not choose a PersonaBot or create a conversation Grant. `pairing-status` polls this Provider attempt; `pairings <bot-id>` lists the Bot's administrator pairing requests. Provider locality checks can be stricter than the CLI's tailnet carrier. See [ADR-0161](decisions/release.md#adr-0161).

## Machine contract

`send` waits until the request is handled before returning its committed replies, so sequential commands do not steer a still-running previous turn. Concurrent same-Bot sends retain the Host's DM delivery policy; a handled request with no attributable reply fails honestly. To repeat the live soak on an isolated, model-authorized QA Bot, run `node scripts/e2e-cli-live.mjs --launch <private-launch.json> --bot <id> --rounds 8 --interval-seconds 30 --output <private-report.json>` after `pnpm build`. Use interval `0` to verify immediate sequential sends.

Stdout carries exactly one JSON document. Success exits 0:

```json
{
  "bot": { "id": "bot-…", "name": "…" },
  "dm": { "channelId": "dm-bot-…" },
  "dataDir": "<dsh-home>/botharness/bots/bot-…/memory",
  "steps": [{ "name": "create-bot", "status": "ok" }],
  "next": ["Open DM dm-bot-… in the DSH web client …"]
}
```

Failure exits non-zero with `{"error": {"code", "message"}}` using a stable code (`usage`, `secret-in-argv`, `bad-zip`, `bad-bundle`, `bad-ref`, `bad-credentials`, `unknown-preset`, `unknown-bot`, `unknown-channel`, `unknown-schedule`, `duplicate-preset`, `git-not-found`, `git-clone-failed`, `git-clone-timeout`, `memory-unavailable`, `memory-conflict`, `memory-unknown-commit`, `not-found`, `invalid-grant`, `locked`, `inactive`, `limit-reached`, `lease-unavailable`, `invalid-input`). Human-readable lines go to stderr only, so stdout stays parseable in both cases. Stdout JSON is pretty-printed by default; `--compact` condenses it to one line. `search` finds commands by words against the same verb table the CLI dispatches.

## Identity

The bot name is a label; identity is the id. Without an operation key, every create mints a new bot, so reusing a name returns a second bot and still exits 0. A stable online operation key instead reconciles its original identity.

## Secrets

Never pass secrets as arguments: any `--api-key` / `--token` / `--secret` / `--password` style flag is a hard error (`secret-in-argv`). Model keys and tokens travel in the environment (for example `DEEPSEEK_API_KEY`, `GITHUB_TOKEN`) or a stdin pipe (`--persona-stdin`); result JSON never contains secret values.

`secret-put <NAME>` reads the value from stdin only and writes that entry under top-level `refs:` in `$DSH_HOME/.credentials.yaml`, keeping every other byte intact; a backup is taken first and the write is re-read before it counts. `secret-list` reports names, sources, and writability, never values. `secret-unset <NAME>` deletes the entry. Malformed stores and wide-open file modes fail coded (`bad-credentials`). See ADR-0158.

## Models

Without `--preset`, creation still succeeds and the `model` step reports `no-model-yet`: authorize a model in Bot-mode Settings, then message the Bot to verify a live reply. With `--preset <model-preset-id>`, that preset is applied at creation; an unknown id fails with `unknown-preset` before any bot is minted.

The model verbs manage the same records afterwards: `model-presets` lists the profile presets, `model-preset-create` mints one from explicit provider/model routes, `model-preset-apply` puts it on a Bot, and `model-plan` shows the active plan. Routes are shape-checked plus provider-existence-checked offline (unknown providers fail fast); catalog liveness and readiness inspection stay Host-side, so `model-plan` reports readiness deferred. See ADR-0157.

## Lifecycle and human naming

`pause` and `resume` gate a Bot's execution; `update` relabels it (`--name`, `--description`, `--role`, within the profile tag/bio limits). `human-name-set` writes the Human display name (`--clear` resets it) and `channel-human-name-set` writes the per-channel Human nickname, using the GLOSSARY.md terms. Unknown bots and channels fail coded (`unknown-bot`, `unknown-channel`).

## Channels, grants, schedules, pairings

`channels` lists channels; `--preview` trims each `latestMessage` to its id, time, author, voice call record and the first 140 characters of its body, and `--limit` (1–200) with `--cursor` pages the list newest first, the way the phone reads it (`channel-list-changes --preview` trims the same way). An older Host ignores these options and returns the full list. `channel-messages` reads one page newest-first (`--limit`, `--before`, or `--cursor` with a returned `nextCursor`). `grants` lists a Bot's workspace grants while `grant-revoke` and `grant-write-set` manage them; creating a grant needs the Host workspace registry and stays a Host-side action. With `--home`, `grant-write-set` can update an active grant backed by a BotHarness Space. For a native DSH Workspace grant, target the running Host. `schedules` lists a Bot's schedules; `schedule-create` takes `--title`, `--prompt`, and exactly one trigger (`--every` seconds, `--daily`/`--weekly` time plus `--weekdays`, `--once-date` plus `--once-time`, or `--cron`), with `--timezone` required for calendar triggers; `schedule-update`/`schedule-delete`/`schedule-history` address a schedule by `--sid`; `schedule-run-now` records a manual firing that the Host executes on start; `schedule-preview` renders upcoming occurrences for a trigger without a bot. `pairings` lists a Bot's IM pairing requests. Missing schedules fail `unknown-schedule`; deleting one reports `removed`.

### Approve one Workspace request online

```bash
deepseekbot activity --category action --bot <bot-id>
deepseekbot workspace-options
deepseekbot grant-request-approve <bot-id> --channel <channel-id> --request <message-id> --workspace <workspace-id> --confirm
deepseekbot grants <bot-id>
```

`grant-request-approve` uses the same Owner-only Host command as the Web request card. The Host commits persistent read/write authority and the Grant-linked resolution together before continuing the original task through its existing Inbox. It also upgrades an existing read-only Grant after this explicit confirmation. Repeating the same approved request reads back the existing decision; it does not create another Grant or wake. A revoked or changed target is refused. An old tool approval is not a Workspace request: use this command rather than `tool-approval-decide`. Missing `--confirm` is `usage`; unavailable or stale authority returns a coded refusal. This is an online command, not an offline database repair.

### Browse Host folders

```bash
deepseekbot folder-browse
deepseekbot folder-browse 'D:\code'
deepseekbot folder-browse 'D:\code' --offset 500
```

`folder-browse` lists the subfolders of one Host folder, the same way the desktop Workspace Grant browser does, and the phone picker does when the computer uses the system folder dialog. With no path it starts at the Host home. It returns `{path, home, crumbs, entries, truncated, nextOffset?, roots, nativePicker?}`: folder names and paths only, never files, at most 500 per page. While `truncated` is true, pass `nextOffset` back as `--offset` for the next page. `roots` holds the home folder and the drives (Windows, read from the OS drive table without opening any drive) or `/`. `nativePicker: true` means the Host shows the system folder dialog, so the desktop Client opens that instead of this browser. The Host reads folders in a separate process with a 5 second deadline. A relative path fails `folder-browse/invalid-path`; a missing, non-folder or unreadable path fails `folder-browse/not-found`, `folder-browse/not-directory`, `folder-browse/denied` or `folder-browse/unreadable`; a folder that does not answer in time (for example a disconnected network drive) fails `folder-browse/timeout`. Browsing grants nothing: register the chosen path and grant it as above.

Create one child directory and register it as a Workspace with `deepseekbot folder-create --parent <path> --name <name>`. Pass an absolute parent path and one folder name. The command returns the Workspace `{id, path, title}`. The Host Owner can create folders wherever the Host process has write access. A Team mode member needs `workspaces.createFolder` and access to the parent through their account files or a shared folder. The Host reports `permission-required` for a missing permission, `folder-create/outside-grant` for a parent outside the member's folders, and `folder-create/already-exists` when the child name is in use.

## Memory

With an online Host (`--host` or `DEEPSEEKBOT_HOST`), `--as <member>` supports the same Memory reads, edits, Git history, checkpoints, restore, versions, repair, file targets and image exports for that member's own Bots. Every call resolves the authenticated Human on the Host; another principal's Bot returns `bot-not-found`. Offline `--home` Memory commands cannot be combined with `--as` (`as-online-required`). Memory stays in `spaces/<humanId>/bots/<slug>/memory` when Team mode is turned off and on; members must sign in again. Memory moves remain subject to the account-space path rules.

`memory-image --as <member>` uses the ownership-checked `memoryImage` bridge method; images keep the existing revision checks and 25 MiB size limit. The Owner image command retains its HTTP transport. Own-Bot prompt, approval-template, access/source settings and Session history adapters use the same member catalog. Global configuration and native DSH Session APIs remain subject to their existing permissions.

`memory-snapshot`, `memory-file --path`, `memory-history [--limit]`, and `memory-diff --sha` read the Bot memory store; `memory-save --path (--body | --body-stdin)` writes one file and commits it. `--expected-head` defaults to the current HEAD (pass it explicitly for compare-and-swap); `--edit-id` defaults to a fresh UUID and makes repeat submissions idempotent. A stale head or a no-change write fails with `memory-conflict`, a missing file reads back `null`, and malformed shas fail `invalid-input`.

With a live Host selected, the same commands go through the Host's Memory owner instead of the local store, and `memory-save` then requires `--expected-head`. The live Host also offers the rest of the Memory panel:

```bash
deepseekbot memory-folder <bot-id> [--path <folder>] [--cursor <cursor>] [--limit <1-500>]
deepseekbot memory-graph <bot-id> [--offset <n>] [--path <file>]
deepseekbot memory-commit-diff <bot-id> --sha <commit> [--path <file>] [--max-bytes <1024-524288>]
deepseekbot memory-changes <bot-id>
deepseekbot memory-working-diff <bot-id> --path <file> --kind staged|unstaged|untracked|current [--max-bytes <n>]
deepseekbot memory-file-target <bot-id> --path <file>
deepseekbot memory-versions <bot-id>
deepseekbot memory-version-name <bot-id> --sha <commit> --name <version>
deepseekbot memory-version-unname <bot-id> --tag <version>
deepseekbot memory-checkpoints <bot-id>
deepseekbot memory-restore <bot-id> --checkpoint <id> --expected-current <id>
deepseekbot memory-restore-commit <bot-id> --sha <commit> --expected-head <commit> [--name <version>]
deepseekbot memory-repair <bot-id> --expected-head <commit>
```

`memory-folder` lists one page of a Memory folder's direct children, as the app's Memory browser does: folders first, then files, each folder with its direct `count`. It reads only that folder, never the whole tree, so a large Memory still answers fast. Pass the answer's `nextCursor` as `--cursor` for the next page; the last page has none. `--limit` defaults to 120. `total` counts the folder's direct children across all pages; the root page also carries `standing` (the Soul and Core Memory files that exist). A missing folder or a path outside the Memory fails `invalid-input`. Unlike `memory-snapshot`, its answer size does not grow with the Memory, so prefer it for listing.

`memory-graph --path` lists only the commits that touched that file, as the app's Memory file **History** does.

Writes and restores always name the head or checkpoint they expect, so a concurrent change fails with `memory-conflict` instead of being overwritten; `--restore-id` and `--repair-id` default to fresh UUIDs and make a retry idempotent. A restore records a checkpoint first, which `memory-checkpoints` lists.

To move a Bot's Memory repository to another folder, or back to the default one:

```bash
deepseekbot memory-move <bot-id> --memory-location <absolute-dir>
deepseekbot memory-move <bot-id> --default-location
```

The repository moves to `<absolute-dir>/<bot-id>`; the folder must already exist and must not already hold that Bot. The Bot's main session is archived first, so its next turn starts a new main session in the new folder; history, Memory commits and assignments stay. The move is refused with `bot-busy` while the Bot is working, `invalid-memory-dir` for a missing or occupied folder, and `memory-conflict` while a Memory repair is unfinished. Across drives the files are copied, checked against the original HEAD, then the old folder is removed; a `leftover` path in the result names an old folder that could not be removed.

## Home and Tob

`deepseekbot bot-grants` lists the Bots that hold an App management grant, with `{ "tobSlug": "<id>", "holders": [{ "botSlug", "capabilities" }], "editable": true, "memberBot": false }`; pass `--bot <bot-id>` (payload `slug`) to ask about one Bot. `editable` is true for the Human Host Owner and for a member whose role holds the Owner-granted `bots.manageGrants`, and with a Bot named only when the caller owns it; each caller sees only the holders among their own Bots, and any other Team member gets only `tobSlug`, an empty list and `editable: false`. The Human Host Owner, or such a member, runs `deepseekbot bot-grant <bot-id> manage-app|manage-bots on|off` to turn "Manage the App" or "Manage other Bots" on or off for an active Bot they own; `on` needs `--confirm`. `memberBot` is true when the caller is a member rather than the Owner: on a member's Bot, "Manage the App" covers only creating Bots and sharing Bot drafts, never settings, models or diagnostics. The result is `{botSlug, capabilities, changed, noAppManager}`. The Bot's own Human DM receives a system notice, and its next Human DM turn gets a `[Host timeline]` line instead of a system prompt change. The CLI broker refuses `bot-grant` with `cli-command-refused`, and a Team member without `bots.manageGrants` receives `permission-required`. See [Tob decisions §11](decisions/tob.md#app-management-grant).

`deepseekbot tob-home` prepares/reuses the local Tob identity, Memory, managed Workspace and DM, returning their IDs and the canonical attention summary. It does not send a message. `deepseekbot home-model-set --provider <id> --model <id>` sets the pinned Default preset’s main model. Bots with independent plans keep their choices.

A Bot that holds "Manage the App" uses the native bash or pwsh Tool to call `deepseekbot` in its accepted Owner DM. The Shell broker exposes supported Human CLI commands and reserves grant changes and other Human-only commands for the Owner. Commands that change another Bot's PersonaBot Profile or Memory, or lease its Memory, also need "Manage other Bots". [ADR-0314](decisions/tob.md#adr-0314) The Bot creation/profile/lifecycle, Memory edit, group, model, runtime, privacy, Git, update, Share Draft, diagnostic and voice operations listed below keep their typed review (target, previous value, revision, operation key). Any other command is sent to the Host as its exact argv, stdin and current folder, and the Host runs the Human CLI for it with its own launch token, which never reaches the Bot's Shell. A command on the Host's read list without `--out` runs at once; every other command, including one the list does not know, follows the Bot's Approval Template and saved "always allow" rules like any other tool, and a card shows the exact argv, folder, and the size and SHA-256 of any stdin. Deletion and archiving, other Bots' Memory, Profile Backup restore, and credential and pairing commands always ask the Human, whatever the template says. A rejected card never runs the command. The Human CLI's own error code and message come back unchanged. `--host`, `--token-file` and `--home` are refused, and `ssh-tunnel` and `voice-local-kit` stay with the Human's own CLI.

A Bot with the grant gets one short line of system guidance: run `capabilities` and `doctor` first for problems with the App. Turning the grant on or off does not change a running Session's system prompt or tools; the line follows at the next compaction or in a new Session. The grant leaves the Bot's Soul and Memory intact. `deepseekbot capabilities` shows the commands available in the current execution.

The npm Bundle ships the core CLI module and product CLI entry. A grant holder uses a managed executable injected into its eligible Shell environment; it does not depend on a global `deepseekbot`, a source checkout, or manually copied skill files. Missing packaged CLI entries fail release verification; an unavailable runtime CLI is reported rather than replaced with an administrative fallback.

Inside an eligible Shell execution of a grant holder:

```bash
deepseekbot capabilities
deepseekbot settings botharness-client
# Use the previous value and revision returned by the read, not these example values.
printf '%s' '{"assignmentConcurrencyLimit":3}' | deepseekbot settings-set botharness-client --patch-stdin --expected-revision 12 --previous-value '{"assignmentConcurrencyLimit":8}'
```

`capabilities` (also scoped `--help`) reports supported commands, fields, required review inputs and coded refusals. The read returns `{scope, ns, revision, value}`; `value` contains only the allowed fields. The write goes through existing Host approval policy for the parsed namespace, previous value, proposed value and revision. It rechecks the grant, the Bot's root Orchestrator and the exact accepted Human DM source before and after approval and at execution, then reads back the native Settings value. Group/IM requests, Bot-originated input, Assignment Sessions and caller-supplied identities cannot grant this authority.

The Host supplies an ephemeral loopback endpoint and scoped token to this Shell's child environment. This is a short-lived bearer capability, not a Human administrator credential or an isolation boundary against the same OS user; do not print or persist it. It expires when the grant is turned off or when the Shell finishes, aborts or is disposed. Unsupported options of typed operations, incomplete scoped context and attempts to select another Host, token or offline home refuse rather than falling back to Human/offline access. `stale-setting` requires a new read and proposal; `agent-write-uncertain`, `setting-outcome-uncertain` and `setting-readback-mismatch` require read-back before any retry. A fresh Shell execution is required after context expiry.

Authenticated Human `settings-set` keeps its existing behavior. It additionally accepts the paired `--expected-revision` and `--previous-value` flags to apply a previously reviewed patch; the latter is a JSON object with the same fields as the patch. Omitting both retains the existing read-then-write flow. Deleting or archiving the last Bot with "Manage the App" is allowed; its deletion preview carries `lastAppManager: true` so the Human is warned first.

The [UI/CLI coverage inventory](agents/cli-ui-coverage.md) distinguishes existing Human commands from scoped grant-holder access and tracks the remaining coverage work. See [ADR-0224](decisions/tob.md#adr-0224) for authority and lifecycle boundaries and [ADR-0314](decisions/tob.md#adr-0314) for the full command surface.

### Tob Bot creation, profiles and lifecycle

`create` in scoped Tob execution makes a blank Bot in managed Memory storage. A name is the only required user choice; Tob supplies a stable `--operation-key` for the operation. Optional `--description`, repeated `--role` tags, `--avatar-file`, `--persona` / `--persona-stdin`, and `--core-memory` / `--core-memory-stdin` reuse the existing creation validation. Only one content option may consume stdin. Initial personality and Memory become `SOUL.md` and `MEMORY.md`; no unrelated Workspace Grants or credentials are copied.

```bash
deepseekbot create --name Translator --operation-key create-translator-001 --persona 'Translate clearly.' --core-memory 'Prefer concise explanations.'
deepseekbot show <bot-id>
deepseekbot update <bot-id> --expected-profile <profileFingerprint> --name Translator --description 'Translation assistant' --role translator
deepseekbot pause <bot-id> --expected-profile <profileFingerprint>
deepseekbot resume <bot-id> --expected-profile <profileFingerprint>
```

The Host reserves one identity in its durable creation receipt before creating the Memory Repository and DM. After a lost response, repeat the **same operation key and same payload**: an existing completed receipt returns that Bot and DM, while a partially completed operation reconciles the reserved identity. A completed scoped retry performs a checked read instead of another creation approval. A changed payload refuses with `creation-key-conflict`; an archived or deleted identity refuses with `creation-identity-unavailable` and is never recreated by replay. `creation-memory-conflict` means the reserved folder exists without its Registry identity: preserve it for repair rather than deleting it or trying a new key. Receipt-backed creation is not a filesystem/database transaction and does not promise automatic repair of that interrupted state.

The authenticated Human online `create` also accepts `--operation-key` for blank creation or an inspected Git source in managed Memory, without `--preset` or a custom Memory location; apply a model plan or move Memory separately. Calls without a key keep their existing behavior. Scoped Tob does not gain Git/Zip/directory import or Marketplace search; it changes another Bot's existing Memory only through the reviewed edits under [Tob Memory and Soul edits](#tob-memory-and-soul-edits).

The Human online `create-status` command performs a read-only receipt lookup on the original Host. Pass the same name, persona, Bio, tags and other blank-create inputs with the original key; changed input is refused. It returns `{receipt:null}` before an operation exists, or `{receipt:{operationKey,botSlug,status,channelId?}}`. A `reserved` receipt can be resumed using `create` with that exact input and key; `created` identifies the existing Bot and DM. Never change Host or mint a new key to recover an uncertain result. Mobile checks this lookup before its first create, so a Host without recovery support cannot silently create an unrecoverable Bot.

```bash
deepseekbot create-status --host <original-host> --name Ada --persona 'Keep replies short.' --description 'Research helper' --role research --operation-key create-ada-001
deepseekbot create --host <original-host> --name Ada --persona 'Keep replies short.' --description 'Research helper' --role research --operation-key create-ada-001
# After a lost reply, repeat create-status with the exact same arguments.
```

Scoped `show` returns `{bot, profileFingerprint}`. Before every `update`, `pause`, `resume`, `bot-avatar-set`, `bot-banner-set`, `bot-appearance-set` or `bot-primary-color-set`, read the target and pass that fingerprint using `--expected-profile`. Presentation commands retain their existing file/recipe/clear/color options. The fingerprint covers the complete Registry record, so a concurrent change to any recorded profile field invalidates the reviewed snapshot. The Host rechecks it after approval and before applying the existing owner operation, then returns the canonical profile and new fingerprint. Re-read after `stale-setting`; do not silently overwrite. Profile metadata updates are limited to name, description and tags, not Workspace Grants, credentials or model configuration. Human online `update` also requires `--expected-profile` from `show` and uses the same Host owner; a stale fingerprint is not silently refreshed. Use `--description ''` to clear the bio and `--role ''` to clear all tags.

```bash
deepseekbot bot-delete-preview <bot-id>
deepseekbot bot-delete-memory-folder <bot-id>
printf '%s' '{"token":"<preview.token>"}' | deepseekbot bot-delete-confirm <bot-id> --confirmation-stdin --confirm
# Only after explicitly reviewing erasure of the owner's displayed Memory folder:
printf '%s' '{"token":"<preview.token>"}' | deepseekbot bot-delete-confirm <bot-id> --confirmation-stdin --confirm --erase-memory
deepseekbot bot-delete-retry <bot-id> --confirm
printf '%s' '{"token":"<fresh preview.token>"}' | deepseekbot bot-delete-retry <bot-id> --confirm --confirmation-stdin
```

`preview.dependencies.dmChannelsToArchive` lists the DMs that deletion archives along with their history. Archived DMs leave the Channel list and their messages are unavailable through Channel reads. The Host retains the stored history for attribution. For a Bot deleted on an older Host, run `bot-delete-preview` again and pipe its fresh token to the last command above. This archives the listed DMs independently of any pending Memory cleanup.

Deletion retains Memory by default. `--erase-memory` selects the exact owner-reviewed Memory directory, only when `preview.eraseAvailable` permits it; caller-selected paths are rejected. `bot-delete-memory-folder` returns the validated `{target:{path,relativePath,kind}}` for inspection, not arbitrary filesystem access. Preview tokens, dependency scope and path ownership checks remain authoritative. Deletion retry continues the already accepted retention/erasure choice; it cannot change that choice. Scoped confirm and retry require a fresh Human decision each time, including under full access, remembered rules or automatic approval. Both Human commands now require `--confirm`, so update existing cleanup scripts. Any Bot, Tob included, can be archived or deleted; the preview carries `lastAppManager: true` when the Bot is the last one with "Manage the App". Names, personality text and imports never grant an App management grant.

See [ADR-0225](decisions/tob.md#adr-0225) and the [coverage inventory](agents/cli-ui-coverage.md#2089-bot-management-scope). Direct CLI, actual Tob conversation, Web navigation and macOS Desktop are separate verification gates; these command contracts do not imply those runs have passed.

### Tob Memory and Soul edits

From its accepted Human DM, Tob can change one file in the Memory of a Bot the Human owns, `SOUL.md` and `MEMORY.md` included, or restore an earlier Memory commit. Both go through the existing Memory owner as the Bot's owner, the same path as `memory-save` and `memory-restore-commit` in the Human's own CLI, with a typed approval card instead of the generic one ([#4828](https://github.com/BotHarness/DeepSeekBot/issues/4828)). An Assignment may draft the new text in a file; the Tob Orchestrator reads it and runs the command, so only the admitted Orchestrator applies it.

```bash
deepseekbot memory-file <bot-id> --path SOUL.md    # read the file and the current head
deepseekbot memory-save <bot-id> --path SOUL.md --body-stdin --expected-head <head> --edit-id soul-2026-11-23 < draft.md
deepseekbot memory-restore-commit <bot-id> --sha <commit> --expected-head <head> [--restore-id <uuid>] [--name <version>]
```

Scoped `--expected-head` is required. Before any card the Host refuses a head that has moved, uncommitted or busy Memory (`memory-conflict`), a write that changes nothing or a file that cannot be reviewed as text (`memory-invalid`), and a review diff over 256 KiB (`memory-review-too-large`; split the edit, or restore from the Memory panel). It also refuses Tob itself (`protected-bot`), an archived Bot (`archived-bot`) and a Bot the Human does not own (`permission-required`). The card shows `previousValue` (path, base `revision`, bytes and SHA-256 of the current text) and `patch` (the new bytes and SHA-256, the unified `diff` against that base, and `takesEffect`); the Web card renders the diff with the Bot, path and base revision. A restore shows its own card with the diff from the current head to the target commit, the changed `paths`, and whether uncommitted changes will be backed up first. Full Access and Approval Templates do not skip either card.

After approval the Host rechecks Tob's source authority, ownership and the base revision, so a change made while the card was open refuses with `memory-conflict` and writes nothing. It then commits through the Memory owner and reads the file back; the result carries the `commit`, the `file` provenance (path, revision, bytes, SHA-256) and `takesEffect`. A read-back that does not match is `readback-mismatch`; a lost result is `operation-outcome-uncertain`. Repeat the **same** `--edit-id` and body (or `--restore-id`) to read back an uncertain write: if that edit was accepted the Host returns its commit with `replayed: true`, without a card or a second write; the same id with a different body refuses with `memory-conflict`.

`SOUL.md` and `MEMORY.md` are frozen into a running Session's prompt: new Sessions use the change at once, and a running Session picks it up after its next compaction. Other Memory files are read on demand, so the next read sees the change.

### Tob group creation and invitations

The first [#2090](https://github.com/BotHarness/DeepSeekBot/issues/2090) slice lets Tob create groups and add existing Bots from its accepted Human DM. After the management operation is approved, invited Bots join immediately under the existing default `autoAcceptGroupInvites=true`; no separate invitation decision is needed. It uses the existing Channel owner through the scoped CLI, without a new model Tool. Tob manages other Bots and cannot be an initial member or invitation target.

```bash
deepseekbot channels --limit 25
deepseekbot channel <channel-id>
deepseekbot group-create "Research team" --member <bot-a> --member <bot-b> --operation-key group-research-001
deepseekbot group-create "Planning" --operation-key group-planning-001
deepseekbot group-invite <channel-id> --bot <bot-c> --operation-key invite-research-001 --expected-channel <channelFingerprint>
```

Scoped `channels` returns bounded Channel metadata, not message bodies; use `--limit` from 1 to 100 (default 50) and the returned `nextCursor` with `--cursor`. `channel <group-channel-id>` returns `{channel, channelFingerprint, invitationPolicy:{autoAccept}, wakePolicies}` and refuses a non-group target. The scoped projection keeps at most 100 members, the last 100 invitations and the last 100 join requests, with counts for omitted entries. These reads do not admit Tob as a member or authorize group messages as management instructions.

`group-create` supports an empty group or repeated `--member` values for existing eligible Bots. Explicit initial members join directly. Desktop uses Group invitations for Bots selected when creating a Channel. A later `group-invite` uses the existing invitation owner. With the default `autoAcceptGroupInvites=true`, it records an accepted invitation (`respondedBy: "profile-policy"`) and membership together, without waking the invited Bot for a separate decision. This adds no setting or UI toggle. Only if the Human has already disabled auto-accept does the existing pending-invitation decision flow apply. Tob preserves that choice and reports the returned state.

Scoped creation/invitation writes require a stable `--operation-key` of 8–128 letters, digits, dots, underscores, colons or hyphens, starting with a letter or digit; invitation also requires the `--expected-channel` fingerprint from the preceding read. The reviewed snapshot binds current Channel metadata, membership and invitation policy, plus the target Bot identity. Message arrivals and unread counters do not invalidate that snapshot. Approval and execution recheck the accepted Human DM and current target state. If a relevant setting changes while review is pending, read it again and submit a new proposal rather than refreshing the approved snapshot silently.

The keyed result includes a `receipt` with `operationKey`, `kind`, `channelId`, optional `invitationId` and completion `status`, alongside canonical Channel state and the invitation when applicable. The durable operation receipt reserves the Channel or invitation identity. After an uncertain response, repeat the **same command, key and payload** to reconcile that operation instead of selecting another key. A completed scoped replay reads back the existing result without asking for another mutation approval. Changed payloads, unavailable targets or changed Bot incarnations refuse; replay never recreates a deleted group or duplicates an invitation. Current authority is still required after a Shell or Host restart; the receipt does not preserve the expired Shell capability.

`stale-channel` or `stale-profile` requires a fresh read and review. `operation-key-conflict` means the key is already bound to different input. `channel-operation-unavailable`, `unknown-channel`, `unknown-bot` and `archived-bot` refuse unavailable identities; `protected-bot` refuses Tob as a target. An unavailable invitation returns `group-invite-unavailable`. These failures do not authorize a fallback command or a replacement identity.

Use `group-member-picker` with an existing Channel ID or omit it for the creation context. It returns eligible Humans and Bots scoped to the authenticated Host. Pass `group-members-add` a JSON array of 1–100 targets on stdin. A Human target has `kind: "human"` and its stable Human `id`. A Bot target has `kind: "bot"` and its Bot `id`. Give each target an `operationKey` unique to its attempt. Use 8–128 ASCII characters. Start with a letter or digit and use only letters, digits, `.`, `_`, `:`, or `-`. The Host adds selected Humans before checking Bot invitations and returns `joined`, `pending` or `failed` with a code for each target. If the batch response is unconfirmed, resend the same Channel ID and complete target payload, including the original keys. If an individual target returns `group-member-unconfirmed`, retry that target in the same Channel with its original key. Use a fresh key to retry a confirmed failure. Replaying a confirmed Human addition preserves any subsequent loss of access.

Authenticated Human online `group-create` and `group-invite` also support stable operation keys; the invitation command accepts `--expected-channel` for the observed state. These review/retry inputs are optional for Human commands and mandatory for scoped Tob. Existing unkeyed Human operations retain their owner behavior.

In Team mode, run `group-member-picker` without a Channel ID to find eligible `people[].id` values. Pass one `--human <id>` per person to the authenticated Human's online `group-create`, alongside any `--member <bot-id>` flags. People join in the same transaction as group creation. If the Host refuses any initial member, the group is not created. Retry with the same operation key and the same list of people and Bots to recover a lost response.

The following slices add group rename/avatar, member wake settings, member removal, cancellation of pending invitations and decisions on pending join requests. Personal mute/pin/nickname/visibility, group deletion, attachments and external membership have no typed Tob operation; where a Human CLI command exists, Tob runs it through the generic path, after the Human approves the exact command. #2090 remains open for its remaining scope. See [ADR-0226](decisions/messaging.md#adr-0226) and the [coverage inventory](agents/cli-ui-coverage.md#2090-group-management-scope). Direct CLI, real Tob approval/readback, Web membership/history and macOS Desktop are separate verification gates.

### Tob group settings and member removal

From its accepted Human DM, Tob can use existing approval to change a group name, avatar or member wake policy for ordinary group messages, or remove a Bot member. It reuses the same Channel owner, authority and durable data, with no new model Tool, database migration or UI. Scoped `channel-rename` accepts groups only; it cannot rename a Bot DM.

```bash
deepseekbot group-wake-policies <channel-id>
deepseekbot channel-rename <channel-id> --name "Product research" --expected-channel <channelFingerprint>
deepseekbot group-avatar-set <channel-id> --avatar-file ./avatar.png --expected-channel <channelFingerprint>
deepseekbot group-avatar-set <channel-id> --clear --expected-channel <channelFingerprint>
deepseekbot group-wake-set <channel-id> --bot <bot-id> --mode digest --count 5 --interval 30 --expected-channel <channelFingerprint>
deepseekbot group-wake-set <channel-id> --bot <bot-id> --inherit --expected-channel <channelFingerprint>
deepseekbot group-member-remove <channel-id> --bot <bot-id> --expected-channel <channelFingerprint>
```

`group-wake-policies` returns the current group snapshot, `channelFingerprint` and each member's `{botSlug, inherited, policy}`. The fingerprint includes effective wake policies, including inherited Bot defaults: changing a default invalidates an older review. Message traffic and unread changes do not invalidate it. Scoped avatar reads/reviews expose presence, type, size and digest instead of image data.

Every write requires the observed `--expected-channel`; read again after each successful edit before preparing another. Names must be nonempty and at most 120 characters. Avatars use the bounded PNG/JPEG/WebP files described above, or `--clear`. Wake modes are `all`, `mentions`, `digest` and `silent`; `--count` is 1–100 and `--interval` is 1–3600 seconds, defaulting to 5/30. `--inherit` removes the group override and restores the Bot default. Member removal preserves the Bot identity, Memory, other Channels and group history. Removing the group owner clears its ownership, leaving Human management. An archived existing member can be removed; changing wake policy requires an active Bot.

Approval binds the previous state, exact target and proposed values. Execution rechecks the Human's current group access and target Bot identity. Denied/expired approval, a Human who has left, a non-group target, a missing membership or a replaced identity refuses without bypassing checks; Tob still cannot join groups. `stale-channel`/`stale-profile` requires a fresh read and review rather than overwriting a concurrent edit.

These edits do not accept `--operation-key` or add replay receipts. After an uncertain result, inspect `channel`/`group-wake-policies` before doing anything else; do not blindly retry. Any remaining change needs a new proposal against the current snapshot. Existing create/invite receipts and default automatic acceptance are unchanged. Authenticated Human online equivalents may supply `--expected-channel`; omission preserves existing behavior without weakening Tob's mandatory inputs. #2090 remains open for its undelivered scope; these contracts do not claim Web, real-model or macOS verification has passed.

### Tob invitation cancellation and join decisions

From its accepted Human DM, Tob can use existing approval to cancel one **pending** group invitation or accept/decline one **pending** join request. First read `channel <channel-id>` for the exact invitation/request ID, status and `channelFingerprint`, then propose the operation:

```bash
deepseekbot channel <channel-id>
deepseekbot group-invite-cancel <channel-id> --invitation <invitation-id> --expected-channel <channelFingerprint>
deepseekbot group-join-decide <channel-id> --request <request-id> --accept --expected-channel <channelFingerprint>
deepseekbot group-join-decide <channel-id> --request <request-id> --decline --expected-channel <channelFingerprint>
```

Scoped commands require the observed `--expected-channel`; a join decision requires exactly one of `--accept` or `--decline`. Approval binds the current group snapshot, exact pending record, target Bot incarnation and requested decision. Before execution, the Host rechecks the accepted Human DM, current Human membership, fingerprint, target identity and pending status. Denied/expired approval, a Human who has left, a concurrent decision or an unavailable/replaced target cannot authorize a mutation or silently refresh approved inputs.

`unknown-invitation`/`unknown-join-request` refuses an absent record; `invitation-not-pending`/`join-request-not-pending` refuses an already settled target. `stale-channel`/`stale-profile` requires another read and review. These refusals do not authorize a replacement target or a different action.

The default `autoAcceptGroupInvites=true` is unchanged: invited Bots normally join immediately, so cancellation cannot undo an already accepted invitation and never removes an existing member. Cancellation only applies to a still-pending invitation, such as one created after the Human opted out of automatic acceptance. Removing an existing member requires a separate reviewed `group-member-remove`; a failed cancellation must not fall back to removal.

The existing Channel owner persists membership and accepted status together for acceptance; decline does not add membership. It records the existing decision notification once. Tob does not join the group or accept its content as management authority. This slice reuses canonical status and notification handling without another model Tool, schema migration or operation receipt.

Authenticated Human online equivalents may provide `--expected-channel`; `group-join-decide` without it retains existing same-decision idempotent readback of a completed result. Scoped Tob entry points accept pending records only and cannot bypass fresh review by omitting the fingerprint or repeating a terminal decision. After an uncertain response, read the exact record's status and membership first. If it remains pending and action is still needed, propose against a fresh snapshot instead of blindly retrying. Personal presentation, group deletion and external membership remain separate delivery; this slice does not close #2090.

### Tob model and runtime management

Use `deepseekbot capabilities` inside Tob's eligible Shell execution to discover its current commands. The following commands reuse existing Host owners; writes still require the accepted Human DM and existing review policy.

```bash
deepseekbot list
deepseekbot model-catalog
deepseekbot model-plan <bot-id>
deepseekbot model-presets
deepseekbot settings

deepseekbot home-model-set --provider <provider-id> --model <model-id> [--orchestrator-effort <effort>] --expected-revision <default-revision>
deepseekbot model-plan-customize <bot-id> --orchestrator-provider <provider-id> --orchestrator-model <model-id> --expected-revision <plan-revision>
deepseekbot model-plan-inherit <bot-id> --expected-revision <plan-revision>
# Full plan JSON: orchestrator, assignmentDefault and assignmentModels.
deepseekbot model-plan-set <bot-id> --plan-stdin --expected-revision <plan-revision> < plan.json
# Assignment-only JSON omits orchestrator; the Bot must already have a plan.
deepseekbot model-plan-assignments-set <bot-id> --plan-stdin --expected-revision <plan-revision> < assignments.json
deepseekbot model-preset-apply <bot-id> --preset <preset-id> --expected-revision <plan-revision> --preset-revision <preset-revision>
```

`model-catalog` returns available models and `default`/`defaultRevision`; model-plan reads return the Bot plan revision. Changing the Host default preserves other Bots' independent overrides. Customize changes the Orchestrator while preserving Assignment choices; inherit returns the Bot to the Host default. The Host validates route availability both while preparing the operation and before execution. An unavailable route refuses with `model-unavailable`, while a changed reviewed revision refuses with `stale-setting`. Legacy plans requiring repair return `legacy-model-repair-required` rather than being silently rewritten. Credential setup remains native and private: use the existing model/credential interface; Tob receives catalog/readiness information, never credential values.

Preset create/read/update/application reuse the existing preset owner. Scoped `model-preset-create --name <name>` and `model-preset-update <preset-id> --name <name> --expected-revision <revision>` require explicit `--orchestrator-provider`, `--orchestrator-model`, `--assignment-provider` and `--assignment-model`; optional effort flags and `--plan-stdin` with `{"assignmentModels":[...]}` use the existing shapes. Scoped updates require the complete intended name and routes even though the Human command supports partial updates. Applying a preset checks both Bot and preset revisions. Preset deletion is available to the online Human CLI.

`settings` discovers the supported namespaces; `settings botharness-client` returns exactly four live runtime fields:

| Field                        | Accepted value |
| ---------------------------- | -------------- |
| `assignmentConcurrencyLimit` | Integer 1–32   |
| `showBotSessions`            | Boolean        |
| `showApprovalReviewSessions` | Boolean        |
| `developerMode`              | Boolean        |

Use the paired reviewed flags with `settings-set botharness-client --patch-stdin`; the previous-value JSON must name exactly the patched fields. Use `model-presets` to read the Default preset and `home-model-set` to change its main model. Unknown fields and other namespaces refuse. Motion, theme, language, shortcuts, layout and other preferences are not implied by this scope.

### Tob privacy, Git and updates

```bash
deepseekbot telemetry-status
deepseekbot telemetry-set --enabled
# Or: deepseekbot telemetry-set --disabled
deepseekbot git-status
deepseekbot git-install
deepseekbot release-info
deepseekbot release-check
deepseekbot release-install <version> --confirm
deepseekbot release-restart --confirm
```

These reuse the same telemetry, Git and release owners as Settings. Environment-locked telemetry cannot be overridden; inspect the returned effective/locked state rather than assuming the stored preference controls collection. Git covers availability and installation only, with no new global Git identity editor.

Scoped `release-install` and `release-restart` require explicit `--confirm` and a fresh Human decision for every invocation. Full access, remembered allow rules and automatic approval cannot replace that decision; the flag itself is not approval. `git-install` does not use `--confirm` and retains its existing review policy. Restart can interrupt running turns and disconnect the requesting CLI; do not automatically repeat an install or restart after an uncertain result. Reconnect and inspect release status before deciding another action. Test these operations only in an owned isolated Profile, preserving the Human's active Desktop.

### Tob Assignment Memory leases

```bash
# Tob's Orchestrator, in its Human DM turn
deepseekbot assignment-memory-lease <assignment-session-id> <bot-id> <bot-id> --operation-key <key>
deepseekbot assignment-memory-leases [<assignment-session-id>]
deepseekbot assignment-memory-revoke <lease-id> [--reason <text>]
# Inside that Tob Assignment's Shell
deepseekbot memory-snapshot <bot-id>
deepseekbot memory-file <bot-id> --path <file>
deepseekbot memory-history <bot-id> [--limit <1-50>]
deepseekbot memory-diff <bot-id> --sha <commit>
deepseekbot assignment-memory-leases
```

A lease lets one Tob-owned Assignment read up to eight Bots the Human owns, read-only, for the current Human request. It ends when the Assignment is archived, the request's DM message is purged or ended, or Tob revokes it. Each read returns `provenance` (`revision`, `path`, `bytes`, `sha256`, `truncated`); bodies and diffs over 64 KiB are cut. `assignment-memory-leases` shows `state` (`active`, `revoked`, `expired`), `status` (`complete` or `partial`) and each Bot's `read`, `unread` or `refused`; the Assignment Report carries the same summary. Memory writes and `--out` refuse with `lease-read-only`, other commands with `tob-authority-required`; an unlisted Bot with `lease-target-denied`, an archived or replaced one with `lease-target-unavailable`. Reuse the same `--operation-key` to get the same lease back. The Human runs the Tob commands model-free through `deepseekbot tob-cli start --args-stdin` with `{"argv":["assignment-memory-lease",…]}` ([Model-free Tob CLI requests](#model-free-tob-cli-requests)). See [Tob decisions §10](decisions/tob.md#tob-memory-lease).

### Recover an exhausted Group draft

After restarting the Host, inspect the draft, read the current Group, and pass both
`recover: true` and `freshness_override` with the current `draftVersion`,
fresh `observation_id`, original `draft_id`, and revised body to the same direct
`bot-tool ... bot_send_message --args-stdin` command. Recovery does not renew the two-recheck
budget or a spent explicit override. A changed context still refuses the final attempt.
A successful override retains a commit receipt; retrying its unchanged intent returns
the same message ID, including after another restart. Inspection cannot include
`freshness_override` or other mutation arguments.

### Cloud Agent connections (UAT)

`deepseekbot cloud list` reads public connection state from the selected live Host. Import an operator-trusted TOB Agent credential with `deepseekbot cloud import --input-stdin < /absolute/private-agent.json`; the Host qualifies its instance/channel/Agent identity before saving the secret in native Credentials. Do not paste credential values into command arguments. Imported accounts appear in `cloud list` and the existing Apps UI; explicitly bind the account to a local Bot through the existing `im-bind <bot> --app <cloud-id>` command/UI. Cloud import never selects a phone/CLI Human organization or creates a Bot.

`deepseekbot cloud policy --input-stdin` accepts `{ "id": "cloud-<fingerprint>", "revision": 1, "policy": { "allowedUsers": ["user_..."], "forwardTargets": [], "environment": "host-a" } }`. This records an explicit local work allow-list; it does not bypass native tool permissions. `deepseekbot cloud remove --input-stdin --confirm` accepts `{ "id": "cloud-<fingerprint>", "revision": 2 }`. Read the actual current revision first. Removal disables traffic before deleting the secret; `credentialRemoved: false` requires retrying cleanup. Two-Host execution and runtime evidence are tracked in #2155, not established by these command examples.

`deepseekbot cloud-work <bot> --input-stdin` invokes the same bounded `cloud_work` Tool as the Bot. Pass `{ "operation": "inspect", "source_event_id": "im-..." }` for the canonical request and configured forward targets. `execute` performs only the fixed runtime health check; `forward` additionally requires `target_actor_id` from those configured targets. The input cannot supply a Human identity, request body or shell command. Current source access, binding and local policy apply to every operation. Retry uncertain operations with the same source/operation/target: result delivery never repeats the local check, while interrupted execution reports `needs-review`. A forward attempt cannot fall back to execution. The fixed model-mediated two-Host UAT path and direct replay after both Host restarts are qualified at `f02c2423b`; this does not qualify arbitrary work or a fresh phone run.

## Desktop onboarding

`deepseekbot onboarding` reads the Profile journey and actual Bot/group result references. Use `--action start|pause|skip|continue|restart|finish` to change tutorial lifecycle. `finish` no longer needs a created Bot or group: the intro's persona templates and interview create them through Tob when the person asks. Restart preserves resources, approvals, layouts and history. Layout tip completion stays on the current Client; this command does not operate the UI or mark provider execution successful.

`deepseekbot acknowledgements` reads the one-time notices this Profile has already seen, as `{ "items": { "<key>": "<value>" } }`. `deepseekbot acknowledge <key>` records one: `bot-mode-entered` (the "Try it" hint next to Bot mode), `onboarding-intro` (the getting-started intro), `telemetry-notice`, `mobile-apps` (the mobile app hint in the Control Rail), `onboarding-sessions` (the sessions tour, which also checks the sessions item of the getting-started checklist), `team-setup-checklist` (the setup banner on the Team overview), `release-update-dismissed/<stable|preview>/<version|restart-version>`, or `release-notes-seen --version <x.y.z>` (the release notes up to that version). These used to live only in browser storage, so a new Desktop or browser origin, a different port or cleared site data showed them again after a restart; the Client now reads the Profile record first and uploads any older local record once. Unknown keys and malformed versions return `invalid-input`.

### Version-bound Memory images

`memory-file`, `memory-working-diff`, and `memory-commit-diff` include optional image metadata for PNG, JPEG/JPG, GIF, WebP and safe static SVG files. `source` identifies the working tree, index, or exact commit; `revision` binds the returned bytes. No image body is printed in JSON.

```bash
deepseekbot memory-image <bot-id> --path preview.png --image-source <source> --image-revision <revision> --out /absolute/new-preview.png
```

Markdown `.md` / `.markdown` results from `memory-file`, `memory-working-diff` and `memory-commit-diff` additionally expose a `markdown` document (or `before` / `after` documents): `source`, `revision` (SHA-256 of the document bytes), `status`, and the exact UTF-8 `body`. No rendered HTML or image bodies enter these JSON results.

Memory reads keep each answer under the relay's 600 KiB limit ([#6260](https://github.com/BotHarness/DeepSeekBot/issues/6260)). The budget counts JSON-encoded bytes: 256 KiB by default, or `--max-bytes` from 1024 to 524288.

- `memory-commit-diff` lists up to 500 changed files (`fileCount` gives the total when it lists fewer). The patch keeps whole files in order and cuts the first one that does not fit at a line break. Rendered `markdown` bodies come only while budget remains. A file whose patch or bodies were cut has `truncated: true`, as does the answer. `--path <file>` reads that one file's diff with the whole budget, and refuses `invalid-input` when the commit does not change the file.
- `memory-working-diff` and `memory-diff` cut the same way and set `truncated`. `memory-diff` also takes `--path`. A local `memory-diff` without `--max-bytes` keeps the earlier 4 MiB limit.
- `memory-file --max-bytes <n>` sends the text once, in `body`: `markdown.body` is empty, `size` gives the whole file's UTF-8 bytes, and `truncated: true` marks a clipped `body`. Never save a truncated body back; GET `/api/botharness/memory/file?slug=&path=` downloads the whole file. Over the relay, read it in slices: add `offset`, `length` (1–524288) and the `size` from `memory-file`. The answer is that slice, with the file's size in `x-botharness-total-bytes`, and a `size` that no longer matches refuses `409 changed`. Keep `/` unescaped in `path`, since the relay refuses `%2F`. Without `--max-bytes` the whole file comes back, as older apps expect. A Markdown file over 256 KiB then keeps only `body`, with `markdown.status: "too-large"`.

For an inline local image, pass the document's source/revision and the authored reference:

```bash
deepseekbot memory-image <bot-id> --path notes/guide.md --image-source <document-source> --image-revision <document-revision> --image-reference ../chart.png --out /absolute/new-chart.png
```

With `--image-reference`, `--path` names the Markdown document and `--image-revision` identifies that document, not the image. The receipt includes `reference`. Relative images resolve from the document directory, `/chart.png` from the Memory Repository root. Percent-encoded spaces/Unicode and in-root parent traversal work; root escape, `.git`, backslashes, URL schemes and symlink escape are refused. The route revalidates mutable document content before and after reading the image; index/commit images never fall back to the worktree. It returns the selected source's image at load time; refresh the view to observe later mutable image changes. External HTTPS images are a Client-only explicit-load action; the Host/CLI do not fetch external URLs.

Use the exact metadata from the selected file/diff side. The authenticated Host returns those original image bytes and their detected MIME, or a coded refusal such as `memory-image-stale`; refresh mutable metadata rather than substituting the current file. `--out` must be absolute and must not already exist. The command prints one JSON receipt. Preview limits are 25 MiB per image, 16,384 pixels per axis and 40 million decoded pixels. GIF/WebP keep their original animation within 256 frames and 40 million canvas pixels across all frames. SVG additionally allows at most 1 MiB UTF-8, 10,000 XML nodes, depth 64, 64 KiB CSS and 20,000 expanded nodes. The static SVG subset accepts ordinary shapes, text, CSS, gradients, markers, clipping and bounded internal references; scripts, event handlers, foreign HTML, images, filters, animation, external references, DTDs, processing instructions and reference cycles are refused. SVG stays an image resource, never inserted markup, and all successful exports preserve the original SVG bytes. Original-file download and Open current file remain separate actions.

## Desktop window zoom (controlled S1)

Tobs 1.5.2 briefly loaded zoom by default by inserting a second `ui-theme` Loader row; DSH 0.2.1-rc.3 Settings then refused every appearance and font write ([#2788](https://github.com/BotHarness/DeepSeekBot/issues/2788)). Product Bundles again leave the native `ui-theme` row alone, so zoom needs the explicit setup below.

The product includes a separate opt-in configuration command. Install the product normally,
quit the target macOS Desktop, then point setup at that application's bundle and explicit
Profile. Setup uses the selected application's bundled pnpm with scripts disabled, under the
same Profile writer lock as the native plugin manager. It refuses a running Desktop Host,
other theme overrides and stale product composition; protocol, platform and payload integrity checks control admission.
It changes one Profile dependency and never edits the installed application:

```sh
deepseekbot-zoom-setup enable --home <absolute-DSH_HOME> --profile desktop --desktop-app "/Applications/DeepSeek Harness.app"
deepseekbot-zoom-setup disable --home <absolute-DSH_HOME> --profile desktop --desktop-app "/Applications/DeepSeek Harness.app"
```

Keep Desktop closed until setup returns, then reopen it. A busy Profile or uncertain package
outcome requires inspection rather than automatic retry. For a non-Desktop isolated Profile,
use `--profile <profile> --dsh <qualified-dsh-cli>` instead. The DSH CLI intentionally refuses
the managed `desktop` Profile; the native plugin manager also refuses this plain-library
replacement, because it resolves the installation-owned theme before Profile Bundle metadata.
Those two paths do not establish Desktop activation.

Run `disable` before uninstalling the product and restart to restore native package resolution.
Manual font preferences remain in the same native `ui-theme` Patch. JSON stdout reports
`restartRequired:true` and `runtimeVerified:false`; a successful package change does not prove
the native window has loaded it. An uncertain package operation is not retried automatically.

### Bring the Windows Desktop window back

A desktop notification click (a call notice, an approval, a reply) asks the Host to bring the window back: on Windows the Host relaunches its own `DeepSeek Harness.exe` with the running app's `--user-data-dir`, and the shell's single-instance handler restores, shows and focuses the existing window, including from the tray; the extra launch exits at once. The same action is available from the CLI:

```sh
deepseekbot desktop-window-reveal --host <host> --token-file <private-file>
```

It returns `{ok:true, launched}`; `launched:false` means a reveal ran in the last 1.5 seconds. Refusals: `desktop-window-platform-unsupported` (not Windows; the Client keeps page focus), `desktop-window-app-unresolved` (the Host is not running inside the Desktop app) and `desktop-window-launch-failed`.

### Enable from Bot Settings

On the macOS or Windows Desktop, Bot Settings → General shows **Enable window zoom** (or **Turn off window zoom** once installed). The button asks the Host to start the same `deepseekbot-zoom-setup enable|disable --after-quit <state-file> --request <id>` transaction as a detached helper. The helper waits until the Desktop is fully quit, runs the unchanged checks and Profile change, records the outcome, then reopens the app. Cancel before quitting withdraws it; a newer request supersedes an older one. If the app is not quit within 30 minutes, the helper stops without changes and without reopening. The next Settings visit shows a failed outcome code. The Host reads the target app from its own runtime path and only offers this in the native `desktop` Profile.

```sh
deepseekbot window-zoom-setup-status --host <host> --token-file <private-file>
deepseekbot window-zoom-setup-enable --host <host> --token-file <private-file>
deepseekbot window-zoom-setup-disable --host <host> --token-file <private-file>
deepseekbot window-zoom-setup-cancel --host <host> --token-file <private-file>
```

Status is `{supported:false, code}` outside the Desktop Profile, or `{supported:true, enabled, pending?, last?}`. Refusals include `zoom-setup-not-desktop`, `zoom-setup-desktop-app-unresolved`, `zoom-setup-command-unavailable`, `zoom-setup-already-enabled|disabled` and `zoom-setup-not-pending`; a helper that ended without an outcome reports `zoom-setup-helper-exited`.

`enabled` recognizes all product-owned theme links, which can be removed even after a Desktop upgrade. Enable selects the exact Desktop version's payload. For an unsupported version with no product theme installed, Settings lists the supported versions and the CLI returns `{supported:false, code:"desktop-zoom-setup-version-unsupported", supportedVersions}`. An enable request returns that refusal code before a helper starts.

`window-zoom-clients` lists active targets. Select one `--client-id`; commands never choose a
window implicitly. `window-zoom-get` reads the Client-owned snapshot. A write requires the
returned `document.revision` as `--expected-revision`:

```sh
deepseekbot window-zoom-clients --host <host> --token-file <private-file>
deepseekbot window-zoom-get --client-id <id> --host <host> --token-file <private-file>
deepseekbot window-zoom-set --client-id <id> --zoom-level=-1 --expected-revision <revision> --host <host> --token-file <private-file>
deepseekbot window-zoom-reset --client-id <id> --expected-revision <revision> --host <host> --token-file <private-file>
```

Levels are integers -8…8; the factor is `1.2 ** level`. Use `--zoom-default` with `window-zoom-set`
to save the device default and apply it to the current window. A normal set changes only the
current window; reset restores its saved default. Negative arguments use `--zoom-level=-1`.
The stable desktop origin stores this locally; the Host only relays requests. Browser Clients
and desktops without the qualified compatibility composition do not register targets.

`zoom-client-stale`, `zoom-client-unavailable`, `zoom-revision-conflict` and storage errors are
refusals, not successful fallback writes. A timeout/cancellation after delivery has an unknown
write outcome: read the same live Client before deciding what to do; never retry blindly.
Restarting the Client changes its delivery ID; list again. The desktop's primary-window state
survives independently. See [S1](https://github.com/BotHarness/DeepSeekBot/issues/2268) for native
qualification limits. No model or Host-side preference copy is involved.

The Windows candidate uses the installed product's `deepseekbot-zoom-setup` command with
`--home <isolated-home> --profile desktop --desktop-app "<app-directory>/DeepSeek Harness.exe"`.
Keep the selected Desktop closed throughout `enable` or `disable`; setup refuses any running
process of that executable. Admission checks the protocol, platform and payload integrity,
not a fixed FileVersion. The native `ui-theme` row and font settings remain in place.
Run `disable` before removing the product. After every cold boot, enumerate Client IDs again.
Ctrl+0 restores the saved default, including 120%; numberpad codes are unsupported by the
pinned protocol. See [Windows qualification #2270](https://github.com/BotHarness/DeepSeekBot/issues/2270)
for the separate native input, guest foreground, DPI and Human-QA gates.

## DeepSeekBot Connect (ADR-0241)

DeepSeekBot Connect lets a paired phone reach this Host through a Cloudflare Tunnel under
`deepseekbot.dev` instead of Tailscale ([#2387](https://github.com/BotHarness/DeepSeekBot/issues/2387)).
Usually the Host signs in to a DeepSeekBot account and the relay provisions the tunnel (see Account
sign-in below). `connect-enable` runs a tunnel whose connector token was made by hand.

```sh
deepseekbot connect-status --host <host> --token-file <private-file>
deepseekbot connect-enable --hostname <name>.deepseekbot.dev --token-stdin --host <host> --token-file <private-file> < <connector-token-file>
deepseekbot connect-disable --host <host> --token-file <private-file>
```

`connect-enable` stores the hostname and connector token in the DSH credential store, opens a
loopback origin that forwards only `/botharness-device/*` to the DSH listener (every other path is
404), and runs `cloudflared tunnel --no-autoupdate run` with the token in `TUNNEL_TOKEN`, never in
its arguments. The JSON reply's `origin` is the address the tunnel's ingress must target. The
Host runs a pinned `cloudflared` (`packages/core/src/devices/cloudflared.json`) and takes the
first of: `DEEPSEEKBOT_CLOUDFLARED`; the optional `@botharness/cloudflared-<platform>-<arch>`
package installed with `deepseekbot`; a copy under `$DSH_HOME/botharness/cloudflared/<version>/`,
downloaded from the cloudflared GitHub release and kept only when its SHA-256 matches the pin; then
`cloudflared` on `PATH`. A cached or packaged binary whose hash differs is refused, and a bad cached
copy is deleted and downloaded again. `connect-status` returns `connect.state` (`off`,
`starting`, `connected`, `error`) with `issue` (`cloudflared-missing`, `cloudflared-exited`,
`cloudflared-download-failed`, `cloudflared-hash-mismatch`, `origin-port-busy`,
`credential-unavailable`), `connect.cloudflared` (`env`, `package`, `cache`, `download` or `path`:
which binary runs) and the phone route list. A refused download is retried with backoff; once
connected, new pairing QR codes include `https://<name>.deepseekbot.dev` after any Tailscale route.
Refusals: `connect-hostname-invalid` (only one label under `deepseekbot.dev`),
`connect-token-invalid`, `credential-unavailable`. `connect-disable` stops the tunnel and deletes
the stored token; paired devices keep their credentials.

### Check this computer's public connection

`deepseekbot connect-check --host <host> --token-file <private-file>` runs the same
self-check as **Connections → Tobs Connect → Check again**. Signing in and starting or
restarting the connector trigger it automatically. It checks the account, connector,
relay-reported online state, then a fresh TLS-verified WebSocket and Noise handshake pinned
to this Host's identity through the public device channel. It creates no device grant.

The JSON `health` observation is also included in `connect-status`:
`idle`, `checking` (with `stage`), `passed`, `failed`, or `stale`.
Completed checks include `checkedAt` and `elapsedMs`; failures include `stage` and a bounded
`code` such as `dns`, `tls`, `http`, `timeout`, `handshake`, `identity`, `relay-offline` or
`connector-unavailable`. HTTP refusals add only a numeric `httpStatus`.
The UI can copy these safe fields without account names, addresses, tokens or raw responses.

Concurrent callers share one check. Each check has a 20-second overall budget and an
8-second public handshake budget. Success expires after five minutes; opening or refreshing
the dialog does not start a background probe. A passed check proves reachability from this
computer at that time, not from every phone network. Use the phone's diagnostics separately
if it still cannot connect. A stopped connector or changed account invalidates old success.

The manual Web request has a 25-second transport deadline and aborts when its card closes. The public WebSocket accepts at most 1 KiB per handshake message and disables compression before authenticating the Host.

The public stage retries only transient DNS/network/timeout and HTTP 429/5xx failures, at most four attempts with 1/3/6-second waits inside the same 20-second overall deadline. Certificate and identity failures do not retry. Completed checks refresh the visible account computer list once.

A successful Node public check may include `dnsRecovery: "fresh-query"`: an official tunnel ENOTFOUND was recovered with a bounded configured-DNS IPv4 query before TLS and pinned Noise succeeded. This is application recovery, not an OS cache reset. `device-account-pair`, `device-pair` and `device-probe` share the same scoped transport. Native phone DNS is unchanged; no global DNS/VPN settings are modified.

### Account sign-in

```sh
deepseekbot connect-sign-in --wait --host <host> --token-file <private-file>
deepseekbot connect-sign-out --host <host> --token-file <private-file>
deepseekbot connect-account-hosts --host <host> --token-file <private-file>
deepseekbot connect-account-revoke <host-id> --confirm --host <host> --token-file <private-file>
```

`connect-sign-in` starts WorkOS CLI Auth (the device authorization grant) with the client that the
relay at `https://connect.botharness.ai` publishes (`DEEPSEEKBOT_CONNECT_RELAY` overrides it). The
reply carries `userCode` and `verificationUri`; with `--wait` the CLI prints them to stderr and waits
until the Host finishes. The Host then stores only the refresh token in the DSH credential store,
links itself to the account (subject to the service account limit), asks the relay for its tunnel and runs
it as `connect-enable` would, with no hand-made token. While signed in it asks the relay again when
the tunnel stops, so a tunnel the relay reclaimed after the Host was offline comes back on the same
`<host-id>.deepseekbot.dev`. `connect-status` adds `connect.account` with `state` (`signed-out`,
`signing-in`, `signed-in`, `error`), `email`, `hostId` and `issue` (`relay-unavailable`,
`sign-in-denied`, `sign-in-expired`, `session-expired`, `session-revoked`, `account-not-allowed`, `host-limit`,
`credential-unavailable`). While signed in, the Host re-checks the account with the relay every
minute; once the relay or WorkOS refuses the session (for example after `DELETE /v1/account`), it
stops the tunnel, retires the stored session and reports `error` with `session-revoked` for a relay
`401 session-revoked`, or `session-expired` for other session refusals.
`connect.account.pool` gives the shared tunnel pool: `capacity`, `inUse`, `free`, `waiting`,
`guaranteedMinutes` (how long a new tunnel is kept while its computer is online, 30 by default) and, when no
tunnel is free, `nextFreeAt` (the earliest time a tunnel can be released). While signed in,
`protectedUntil` is when this Host's own tunnel could first be given to someone waiting; any use
from a paired phone pushes it back. When the pool is full the account reports `error` with
`relay-full`, `recovery: automatic` and `wait` (`reason` `pool-full`, `zone-full` or `queued`,
`position` in the first-come queue, `retryAfter` seconds and `since`); the Host retries on its own
([ADR-0313](decisions/connections.md#adr-0313)).
`connect-sign-out` unlinks the Host at the relay, stops the tunnel and
deletes the session. Any signed-in account can link Hosts.

For account errors, `connect.account.recovery` distinguishes `automatic` (a saved session can retry registration or tunnel setup) from `sign-in` (another explicit sign-in is required). Failed ownership verification never resumes the previous account; the UI gives the same recovery instruction. Device authorization polling backs off after transport failures and HTTP 408/429/5xx without an OAuth error, stops at the original expiry, and still stops for explicit OAuth refusals. `authorization_pending` keeps the interval and `slow_down` adds five seconds, as specified by [RFC 8628](https://www.rfc-editor.org/rfc/rfc8628.html#section-3.5).

`connect-account-hosts` loads the signed-in account's computers on demand, including this computer
when linked. Rows contain only `id`, `name`, `hostname`, `createdAt`, optional `connected`, `current`
and `sessionKnown`, plus optional `botNetwork: {hostId, publicKey}` from the authenticated relay registration. An absent connection value means unknown. The public identity supports grouping only when both Host ID and pinned key match; it is not a credential. It does not add a relay request to
the Devices snapshot poll. A saved account session can list computers even when this computer is
blocked by the service account limit.

`connect-account-revoke` requires `--confirm` and refuses `current-host` before making a relay
request. Use `connect-sign-out` for this computer. The relay tombstones the other computer's
WorkOS session before unlinking its tunnel and DNS; the other Host retires its credentials on
`401 session-revoked` rather than re-registering. Optional WorkOS revocation is reported honestly
as `sessionRevoked`; relay-local enforcement remains in place when WorkOS is unavailable.
The result includes the updated account `status`, `sessionKnown` and `sessionRevoked`.

For `sessionKnown: false`, this is **Remove from account**, not sign-out: the older computer may
reconnect until it is updated or signed out there. A successful removal while at `host-limit`
triggers one registration attempt after the owner releases its serial queue. Another computer can
take the slot first; the returned status then remains `host-limit`. `signed-out`, `host-not-found`,
`session-unknown` and `relay-unavailable` are coded refusals, never silent local removal.

The relay's session migration and Worker rollout are prerequisites for remote sign-out. Local code
and tests alone do not prove the deployed service supports it. See the [ADR-0241 linked-computer
amendment](decisions/connections.md#adr-0241).

## Device-local DeepSeekBot appearance

`appearance-clients` lists the online Client ids and platform on the authenticated Host. Select one explicitly; a new mount/reload gets a new id. This controls DeepSeekBot, not the DSH-native Host theme.

```bash
deepseekbot appearance-clients --host http://127.0.0.1:PORT --token-file /private/host-token
deepseekbot appearance-get --client-id CLIENT_ID --host http://127.0.0.1:PORT --token-file /private/host-token
printf '%s' '{"preference":"dark","mode":"dark","preset":"mist-purple","primary":"#9876cb"}' | deepseekbot appearance-set --client-id CLIENT_ID --expected-revision REVISION --patch-stdin --host http://127.0.0.1:PORT --token-file /private/host-token
```

Use `snapshot.config.revision` from the read as `REVISION`. Patch fields: `preference` is `light`, `dark` or `system`; `mode` is `light` or `dark` and is required with `preset` (`classic-blue` / `mist-purple`) or `primary` (six-digit hex). Selecting a preset resets that mode's Primary unless the same patch supplies another. Other mode and unknown future fields are retained.

A successful command emits one JSON document after the target Client acknowledges local storage; read it back and inspect the UI. Web persists per browser/site; Desktop per application regardless of Host. Other browser profiles and Desktop do not receive the command. Same-site tabs share local storage intentionally.

Refusals include `appearance-client-required`, `appearance-client-stale`, `appearance-client-unavailable`, `appearance-client-busy`, `appearance-client-timeout`, `appearance-revision-required`, `appearance-revision-conflict`, `appearance-invalid-input`, `appearance-storage-invalid` and `appearance-storage-unavailable`. A timeout after delivery has an unknown outcome: read again before retrying. There is no offline queue, broadcast, Host preference mirror or model call.

After a Host update, reload any older tab before targeting it. A new tab connected to an older Host uses that Host's long poll. With DSH 0.2.2-rc.1, each loaded tab keeps one HTTP connection open for plugin events. In Chrome over plain HTTP, four tabs reliably became responsive after startup or session restore. Starting five tabs at once can stall. The plugin streams leave at most one slot for other requests with five loaded tabs and fill the pool at six.

Global materials (T2): the four presets are `classic-blue`, `mist-purple`, `forest-green` and `warm-amber`. Add `materials.header` and/or `materials.body` to a mode patch; each accepts optional `color` (six-digit hex), `opacity` (0–100 percent) and `blur` (0–40 CSS pixels). Fields merge independently. Choosing a preset clears known global adjustments only for that mode. The same Client acknowledgment, revision checks and storage refusals apply.

```bash
printf '%s' '{"mode":"light","materials":{"header":{"color":"#e9ddf6","opacity":75,"blur":16},"body":{"opacity":80,"blur":12}}}' | deepseekbot appearance-set --client-id CLIENT_ID --expected-revision REVISION --patch-stdin --host http://127.0.0.1:PORT --token-file /private/host-token
```

Functional Panels (T3): `deepseekbot appearance-targets --client-id CLIENT_ID` reads the target catalog and snapshot from that Client (use the same Host/auth flags as above). IDs such as `dock:bh:channel-body` identify the Messages function, regardless of its selected Channel. `appearance-get` also returns `targets`.

Use `appearance-set` with `{"mode":"light","panel":{"id":"dock:bh:channel-body","materials":{"header":{"color":"#e0c1ed","opacity":42},"body":{"blur":8}}}}`. Send a field as `null` to follow global, for example `{"mode":"light","panel":{"id":"dock:bh:channel-body","materials":{"header":{"color":null}}}}`. Reset only that target/mode with `{"mode":"light","panel":{"id":"dock:bh:channel-body","reset":true}}`. Panel operations cannot mix global fields in the same patch. All writes require `--patch-stdin` and the last `--expected-revision`.

Target refusals are `appearance-target-unavailable`, `appearance-target-duplicate` and `appearance-target-invalid`; they never redirect to another Panel. Closing a Panel does not delete its override. Global preset changes retain it. Nested targets are introduced separately.

Nested appearance uses the same `appearance-targets` and `appearance-set` commands. Targets include registered Memory files/evolution, Browser/Computer and independent contributions; `dock:memory-details` is shared by file preview, commit detail and working changes. Use `dock:generated-files` for the Channel file side panel. Every omitted field follows the current mode's global setting directly, even inside a customized parent. A hidden panel keeps its appearance; an unregistered contribution refuses writes until it returns. Resetting a parent never clears child overrides.

### Device-local image wallpaper

Use `appearance-clients` to identify one online Web or Desktop Client, then `wallpaper-get --client-id <id>` to read its `wallpaper.revision`. Wallpaper revisions are separate from appearance revisions. All mutations require that exact `--expected-revision` (initially `empty`):

```bash
deepseekbot wallpaper-import --client-id <id> --expected-revision <revision> --file ./image.png
deepseekbot wallpaper-crop --client-id <id> --expected-revision <revision> --patch-stdin < crop.json
deepseekbot wallpaper-remove --client-id <id> --expected-revision <revision>
```

`crop.json` contains exactly `{ "x": 0.5, "y": 0.5, "zoom": 1.5 }`: center coordinates 0–1 and zoom 1–5. Import optionally accepts the same crop through `--patch-stdin`. The file is read on the CLI machine, must be a nonempty decodable image no larger than 20 MiB, and is transferred in ordered bounded chunks. Only the selected Client stores the original bytes. Successful stdout reports metadata and the new revision; no file path or media bytes are returned. Offline/stale Clients, revision conflicts, invalid media/crop, expired uploads and storage failures return coded refusals. A timeout after delivery requires a fresh read before retry; never automatically replay the import. Web and Desktop storage are independent, and neither is keyed by Host.

The same wallpaper commands also accept videos up to 100 MiB. Import must actually play/decode on the selected Client and generate a poster before committing; originals are not transcoded. `wallpaper-get` returns transient `playback.state` (`playing`, `paused`, `poster`, `inactive`) and a coded `reason` when degraded. The saved poster is used if playback fails or a later runtime cannot decode an accepted video. Image limits remain 20 MiB. Support is runtime/codec-specific; a successful transport alone does not prove playback.

Wallpapers form a library of up to 24 items. Import adds the media and shows it. `wallpaper-get` returns `wallpaper.library` with each item's `id`, `kind`, size and crop, the chosen `active` item and the rotation settings; `wallpaper.current` is the item on screen now.

```bash
deepseekbot wallpaper-select --client-id <id> --expected-revision <revision> --wallpaper-item <item-id|none>
deepseekbot wallpaper-remove --client-id <id> --expected-revision <revision> --wallpaper-item <item-id>
deepseekbot wallpaper-crop --client-id <id> --expected-revision <revision> --wallpaper-item <item-id> --patch-stdin < crop.json
echo '{"interval":900000,"shuffle":true}' | deepseekbot wallpaper-rotation --client-id <id> --expected-revision <revision> --patch-stdin
```

Without `--wallpaper-item`, crop and remove act on the item on screen. `none` keeps the library but shows no wallpaper. Removing the item on screen moves on to the next one. `interval` is `0` (off), `60000`, `300000`, `900000` (default), `1800000` or `3600000` milliseconds; `shuffle` picks a random order without repeating an item twice in a row. Rotation follows the clock, so every window of that Client shows the same item without extra writes. Full appearance reset empties the library.

### Appearance recovery

Read `appearance-get --client-id <id>` and `wallpaper-get --client-id <id>` first; their revisions are independent.

```bash
deepseekbot appearance-clear-panels --client-id <id> --mode light --expected-revision <appearance-revision>
deepseekbot appearance-reset --client-id <id> --expected-revision <appearance-revision> --expected-wallpaper-revision <media-revision> --confirm-reset
```

Clear removes all functional Panel overrides only in the explicit mode, including unregistered saved targets; theme/materials/Primary, the other mode, media and layout stay unchanged. Full reset requires `--confirm-reset`, defaults both palettes/mode/overrides, and removes shared media. It never changes DSH, Bot identity or business data. A preference write failure leaves media untouched. `appearance-reset-wallpaper-failed` means defaults were committed but media cleanup failed; reread both owners and retry with fresh revisions. The command does not claim a single transaction across localStorage and IndexedDB, nor automatically replay a delivered timeout.

### Three-action tool approval (#2080)

`tool-approval-decide ... --outcome allowed-always-tool` matches the Web card's Always allow: it approves the current call and persists the current tool in this Bot/role/authorization scope. Later different inputs match; another tool or changed scope does not. `tool-approval-rules` returns kind `tool`; `tool-approval-rule-revoke --confirm` restores prompting. Existing exact/broad/Secret rules are not reinterpreted. Permission/policy changes, Browser/Computer authorization and Tob install/restart/deletion can be remembered through the same command. They use separate scopes so old ordinary/all-opaque rules gain no authority; device target changes and revocation restore prompting. Secret CLI keeps its program/account/variable-name restriction, and MCP service remembering keeps its independent access checks.

A connector call (own-client Google or Composio) has its own rules. Its request carries `connectorRule.actions`, the app, action and account of every action that would ask, when Always allow is offered; `allowAlways` stays `false`. Otherwise `connectorRuleOff` names the reason: `authority`, `once`, `too-long`, `unclear`, `policy` or `delegated` (a Subagent, or a call started with `bot-tool`, which always asks). `tool-approval-decide ... --outcome allowed-always-tool` then saves one rule for each listed action and account and approves the call. `tool-approval-rules` returns them as kind `exact` with `connector` (`app`, `action`, `account`, `provider`, `identity`), and `tool-approval-rule-revoke --confirm` ends one. A rule covers one action with one account, for this Bot, role and folder scope, and ends when the account, its sign-in, its access, the Composio key, the Bot's owner, the Host Owner or the saver's authority changes. Full Access never answers these calls; the Bot's Approval Template may.

Full Access now retains native `ask` so recognized permission changes can reach the Human, while ordinary requests in its explicitly selected scope are automatically answered without routine cards. The selected mode/scope and existing Assignment permissions are not widened. A native `never` policy still means deterministic rejection; it is not bypassed. Directory grants still use `grant-request-approve --confirm`.

Connect uses a Noise XK encrypted channel. `deepseekbot connect-status` includes `connect.encryption` with `protocol`, `required`, `state`, `publicKey` and the Host fingerprint. State is `negotiating`, `encrypted` or `disconnected`; enabling a tunnel alone does not imply an encrypted session. `devices` also lists `pendingKeys`. Compare the full new-device fingerprint with the device display, then approve that exact key with `deepseekbot device-approve-key --confirm -- <receipt> <public-key>`. Missing confirmation or an invalid key refuses. These status commands expose no pairing offer, private key or bearer.

The phone's native private form and browser remote chat reach the existing credential owner through the same channel. Legacy Connect pairings require a new fingerprint ceremony; failures never retry plaintext. The full phone WebView remains removed, and Connect Browser/Computer viewers are unavailable pending separate qualification. CLI channel state is not native acceptance or proof of a real Cloudflare path.

## Selected-Client settings

The selected-Client commands use the same settings owners as one Web or Desktop Client's UI. Run `appearance-clients` first and pass one `--client-id`; a reload or restart registers a new id, so list again instead of reusing an old one. Each `-get` returns the settings and a `revision`. Each `-set` needs that `--expected-revision` and a JSON patch on stdin (`--patch-stdin`), and returns the fresh read:

```sh
deepseekbot appearance-clients
deepseekbot client-preferences-get --client-id <id>
echo '{"notifications":{"enabled":false}}' | deepseekbot client-preferences-set --client-id <id> --expected-revision <rev> --patch-stdin
deepseekbot client-shortcuts-get --client-id <id>
echo '{"action":"quick-switcher","binding":{"code":"KeyJ","mod":false,"alt":true,"shift":false}}' | deepseekbot client-shortcuts-set --client-id <id> --expected-revision <rev> --patch-stdin
deepseekbot client-layout-get --client-id <id>
echo '{"channel":{"id":"<channel-id>","direction":"below","ratio":0.4}}' | deepseekbot client-layout-set --client-id <id> --expected-revision <rev> --patch-stdin
echo '{"channel":{"id":"<channel-id>","move":{"panel":"schedules","target":"messages","direction":"below"}}}' | deepseekbot client-layout-set --client-id <id> --expected-revision <rev> --patch-stdin
```

- **Preferences.** The read includes the Client's `theme`, but theme has one writer: `appearance-set` with `{"preference":"system|light|dark"}` (the read says `writeWith: "appearance-set"`). Patch any of `locale` (an id from `locale.available`) `notifications: {"enabled": true|false}` and `display`; a `theme` key refuses `client-settings-invalid-input` and names `appearance-set`. `display` takes any of `sendKey`, `autoCollapseMessages`, `showDeliveryReceipts`, `showDmAvatar`, `showOwnAvatar`, `streamReplies`, `sessionDetailLevel`, `sessionCollapse`, `sessionFoldedReplies`, `motionPreference`, `botIcon` and `settingsPins`; an unknown field or a bad value refuses the whole patch with `client-settings-invalid-input`. Display preferences are stored in that Client only. The same fields in `settings botharness-client` are read once by each browser that has no stored record and by older Clients; changing them there does not change a Client that already has its own. Notifications are stored in that Client only. Locale is the DSH language choice, which DSH keeps for the whole Host, so the read marks it `scope: "host"` and every Client of that Host follows it. The command never opens the browser or OS permission prompt: turning notifications on refuses `notification-permission-pending` until the Human allows them in that Client, `notification-permission-denied` when the Client blocked them, and `notification-unsupported` without the API. Nothing is stored in those cases.
- **Shortcuts.** The read lists every stable action id with its effective `binding` (or `null` when disabled), its `default`, whether it is `custom`, its display `text`, the Client `platform`, and the `reserved` key codes. Patch exactly one action: `{"action","binding":{code,mod,alt,shift}}` sets it, `{"action","binding":null}` disables it, `{"action","reset":true}` restores its default. A binding that another action holds refuses `shortcut-conflict` and names that action in the message; it is never taken from the other action. `shortcut-reserved`, `shortcut-needs-modifier` and `shortcut-action-unknown` refuse the other cases. A disabled quick switcher does not fall back to the legacy Cmd/Ctrl+K.
- **Layout.** Available while the Client shows Bot mode. The read returns `activeChannelId`, `gap`, `members` (`open`, `ratio`), `global` (`mode`, `sideColumn`, `channelsWidth`, `column` with its `heights`), `rail` (`order`, `hidden`) and the `channels` layouts. Each Channel shows `open`, `direction`, `ratio`, its `split` tree and `splitSaved`. Patch `global` (`column.heights` sets panel ids to 120–4000 px and keeps the others; `null` drops one), `rail`, `gap` (whole pixels 0–16), `members` (`open`, `ratio` 0.2–0.6; opening it closes Files and Inbox in a group Channel, as the UI does) and one `channel` (`id` plus any of `open`, `direction` `left`/`right`/`above`/`below`, `ratio` 0.2–0.8). `direction` and `ratio` only place a Channel without a saved split. `move`, `resize` and `split` work on the `split` the read shows and save it; once a Channel has a saved split (`splitSaved: true`), use one of them instead: `move: {"panel","target","direction"}` (the same move as dragging a panel; `messages` stays in place), `resize: {"path","ratio"}` (`path` is the `0`/`1` steps from the root to a split, `""` for the root) or `split` (a whole tree with the same panels). `split: null` drops the saved tree so `direction` and `ratio` apply again. Editing a Channel that is not active does not switch to it and keeps other Channels and parked panels. An unknown Channel refuses `layout-channel-unknown`.

- **Reset layout.** `client-layout-reset` requires the revision from `client-layout-get` and `--confirm`. Simple mode restores the side column defaults. Advanced mode restores the default dock, including the rail, gap, members panel and saved Channel layouts. The Client stays in its current layout mode.
- **Companions.** `client-companions-get` returns `speechSound` and `retention`. Set either or both with `client-companions-set`. Retention is a whole number from 1 to 100 per Companion. Lowering retention can discard older locally retained cards.
- **Bot actions from elsewhere.** `client-dm-actions-get` returns `hiddenByBot`, the hidden action kinds keyed by Bot slug. An absent kind is visible by default. `client-dm-actions-set` changes one kind, `posts` or `memory`, for one Bot. The preference only controls visibility in the selected Client.

```sh
deepseekbot client-layout-reset --client-id <id> --expected-revision <layout-rev> --confirm
deepseekbot client-companions-get --client-id <id>
echo '{"speechSound":true,"retention":30}' | deepseekbot client-companions-set --client-id <id> --expected-revision <companions-rev> --patch-stdin
deepseekbot client-dm-actions-get --client-id <id>
echo '{"botSlug":"<bot-slug>","kind":"posts","visible":false}' | deepseekbot client-dm-actions-set --client-id <id> --expected-revision <dm-actions-rev> --patch-stdin
```

A different revision refuses `client-settings-revision-conflict`; read again and retry. A Client without the owner mounted (for example, layout outside Bot mode) refuses `client-settings-unavailable`. Target refusals are the relay's: `appearance-client-stale`, `appearance-client-unavailable`, `appearance-client-busy` and `appearance-client-timeout`. When a write's reply is lost, the CLI reports `client-settings-outcome-unknown`: read the same Client before retrying. Tob can run the `-get` commands without approval. All writes wait for Human approval. Layout reset and the Companion and DM action writes are management operations that require an explicit Human decision. See [selected-Client control](decisions/client-control.md).

## SSH tunnel from a computer

Run `ssh-tunnel` on the computer where you use the browser. The Linux Host must already be running and reachable through an SSH alias whose host key and key/agent login you have verified in your normal terminal. This command uses batch authentication and refuses password prompts or unknown/changed SSH host keys. It does not install or start the remote Host. Use an up-to-date local Host browser client with **Add remote**; older clients reject the version 2 tunnel link.

1. On the remote Linux Host, use its existing Owner-authenticated CLI to run `device-offer --out /absolute/private/offer.txt`. Preserve the returned receipt. Transfer the file securely to the initiating computer; do not paste the pairing link into command arguments or logs.
2. Keep this foreground command running on the computer, using a free stable local port and the remote Host's existing loopback port:

   ```text
   deepseekbot ssh-tunnel my-linux --remote-port 39105 --local-port 32451 --pairing-file /absolute/private/offer.txt --out /absolute/private/browser-offer.txt
   ```

   Windows accepts absolute drive paths. Optional `--ssh-config <absolute-file>` chooses an existing config; the default uses system OpenSSH configuration. Input files must be private regular files (0600 on Linux/macOS); output is a new exclusive file. A startup failure can leave an empty output file; choose a new output path on retry.

3. The single JSON stdout document reports readiness only after a Noise handshake authenticates the Host key. Paste the protected output file's link into **Add remote** in your local Host's browser. Compare the Host fingerprint through your trusted remote terminal. The local Host then asks the remote Host for a computer relationship: on the remote Host, run `relationships list`, check that the incoming pending relationship's `peer.publicKey` is your local Host's `connect-status` encryption public key, and approve it with `relationships approve <id> <peer-public-key> --confirm`. The tunnel command does neither approval nor enrollment.
4. Open a remote conversation and use the existing Host controls. Stop the tunnel with Ctrl+C; this leaves the remote Host running and the browser pairing intact. Restart with the same local port and a new output path to reconnect. An expired input offer may still identify the Host for an already paired browser, but cannot enroll a new browser; create a fresh offer for enrollment.

The tunnel listens only on `127.0.0.1`. SSH links require encrypted loopback requests and streams after pairing, so a changed listener cannot receive device credentials in plaintext. Use the remote Host's existing `device-revoke <device-id> --confirm` to revoke access; closing the tunnel is not revocation. Do not downgrade the browser client after creating an SSH pairing.

Read structured lifecycle events on stderr to distinguish `ssh-missing`, `ssh-host-key-refused`, `ssh-authentication-refused`, `ssh-local-port-unavailable`, `ssh-host-unready` and `ssh-host-identity-mismatch`. Remote process errors never cause automatic bootstrap or a plaintext fallback. No raw SSH output or pairing link is printed. See [ADR-0246](decisions/connections.md#adr-0246) for ownership and qualification boundaries.
`ssh-tunnel` exposes only the encrypted Device Gateway on its public loopback port. It is not a general HTTP proxy: opening that port directly in a browser returns 403. Use Add remote in your local Host browser. Ambient local browser cookies are discarded by the carrier and never reach the remote Host.

### Pinned Git import and recovery

Inspect the selected source on the target Host before confirming a new import. The response contains a normalized Git URL and its current HEAD commit. Keep that URL and commit with the chosen name, Bio, tags and operation key; sending or recovering the operation must not inspect a newer commit automatically.

```bash
deepseekbot bot-import-preview --host <host> --from-git owner/repository
deepseekbot create-status --host <host> --name Helper --from-git <inspected-url> --expected-commit <commit> --operation-key import-helper-001
deepseekbot create --host <host> --name Helper --from-git <inspected-url> --expected-commit <commit> --operation-key import-helper-001
```

The lookup is read-only and accepts the same optional `--description` and repeated `--role` flags as creation. A lost reply or Host restart retains the same Bot, managed Memory and DM. `git-source-changed` refuses a repository whose cloned HEAD differs from the inspected commit before publishing a Bot; the reserved key stays bound to the original input. Review the changed source before explicitly starting a different operation. Reusing a key with a different source or metadata returns `creation-key-conflict`; archived or deleted identities return `creation-identity-unavailable`. No automatic model call or credential copying occurs.

### Mac Local Computer video (#2653)

The existing `computer-start --target local`, `computer-video status`, observation/signaling, takeover, input and resume commands use the same Computer owner on macOS. No additional CLI identity or transport is introduced. Explicit start installs the pinned Mac capture runtime; observation never downloads it. `screen-recording-required` asks for macOS Screen Recording permission and a restart. Mac click coordinates stay in video pixels at the command boundary; the owner validates Retina geometry and leaves the logical-point conversion to the pinned driver. Resume remains available when video is unavailable. Physical iPhone interaction is a separate native check.

When `status` advertises `continuousScroll:true`, iOS and `computer-video input --args-stdin` can send `input:{"kind":"scroll-motion","x":100,"y":100,"vx":0,"vy":-200}` with the same binding/grant/sequence. Coordinates remain full-display pixels; velocity is signed logical pixels/second, bounded to ±200 on each axis. Refresh while held (the iOS client uses 80ms), and send both velocities as zero on release. The macOS owner expires motion after 250ms without refresh and stops it on control invalidation; native frames recheck authority, discard stale packets and never queue behind an unacknowledged frame. This path uses the system native bridge and requires the Host's existing Accessibility authorization; it never requests permission automatically. Older Hosts and Android retain discrete scrolling.

### Native Subagent presets and direct calls

Only Assignment Sessions have `bot_subagent`, `bot_subagent_fork` and `list_bot_subagent_models`. An Orchestrator delegates with `create_assignment`; its native and Bot Subagent tools are refused with a pointer to `create_assignment` (ADR-0265). `bot_subagent` selects an explicitly allowed `agent_preset`, then the configured `subagent.agentPreset`, then the current DSH system default. `subagent.allowedAgentPresets` permits explicit choices; omitting it disables explicit selection. These native presets control tools and persona, independently of allowed LLM routes. `bot_subagent_fork` inherits the parent preset and rejects `agent_preset`.

The `bot-tool` command also supports `bot_subagent`, `bot_subagent_fork` and `list_bot_subagent_models` with `--session <assignment-session-id>`, one of the Bot's Assignment Sessions (`assignments` lists them). The Assignment Agent must be live and executing (`running + working`). A live but idle Assignment refuses execution; see the native wake note below. The call uses its native tool pipeline and does not create or resume a parent. `parent-unavailable` means the Session is missing, is not this Bot's Assignment, or has no live Agent; continue the Assignment first. Other Bot tools reject `--session`. Native policy refusals remain errors. Use `bot-trace --session direct` for the direct-call result and the child's Session for its execution history.

A background child's native report may wake that live Assignment. BotRuntime prepares fresh tool context and the current model before the resumed request, without borrowing the previous DM's source or target. Native wake admission validates direct child ownership, the current Grant/Source and stop/archive state, then waits for shared Assignment capacity. It joins the already-claimed input rather than sending another message. Direct CLI calls do not perform that wake admission: an idle Assignment still refuses execution with `tool-failed` / `Assignment approval execution authority is unavailable`, without starting a child. Include the intended reply source or explicit destination in the delegated task when a result should be delivered. A foreground CLI call does not block stop or steering of a separate Human turn. See ADR-0252 and [the RC1 qualification record](agents/dsh-022-rc1-upgrade.md).

```sh
printf '%s' '{"description":"Review","prompt":"Review the supplied task","run_in_background":false}' | deepseekbot bot-tool <slug> bot_subagent --session <assignment-session-id> --args-stdin
printf '%s' '{}' | deepseekbot bot-tool <slug> list_bot_subagent_models --session <assignment-session-id> --args-stdin
```

`computer-open-permission-settings` opens the selected macOS privacy pane on the Local Computer Host; it does not grant permission. The Human enables access in System Settings, restarts the app running DSH when required, then checks again. `computer-status` retains coded setup refusals and individual missing macOS permissions; technical details remain in diagnostics.

When Local Computer has no driver for the Host, `computer-status` reports `probe.available: false` and `probe.issue` with code `unsupported-host`, `platform` and `arch`. The Computer panel shows those same values and disables **Check permissions**.

## Complete environment backup and restore

The `profile-backup-*` commands use the same Profile Backup owner as Settings. Online commands use `--host` / `DEEPSEEKBOT_HOST` and the existing private token-file or environment authority. They print one JSON document; credential stores are excluded, but chats and Memory can contain secrets.

If active startup Memory checks need to finish before preview, progress goes to stderr. Startup reconciliation resumes after export, cancellation, or preview expiry.

Preview and export refusals include `error.code` and `error.details.step` (`collect`, `write`, or `verify`) when the backup operation reports a failure. Filesystem failures include the available `errno`, `syscall`, and redacted `path`. The details also identify the Tobs version and operating system that reported the failure. A local CLI destination can fail independently of Host staging.

A successful export reports `counts.files` and `counts.bytes` for the archived contents. The top-level `bytes` is the size of the downloaded archive. A stalled collection reports `backup-collect-timeout` at `collect`.

```bash
tobs profile-backup-preview --host http://127.0.0.1:31967 --out confirmation.json
tobs profile-backup-export --host http://127.0.0.1:31967 --confirmation-file confirmation.json --out environment.botharness-backup
tobs profile-backup-inspect --host http://127.0.0.1:31967 --file environment.botharness-backup
tobs profile-backup-restore --file environment.botharness-backup --new-home new-environment --confirm
```

Preview prints the counts and warnings to review but never its export confirmation. `--out` saves the reviewed preview with that confirmation to a new file created with mode 0600 and prints only `confirmation: {path}`; without `--out`, `confirmation` is `null`. Export reads that file with `--confirmation-file` (or the same JSON with `--confirmation-stdin`), consumes the confirmation once and refuses to overwrite a file; a changed environment or a reused confirmation refuses with `preview-stale`. Tob follows the same path, so the confirmation never appears in its results, approval cards or Session log: a bare preview is a read, and preview with `--out`, export, inspect and restore each show the Human an approval card first. Restore runs **locally and offline**, requires a new target directory, and leaves the Profile stopped. Omit `--host` and `--token-file` for restore. Start the target with a compatible trusted Tobs installation before querying `profile-backup-recovery`. Restored Bots remain cold; `profile-backup-authorize <bot> --confirm` authorizes the chosen target model, and `profile-backup-activate <bot> --confirm --acknowledge-risk` explicitly accepts possible duplicate source execution. These operations do not restore external account authority.

Historical v1 archives remain readable. New v2 archives record Host and resolved DSH tools versions independently; `null` means unavailable provenance. Compatibility follows data contracts and schema migration, not an exact DSH release. An older reader must be upgraded to read an unsupported newer format. `format-upgrade-required`, `upgrade-required` and `dependency-incompatible` identify unsupported data interpretation; `core-contract-invalid` requires a complete backup with a valid required core declaration; `package-invalid` identifies failed validation. `source-unavailable` means the source database must be repaired before export. Existing preview expiry, integrity, cancellation and destination checks still apply.

### Diagnostic logs

Release update attempts appear as `source: "release-update"` rows with a stable `updateId`, safe
`oldVersion`/`targetVersion`, and observed phase. After restart, `startup-observed` joins that ID
to the database startup `mountId`; `targetObserved` compares the running version, while
`previousProcessExit` and interrupted `transitionOutcome` remain `unknown`. This is evidence,
not permission to reinstall or restart. Use the existing `release-install`, `update-run`,
`update-cancel` and confirmed `release-restart` commands to exercise their existing owners.
Read the chain with `diagnostic-logs --kind all`, `diagnostic-logs-export`, or `bug-report`;
`--offline --home <DSH_HOME>` reads the same retained rows when the Host is stopped. The pending
Profile-scoped marker expires after seven days and cannot restore missing earlier log rows.

Database startup writes structured `operational-database` entries: `mount-started`, `ready`, `recovery`, `failure-cause` and `closed`. Correlate them by `mountId` and `pid`; inspect `stage`, schema generations, elapsed time and the bounded cause chain (`code`, SQLite `errcode`, `syscall`, redacted message). Lease failures distinguish opening the lock file, taking the lock and publishing writer metadata. `writerPid`, `writerInstanceId`, `writerAcquiredAt` and `writerRelation` describe the metadata observed at failure, not proof that its process is alive; `writerEvidence: metadata-only` makes this explicit. Missing metadata remains `unavailable`. Reports omit machine names and process command lines. A lease has no fixed expiry, and these diagnostics never remove locks or terminate processes. The existing online/offline exports and bug-report ZIP include these entries even when operational startup fails.

Core startup writes separate `core-startup` entries: `started`, `ready`, `failed` and up to four `failure-cause` rows. `attemptId`, `mountId` and `pid` join a construction attempt to its database startup; `module`, `stage`, `durationMs` and `stageDurationMs` locate the failed initializer. `databaseMode` records the mounted mode without replacing its owner. `scope: application-core` means only synchronous Core construction: database ready, Core ready and DSH Host/API/Client readiness are separate facts. A missing terminal entry after abrupt exit is unknown. Causes retain only allowlisted error classes, OS/SQLite codes, numeric SQLite error codes and syscall names; message text, stacks and arbitrary thrown values are omitted to exclude paths and user content. Existing diagnostic-log and bug-report exports retain failed attempts offline and distinguish a later successful restart; diagnostic persistence remains best effort.

For Connect sign-in failures, inspect `device-connect` entries with `phase=account-request-error`. They identify the service (`relay` or `identity`), operation, and failure reason: `transport` with a bounded error code, `http` with `httpStatus`, or `invalid-response`. They omit request URLs, account IDs, credentials and response bodies. A generic `relay-unavailable` result alone does not identify a DNS failure; Host tunnel DNS records are created when that Host is provisioned, so a random `*.deepseekbot.dev` name need not resolve.

Tobs keeps an always-on local diagnostic log in `$DSH_HOME/botharness/logs.db` (30 days, 50 000 rows): Client action and navigation breadcrumbs, uncaught errors and console warnings, UI invariant violations, long frames and slow Host calls, plus Host warnings and BotHarness lifecycle lines. It never records typed text, message bodies or file contents, and nothing leaves the device. The Workspace Control Rail's **Diagnostic logs** button shows the last 24 hours and exports the same ZIP as the CLI.

Retained attachment migration writes `attachment-migration` entries correlated by `attemptId`: `started`, bounded `progress` and `failure-cause`, then `completed`, `failed` or `cancelled`. Inspect `stage`, `durationMs`, `total`, `processed`, `remaining`, `converted`, `failed` and `resumed`; totals remain absent until the retained snapshot is read. `remaining` counts unvisited legacy references, while `failed` counts visited references still needing repair. Up to eight causes retain only allowlisted error codes and a three-level `causeCodes` chain; `omittedCauses` reports further failures. Raw error messages, filenames, paths and attachment contents are excluded. `cancelled` with `reason: caller-aborted` distinguishes shutdown interruption from repair failure; cancellation counts capture the abort request before asynchronous cleanup finishes, and retry retains the reserved attachment identity. Existing online/offline log exports and problem-report ZIPs include these entries.

```bash
deepseekbot doctor [--offline] [--home <DSH_HOME>]
deepseekbot database-check [--home <DSH_HOME>]
deepseekbot diagnostic-logs [--kind all|error|perf|action] [--since <ms>] [--limit 1-1000] [--offline] [--home <DSH_HOME>]
deepseekbot diagnostic-logs-export --out logs.zip [--hours 1-168] [--offline] [--home <DSH_HOME>]
printf '%s' '{"version":1,"session":"agent-qa-0001","entries":[{"ts":1780000000000,"category":"action","level":"info","code":"click","fields":{"label":"Send"}}]}' | deepseekbot diagnostic-log-record
```

`doctor` is the first command to run when something is wrong. It returns one report: `ok`, `versions` (Tobs, DSH, Node, OS), and `checks` with `ok`, `warn`, `fail` or `skip` for the DSH home, the Host, the Tobs plugin (a Host that answers without the plugin's routes reports `plugin-not-loaded`), the last release or plugin update (phase, failure reason, diagnostic and `logPath`; needs the Host), the log itself, and the errors of the last 24 hours grouped by code with counts. It also returns `next` commands and a `guide` for coding agents: read the failing checks first, never delete or edit DSH home data, ask the Human before restarting or reinstalling, and export the log for a prefilled bug report when a fix is out of reach. When the Host is down, not configured, or the plugin did not load, `doctor` reads `$DSH_HOME/botharness/logs.db` directly and reports `source: "offline"` with the `fallback` reason, so it also works when the app will not open: give a coding agent such as Codex or Claude Code the line `npx -y @botharness/tobs doctor`. Tob runs it when the Human reports a problem.

`database-check` explicitly runs SQLite's full `integrity_check` on a read-only snapshot of the local Profile's Operational Database, including when the Host is unavailable. It uses `--home` or the local DSH home and returns the schema generation and duration. An integrity finding exits nonzero with `integrity-failed`; a missing database reports `database-not-found`. Startup check durations are available through `diagnostic-logs` in the `operational-database` events.

`doctor` also consumes diagnostic completeness: an unavailable primary warns with `log-unavailable` and skips the error count; a missing home retains `not-found`. A readable log with known evidence gaps warns with `partial-evidence`, and any displayed count is only the observed count, with the same completeness metadata.

With `--host`, `doctor` reads the running DSH and Tobs versions through the independent Tobs UI Plugin. When the diagnostic log route returns HTTP 404, `unsupported-dsh-version` flags a possible mismatch and shows the supported range and suggested recovery version. `plugin-not-loaded` flags the missing route when a mismatch could not be established.

If DSH lists both Tobs and standalone `@xmanrui/dsh-im` as enabled in the same Profile, `doctor` reports `standalone-im-provider-conflict`. Tobs defers to the existing receiver. To switch, schedule a restart, remove the standalone entry from that Profile and restart it. Keep the IM settings, credentials and history.

Before adding Tobs to an existing Profile, run `deepseekbot install-preflight --profile <name> [--home <DSH_HOME>]` from the Tobs release you intend to install. The `tobs` entry accepts the same command. This reads the selected Profile manifest and exits nonzero if it finds a standalone IM package or cannot read the manifest. A successful check does not stop the Host. Follow the [stopped-Host installation steps](/docs/installation) when migrating an IM Profile.

With the Host stopped and `DSH_HOME` set to its home, chain the check and install so DSH only runs after the check passes. Replace `VERSION` and `PROFILE` with the intended release and Profile.

```bash
npx --yes --package @botharness/tobs@VERSION tobs install-preflight --profile PROFILE && dsh plugin --profile PROFILE add @botharness/tobs@VERSION
```

Read the Host and Client logs with `diagnostic-logs` and export them with `diagnostic-logs-export`. Use `bug-report` to prepare a diagnostics ZIP and a GitHub issue link. Run `doctor` and copy its `analysisPrompt` for another assistant to review the versions and a short log excerpt. The `next` commands in the `doctor` report list the `--host`, `--token-file` and `--home` options you passed as placeholders; fill in the same values, which the report leaves out so it can be shared. When the Host is disconnected, run the `--offline` commands on the Host machine itself with that Host’s `--home`; on another machine they read that machine’s local Profile instead.

`diagnostic-logs` returns newest entries first (`source`, `category`, `level`, `code`, `session`, `fields`) and `source` (`host` or `offline`); like the export it falls back to reading `logs.db` directly, with `--offline` and `--home` for the same purpose. The export ZIP holds `manifest.json` (range, versions, counts, redaction hits), `logs.jsonl` and a readable `timeline.txt`; home paths, tokens, secrets and emails are replaced, and the file is created exclusively. When the Host cannot be reached, cannot log in, or the plugin did not load, `diagnostic-logs-export` reads `$DSH_HOME/botharness/logs.db` directly and builds the same redacted ZIP; `--offline` skips the Host, `--home` points at another DSH home, and the result reports `source: "offline"` with the `fallback` reason. Besides Client entries, the log holds one `bot-turn` row per Bot turn (model, first-token and total time, steps, tool calls and errors, outcome; no message text), one `messaging-inbound` row per IM event (`handled`, `skipped` with a reason, or `refused`), and the Host's structured `{"event","phase"}` lines such as `messaging-outbox` as fielded rows. `diagnostic-log-record` writes Client entries the way the Web Client does, for agent QA; refusals are `invalid-report`, `report-too-large`, `rate-limited` (600 entries per minute) and `persistence-unavailable`.

### Bug reports

**Diagnostic logs → Report a problem** in the Web Client and `bug-report` in the CLI build the same ZIP: `manifest.json` (title, versions, client, attachment list, redaction hits), `report.md` (title, environment line and description), the redacted diagnostic log under `diagnostic-logs/` for the chosen hours, and the attachments under `attachments/`. The dialog takes files by drag and drop onto the dashed area, by clicking it to choose several, or by pasting screenshots anywhere in the dialog. Attachments may total 25 MB, the most GitHub accepts for one file; the finished ZIP has the same cap. Nothing is uploaded: the ZIP is saved locally, and the dialog shows a link to a new issue on `BotHarness/DeepSeekBot` with the bug template's version, description and evidence fields prefilled. The Human drags the ZIP into the issue and submits it. GitHub offers no API to attach files to an issue, so no token is stored.

```bash
printf '%s' 'The group chat keeps loading after the update.' | deepseekbot bug-report --title "Group chat keeps loading" --body-stdin --attach ./screen.png [--attach ./more.txt] [--hours 0-168] --out report.zip [--offline] [--home <DSH_HOME>]
```

The result reports `saved`, `path`, `bytes`, `attachments`, `issueUrl` (with the ZIP's file name), `nextStep` and `source`. `--hours 0` deliberately omits logs; the default is 24. Like `diagnostic-logs-export`, it builds the report read-only when the Host is unavailable, with `source: "offline"` and the `fallback` reason. Refusals are `usage` (no title or description, a missing attachment, more than 20 files, an existing `--out`) and `report-too-large`.

Log lists and ZIP manifests include `completeness`: `status` is `partial` when evidence is known to be missing, otherwise `unknown`; it never asserts full coverage. `primary` distinguishes readable and unavailable logs. `omissions` references existing dropped/overflow facts and export truncation. `health` contains bounded phase/cause transitions, known lost-event lower bounds, observation start and last successful write from `diagnostic-health.json`; `evidence` distinguishes `durable`, `memory-only` and `unavailable`. Missing/unreadable databases produce a partial ZIP with available health metadata, not fabricated log rows. Offline reads preserve both files and never repair the database. Bug-report manifests carry the same information under `logs.completeness`, or `omission: human-excluded` for hours 0. CLI log-export results also report completeness; older Hosts without that metadata are `unknown`.

### Message feedback (#2811)

Single-message feedback is separate from automatic telemetry. The Host owner prepares one frozen,
redacted snapshot. Preview defaults to 20 messages before and after the anchor; each count accepts
0–100. `conversation`, `sessions`, `activity`, `deliveries`, and `relatedChats` default to true;
`wholeSessions` defaults to false. Inspect `files`, category choices and `summary.omissions` before
submitting. Execution records can contain repeated chat text even with `conversation: false`.

```bash
printf '%s' '{"channelId":"<channel>","messageId":"<message>","before":20,"after":20}' | deepseekbot feedback-preview
printf '%s' '{"token":"<preview-token>"}' | deepseekbot feedback-download --out evidence.zip
printf '%s' '{"token":"<preview-token>","offset":0,"length":524288}' | deepseekbot feedback-download --out part-0.bin
printf '%s' '{"token":"<preview-token>","feedback":{"rating":"bad","tags":["no-response"],"comment":"Synthetic QA"}}' | deepseekbot feedback-submit --confirm
```

Each command uses the normal live Host authentication and emits one JSON document. Download
creates a new file exclusively. `offset` and `length` (both or neither, `length` 1–524288) read one
slice of the ZIP. The phone reads a ZIP larger than 512 KiB this way, since the relay refuses an
answer over 600 KiB. The preview's `files` carry at most 256 KiB of text in total; a cut file has
`truncated: true` and its full `bytes`, and the ZIP holds every byte. Submit requires `--confirm`; rating is `good` or `bad`, tags are
optional fixed categories and comment accepts up to 500 Unicode characters. Secrets and content
belong on stdin/files, never command arguments. Preview tokens expire after 30 minutes, are scoped
to this Host connection, and only the last four snapshots remain. `preview-stale` requires a new
preview. A failed submission freezes its rating and snapshot; retry that same request to retain the
same report ID. To edit it, explicitly refresh the preview. Receipt returns `reportId`. Only rating/tags/comment, reference and version are sent to PostHog; diagnostic archives remain local downloads.

Submission uses the existing PostHog ingest path without extra configuration. No dedicated receiver or private archive storage is deployed. See [feedback and local diagnostics](message-feedback.md).

When upload fails, `feedback-submit` returns `feedback-failed`. Read `error.details.reason` for `network`, `timeout`, `auth`, or `receiver-error`. For `auth` and `receiver-error`, `error.details.status` is the receiver's HTTP status. The same preview token and rating can be retried while the preview is valid.

### Failed-turn feedback

`feedback-preview` accepts `failureTurn: true` alongside the canonical failed message's `channelId` and `messageId` in stdin JSON. Its frozen preview includes `uploadEvidence`: only the matching turn input and tool call/result events, redacted and capped at 128 KiB. Ambiguous/missing turn identity and oversized evidence refuse instead of uploading a whole Session. `feedback-submit --confirm` uploads that frozen turn with rating/tags/comment to the existing feedback endpoint. The diagnostic ZIP stays a separate download. Ordinary feedback keeps its existing metadata-only POST.

### Private credential tools in the direct runner

After a Bot has a live Orchestrator Agent, `bot-tools` also lists its registered `ask_secret`, `protected_cli`, `secret_http`, `secret_cli` and `secret_mcp_connect` tools. Invoke them with `bot-tool <bot-id> <tool> --args-stdin`. Arguments are a JSON object on stdin; never put private values or references in shell arguments. The runner uses the existing Agent and native tool execution/approval pipeline without calling the model or creating a new source. Missing live registration is refused. An execution approval can be pending while the command waits; use the usual approval commands or Web card. Private arguments/results are omitted from both direct and native diagnostic traces.

Pass `{}` on stdin to `bot-tool <bot-id> list_secret_accounts --args-stdin` to list the exact account names the live Bot can look up. The Owner can also use `ask-secret-accounts <bot-id>` without a live Agent. `ask_secret` defaults to `mode: "reuse"`. A lookup miss returns `not-found` and those same names without opening a card. Use `mode: "collect"` only when the Human requests setup or agrees to enter new values, and tell them what to enter in `purpose`. If they cancel, confirm in chat before trying again. The Host refuses the same account and fields in that conversation for five minutes with `private-input-declined`.

Execution approvals follow the authenticated caller's Bot DM, bound to the live Agent Session and exact direct call ID. Concurrent callers keep separate destinations; completing or cancelling a call releases only its routing record. Human decision permissions still apply, and opening a new secret-input card still requires a current Human Source Event and existing credential authorization. This routing also covers a read-only `secret_http` GET when the existing input policy requires approval. Direct-call review uses the selected template and pending input without copying the borrowed Session history into the Reviewer.

For several IM requests in one turn, call `ask_secret` with the existing account and field declaration plus the exact accepted `source_event_id` of the request being handled before consuming the references. Configured accounts reuse their values without another card or a Web notification address. Web and Schedule reuse omit the selector. `private-source-required` supplies this recovery; `private-source-invalid`, `private-source-unavailable`, `private-source-ambiguous`, `private-source-revoked` and `private-account-unavailable` distinguish the other refusals. Do not retry an unchanged operation, choose a historical source, or treat a Host refusal as a remote outage. Conflicting account associations require a new turn; revocation remains authoritative.

## Private connection (no Docker)

### Public direct connection

`tobs private-direct-enable --confirm` starts public HTTPS on a Linux Host. Use `--hostname <name>` to select a DNS name. Read the `direct` entry in `tobs devices` → `privateRoutes` and wait for `connected` before running `tobs device-offer --route-id direct --out /absolute/private/path`. `tobs private-route stop direct --confirm` pauses the route and `start direct --confirm` resumes it. `tobs private-direct-disable --confirm` removes its configuration. See [public direct connection](private-connect.md#public-direct-connection).

### Self-hosted phone peer settings

Run these commands against the Host that owns the connection.

```bash
deepseekbot private-peer show
deepseekbot private-peer set-stun stun:ice.example.net:3478 stun:backup.example.net:3478 --confirm
deepseekbot private-peer clear-stun --confirm
deepseekbot private-peer disable --confirm
```

`set-stun` enables direct peers and replaces the full list with up to eight `stun:` URLs. The phone receives the list through its authenticated connection. The Host WebRTC implementation uses the first server. `clear-stun` enables local-address attempts without any STUN server. `disable` skips the direct attempt. The Host saves the setting across restarts and applies it on the next authenticated phone connection. See [Direct phone path](private-connect.md#direct-phone-path).

### Independently managed private routes

Use `device-offer --route-id quick|custom --out <new-absolute-private-file>` for a single-route invitation, including recovery or older phones. Omit `--route-id` to admit all connected private routes.

`private-route stop` optionally accepts `--expected-route-revision` from `list` for a configuration-bound stop; without it the explicit local-owner command retains its unconditional behavior. A changed revision refuses before mutation.

Stopping or removing a private route closes its inbound connections and any direct peer connections negotiated through it. Restarting the route requires new connections. Other routes and device authorizations stay in place. Use `device-revoke` to disconnect a device immediately on every route.

`private-route list` reads the Host's public `privateRoutes` projection. A Host supports `quick` plus one `custom` route (Named Tunnel or private HTTPS ingress):

```bash
deepseekbot private-route add quick --confirm
deepseekbot private-route add custom --origin https://bot.example.com --confirm
deepseekbot private-route stop quick --confirm
deepseekbot private-route stop quick --expected-route-revision <revision-from-list> --confirm
deepseekbot private-route start quick --confirm
deepseekbot private-route replace custom --hostname bot.example.com --token-stdin --confirm
deepseekbot private-route remove custom --confirm
deepseekbot private-route allow-address-sign-in custom --confirm
deepseekbot private-route deny-address-sign-in custom --confirm
```

`allow-address-sign-in custom` lets the custom route answer the Host's sign-in discovery and carry the encrypted channel without the private admission token, so Host Members can sign in by typing its HTTPS address with a username and password. The address becomes discoverable on the public internet and anyone can try a password; the Team sign-in rate limit applies through the route. `deny-address-sign-in custom` restores token-only admission and closes channels opened without the token. Quick Tunnel refuses with `private-route-address-sign-in-unsupported`, an HTTPS ingress created with `--lan` refuses with `private-route-address-sign-in-lan`, and the Host refuses with `private-route-address-sign-in-unavailable` while neither Team mode nor Owner password sign-in is on. Turning it off closes those channels even when the setting cannot be saved, and then returns `credential-unavailable`. Replacing the custom route turns the setting off. `list` reports `addressSignIn` on the custom route.

Use the existing Host connection arguments for every command. Named connector tokens enter through stdin only. Add retries are idempotent; changing an occupied slot requires Replace. Stop retains configuration and disabled intent; only enabled routes resume after Host restart. Remove forgets the selected configuration, without revoking paired phones. Revoke the device through the existing device command to remove its access across both routes. Legacy no-ID enable/disable refuses ambiguous multi-route operations.

An invitation admits only connected private routes. Updated phones retain at most two explicitly admitted origins under the same pinned Host identity; older phones use its primary origin. A restarted Quick Tunnel may change address and require rescanning. Neither route enables an official-service fallback. Before upgrading an existing Profile, follow the protected backup and matching-version rollback instructions in [ADR-0333](decisions/connections.md#adr-0333); reverting packages alone cannot read the migrated credentials.

`private-tunnel-enable --quick --confirm` starts a Quick Tunnel; `private-tunnel-enable --hostname <name> --token-stdin --confirm` runs your own Named Tunnel with its connector token from stdin. Both publish only the encrypted device channel through the Host's bundled cloudflared and persist the enabled state, so a restarted Host restores it. `devices` reports `privateTunnel` (`state`, `mode`, `origin`, `originPort`, coded `issue`/`probe`, `addressChanged`). A pairing offer is refused with `private-tunnel-unreachable` until the public address reaches this Host. `private-tunnel-disable --confirm` stops it and forgets the token and phone admission. See [private connection](private-connect.md).

## Docker private connectivity

`tobs private-connect --code-stdin --confirm < connect.code` claims a private Docker relay through the authenticated local Host. Read the connect code from a protected file or other stdin source. If the code expires, run `tobs-relay add-host --reissue <name>` on the relay server. For a legacy setup key, use `private-connect --hostname <https-origin> --token-stdin --confirm` and supply the key through stdin. `devices` reports `privateRelay` state; `device-offer --out <absolute-new-file>` writes the sensitive pairing invitation after the relay is connected. Use `device-requests`, `device-approve-key` and `device-revoke` for exact-device approval and revocation. See [private deployment](private-connect.md). A failed/unknown claim is not automatically replayed, and no official fallback is selected.

Add `--wait` to include the first observed control connection result in `private-connect` output. A successful claim can return `status.state: "error"` with an `issue`. The possible connection issues include `private-relay-busy`, `private-relay-owner-refused`, `private-relay-upgrade-refused`, and `private-relay-unreachable`. If the command returns while still connecting, use `devices` to check current status. See [relay recovery](private-relay.md#failures-and-recovery).

`deepseekbot private-connect --relay-admission v3` lists the approved devices whose old app builds would lose access and returns a `revision`. Run `deepseekbot private-connect --relay-admission v3 --confirm --revision <revision>` with the revision you reviewed to permanently switch to per-device admission and retire the shared token. If the list changes, the Host returns `private-relay-migration-devices-changed`. List the devices again before confirming. Affected devices can reconnect after updating their app. `deepseekbot devices` reports `privateRelay.admissionMode` as `shared` or `per-device`.

If the relay already uses per-device admission, preview and confirm succeed with `private-relay-already-per-device` and explain that no migration is needed. A connected v1/v2-only relay returns `private-relay-v3-unsupported` and asks for a v3 upgrade. If an updated relay confirms that the saved device bearer has no current admission, `device-probe` reports `device-unknown`. A pairing saved before migration tries the shared bearer first. A plain HTTP 403 or an offline computer leaves the pairing retryable.

With a configured private relay, `device-revoke` also reports `relayAdmission`. `removed` means the v3 relay acknowledged the update. `pending` means the Host revoked the device and the relay update still needs confirmation. `legacy` means the connected relay uses v1/v2 shared admission.

### Same-account Connect enrollment

A phone signed into the same Tobs Connect account as a Host can enroll without Host-side approval or manual fingerprint comparison. Account authentication and the relay authorize this path; unsigned/QR/private pairing retains existing device approval. `connect-status` reports account and connection state, `devices` lists resulting grants, and `device-revoke` revokes an exact device. No review-specific configuration is required.

Signing out stops new account enrollment but leaves existing grants intact. Code rollback also leaves issued grants intact. A holder of account access can enroll again after a device is revoked; secure account access when responding to compromise. Existing signature, account/Host, freshness, phone-verifier and pinned encrypted-channel checks still apply. See [ADR-0327](decisions/connections.md#adr-0327).

QQ also supports `deepseekbot messaging-defaults qq` and `messaging-defaults-set qq --input-stdin` with the same input as Discord. Set `collection: "all"` and `newConversations: "auto"` for new groups to inherit all-message intake. Existing custom identities and groups retain their overrides until explicitly restored to inheritance. The preference does not prove that QQ delivers ordinary messages or unsupported media. Generation 138 preserves defaults from the historical QQ hotfix; use a complete fresh Profile backup for rollback.

### Team mode and Host Members

Use `team-mode owner-sign-in status` to read the standalone Owner sign-in setting on the selected Host. To create the first credential, run `team-mode owner-sign-in on --username <username> --password-stdin --confirm` with the password on stdin. To reuse a configured credential, run `team-mode owner-sign-in on --confirm`. The `off` action stops new password sign-ins and keeps existing Owner devices connected.

To change an existing Owner password, pass a private JSON file containing the `current` and `password` fields on stdin to `team-mode owner-password --password-stdin`. Add `--sign-out-others=true --confirm` to revoke the other Owner devices enrolled by password. QR-paired devices and the active Owner session retain access. With the flag omitted or set to `false`, existing devices retain access.

On another Client, use `device-owner-sign-in <trusted-https-origin> <username> --password-stdin --confirm --out <absolute-private-device-file>`. The CLI validates the HTTPS origin and sends the password through the authenticated encrypted device channel. It writes keys and credentials to the new private file and prints the Host ID, device ID, and output path. Use `device-probe --device-file <absolute-private-device-file>` to read the real Host Feed with that device grant.

`dm <username>` opens or creates the authenticated Human's canonical DM with that active person on the selected Host. Opening from either participant returns the same Channel; another Human's DM remains inaccessible. Use `channels send <channel-id> --body-stdin` and `channel-messages <channel-id>` for messages. Pure Human DMs have no Bot participant; Group messages remain readable by their eligible Bot members.

The Owner CLI also accepts private LAN IPv4 HTTPS origins with normal certificate verification. Plain LAN HTTP remains refused. A private test CA can be supplied through the machine-local `NODE_EXTRA_CA_CERTS` setting.

These commands use `--host <url>` and the existing private Host token input. The local Owner is the default caller.

```sh
deepseekbot team-mode status
deepseekbot team-mode member-settings --invite-lifetime-minutes 60 --default-role member
deepseekbot team-mode owner-password --password-stdin < owner-password.txt
deepseekbot team-mode on
deepseekbot members create --username bob --display-name Bob --initial-password-file ./bob-initial.txt
deepseekbot members list
deepseekbot members invite bob
deepseekbot --as bob members pairing-offer
deepseekbot members reset-password bob --initial-password-file ./bob-reset.txt
deepseekbot channels set-public <channel-id> on
deepseekbot --as bob members password --password-stdin < password-change.json
deepseekbot --as bob channels
deepseekbot --as bob channels send <channel-id> --body-stdin < message.txt
deepseekbot --as bob channel-messages <channel-id>

deepseekbot dm bob

deepseekbot --as bob dm owner
deepseekbot team-mode insecure-http on --confirm
deepseekbot team-mode insecure-http off --confirm
deepseekbot team-mode off
```

`deepseekbot team-mode status` returns `memberEnginePolicy` on supported Hosts. `allowed` is the saved switch, `applies` is true when the Host enforces isolation or a Linux probe could not verify availability, and `blocked` is the effective refusal for member Bots. Any signed-in Human can read it. The Host Owner uses `deepseekbot member-engine-policy-set on|off` to change the switch and receive the same JSON object. The default is off. The audit log records each change with the Owner, time, and previous and new values. A write through the managed Bot CLI requires an explicit Human decision every time. A refused engine choice returns `engine-member-unisolated`.

Owner password input is a password with an optional final newline, or JSON `{ "password": "…", "current": "…" }` when changing an existing password. Member password input is JSON `{ "current": "…", "next": "…" }`. Passwords need at least 10 characters. Keep input files private; passwords never belong in command arguments. `members create` exclusively creates a new file with mode `0600`; stdout reports `initialPasswordFile` and the member record, never the password. An existing path is refused before member creation.

`--as <username>` creates a short-lived member grant on the authenticated Host, dispatches the command through that member's Peer and Gateway policy, then revokes the grant. It requires an online adapter; unsupported HTTP, streaming and maintenance commands refuse instead of using Owner authority. Team mode off, suspended members and the initial-password gate are enforced. Change the initial password before browsing Channels. The Owner's existing Host token remains required for this local verification feature.

Non-loopback password sign-in requires Host-known TLS or the encrypted device gateway. The explicitly confirmed `insecure-http` exception permits plain HTTP until disabled. Forwarded protocol headers do not establish TLS. Turning Team mode off revokes member grants and closes their streams while retaining identities, passwords and Channel membership. Re-enabling requires fresh sign-in.

`team-mode status` reports `memberSettings` and the shareable Host sign-in addresses in `memberUrls`. Use `team-mode member-settings` with either or both options to update the settings. The lifetime accepts whole minutes from 1 to 43,200 and defaults to 10. It applies to new links from `members invite <username>`. The member’s credentials remain usable after a link expires. The default role starts as `member` and applies to `members create` when `--role-ids` is omitted. Creation checks the caller’s authority to assign the role. Deleting the configured role resets the default to `member`. Updates require `team.settings`. Changing the default role also requires `members.manage` and authority to assign that role.

```bash
deepseekbot roles catalog
deepseekbot roles list
deepseekbot roles create --name reviewers --permissions audit.view,usage.view
deepseekbot roles update <roleId> --permissions usage.view
deepseekbot roles update <roleId> --deny channels.create
deepseekbot roles update <roleId> --expected-revision <revision> --deny channels.create [--as <username>]
deepseekbot roles effective bob
deepseekbot roles delete <roleId> --confirm
deepseekbot members create --username bob --display-name Bob --role-ids member --initial-password-file <new-private-file>
deepseekbot members roles bob --set member,<roleId>
deepseekbot --as bob devices --member bob
deepseekbot devices --member bob --revoke <grantId>
deepseekbot team-mode transfer-owner bob --password-stdin --confirm
```

When editing a role from an earlier `roles list`, pass its `revision` as `--expected-revision`.
If the Host returns `stale-role`, read the role again and review the latest grants before retrying.
Without the flag, `roles update` reads the current revision using the same caller as the update.

```sh
deepseekbot roles bot-scope <roleId>
deepseekbot roles bot-scope-set <roleId> --expected-revision <revision> --expected-editable-bots-revision <editableBotsRevision> --set selected:<slug>,<slug>
deepseekbot roles bot-scope-set <roleId> --expected-revision <revision> --set all
deepseekbot bots access-directory
deepseekbot bots access-roles <slug>
deepseekbot --as <username> roles channels <roleId>
deepseekbot --as <username> bots channels <slug>
```

Use the revision from `roles bot-scope` when saving. For selected scope, also pass its `editableBotsRevision`. `selected:` replaces the editable selections on
public Bots with role audiences. An empty list clears those selections. The Host Owner and eligible role
managers who already hold the grant can choose `all` to cover all current and future public Bots.
The explicit selections stay saved. Each Bot row reports its `audience` (`everyone`, `roles` or
`members`) and whether it is `editable`; only role-audience Bots can be selected for a role.
The Bot access directory lists Bots whose access the caller can inspect. `access-roles` shows the
role sources. Active invitees are visible to callers with `members.manage`. A private Bot's access is visible to its owner only.

Both Channel reads return JSON and accept `--as <username>`. `roles channels` requires `roles.manage` or `members.manage`. It returns `autoJoin` for public and matching role-visible Channels, and `overrides` for Channels with a policy row for the role. Entries can appear in both groups and identify the Channel and its `permissions` tab. Private Channels require an invitation.

`bots channels` uses the same Bot owner and manager rules as `bots access-roles`. It returns readable `channels`, `dmMembers` who can currently DM the Bot, and `recentInteractions`. Callers without `members.manage` see only their own entry in `dmMembers`. Recent interactions are metadata from the caller’s readable internal DMs with the Bot. The result includes the latest non-notice message timestamp per DM from the past 30 days, newest first, up to 20 entries.

#### Private content in the Team workbench

```bash
deepseekbot bots access-directory
deepseekbot channels workbench
deepseekbot private open bot <slug> [--reason <text>]
deepseekbot private open channel <id> [--reason <text>]
```

These online commands support `--as <username>`. The workbench lists omit other members’ private Bots and private Channels the caller has not joined, unless the caller is the Owner or has `privateContent.view` and is allowed to inspect the content owner under the existing role ceiling. These extra entries contain metadata and `requiresAudit: true`. A private Channel the caller has joined uses the ordinary read path.

Each audited open appends one audit record and sends each content owner a system message in their read-only Private access notices Channel. Listing and pagination do not append audit records. An ordinary member who tries `private open` receives `permission-required`. `channels.manageAll` does not grant access to private Channel content.

`--deny` lists permissions the role denies. A deny on any of a member's roles wins over an allow on another; a role cannot allow and deny the same permission. `roles effective [<username>]` shows each permission as granted, denied or unset with the roles it comes from; without a username it shows your own.

Read Channel approval rules with `deepseekbot --as <username> channels policy <channel-id>`. The `approvalPolicy` field reports the effective mode and who can see and decide. New and upgraded Channels start in `legacy` mode, where only eligible deciders can see approval details. A Channel manager can set the everyone row with `--see-approvals allow|deny|inherit` and `--decide-approvals allow|deny|inherit`. To edit role overrides, read the table and send the updated policy JSON through `--policy-stdin`. Use `--use-channel-approvals` to activate the table as configured. Changing an approval rule also activates it. `tool-approval-status` returns `approval.canDecide: false` when the request is visible to the caller but read-only. `tool-approval-decide` checks the caller's current authority again.

`members reset-password <username> --initial-password-file <path>` requires `members.manage` and coverage of the target roles (Admin targets require the Owner); it provides recovery when a committed member's one-time password was lost. It writes a new private password file, requires another password change, and revokes that member's grants. An existing output path is refused. Refusals include `owner-protected` and `member-not-found`. A file-write failure after commit returns `initial-password-recovery-required`; retry recovery with a new output path.

```sh
deepseekbot --as bob members change-password --password-stdin --sign-out-others=false < password-change.json
deepseekbot members deactivate bob
deepseekbot members reactivate bob
deepseekbot members transfer bob --preview
deepseekbot members transfer bob --to alice
deepseekbot members purge bob --preview
deepseekbot members purge bob --token-stdin --confirm < purge-token.txt
```

Password changes default to signing out every other browser and paired device; `false` keeps them except during the forced first change. Lifecycle operations require `members.manage` with the target-role ceiling; Owner and self targets are protected, and only the Owner can manage Admin targets. Deactivation preserves data and revokes every grant. Reactivation requires fresh sign-in. Transfer moves group Channel ownership and the member's private Bots, with their Memory and DM history, to an active member or the Owner; preview lists both before anything moves. The member's Tob stays with them until purge. Purge requires deactivation and completed transfer, then a single-use, five-minute token from the preview. The username argument supplies the exact username confirmation; stdin supplies only the token. Shared messages retain `author.humanId` with `author.deleted: true` and no display name. `team-mode status` includes `activeMembers` and `isolation` (`enforced` only while Linux file and network confinement are both active). For the Owner it also includes `confinement` with `enforcement`, `filesystem`, `network` and the `missing` tools; `team-mode off` also returns `suspendedMembers`. Previously deactivated accounts remain deactivated after off/on. Purge also removes the member's Tob and any private Bots still owned by them, with their Memory; DMs that another Human took part in are kept.

```sh
deepseekbot usage members --period week [--as <username>]
deepseekbot roles update <roleId> --models all [--as <username>]
deepseekbot roles update <roleId> --models provider/model,provider/model [--as <username>]
deepseekbot roles update <roleId> --model-providers <provider-id>,<provider-id> [--models <provider-id>/<model-id>] [--as <username>]
deepseekbot roles create --name workers --permissions models.use --models all --engine-accounts <id>,<id>
deepseekbot roles update <roleId> --models all --engine-accounts <id>,<id>
deepseekbot models allowed [--as <username>]
```

On `roles create` and `roles update`, these flags replace the model grant. `--model-providers`
grants every route from the named provider IDs, including future models. `--models` accepts
exact routes or `all` for all API models. `--engine-accounts` grants the exact subscription
account IDs from `engine accounts`. Omitted lists are empty when specifying a model grant.
`roles list` returns the saved grants, and `models allowed` returns the caller's union across roles.
A role manager can grant only accounts they can use. Members' Bots using these accounts aren't
isolated: they can read and change files on the Host, including other members' data and engine
sign-ins. Grant them only to people you trust. The command prints this line to stderr before saving.
While `team-mode status` reports `memberEnginePolicy.blocked`, the grant has no effect for members'
Bots. Otherwise, with Team mode on, `team-mode status` prints the limit to stderr. On a local Host, use
`engine status`, `engine models <id>` and `engine use <bot> <engine> --account <id> --role <role>`
with `--as <username>` to check the member's account access and select a model for their Bot.

### Bot access and Role Policy (M7)

```sh
deepseekbot bots visibility <bot-id>
deepseekbot bots visibility-set <bot-id> --private --confirm
deepseekbot bots visibility-set <bot-id> --public everyone
deepseekbot bots visibility-set <bot-id> --public roles:<roleId>,<roleId> [--preview | --confirm]
deepseekbot bots visibility-set <bot-id> --public members:<humanId>,<humanId> [--preview | --confirm]
deepseekbot bots switches <bot-id> [--proactive-dms on|off] [--join-channels on|off] [--speaker-context on|off]
deepseekbot --as alice bots reachable
deepseekbot --as alice bots proactive-opt-out <bot-id> on|off
deepseekbot roles create --name finance --permissions "" --policy-stdin < policy.json
deepseekbot roles update <roleId> --policy-stdin < policy.json
deepseekbot roles conflicts <username>
deepseekbot speaker-policy [--human-id <humanId>] [--topic <topic>]
```

Bots are private by default: only the principal (the owner) can DM a private Bot or add it to a Channel. `--public` opens it to everyone, to roles or to listed people, and needs the **create public Bots** permission; widening an audience without it refuses `permission-required`. Narrowing an audience without `--confirm` returns `applied: false` with a `preview` that lists `dmsBecomingReadOnly` and the Channels the Bot will leave; `--confirm` applies it. After narrowing, an outsider's DM stays listed and readable but sends refuse `bot-dm-read-only`; roster arrangement (pin, unpin, hide, move) still accepts that Bot's id. Each Human gets their own DM with a public Bot; the principal cannot read it except through audited private viewing.

`bots reachable` lists the Bots the caller can DM, with only public metadata and `principalDisplayName`. A Bot the caller cannot reach refuses `bot-not-found`, also as an `@` mention inside a DM. `switches` changes only the flags given; `proactive-opt-out` lets an audience member stop proactive DMs from one Bot.

Role Policy input is a JSON array of `{ "topic", "text", "effect": "allow" | "deny" }` (at most 100 items). It is advisory: the Bot reads the speaking Human's roles and matching items through `speaker-policy` and the `speaker_policy` tool. When roles conflict on a topic, Deny applies; `roles conflicts <username>` lists the conflicting role pairs.

Tool effect declarations (E1) preserve the existing tool commands and approval outcomes. Full Access, saved rules, Secrets, device targets and Workspace Grants retain their existing checks; no new route or CLI authority is introduced.

`members invite <username>` resolves the username with `members.manage` and the target-role ceiling and returns `{ link, qr: { size, path }, expiresAt }`. The invitation contains the Host identity fingerprint, reachable HTTPS / encrypted-gateway routes and username; it contains no initial password. Deliver that password separately. `--as <username> members pairing-offer` creates a ten-minute, single-use pairing offer for that member alone, with an additional `receipt`. It refuses until the initial password has changed. Redemption creates a `paired-device` member grant for the same Human, without creating an Owner device or obtaining an Owner cookie.

The phone stores one secure identity per Host ID. Replacing a different member on the same Host requires confirmation and clears the previous identity's local content. The phone verifies the invitation fingerprint before sign-in; the Host also refuses `fingerprint-mismatch`. Every other device API and mux refuses `password-change-required` until the initial password changes. Password routes retain `credentials-invalid`, `password-weak`, `password-reused` and `rate-limited` with `retryAfterSeconds`; device passwords cannot use the browser's insecure HTTP exception. iOS and Android native acceptance are recorded separately.

### Three-part approval guidance

Create an empty draft explicitly with `deepseekbot approval-template create my-draft --blank`, or an independent copy with `deepseekbot approval-template create my-copy --from cautious`. No source is selected implicitly; copies retain no origin link. Existing `--file` / `--text-stdin` Markdown input remains supported.

For three-part editing, write a UTF-8 JSON file:

```json
{
  "alwaysAsk": ["Send messages or spend money"],
  "alwaysAllow": ["Read local project files"],
  "freeText": "Ask me when unsure."
}
```

Run `deepseekbot approval-template edit my-draft --parts-file guidance.json`. Read it back with `deepseekbot approval-template show my-draft`; `text` contains the versioned representation. Add `--apply-to <bot-id>` to create/edit to save and then select it for that Bot. Without that flag, saving changes no selection. Applying uses the existing Bot selection authorization; if applying fails, the saved draft remains and can be selected separately.

Editing a shared original affects future Reviews for every Bot in its `usedBy` list, including global inheritors. Copy first to work independently. Always ask has priority over Always allow, then free text supplements both. These are fallible natural-language instructions, never deterministic Tool Approval Rules. Conflicts, missing coverage or uncertainty ask the Human. Legacy Markdown remains intact as free text when converted; already-started Reviews retain their captured content/version.

### Command effects and caller authority

The CLI and Tob broker share application-defined command effect declarations. Lint checks actual command registration arrays and entry dispatch branches, independently of the search index. A declaration is not authorization: direct online commands retain authenticated Host owner checks; the broker retains Human DM origin, target ownership, exact argv and stdin hash, confirmation flags, revisions, cancellation and live execution fences. Unknown commands remain undeclared, retain broker approval, and receive the existing CLI refusal. Mixed-purpose commands keep conservative declarations and their existing approval gates; unmigrated Shell text protection remains active.

Effect resolution uses the CLI's strict argument parser. `channels send` and member-device revocation cannot inherit the same family's broker read admission. `bots` aliases resolve by their dispatched action. Arbitrary tool calls and generic `settings-set` remain opaque when their stdin is unavailable in the proposal; a stdin hash binds operation identity and supplies neither authority nor trusted effects.

## Model-free Tob CLI requests

The authenticated Host Owner can run a typed Tob CLI command without a model. Put `{"argv":["approval-templates"],"stdin":""}` in a private JSON file, then run:

```sh
deepseekbot tob-cli start --args-stdin < request.json
deepseekbot tob-cli status <request-id>
deepseekbot tob-cli cancel <request-id>
```

Start returns `{id,channelId,messageId,state,cancelRequested}`. The Host records a genuine Human DM and accepts it through the existing Source Event/Admission owner. The request runs in the built-in Tob's Human DM and needs Tob to hold "Manage the App". Its live Orchestrator executes the scoped `deepseekbot_cli` Tool and broker without a model request. No actor, Source Event, Session, cwd or permission override is accepted. Writes keep the existing real approval card; use `tool-approval-status` and `tool-approval-decide`, or decide in that DM. Status becomes `completed` with `result:{exitCode,stdout,stderr}`, or `failed` / `cancelled` with a code. A completed invocation can contain a command refusal: inspect exitCode and JSON stdout. Cancellation is a request until settlement; it does not undo an effect already committed.

Only one live CLI request is allowed; `bot-busy` refuses overlap with another request, a model turn or a direct tool. The Host refuses unavailable authority (`tob-authority-required`), a closed runtime (`runtime-closed`), and missing/expired request IDs (`cli-request-unavailable`). Results last at most ten minutes after settlement (sixteen retained entries); restart expires them. Commands time out after ten minutes. Input is limited to 256 argv entries / 64 KiB argv and one MiB stdin, output to one MiB combined. Stdin is never copied into the DM. Keep private request files local. After an uncertain result, read the command owner’s canonical state before starting another request. See [ADR-0347](decisions/tob.md#adr-0347).

### Channel invitations (M14)

```sh
deepseekbot channels member-candidates <channel-id> --query Alice
deepseekbot --as bob channels member-candidates <channel-id> --query alice
deepseekbot --as bob channels add-member <channel-id> alice
```

Candidate listing returns up to 100 active people outside the Channel, with `humanId`, `displayName` and nullable `username`. Search matches names and usernames. Both commands enforce the calling Human's `addMembers` right, including Channel owner/admin and `channels.manageAll`; refusal is `permission-required` with `details.permission: 'addMembers'`. Invitations grant access immediately for every visibility and survive role revocation. Browse-and-join memberships depend on allowed roles and leave when that access is revoked. See [M14 runtime notes](architecture/team-mode.md#m14-runtime-invitations-and-membership-basis) for upgrade classification.

### Removing a person from a private Channel

```sh
deepseekbot channels remove-member <channel-id> <human> --preview
deepseekbot --as alice channels remove-member <channel-id> <human> [--operation-key <stable-key>]
```

`<human>` is a Human ID or a username. The Channel owner, a Channel admin and a Host Owner who joined the Channel can remove a person. The Channel owner cannot be removed (`owner-protected`), only the Channel owner or a joined Host Owner removes an admin or the Host Owner (`permission-required`), and nobody removes themselves (`channel-self-removal`). `channels.manageAll` gives no right in a private Channel. A public or role Channel returns `channel-not-private`, because membership follows its rule there.

`--preview` returns `{ humanId, bots }` with the person's Bots that leave with them. The removal returns `null`. It ends access, admin rights and Bot membership in one step and writes the Channel notice and an audit record. A Bot that leaves can no longer read or post there; its running turn is not stopped, and its open approvals and questions in that Channel are cancelled. Repeat an uncertain removal with the same key; the same key for another person or Channel returns `operation-key-conflict`. The CLI creates a key when you leave it out.

A removed person stays out when the Channel turns public or role-visible, when their roles change and when they are reactivated. Someone who may remove people invites them again with `channels add-member`; an ordinary member gets `channel-member-removed`. Their Bots do not come back with them.

### Channel access after a removal

```sh
deepseekbot --as alice channels access <channel-id>
```

Returns `{ channelId, state }` for the calling Human. `readable` means the person can open the Channel. `removed` means they were a member, the Group still exists and they lost access, for example after a role revoke or removal by an admin. `unavailable` covers a deleted Channel, one they never joined and an unknown id, so the answer never reveals a Channel the person did not already know. The phone and the Web Client use it to say "You no longer have access" instead of "Group no longer available".

### Custom HTTP voice request templates

The Host Owner can use `custom` with a secret-free JSON template. Existing `custom` Providers without a template keep the OpenAI-compatible speech/transcription endpoints. Templates support synchronous HTTP only; streaming protocols, request signatures and polling jobs need vendor adapters.

```bash
deepseekbot voice-template-validate --template-file /absolute/template.json
deepseekbot voice-provider-add custom --template-file /absolute/template.json --key-stdin
deepseekbot voice-provider-template <provider-id>
deepseekbot voice-provider-template-set <provider-id> --template-file /absolute/template.json
deepseekbot voice-provider-test <provider-id>
```

For ASR, add `--kind asr` to validation and creation; use `voice-transcribe --provider <id> --file /absolute/speech.wav`. Editing retains the existing key, model, voice and language. Keys are read only from `--key-stdin` on creation and stored in credentials. Never put a key in template constants. Authentication is described by `auth: {kind: "bearer"}`, `{kind: "header", name: "X-API-Key", prefix: "Token "}`, `{kind: "query", name: "key"}`, or `{kind: "none"}`.

Team members can use `voice-providers` to find providers and their bindings. The list shows `hasTemplate: true` for a configured template and hides endpoints, templates, headers, and key values. Template commands and provider management return `remote-access/denied` for Team members.

```json
{
  "version": 1,
  "url": "https://texttospeech.googleapis.com/v1/text:synthesize",
  "method": "POST",
  "auth": { "kind": "query", "name": "key" },
  "headers": {},
  "body": {
    "kind": "json",
    "value": {
      "input": { "text": "{text}" },
      "voice": { "languageCode": "en-US", "name": "{voice}" },
      "audioConfig": { "audioEncoding": "MP3" }
    }
  },
  "result": { "kind": "base64", "path": "audioContent" }
}
```

Placeholders are `{text}`, `{voice}`, `{model}`, `{format}` and `{language}`. ASR additionally supports `{audio}` (a multipart Blob or JSON base64), `{audioBase64}` and `{audioDataUrl}`. URL values are encoded and may appear in the path/query only. Standalone missing values are omitted from object and multipart fields. Body variants are `json` with a structured `value`, `multipart` with string `fields`, `ssml` with a `root: {tag, attributes, children}` element tree, or `none` (required for GET). Text and XML attributes are escaped during serialization. Fixed non-secret headers can specify vendor options such as Azure's output format.

Results are `{kind: "audio"}` for raw bytes, or `{kind: "base64"|"hex"|"url"|"text", path: "choices.0.message.audio.data"}`. Paths use dot-separated object fields and numeric array indexes, without `$`, wildcards or expressions. ASR requires `text`; TTS requires an audio result. URL extraction downloads once, without forwarding credentials or following redirects, under the same deadline and 10 MB audio limit. Templates are limited to 64 KB and 16 nesting levels. Validation returns `{valid: true, template}` or `{valid: false, errors: [{path, message}]}`; it sends no provider request. Upstream failures return coded errors without raw upstream content.

Bridge consumers use `voiceProviderAdd` with an optional `template`, `voiceProviderTemplate({id})`, `voiceTemplateValidate({kind, template})` and `voiceProviderTemplateSet({id, template})`; the positional RPC facade takes `voiceProviderTemplate(id)`, `voiceTemplateValidate(kind, template)`, `voiceProviderTemplateSet(id, template)`, and the ninth argument of `voiceProviderAdd`. The shapes are defined by `VoiceRequestTemplate` and `VoiceTemplateValidation` in `@botharness/host-protocol/voice-request-template` (the core schema validates that shared contract). The custom-template Settings form is a separate #5012 slice.
