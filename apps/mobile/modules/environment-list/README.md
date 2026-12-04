# Android environment sheet rows

Local Expo UI extension that draws one row of the Android environment (Host) sheet as a single
Compose subtree (#6145). `src/ui/shell/environment-sheet-list.android.tsx` renders one
`EnvironmentRowView` per row inside the sheet's `LazyColumn`.

Why it exists: every `@expo/ui` element is its own `ExpoComposeView`, an Android view that React
Native mounts with `addView` and lays out separately. A row built from `ListItem`, its slots,
`Text`, `Box`, `BadgedBox` and `IconButton` cost about fifteen of them, and mounting the list
produced a 131 ms frame on a Samsung (Perfetto: `mountViews` with 48 `UPDATE_LAYOUT`s and
7 recompositions in the first measure). This view takes the whole row as one props object, so
React Native mounts one view per row and Compose recomposes it once.

- **Look.** A Material 3 `ListItem` in the segmented settings group: large corners at the group's
  ends and small ones inside (`segmentRadii`), the segment gap above every row but the first. The
  container takes `colors.fill`, or `colors.selectedFill` with `selectedText` when `selected`.
  JavaScript passes every colour and size from the design tokens, so the view sets none of its own.
- **Leading.** `leadingIcon` (`add`, `open`) draws a bundled vector icon. Otherwise `tiles` draws
  one or more Host tiles (ring, padding, rounded fill and the initial or emoji, unscaled by font
  size, overlapping by `metrics.overlap`). A tile whose look is a Material symbol renders the
  React Native child in slot `glyph-<index>`; a row whose leading view is React Native (the cloud
  icon) uses slot `tile`. `badge` wraps the tiles in a Material `BadgedBox`; there is no badge, and
  no dot, without one.
- **Supporting line.** `detail`, with an optional status dot.
- **Trailing.** A check, the Material 3 Expressive `LoadingIndicator` (`busy`), a chevron and the ⋯
  `IconButton` (`menuLabel`), in that order. The menu itself is React Native's: JavaScript renders
  it into slot `menu` only while it is open, anchored over the ⋯ button.
- **Events.** `onRowPress` with `target` `row` (only when `enabled`) or `menu`.
- **Accessibility.** The row is one TalkBack element with `accessibilityLabel`, a button, or a
  selectable choice with its state when `selected` is set; the texts and tiles inside are cleared.
  The ⋯ button is its own element named `menuLabel`. `rowTestID` becomes a resource id.

A new Android development build is required. CI tests `:environment-list:testDebugUnitTest`.
iOS keeps its SwiftUI `Form` rows.
