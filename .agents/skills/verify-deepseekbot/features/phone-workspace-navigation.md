# Mobile workspace history

## Sources

- `apps/mobile/src/ui/shell/{native-workspace-navigation,workspace-navigation,workspace-panel-root}.ts`
- `apps/mobile/src/ui/shell/environment-sheet{,-rows,-list,-list.android}.tsx`
- `apps/mobile/modules/environment-list/android/src/main/java/expo/modules/environmentlist/EnvironmentRow.kt`

## Terms

- Environment sheet
- Environment Scope

## Sub-features

Explicit Computer/All/Cloud workspace selection, stale account-route cleanup and retained tab roots (#2800; parent #2791).

## How to get to it (user POV)

Open the Environment sheet from the first row of Settings and choose another Computer or Cloud workspace. To check retained history, first visit a DM and its Bot Profile, then go to Settings before opening the sheet. Use two paired QA Hosts and two Cloud accounts/Organizations. Ordinary Channel entry remains scoped navigation; changing the source for a notification must not reset its return path.

## Driving it with verify-app

Use the assigned Windows/Android or Mac/iOS shared device lane. Do not boot a private device or modify the shared QA Host outside its owner-cut batch.

1. From a DM with a Profile page above it, go to Settings and select another Computer from the Environment sheet. Confirm Chats shows that Computer and Back cannot revive the previous DM or sheet. Select All, then the same Computer twice; roots must not accumulate.
2. Repeat with a refused or unavailable workspace selection. The current usable page/history remains; inspect visible failure feedback and retry.
3. Switch Cloud Organization A to B repeatedly. There is one current Cloud list above the retained tab root. Header/native Back agree. Compare with existing #2186 platform/role acceptance; this slice does not replace its wider matrix.
4. While a Cloud selection is delayed, choose All or another Computer. Release the old response; it must not navigate. While a Host save is delayed, select a Cloud workspace; the old Host commit must not adopt afterward.
5. Log out or replace the account while old Cloud pages are in history. Account management stays usable; Back cannot revive old account pages. Unpair a Host and verify only that Host's routes are removed; valid routes for another Host survive.
6. Change only the selected current Host through a notification, or refresh a Cloud Organization/session with the same account. Confirm valid history is retained. Chats/Activity switching retains list position, filters and drafts; no whole-app remount or draft deletion is allowed.
7. Capture redacted before/after state and Back paths in light/dark and default/intermediate/maximum text sizes. Record Android hardware/predictive Back and TalkBack separately from iOS swipe/dismiss and VoiceOver. Keep native acceptance separate from source-test evidence.

8. On iOS and Android, drag the Chats list left and right, on and between rows. The page and the tab bar do not move, and no chat opens (#5957). Open a chat from its row: from the chat, left-swipe into Profile on iOS and right-swipe the Profile body back; choose Profile tabs through the native segmented control. Repeat under live Reduce Motion and at the three required text sizes in both themes.

9. On iOS, open Settings → Notifications on a task-only paired Host, receive and tap its genuine test notification, then return to Settings and open the Environment sheet. Unpair only that disposable Host from its ⋯ menu. Verify the removed Host is absent, all original pairings remain, and selecting an original Host works. A successful encrypted LAN revoke must not show the may-still-keep warning; a genuinely unreachable Host must retain that warning.

10. On Android (Release build), tap the environment name at the top left of Chats. The sheet slides up at once with its title, Add button and the standard loading indicator; its rows appear together once it is up, with no pause before the sheet appears (#6145). With Perfetto and `dumpsys gfxinfo` over five open/close cycles, no frame exceeds ~33 ms and p95/p99 are no worse than main; the sheet body is one Compose `Host` holding one `EnvironmentListView` (one React Native view for the whole list); the ⋯ opens its menu without closing the sheet, and the header ＋ appears with the list after the open transition. A Host with nothing pending or unread shows no badge dot. The sheet has no close × (#6146): tapping the drag handle does nothing; close it with TalkBack's Actions → Close on the handle (labelled “Drag handle”), swipe down, scrim tap and Back. Open a Host's ⋯ menu. Repeat with the model picker sheet: no close ×, a handle tap toggles half and full height, and TalkBack offers expand, collapse and dismiss on the handle. On iOS the environment sheet and model picker keep their close button.

## Gotchas

Source tests do not qualify native gestures or accessibility. Account cleanup removes only explicitly scoped routes; ordinary notification source selection must preserve the return path.

## Automated coverage

`apps/mobile/test/workspace-navigation.test.tsx` drives the production Environment selection owner and Cloud selection adapter through the installed Expo stack reducer. `apps/mobile/test/workspace-lifecycle.test.tsx` mounts the production root lifecycle hook and the Environment sheet, changes external account/Host snapshots and asserts actual retained routes and Back. `apps/mobile/test/environment-selection.test.ts` and bottom-navigation tests remain part of the focused run. `apps/mobile/test/environment-sheet-list-android.test.tsx` checks the Android sheet presents its header and loading indicator before the rows and lays every row in one Compose `Host`; `apps/mobile/test/sheet-screen-android.test.tsx` checks Android bottom sheets draw no close button and the handle carries a dismiss action.
