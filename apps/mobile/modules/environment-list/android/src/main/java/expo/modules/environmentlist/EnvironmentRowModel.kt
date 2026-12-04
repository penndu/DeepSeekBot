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

/** One item of the lazy list: a section's heading (or the gap of an untitled section), a row or a footer. */
sealed interface ListEntry {
  val key: String

  data class Heading(override val key: String, val title: String?) : ListEntry

  data class Row(
    override val key: String,
    val section: Int,
    val index: Int,
    val first: Boolean,
    val last: Boolean,
  ) : ListEntry

  data class Footer(override val key: String, val text: String) : ListEntry
}

/**
 * Flattens the sections into lazy-list items in display order, with stable keys: a row keeps its key
 * when rows around it change, so Compose reuses its composition.
 */
fun listEntries(sections: List<SectionRecord>): List<ListEntry> =
  sections.flatMapIndexed { section, record ->
    buildList {
      add(ListEntry.Heading("heading:${record.key}", record.title))
      record.rows.forEachIndexed { index, row ->
        add(
          ListEntry.Row(
            key = "row:${record.key}:${row.key}",
            section = section,
            index = index,
            first = index == 0,
            last = index == record.rows.lastIndex,
          ),
        )
      }
      record.footer?.let { add(ListEntry.Footer("footer:${record.key}", it)) }
    }
  }

/** How many list items to show next frame while the list fills in: [step] more, never more than [total]. */
fun nextShown(shown: Int, total: Int, step: Int): Int = minOf(total, maxOf(shown, 0) + step)

/** Menu item indices, ordinary actions first and destructive ones in their own group, as in the app's other menus. */
fun menuGroups(items: List<MenuItemRecord>): List<List<Int>> =
  listOf(false, true)
    .map { destructive -> items.indices.filter { items[it].destructive == destructive } }
    .filter { it.isNotEmpty() }
