# Android Material Expressive controls

Local Expo UI extension for the Material 3 Expressive pieces SDK 58 Expo UI does not expose
([Extending with Jetpack Compose](https://docs.expo.dev/guides/expo-ui-jetpack-compose/extending/)).
It renders inside `<Host>`, so it takes the Host's theme ([ADR-0266](../../../../docs/decisions/mobile-ui.md#adr-0266)).

- `ExpressiveIconButton` (#5861): a filled or plain icon button whose shape morphs while pressed,
  with `IconButtonDefaults.shapes()`. Reduce Motion uses the standard motion scheme.
- `ExpressiveCheckableMenuItem` (#5853): a menu item that toggles and keeps the menu open, announced
  as a checkbox. Its children are the mark of the checked state.
- `ExpressiveReactionGroup` (#5854): rows of connected emoji toggle buttons for the message menu.

Screens use them through `MaterialIconButton`, `MaterialMenuGroup` and `MessageReactionGroup`, which fall back to Expo UI
controls when the installed client has no such module. A new Android build is required to see it. It adds no
dependency, permission or iOS code. CI compiles it with `:material-expressive:testDebugUnitTest`.
