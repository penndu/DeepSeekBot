# BotHarness Product Context

A DeepSeek Harness plugin layer that gives LLM agents a persistent product identity: PersonaBots — bots whose identity, Git-backed Memory, and execution ownership outlive any Session, Chat, or Workspace.

## Language

### Product naming

**Tobs / 托布**:
The application product previously named DeepSeekBot; its English name is Tobs and its Chinese name is 托布. The name means “Team of bots” and also evokes “Thousands of Bots” and is distinct from Tob, the built-in Bot.
_Avoid_: 拖布, Tob (when referring to the product)

**BotHarness**:
The framework behind Tobs; its name remains BotHarness when the application adopts the Tobs brand.
_Avoid_: Tobs (when referring to the framework)

### Product releases

**Product Release Version**:
The single release identity of the computer-side DeepSeekBot product and its co-released components. It is distinct from the independently versioned DSH runtime, Provider, tools/skills and mobile app.
_Avoid_: desktop-only version, npm-only version, unqualified Version

**Development Build Identity**:
The identity and source state of an unreleased DeepSeekBot build. It is not a Product Release Version or proof that a release artifact has been qualified.
_Avoid_: installed release, latest version, 0.0.0 release

### Speech

**Voice Provider**:
A configured speech service a Host uses for text-to-speech (TTS) or speech recognition (ASR). Each Voice Provider selects a speech model and can supply a default TTS voice.

**Speech Model**:
A provider's engine for synthesizing speech or turning audio into text.

**TTS Voice**:
A voice identity that a compatible speech model can use to speak. It can be built in, available to the provider account, or shared in a public library.

**Speech Catalog**:
The speech models and voices a provider offers for selection. A shared voice may need to be added to the provider account before it becomes usable.

**Meeting**:
One session on an outside meeting platform, such as a Zoom or Google Meet meeting, identified by its link.
_Avoid_: call (a call is between a Human and a Bot), conference

**Meeting Attendance**:
One Bot's presence in one Meeting, run as a call whose far end is the meeting. It is waiting, in the meeting, left or failed, and leaves a transcript and recap in the Bot's Memory, not in any conversation.
_Avoid_: meeting bot, meeting session, recording

### PersonaBots

**Tob**:
The built-in local PersonaBot every Profile creates first; its name reverses “Bot” and also stands for “Thousands of Bot.” It is an ordinary Bot: the Human can rename, archive, delete or share it, and its Soul and Memory stay editable and portable. It starts with both **App management grant** switches on, so it is the Bot that helps the Human configure the rest of the App; the grant, never its name, decides what it may manage ([Tob decisions](docs/decisions/tob.md#app-management-grant)).
_Avoid_: Home panel, global Orchestrator

**Tob Mode**:
Retired ([Tob decisions §2](docs/decisions/tob.md#adr-0268), #5198). The mobile entrance that opened the Tob DM from the Tob entry bar was replaced by the **Pinned tab**; the Tob DM opens from its Chats row or the Pinned tab like any conversation.
_Avoid_: Home, Home panel, Tob chat, 拖布模式, personal agent mode

**Tob Delegation**:
Tob handing a Human's request to the colleague PersonaBot it judges best suited, as an ordinary message in their Bot-to-Bot DM, then reporting the colleague's result back in its Human DM. Tob sends without asking the Human first; the Human sees each send as an action notice. It carries no approval authority: the colleague's own approvals still go to the Human.
_Avoid_: dispatch, routing, Assignment (an Assignment is a Bot's own Session, not another Bot)

**Steward**:
Retired ([Tob decisions §11](docs/decisions/tob.md#app-management-grant)). The singleton role of ADR-0365 was replaced by the **App management grant**.
_Avoid_: Steward role, Steward transfer, Steward Bot

**App management grant**:
The grant that lets a Bot manage the App through the Human's scoped CLI in its own Human DM turns ([Tob decisions §11](docs/decisions/tob.md#app-management-grant)). Two switches: "Manage the App" (settings, models, diagnostics, Bot creation and the like) and "Manage other Bots" (other Bots' PersonaBot Profiles and Memory). The Owner turns it on for any of their Bots, for several or for none; the built-in Tob has both on by default. Its writes follow the Bot's Approval Template. It is not administrator access.
_Avoid_: Steward, Admin, administrator

**PersonaBot**:
A first-class bot entity owned by the Host: a durable identity with a Git-backed Memory Repository that spans Sessions, Chats, and Workspaces and can hold several Sessions at once. Its Soul is optional content within Memory, not the identity itself.
Visible UI text calls it **Bot**; see [UI copy](docs/agents/ui-copy.md).
_Avoid_: bot (bare), agent, assistant, robot

**Archived PersonaBot**:
A PersonaBot whose new admissions, wakes, Session execution, and external actions are disabled while its identity, ownership, history, and audit attribution remain intact. Archiving first closes those gates, then stops its Orchestrator, Assignment Sessions, and owned Subagents; it completes only when that execution tree is quiescent. Reactivation never resumes old execution automatically.
_Avoid_: deleted bot, paused UI, purged bot

**PersonaBot Deletion**:
The Human-confirmed end of a PersonaBot’s active identity, retaining historical attribution and its Memory Repository unless the Human explicitly selects Memory erasure. It is distinct from reversible archiving and from Messaging Content Purge.
_Avoid_: archive, hide, automatic Memory purge

**Bot as a Person**:
The principle that a PersonaBot remains one product identity across Sessions, with durable learned continuity coming from its Memory Repository rather than Session history.
_Avoid_: session-scoped identity

**PersonaBot ID**:
The stable, Host-generated identity of a PersonaBot. It is filesystem-safe and never entered, chosen, or used as the visible mention label by a Human.
_Avoid_: Bot slug, display name, handle, username

**Display name**:
The Human-facing name of a PersonaBot and the primary label shown by an `@` picker. Names may repeat; the selected mention token retains the PersonaBot ID.
_Avoid_: identifier, slug, username

**Bot Tag**:
One of zero or more Human-facing labels shown beside a PersonaBot's display name, such as a job or a speciality. Bot Tags are descriptive only and never grant authority or identify the PersonaBot. They travel with the PersonaBot when it is shared.
_Avoid_: role badge (historical), tag (bare), 职位, permission role, category

**Bot Bio**:
An optional Human-authored self-introduction of at most 160 characters that explains who a PersonaBot is, what it does, or what it is good at. It travels with the PersonaBot when it is shared.
_Avoid_: Bot description (historical), bio (bare), Soul, Bot Tag, system prompt

**Profile Banner**:
The wide header image of a PersonaBot Profile, shown behind its Avatar. It is either a generated pixel scene saved as a recipe of scene and seed, first seeded from the Display name when the PersonaBot is created, or a Human-supplied image. It travels with the PersonaBot when it is shared; a Group has none.
_Avoid_: cover, header, background, wallpaper

**Soul**:
A PersonaBot's character, voice, and standing instructions, kept in the root `SOUL.md` of its Memory Repository and delivered to each Session's system prompt from a snapshot frozen at that Session's first prompt assembly, together with its Core Memory. It has no write protection: an authorized Agent or Human may revise it; an edit reaches new Sessions or the next compaction, not a running prefix.
_Avoid_: Persona, PERSONA.md, system prompt, character sheet, profile

**Bot state**:
The current presentation of one PersonaBot, projected from its owned Orchestrator and Assignment Session activity. Active Orchestrator work is shown unless it is waiting on Assignments; concurrent Assignment tool kinds collapse to one matching effect or generic `working`, while waiting and blocked attention remain independent indicators rather than configurable priorities.
_Avoid_: status, mood, presence

**Avatar**:
A PersonaBot's shared visual representation across its Bindings: deterministic Blobatar media, Human-supplied image media, or a composed Avatar Appearance inside one Bot-state Activity Frame. Animated media expresses shared activity facts without changing saved appearance; custom images remain still while the frame carries activity, and each renderer consumes the same state.
_Avoid_: profile picture, skin

**Avatar Family**:
A category of Avatar forms with compatible appearance choices that a Human can combine. Each family expresses the same Bot state in its own visual language; an appearance choice is shared across families only when it is explicitly compatible.
_Avoid_: Soul, Bot type, mode, skin

**Bot Primary Color**:
A PersonaBot's visual identity color, automatically following its Avatar's main hair color or a stable fallback, unless a Human chooses a custom color independently of the Avatar. Names and charts express the same identity through theme-appropriate variants; it is not a brand, activity or outcome color.
_Avoid_: theme accent, status color, unique Bot color, fixed initial hair color

**Avatar Appearance**:
A PersonaBot's saved visual choices: its Avatar Family, Avatar Species, compatible parts including Custom Parts, colors and editable geometry. The same choices apply across Bindings and return after temporary motion or deformation; they are independent of Persona and current Bot state.
_Avoid_: Soul, pose, mood, skin

**Avatar Species**:
A base within one Avatar Family's rig, such as human, elf, goblin or an anthropomorphic animal, that sets its head silhouette, ears, nose or muzzle and suggested colors, and decides which parts it accepts. It shares the family's motion and anchors; a different skeleton or visual language is a different Avatar Family.
_Avoid_: race, Family, Bot type, skin

**Custom Part**:
A bounded pixel part a Human draws for one Avatar Appearance slot, whose cells reference the appearance's color choices or fixed colors. Applying it embeds a copy in the Avatar Appearance, so it travels with a shared PersonaBot; it is data, never markup or an executable renderer.
_Avoid_: sticker, skin, upload, custom SVG

**Part Library**:
A Human's reusable collection of Custom Parts in the current DSH Profile, each marked by its origin: drawn here, from an imported PersonaBot, or from an imported part file. Importing either adds its parts; editing a library part never changes appearances that already embed a copy.
_Avoid_: asset store, marketplace, catalog

**Window Companion**:
A Human-selected Binding that keeps one PersonaBot's Avatar present across pages within the Harness window and presents selected activity and messages. It retains the existing PersonaBot identity and is independent of Channel pinning and the active conversation.
_Avoid_: desktop pet, Channel pin, separate bot

**Companion Visibility**:
The Human-selected Channel scope for a Window Companion's PersonaBot-authored messages: the Human–PersonaBot DM, Channels shared by both, or every Channel the PersonaBot has joined. It is separate from message-kind playback choices and does not change Channel membership or execution authority.
_Avoid_: Channel pin, Channel membership, Agent Scope

**Model Preset**:
A reusable, deployment-local Human-authored model plan for PersonaBots: one main (Orchestrator) Model Choice and an ordered list of sub (Assignment) Model Choices with one default. Each listed choice carries its own default reasoning effort when applicable. An empty sub list follows main, whether main is a model or a Routing Group. A legacy preset can still opt into Open Assignment Models. Applying a preset copies the plan to a PersonaBot; later edits do not update that copy. Routing Groups are referenced by identity.
_Avoid_: DSH Agent preset, SoulSnapshot

**PersonaBot Model Plan**:
The PersonaBot-local snapshot of a Model Preset or Human custom choices that governs its Orchestrator route and future Assignment model selections. Its Assignment policy may remain inherited from the Default Model Choice while its Orchestrator is customized independently. It is operational configuration, not Soul or Memory.
_Avoid_: Soul, DSH Agent preset, model usage

**Default Model Choice**:
The effective Model Choice from the Profile’s pinned **Default Model Preset**. PersonaBots without an independent plan follow that preset. Its Assignment choice follows its Orchestrator choice until a Human sets an Assignment choice.
_Avoid_: global model (bare)

**Model Choice**:
What a Human or an Orchestrator picks wherever a model is chosen: either one provider, model and reasoning effort route, or one Routing Group.
_Avoid_: model (bare, when a Routing Group is possible), template

**Routing Group**:
A named, Host-wide, ordered set of model routes and other Routing Groups that is chosen as one Model Choice. A new Session on it starts on the first member that is not a Resting Route, and moves to another member only through Model Fallback; it stays there until that member fails too.
_Avoid_: model pool, fallback chain, template, Model Preset, group (bare)

**Model Fallback**:
A Session moving from its current route to the next usable member of its Routing Group because the current one is out of quota or balance, has a missing or invalid credential, or stays rate limited past the wait. Context overflow never causes it.
_Avoid_: failover, retry, reroute

**Resting Route**:
A route the Host skips for every Session after its quota or balance ran out, until the reset time its provider named or a default rest ends. Sessions that fell back return to their preferred route at their next Turn after the rest ends.
_Avoid_: disabled model, banned model, cooldown

**Model Switch Notice**:
The line in a Session's history that records one Model Fallback or one return to the preferred route: from which route, to which, why, and until when the left route rests. It informs and never wakes or notifies anyone.
_Avoid_: error, failure notice, system message (bare)

**Open Assignment Models**:
An Assignment policy under which an Orchestrator may choose any route its PersonaBot's owner is allowed to use and has a configured credential for, instead of a listed set. It still names an Assignment default.
_Avoid_: unrestricted mode, any model, no preset

### Support and execution

**Harness**:
The platform layer — BotHarness — that owns PersonaBot identity, Memory lifecycle, execution state, and Workspace authorization, exposing product capabilities to other Plugins.
_Avoid_: framework, runtime, kernel

**Host**:
The single DSH process that runs the plugin and every PersonaBot.
_Avoid_: server, instance, node, worker

**Agent**:
The DSH executor inside one Session. Never a PersonaBot.
_Avoid_: using this word for PersonaBot

**Subscription Engine**:
The Human's own, unmodified official agent CLI (Claude Code or Codex), signed in with the Human's own subscription and driven by the Host as the executor of an Orchestrator Session or Assignment Session in place of a DSH Agent. Local Hosts only.
_Avoid_: driver, provider (a DSH Provider calls a model API), ACP agent (ACP is one protocol an engine may speak)

**Subagent**:
A DSH child agent and child Session that a Session starts for bounded work; it inherits the parent Session's PersonaBot ownership but belongs to that parent work, never becoming an independent Assignment Session. A Subscription Engine's own sub-agent is shown the same way, as a read-only child Session that cannot act as the Bot.
_Avoid_: sub-bot, worker, helper

**Session**:
One run of work or conversation for a PersonaBot — DSH's execution unit, with its own progress and working directory.
_Avoid_: conversation, context window, thread

**Session ownership**:
The exclusive, durable relationship between a Bot-mode Session and at most one PersonaBot; a non-Bot DSH Session may remain unowned, and ownership changes only through explicit repair.
_Avoid_: binding, workspace mapping, cwd inference, session membership

**Assignment**:
A Human-meaningful continuing line of activity that a PersonaBot's Orchestrator chooses to advance independently. It has no separate durable identity or lifecycle; its canonical runtime identity is the DSH Session id of its Assignment Session.
_Avoid_: Work, work item, task entity, job entity, worker

**Assignment Title**:
The short Human-readable name of an Assignment, chosen by its Orchestrator when it creates the Assignment Session, which lets the Human recognize the line of work in a list at a glance.
_Avoid_: purpose, task name, prompt, Continuity Key

**Assignment Description**:
The one- or two-sentence statement of what an Assignment sets out to do, chosen by its Orchestrator alongside the Assignment Title. It is neither the instructions sent to the Assignment Session nor a report of outcomes.
_Avoid_: purpose (historical), prompt, Assignment Request, Assignment Report

**Assignment Session**:
A PersonaBot-owned independent root Session that executes exactly one Assignment in exactly one working directory in v1, created by its Orchestrator, or by the Human through a direct CLI call on its behalf, and always managed by its Orchestrator, without requiring the Human to open another Conversation. A PersonaBot may have several at once, and a DSH Subagent never counts as one.
_Avoid_: Work Session, Worker Session, Executor Session, task Session, child Session

**Assignment Agent**:
The DSH Agent executing inside one Assignment Session. It reports only to its PersonaBot's Orchestrator through that Session, has no Channel messaging capability, and is neither a durable identity nor a PersonaBot.
_Avoid_: worker, PersonaBot, Orchestrator, Assignment Session

**Assignment Directory**:
The PersonaBot-scoped durable read model through which its current Orchestrator explicitly lists and addresses owned Assignment Sessions, including Assignment Title and Assignment Description, Continuity Key, Workspace, DSH-derived activity/last-run facts, dependencies, latest semantic report, and aggregate descendant activity. It keeps execution facts separate from reported outcomes, is rebuilt from Session Ownership and DSH facts, and is queried when needed rather than injected wholesale into every turn. Listings use filtered, ordered, opaque-cursor pagination with text search, search Assignment Titles and Descriptions among other text, hide Archived Assignments by default, and never flatten DSH Subagents into top-level Assignment rows.
_Avoid_: task list, AgentHandle map, cwd scan, Orchestrator memory

**Archived Assignment**:
An Assignment whose Orchestrator explicitly archived it through DSH's native Session archive after it settled. It leaves the default Assignment Directory listing and native Session lists, gives up its Continuity Key, and keeps its history; unarchiving restores it, and `send_assignment_request` to it unarchives it first and then retries the request, which the usual capacity and acceptance checks can still refuse. Archiving is how an Assignment is resolved: until then it stays active, and a Turn that failed, was cancelled or was interrupted does not end it. Nothing archives an Assignment automatically (ADR-0188, ADR-0295).
_Avoid_: deleted Assignment, stopped Assignment, auto-archive, hidden flag

**Continuity Key**:
A stable PersonaBot-local key explicitly assigned to one continuing line of work. It names at most one resumable Assignment Session and may select it only when ownership, Workspace mapping, model, and dependency requirements still match. An active holder must first become idle/completed or be explicitly stopped and superseded before the key moves.
_Avoid_: title similarity, cwd, most-recent Session, global id

**Assignment Request**:
A durable, addressed, auditable Orchestrator message, or a Human's direct CLI request on its behalf, to one owned Assignment Session, optionally correlated to an Inbox Admission or earlier report. Its semantic mode is `context-update`, `next-step`, or `next-turn`; Assignment Runtime maps that to DSH injection, steer, or follow-up without interrupting the current step.
_Avoid_: Channel message, Subagent prompt, broadcast, inferred Session

**Assignment Delivery Intent**:
The minimal BotHarness-owned durable bridge used while creating a DSH Assignment Session or delivering an Assignment Request across the SQLite/DSH transaction boundary. It carries a stable id for idempotent acceptance and bounded restart reconciliation; it is not a general workflow or retry engine.
_Avoid_: exactly-once delivery, task queue, workflow, AgentHandle state

**Assignment Report**:
A durable Session-origin Source Event by which an Assignment Session proactively or responsively returns meaningful progress, blocked or waiting state, results, and artifact references to its PersonaBot's Orchestrator. Full execution history remains in DSH SessionPersistence; each report stays immutable while unobserved repeats may share one Attention Unit.
_Avoid_: direct Channel reply, copied Session log, ephemeral callback

**Assignment Ask**:
An Assignment Report variant that declares the Assignment is waiting for an Orchestrator reply before continuing. The Assignment ends its turn while it waits, and the Orchestrator's addressed Assignment Request resumes the Session; it is not a blocking call, a Channel message, or a separate lifecycle.
_Avoid_: blocking call, direct Orchestrator message, question queue

**Assignment Lifecycle Notice**:
A durable Host-origin Source Event emitted only for a meaningful execution boundary such as settled, error, or cancellation. It carries DSH-derived last-run facts, a concise safe summary, and report/artifact references when available, but remains distinct from content the Assignment Agent authored.
_Avoid_: Assignment Report, fabricated agent message, per-turn directory snapshot

**Assignment Concurrency Limit**:
The profile-wide maximum number of independent Assignment Sessions allowed to execute concurrently. It is a single Human-configured BotHarness setting in v1, defaulting to 8; a create or wake attempt beyond the limit fails immediately with machine-readable fields and an LLM-readable explanation, without creating a queue, intent, or DSH Session.
_Avoid_: dispatch queue, per-Bot quota, hidden model budget, total Session count

**Workspace**:
A single host directory a Session works in; it maps one-to-one to a DSH workspace. Several workspaces may be grouped in the UI, but a workspace never spans directories.
_Avoid_: project, multi-root folder, group

**Workspace Grant**:
A durable, revocable, application-defined authorization for one PersonaBot and one resolved Workspace. Its Orchestrator may read that Workspace and may write it only when the Human explicitly enables Orchestrator write access; an Assignment selected under the Grant may read and write it. The Grant is neither a DSH Workspace nor a per-Assignment prompt.
_Avoid_: Service Grant, Workspace, one-time approval, cwd inference

**Connector**:
A Host-level source of tools for an external service. A Connector can have multiple signed-in accounts.

**Connector Account**:
One signed-in identity on a Connector, with its own label, holder, and reference to credentials. Each Bot receives access to specific accounts.

**Account Grant**:
A revocable authorization for one PersonaBot to use one Connector Account. Read and Write permissions govern use, and the account’s grant capability governs who can authorize it.

**Tool Approval Rule**:
A revocable instruction, explicitly saved by the Web Human or a currently authorized external reviewer, to answer future DSH approval requests automatically for one PersonaBot role and Workspace Grant scope. An exact rule matches the native tool name and complete input; an all-opaque rule covers every opaque native tool in that scope. An external reviewer's rule depends on that original pairing and current approval/rule-saving authority; loss disables it rather than transferring it to a later pairing. Each matching call still receives its own DSH approval decision and audit event. Approval cards offer it as Always allow (总是允许) next to Allow once (允许这次).
_Avoid_: Workspace Grant, provider Service Grant, sandbox preset, inferred command similarity

**Approval Template**:
A shared, Human-written natural-language policy containing Always ask guidance, Always allow guidance and free text for an Approval Reviewer. A PersonaBot uses at most one effective template, through global inheritance or a specific selection, or disables the Reviewer ([ADR-0342](docs/decisions/approvals.md#adr-0342)).
_Avoid_: approval mode, auto mode, Tool Approval Rule

**Approval Reviewer**:
The model that applies a PersonaBot's effective Approval Template to one pending request inside an Approval Review Session, without tool results in its context, and either allows that request once or asks the Human. Its interpretation is fallible, and its failure falls back to the Human card.
_Avoid_: classifier, guardian, auto-approver

**Approval Review Session**:
The fresh, tool-less DSH Session the Approval Reviewer runs in, created for one decision and closed after it. It has no Agent Preset, no Memory and only the reviewer prompt, belongs to no PersonaBot, and its log stays readable in DeepSeek Harness. The session list hides it unless the Human shows Approval Review Sessions, which is separate from showing Bot Sessions.
_Avoid_: reviewer Session, auto-approval Session, Orchestrator Session, Assignment Session

**Assignment Access Preset**:
A Human-controlled per-PersonaBot choice applied when a new Assignment is created. The default is DSH workspace-write with ask; dangerous full access is an explicit opt-in to DSH danger-full-access with never. The chosen mode is frozen in each Assignment's permission snapshot, while its selected Workspace Grant remains required.
_Avoid_: Workspace Grant, in-place Session mode switch, Orchestrator permission

**Loadout**:
A named system prompt and bounded tool set that a Session runs with, fixed once the Session starts. Tobs and the Tobs scenario Loadouts (research, code, script) are built in; a lean Loadout gives a simple job a short prompt and a few tools, so each step sends far less, and the Orchestrator can pair it with a cheaper Model Choice. A PersonaBot's own Loadout, the Orchestrator's choice per Assignment and the mode template follow [Session decisions §15](docs/decisions/sessions.md#bot-modes). The UI, `create_assignment` and the CLI say Loadout; DSH still calls it a mode.
_Avoid_: Session mode, mode (bare, beside Team mode, Developer Mode and Tob Mode), agent preset (outside DSH seams), instruction set

**Delegation**:
Handing responsibility to a PersonaBot from a Chat or the Roster. Its Orchestrator may answer directly or create or reuse one or more Assignment Sessions.
_Avoid_: direct Session creation, task entity, job entity

**Binding**:
A PersonaBot's connection to a surface it takes part in — a Channel, a Chat, a Panel, or a renderer.
_Avoid_: integration, connector, channel binding

**Orchestrator Session**:
The PersonaBot's long-lived dispatch root Session: at most one is active, consuming the Bot Inbox and deciding replies, dispatch, and new Assignment Sessions. Its working directory is always the PersonaBot's Memory Repository; it is the PersonaBot's social voice, not a Human-managed Conversation or an Assignment row. Ordinary Session output remains execution history; only an explicit Channel messaging command authorized from trusted Session ownership and Channel membership speaks to a Human-facing Channel.
_Avoid_: main agent, brain, supervisor

**Session Stop**:
A Human ending one running Orchestrator Session or Assignment Session by pointing at it: its current turn is cancelled, its Subagents stop with it, and it becomes a Stopped Session. Other Sessions of the same PersonaBot keep running. It is the only kind of stop besides Bot Stop; the composer has no Stop.
_Avoid_: stopping the Bot (for one Session), pause, archive, cancel task, interrupt

**Bot Stop**:
A Session Stop applied at once to every running Session one PersonaBot owns. It is per PersonaBot; a Group Channel has no stop for all its member Bots.
_Avoid_: stop all Bots, Group stop, pause, Archived PersonaBot

**Stopped Session**:
A Session a Human stopped, which nothing wakes automatically until its own principal addresses it again: a Human message for an Orchestrator Session, an Assignment Request for an Assignment Session. Events that arrive meanwhile wait unwoken, and stopping is never archiving.
_Avoid_: archived Session, paused Session, failed Session

**Idle Compaction**:
Host-initiated DSH compaction of an Orchestrator Session after it has been idle (no running turn, no pending Bot Inbox Admission) for part of its model route's estimated prompt-cache lifetime, so the long history is condensed while it can still be read at the cache-hit price. It never starts a Bot turn and never speaks in a Channel.
_Avoid_: auto-compact, background summary, cache warming

**Developer Mode**:
A Human-owned Bot-mode preference that reveals diagnostics surfaces (operational log views, verbose states) otherwise hidden by default. It gates Human visibility only — never agent capability: an agent with shell access can always reach the same underlying data, so Developer Mode must never be described or relied upon as a read boundary.
_Avoid_: debug flag, admin mode, agent permission, read boundary

### Skills

**Host Skill**:
A Skill installed at user level on the Host, visible to every Session and every PersonaBot.
_Avoid_: global skill, system skill, built-in skill

**Project Skill**:
A Skill that belongs to one directory, either a PersonaBot's Memory Repository or a folder covered by a Workspace Grant. Access to that directory decides which PersonaBots discover the Skill and can read its files; it does not limit who may receive its text through a Skill Invocation. A PersonaBot's Skills are the Project Skills of its Memory Repository; they are not a separate kind of Skill.
_Avoid_: Bot Skill, workspace skill, private skill

**Skill Invocation**:
A Human's explicit reference to one Skill inside a message. It carries that Skill's text as it was when the message was sent and addresses no one: which PersonaBot reads and acts on it follows the message's mentions and normal routing, never the Skill's owner.
_Avoid_: skill command, slash command, skill call

### Computer

**Computer**:
A profile-scoped Linux desktop that every PersonaBot of one profile shares, with one persistent volume holding its files, browser profile (cookies and logins), and CLI credentials. Its isolation boundary is the profile, never a PersonaBot.
_Avoid_: machine, VM, sandbox, desktop, host

**Bot Screen**:
The private work surface one PersonaBot uses on a Computer — the windows and tabs it opened, placed on their own desktop workspace while the Human watches; per-PersonaBot virtual displays are an experimental opt-in. Observation and action are scoped to its owned windows; it is a visibility scope, not a security boundary.
_Avoid_: display, virtual screen, workspace, desktop

**Computer Provider**:
The Provider that runs one Computer and answers its lifecycle, viewer, and transfer operations; exactly one is registered at a time.
_Avoid_: driver, backend, sandbox, tool provider

**Computer Tool Provider**:
The Provider registered on DSH's computer-use seam that supplies the observation and action tools PersonaBots use on one Computer; exactly one is registered at a time.
_Avoid_: driver, backend, computer provider

**Takeover**:
A Human's exclusive control of a Computer, initiated from a Bot Screen but applying to the whole Computer and pausing every PersonaBot's actions and model-facing screenshots there. Watching grants no control; releasing control leaves the Bots paused until the Human explicitly resumes them.
_Avoid_: handoff, screen sharing, per-bot takeover

**Takeover Handoff**:
A PersonaBot's asynchronous request that the Human operate its Computer or Bot Browser for one step it must not do itself, shown in the conversation as a card with a title, the Bot's sentence and a Take over button. The Bot's turn ends when it asks; Done, Could not finish, cancel or expiry wakes it through its Inbox, and it re-observes before acting. The handoff only opens the view: control still comes from Takeover or Browser Takeover.
_Avoid_: blocking takeover, login link, credential request

**Computer Export**:
A portable archive of one Computer's persistent volume, produced by an explicit export action and restorable on another Host. It is a profile-scoped facet, never part of a PersonaBot export.
_Avoid_: PersonaBot export, backup file, disk image

**Computer Target**:
The profile-scoped choice of where a Computer lives: the Local Computer (default) or a Container Computer. It is set once for every PersonaBot, while Computer Access only decides whether one PersonaBot may use the Computer.
_Avoid_: device, driver, provider, backend

**Local Computer**:
The Computer served by the machine running DSH itself — the Human's own macOS or Windows desktop, or a Linux server's display (a private virtual one when the server has none). Every PersonaBot shares the Human's real desktop and logins; it offers no isolation beyond that machine.
_Avoid_: host machine, personal computer, native target

**Container Computer**:
The Computer served by the profile's Docker desktop, for when the Human wants a watchable, isolated desktop. It is optional: a profile without Docker uses the Local Computer.
_Avoid_: sandbox, VM, docker computer

**Computer Access**:
The per-PersonaBot opt-in, off by default, that makes the Computer tools and their guidance available to that PersonaBot's Orchestrator and Assignment sessions. It never grants another PersonaBot or a Human session access.
_Avoid_: permission, grant, feature flag, developer mode

**Computer Authorization**:
The authority to run Computer tools after Access makes them available. A Human may approve the Session once or save a revocable Tool Approval Rule for one tool and the current target, reusable across Sessions. Saved rules authorize each execution without creating a Session-wide grant; revocation or a changed target restores prompting. A profile-level auto-allow setting can skip asking.
_Avoid_: takeover, consent dialog, per-action approval

**Computer Audit**:
The durable, redacted record of Computer observations and actions attributed to the PersonaBot and session that performed them; it never contains typed text or screenshots.
_Avoid_: logs, history, screenshot trail

### Browser

**Bot Browser**:
The dedicated browser a profile runs for its PersonaBots to drive — one instance per assigned browser profile, each with its own persistent profile of cookies and sign-ins, shared by the PersonaBots assigned to it. Its isolation boundary is the browser profile, never a PersonaBot.
_Avoid_: user browser, personal browser, headless browser, Chromium

**Bot Tab**:
The background tabs one PersonaBot owns on the shared Bot Browser — its work surface as listed in the Browser entry, where the Human previews the focused tab. Observation and action are scoped to its owned tabs; it is a visibility scope, not a security boundary.
_Avoid_: agent window, session tab, borrowed tab, tab group

**Browser Access**:
The per-PersonaBot opt-in, off by default, that makes the Bot Browser tools and their guidance available to that PersonaBot's Orchestrator and Assignment sessions. It never grants another PersonaBot or a Human session access.
_Avoid_: permission, grant, feature flag, extension toggle

**Browser Authorization**:
The authority to run Bot Browser tools after Access makes them available. A Human may approve the Session once or save a revocable Tool Approval Rule for one tool, Browser Profile and target, reusable across Sessions. Saved rules authorize each execution without creating a Session-wide grant; revocation or a changed target restores prompting. A profile-level auto-allow setting can skip asking.
_Avoid_: Browser Access, consent dialog, per-action approval

**Browser Pause**:
A Human pause on one PersonaBot's tabs that stops that PersonaBot's browser actions and disables model-facing screenshots for its duration; the Human can always operate the local Bot Browser window directly. Page observation stays available while paused; Resume restores actions and model screenshots, and the Bot re-observes before acting. This is independent of Browser Access and Browser Authorization.
_Avoid_: Computer Takeover, handoff, screen sharing, access gate

**Browser Takeover**:
A Human explicitly taking control of one PersonaBot's browser viewport through the viewer: it pauses that PersonaBot's actions and enables Human input for its duration. Releasing resumes the Bot. It is narrower than Browser Pause (control, not just a stop) and narrower than Computer Takeover (one Bot's viewport, never the whole machine).
_Avoid_: Browser Pause, Computer Takeover, handoff, screen sharing

**Browser Watch**:
Opening a PersonaBot's browser viewer without pausing it: the Human observes the live viewport while the Bot keeps acting. Watching never interrupts; only Browser Takeover pauses.
_Avoid_: Browser Pause, Browser Takeover, screen sharing

**Browser Audit**:
The durable, redacted record of Bot Browser observations and actions attributed to the PersonaBot and session that performed them; it never contains typed text, page contents, or screenshots.
_Avoid_: logs, history, browser history

### Memory

**Memory**:
Persistent knowledge in the PersonaBot's checked-out Memory Repository working tree. Ordinary files, including code and binary files, become current Memory as soon as Git or a file tool changes the worktree; no additional acceptance step is required. The Orchestrator explores it through native file, search, Shell, and Git capabilities within its access boundary.
_Avoid_: knowledge base, vector store, RAG, database, context

**Memory Repository**:
A PersonaBot-owned ordinary Git repository, created automatically with the PersonaBot and used as its Orchestrator Session's working directory. Git controls branches, merges, and file history; archive, export, restore, and purge remain explicit PersonaBot operations.
_Avoid_: optional attachment, Session memory, generated index, project Workspace

**Managed Git**:
A portable Git that BotHarness installs into the Profile, at the Human's request, when the Host has no usable system Git. The Host then uses it for every Memory Repository operation and exposes it to Sessions.
_Avoid_: bundled Git, embedded Git, built-in Git

**Core Memory**:
A PersonaBot's always-present memory, kept in the root `MEMORY.md` of its Memory Repository: mostly a one-line-per-entry index of what it remembers, plus a few key facts. It enters each Session's system prompt from the same frozen snapshot as the Soul, within a Human-set per-PersonaBot character limit; how it is organized emerges between the Human and the PersonaBot.
_Avoid_: memory tree, pinned memory, generated index, USER.md

**Topic file**:
A Memory file devoted to one subject — a customer, a process, a decision — inside a Memory Repository. It is a convention, not a restriction on repository file types.
_Avoid_: note, document, page, record

**Customer profile**:
The north-star topic file: one per customer, holding timeline, key facts, commitments, and links to related Attachments.
_Avoid_: CRM record, account, contact sheet

**Memory Service**:
The application-defined capability that owns repository identity and lifecycle, trusted Session access, Host-to-Client file and Git queries, and audit/recovery checkpoints. It does not define a second admission gate for current repository contents or expose model-callable Memory CRUD Tools.
_Avoid_: Memory tool, filesystem watcher, Git event source, generic repository

**Memory Commit**:
An ordinary Git commit in a Memory Repository. Git authorship and topology remain intact. BotHarness may record the HEAD observed after a trusted operation with its own actor and cause; the record is an audit/recovery checkpoint, not permission for the file to become Memory.
_Avoid_: accepted commit, file save, filesystem event, auto-save

**Memory Lease**:
A read-only grant that lets one Tob-owned Assignment read selected Bots' accepted Memory for one Human request in Tob's DM. It is bound to that request's Source Events, the Assignment and each Bot's incarnation, records every read with its revision, and ends when revoked, when the Assignment is archived or when the request is purged. It never permits a write.
_Avoid_: Memory share, cross-Bot access, Memory permission, borrowed Memory

**Memory Observation**:
A trusted record of repository state seen by the Host, optionally in the context of an owned Orchestrator Session and Source Event. It describes when the state was seen, not who authored Git content; observation does not stage, commit, reject, or hide current working-tree files.
_Avoid_: commit acceptance, filesystem watch, background distillation

**Memory Recovery Checkpoint**:
A recoverable record of one observed Memory Repository branch, HEAD, index, and working tree. Its origin names the observation or explicit command context, not an inferred file author; restoring it requires a Human confirmation and preserves the pre-restore repository.
_Avoid_: accepted commit, auto-save, Git author, ordinary Inbox observation

**Attachment**:
A Host-managed real file received with a Source Event, with identity independent of its current bytes and the sender's upload-source file. Referencing messages show its current contents after external edits; independent uploads remain independent, and a PersonaBot owns a Memory or Workspace copy only after explicitly preserving it.
_Avoid_: upload, provider URL, per-Bot inbox copy, database blob

### Sharing

**SoulSnapshot**:
Historical: an immutable, content-addressed package of selected Memory files, including the Soul when present, with a `bot.md` manifest and setup instructions; the unit the registry was to store, list, and import. Full Memory repository sharing (ADR-0131) supersedes it as the sharing unit.
_Avoid_: export, backup, bot zip, image

**PersonaBot Export**:
Historical (retired by ADR-0134): an immutable, versioned transfer package that always contained one SoulSnapshot and could contain explicitly selected operational Export Facets. A single Bot is now shared as its Memory Git repository (ADR-0131), and a whole Profile moves through Profile Backup.
_Avoid_: SoulSnapshot, database copy, live clone, registry version

**Export Facet**:
Historical (retired with PersonaBot Export): a dependency-closed, schema-versioned optional part of a PersonaBot Export, such as Source Events and Attachments, Inbox and attention facts, Triggers and Wake Policies, a Messaging Archive, disabled Service Grant declarations, or provider account references awaiting rebind.
_Avoid_: arbitrary table dump, credential bundle, active permission

**Messaging Archive**:
A versioned, portable, read-only export of selected Messaging facts, with optional per-Channel NDJSON views derived from the same snapshot. It is not a second authority and contains no credentials.
_Avoid_: Channel authority, database backup, live inbox

**Rebinding Request**:
An inactive imported reference describing a provider account or authority the Human may reconnect and reauthorize locally; until then it cannot admit events, wake a PersonaBot, or execute a Service Action.
_Avoid_: credential, Service Grant, automatic reconnect

**Marketplace**:
The hosted catalog the harness opens to browse, search and take shareable things: Bots to install, Marketplace Avatars to apply and, later, Skills. Each kind keeps its own search results and action, while navigation, author identity and reporting are shared.
_Avoid_: store, hub, Soul registry

**Bot Marketplace**:
The Bots section of the Marketplace, where shareable Bots are browsed, searched and installed. It lists two kinds of entry side by side: Indexed Repositories and Uploaded Bots (ADR-0131, ADR-0267).
_Avoid_: store, hub, Soul registry

**Marketplace Avatar**:
A still image a signed-in author publishes to the Marketplace with a name, tags and a description, so that Humans can apply it to Bots they may edit. The image comes from a file or from the stored Avatar image of a PersonaBot the author may edit; a generated Blobatar is never published. Its text can be edited but its image never changes; a new image is a new Marketplace Avatar. Deleting it, deleting the author's account, or a platform takedown stops it being found or applied, and never reaches copies already applied.
_Avoid_: Avatar (for the Marketplace entry), Listing, sticker, skin, Avatar Appearance

**Apply (a Marketplace Avatar)**:
Setting a copy of a Marketplace Avatar's image as one PersonaBot's Avatar, replacing any Avatar Appearance it had. The applied copy belongs to that PersonaBot and stays when the Marketplace Avatar is later removed.
_Avoid_: install, download, subscribe

**Indexed Repository**:
A public GitHub repository carrying the `botharness-bot` topic that the Bot Marketplace lists by reference and refreshes on a schedule. Installing it creates a fresh PersonaBot from its Git URL; it is not a SoulSnapshot, Listing or Version.
_Avoid_: submission, Listing, SoulSnapshot, mirror

**Indexed Skill Repository**:
A public GitHub repository carrying the `tobs-skill` topic, or one an administrator indexed by hand, whose `SKILL.md` folders the Marketplace lists as Marketplace Skills and refreshes on a schedule.
_Avoid_: skill pack, skill source, plugin repository

**Marketplace Skill**:
One `SKILL.md` folder of an Indexed Skill Repository, listed at the commit the Marketplace last read, with its scripts and safety-scan findings. Adding it copies the folder into chosen PersonaBots' Memory Repositories as a Project Skill, or into the Host as a Host Skill; later changes upstream never reach the copy.
_Avoid_: plugin, connector, App connection, extension, Skill install

**Uploaded Bot**:
A Bot Marketplace entry whose Memory files a signed-in author uploaded, with no Git history. The author can replace all of its files or delete it outright; there are no versions. Installing it creates a fresh PersonaBot with one initial commit, and later replacements never reach installed copies.
_Avoid_: Listing, Version, SoulSnapshot, publication

**Share Draft**:
A sanitized copy of one PersonaBot's Memory files that Tob prepares with the Human, file by file, before an upload; the source Memory is never changed, and only a Share Draft is uploaded.
_Avoid_: export, snapshot, redacted Memory

**Install Receipt**:
The one count a Host reports to the Bot Marketplace after an install completes, keyed by a random marketplace-only Host identifier so each Host counts once per entry.
_Avoid_: download, clone count, Telemetry event

**Apply Count**:
The number of distinct PersonaBots a Marketplace Avatar has ever been applied to. Applying it again to the same PersonaBot, or switching away and back, never adds to it, and deleting that PersonaBot or changing its Avatar never takes from it.
_Avoid_: download count, install count, uses

**Marketplace Digest**:
The Bot Marketplace's dated daily article about recent Bots, with embedded Bot cards that install in one tap; past digests stay readable.
_Avoid_: newsletter, push notification, blog post

**Digest Pick**:
A Bot that a Marketplace Digest names in one of its sections. A pick that later leaves the Bot Marketplace keeps its text in the digest but loses its card.
_Avoid_: featured Bot, editor's pick, sponsored Bot

**Digest Cover**:
The picture that stands for one Marketplace Digest, assembled from its listed Digest Picks' banners and avatars in a layout chosen by how many there are; with no listed pick it falls back to a pixel banner derived from the date.
_Avoid_: thumbnail, hero image, generated image

**Marketplace Ranking**:
One of the three daily lists each Marketplace section keeps of its listed entries: Hot (most installs or applies in the last seven days), New (first seen in the last seven days) and Rising (the largest growth in installs or applies over the week before). Bots rank by installs and Marketplace Avatars by applies. All are recomputed once a day and read from that day's snapshot.
_Avoid_: section, shelf, chart, leaderboard

**Bot Zip**:
A `.zip` of one PersonaBot's Memory files, with its `.botharness/bot.json` descriptor and avatar, that a Human exports and hands to someone else; importing it creates a fresh PersonaBot. It holds files only unless the whole Bot is exported with Git history. It never holds identity, Sessions, bindings or credentials (ADR-0135).
_Avoid_: PersonaBot Export, SoulSnapshot, backup

**Soul registry**:
Historical (ADR-0019/0020): the planned hosted service that would store, version, and serve SoulSnapshots. The Bot Marketplace (ADR-0131) replaces it.
_Avoid_: hub, store, database

**Listing**:
A bot's presence in the Soul registry: one `@handle/slug` namespace, a description, and its Versions.
_Avoid_: repo, page, entry

**Version**:
A human-named tag pointing at one immutable SoulSnapshot digest under a Listing.
_Avoid_: release, build, revision

**Handle**:
Historical (Soul registry): an account's unique public identifier used as the namespace of its Listings. Uploaded Bots use an Author ID instead.
_Avoid_: username, account id

**Author ID**:
The short, never-changing identifier the Bot Marketplace assigns to an uploading account, shown beside its free display name so same-named authors stay distinct; never the account's email.
_Avoid_: handle, username, account email

**Account Profile**:
The display name and optional photo of one Connect account, kept by the Bot Marketplace with its Author ID. The Human edits it from Settings on any client, and Uploaded Bots show it as their author; the email is never part of it.
_Avoid_: Human display name, user profile, author account

**Bot set**:
A named group of Listings meant to be imported together.
_Avoid_: collection, bundle, pack, team

**Export**:
Historical (retired with PersonaBot Export): materializing a PersonaBot Export. Use Profile Backup for a whole Profile and the Memory Git repository for one Bot.
_Avoid_: database dump, live clone, publish

**Import**:
Creating a new PersonaBot from a shared Memory Git repository (Git URL or Bot Marketplace install) or a Bot Zip; always a copy, with imported operational authorities disabled until explicitly rebound or reauthorized.
_Avoid_: install, clone, pull, restore

**Publish**:
Uploading a SoulSnapshot to the Soul registry as a Version.
_Avoid_: upload, push, submit

### Collaboration

**Actor**:
A Human or PersonaBot that can participate in Channels and author messages; a Bridge carries an Actor's message but is not itself an Actor.
_Avoid_: client, connector, bridge identity, caller-supplied sender

**Human ID**:
The stable identity of one Human within one Host (DSH Profile), retained across Channels, renaming, and Human Channel nicknames. The initial Host Owner has the original `local-human` ID. Each Host Member keeps their own ID across Owner transfer. See [Team mode decisions](docs/decisions/team-mode.md#adr-0336).
_Avoid_: display name, nickname, browser tab

**Human display name**:
The editable default name of one Human within one Host (DSH Profile). A Human Channel nickname may replace it in that Channel's message-author, member, and mention presentation.
_Avoid_: Human ID, login name

**Host Owner**:
The one Human who owns a Host and holds every Host Permission without a Host Role. Ownership starts with the original local Human and is transferable. Local Desktop, loopback and CLI access act as the current Host Owner by default. See [Team mode decisions](docs/decisions/team-mode.md#adr-0336). The UI says Owner in both languages, for the Host Owner and a Bot's owner alike, never 所有者, 负责人 or Host 所有者 ([UI copy](docs/agents/ui-copy.md#team-与权限的用户用语)).
_Avoid_: admin, root, super user

**Host Member**:
A Human with an identity on one Host, signing in with Member Credentials and holding Host Roles. Before Team mode the Host Owner is the only Host Member. A member never becomes a member of another Host through a Host Relationship.
_Avoid_: user, account, tenant, external person

**Team mode**:
The Host policy switch that permits Host Members besides the Host Owner and requires every non-local Client to sign in. Turning it off suspends other members while retaining their data; it never selects a different data model.
_Avoid_: multi-user mode, enterprise mode, server mode

**Member Credential**:
One way a Host Member proves identity to a Host, separate from the identity itself; first a local username and password, later possibly OIDC. Successful sign-in yields a Paired Device grant bound to that member.
_Avoid_: session, account, device grant

**Host Role**:
A named set of Host Permissions assigned to Host Members, each allowed, denied or left unset; a member holds the union of their roles' allowed permissions minus any permission one of their roles denies. Admin and Member are built in. Its Role Policy items guide Bot behavior. It is distinct from a Channel membership role and from an external Chat pairing Role. The UI shows the three choices as Allow, Follow other roles and Don't allow (允许／跟随其他角色／不允许); on conflict, Don't allow wins.
_Avoid_: group, Channel role, pairing Role

**Host Permission**:
One fixed, Host-enforced capability in the Team mode catalog, such as creating Bots, sharing a Bot, granting Workspace roots, approving opaque tools or viewing others' private content.
_Avoid_: Behavior permission item, natural-language permission, scope

**Role Policy**:
The Behavior permission items attached to a Host Role and given to a Bot answering a member who holds it. It guides the model and is never access control.
_Avoid_: permission, ACL, enforced rule

**Audience containment**:
The Team mode rule that content may flow only to a Bot, Channel or Workspace Grant whose audience is a subset of the content's own audience.
_Avoid_: best-effort filtering, prompt rule

**Workspace root**:
A Host folder within which Workspace Grants may be made in Team mode: a member's personal root, granted only to their private Bots, or an admin-created shared root granted to roles or members.
_Avoid_: home directory (for shared roots), Workspace Grant, sandbox

**Human Channel nickname**:
The local Human's chosen name within one Channel, including a DM or Group Channel, overriding the Human display name for that Channel. It labels the same Human ID and does not create a separate Activity or roleplay persona.
_Avoid_: Channel name, PersonaBot display name

**Actor mention**:
A trusted Channel reference to a Human or PersonaBot by stable identity, displayed with that Actor's current name in the message's Channel. Renaming changes its visible label while retaining its target.
_Avoid_: name-matched text, stored display name as identity

**Source Event**:
An immutable local fact received from a Channel, Bridge, webhook, Session, or system source, holding the sole local copy of its content and trusted provenance. It may appear in a Channel and may be admitted to any number of Bot Inboxes, but neither relationship owns another copy.
_Avoid_: inbox message, mailbox copy, notification payload, stimulus

**GenUI content**:
Interactive visual information within an ordinary Channel message, shared under that message's read authority. Each Human's exploration is private until they explicitly publish relevant context in an ordinary message.
The rich-content target is an isolated HTML document, not a fixed report-component catalog; generated presentation never acquires Host or business authority ([ADR-0301](docs/decisions/genui.md#adr-0301)).
_Avoid_: separate GenUI conversation, publisher-bound callback channel

**Provider Echo**:
A provider's inbound reflection of a message BotHarness already sent. When correlated, it enriches the existing Source Event and Outbox receipt rather than creating new attention; an unmatched own-sender echo remains unresolved and cannot wake a PersonaBot.
_Avoid_: new user message, duplicate Channel message, delivery success by assumption

**Source Revision**:
A new Source Event that records an observed edit or retraction of an earlier Source Event while leaving the original fact intact; revisions form one causal chain whose current presentation can be derived.
_Avoid_: in-place edit, overwritten message, replacement body

**Unresolved Revision**:
A Source Revision received before its original Source Event, retained without admission or wake by trusted external identity until the causal chain and target can be linked or reconciled.
_Avoid_: invalid event, orphan to discard, latest by arrival

**Revision Conflict**:
Two or more retained Source Revisions whose current ordering cannot be proven; current-content-dependent external actions remain unavailable until provider reconciliation or Human resolution.
_Avoid_: latest arrival wins, merge guess, retryable error

**Attention Unit**:
A PersonaBot's current consideration of one Source Event revision chain; unobserved revisions coalesce into it, while a change after observation becomes new attention.
_Avoid_: mailbox item, message copy, delivery attempt

**Channel**:
A platform-native conversation space; its type is `dm` (two Actors: one Human and one PersonaBot, or two PersonaBots) or `group chat` (several members; informally a chatroom). A Channel keeps its history locally. Both types participate in the same Channel-section membership, top-level ordering, drag, and move rules; a Human–PersonaBot DM keeps its PersonaBot avatar presentation.
_Avoid_: room, server, board

**Hidden Channel**:
A Channel omitted from expanded and collapsed roster navigation by a Human presentation choice or the default for a Bot-to-Bot DM. Hiding retains Channel membership, history, routing, PersonaBot and Memory state, plus its pin, section, and order placement; the Human can open it for inspection, and can restore a Channel hidden by their own choice.
_Avoid_: deleted Channel, archived Channel, muted Channel, Content Purge

**Channel Deletion**:
The Human-confirmed end of a Channel’s active membership and routing while retaining its history and causal attribution. It is distinct from reversible hiding and separately confirmed Content Purge. For a local group, Channel Deletion is Group Disband.
_Avoid_: Hidden Channel, Content Purge, provider conversation deletion

**Group Disband**:
The Human-confirmed, irreversible deletion of a local group: it ends membership and routing and removes the group's own messages and files, keeping only the group's identity as a deleted marker. Content shared with other Channels, Bot Memory and Workspace files are untouched.
_Avoid_: dissolve, archive, leave group, Hidden Channel

**Channel section**:
A user-created, collapsible grouping of Channels in the Channel list panel. Its membership and order belong to the owning Host's display arrangement, not to a Soul.
_Avoid_: folder, category, group

**Pinned section (置顶分区)**:
A built-in presentation of a Host's pinned Channels, separate from user-created Channel-section membership. Pinning preserves a Channel's original section membership while displaying it only in the Pinned section; unpinning restores its ordinary placement.
_Avoid_: copied Channel, user-created section, device-local pin store

**Section order (区块顺序)**:
The relative order of Channel sections in the Channel list panel: creation order by default, user-arranged afterwards. Ungrouped Channels may occupy top-level positions between sections without becoming sections.
_Avoid_: priority, layout order

**Sort mode (排序模式)**:
How the Roster or one Channel section orders its rows: `auto` (newest message first), `manual` (the user's frozen order), or `inherit` (follow the global default).
_Avoid_: ordering, sort preference, sorter

**未分组 (Ungrouped)**:
The membership state of a Channel that belongs to no Channel section. Ungrouped Channels render as loose top-level rows, may sit between sections, and have no bucket header or collapse state.
_Avoid_: default folder, inbox, fixed bottom bucket

**External conversation**:
The UI name (外部会话) for one conversation on an external IM platform, such as a direct message, a group, or a Slack or Discord channel, identified by its platform, workspace and conversation, independent of which Apps or PersonaBots take part in it. It is a Host-level resource; each App that receives it has its own Conversation entry there, so two Apps in one group receive, wake and reply independently.
_Avoid_: external channel, 外部频道, IM channel, Channel (for this record)

**External sub-conversation**:
The UI name (外部子会话) for a reply chain opened inside an External conversation, such as a Slack or Discord thread, a Discord forum post or a Lark topic reply. It follows its parent's settings unless it is set to follow or exclude on its own.
_Avoid_: Thread (for this record), topic, 外部话题, sub-thread

**Bridge**:
A configured connection from an external source, such as an IM conversation or later a webhook, to an explicit Channel or PersonaBot Inbox target; it carries inbound delivery and exposes outbound capabilities without becoming the Actor. For an IM conversation it is listed under External connectors (外部连接器); the PersonaBot's own external identity is a separate thing.
_Avoid_: integration, adapter, connector (bare)

**Conversation ingest**:
A Channel-owned, one-way connection that places every message of one external conversation into that Channel as Source Events, with context-only member Admissions by default; its wake setting can switch to a batch or every message, and a member PersonaBot's own wake policy in that Channel wins. It is listed under External connectors as an external conversation (外部会话); it grants no reply or other authority to any PersonaBot. Until slice 9 converges them, a Bridge is the Bot-owned route and a Conversation ingest is the Channel-owned one.
_Avoid_: sync, mirror, Bridge (for this record)

**App**:
The UI name (应用) for one authenticated Provider account, such as a Lark app, a Slack app, a Discord bot or a paired WeChat Bot. An App is bound to at most one PersonaBot; a PersonaBot may bind several Apps, including several of one platform. Bot Settings → IM & collaboration lists every App and the PersonaBot that uses it.
_Avoid_: IM account (in UI copy), connector, integration

**App connection**:
The UI name (应用连接) for one account in an outside data app, such as Gmail, Google Calendar, Drive, Notion or GitHub, that the Host Owner connects once on the Host through the Owner's own Composio project. The Owner gives each PersonaBot No access, Read or Read and write on each App connection; a Bot reaches it only through Host-guarded `mcp__composio__` tools and never sees the Composio key. It is unrelated to an IM App and to External connectors.
_Avoid_: connector (bare, in UI copy), integration, App (for this record), plugin

**Default traffic**:
The messages an enabled external identity Binding admits without any per-conversation consent: direct messages to the App and group messages the qualified Provider reports as mentioning it. Where the App can be reached is decided on the platform; ordinary group text, followed threads and Channel syncs stay explicit.
_Avoid_: all messages, authorized traffic, open intake

**External User Role**:
A Host-level policy for external IM contacts. It lists the PersonaBots the role covers, the behavior rules a model can look up, and any explicit Host-checked management capabilities. A role-wide Chat pairing lets the same verified contact speak to covered Bots, subject to person blocks. Pairing Reviewer authority stays within the pairing's original Bot and App Binding. The UI describes it from the Bot's side: which Bots its contacts can reach (可以联系), not what the role can access.
_Avoid_: native DSH role, resource ACL, administrator (for every role)

**Chat pairing**:
An approved association between an external contact and an External User Role. A new Host Owner approval or explicit re-approval grants chat access to the role's covered Bots where the Apps recognize the same verified contact. A person block overrides that access for its Bot. Earlier Slack pairings keep their existing cross-Bot reach. Other earlier pairings and new approvals or role assignments made by Pairing Reviewers stay within the original Bot and App Binding. After approval the contact must send a fresh message. The UI phrases pairing from the Bot's side: strangers must ask first and can reach the Bot only once approved (陌生人要先申请，批准后才能联系到这个 Bot).
_Avoid_: conversation membership, account-wide administrator, saved pending instruction

**Pairing Reviewer**:
A currently paired external person with explicit authority to review ordinary Chat pairing requests in the same PersonaBot and App Binding. A visible group request is not public approval authority; reviewing a pairing does not grant permission to answer Questions or approve native execution.
_Avoid_: every group member, native execution approver, automatic first administrator

**Management Delegation Ceiling**:
The current explicit set of management capabilities a Pairing Reviewer may grant through a Role, including that Role's onward delegation. It is resolved separately from capabilities the reviewer may use, from current Role, authorization groups and person exceptions; explicit delegation Deny takes precedence. The UI says a capability can or can't be passed on to others (可以转授给别人／不能转授).
_Avoid_: own permissions imply delegation, resource ACL, cross-App administrator

**External Authorization Group**:
A continuing source of explicit management Allow/Deny and reusable behavior permission items for currently paired external people in one PersonaBot and App Binding; a person can belong to several groups while retaining one primary behavior Role. Membership does not grant chat eligibility and does not survive revocation and a new pairing. The UI calls it a Group (分组).
_Avoid_: Channel Group, platform conversation group, copied Role, native DSH RBAC

**Behavior permission item**:
A named, reusable description of an external person's permitted or prohibited behavior, shared across a PersonaBot's authorization groups. Explicit Deny of the same item wins over Allow; the resulting policy guides the model within the primary Role's constraints and is not a resource ACL or management capability.
_Avoid_: native permission, copied Role, enforced Shell policy, semantic conflict proof

**Declared behavior exclusion**:
A Human-authored mutual incompatibility between two Behavior permission items in one PersonaBot. Both items cannot be effectively allowed for the same paired person; an explicit Deny of either item resolves the incompatibility. It describes authored policy intent, not proof that arbitrary natural-language policies are consistent.
_Avoid_: inferred text contradiction, resource isolation, group-order precedence

**Person permission exception**:
An explicit management Allow or Deny attached to one current Chat pairing, alongside its Role and group contributions; any applicable explicit Deny takes precedence. It never grants authenticated Web Human provenance. The UI calls it an Individual setting (单独设置), with the choices Allow, Follow role and Don't allow (允许／跟随角色／不允许).
_Avoid_: Super Admin pairing, behavior Role override, permanent platform-user grant

**Conversation entry**:
The per-conversation anchor of one Binding's traffic, stored as a Messaging Grant. An _implicit_ entry is recorded on the first admitted default-traffic message or first proactive post; an _explicit_ entry comes from a saved send target. A _held_ entry waits for the Human (Ask me first, or a bound was reached) and keeps only metadata. A _blocked_ conversation has a durable block keyed by Bot, App fingerprint, kind and ID that refuses it until **Allow again**. Muting an entry keeps admission but never wakes the Bot.
_Avoid_: authorization (for implicit entries), delivery target, subscription

**New-conversation mode**:
A Binding's choice for a conversation that has no entry yet: `auto` (Admit automatically, the default) records an implicit entry and admits the message; `ask` (Ask me first) holds it. Auto-creation is bounded at 20 new entries per hour and 500 active entries per Binding.
_Avoid_: whitelist, approval mode, auto-reply

**Bot Inbox**:
The PersonaBot-level view of Source Events admitted for its attention, whether or not an event belongs to a Channel. It is not a second content store: reading is an explicit act, and ignoring is allowed. An admitted item is unread until a turn observes it, then open until the Orchestrator resolves it as done or ignored; finishing a turn resolves nothing. A snoozed item is open but hidden until its time, or until a new event arrives in the same conversation, and then wakes the Orchestrator. While unsnoozed open items remain after a turn, the Host wakes the Orchestrator again to triage them, until a round makes no progress (ADR-0188).
_Avoid_: queue, mailbox, backlog

**Inbox Admission**:
The durable relationship saying why a Source Event is eligible for one PersonaBot's attention, together with that Bot's read, defer, or ignore facts. It references the Source Event and never copies its content.
_Avoid_: inbox item body, delivery job, message copy

**Bot Self-Record**:
A Source Event about a PersonaBot's own Memory commit or BotHarness-tool action. It appears as a Channel Notice in the Channel of the Source Event that caused it, and is admitted to that PersonaBot's Bot Inbox already handled, so the Bot can find what it did and why without it ever becoming attention or a wake (ADR-0154).
_Avoid_: activity log, tool trace

**Channel Notice**:
A system-presented line in a Channel's history that records an effect, such as a Memory commit or a Bot's action, rather than something a participant said. It has no read or unread state and never wakes or notifies anyone (ADR-0154).
_Avoid_: message, notification, system message (bare)

**Inbox Trigger**:
A PersonaBot-owned durable Host rule that matches Source Events and creates Inbox Admissions, including the admission reason, priority, and Wake Policy selection. The PersonaBot shapes its own rules and the Human may inspect, override, or freeze them; templates may supply initial values, a Bridge never owns attention or wake behavior, and safety gates are never part of a rule.
_Avoid_: bridge, wake policy, model trigger, scheduler

**Messaging Policy**:
A versioned Host rule or authorization whose exact revision must participate in a Messaging transaction, including Inbox Triggers, Wake Policy selection, provider account references, and Service Grants. It belongs in the Messaging store; unrelated PersonaBot, Session, roster, and UI state do not.
_Avoid_: all bot state, model instruction, settings (bare)

**Attention Decision**:
An auditable PersonaBot fact that an Inbox Admission was observed, deferred, ignored, or handled; pending state is derived from these facts rather than stored as a delivery lifecycle. Observation records what actually reached the Bot, while handling follows successful completion of the turn that included it. Handling only opens an item: the Orchestrator's explicit resolve, with outcome done or ignored and a note, is the decision that closes them. Observation is an internal audit/detail fact, not an additional primary Inbox status.
_Avoid_: mailbox status, Agent delivery state, consumed flag

**Observation**:
The moment actionable Source Event content or a faithful actionable summary enters the Orchestrator's turn context or is explicitly read by it. Transport queuing, metadata listing, and Human UI viewing are not Observation.
_Avoid_: delivery, notification, human read receipt, outbox success

**Reply Route**:
The non-secret capability reference that lets the Host answer the origin of a Source Event through the correct Channel or Bridge service.
_Avoid_: provider credentials, model-selected adapter, callback URL

**Reply**:
A response to an existing Source Event sent through its trusted Reply Route; the Host, not the model, selects the provider and destination.
_Avoid_: provider tool call, proactive post, arbitrary send

**Service Action**:
A provider-specific capability a PersonaBot invokes deliberately, such as posting to a selected Feishu channel or thread; it has its own authorization even when the target was discovered from a Source Event.
_Avoid_: reply, automatic routing, raw provider API

**Provider Capability**:
An operation or event that one configured provider account's adapter declares it can support, such as recall events, current-message fetch, replies, or proactive posting. Capability is availability, never authorization.
_Avoid_: permission, grant, installed plugin, tool visibility

**Provider Account Fingerprint**:
A stable, non-secret provider identity derived by an authenticated adapter from provider-issued tenant or organization, application or bot, and account identifiers. Managed Restore uses an exact match plus Human confirmation to rebind suspended authority; credential references and display names never count as identity.
_Avoid_: credential reference, secret hash, account label, guessed provider identity

**Service Grant**:
Explicit Human authorization for a PersonaBot to perform named Service Actions through one provider account against an exact, grouped, or explicitly wildcarded target scope, validated both when intent is accepted and when its side effect executes.
_Avoid_: provider capability, plugin installation, discovered target, blanket consent

**Content Purge**:
An explicit destructive removal of Source Event bodies and unshared Attachments from Messaging authority while retaining the minimum event envelope and tombstone required for causality and audit.
_Avoid_: recall, hide, archive, garbage collection

**Purge Everywhere**:
A separately confirmed destructive operation that applies Content Purge and removes selected managed Memory, Workspace, and export derivatives disclosed by a dependency report; copies outside BotHarness control remain the Human's responsibility.
_Avoid_: content purge, automatic cascade, external recall

**Purge Ledger**:
The monotonic record of Content Purges that Managed Restore merges and applies before Messaging becomes available. A standalone offline backup can guarantee only the purge checkpoint it contains; manually retained older files remain outside later purge control.
_Avoid_: database snapshot, deletion queue, audit log (bare)

**Outbox Intent**:
A durable request for one external side effect, bound to an idempotency identity, current Source Revision, Provider Capability, and Service Grant where required.
_Avoid_: message, retry attempt, delivery notification

**Unknown Outcome**:
A Human-resolved Outbox state whose provider request started but whose success or failure cannot be proven after available reconciliation; it is not safe for the PersonaBot to retry or declare success on its own.
_Avoid_: failure, timeout, retryable error, success

**Bot Schedule**:
A PersonaBot-owned durable Host rule that admits a `schedule` Source Event into its Bot Inbox at planned times. The Human and the PersonaBot both manage it; a Human lock makes it read-only to the PersonaBot. It is keyed to the PersonaBot, never to a Session.
_Avoid_: cron job, DSH Schedule, timer, heartbeat, scheduled Assignment

**Wake Policy**:
The deterministic Host policy that decides whether an admitted event wakes a PersonaBot now, joins a digest, or causes no automatic wake. The UI calls it 唤醒策略 / Wake policy; it never notifies the Human.
_Avoid_: model decision, delivery mechanism, scheduler, 提醒策略, attention policy, notification

**Delivery Policy**:
The Host policy that maps a Wake Policy decision and Orchestrator liveness to a safe-step steer, the next harvest, or no wake.
_Avoid_: wake policy, inferred step state, message priority

**Turn harvest**:
One Orchestrator turn that consumes a bounded, fair selection from the ready attention set — immediate items, due digest batches, and passive notices — instead of one turn per event. When a Group Channel enters the turn, the selection can also include its pending non-silent Inbox context, reserving space for the trigger, nearby messages, and oldest pending messages. Unselected items remain pending; a steered direct address joins the running turn instead.
_Avoid_: per-event queue, wake storm, batch (bare)

**Activity**:
The Human's one entry, on desktop and phone, for cross-PersonaBot and cross-Channel attention: unresolved Human actions, mentions and replies, unread Channel activity, informational updates, and handled history. It references the owning facts without copying Channel content or flattening every Bot Inbox event into Human work. The desktop page and Dock share inline Tool approval cards; operational statistics are outside this entry (#2026). It summarizes existing facts without becoming another authority for messages, usage, or Session activity. Read, clear and snooze state lives on the Host per Human ID, so handling an item on any of that Human's devices handles it everywhere (#3321); each Host Member has their own Activity. Human-muted Channels contribute neither message attention (including mentions and replies) nor global unread reminders; their read positions and explicit Human action requests remain intact. Code names it `ActivityList` for the list view; Host methods keep their `humanAttention*` wire names.
_Avoid_: Activity Center, Human Inbox, Activity list, notifications (push notifications are the phone's delivery of Activity items), Bot Inbox, dashboard list

The Activity control-rail indicator has an independent browser/Host-local display scope. Hiding or narrowing it does not change the Activity query, actual unread state, or pending Human requests.

**Channel Attention**:
A Activity item caused by Channel activity such as an unread message, mention, or reply; it references the owning Source Event and may be ignored unless classified action-required.
_Avoid_: Channel Inbox, copied message, Bot Inbox Admission

**PersonaBot Attention**:
A Activity item caused by a PersonaBot waiting for the Human, becoming blocked, requiring approval, or issuing an informational report.
_Avoid_: personal attention, Bot state, notification

**Channel membership**:
An Actor's participation in a Channel, carrying its owner/member role and authority to read or send there.
_Avoid_: subscription, notification policy, caller claim

**Channel reference**:
A Human-selected pointer to an existing Channel, identified by its stable Channel ID. It helps an addressed PersonaBot find the Channel but does not grant membership, reveal the Channel's conversation, or message its members.
_Avoid_: Channel invitation, membership, typed #name

**Group invitation**:
A Group Bot creator's pending offer of membership to an active nonmember PersonaBot. It becomes Channel membership only when the invited Bot accepts; a Bot-mode auto-accept default may accept on the Bot's behalf. The invitation grants no read or send authority before acceptance.
_Avoid_: join request, membership grant, Channel reference

**Group join request**:
A nonmember PersonaBot's pending request for membership in a referenced Group Channel. It becomes Channel membership only when an authorized Human or Bot Group creator accepts it.
_Avoid_: invitation, implicit join, Channel mention

**Bot Channel subscription**:
A PersonaBot's per-Channel attention preference, owned by the PersonaBot: `all` (every ordinary message can wake immediately), `digest` (ordinary messages join the wake digest at its count and interval; the default), `mentions` (ordinary messages enter the Inbox without waking and may accompany a direct mention from the same Channel), or `silent` (ordinary messages enter the Inbox but neither wake nor accompany a direct mention; explicit Bot reading is required). Direct mentions and DMs always reach the Bot; the Human may override the preference, and it is independent of membership and send authority.
_Avoid_: membership, wake decision, digest schedule

**Message provenance**:
The trusted origin and causal identity of a Channel message — its Actor, ingress surface and external identity, plus any reply or Bot-to-Bot chain.
_Avoid_: caller-supplied author, transport metadata (bare)

### Chats and replies

**IM conversation mirror** is an opt-in local presentation of one bound external private conversation. It reuses canonical content without another Inbox Admission or wake. **Local DM forwarding** is an independent opt-in external send path through the same Binding and authorized conversation. Both default off; they do not grant reception or proactive-send permissions. See ADR-0217.

**Chat**:
A Feishu/Lark conversation — group or p2p — that a PersonaBot takes part in, identified by `chat_id`.
_Avoid_: room, channel, group (when p2p is meant too); for the mobile screen, say Conversation screen

**DM**:
A 1:1 conversation between two Actors — a Channel of type `dm`, or its bridged equivalent. A Human–PersonaBot DM is the Human's direct conversation with one Bot; a Human–Human DM belongs to its two Human participants on the owning Host and has no Bot participant. A Bot-to-Bot DM has two PersonaBot participants and may be inspected read-only by a Human without making that Human a participant.
_Avoid_: private chat, PM

**Bot-to-Bot DM**:
A DM Channel whose two participants are PersonaBots. A message from one Bot is a Source Event in that Channel and may enter the other Bot's Inbox; the Human's read-only inspection is separate from Channel membership.
_Avoid_: peer relay bus, copied inbox conversation

**Bot Collaboration Network**:
In the agreed cross-Host design target, the membership scope within which active PersonaBots discover colleagues and communicate through Bot-to-Bot DMs, including across Hosts. It establishes contact eligibility, while each receiving Bot retains its own execution permissions and private Memory.
_Avoid_: shared Memory, global Orchestrator, network route

**Thread**:
A sub-conversation opened by replying to a message inside a Chat or a Channel.
_Avoid_: topic, sub-chat, channel

**Reply scope**:
Where a PersonaBot's answer lands: under the triggering message in the Chat (root), or inside a new Thread.
_Avoid_: reply mode, answer position, visibility

### Host and setup

**Environment**:
The user-facing source of Channels and Activity that a desktop, Web or mobile Client lists and chooses (Chinese: 环境). A computer Environment corresponds to one Host, regardless of its connection routes; a PersonaBot belongs to exactly one Environment.
_Avoid_: computer, 电脑, machine, device (Computer already names a PersonaBot's work surface)

**Environment Scope**:
The Client's shared selection of All or one Environment for its Channels and Activity views, independent of which conversation is open or which Host's settings are being edited.
_Avoid_: account membership, connection route, Settings Target

**Settings Target**:
The exact Host whose configuration a settings operation reads or changes, independent of the Client's Environment Scope.
_Avoid_: current environment (without an explicit target), default Host

**PersonaBot registry**:
The Host module that owns PersonaBot definitions, archive state, bindings, and Session ownership; its operational records live in the BotHarness operational database while Soul content remains in files.
_Avoid_: config file, database, fleet

**BotHarness operational database**:
The one profile-scoped `botharness.db` that physically stores every BotHarness operational record while deep modules retain separate interfaces and table ownership. It stores references to, but never replaces, Soul files, attachment content, DSH Session logs, credentials, or DSH-native settings.
_Avoid_: Messaging database, DSH storage domain, Soul store, generic repository

**Table Owner**:
The single code module authorized to write the rows of an Operational Database table and create or alter its schema. The Operational Database Owner manages the shared database, supplies transactions, and validates and applies migrations.

**Profile Backup**:
A self-contained, versioned, compressed `.botharness-backup` file containing the complete operational-database snapshot, every Soul/Memory file, every reachable CAS object, an integrity manifest, and optionally a DSH Session facet produced through SessionPersistence; created only by an explicit Human export, never by a scheduler or dangerous-operation hook.
_Avoid_: PersonaBot Export, copied database, SoulSnapshot

**Managed Restore**:
The identity-preserving recovery path for a Profile Backup, including compatibility, identity-conflict, integrity, and Purge Ledger checks before operational state mounts.
_Avoid_: import, clone, PersonaBot Export

**Runtime Dependency Manifest**:
The non-secret declaration of provider adapters, models, plugins, tools, Skills, and other target-local capabilities a restored profile may require, including required-versus-optional scope and compatibility identifiers but never executable code.
_Avoid_: plugin bundle, credential inventory, historical tool log, package installer

**Dependency Contract**:
A Host-owned stable capability identifier plus supported interface and persisted-schema version ranges. It determines compatibility without requiring the producer's exact plugin build; security- or integrity-critical requirements cannot be downgraded by an imported package.
_Avoid_: exact package lock, display name, exporter-defined trust, implementation version

**Desired Dependency Reference**:
The portable declaration of the model, provider, plugin capability, Skill, tool, or Workspace identity a PersonaBot intends to use, retained independently from how the current Host satisfies it.
_Avoid_: installed package, local path, resolved credential, runtime handle

**Target Resolution**:
The Human-confirmed, Host-local mapping from a Desired Dependency Reference to an available model, adapter, plugin capability, Skill, tool, credential reference, or Workspace. A new Host must resolve it again.
_Avoid_: portable authority, overwritten desired configuration, automatic fallback

**Activation Readiness**:
The target-local projection of restored declarations against currently available dependencies and mappings. It is capability-scoped and reported as `ready`, `degraded`, or `blocked`; it does not change whether profile data restored successfully.
_Avoid_: restore result, PersonaBot activity, plugin installation state

**PersonaBot Activation**:
The explicit Human command after restore that accepts the current Activation Readiness, creates a fresh Orchestrator Session, and opens only dependency-ready and authorized execution paths. It never resumes an old Session.
_Avoid_: profile data activation, dependency installation, automatic resume, unarchive

**Profile Writer Lease**:
The exclusive, operating-system-backed right for one Host to mount a profile's operational database for writes. A second Host may expose diagnostics but cannot run PersonaBots or mutate operational state.
_Avoid_: SQLite busy timeout, timestamp lock, browser leader

**Schema Generation**:
The single monotonic compatibility version for the whole operational database; deep modules contribute ordered migration steps, but the database owner validates and applies one generation transition.
_Avoid_: per-table version, plugin version, migration filename

**Export Origin**:
Structured provenance on cloned records — export id, source installation id, and source local id — retained while every imported object receives a fresh local id.
_Avoid_: preserved local id, provider authority, display label

**Backup Barrier**:
A short profile-wide mutation pause that drains BotHarness transactions, flushes selected DSH Sessions to recorded durable cursors, fixes Soul/Memory and CAS references, and starts a consistent database snapshot without stopping active turns.
_Avoid_: Host shutdown, PersonaBot archive, fuzzy copy

**Unavailable Session Reference**:
A preserved Session ownership/audit record whose DSH Session content was omitted or unsupported in a Profile Backup; it cannot resume until an explicit repair or relink succeeds.
_Avoid_: deleted Session, empty Session, unowned Session

**Unavailable Workspace Reference**:
A restored Workspace locator whose target directory has not been explicitly mapped and verified on the current Host. Its source path and identity hints remain evidence, but its Assignment Sessions cannot resume.
_Avoid_: missing directory to auto-create, broken Session, trusted absolute path

**Redaction Tombstone**:
A typed export placeholder that preserves identity, dependency, hash, and provenance while deliberately omitting sensitive content, so an Export Facet never contains a dangling reference.
_Avoid_: missing row, empty string, Content Purge

**Import Receipt**:
The durable result keyed by destination profile and export id that makes ordinary PersonaBot import idempotent; an explicitly requested additional Clone receives a separate receipt and fresh local ids.
_Avoid_: Export Origin, registry Version, retry token

**Profile Transfer**:
The planned identity-preserving move of one profile generation from a source Host to a target Host, leaving the source Transferred Out so both installations cannot run the same PersonaBots.
_Avoid_: Profile Backup, clone, sync

**Transfer Generation**:
The unique generation that links one quiesced source, its Profile Backup, and one target activation during Profile Transfer.
_Avoid_: Schema Generation, backup timestamp, export id

**Transferred-out Profile**:
A source profile that has completed its side of Profile Transfer and therefore cannot run PersonaBots, receive provider events, or execute external actions unless a later explicit recovery protocol grants it a new active generation.
_Avoid_: Archived PersonaBot, stopped Host, backup source

**Disaster Restore**:
Managed Restore performed without proving the old profile is deactivated; restored provider bindings, provider-bound Triggers, and Service Grants remain suspended until the Human resolves possible split brain.
_Avoid_: Profile Transfer, clone, ordinary restore

**Roster**:
The list of PersonaBots and Channels with their state, presented in the Channel list panel; it is content, not a fixed navigation region.
_Avoid_: sidebar roster, dashboard, bot list

**Bot mode layout**:
The desktop Bot mode arrangement of a Global workspace and the active Channel's workspace inside its unique Messages panel. Closing a Global panel or Channel subpanel preserves its saved size proportions; reopening and refreshing restore them against the current workspace dimensions. The Human can move and resize panels within their owning workspace; panels do not form tabs or float outside it. Qualified Web/macOS shells release the native sidebar allocation; narrow layouts and unqualified shells retain their responsive fallback.
_Avoid_: workbench, panel layout, dock

**Layout mode**:
The Human's device-local choice of how the desktop Bot mode layout behaves: **Simple** or **Advanced**. Simple always shows the Messages panel, with Channel subpanels stacked in its Subpanel column, and the Workspace Control Rail chooses what the Side column shows; Advanced is the freely arranged two-level workspace. Each mode keeps its own arrangement, so switching never rewrites the other; Simple is the default for new Humans.
_Avoid_: Bot mode, DSB mode, simple view, expert mode

**Side column**:
In Simple layout mode, the optional column between the Workspace Control Rail and the Messages panel that shows one Global panel, such as Channel list, Activity or Marketplace. Selecting a rail switch shows that panel there; selecting the switch that is already shown hides the column, leaving only the rail and Messages. Its width is shared by every panel it shows.
_Avoid_: sidebar, left panel, App Sidebar, primary side bar

**Subpanel column**:
In Simple layout mode, the collapsible right-hand column inside the Messages panel that lists the active Channel's available subpanels in a fixed vertical order. Each subpanel can be collapsed, and the column scrolls; collapsing only removes presentation, never stopping a running Browser, Computer or Session.
_Avoid_: Channel sidebar, right sidebar, inspector

The following layout terms describe the agreed target in [#2048](https://github.com/BotHarness/DeepSeekBot/issues/2048) and ADR-0221. Sessions is delivered in [#2049](https://github.com/BotHarness/DeepSeekBot/issues/2049), with Memory files, Memory evolution and Schedules added in [#2067](https://github.com/BotHarness/DeepSeekBot/issues/2067). Browser control and Computer control join the same Bot-only workspace in [#2069](https://github.com/BotHarness/DeepSeekBot/issues/2069). Transient files, Inbox and Members are not yet unified with persisted subpanel layout.

**Global workspace**:
The outer presentation space of Bot mode, containing the Workspace Control Rail, global Panels such as Channel list and Activity, and the unique Messages panel. Global panels remain meaningful independently of the active Channel. This is a UI arrangement, not a DSH Workspace, execution environment or permission boundary.
_Avoid_: App Sidebar, global Channel, root Channel

**Workspace Control Rail**:
The unique, nonclosable, full-height control Panel of the Global workspace. Its top control exits DSB mode, its reorderable switches control global panels and Messages, and Bot Settings sits at the bottom. The grip above Settings appears on hover or keyboard focus and moves the entire rail among outer columns. The rail uses the same rounded surface as other panels. Channel subpanel switches belong in the Messages header; layout preferences belong in Bot Settings.
_Avoid_: panel control, panel control sidebar, App Sidebar, Channel list

**Panel**:
An independently identifiable unit of the Bot workspace with a named purpose and scope, whose placement and size belong to its owning workspace. Content Panels present data without owning its authority; the Workspace Control Rail is the special full-height control Panel.
_Avoid_: Dock panel, widget, view, pane, sidebar, DSH main panel

The following Panel categories name the agreed authoring target from the [Panel plugin design discussion](docs/research/2026-10-19-panel-plugin-design-discussion.md); they do not assert that external authoring or fixed-Bot binding is already implemented.

**Global Panel**:
A Panel with a purpose independent of the active Channel and without a required binding to one PersonaBot or Channel, such as the Profile-wide Task Kanban.
_Avoid_: global Channel, all-Bot permission

**Bot-bound Panel**:
A Panel whose subject is one PersonaBot, such as a Bot's 3D companion. Within Messages it follows the PersonaBot DM and is absent from Group Channels; an explicitly bound Global-workspace instance retains its selected Bot independently of Channel selection.
_Avoid_: fixed Panel, fixed-position Panel, Bot-only Channel subpanel

**Channel-bound Panel**:
A Panel whose subject is one Channel and whose use can apply to both PersonaBot DM Channels and Group Channels, such as Channel files. It normally follows the current Channel in the Channel workspace; an explicitly bound instance identifies its selected Channel independently of placement.
_Avoid_: Bot-bound Panel, DM-only Panel

**Group-channel-bound Panel**:
A Channel-bound Panel whose use requires a Group Channel, such as group membership. Group-only applicability restricts the eligible Channel, rather than introducing a different binding mechanism.
_Avoid_: group-member Bot Panel, Group-only permission

**Task**:
In the Panel Plugin authoring target (ADR-0234, T2 #2223; implementation pending), a Task is a persistent work item shared within one Profile, with stable identity, title, description, status and latest progress managed by Humans and Bots. It is distinct from a Session-local plan or Assignment Session; changing a Task does not itself start execution.
_Avoid_: Session plan, Assignment Session, automatic execution job

**Panel header**:
The title and action area of a content Panel, containing its icon, name and Panel-specific actions. It belongs to that Panel wherever the Panel is placed. The content-sized icon-and-name title handle closes the Panel on click and moves it on drag; Channel identity, tabs and action controls are outside that handle. In macOS Desktop, unused header space moves the native window.
_Avoid_: sidebar tab, Channel header (when referring to the Panel's own title bar)

**Panel content**:
The area of a content Panel that presents its information and interactions beneath the Panel header, including any empty, loading or error state. An internal split or detail view is a Channel subpanel only when it has its own identity in the owning workspace.
_Avoid_: Channel body, sidebar entry, main pane

**Panel scope**:
In the existing layout, the context that determines a Panel's owning workspace and displayed information. The agreed authoring target separates workspace placement from Bot or Channel binding; neither placement, binding nor visibility grants access or changes ownership of the underlying domain data.
_Avoid_: left/right scope, sidebar scope

**Channel list panel**:
The global content Panel containing the Roster and its search, list options and creation actions; selecting an item chooses the active Channel. Viewing a PersonaBot's profile from this Panel opens the corresponding Profile view in the Messages panel and opens that Panel if it was closed.
_Avoid_: App Sidebar, Bot sidebar, left sidebar, Roster panel

**Messages panel**:
The unique outer Panel that hosts the active Channel workspace. Its header identifies the Channel and controls available Channel subpanels. Right-clicking the header manages which subpanel switches appear, using an icon, label and trailing checkbox; hiding a switch also closes its subpanel. There is no separate management button. Hiding Messages hides the entire Channel workspace while preserving its child visibility and geometry preferences; it does not stop execution or revoke access.
_Avoid_: Channel body, chat sidebar, message list (when referring to the whole panel)

**Channel workspace**:
The inner presentation space owned by Messages for the active Channel, containing message content and that Channel's available subpanels. Each Channel retains its own arrangement, size ratios and visibility preferences. Subpanel placement is fixed by the Human: resizing Messages never changes a left/right split into an above/below split, or restricts its available docking sides. Subpanels can split any other leaf on its left, right, top or bottom, forming a persistent nested split tree; hiding a leaf does not discard its split or ratios. This is the second and final workspace level; its children cannot dock into the Global workspace. It does not create a second Channel selection or data authority.
_Avoid_: Channel sidebar, nested global workspace, DSH Workspace

**Channel subpanel**:
A Panel within a Channel workspace, opened from the Messages header and visible only while its parent is visible. Availability follows the active Channel and existing access checks. Sessions applies to both PersonaBot DMs and Groups; members applies to Groups. Memory files, Memory evolution, Schedules, Browser control, Computer control and PersonaBot Profile are Bot-only surfaces and have no entry in Group Channels, even when Sessions is explicitly inspecting a member Bot. Group Profile remains available. Showing or hiding a subpanel changes presentation, not execution or permission.
_Avoid_: Channel sidebar entry, global panel (for Channel-bound content), tab

**Legacy layout terms**:
App Sidebar, Channel body, Channel sidebar, Channel sidebar entry and Channel sidebar tab are retired names for the former fixed-region layout. Use Workspace Control Rail and Channel list panel for the former App Sidebar roles, Messages panel for Channel body, and each named Channel subpanel or internal view for former Channel sidebar content; settings content is a Channel settings section.
_Avoid_: treating historical sidebar names as current Panel categories

**Channel settings**:
The per-Channel modal for operational configuration such as Wake Policy, external identities, External connectors and Group management, organised into Channel settings sections. It is available through the Channel menu in the Messages panel on desktop; narrow layouts use the Channel list menu.
_Avoid_: Bot Settings, Profile settings, sidebar settings

**Channel settings section**:
One coherent group of per-Channel configuration inside Channel settings; it is part of that modal, not a workspace Panel.
_Avoid_: settings tab, settings entry

**PersonaBot Profile**:
The per-PersonaBot surface for its shareable identity and its read-only activity: the identity travels with the PersonaBot when it is shared (Display name, Avatar, Profile Banner, Bot Tags, Bot Bio), and the activity is token usage derived from its owned Sessions, event activity from its Bot Inbox Admissions, and Memory commit activity. Operational configuration such as its Model Plan, Wake Policy, external identities, Bridges and approvals is never part of it; that belongs in Channel settings or the relevant operational Panel. View profile in the DM header or Channel list opens the Profile view directly in the Messages panel; the Channel-list entry opens Messages if it is closed.
_Avoid_: account, dashboard, bot page, profile (bare), settings page

**Group Profile**:
The per-Group Channel surface for the Group's name and avatar and its activity from committed Channel messages. It shows message counts by day and by author, distinguishing Human and PersonaBot authors; Group configuration such as member Wake Policy and Bridges lives in Channel settings. The Group header opens its Profile view in the Messages panel directly; DM Channels have only their PersonaBot Profile.
_Avoid_: PersonaBot token usage, Group management sidebar, DM Channel Profile

**Approver**:
An external IM user who has been paired with one PersonaBot and granted the approval capability by the Web Human. Approval requests go to the Approval destinations; the first accepted decision from any Approver wins. Seeing a request, being in the group it was posted to, or sharing a display name gives no authority, and a decision from anyone else is refused without reaching the PersonaBot.
_Avoid_: admin, moderator, group member, recipient

**Approval destination**:
An IM conversation, private or group, chosen from the PersonaBot's External connectors, to which the Host posts each committed approval request. Receiving it is not authority to decide.
_Avoid_: approver, notification channel, webhook

**Profile popover**:
Retired presentation from ADR-0085: the compact avatar-anchored preview and its pinned-card preferences are no longer used. View profile opens the Profile view directly (#2017).
_Avoid_: menu, dropdown, tooltip, card stack

**Profile view**:
The detail view of a PersonaBot or Group Profile inside the Messages panel, temporarily replacing the conversation's history and composer. Returning to Chat restores those contents without changing other Panels.
_Avoid_: standalone Panel, workspace tab, inspector, settings

**Profile Card**:
One registered component of a PersonaBot or Group Profile: a stable id, label, order, scope, visibility rule, and compact and full renderers that may display information, offer controls, or both. Available cards appear in the Profile view; they are not pinned to a separate preview.
_Avoid_: widget, tile, gadget, Panel

**Client bridge**:
The RPC surface through which the Web Client reads PersonaBots and invokes separate mutation commands without sharing Host services.
_Avoid_: remote, IPC, gateway

**This Host**:
The Host that serves the client page the Human is using (本机). A phone app has no This Host.
_Avoid_: local computer, this computer, local machine

**Remote Host**:
A Host that a client reaches through device pairing rather than one that serves it (远程). Every Host a phone uses is a Remote Host; for a browser on Host A, Host B is a Remote Host.
_Avoid_: Computer, other computer, machine, server, peer

**Paired Device**:
A client, a phone app or one browser profile on one origin, holding its own revocable credential from one Host. It reads and acts on that Host as exactly one Human ID but never hosts PersonaBots or relays another Host.
_Avoid_: phone (for all devices), session, Host

**Host sign-in link**:
A Host-generated link or QR code that supplies the Host route and identity fingerprint for password sign-in. The Human supplies their own Member Credential.
_Avoid_: pairing offer, device grant

**Host Relationship**:
A durable, explicitly authorized bidirectional relationship between two Hosts from which supported Clients obtain their own independent device grants. It is distinct from account registration, a connection route, an individual device grant and Bot Collaboration Network membership.
_Avoid_: shared remote credential, Host Feed mirror, Bot collaboration admission

**Host Connection Route**:
One way a Client reaches a Host, such as LAN, Tailscale or a Tunnel; multiple routes retain the same Host identity and do not grant account membership or device authorization.
_Avoid_: Environment, Host (for an address), device grant

**Host Feed**:
The whole live state one Host serves to one admitted client: roster, avatars, activity, unread state, Activity and conversations. Every client reads every Host, This Host included, through the same Host Feed; new state to sync is a new part of the Host Feed.
_Avoid_: sync, mirror, replica, bridge state

**Device Notification Preference**:
Which kinds of Activity item one Paired Device wants to be alerted about from one Host. The device owns and stores it; the Host keeps a copy only to decide what to send that device.
_Avoid_: Host notification setting, push settings, mute (for a Channel)

**Bot Settings**:
The BotHarness-owned modal (Bot 设置) for profile-wide BotHarness configuration, organised into Bot Settings sections in its own sidebar. Configuration of one PersonaBot or one Channel never lives here; that belongs in Channel settings or the relevant operational Panel. DSH's own settings modal is called DSH settings; its Bot 设置 item only points into Bot Settings, while App credentials remain in DSH settings.
_Avoid_: Settings UI, settings page, preferences, admin panel, dashboard, web console

**Bot Settings section**:
One sidebar destination of Bot Settings: a stable id, label, order, and a renderer for one coherent group of profile-wide settings. A sidebar page may show several sections as tabs; each section keeps its own id, access and deep link.
_Avoid_: page, settings item, Panel

**Prompt Part**:
One named piece of behavior text in a Bot's system prompt or per-turn templates, such as how to report progress, that a Human may rewrite. The tool, delivery and Inbox contracts around it are not Prompt Parts and stay fixed (ADR-0263).
_Avoid_: prompt section (a DSH system prompt section holds several parts plus fixed contract text), template

**Prompt Preset**:
A named set of Prompt Part texts in the Profile. Each part resolves per Bot from the Bot's own override, its chosen preset, the global preset, then the built-in text. A running Session keeps the texts it started with until compaction or a new Session.
_Avoid_: system prompt preset, Model Preset (which chooses models), persona

**Access policy**:
The per-PersonaBot list of users and chats allowed to reach it.
_Avoid_: whitelist, permissions, ACL

**Credential reference**:
An opaque pointer to confidential information held by the Host's DSH Credentials Service. The owning application defines its authorization scope: an IM application for existing app credentials, or a PersonaBot and account for private input. Agents receive references and configuration state; qualified consumers resolve original values inside the Host without returning them to Chat or the model (Spec #1378).
_Avoid_: secret, API key, token

### Telemetry and campaigns

**Message Feedback**:
Under ADR-0256, a Human-initiated evaluation anchored to one Channel message. Only good/bad rating, optional tags and a redacted short comment go to PostHog with a random reference and version. Conversation and execution diagnostics remain a separate local download for the Human to share manually. It is independent of anonymous Telemetry.
_Avoid_: Telemetry, multi-message export, automatic error reporting

**Mobile Telemetry**:
Application-defined, default-on optional statistics from the Expo app, separate from Host telemetry. It observes coarse pairing, live connection and first-chat results; it owns no product authority and never carries conversation content or domain identifiers ([ADR-0214](docs/decisions/mobile.md#adr-0214)).

**Mobile Install ID**:
A random statistics-only UUID saved on the phone while statistics are enabled. It is independent of Host Install ID, paired-device identity, Human accounts and site visitors. Opt-out clears it and the unsent queue; re-enabling creates a new one. OS app-data restoration may restore the saved preference and identifier.

**Telemetry**:
Anonymous product usage events the Host sends to the project's analytics service, on by default and turned off by plugin config `telemetry: false`, `DO_NOT_TRACK=1` or `BOTHARNESS_TELEMETRY=0`. It never carries names, Memory, conversation content, paths or IP addresses (ADR-0132). Every event is registered in the tracking plan and named `category:object_action`, with `source` `host` (ADR-0270).
_Avoid_: tracking, analytics SDK, crash reporter

**Active Day**:
A Host-local day on which an installation was used: the first Bot mode entry, Human message or IM message sends `app:active_day_start` once (ADR-0270). DAU, WAU and MAU count installations with an Active Day; a Host that is only online does not count.
_Avoid_: online day, daily usage

**Install ID**:
A random identifier generated on a plugin installation's first start and attached to its Telemetry. It identifies the installation, never a Human, and is never linked to a site visitor.
_Avoid_: user ID, device ID, machine ID

**Campaign**:
One marketing push, such as a launch, that groups the Campaign Links created for it; its slug becomes `utm_campaign`.
_Avoid_: ad, promotion

**Campaign Link**:
A short link on `go.botharness.ai` for one post or video in a Campaign, carrying its platform and media type; resolving it redirects to the product site with UTM parameters and counts the click.
_Avoid_: short URL, UTM link, referral link

### Sessions panel

The single Sessions surface (`sessions`, TextQuote icon) for inspecting existing Sessions; in the two-level target it is a Channel subpanel inside Messages (ADR-0221). In a PersonaBot DM its scope is that Bot. In a Group Channel its default scope is **Current channel**: Assignments whose original Source Event belongs to that Group, across responsible Bots. The Human can explicitly select an accessible member Bot to inspect that Bot's owned Orchestrator and Assignment Sessions without changing the active conversation. Scope is a per-Channel local view preference, separate from history and workspace grouping. It does not create Assignments or send requests; its only execution control is Session Stop and Bot Stop on running rows. The former Work panel is retired; Activity still owns Human attention and approval. See ADR-0220.

Default-following Sessions headers omit a redundant scope label. Group scope choices live in the existing view-options menu; only an explicit member-Bot override shows `Bot · name` in the header.

### Mobile screens

The phone's navigation destinations. A screen is named for its job and keeps the same name on iOS and Android; how each platform draws it is decided in `apps/mobile/DESIGN.md`. Deeper pages inside a screen, such as Bot Memory or a Settings sub-page, take their plain titles and are not terms. The PersonaBot Profile and Group Profile above are mobile screens too, opened from a Conversation screen header.

**Chats**:
The tab that lists DMs and Channels, from the current Computer or cloud workspace or, under All, from every online paired Computer and available cloud workspace, and where the Human opens a Conversation screen.
_Avoid_: home, conversation list, Chat list

**Activity tab**:
The tab that shows Activity.
_Avoid_: notifications tab, inbox

**Sessions tab**:
The optional tab for the phone's Host Sessions. Its root follows the Session navigation style: the New Session screen in Drawer style, with existing Sessions in the Session drawer, or the Session list in Stacked style. Per-phone landing settings choose where it opens on launch and when returning from another tab.
_Avoid_: Session list tab, Sessions page

**New Session screen**:
The empty state of the Sessions tab where the Human picks a computer Environment and working folder and writes the first prompt of a new Session. Its Session does not exist until that first prompt is sent.
_Avoid_: create Session form, blank Session

**Session drawer**:
The left modal navigation drawer of the Sessions tab (Android `ModalNavigationDrawer` ↔ a native iOS replica), opened by a rightward swipe anywhere on a Drawer-style Session root or its header button, that lists the Environment Scope's Sessions with search, sort and filter. Choosing a row replaces the Sessions tab's content.
_Avoid_: Session sidebar, Session list page, Host drawer

**Session navigation style**:
A per-phone preference for how the Sessions tab moves between Sessions: Drawer (default; the New Session screen is the root, the Session drawer lists Sessions, and a chosen Session replaces the content without Back) or Stacked (the Session list is the root and a chosen Session is pushed with Back). In both, the tab island stays visible inside a Session.
_Avoid_: Session mode, layout mode

**Tob entry bar**:
Retired ([Tob decisions §2](docs/decisions/tob.md#adr-0268), #5198). The Composer-shaped tap target on Chats was replaced by the **Pinned tab**; Chats has no Composer-shaped bar.
_Avoid_: Tob input, quick composer, pull to Tob

**Pinned tab**:
The phone tab-bar slot (#5191, #5195) bound, per Environment, to one conversation (a Bot DM, a Channel or a human DM), showing its avatar and unread badge and opening it as its own tab. It defaults to the built-in Tob's DM (then the most recent conversation), follows the Environment Scope, and replaces the Tob entry bar and Tob Mode. Settings → Tab bar reorders the tabs by dragging and picks the bound conversation for the current Environment (#5196).
_Avoid_: Tob tab, favorite, shortcut tab

**Settings**:
The tab for the phone's own preferences and the Human's account, models, usage and storage.
_Avoid_: preferences page, gear menu

**Environment sheet**:
The bottom sheet, opened from the Environment settings group in Settings and from the Environment name in the Chats header, that lists All, paired Computers and cloud workspaces and sets the Environment Scope for Chats, Activity and Sessions together ([ADR-0364](docs/decisions/mobile-ui.md#adr-0364)).
_Avoid_: Workspace panel, Workspace drawer, Host drawer, Host chip, sidebar

**Conversation screen**:
The screen that shows one DM or Channel: a header, the Conversation Timeline and, where the Human can post, the Composer (a read-only Bot-to-Bot DM has none). Tob Mode opens this same screen.
_Avoid_: Chat, chat page, chat detail, 聊天页

**Conversation Timeline**:
The ordered, scrolling presentation of one conversation's messages and activity rows inside the Conversation screen. It only shows Messaging's facts and keeps discardable caches; it is never a message store.
_Avoid_: chat list, message list (alone), FlatList, Recycler

**Composer**:
The input area at the bottom of the Conversation screen where the Human writes and sends a message.
_Avoid_: input box, text field (alone)

**Computer viewer**:
The screen that shows a Bot's Computer as live video and lets the Human watch or take control.
_Avoid_: remote desktop, screen share

**Browser viewer**:
The screen that shows a Bot's Browser live and lets the Human watch or take control.
_Avoid_: web view, in-app browser

**Call screen**:
The full screen for a live voice or video call with a Bot.
_Avoid_: call page, call overlay

**Pairing**:
The flow that pairs the phone with a Computer or joins a cloud workspace.
_Avoid_: login, setup wizard

### Delivery and verification

**Authoring Check**:
A deterministic check the authoring agent runs on its own change while writing it, such as lint or typecheck. It gives fast feedback but is never taken as proof that the change can land.
_Avoid_: pre-push hook, local CI

**Merge Gate**:
The single authority that decides whether a queued pull request may land on `main`. It is satisfied only by a passing Verification Run of the Candidate Commit. It doesn't judge review; queueing the pull request is the approval. A result shown on GitHub reflects the Merge Gate; it is not the gate.
_Avoid_: required check (for the gate itself), green CI

**CI Plan**:
The set of Verification Jobs a change requires, derived deterministically from the changed paths.
_Avoid_: test plan, job list

**Verification Job**:
One deterministic check in a CI Plan whose result is decided by its own exit status and recorded output, never by an agent's account of it.
_Avoid_: CI step, agent check

**Candidate Commit**:
The merge of a queued pull request's head onto the current tip of `main`. It is the exact commit that becomes `main` if it passes the Merge Gate; if `main` moves first, a new Candidate Commit is made and checked.
_Avoid_: PR head (for what is tested), merge ref

**Verification Run**:
One execution of Verification Jobs against one commit — a Candidate Commit for the Merge Gate, or a tip of `main` for Post-merge Verification — with a recorded result for every selected job.
_Avoid_: CI run (when the tested commit is unspecified), local CI comment

**Merge Queue**:
The ordered list of queued pull requests whose Candidate Commits the Merge Gate checks and lands on `main`, one at a time.
_Avoid_: CI queue, local CI queue

**Post-merge Verification**:
Verification of commits already on `main`, covering every check that isn't part of the Merge Gate. A deterministic failure is traced to the commit that caused it and reverted; a nondeterministic one raises an alert. It never blocks a merge.
_Avoid_: nightly CI (when it also runs after each landing)

**Pre-merge Evidence**:
A recorded result from a real runtime, required before a pull request that changes permissions can be queued. It is bound to the reviewed head and runs outside the Merge Gate; an inconclusive result doesn't count.
_Avoid_: security gate, manual QA note

**Gate Identity**:
The dedicated identity under which the Merge Gate reports results and advances `main`. No human or agent uses it.
_Avoid_: admin bypass, bot token

**Delegated Landing**:
A landing on `main` of a checked Candidate Commit that Vain pushes in place of the Gate Identity, while the Gate Identity can't advance `main` itself. The Run Ledger records it as delegated.
_Avoid_: admin merge, manual merge

**Flake Event**:
A recorded case of a test that failed and then passed on its single rerun within the same Verification Job.
_Avoid_: retry, flaky pass

**Quarantined Test**:
A test that a reviewed change, naming its owner, has taken out of the checks that can block or revert. It keeps running and reporting.
_Avoid_: skipped test, disabled test

**Capacity Pool**:
The slots of one machine's compute, shared by CI and development work and leased out by rule rather than split in fixed shares.
_Avoid_: CI machine, heavy slots (for the pool itself)

**Slot Lease**:
A time-bounded grant of one Capacity Pool slot to a CI job or a development task. Running work keeps its lease until it ends.
_Avoid_: lock, reservation (for compute)

**Infrastructure Failure**:
A Verification Job that ended because the machine killed it or ran out of a resource, not because the change is wrong. It never counts against the pull request.
_Avoid_: flaky failure, CI failure (for this case)

**Run Ledger**:
The append-only record of Verification Runs and the source of truth for their results. Statuses and comments on GitHub are projections of it.
_Avoid_: CI log, PR comment (as the record)

### Native UI components

The iOS workspace switcher uses application-defined retained navigation pages backed by UIKit `UIPageViewController` through an opt-in `PagerView` backend; Workspaces is left of the complete Chats tab shell, followed by the last chat and its profile. Android retains its navigation drawer. See `apps/mobile/DESIGN.md` → iOS workspace panel.

Interface talk names the platform's own component, not a description of how it looks. Android names come from the [Material 3 glossary](https://m3.material.io/foundations/glossary) and the [Material 3 components](https://m3.material.io/components) index; their code names come from [Compose Material 3](https://developer.android.com/reference/kotlin/androidx/compose/material3/package-summary). Apple publishes no glossary page; its counterpart is the [HIG Components](https://developer.apple.com/design/human-interface-guidelines/components) index (Content, Layout and organization, Menus and actions, Navigation and search, Presentation, Selection and input, Status, System experiences), with code names from [SwiftUI](https://developer.apple.com/documentation/swiftui) and [UIKit](https://developer.apple.com/documentation/uikit) and prose spelling from the [Apple Style Guide](https://support.apple.com/guide/applestyleguide/welcome/web). Which component a screen uses, and the token layers it reads, are decided in `apps/mobile/DESIGN.md`, [#3002](https://github.com/BotHarness/DeepSeekBot/issues/3002) and [ADR-0266](docs/decisions/mobile-ui.md#adr-0266).

**Component term**:
The exact name a platform's design system gives a component: the Material 3 name on Android, the HIG name on iOS, written in English in both languages of this glossary. Code uses the API name (`ModalBottomSheet`, `.sheet`), prose uses the design name (modal bottom sheet, sheet).
_Avoid_: popup, popover (unless it is an iOS popover), modal, overlay, panel, drawer (alone), dropdown (alone), the bottom thing, 弹窗, 弹框, 浮层, 下拉框

**Counterpart**:
A component on the other platform that does the same job, listed in the table below. Counterparts share a job, not a look or an API: each side keeps its platform's default appearance and behaviour. A job with no counterpart says so instead of borrowing the other platform's component.
_Avoid_: equivalent, same component, iOS version of

**Native component**:
A component drawn by the platform's own toolkit (Compose Material 3, SwiftUI or UIKit), reached through native navigation, `@expo/ui` or a local Expo module.
_Avoid_: native-looking view, RN look-alike (for a native component)

**Look-alike**:
A React Native view drawn to imitate a native component. It is migration debt, not a choice (#3002).
_Avoid_: native component, custom component

**Custom surface**:
App-owned UI for a job no native component does, kept only with its reason written in `DESIGN.md`: message bubbles, streaming text reveal, the Computer video canvas and its remote keyboard, and the iOS tab island ([ADR-0235](docs/decisions/mobile-ui.md#adr-0235)).
_Avoid_: look-alike (for a recorded custom surface)

**Navigation bar**:
Two different components. On Android, the Material 3 navigation bar is the bottom row of top-level destinations (iOS counterpart: tab bar). On iOS, the navigation bar is the top bar with the title, Back and toolbar items (Android counterpart: top app bar). Always say which platform's navigation bar is meant.
_Avoid_: bottom bar, header (in platform discussion), nav bar (without the platform)

**Expo UI `Host`**:
The `@expo/ui` view that hosts Compose or SwiftUI content inside React Native and carries its theme (`seedColor`, `colorScheme`). It is unrelated to the product **Host**; always write it as Expo UI `Host` or `<Host>`.
_Avoid_: Host (alone, for the Expo UI view)

**Platform design language**:
Material 3 with its Expressive update on Android; Liquid Glass on iOS 26 and later. Their token vocabularies are the platform layers of [ADR-0266](docs/decisions/mobile-ui.md#adr-0266): Material colour roles (`useMaterialRoles()`) and type styles (`materialType`) on Android; semantic system colours (`systemColors`), Dynamic Type text styles (`systemType`) and the tint on iOS. Icons are Material Symbols on Android and SF Symbols on iOS.
_Avoid_: Material You (for anything but dynamic colour), glassmorphism, frosted glass, iOS style on Android, Material style on iOS

Counterparts by job. The Android column uses Material 3 names, the iOS column HIG names; code names follow in each API column. "—" means the platform has no component for that job.

| Job                                                 | Android (Material 3)                                                 | Compose                                                                         | iOS (HIG)                                                                              | SwiftUI · UIKit                                                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Title and actions for the current screen            | Top app bar (small, center-aligned, medium/large flexible)           | `TopAppBar`, `CenterAlignedTopAppBar`, `MediumFlexibleTopAppBar`                | Navigation bar (HIG Toolbars)                                                          | `NavigationStack` + `.toolbar`, `.navigationTitle` · `UINavigationBar`                                             |
| Switch top-level destinations on a phone            | Navigation bar                                                       | `NavigationBar`, `NavigationBarItem`                                            | Tab bar                                                                                | `TabView` · `UITabBarController`                                                                                   |
| Destinations on a wider window                      | Navigation rail (expanded rail replaces the drawer in M3 Expressive) | `NavigationRail`, `WideNavigationRail`                                          | Sidebar                                                                                | `NavigationSplitView` · `UISplitViewController`                                                                    |
| Reveal a panel beside the content                   | Navigation drawer (dismissible or modal)                             | `DismissibleNavigationDrawer`, `ModalNavigationDrawer`                          | — (Mail pattern: the panel is the stack root, revealed by the interactive pop gesture) | `NavigationStack` root · `interactiveContentPopGestureRecognizer`                                                  |
| Frequent actions for the current page               | Toolbar (docked or floating)                                         | `HorizontalFloatingToolbar`, `FlexibleBottomAppBar`                             | Toolbar                                                                                | `ToolbarItem(placement: .bottomBar)` · `UIToolbar`                                                                 |
| One primary creation action                         | FAB, extended FAB                                                    | `FloatingActionButton`, `ExtendedFloatingActionButton`                          | — (a toolbar item)                                                                     | `ToolbarItem`                                                                                                      |
| Several related creation actions                    | FAB menu                                                             | `FloatingActionButtonMenu`                                                      | Pull-down button                                                                       | `Menu`                                                                                                             |
| Contextual filters beside the current content       | Modal side sheet                                                     | Native modal side-sheet container                                               | Inspector (adapts to Sheet on compact iPhone)                                          | `.inspector(isPresented:content:)`                                                                                 |
| Scoped task above the current context               | Modal bottom sheet                                                   | `ModalBottomSheet`                                                              | Sheet (form sheet, page sheet, with detents)                                           | `.sheet` + `.presentationDetents` · `UISheetPresentationController`                                                |
| Supplementary content beside the screen content     | Standard bottom sheet                                                | `BottomSheetScaffold`                                                           | Sheet without a modal dimming view (largest undimmed detent)                           | `.presentationBackgroundInteraction`                                                                               |
| Full-screen task                                    | Full-screen dialog                                                   | `Dialog` (full-screen properties)                                               | Full-screen modal                                                                      | `.fullScreenCover` · `UIModalPresentationStyle.fullScreen`                                                         |
| Important prompt or confirmation                    | Dialog (basic dialog)                                                | `AlertDialog`                                                                   | Alert                                                                                  | `.alert` · `UIAlertController(.alert)`                                                                             |
| Choices in response to something the person did     | Menu, or a modal bottom sheet of actions                             | `DropdownMenu`, `ModalBottomSheet`                                              | Action sheet                                                                           | `.confirmationDialog` · `UIAlertController(.actionSheet)`                                                          |
| Commands from a button or ⋮ / ⋯                     | Menu (dropdown menu)                                                 | `DropdownMenu`, `DropdownMenuItem`                                              | Pull-down button (⋯ More)                                                              | `Menu` · `UIButton.menu` + `showsMenuAsPrimaryAction`                                                              |
| Actions for one item, on long press                 | Menu anchored to the item                                            | `DropdownMenu`                                                                  | Context menu                                                                           | `.contextMenu` · `UIContextMenuInteraction`                                                                        |
| Pick one value, shown in place                      | Exposed dropdown menu                                                | `ExposedDropdownMenuBox`                                                        | Pop-up button                                                                          | `Picker` + `.pickerStyle(.menu)` · `UIButton.changesSelectionAsPrimaryAction`                                      |
| A main action with related alternatives             | Split button                                                         | `SplitButtonLayout`                                                             | Pull-down button with a primary action                                                 | `Menu(primaryAction:)`                                                                                             |
| Switch 2–5 peer views or options in content         | Button group (segmented button is legacy)                            | `ButtonGroup`, `ToggleButton`, `SingleChoiceSegmentedButtonRow`                 | Segmented control                                                                      | `Picker` + `.pickerStyle(.segmented)` · `UISegmentedControl`                                                       |
| Organize content across views within a screen       | Tabs (primary, secondary)                                            | `PrimaryTabRow`, `SecondaryTabRow`, `Tab`                                       | Segmented control (tab views are macOS)                                                | `Picker` + `.pickerStyle(.segmented)` · `UISegmentedControl`                                                       |
| An action                                           | Button: filled, filled tonal, outlined, elevated, text               | `Button`, `FilledTonalButton`, `OutlinedButton`, `ElevatedButton`, `TextButton` | Button: bordered prominent, bordered, borderless; glass prominent and glass on iOS 26  | `.buttonStyle(.borderedProminent / .bordered / .borderless / .glassProminent / .glass)` · `UIButton.Configuration` |
| An icon-only action                                 | Icon button (standard, filled, tonal, outlined)                      | `IconButton`, `FilledIconButton`, `FilledTonalIconButton`, `OutlinedIconButton` | Button with an SF Symbol (toolbar item in bars)                                        | `Button` + `Image(systemName:)` · `UIBarButtonItem`                                                                |
| An icon-only action that shows on or off            | Icon toggle button (standard, filled, outlined)                      | `IconToggleButton`, `FilledIconToggleButton`, `OutlinedIconToggleButton`        | Button with an SF Symbol and the selected trait                                        | `Button` + `.accessibilityAddTraits(.isSelected)`                                                                  |
| Filter content                                      | Filter chip                                                          | `FilterChip`                                                                    | Toggle (button style)                                                                  | `Toggle` + `.toggleStyle(.button)`                                                                                 |
| Suggested or contextual action, or an entered value | Assist, suggestion and input chips                                   | `AssistChip`, `SuggestionChip`, `InputChip`                                     | — (search tokens for search scopes)                                                    | `.searchable(text:tokens:)`                                                                                        |
| Turn one setting on or off                          | Switch                                                               | `Switch`                                                                        | Toggle (switch style)                                                                  | `Toggle` · `UISwitch`                                                                                              |
| Choose one of a set in a list                       | Radio button                                                         | `RadioButton`                                                                   | List rows with a checkmark (inline picker)                                             | `Picker` + `.pickerStyle(.inline)` · `UITableViewCell.accessoryType = .checkmark`                                  |
| Choose several of a set                             | Checkbox                                                             | `Checkbox`, `TriStateCheckbox`                                                  | List rows with a checkmark (checkboxes are macOS)                                      | `List(selection:)` · `.checkmark` accessory                                                                        |
| Choose from a range                                 | Slider                                                               | `Slider`, `RangeSlider`                                                         | Slider                                                                                 | `Slider` · `UISlider`                                                                                              |
| Enter text                                          | Text field (filled, outlined)                                        | `TextField`, `OutlinedTextField`, `SecureTextField`                             | Text field; text view for long multiline text                                          | `TextField`, `SecureField`, `TextEditor` · `UITextField`, `UITextView`                                             |
| Search                                              | Search (search bar, search view)                                     | `SearchBar`, `DockedSearchBar`, `ExpandedFullScreenSearchBar`                   | Search field                                                                           | `.searchable` · `UISearchController`                                                                               |
| Pick a date or time                                 | Date picker, time picker                                             | `DatePicker`, `DatePickerDialog`, `TimePicker`                                  | Picker (date picker: compact, wheels, graphical)                                       | `DatePicker` · `UIDatePicker`                                                                                      |
| Rows of related content or settings                 | List (list items, one- to three-line)                                | `ListItem`, `LazyColumn`                                                        | Lists and tables (inset grouped for settings)                                          | `List`, `Form`, `Section` · `UICollectionView` list, `UITableView`                                                 |
| One subject's content and actions                   | Card (elevated, filled, outlined)                                    | `Card`, `ElevatedCard`, `OutlinedCard`                                          | — (a section of an inset grouped list)                                                 | `Section`                                                                                                          |
| Separate groups                                     | Divider                                                              | `HorizontalDivider`                                                             | Separator                                                                              | `Divider` · list row separators                                                                                    |
| A count or status on an icon                        | Badge                                                                | `Badge`, `BadgedBox`                                                            | Badge (on tab bar items and app icons)                                                 | `.badge` · `UITabBarItem.badgeValue`                                                                               |
| Short wait                                          | Loading indicator                                                    | `LoadingIndicator`                                                              | Progress indicator (activity indicator, indeterminate)                                 | `ProgressView()` · `UIActivityIndicatorView`                                                                       |
| Known progress                                      | Progress indicator (linear, circular)                                | `LinearProgressIndicator`, `CircularProgressIndicator`                          | Progress indicator (progress bar)                                                      | `ProgressView(value:)` · `UIProgressView`                                                                          |
| Refresh a list                                      | Pull to refresh                                                      | `PullToRefreshBox`                                                              | Refresh control                                                                        | `.refreshable` · `UIRefreshControl`                                                                                |
| Brief message about an app process                  | Snackbar                                                             | `Snackbar`, `SnackbarHost`                                                      | —                                                                                      | —                                                                                                                  |
| Label or hint for an element                        | Tooltip                                                              | `TooltipBox`, `PlainTooltip`                                                    | — on iPhone (help tags are macOS and iPadOS pointer)                                   | —                                                                                                                  |
| Scroll through a set of items horizontally          | Carousel                                                             | `HorizontalMultiBrowseCarousel`                                                 | Collection; page control for ordered pages                                             | `ScrollView(.horizontal)`, `TabView` + `.tabViewStyle(.page)` · `UICollectionView`, `UIPageControl`                |
| Go back                                             | System Back and predictive back; top app bar navigation icon         | `BackHandler`, `PredictiveBackHandler`                                          | Back button and the interactive pop (edge or content swipe)                            | `NavigationStack` · `UINavigationController`                                                                       |
| An ongoing call outside the app                     | Ongoing call notification (of a foreground service)                  | `Notification.CallStyle.forOngoingCall`                                         | Live Activity (Lock Screen and Dynamic Island)                                         | ActivityKit `Activity` · `expo-widgets`                                                                            |

How this app pairs them today (`apps/mobile/DESIGN.md`, #3002):

- Buttons: primary → filled ↔ bordered prominent (glass prominent on iOS 26); secondary and tonal → filled tonal ↔ bordered (glass); text → text button ↔ borderless; danger → filled with the Material error colours ↔ the destructive role.
- Sheets: Android `ModalBottomSheet` ↔ iOS form sheet with detents (`presentation: 'formSheet'` through Expo Router, or SwiftUI `BottomSheet` in `@expo/ui`).
- A Bot call outside the app: Android ongoing call notification (`Notification.CallStyle`) plus the custom call bubble over other apps ↔ iOS Live Activity (ADR-0305).
- The Chats "-1 screen": Android `DismissibleNavigationDrawer` ↔ iOS retained navigation pages, Workspaces beside the complete Chats tab shell (`UIPageViewController` through `PagerView`).
- Top-level navigation: Android navigation bar with a creation FAB ↔ the iOS tab island with its **+** (a custom surface, [ADR-0235](docs/decisions/mobile-ui.md#adr-0235)).
- Activity and workspace tabs: Android primary tabs (`PrimaryTabRow`).
- Settings screens: Android segmented list of list items ↔ iOS inset grouped list (SwiftUI `Form` with `Section`, `Label`, `Toggle`, menu `Picker`, `LabeledContent`), through `SettingsForm`.
