# Phone Sessions navigation style and landing

## Sources

- `apps/mobile/src/features/sessions/{session-landing,session-drawer-navigation,drawer-root,drawer-session-screen,session-prefetch,last-session}.ts`
- `apps/mobile/src/features/sessions/session-swap.tsx`
- `apps/mobile/src/ui/chat/session-detail-screen.tsx`
- `apps/mobile/src/features/sessions/{session-list-screen,session-drawer-panel,new-session-screen,session-options-menu,session-options-menu.ios}.tsx`
- `apps/mobile/src/ui/shell/{filter-options,host-session-options,activity-filters}.tsx`
- `apps/mobile/src/features/sessions/session-drawer.{android,ios}.tsx`
- `apps/mobile/src/ui/shell/{bottom-navigation,bottom-navigation.ios,tab-stack}.tsx`
- `apps/mobile/modules/session-drawer/ios/SessionDrawerModule.swift`
- `apps/mobile/modules/dismissible-drawer/android/src/main/java/expo/modules/dismissibledrawer/SessionDrawer{View,ContentGate}.kt`
- `apps/mobile/app/(tabs)/(sessions)/{sessions,new-session}.tsx`
- `apps/mobile/src/ui/interface-settings.tsx`

## Terms

- Sessions tab
- Session navigation style
- Session drawer
- New Session screen

## Sub-features

- `stacked`: in Stacked style the Sessions tab root is the Session list (the drawer's rows, Filter and sort, Search under the header, ✎ for the Host Owner). A Session is pushed with Back · name capsule · ✎; ✎ in the list pushes the New Session screen with Back; ✎ in a Session replaces it with the New Session screen. No drawer and no edge swipe.
- `settings`: Settings › This phone › Sessions (only while the Sessions tab is on) has Session navigation style (Drawer / Stacked), On launch (New Session / Session list / Last Session) and Returning to Sessions (Stay where you were / New Session / Session list). All are kept on the phone only.
- `switch`: changing the style needs no restart and keeps the open Session. With Returning to Sessions on Stay where you were, going back to Sessions shows it with the other style's header; with New Session or Session list, that destination is shown instead.
- `landing`: the first entry to Sessions after a cold launch follows On launch, later entries from another tab follow Returning to Sessions. In Drawer style, Session list is the New Session screen with the drawer open. Re-tapping the selected Sessions tab goes to the root.
- `drawer pick`: in Drawer style, tapping a Session (or New Session) in the drawer starts the close at once; the picked Session replaces the current one with no slide: instantly on Android, with a 150 ms cross-fade on iOS. Picking another Session from a Session keeps the same screen and switches it in place: the old Session (header, body and Composer) stays fully drawn while the picked one is rendered hidden behind it, and both swap in one frame once the picked Session's list has laid out its newest rows (or shows an error, offline note or empty state). Only if that takes longer than 1.5 s does the picked Session show with its loading indicator. A Session read before in this app run opens from its last transcript (kept in memory per Host and Session, last 20) and then reconciles with the Host, and New Session shows a screen rendered ahead of time; from New Session, a picked Session is filled in behind it and shown once drawn. While the drawer closes, the picked Session's transcript is read (up to 400 ms) so it opens with content, not the loading state, even on the first switch after launch. A Composer draft is not kept across a switch (same as before). Sending from New Session always opens the created Session with its first message, never the hidden preloaded one. Back from a picked Session behaves as before (it does not walk through earlier picks). No native header with a route name (such as "sessions") ever shows.
- `drawer layer`: the drawer is a full-screen overlay above the tab bar; its scrim dims the tab island (Android) or tab bar (iOS) and the panel covers it, with no see-through overlap while dragging.
- `filter sheet`: the drawer's Filter and sort button (Android and Web) opens a bottom sheet with the same content as the Activity filter drawer: muted group headings (Sort by, Source, Bot Sessions), radio rows on segmented raised groups, and **Reset all** at the end, which goes back to Last human turn, All sources and Bot Sessions shown. A choice applies at once. On Android the sheet has the drag handle and no ✕, and its list scrolls before the sheet drags. iOS keeps its pull-down menu, which ends with **Reset all**.
- `drawer refresh`: the drawer's pull-to-refresh spinner rests under the drawer header, never at the very top of the screen.
- `android drawer swipe`: a rightward horizontal drag from the leading edge of a wide code block or table opens the drawer. A drag that started with the block or table scrolled can return it to the leading edge. The drawer can take the next swipe after the finger lifts.

## How to get to it (user POV)

Turn on the Sessions tab in Settings › This phone, then use the Sessions section under it.

## Driving it with verify-app

Use the designated [shared device QA runner](../../../../docs/agents/device-qa.md). Pair the app with a task-owned `verify-app` Host that has two native Sessions (create them with `deepseekbot session-create`, OpenCode Go only).

1. Drawer (default): tap Sessions, open a Session from the drawer, then in Settings choose Stacked. Tap Sessions: the same Session shows Back · capsule · ✎, and Back shows the Session list.
2. In Stacked, tap a row (pushed with Back), tap ✎ in the list (New Session with Back), then switch back to Drawer and confirm the open Session becomes the root with ☰.
3. For each On launch choice, terminate the app, relaunch, and tap Sessions. Last Session opens the Session opened last in the Sessions tab.
4. For each Returning to Sessions choice, open a Session, go to Chats, then tap Sessions.
5. Re-tap the selected Sessions tab from a Session in each style: it returns to the root.
6. Capture Light/Dark and the maximum text size for the list and the Settings section.
7. On Android in Drawer style, open a Session with a wide fenced code block, a wide Markdown table, and enough text to scroll vertically. On each block, drag and fling right from the leading edge, then close the drawer with Back. Swipe left to scroll the block, swipe right to return it to the leading edge, and swipe right again to open the drawer. Position a wide block behind the Composer and drag a cursor or selection handle horizontally. The editor retains the drag and the drawer stays closed. Check vertical scroll starting on the block, Copy, the message long-press menu, and right swipes from ordinary message text and the empty New Session page.

8. Drawer style, Android and iOS, Light and Dark: open the drawer, tap another Session. The drawer starts closing on the tap (no wait for the Session to load) and the Session swaps in place with no slide (instant on Android, short cross-fade on iOS). Repeat with New Session. In a frame-by-frame screen recording, no frame is all blank (only the tab bar), a native header with a raw route name (for example "sessions"), or an empty body before the loading indicator. For a warm switch (both Sessions opened before in this run), count frames in a device-rate screenrecord: 0 frames may show the new header with an empty body or loading indicator, and the header and body change in the same frame.
9. Drag the drawer open slowly from a Session: the panel and scrim pass over the tab island / tab bar; no part of the bar shows through the panel. With the drawer open, the scrim covers the bar and tapping there closes the drawer.
10. In the open drawer, pull the list down: the spinner appears under the header row (environment chip and options), not over it or under the status bar.

## Gotchas

- Landing runs from the tab bar press, so a long-press tab menu choice opens its own target and counts as the first entry.
- Sessions opened outside the Sessions tab (Chats, notifications) are not remembered as the Last Session.
- Drive the Android drawer swipes in step 7 as slow finger pans (`agent-device` `gesture pan`, small move steps), not `adb shell input swipe`: its first move jumps past touch slop and hid #6140. With the drawer closed, a slow left pan on a wide block scrolls it and a slow left pan elsewhere stays with the page; a slow right pan on a scrolled block scrolls it back, and from its leading edge opens the drawer.
