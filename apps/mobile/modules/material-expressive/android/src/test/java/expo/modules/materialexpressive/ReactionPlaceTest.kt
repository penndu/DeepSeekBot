package expo.modules.materialexpressive

import org.junit.Assert.assertEquals
import org.junit.Test

class ReactionPlaceTest {
  @Test
  fun endsOfARowKeepTheirOuterCorners() {
    assertEquals(
      listOf(
        ReactionPlace.Leading,
        ReactionPlace.Middle,
        ReactionPlace.Middle,
        ReactionPlace.Trailing,
      ),
      (0 until 4).map { reactionPlace(it, 4) },
    )
  }
}
