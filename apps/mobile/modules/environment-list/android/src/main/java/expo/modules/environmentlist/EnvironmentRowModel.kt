package expo.modules.environmentlist

/** Corner radii of one row in a segmented settings group: large at the group's ends, small inside. */
data class SegmentRadii(val top: Float, val bottom: Float)

fun segmentRadii(first: Boolean, last: Boolean, outer: Float, inner: Float): SegmentRadii =
  SegmentRadii(if (first) outer else inner, if (last) outer else inner)

/** The gap above a row: none for the first row of a group, the segment gap otherwise. */
fun segmentGapAbove(first: Boolean, gap: Float): Float = if (first) 0f else gap

/** How a row reacts to a tap: not at all, as a plain button, or as a selectable choice. */
enum class RowPress { None, Click, Select }

fun rowPress(enabled: Boolean, selected: Boolean?): RowPress =
  when {
    !enabled -> RowPress.None
    selected == null -> RowPress.Click
    else -> RowPress.Select
  }

/** Slot name of the React Native glyph for the tile at [index] (a Material symbol). */
fun glyphSlot(index: Int): String = "glyph-$index"
