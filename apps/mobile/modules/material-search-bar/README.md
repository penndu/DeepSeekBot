# Android Material search app bar

Local Expo UI extension wrapping Compose Material 3 `SearchBar` and `ExpandedFullScreenSearchBar`
with one shared `SearchBarState`, registered with `ExpoUIView` and rendered inside `<Host>`.

Collapsed, it is an invisible bar as large as the button that opens it (`anchorWidth`,
`anchorHeight`), which gives Compose the place to grow from (#5860). `open` expands it into Compose's
full-screen search dialog, which owns its motion, keyboard focus and predictive Back. Collapsing
clears the query. `reduceMotion` changes without motion.

The query streams to React as `onQueryChange`; React filters with the app's existing ranking and
sends the results back as plain records (`key`, `title`, `subtitle`, `initial`, `image`,
`dimmed`). `image` is a `file://` PNG from the device's avatar cache; Compose decodes it off the
main thread and draws it as the Chats row's 48dp rounded square, with `initial` as the fallback. Results render as
Material `ListItem`s inside the expanded surface, because that surface is a separate window that
React Native views cannot draw into. A pick sends `onPick` with the key and collapses the bar.

Colours come from the Host's Material theme seeded by the accent ([ADR-0266](../../../../docs/decisions/mobile-ui.md#adr-0266)); the view takes no
colour props. Host keeps its composition while React Native Screens detaches an inactive screen,
so the expanded search window collapses and is removed while the view is out of a window.

The older `material-search` module keeps the inline docked field for Activity and Marketplace; its
README explains why the state-based bar is not used for inline search.

A new Android development build is required. CI compiles and tests
`:material-search-bar:testDebugUnitTest`. iOS keeps its existing search.
