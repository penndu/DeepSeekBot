package expo.modules.materialexpressive

import org.junit.Assert.assertEquals
import org.junit.Test

class IconButtonKindTest {
  @Test
  fun noContainerColourMeansAPlainButton() {
    assertEquals(IconButtonKind.Plain, iconButtonKind(null))
  }
}
