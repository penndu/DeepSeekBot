package expo.modules.environmentlist

import org.junit.Assert.assertEquals
import org.junit.Test

class EnvironmentRowModelTest {
  @Test
  fun roundsOnlyTheOuterEndsOfAGroup() {
    assertEquals(SegmentRadii(16f, 16f), segmentRadii(first = true, last = true, outer = 16f, inner = 4f))
    assertEquals(SegmentRadii(16f, 4f), segmentRadii(first = true, last = false, outer = 16f, inner = 4f))
    assertEquals(SegmentRadii(4f, 4f), segmentRadii(first = false, last = false, outer = 16f, inner = 4f))
    assertEquals(SegmentRadii(4f, 16f), segmentRadii(first = false, last = true, outer = 16f, inner = 4f))
  }

  @Test
  fun separatesRowsBelowTheFirst() {
    assertEquals(0f, segmentGapAbove(first = true, gap = 2f))
    assertEquals(2f, segmentGapAbove(first = false, gap = 2f))
  }

  @Test
  fun pressesAsAButtonOrAChoiceOnlyWhenEnabled() {
    assertEquals(RowPress.None, rowPress(enabled = false, selected = true))
    assertEquals(RowPress.Click, rowPress(enabled = true, selected = null))
    assertEquals(RowPress.Select, rowPress(enabled = true, selected = false))
  }

  @Test
  fun flattensSectionsInOrderWithStableKeys() {
    val sections = listOf(
      SectionRecord("computers", "Computers", "Pair more", listOf(RowRecord("all"), RowRecord("a"), RowRecord("b"))),
      SectionRecord("manage", null, null, listOf(RowRecord("services"))),
    )
    assertEquals(
      listOf(
        ListEntry.Heading("heading:computers", "Computers"),
        ListEntry.Row("row:computers:all", 0, 0, first = true, last = false),
        ListEntry.Row("row:computers:a", 0, 1, first = false, last = false),
        ListEntry.Row("row:computers:b", 0, 2, first = false, last = true),
        ListEntry.Footer("footer:computers", "Pair more"),
        ListEntry.Heading("heading:manage", null),
        ListEntry.Row("row:manage:services", 1, 0, first = true, last = true),
      ),
      listEntries(sections),
    )
  }

  @Test
  fun revealsAFewItemsPerFrameUpToTheTotal() {
    assertEquals(2, nextShown(0, 17, 2))
    assertEquals(17, nextShown(16, 17, 2))
    assertEquals(3, nextShown(5, 3, 2))
  }

  @Test
  fun preloadsOnlyClassesThatExist() {
    preloadEnvironmentList()
    val missing = PRELOADED_CLASSES.filter { name ->
      runCatching { Class.forName(name, false, EnvironmentListModule::class.java.classLoader) }.isFailure
    }
    assertEquals(emptyList<String>(), missing)
  }

  @Test
  fun groupsDestructiveMenuItemsLast() {
    val items = listOf(
      MenuItemRecord("Unpair", destructive = true),
      MenuItemRecord("Connection"),
      MenuItemRecord("Customize"),
    )
    assertEquals(listOf(listOf(1, 2), listOf(0)), menuGroups(items))
    assertEquals(listOf(listOf(0)), menuGroups(listOf(MenuItemRecord("Customize"))))
  }
}
