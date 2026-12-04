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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * The Compose Material 3 drawer, the content gate and a wide code block, with touches dispatched
 * through Compose's `AndroidView` interop as on a phone (#5511, #6140).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SessionDrawerScrollerTest {
  // Moves of 100, 20, 12 and 2 px against Robolectric's 16 px touch slop. The fine ones cross it
  // over several moves, like a finger: the closed drawer then claimed a leftward pan first and
  // cancelled the code block under it (#6140). The code text takes the down, so the block arms its
  // drag on the move it intercepts and needs a later move to scroll.
  private val cadences = listOf(3, 15, 25, 150)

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
    for (steps in cadences) {
      val fixture = Fixture(row = 1500f)

      fixture.drag(300f, steps)

      assertEquals("steps=$steps", DrawerValue.Open, fixture.drawer.currentValue)
    }
  }

  @Test fun leftwardPanOnPlainContentStaysWithTheContent() {
    for (steps in cadences) {
      val fixture = Fixture(row = 1500f)

      fixture.drag(-300f, steps)

      assertFalse("steps=$steps ${fixture.hostedEvents}", MotionEvent.ACTION_CANCEL in fixture.hostedEvents)
      assertEquals(MotionEvent.ACTION_UP, fixture.hostedEvents.last())
      assertEquals(DrawerValue.Closed, fixture.drawer.currentValue)
    }
  }

  @Test fun verticalPanOnTheCodeBlockLeavesTheDrawerClosed() {
    val fixture = Fixture()

    fixture.drag(0f, 25, dy = 300f)

    assertEquals(DrawerValue.Closed, fixture.drawer.currentValue)
    assertEquals(0, fixture.scroller.scrollX)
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
    val hostedEvents = mutableListOf<Int>()

    /**
     * Stands in for `RNHostView`'s root view, which the hosted content slot sits in on the phone: it
     * takes every touch it gets and is the gate's parent inside Compose's `AndroidView`.
     */
    private val hostedRoot = object : FrameLayout(activity) {
      override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked != MotionEvent.ACTION_MOVE) hostedEvents.add(event.actionMasked)
        return super.dispatchTouchEvent(event)
      }
      override fun onTouchEvent(event: MotionEvent) = true

      // Like RNHostView's root: forwards the request so Compose learns of it, but never sets its own
      // flag, so its onInterceptTouchEvent keeps running.
      override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
        parent?.requestDisallowInterceptTouchEvent(disallowIntercept)
      }
    }
    private val screen = FrameLayout(activity)
    val scroller = HorizontalScrollView(activity).apply {
      addView(
        FrameLayout(activity).apply {
          minimumWidth = 3000
          // The code text: selectable, as Markdown code is in a Session.
          addView(
            android.widget.TextView(activity).apply {
              text = "const answer = 42; ".repeat(40)
              setTextIsSelectable(true)
            },
            FrameLayout.LayoutParams(3000, 400),
          )
        },
        FrameLayout.LayoutParams(3000, 400),
      )
    }
    lateinit var drawer: DrawerState
    private val root: View

    init {
      screen.addView(scroller, FrameLayout.LayoutParams(1080, 400))
      gate.addView(screen, FrameLayout.LayoutParams(1080, 1920))
      hostedRoot.addView(gate, FrameLayout.LayoutParams(1080, 1920))
      val compose = ComposeView(activity).apply {
        setContent {
          drawer = rememberDrawerState(DrawerValue.Closed)
          // The production drawer, which finds the gate itself, as on the phone (#6140).
          SessionModalDrawer(
            drawerState = drawer,
            gesturesEnabled = true,
            drawerContent = { ModalDrawerSheet { } },
          ) {
            AndroidView(modifier = Modifier.fillMaxSize(), factory = { hostedRoot })
          }
        }
      }
      activity.setContentView(compose, FrameLayout.LayoutParams(1080, 1920))
      settle()
      root = compose.getChildAt(0)
      layOut(root, 1080, 1920)
      layOut(hostedRoot, 1080, 1920)
      layOut(screen, 1080, 1920)
      layOut(scroller, 1080, 400)
      scroller.scrollTo(scrollX, 0)
      check(scroller.scrollX == scrollX)
    }

    fun drag(dx: Float, steps: Int, x: Float = 400f, dy: Float = 0f) {
      val down = SystemClock.uptimeMillis()
      fun send(action: Int, fraction: Float) {
        val pointer = MotionEvent.PointerProperties().apply {
          id = 0
          toolType = MotionEvent.TOOL_TYPE_FINGER
        }
        val coords = MotionEvent.PointerCoords().apply {
          this.x = x + dx * fraction
          this.y = row + dy * fraction
          pressure = 1f
          size = 1f
        }
        val event = MotionEvent.obtain(
          down, SystemClock.uptimeMillis(), action, 1, arrayOf(pointer), arrayOf(coords), 0, 0, 1f, 1f, 0, 0,
          InputDevice.SOURCE_TOUCHSCREEN, 0,
        )
        root.dispatchTouchEvent(event)
        event.recycle()
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(16))
      }
      send(MotionEvent.ACTION_DOWN, 0f)
      for (step in 1..steps) send(MotionEvent.ACTION_MOVE, step.toFloat() / steps)
      send(MotionEvent.ACTION_UP, 1f)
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
