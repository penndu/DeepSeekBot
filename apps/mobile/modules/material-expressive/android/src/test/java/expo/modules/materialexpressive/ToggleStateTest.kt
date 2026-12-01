package expo.modules.materialexpressive

import androidx.compose.ui.state.ToggleableState
import org.junit.Assert.assertEquals
import org.junit.Test

class ToggleStateTest {
  @Test
  fun checkedIsAnnouncedAsOn() {
    assertEquals(ToggleableState.On, toggleState(true))
    assertEquals(ToggleableState.Off, toggleState(false))
  }
}
