---
Publish: true
---

# Desktop and Web UI decisions

Tobs extends the DSH Web Client with chat-first Bot mode. This page covers Client ownership, layout and presentation. [Onboarding and Simple layout guidance](onboarding.md) own the first-use journey.

## Administration lives inside the Host's DSH Client

<a id="adr-0007"></a>

Tobs uses authenticated DSH Client surfaces for setup, Bot and Channel settings, Memory and diagnostics. Headless administration uses the CLI against the applicable owner.

Why: The Client already knows which Host and Profile the Human is operating. Keeping administration there avoids an extra console, deployment and credential boundary.

Enforced by: [onboarding](../../packages/client/test/onboarding.test.ts), [Bot Settings](../../packages/client/test/bot-settings.test.ts), [Channel settings](../../packages/client/test/channel-settings.test.ts).

## Plugin composition stays separate from product settings

<a id="adr-0022"></a>

The exported Cordis Config and Profile composition determine whether the Host plugin starts. Product settings consume their owning service where available. Missing optional settings contributions do not keep the Host plugin pending.

Why: Startup must work in minimal and headless Profiles. Shell Settings sections should be optional Consumers of Host capability.

Enforced by: [Host composition and disabled plugin](../../packages/core/test/plugin.test.ts), [DSH compatibility](../../scripts/test/manifest-engines.test.mjs).

## The Client calls the Host through Gateway RPC and read models

<a id="adr-0023"></a>

The Web Client runs in a separate Cordis application. The Host registers the application-defined Typert remote in DSH's API Gateway and registers explicit fetch endpoints where needed. Client source consumes wire values and shared Client contracts. New dependencies use RPC or shared packages. A shrinking baseline tracks existing direct imports from core. DSH retains the sole `/api` interceptor.

Why: A Host Service object cannot cross the process boundary. Using the Gateway preserves native endpoints, authentication and ownership while letting the independent Client Bundle consume typed results.

Enforced by: [package boundaries](../../scripts/check-package-boundaries.mjs), [Client Bundle contract](../../packages/client/test/client-bundle.test.ts).

## Tobs owns Bot mode's design system

<a id="adr-0028"></a>
<a id="adr-0194"></a>
<a id="adr-0348"></a>

[#4282](https://github.com/BotHarness/DeepSeekBot/issues/4282) supersedes the DSH token and primitive requirements for Bot mode. The DTCG resolver at `design/tokens/tobs.resolver.json` composes shared core values, Web semantic roles, colour modes and style sets. The generator emits CSS custom properties and StyleX constants. The shared `ds/` components own row alignment and content controls. Existing DSH imports and token references follow a shrinking migration baseline. [Base UI overlays](#adr-0349) use the shell layer for focus and keyboard ownership. DSH-owned surfaces retain their own components, and the docs site uses COSS.

Why: Tobs needs to set its own hierarchy, alignment and colours while living inside the native shell. Central roles keep the same controls consistent across Panels, and one overlay seam preserves keyboard order across both owners.

Request cards use one content inset and one row gap from these tokens ([UI design § Request cards](../agents/ui-design.md#request-cards)). The cards that connect an app or a chat platform lead with what is being connected ([approvals](approvals.md)): a 40px logo beside the title, or the Bot's avatar and the platform's logo joined by a link. The marks are decorative, the title is the heading, and the origin block is a well that the Bot's reason never enters. Classes inside that well are outlined tags, because a filled neutral tag has the well's colour.

Enforced by: [resolver and generated outputs](../../scripts/generate-tokens.mjs), [migration guard](../../scripts/check-design-tokens.mjs), [UI rules](../../scripts/check-ui-rules.mjs), [request card order](../../packages/client/test/tool-approval-card-keys.test.ts), [dialog and shell layering](../../packages/client/test/tobs-dialog.test.tsx).

## Tobs overlays use Base UI and share the DSH layer stack

<a id="adr-0349"></a>

Tobs overlays use `@base-ui/react` for structure and Tobs tokens for styling. The pinned UI dependency is inlined in the Client Bundle. `ds/shell-layer.ts` is the sole DSH overlay-stack seam, so the top layer owns Escape, Tab and focus return across Tobs and DSH. In the settings dialog, Base UI handles the portal, accessibility and lifecycle in non-modal mode. The shell handles the keyboard, and the scrim alone handles pointer dismissal outside the dialog.

Existing DSH overlays migrate through the shrinking import baseline. DSH-owned pages keep their own controls, and the docs site uses COSS.

Why: Base UI gives Tobs control of overlay markup and styling. The shared shell stack keeps keyboard and focus behavior coherent when either owner opens a layer above the other.

Enforced by: [Client Bundle inlining](../../packages/client/test/client-bundle.test.ts), [dialog behavior](../../packages/client/test/tobs-dialog.test.tsx), and [DSH import guard](../../scripts/check-design-tokens.mjs).

## Style, colour mode and accent resolve independently

<a id="adr-0351"></a>

The Client Appearance owner resolves colour mode, style and accent separately. Default, Apple and Material styles use shared roles for control height, type, grouping, radius, selected state and chat geometry. A style selects aliases from shared scales. Accent presets supply generated semantic roles, while a custom colour resolves at runtime. Material can tint neutral layers and muted ink and checks the result for contrast. Text roles meet 4.5:1, and `ink.quiet` is reserved for icons and decoration at 3:1. Surfaces are separated by gaps that show the canvas, not by lines; borders remain only for inputs, focus rings, the row separators inside the Apple style's grouped cards, and the hairlines between the parts of an email on its approval card ([#5888](https://github.com/BotHarness/DeepSeekBot/issues/5888)). Focus rings are 2px in every style, drawn outside controls and inset on list rows, using the `edge.focus-offset` token. Selection leaves geometry intact. Narrow Web shares the style contract. Below 600px, Bot mode opens the sidebar as a modal drawer and shared dialogs as bottom sheets. Settings retains its full-screen list and detail views. At 600px the sidebar docks beside the conversation, and at 840px the expanded shell can use the native sidebar or the workspace when qualified. Native apps use their own platform controls with shared colours.

Why: Independent axes let a Human change the accent without replacing the layout language. Shared roles apply one choice across Panels and let contrast checks exercise every shipped combination.

Enforced by: [style, mode and preset contrast](../../packages/client/test/tobs-tokens.test.ts), [Client Appearance persistence](../../packages/client/test/appearance.test.ts), [token and line rules](../../scripts/check-design-tokens.mjs).

## The Roster opens conversations

<a id="adr-0029"></a>

Selecting a PersonaBot opens its Human DM. The conversation is the primary place to ask for work and receive reports. The Sessions panel provides separate scoped inspection of Assignments and other execution records. Group Channels have their own chat and scope-specific Panels.

Why: Humans can ask one Bot for several lines of work in one conversation, while retaining access to individual executions when they need to inspect them.

Enforced by: [Bot mode entry and Channel navigation](../../packages/client/test/bot-panel-entry.test.ts), [Sessions projection](../../packages/client/test/sessions-entry.test.ts), [Bot DM contract](../../packages/core/test/bot-dm.test.ts).

## Roster arrangement is durable and hiding is reversible

<a id="adr-0031"></a>

Host-owned Roster arrangement records pins, section membership, mixed loose/section placement and hidden Channels. Sections have manual or inherited sort policy. Recent sorting uses latest visible activity within loose runs and applicable sections. Pinning and hiding preserve underlying placement. Channel membership, execution, readability and history keep their domain owners.

Why: New and returning Clients should see the same arrangement. Keeping placement when a Channel is hidden or pinned lets the Human restore it without reconstructing the old order.

Enforced by: [Roster persistence](../../packages/core/test/roster-store.test.ts), [ordering](../../packages/client/test/roster-order.test.ts), [Roster bridge](../../packages/core/test/roster-bridge.test.ts).

## Channel sidebar contributions have a stable scope

<a id="adr-0053"></a>

The Client registry exposes ordered, disposable Channel-scoped entries with stable IDs and applicability. In wide Bot mode, compatible content entries contribute Dock Panels. The narrow responsive path exposes scope-appropriate entries through Channel navigation. Settings entries use the [Channel settings dialog](#adr-0183).

Why: Independently installed plugins can contribute controls without importing the conversation shell. Applicability follows the selected Channel and its owners.

Enforced by: [sidebar registry and scope](../../packages/client/test/channel-sidebar.test.ts), [Dock Panel registration](../../packages/client/test/dock-panels.test.ts).

## Bot Settings owns product-wide presentation

<a id="adr-0056"></a>
<a id="adr-0153"></a>

Bot Settings is a Client-owned dialog with registered sections, stable section IDs and a responsive section picker. The DSH Settings contribution opens that dialog. A product command or feature can request a specific section. PersonaBot and Channel configuration use their scoped dialogs.

Why: Product settings need their own navigation and deep links while retaining the existing preference and feature owners.

Enforced by: [Bot Settings sections](../../packages/client/test/bot-settings.test.ts), [DSH Settings handoff](../../packages/client/test/dsh-bot-settings-item.test.ts), [responsive Settings](../../packages/client/test/settings-zoom-responsive.test.tsx).

## Settings sections declare their environment

Each Bot Settings section is listed once in the Client settings catalog. The entry gives the section's glyph, its label key and its environment: `device` when it is stored only in this browser or desktop app, `host` when it is stored on the Host being configured. It also gives who may open the section (`read`), who may change it (`write`) and which `deepseekbot` commands read and change it. The entries and the access rule live in `host-client/src/shared/settings-catalog.ts`; the Client adds the glyph and label. `deepseekbot settings-catalog` reads the same entries with the same rule, so its answer for a member is the set of pages that member sees. `pnpm lint` refuses an entry without a command or a tracked issue. The sidebar groups, the save-location caption, the section glyphs, the App preferences search and Team member visibility all read the catalog. A remote Host's notification choices are stored in this browser, so they appear under This device as Notifications · that Host's name. A section belongs to one environment. A device-local section is not given Host writers, so window zoom sits in Appearance and each Host's look in Host looks, both under This device. The Bot icon is a device preference and sits in Appearance. An unlisted plugin section is treated as an Owner-only Host section. For a Team member, a section the member cannot read is hidden, and a section they can read but not change is shown read-only with the permission it needs. A read-only section locks only the controls that write that Host; controls that read, navigate or act for the viewer stay usable. The audience comes from the selected environment's Team view, so a remote Host's pages follow the member's permissions on that Host; that remote view never replaces this page's own identity. The Owner passes every check. The sidebar lists the Host being configured first, then This device. A page may show several sections as tabs (Models: model configuration and providers); each section keeps its own id, access, pin and deep link, so a page shows only the tabs the viewer may read. Collaboration settings (auto-accept invites, the Bot hop limit) sit with IM apps. Settings → Team keeps a status summary, the way into the Team workbench and personal account rows; the workbench holds Team management. Search finds a renamed page by its former name. The remaining Settings by environment slices are tracked in #4198.

Why: the sidebar showed device-local rows under the Host and a Host row on a page labeled This device only. Before #4198 the grouping, glyphs and member list were three separate tables.

Enforced by: [settings catalog](../../packages/client/test/settings-catalog.test.ts), [Bot Settings sections](../../packages/client/test/bot-settings.test.ts).

## Display preferences belong to the device

The send key, message and Session display choices, streamed replies, motion, the Bot icon and the pinned Settings pages are stored in this browser or desktop app and are never written to the Host. A browser with no record copies the Host's non-default values once, when the Host first answers; a choice already made on the device wins over the copy. After that the Host's fields no longer affect this Client. They stay in the Host schema for one release, unchanged, so an older Client keeps working with the values they had, and a Host without them works too. Downgrading shows the Host's values again; choices made after the upgrade stay in the browser and return on the next upgrade. A Team member needs no Host permission for them, and the pages for them appear to every viewer under This device.

Language is not one of them. DSH's locale service has one write entry, which always stores the choice on the Host, and it takes the Host's value back on every settings update. A device language needs support in DSH.

Why: one person's send key and display choices changed them for everyone on the Host, and a member could not change them at all. The choice of the device over the account is Vain's (#4198, D1).

Enforced by: [device preferences](../../packages/client/test/device-preferences.test.ts) (for any earlier, copied and later values, the device keeps its own and the Host is never written).

## Profile detail occupies the Messages panel and preserves Channel context

<a id="adr-0085"></a>

The Channel header and Roster can open Profile detail in Messages, bringing the panel into view when necessary. Back or Escape returns to chat. Profile Cards consume registered read models for the applicable PersonaBot or Group.

Why: Keeping Profile detail inside Messages keeps navigation attached to the active conversation and makes room for identity and activity cards.

Enforced by: [PersonaBot Profile](../../packages/client/test/personabot-profile.test.ts), [Channel Dock](../../packages/client/test/channel-dock.test.tsx).

## Profiles show portable identity and activity

<a id="adr-0138"></a>

The PersonaBot Profile shows editable identity such as name, Avatar, banner, tags and bio, plus read-only activity. The Group Profile shows its own identity and activity. Sharing exports portable data. Model, wake, connector and access controls live in Channel settings.

Why: Showing the data that travels with a Bot makes the sharing boundary visible. Operational controls have a separate scope and authority.

Enforced by: [Profile](../../packages/client/test/personabot-profile.test.ts), [banner persistence](../../packages/core/test/bot-banner.test.ts), [Channel settings](../../packages/client/test/channel-settings.test.ts).

## Window Companions observe qualified activity and committed output

<a id="adr-0144"></a>

Window Companions render the selected PersonaBot's appearance in the Host window using shared Activity facts and a visibility-scoped read feed of committed Bot output. A fresh observation starts at the current baseline. Short reconnect can recover bounded output after that baseline. Playback, cards, movement and collapse are Client resources, independent of Channel pins and Bot execution.

Why: A companion can continue across Client pages without becoming an execution authority or an independent message store. A bounded observation feed keeps its selected-Bot visibility from turning into general Channel access.

Enforced by: [scope and feed](../../packages/client/test/companion-channel-scope.test.ts), [recovery](../../packages/client/test/companion-recovery.test.ts), [archival and deletion](../../packages/core/test/companion-lifecycle.test.ts).

## Companion requests use the same live decision owners as chat

<a id="adr-0150"></a>

Companions project current Tool Approval and formal question requests from their owners. A qualified live target can use the same controls without selecting the source conversation. Settlement, cancellation, disconnection or unpinning reconcile the presentation without creating a second request or decision authority.

Why: A Human should be able to unblock a Bot from the companion. Reusing the request owners prevents stale history and competing presentations from settling a request twice.

Enforced by: [companion approvals](../../packages/client/test/companion-approval.test.ts), [companion questions](../../packages/client/test/companion-question.test.ts).

## Channel settings is a scoped dialog

<a id="adr-0183"></a>

Channel configuration registers as settings sections for the selected Channel. An attention probe can lead the Human to a section that needs action. The dialog uses the same responsive shell as Bot Settings. Operational reads and writes stay with the relevant Host features.

Why: The Humans' monitoring Panels stay visible while they work. Configuration gets room for its own controls and uses an explicit Channel scope.

Enforced by: [settings registration](../../packages/client/test/channel-sidebar-settings.test.ts), [Channel settings behaviors](../../packages/client/test/channel-settings.test.ts).

## Diagnostic Bundles are scoped, redacted local exports

<a id="adr-0185"></a>

A Diagnostic Bundle exports a bounded closure of Channel, Inbox and owned Session facts around a selected message range. A read-only Host owner collects and applies best-effort redaction. The download uses the same bounded artifact as the preview. The Human controls any sharing. The bundle excludes Memory and Workspace files, attachment bytes, settings values and credentials.

Why: Debugging a delivery can require both Channel facts and execution traces. A range and preview expose the relevant evidence without requiring a full Profile Backup or automatic upload.

Enforced by: [collection, redaction and download](../../packages/core/test/diagnostic-bundle.test.ts), [Client diagnostic export](../../packages/client/test/diagnostic-bundle.test.ts).

## The wide workspace is dockable and responsive

<a id="adr-0203"></a>

Qualified wide Bot mode uses Dockview for the Control Rail, Channel list, Messages and global Panels. Simple and Advanced are saved desktop choices. Narrow Bot mode uses single-column navigation. The scoped shell adapter releases native sidebar space only on recognized frames and restores shell geometry and shortcuts on exit. Channel selection preserves the workspace and its unrelated Panels. The public Dock Panel registry supports additive, disposable contributions through native Client plugin composition.

Why: Docking lets Humans arrange one workspace without changing which Channel or Host executes work. A scoped adapter preserves the native shell outside Bot mode and across unsupported layouts.

Enforced by: [Dock registrations](../../packages/client/test/dock-panels.test.ts), [workspace layout](../../packages/client/test/workspace-layout.test.ts), [responsive mode](../../packages/client/test/mobile-bot-panel.test.ts), [Channel Dock](../../packages/client/test/channel-dock.test.tsx).

## Sessions has one panel with explicit query scope

<a id="adr-0220"></a>

In a PersonaBot DM, Sessions follows that Bot. In a Group, Current channel is the default and an accessible member can be selected explicitly. An invalid selection clears to Current channel. The scope changes the query only and preserves original Session ownership and reporting. It does not enable other Bot-only panels.

Why: One panel avoids presenting Channel Assignments and Bot Sessions as different execution systems. Explicit scope makes it possible to inspect another Bot without changing the conversation's authority.

Enforced by: [Sessions scope and selection](../../packages/client/test/sessions-entry.test.ts), [Assignment work projection](../../packages/client/test/assignment-work.test.ts).

## Global and Channel workspaces own placement independently

<a id="adr-0221"></a>

The Global workspace contains the Control Rail, global Panels and one Messages panel. Messages owns the active Channel workspace and its applicable child Panels. Hiding Messages hides its children while retaining their state. A scoped shortcut can reopen its parent and target without changing execution. Bot-only children require an applicable DM and remain unavailable in Groups.

Why: Closely related content moves together, and Control Rail and Messages controls communicate their scope. Local presentation changes should preserve resource ownership and read authorization.

Enforced by: [workspace preference migrations](../../packages/client/test/workspace-layout.test.ts), [Channel subpanel applicability and shortcuts](../../packages/client/test/channel-dock.test.tsx).

## The Channel workspace saves a proportional split tree

<a id="adr-0222"></a>

Each stable Channel ID has split geometry with a fixed axis, proportional allocation and leaves for message content and subpanels. Closing a leaf projects it out while preserving its placement. Moving a leaf retains its mounted content. Legacy side and fraction records seed equivalent positions.

Why: Splitting relative to siblings supports ordinary rows and columns. A stable content instance preserves drafts and ongoing reads while geometry changes.

Enforced by: [split geometry and move](../../packages/client/test/channel-dock-layout.test.ts), [workspace migration and persistence](../../packages/client/test/workspace-layout.test.ts).

## Plugin Panel instances own explicit bindings

<a id="adr-0234"></a>

Native Plugins contribute Panel implementations. An independently placed instance can retain an explicit Bot or Channel binding across conversation changes. Inside Messages an applicable Panel follows the active Channel. The Panel is a Consumer of domain-owned data and notifications, and its installation or binding creates no access. Required shell roles and fallback remain under shell composition.

Why: Separate registration, instance and binding lifetimes let the same implementation be reused without copying persistent state or introducing a second plugin runtime.

Enforced by: [fixed bindings and plugin reload](../../packages/client/test/panel-instances.test.ts), [registration lifetime](../../packages/client/test/dock-panels.test.ts).

## Appearance is Client-local and paint is scoped

<a id="adr-0236"></a>

The browser or Desktop Client owns the versioned appearance preferences, independent of the Host and Bot identity. Tobs paints only its own surfaces. Header and Body materials resolve field by field from the functional Panel override, mode default and applicable style layer. Nested Panels resolve independently. Wallpaper lives in a separate Client-local media record. A failure after preference reset but before wallpaper removal is reported as partial success.

Online CLI requests select an explicit Client and carry the observed revision for writes. The Host relay uses an ephemeral registration bound to Connection admission and rechecks authority at delivery. The Client asks for one command at a time using short authenticated HTTP polls. A dedicated Worker schedules the polls. A page timer takes over if the Worker is unavailable or misses a tick, after allowing a queued tick to run. Commands stay pending until acknowledged or expired, with one delivery attempt. A delivery timeout after dispatch requires a fresh read before retry. The relay keeps no durable appearance mirror.

A new Host keeps the legacy long poll idle and returns `appearance-client-unavailable` to callers targeting an older tab. Reload that tab to accept appearance commands. A new Client uses the held poll on an older Host. On plain HTTP with DSH 0.2.2-rc.1, plugin events still use one persistent connection per loaded tab. Four tabs reliably became responsive in Chrome after startup or session restore. Starting five tabs at once can stall. Six loaded tabs can fill the pool.

Why: Appearance belongs to the device where it is viewed. Scoped paint and explicit targets prevent changes to the native shell or a different Client, while revision and storage refusals preserve the owner's accepted state.

Enforced by: [Client appearance storage](../../packages/client/test/appearance.test.ts), [scope](../../packages/client/test/appearance-scope.test.ts), [nested materials](../../packages/client/test/appearance-nested.test.tsx), [wallpaper recovery](../../packages/client/test/appearance-recovery.test.ts), [explicit Client relay](../../packages/core/test/appearance-control.test.ts), [package boundaries](../../scripts/check-package-boundaries.mjs).

## Desktop whole-window zoom is owned by the Client

<a id="adr-0237"></a>

The desktop zoom owner persists a device-local default and the primary window's current level. Root CSS zoom scales the Client, and Dock geometry compensates in local units while native window chrome keeps its viewport footprint. The native shortcut registry owns input. The optional macOS/Windows theme adapter leases shortcut ownership after the exact product-carried payload passes setup checks. Setup uses the existing Profile writer lock after Desktop quits.

Explicit online CLI delivery uses ephemeral Client leases and revision checks. Ordinary Web continues to use browser zoom. Setup admission and native interaction qualification have separate evidence.

Why: One zoom owner coordinates window presentation and native shortcuts without changing DSH's Host settings. Versioned payload validation limits the scope of the compatibility adapter.

Enforced by: [zoom preferences](../../packages/client/test/window-zoom.test.ts), [Dockview geometry](../../packages/client/test/dock-zoom-geometry.test.ts), [desktop setup](../../scripts/test/desktop-zoom-setup.test.mjs), [explicit Client relay](../../packages/core/test/window-zoom-control.test.ts).

## Card and context invalidations follow roster visibility

<a id="adr-0357"></a>
_Formerly ADR-0357 (#4609)._

Approval and question cards render in conversation history, Activity and the Window Companion, but the selected Channel stream follows only the open conversation. The Host therefore sends the application-defined `resource/changed` frame (`RESOURCE_CHANGED_EVENT`) on the authenticated roster stream. Approval and question invalidations carry a Channel and message ID, and the Host checks that the recipient can see the actionable request, again before sending a queued frame. Bot context invalidations carry a Bot slug and go to its active owner. The frame only says what changed: every mounted surface rereads current state through the existing snapshot methods, and a reconnect takes a fresh snapshot. There is no replay history; a missed signal recovers through the existing slow, visibility-aware refresh.

Why: an Assignment's execution could change while its card stayed mounted in another view and showed a stale state. Reusing the roster stream and the snapshot readers added no second state owner and kept visibility checks on the Host.

Enforced by: [card and context live updates](../../packages/core/test/card-context-live.test.ts), [Host resource events](../../packages/core/test/resource-live.test.ts), [Client resource events](../../packages/client/test/resource-live.test.ts).
