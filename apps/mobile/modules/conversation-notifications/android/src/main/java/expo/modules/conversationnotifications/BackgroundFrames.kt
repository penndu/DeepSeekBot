package expo.modules.conversationnotifications

import android.os.Looper
import android.os.SystemClock
import android.view.Choreographer.FrameCallback
import androidx.core.os.HandlerCompat
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.internal.ChoreographerProvider
import com.facebook.react.internal.ChoreographerProvider.Choreographer

internal const val FRAME_STALL_MS = 200L

internal interface FrameClock {
  fun now(): Long
  fun delay(milliseconds: Long, work: Runnable)
}

internal class BackgroundFrames(
  private val system: Choreographer,
  private val clock: FrameClock,
  private val enabled: () -> Boolean,
) : Choreographer {
  private class Frame(val callback: FrameCallback, val relay: FrameCallback, val since: Long)

  private val frames = LinkedHashMap<FrameCallback, Frame>()
  private var watching = false
  private val watch = Runnable { check() }

  override fun postFrameCallback(callback: FrameCallback) {
    val frame = Frame(callback, FrameCallback { time -> run(callback, time) }, clock.now())
    val replaced = synchronized(frames) {
      val old = frames.put(callback, frame)
      arm()
      old
    }
    replaced?.let { system.removeFrameCallback(it.relay) }
    system.postFrameCallback(frame.relay)
  }

  override fun removeFrameCallback(callback: FrameCallback) {
    val frame = synchronized(frames) { frames.remove(callback) } ?: return
    system.removeFrameCallback(frame.relay)
  }

  private fun run(callback: FrameCallback, time: Long) {
    if (synchronized(frames) { frames.remove(callback) } != null) callback.doFrame(time)
  }

  private fun arm() {
    if (watching || !enabled()) return
    watching = true
    clock.delay(FRAME_STALL_MS, watch)
  }

  private fun check() {
    val stalled = synchronized(frames) {
      watching = false
      val limit = clock.now() - FRAME_STALL_MS
      frames.values.filter { it.since <= limit }
    }
    for (frame in stalled) {
      system.removeFrameCallback(frame.relay)
      run(frame.callback, System.nanoTime())
    }
    synchronized(frames) { if (frames.isNotEmpty()) arm() }
  }
}

internal object BackgroundFramesProvider : ChoreographerProvider {
  override fun getChoreographer(): Choreographer {
    UiThreadUtil.assertOnUiThread()
    val system = android.view.Choreographer.getInstance()
    val handler = HandlerCompat.createAsync(Looper.getMainLooper())
    return BackgroundFrames(
      object : Choreographer {
        override fun postFrameCallback(callback: FrameCallback) = system.postFrameCallback(callback)
        override fun removeFrameCallback(callback: FrameCallback) = system.removeFrameCallback(callback)
      },
      object : FrameClock {
        override fun now() = SystemClock.uptimeMillis()
        override fun delay(milliseconds: Long, work: Runnable) {
          handler.postDelayed(work, milliseconds)
        }
      },
    ) { ConnectionService.running }
  }
}
