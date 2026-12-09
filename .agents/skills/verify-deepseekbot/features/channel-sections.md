# Tobs channel groups

## Sources

- `packages/core/src/roster/**`
- `packages/client/src/client/{roster,roster-config,roster-migration,roster-order,section-management}.{ts,tsx}`
- `packages/host-client/src/roster-sorting.ts`
- `packages/core/src/features/personabots/roster-methods.ts`
- `packages/client/src/client/features/personabots/bridge.ts`

## Terms

- Channel section
- Pinned section (置顶分区)
- Section order (区块顺序)
- 未分组 (Ungrouped)
- Roster

## Sub-features

- Create a channel group from the sidebar add menu or a channel move menu.
- Rename or delete through the group header ellipsis, right-click or Shift+F10 menu.
- A pending create/rename/delete blocks repeated submission. A refused or failed request keeps the dialog and name for retry.
- Delete removes only the arrangement: channels remain visible outside groups, and the active conversation remains selected.
- Creating a group and moving channels are separate outcomes. Failed movement keeps the created group and shows the sidebar failure message.
- All environments shows one Pinned section above the recent Channels. Each Host keeps its own pin order and Channel identity.
- With no other computer paired, All lists only This Host, so it keeps This Host's groups, pins, drag and the create-group menu item (#6272).

## How to get to it (user POV)

Enter Tobs mode. Use the sidebar add menu to create a channel group. Hover its header for the ellipsis, or right-click the header, then choose Rename or Delete. The delete confirmation explains that channels are retained.

## Driving it with verify-app

Launch a task-owned Host and pass doctor. Use `sectionCreate`, `channelAssign` and `rosterGet` through `verify-app rpc` to seed two groups and channels, then operate the real sidebar with `verify-app shot --bot-mode`.

1. Create and rename a group, including a trimmed name and a duplicate display name. IDs distinguish duplicate names. Whitespace-only input cannot submit.
2. Delete a populated group while another conversation is selected. Verify its channels remain, the selected conversation stays open and `rosterGet` no longer contains the deleted group. Repeat for an empty and the last group.
3. Repeat deletion against the stale ID: it is harmless. Renaming or moving to a removed ID is refused. Restart the same task Host and confirm the group stays deleted.
4. In a task-only browser fault harness, delay or fail only the section mutation RPC: repeated Enter must issue one request; failure keeps the dialog and draft; retry success closes it. Restore the transport and confirm canonical state. Never inject faults into a shared Host.
5. Create a group from a channel move menu, then fail only the movement. The new group stays, the creation dialog closes and a failure banner appears. Retry movement to the existing group, not creation.
6. Pin two local Channels and compare their order in This Host and All environments. With a paired Host that has pins, verify its pins appear in the same section with their source labels and are not repeated below it. Unpin a local Channel from All environments and verify it returns to the recent list without changing scope. Read `rosterGet` to confirm it was removed from the saved pins.
7. On a fresh browser profile with no paired Host, open the wide desktop sidebar: the environment picker reads All, and the seeded groups show their headers and channels. `roster` (CLI) lists the same group membership.

The focused suites are `section-management.test.ts`, `bot-sidebar.test.ts`, `roster-store.test.ts`, `roster-bridge.test.ts` and `roster-database.test.ts`. Test evidence does not replace the browser path.


The Roster uses a separate toggle, sort menu button and create menu button for each section. Tab between all three and use Enter or Space on each button. Enter on a menu button must open its own menu while the section stays expanded. With the toggle focused, Shift+F10 opens the section menu, and Escape restores focus. Compare expanded, collapsed and selected states in light and dark. A compact window uses the sidebar sheet layout, while a collapsed rail is exercised where the shell offers it.

## Gotchas

These are Tobs channel groups, not native DSH Workspace or Session folders. Duplicate names are permitted; there is no product-defined maximum name length. Native `session-maybe` Slot adapter failures observed when opening empty Group conversations are unrelated shell failures: save observe/console evidence, and do not claim those views passed.
