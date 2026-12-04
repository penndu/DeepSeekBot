package expo.modules.latestanchor

import android.app.Activity
import android.os.Looper
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.recyclerview.widget.RecyclerView
import com.facebook.react.bridge.BridgeReactContext
import expo.modules.core.ModuleRegistry
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import java.lang.ref.WeakReference
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [TargetEventBridge::class], instrumentedPackages = ["expo.modules.kotlin.viewevent"])
class ChatRecyclerViewTest {
  @Test fun clearingRowsDuringScreenRemovalReleasesHoldersAndCells() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val root = FrameLayout(activity)
    val list = ChatRecyclerView(react, app)
    root.addView(list)
    activity.setContentView(root)
    val cell = ChatRecyclerCell(react, app).apply { rowKey = "message" }
    val avatar = ChatRecyclerCell(react, app).apply { rowKey = "avatar:speaker" }
    list.register(cell, 0)
    list.register(avatar, 1)
    list.setRows(listOf("message"))
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    val recycler = list.getChildAt(0) as RecyclerView
    val box = recycler.getChildAt(0)
    assertSame(box, cell.parent)
    assertSame(list.getChildAt(1), avatar.parent)

    startRemoval(root)
    root.removeView(list)
    assertTrue(list.isAttachedToWindow)
    list.setRows(emptyList())
    shadowOf(Looper.getMainLooper()).idle()

    assertEquals(0, recycler.childCount)
    assertNull(box.parent)
    assertNull(cell.parent)
    list.unregister(avatar)
    assertSame(list.getChildAt(1), avatar.parent)
    root.endViewTransition(list)
    assertFalse(list.isAttachedToWindow)
    controller.pause().stop().destroy()
  }

  @Test fun keyboardFramesMoveTheListInTheSameFrame() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val root = FrameLayout(activity)
    val list = ChatRecyclerView(react, app)
    root.addView(list)
    activity.setContentView(root)
    val cell = ChatRecyclerCell(react, app).apply { rowKey = "message" }
    list.register(cell, 0)
    list.setRows(listOf("message"))
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    shadowOf(Looper.getMainLooper()).idle()
    val recycler = list.getChildAt(0) as RecyclerView
    val box = recycler.getChildAt(0)
    val rested = box.top

    list.imeProgress(120)

    assertEquals(120, recycler.paddingTop)
    assertEquals(rested + 120, box.top)
    assertFalse(list.isLayoutRequested)
    assertFalse(root.isLayoutRequested)
    controller.pause().stop().destroy()
  }
  @Test fun keyboardFramesTellJavaScriptTheSettledMetricsOnce() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val root = FrameLayout(activity)
    val list = ChatRecyclerView(react, app)
    root.addView(list)
    activity.setContentView(root)
    list.register(ChatRecyclerCell(react, app).apply { rowKey = "message" }, 0)
    list.setRows(listOf("message"))
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    shadowOf(Looper.getMainLooper()).idle()
    val scrolls = { TargetEventBridge.events.count { (it as? Map<*, *>)?.containsKey("contentOffset") == true } }

    list.imeStarted()
    val before = scrolls()
    for (ime in listOf(40, 80, 120)) list.imeProgress(ime)
    assertEquals(before, scrolls())
    list.imeEnded()
    assertEquals(before + 1, scrolls())
    controller.pause().stop().destroy()
  }
  @Test fun paddingChangedWhileDetachedIsLaidOutOnReturn() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val host = FrameLayout(activity)
    activity.setContentView(host)
    // Like a React view group under Fabric: children keep their frame and are never laid out again.
    val screen = object : FrameLayout(activity) {
      override fun onMeasure(w: Int, h: Int) = setMeasuredDimension(MeasureSpec.getSize(w), MeasureSpec.getSize(h))
      override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = Unit
    }
    host.addView(screen)
    val list = ChatRecyclerView(react, app)
    screen.addView(list)
    list.register(ChatRecyclerCell(react, app).apply { rowKey = "message" }, 0)
    list.setRows(listOf("message"))
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    shadowOf(Looper.getMainLooper()).idle()
    val recycler = list.getChildAt(0) as RecyclerView
    val box = recycler.getChildAt(0)
    val rested = box.top

    host.removeView(screen)
    list.setTop(60.0)
    shadowOf(Looper.getMainLooper()).idle()
    host.addView(screen)
    shadowOf(Looper.getMainLooper()).idle()

    val lifted = (60 * activity.resources.displayMetrics.density).toInt()
    assertEquals(lifted, recycler.paddingTop)
    assertEquals(rested + lifted, box.top)
    controller.pause().stop().destroy()
  }
  @Test fun cellsRemovedByReactStayDrawnUntilTheScreenTransitionEnds() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val root = FrameLayout(activity)
    val list = ChatRecyclerView(react, app)
    root.addView(list)
    activity.setContentView(root)
    val card = ChatRecyclerCell(react, app).apply { rowKey = "card" }
    val avatar = ChatRecyclerCell(react, app).apply { rowKey = "avatar:speaker" }
    list.register(card, 0)
    list.register(avatar, 1)
    list.setRows(listOf("card"))
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    val recycler = list.getChildAt(0) as RecyclerView
    val box = recycler.getChildAt(0) as ViewGroup
    val layer = list.getChildAt(1) as ViewGroup

    startRemoval(root)
    list.unregister(card)
    list.unregister(avatar)
    shadowOf(Looper.getMainLooper()).idle()

    assertSame(box, card.parent)
    assertSame(layer, avatar.parent)
    assertEquals(0, list.cells.size)
    endRemoval(root)
    assertNull(card.parent)
    assertNull(avatar.parent)
    controller.pause().stop().destroy()
  }

  @Test fun registeredCellsStayInTheirHolderWhenTheTransitionEnds() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val root = FrameLayout(activity)
    val list = ChatRecyclerView(react, app)
    root.addView(list)
    activity.setContentView(root)
    val cell = ChatRecyclerCell(react, app).apply { rowKey = "message" }
    list.register(cell, 0)
    list.setRows(listOf("message"))
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    val recycler = list.getChildAt(0) as RecyclerView

    startRemoval(root)
    list.setRows(listOf("first", "message"))
    shadowOf(Looper.getMainLooper()).idle()

    val holder = recycler.findViewHolderForAdapterPosition(1)!!
    assertSame(holder.itemView, cell.parent)
    endRemoval(root)
    assertSame(holder.itemView, cell.parent)
    controller.pause().stop().destroy()
  }

  // react-native-screens keeps each view of a popped screen drawn until its transition ends.
  private fun startRemoval(parent: ViewGroup) {
    for (index in 0 until parent.childCount) {
      val child = parent.getChildAt(index)
      parent.startViewTransition(child)
      if (child is ViewGroup) startRemoval(child)
    }
  }

  private fun endRemoval(parent: ViewGroup) {
    for (child in (0 until parent.childCount).map(parent::getChildAt)) {
      parent.endViewTransition(child)
      if (child is ViewGroup) endRemoval(child)
    }
  }

  @Test fun longHistoryUsesBoundedNativeHoldersAndStableRowIdentities() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val list = ChatRecyclerView(react, app)
    activity.setContentView(list)
    list.setRows((0..9999).map { "row-$it" })
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    val recycler = list.getChildAt(0) as RecyclerView
    assertTrue(recycler.childCount in 1..30)
    list.setTop(72.0)
    list.setBottom(80.0)
    shadowOf(Looper.getMainLooper()).idle()
    assertEquals(list.height, recycler.height)
    assertTrue(recycler.height > recycler.paddingTop + recycler.paddingBottom)
    assertTrue(recycler.childCount in 1..30)
    val identity = recycler.adapter!!.getItemId(5)
    var full = 0
    val inserted = mutableListOf<Pair<Int, Int>>()
    recycler.adapter!!.registerAdapterDataObserver(object : RecyclerView.AdapterDataObserver() {
      override fun onChanged() { full++ }
      override fun onItemRangeInserted(start: Int, count: Int) { inserted += start to count }
    })
    list.setRows(listOf("new") + (0..9999).map { "row-$it" })
    assertEquals(identity, recycler.adapter!!.getItemId(6))
    list.setRows(listOf("new") + (0..10029).map { "row-$it" })
    assertEquals(0, full)
    assertEquals(listOf(0 to 1, 10001 to 30), inserted)
    list.scrollToIndex(5000, 0.5)
    list.layout(0, 0, 300, 500)
    assertTrue(recycler.childCount <= 30)
    controller.pause().stop().destroy()
  }

  @Test fun cellRegisteredAfterNativeRelayoutIsBound() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    // Like ReactRootView: the host never lays out its children; Fabric sets their frames.
    val root = object : FrameLayout(activity) { override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = Unit }
    val list = ChatRecyclerView(react, app)
    root.addView(list)
    activity.setContentView(root)
    val looper = shadowOf(Looper.getMainLooper())
    list.setRows(listOf("header", "input", "footer"))
    list.measure(View.MeasureSpec.makeMeasureSpec(300, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(500, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 300, 500)
    fun cell(key: String) = ChatRecyclerCell(react, app).apply { rowKey = key }
    val header = cell("header")
    list.register(header, 0)
    list.register(cell("input"), 1)
    list.register(cell("footer"), 2)
    looper.idle()
    // The first send: React unmounts the window's tail, the rows grow, then React mounts it again.
    list.unregister(list.cells[2])
    list.unregister(list.cells[1])
    list.register(cell("turn-end"), 1)
    list.register(cell("reply"), 2)
    list.setRows(listOf("header", "turn-end", "reply", "input", "footer"))
    looper.idle()
    val input = cell("input")
    list.register(input, 3)
    list.register(cell("footer"), 4)
    looper.idle()
    val recycler = list.getChildAt(0) as RecyclerView
    assertSame(recycler, input.parent?.parent)
    controller.pause().stop().destroy()
  }

  private val style = mapOf<String, Any?>(
    "accent" to "#c0392b", "surface" to "#f0f0f4", "onAccent" to "#ffffff", "fg" to "#1b1b1f", "muted" to "#77777f",
    "bodySize" to 14.0, "bodyLine" to 20.0, "metaSize" to 12.0, "metaLine" to 16.0,
    "rowInset" to 12.0, "firstGap" to 12.0, "joinGap" to 2.0, "padX" to 16.0, "padY" to 10.0, "open" to 16.0,
    "avatar" to 32.0, "avatarGap" to 12.0,
    "touch" to mapOf(
      "pressHuman" to "#ffffff1f", "pressBot" to "#1b1b1f1f", "hintFill" to "#eeeeee", "hintInk" to "#77777f",
      "holdMs" to 500.0, "swipeStart" to 12.0, "swipeBackFail" to 8.0, "swipeVerticalFail" to 10.0,
      "swipeCommit" to 56.0, "swipeReach" to 72.0,
    ),
  )

  /** A Channel run of two native rows by one speaker, its avatar beside the run's last row ("later"). */
  private fun channel(block: (list: ChatRecyclerView, avatar: ChatRecyclerCell, row: (String) -> View) -> Unit) {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val list = ChatRecyclerView(react, app)
    activity.setContentView(list)
    list.rowSwipe = true
    list.setTextStyle(style)
    list.setRows(listOf("later", "earlier"))
    list.setTextRows(listOf(
      mapOf("key" to "later", "human" to false, "first" to false, "last" to true, "body" to "Second line of the run", "speaker" to true),
      mapOf("key" to "earlier", "human" to false, "first" to true, "last" to false, "body" to "First", "speaker" to true, "name" to "Ada"),
    ))
    list.setSpeakerRows(listOf(
      mapOf("key" to "later", "group" to "ada", "first" to false, "name" to false, "bottom" to 0.0),
      mapOf("key" to "earlier", "group" to "ada", "first" to true, "name" to true, "bottom" to 0.0),
    ))
    val avatar = ChatRecyclerCell(react, app).apply { rowKey = "avatar:ada" }
    list.register(avatar, 0)
    list.measure(View.MeasureSpec.makeMeasureSpec(1200, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(2000, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 1200, 2000)
    shadowOf(Looper.getMainLooper()).idle()
    val recycler = list.getChildAt(0) as RecyclerView
    val keys = listOf("later", "earlier")
    block(list, avatar) { key -> recycler.findViewHolderForAdapterPosition(keys.indexOf(key))!!.itemView }
    controller.pause().stop().destroy()
  }

  private fun swipe(row: TextRowBox, distance: Float) {
    val at = android.os.SystemClock.uptimeMillis()
    val layout = row.bubble.layout!!
    val x = layout.bubble.right + 20 * row.resources.displayMetrics.density
    val y = layout.bubble.centerY()
    row.onTouchEvent(MotionEvent.obtain(at, at, MotionEvent.ACTION_DOWN, x, y, 0))
    row.onTouchEvent(MotionEvent.obtain(at, at + 16, MotionEvent.ACTION_MOVE, x - distance / 2, y, 0))
    row.onTouchEvent(MotionEvent.obtain(at, at + 32, MotionEvent.ACTION_MOVE, x - distance, y, 0))
  }

  @Test fun theAvatarMovesWithTheNativeRowItSitsBesideWhileSwiping() = channel { list, avatar, row ->
    val density = list.resources.displayMetrics.density
    val rest = 12f * density
    assertEquals(View.VISIBLE, avatar.visibility)
    assertTrue(avatar.translationY > 0f)
    assertEquals(rest, avatar.translationX, 0.5f)
    val later = row("later") as TextRowBox
    swipe(later, 40 * density)
    list.viewTreeObserver.dispatchOnPreDraw()
    assertTrue(later.bubble.swipeOffset < -20 * density)
    assertEquals(rest + later.bubble.swipeOffset, avatar.translationX, 0.5f)
  }

  @Test fun theAvatarStaysWhenAnotherRowOfItsRunSwipes() = channel { list, avatar, row ->
    val rest = 12f * list.resources.displayMetrics.density
    assertEquals(rest, avatar.translationX, 0.5f)
    val earlier = row("earlier") as TextRowBox
    swipe(earlier, 40 * list.resources.displayMetrics.density)
    list.viewTreeObserver.dispatchOnPreDraw()
    assertTrue(earlier.bubble.swipeOffset < 0f)
    assertEquals(rest, avatar.translationX, 0.5f)
  }

  @Test fun theAvatarMovesWithAReactRowsReplySwipeContent() {
    val controller = Robolectric.buildActivity(Activity::class.java).setup().visible()
    val activity = controller.get()
    val react = BridgeReactContext(activity)
    val modules = object : ModulesProvider { override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap() }
    val app = AppContext(modules, ModuleRegistry(emptyList(), emptyList()), WeakReference(react))
    val list = ChatRecyclerView(react, app)
    activity.setContentView(list)
    list.setTextStyle(style)
    list.setRows(listOf("quote"))
    list.setSpeakerRows(listOf(mapOf("key" to "quote", "group" to "ada", "first" to true, "name" to true, "bottom" to 0.0)))
    // ReplySwipe's tree: the swipe owner holds the reply hint, then the row content that moves.
    val content = FrameLayout(activity)
    val owner = FrameLayout(activity).apply {
      setTag(com.facebook.react.R.id.view_tag_native_id, "horizontal-swipe-owner")
      addView(FrameLayout(activity))
      addView(content)
    }
    val cell = ChatRecyclerCell(react, app).apply { rowKey = "quote"; addView(owner) }
    val avatar = ChatRecyclerCell(react, app).apply { rowKey = "avatar:ada" }
    list.register(cell, 0)
    list.register(avatar, 1)
    list.measureCell("quote", 120.0)
    list.measure(View.MeasureSpec.makeMeasureSpec(1200, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(2000, View.MeasureSpec.EXACTLY))
    list.layout(0, 0, 1200, 2000)
    shadowOf(Looper.getMainLooper()).idle()
    val rest = 12f * list.resources.displayMetrics.density
    assertEquals(View.VISIBLE, avatar.visibility)
    assertTrue(avatar.translationY > 0f)
    assertEquals(rest, avatar.translationX, 0.5f)
    content.translationX = -48f
    list.viewTreeObserver.dispatchOnPreDraw()
    assertEquals(rest - 48f, avatar.translationX, 0.5f)
    content.translationX = 0f
    list.viewTreeObserver.dispatchOnPreDraw()
    assertEquals(rest, avatar.translationX, 0.5f)
    controller.pause().stop().destroy()
  }
}
