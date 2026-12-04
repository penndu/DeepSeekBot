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
  fun namesOneGlyphSlotPerTile() {
    assertEquals("glyph-0", glyphSlot(0))
    assertEquals("glyph-2", glyphSlot(2))
  }
}
