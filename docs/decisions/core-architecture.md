# Host core architecture decisions

## Team Policy and administration

[#5522](https://github.com/BotHarness/DeepSeekBot/issues/5522) puts the Host permission catalog, Channel access contracts and decisions, PersonaBot ownership rules, and Team errors in Domain's [Team Policy](../../packages/core/src/team-policy/). The policy evaluates supplied facts and may depend on Kernel contracts. The [Team services](../../packages/core/src/team/) read those facts from the Operational Database and coordinate mutations with the owning modules. They retain the audit writes and transaction boundaries.

The [Team feature](../../packages/core/src/features/team/) adapts the services to HTTP, device sign-in and Typert, projects PersonaBot metadata, and exposes Workspace administration. The [Environments feature](../../packages/core/src/features/environments/) mounts Team alongside the device gateway. Devices, PersonaBots, Channels, and Workspaces can use Team Policy directly.

The [package boundary check](../../scripts/check-package-boundaries.mjs) enforces Team Policy's allowed core imports. The [isolated policy tests](../../packages/core/test/team-policy.test.ts) exercise permission and Channel decisions using plain inputs.

## Kernel/Contracts for Host results

[#5519](https://github.com/BotHarness/DeepSeekBot/issues/5519) puts shared bridge results, input validation, RPC error conversion, and protocol-only Session target selection in the [Kernel/Contracts tier](../../packages/core/src/kernel/). Features can use these helpers without loading bridge composition. Kernel owns the structural error-preview shape and a generic admin result. The Team-aware callers supply the metadata type. Invocation Human resolution stays in bridge composition because it needs authenticated connection and Team state.

**Enforced by** the [package boundary check](../../scripts/check-package-boundaries.mjs), which rejects runtime and type dependencies from Kernel/Contracts on other Host core modules, and the [Kernel contract tests](../../packages/core/test/kernel-contracts.test.ts).

## Feature contributions at Host composition

[#5520](https://github.com/BotHarness/DeepSeekBot/issues/5520) gives each migrated feature one descriptor for its bridge handlers, Typert methods, runtime hooks, Agent prompt sections, and tools. Composition builds the descriptor list and injects the runtime and Agent surfaces. Bridge assembly binds handlers to the invocation Human and applies the existing authorization. Typert registers the contributed method names while retaining each method's positional parameters and invocation receiver.

The RuntimeHost port registers sources of pending Bot Inbox work. The runtime owns readiness checks and subscription cleanup. Schedules supplies its database query and firing notifications through that port. Its Agent guidance stays inline in the Orchestrator role. GenUI contributes a named system prompt section and two tools. Both features keep their bridge handlers and RPC error conversion in the feature module.

Schedules starts its store after Core assembly and registers disposal between the Bot Runtime and Channel live hub. GenUI resolves the image writer at preview time, preferring the current Agent's attachment service and falling back to the Host service when needed.

For subsequent migrations, add the descriptor factory to the composition list and remove the matching legacy registration in the same change. Use the feature's own dependency types for its bridge and Agent adapter. Extend RuntimeHost when a feature needs a new capability from the runtime. The contract tests use the same descriptors as production.

Host plugin hooks run at the existing Cordis lifecycle stages. Cloud registers its tool and messaging provider at the same stages as their other Host registrations. Diagnostics registers routes and telemetry observers, and Usage binds parent turns and reconciles Session logs. Host composition constructs the shared resources those hooks consume.

Appearance contributes the Window Companion live stream in a separate descriptor table. Typert marks these entries as streams and still injects the abort signal after the positional request arguments.

Environments mounts device pairing before the after-Environments hooks. Takeover registers Handoff recovery, disposal, and Orchestrator Tools after Team confinement. Voice registers its Call route between the desktop routes and Channel live route.

Channels contributes the live stream and its authorization projection while Channel Files contributes the attachment routes. Messaging contributes startup and provider hooks and binds connection-specific Tools and guidance at the existing connection boundary. The Agent composition uses named positions for these Tools and prompt fragments so their registration order and rendered text stay stable.

Memory contributes its Engine tools, routes and Orchestrator prompt fragments. Workspaces contributes startup relocation, folder browsing, permission tracking and the favicon route. Approvals contributes Host handlers and the private-input RPCs. Runtime receives the Memory event and Approval input factories from the registered descriptors, creates them at their existing points in startup and supplies the callbacks they use to coordinate Inbox work.

Models, PersonaBots and Tob contribute bridge handlers, Runtime services and Host hooks. Models installs the Engine route and retry handler and provides the Assignment model tool. Tob owns the Agent shell setup and supplies its hooks to the PersonaBot Agent adapter. Workspaces contributes the Grant and Session tools at their existing positions. PersonaBots and Activity register their streams before the Channel and Window Companion streams.

Sessions, Activity and Assignments contribute bridge methods and Runtime services. Sessions keeps the routing between native and PersonaBot Sessions inside its bridge adapter. Activity and Assignments supply Inbox tools, coordination prompts and Assignment Agent reporting at their existing positions.

Team contributes its bridge methods, Typert handlers, startup and confinement hooks, and speaker policy guidance and tool. The bridge collects unary RPCs and streams from the descriptor list. Invocation authentication and the Human and Channel guards still run at the bridge boundary. A synthetic descriptor test supplies one list to real bridge, Runtime and Agent assembly and exercises each contributed surface.

Release contributes installer and restarter registration. Profile Storage applies pending resets before other Profile hooks, starts attachment maintenance after Core initializes, and registers Profile Backup routes before Diagnostics routes. Marketplace registers Bot ZIP routes after Diagnostics routes. Host composition supplies the shared services used by these hooks.

Connectors contributes Host setup for the account store, OAuth callback and Agent tools. Composio calls use the current Account Grants at dispatch. A write in any part of a batch requires a Human decision on the whole call, with approval bound to the input and current account access.

A Composio call names its account in `tools[].account`, the batch, `connected_account_id` or the arguments. The Host resolves every selector present to one granted account by its Composio id or its unique label, and refuses the call before any approval when one is unknown, two disagree or none is given for several accounts. The resolved account must hold the access the action needs, and it is the one a one-time grant is consumed for. Write access stays the lowest access among the Bot's accounts of that service. Enforced by `composio-account-selection.test.ts`.

A Composio call is a read only when its exact slug is on the reviewed list in `connectors/composio-reads.ts`. Every other slug is a write: refused on Read-only access, and approved on write access. A tool is on the list only when all of this holds:

- Its name reads as a read, and Composio tags it `readOnlyHint` with no write hint.
- It changes, records, opens, starts or subscribes to nothing. A start or sync token that only bookmarks a place in a listing is not a subscription.
- It neither takes nor returns a credential: a token, secret, passcode, wrapped private key, webhook or callback target, or webhook delivery. Page, sync and delta tokens only continue a listing. Metadata about secrets and tokens, and public keys, are not credentials.
- Its purpose is not to hand out a link that works without login, and it takes no such link as input.
- It runs no SQL, GraphQL or code the caller writes, and its purpose is not to return one field the caller names by path (Trello's `*_BY_FIELD`). Field lists that narrow a record (`fields`, `opt_fields`, `select`, `expand`) are fine. Filter languages (Gmail and Drive queries, JQL, OData, Airtable formulas, HubDB filters) only narrow a listing.

An argument can break the rule for a listed tool. `COMPOSIO_WRITE_ARGUMENTS` names those, in any spelling or case: a call that sets one to anything but `false` or a documented off value is a write, and the refusal names the argument. They cover side effects (`update_history`, `analytics`), secret fields (`myPrefs`, `tokens`, `plugin_data`, and Asana field lists that name `download_url`), another user's or an administrator's view (`Dropbox-API-Select-User`, `useDomainAdminAccess`, `overrideSharePermissions`) and full addresses (`upload_url`, and the Outlook delta tokens unless they are bare tokens).

An id that holds path or query characters (`/ \ ? # & %`), or is `.` or `..`, also makes a Trello, Asana, Jira, Figma or GitHub read a write, because Composio is not known to escape it and it could reach another path of the same API. GitHub's `path`, `ref`, `branch`, `basehead`, `environment_name` and `package_name` may hold slashes, so there only a `.` or `..` segment counts, after decoding. Other apps' ids and paths are free: calendar ids, resource names, folder ids and file paths need those characters. Enforced by `composio-paths.test.ts`.

These exceptions are deliberate:

- **File contents.** A tool that returns a file through Composio's file store is judged as a download. Where that store keeps the file and who can open its address is not documented.
- **Previews.** Thumbnails and rendered images of the user's own content stay (`GOOGLEDRIVE_GET_PRESENTATION_PAGE_THUMBNAIL`, `FIGMA_DOWNLOAD_FIGMA_IMAGES`, `DROPBOX_GET_THUMBNAIL`, `DROPBOX_GET_FILE_PREVIEW`): they show what the Bot may already read.
- **Meeting links** in calendar events and mail stay. They are part of the user's own message or event, and dropping them would drop every calendar and mail read. Anyone who sees one can join that meeting. `SLACK_GET_CALL_INFO` is off the list because a call's join link is most of what it returns.
- **Trello's card email.** A card's `email` field is an address that adds comments to the card. Card reads stay; the board's email address (`myPrefs`) does not.
- **Links and tokens inside a GitHub repository or file record.** `GITHUB_GET_A_REPOSITORY` and its lists may return `temp_clone_token`, and file reads a `download_url` with a token. For a private repository that is a bearer credential: anyone who sees it, in a Session, a log or a Channel, can use it away from the Host, and the clone token opens the whole repository. How long it lasts is not documented here. Dropping the tools would drop every ordinary GitHub read, so they stay until the Host removes the fields from results.

The public pages do not document outputs, so what a tool returns is judged from its description and the provider's API.

The list holds 1,419 slugs of the 20 catalogue apps. All 1,531 candidates' descriptions and parameter names were read on 1 December 2026, and parameter texts were searched for changes, credentials and links; 112 were left off. A name rule was measured and rejected: on 14,348 documented tools outside the catalogue, a read verb in front plus a closed list of object words still passed `REVOLT_GET_USERS_DM` (opens a conversation) and `CLICKUP_GET_ACCESS_TOKEN`. Composio's hints are best effort and do not reach the Host, whose session lists only meta tools. So apps outside the catalogue have no reviewed reads, and a new Composio slug needs approval until it is reviewed.

Run `node scripts/composio-catalogue.mjs` by hand before a release that ships Connectors, when an app joins the catalogue, and when a Bot reports a refused read. It reads only the public pages at docs.composio.dev and sends no key. It compares them with the recorded versions, tools, hints and digests of each read's description and whole input table, and lists added, removed and changed tools. It fails when a listed read is gone, is no longer tagged read-only, or has an input whose name, allowed value or text suggests a credential, a link or a change. A page is sometimes served incomplete; when many tools of one app change under the same version, run it again first. Review what it lists, edit the list, then record the pages with `--write`, which refuses while a listed read is unsafe. Enforced by `composio-reads.property.test.ts` and `composio-catalogue.test.mjs`. [#5880](https://github.com/BotHarness/DeepSeekBot/issues/5880)

An entry of a Composio batch may hold only `tool_slug`, `arguments` and the account selector keys the Host resolves; any other key refuses the whole call. Composio documents `tool_slug` and `arguments`, plus `account` for several accounts, and its Python SDK (0.35.0) reads only the first two. Enforced by `composio-account-selection.test.ts`.

A Composio MCP mount that fails to start clears its signature, drops the cached Composio session and is tried again on a new one after 5 seconds, then at doubling waits of at most 5 minutes, 8 times in all. Between retries and after the last one the Host opens no Composio session, whatever else changes or renews. A change to the Bot's Composio accounts, their access or the key tries once at once; new pinned accounts or a new key also start the count over. Until a mount succeeds the guard refuses its tools. Enforced by `connector-mount-retry.test.ts`.

Connectors projects the same grants into the native Agent registration and the engine tool catalog. Both bind calls to the requesting Session and recheck account access before provider dispatch. An Assignment can use its Bot’s grants within an explicit capability ceiling supplied at creation. Existing Loadouts without such a ceiling expose no Connector tools in Assignments. The Connector service owns the temporary access for a one-time decision on a `connector_request` card. The Channel Tool Approval broker continues to own card delivery and decisions.

## Google Workspace connector custody

The Connectors feature owns the Google OAuth bridge, callback and Agent Tool registrations. It reuses the DSH web server's connector callback on a loopback origin, giving the Owner's Web OAuth client one exact authorized redirect without starting another listener. The Google code exchange uses a single-use state and an S256 PKCE verifier held in Host memory. The service saves the client secret and account refresh tokens through the DSH Credentials Provider. The existing Connector Account row carries the Google subject, displayed identity and consent level. Each Bot's grant remains independent of Google consent. [#5334](https://github.com/BotHarness/DeepSeekBot/issues/5334)

The first sign-in requests read scopes. An Owner-granted Write authorizes the Host to request write scopes at the next sign-in. The intersection of the signed-in access and each Bot's grant determines available tools. The Host rechecks that access and Channel Tool Approval before each provider write. The Connectors descriptor declares direct CLI tool coverage through the native Agent port, so CLI and model calls share registration, grant checks, and execution. [Google Workspace CLI guide](../bot-cli.md#app-connections-google-workspace-with-your-oauth-client)

## CLI adapters and PersonaBot protection

[#5524](https://github.com/BotHarness/DeepSeekBot/issues/5524) puts command dispatch and adapters in [the CLI module](../../packages/core/src/cli/). Online commands call the existing Host bridge through Host Client. The [offline Profile bridge](../../packages/core/src/bridge/cli-offline.ts) opens the established owners for commands that support offline Profiles. Kernel owns CLI parsing, request schemas, and effect declarations shared with the Tob feature. The Tob feature binds typed commands and exact-argv dispatch to its existing source checks, approvals, and Host owners.

The PersonaBot record carries its lifecycle and presentation policy. The Registry preserves explicit display-name and avatar customizations when the policy asks it to, and the deletion owner refuses confirmation for a protected identity. Tob sets both policies when it creates its identity. The migration backfills the current Owner's existing Tob, and Owner transfer expires policies tied to the outgoing tenure in the same transaction that clears the identity. The protected Tob identity cannot be deleted during that tenure. This supersedes the deletion provision for built-in Tob in [ADR-0314](tob.md#adr-0314).

## Same-layer dependency cycles

[#5637](https://github.com/BotHarness/DeepSeekBot/issues/5637) measures runtime imports between Host core modules. Each immediate directory and source file under `features/` is a module. Runtime is a single module.

For a same-layer edge A → B, a path from B back to A puts both modules in the same strongly connected component. The checker keeps a per-file count of all such edges so a new cyclic import fails even if the existing feedback edge would still break the cycle. To find a cut for each component, it considers previously retained edges first and previous feedback edges last. Within each group it considers larger import counts first, with lexical edge order breaking ties. It keeps an edge when the retained graph can accept it without forming a cycle. The skipped edges form the feedback set. Unrelated edges cannot change a component's cut, and deleting dependencies cannot force the checker to choose a new feedback edge.

The first run against the legacy `peerCycles` baseline measures the base commit's source with the new rules. Future runs use the recorded counts. The checker rejects growth and requires `node scripts/check-package-boundaries.mjs --update` to record a reduction.

## Runtime imports and Feature Contributions

[#5638](https://github.com/BotHarness/DeepSeekBot/issues/5638) removes runtime dependencies from Runtime to Features. Runtime assembly calls the services supplied through Feature Contributions. Activity and Assignment consumers read their queries from the owning features. Kernel owns the direct tool error shared by Runtime and Features, and Prompts owns the reply transport reminder used in both native and Engine turns. Runtime owns the Session busy result and Assignment concurrency default. Type-only references to Feature port signatures are erased by the compiler.

## Devices transport dependencies

[#5640](https://github.com/BotHarness/DeepSeekBot/issues/5640) puts the Bot Network transport port in Devices. Runtime implements message admission and consumes the same port as the transport adapters. Kernel owns the delivery error shared by Channels and Devices, and the timer coalescer shared by Runtime and device push. Devices owns the Connect route refusal used before forwarding requests. Environments owns Connect account composition. Devices retains the Connected Host record read by the Client.

## Shared prompt, telemetry and tool contracts

[#5640](https://github.com/BotHarness/DeepSeekBot/issues/5640) puts the inbound envelope parser and Session title projection in Prompts. Telemetry owns Context Source classification and the Bridge calls its read model. State owns the Tool input preview shared by Runtime and push delivery. Kernel owns the Cordis Fiber-state constant used by credential, Workspace and Tool lifecycle checks. Voice owns its HTTP adapter and supplies a method factory to Tob's Voice commands at the existing registration point.

## Registry creation, approval and Profile restore

[#5640](https://github.com/BotHarness/DeepSeekBot/issues/5640) gives Registry creation a port supplied by the PersonaBots Feature. Live and offline creation share the same factory. Profile restore opens the Registry without the creation operations. Profile Storage supplies Runtime’s Workspace dependency reader and execution suspension operation to Portability. Their SQL and Table Owner exceptions stay with Runtime.

Workspaces owns the approval policy, review and tracked-call records. Approvals owns Cordis registration and supplies the native tool installer to the review Session where the runtime previously installed it directly. Marketplace review supplies the same installer. The original approval decisions and registration order are preserved.
