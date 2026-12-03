package expo.modules.latestanchor

import kotlin.math.abs
import kotlin.math.roundToInt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class KeyboardLiftTest {
  private val target = 1255
  private val island = 259

  private fun composerLift(ime: Int, floor: Int) = ime + (floor * (1 - ime.toFloat() / target)).roundToInt()
  private fun newestLift(ime: Int, floor: Int) = floor + keyboardLift(ime, target, floor)

  @Test fun keepsTheRestingGapAtEveryKeyboardProgress() {
    for (progress in listOf(0f, 0.25f, 0.5f, 0.75f, 1f)) {
      val ime = (target * progress).roundToInt()
      assertTrue("progress $progress", abs(newestLift(ime, island) - composerLift(ime, island)) <= 1)
    }
  }

  @Test fun collapsesTheIslandBandOnlyAsTheKeyboardRises() {
    assertEquals(0, keyboardLift(0, target, island))
    assertEquals(498, keyboardLift(627, target, island))
    assertEquals(target - island, keyboardLift(target, target, island))
  }

  @Test fun movesWithoutAJumpBetweenFrames() {
    var previous = keyboardLift(0, target, island)
    for (ime in 1..target) {
      val next = keyboardLift(ime, target, island)
      assertTrue("frame $ime", next - previous in 0..1)
      previous = next
    }
  }

  @Test fun followsTheKeyboardAloneWhenTheTabBarIsHiddenInChats() {
    for (ime in listOf(0, 300, target)) assertEquals(ime, keyboardLift(ime, target, 0))
  }

  @Test fun stillLiftsWhenTheAnimationTargetIsUnknown() {
    assertEquals(target - island, keyboardLift(target, 0, island))
  }
}
