package expo.modules.dismissibledrawer

import android.os.Looper
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.DrawerState
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.rememberDrawerState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.viewinterop.AndroidView
import com.facebook.react.bridge.BridgeReactContext
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import java.lang.ref.WeakReference
import java.time.Duration
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * The Compose Material 3 drawer, the content gate and a wide code block, with touches dispatched
 * through Compose's `AndroidView` interop as on a phone (#5511). Each drag runs at several event
 * cadences: one large move, a few, and many small ones.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SessionDrawerScrollerTest {
  private val cadences = listOf(1, 3, 15, 60)

  @Test fun leftwardPanOnACodeBlockScrollsItUnderTheClosedDrawer() {
    for (steps in cadences) {
      val fixture = Fixture()

      fixture.drag(-300f, steps)

      assertTrue("steps=$steps scrollX=${fixture.scroller.scrollX}", fixture.scroller.scrollX > 0)
      assertEquals(DrawerValue.Closed, fixture.drawer.currentValue)
    }
  }

  @Test fun rightwardPanFromTheCodeBlockLeadingEdgeOpensTheDrawer() {
    for (steps in cadences) {
      val fixture = Fixture()

      fixture.drag(300f, steps)

      assertEquals("steps=$steps", DrawerValue.Open, fixture.drawer.currentValue)
      assertEquals(0, fixture.scroller.scrollX)
    }
  }

  @Test fun rightwardPanOnAScrolledCodeBlockScrollsItBack() {
    for (steps in cadences) {
      val fixture = Fixture(scrollX = 600)

      fixture.drag(300f, steps)

      assertTrue("steps=$steps scrollX=${fixture.scroller.scrollX}", fixture.scroller.scrollX < 600)
      assertEquals(DrawerValue.Closed, fixture.drawer.currentValue)
    }
  }

  @Test fun rightwardPanOnPlainContentOpensTheDrawer() {
    val fixture = Fixture(row = 1500f)

    fixture.drag(300f, 15)

    assertEquals(DrawerValue.Open, fixture.drawer.currentValue)
  }

  private class Fixture(scrollX: Int = 0, private val row: Float = 200f) {
    private val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().visible().get()
    private val react = BridgeReactContext(activity)
    private val appContext = AppContext(
      object : ModulesProvider {
        override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap()
      },
      ModuleRegistry(emptyList(), emptyList()),
      WeakReference(react),
    )
    private val gate = SessionDrawerContentGate(activity, appContext).apply { drawerSwipeEnabled = true }
    val scroller = HorizontalScrollView(activity).apply {
      addView(FrameLayout(activity).apply { minimumWidth = 3000 }, FrameLayout.LayoutParams(3000, 400))
    }
    lateinit var drawer: DrawerState
    private val root: View

    init {
      gate.addView(scroller, FrameLayout.LayoutParams(1080, 400))
      val compose = ComposeView(activity).apply {
        setContent {
          drawer = rememberDrawerState(DrawerValue.Closed)
          ModalNavigationDrawer(drawerState = drawer, drawerContent = { ModalDrawerSheet { } }) {
            AndroidView(modifier = Modifier.fillMaxSize(), factory = { gate })
          }
        }
      }
      activity.setContentView(compose, FrameLayout.LayoutParams(1080, 1920))
      settle()
      root = compose.getChildAt(0)
      layOut(root, 1080, 1920)
      layOut(scroller, 1080, 400)
      scroller.scrollTo(scrollX, 0)
      check(scroller.scrollX == scrollX)
    }

    fun drag(dx: Float, steps: Int, x: Float = 400f) {
      val down = SystemClock.uptimeMillis()
      fun send(action: Int, at: Float) {
        val pointer = MotionEvent.PointerProperties().apply { toolType = MotionEvent.TOOL_TYPE_FINGER }
        val coords = MotionEvent.PointerCoords().apply { this.x = at; this.y = row; pressure = 1f; size = 1f }
        val event = MotionEvent.obtain(
          down, SystemClock.uptimeMillis(), action, 1, arrayOf(pointer), arrayOf(coords), 0, 0, 1f, 1f, 0, 0,
          InputDevice.SOURCE_TOUCHSCREEN, 0,
        )
        root.dispatchTouchEvent(event)
        event.recycle()
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(16))
      }
      send(MotionEvent.ACTION_DOWN, x)
      for (step in 1..steps) send(MotionEvent.ACTION_MOVE, x + dx * step / steps)
      send(MotionEvent.ACTION_UP, x + dx)
      settle()
    }

    /** Robolectric runs no Compose layout pass, and React Native lays out the gate's children. */
    private fun layOut(view: View, width: Int, height: Int) {
      view.measure(
        View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
        View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY),
      )
      view.layout(0, 0, width, height)
    }

    private fun settle() = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2))
  }
}
