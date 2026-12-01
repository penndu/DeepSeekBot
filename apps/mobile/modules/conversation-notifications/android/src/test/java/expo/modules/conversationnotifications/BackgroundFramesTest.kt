package expo.modules.conversationnotifications

import android.view.Choreographer.FrameCallback
import com.facebook.react.internal.ChoreographerProvider.Choreographer
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28], manifest = Config.NONE)
class BackgroundFramesTest {
  private val posted = mutableListOf<FrameCallback>()
  private val delayed = mutableListOf<Pair<Long, Runnable>>()
  private var time = 0L
  private var running = true
  private val frames = BackgroundFrames(
    object : Choreographer {
      override fun postFrameCallback(callback: FrameCallback) { posted.add(callback) }
      override fun removeFrameCallback(callback: FrameCallback) { posted.remove(callback) }
    },
    object : FrameClock {
      override fun now() = time
      override fun delay(milliseconds: Long, work: Runnable) { delayed.add(time + milliseconds to work) }
    },
  ) { running }

  private fun vsync() {
    val due = posted.toList()
    posted.clear()
    due.forEach { it.doFrame(0) }
  }

  private fun advance(milliseconds: Long) {
    val end = time + milliseconds
    while (true) {
      val next = delayed.filter { it.first <= end }.minByOrNull { it.first } ?: break
      delayed.remove(next)
      time = next.first
      next.second.run()
    }
    time = end
  }

  @Test fun runsOnceOnTheSystemFrame() {
    var count = 0
    val callback = FrameCallback { count++ }
    frames.postFrameCallback(callback)
    vsync()
    advance(FRAME_STALL_MS * 5)
    assertEquals(1, count)
  }

  @Test fun keepsRunningWhenTheSystemStopsFrames() {
    var count = 0
    lateinit var callback: FrameCallback
    callback = FrameCallback { count++; frames.postFrameCallback(callback) }
    frames.postFrameCallback(callback)
    advance(FRAME_STALL_MS * 10)
    assertTrue("$count", count in 4..10)
    assertEquals(1, posted.size)
    vsync()
    assertEquals(1, posted.size)
  }

  @Test fun waitsForTheSystemWithoutTheService() {
    running = false
    var count = 0
    frames.postFrameCallback { count++ }
    advance(FRAME_STALL_MS * 10)
    assertEquals(0, count)
    vsync()
    assertEquals(1, count)
  }

  @Test fun neverRunsARemovedCallback() {
    var count = 0
    val callback = FrameCallback { count++ }
    frames.postFrameCallback(callback)
    frames.removeFrameCallback(callback)
    vsync()
    advance(FRAME_STALL_MS * 10)
    assertEquals(0, count)
  }
}
