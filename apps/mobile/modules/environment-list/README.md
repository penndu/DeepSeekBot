# Android environment sheet list

Local Expo UI extension that draws the whole list of the Android environment (Host) sheet as one
Compose view (#6145). `src/ui/shell/environment-sheet-list.android.tsx` renders one
`EnvironmentListView` inside the sheet's Expo UI `Host`.

Why it exists: every `@expo/ui` element is its own `ExpoComposeView`, an Android view that React
Native creates, mounts with `addView` and lays out, and Compose then reads back as a child. A list
built from `ListItem`s, their slots, `Text`, `Box`, `BadgedBox` and `IconButton` cost about fifteen
views per row; mounting it was one 131 ms frame on a Samsung. A view per row still paid the
`ComposeView` set-up and a React Native layout per row (151 ms). This view takes the whole list as
one props object, so React Native creates one view and Compose composes the list once.

- **Model.** `sections` (key, optional title and footer, rows). A row carries its title, detail,
  status dot, tiles, optional leading icon or Material symbol, count badge, check, busy, chevron,
  ⋯ menu items, selection, whether it is enabled, its accessible label and test tag. JavaScript
  passes every colour and size from the design tokens in `colors` and `metrics`.
- **List.** A Compose `LazyColumn` of section headings (or a gap for an untitled section),
  segmented Material 3 `ListItem` rows (`segmentRadii`) and footers, with stable item keys
  (`listEntries`).
- **Tiles and symbols.** A tile draws its initial or emoji as text, unscaled by font size. A
  Material symbol (a Host symbol, the cloud icon, menu icons) is text in the Material Symbols font
  that `expo-symbols` uses, looked up by name (`symbolFont`) from React Native's font manager after
  JavaScript loads it with `expo-font`; the font's ligatures turn the symbol's name into its glyph.
  Without the font the symbols are left out.
- **Menu.** The ⋯ `IconButton` opens a Material `DropdownMenu` anchored to it, entirely in Compose:
  ordinary actions first, destructive ones after a divider in the error colour. Opening it sends
  nothing to JavaScript.
- **Events.** `onRowPress` (`rowKey`) for an enabled row, `onMenuAction` (`rowKey`, `index`) for a
  chosen menu item.
- **Accessibility.** Each row is one TalkBack element with its label, a button, or a selectable
  choice with its state; texts and tiles inside are cleared. The ⋯ button is its own element.
  Section titles are headings. Test tags become resource ids.

A new Android development build is required. CI tests `:environment-list:testDebugUnitTest`.
iOS keeps its SwiftUI `Form` rows.
