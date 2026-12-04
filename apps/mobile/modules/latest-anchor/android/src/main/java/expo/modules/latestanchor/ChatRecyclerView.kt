package expo.modules.latestanchor

import android.content.Context
import android.graphics.RectF
import android.view.View
import android.view.ViewGroup
import android.view.MotionEvent
import android.view.VelocityTracker
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsAnimationCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.facebook.react.uimanager.events.NativeGestureUtil
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactPointerEventsView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import expo.modules.kotlin.viewevent.EventDispatcher
import kotlin.math.ceil
import kotlin.math.roundToInt

class ChatRecyclerCell(context: Context, app: AppContext) : ExpoView(context, app) {
  var rowKey = ""
  // A row keeps its measured height while decorations such as the reading chip overflow it, as in FlatList.
  // ExpoView also clips its canvas to the padding box unless clipToPadding is off.
  init {
    clipChildren = false
    clipToPadding = false
  }
  override fun onMeasure(w: Int, h: Int) = setMeasuredDimension(MeasureSpec.getSize(w), MeasureSpec.getSize(h))
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) = Unit
}

/**
 * A native text row at full width. It owns its swipe left like a React row's ReplySwipe, so the
 * end drawer opens only from blank chat space, and a swipe that starts beside the bubble replies.
 */
internal class TextRowBox(context: Context, val bubble: TextBubbleView) : FrameLayout(context) {
  init {
    clipChildren = false
    setTag(com.facebook.react.R.id.view_tag_native_id, HORIZONTAL_SWIPE_OWNER)
  }
  override fun startViewTransition(view: View) = Unit
  override fun onTouchEvent(event: MotionEvent) = bubble.rowTouch(event)
}

class ChatRecyclerView(context: Context, app: AppContext) : ExpoView(context, app) {
  private companion object { const val CELL = 0; const val TEXT = 1; const val AVATAR = "avatar:" }
  private val density get() = resources.displayMetrics.density
  private val manager = LinearLayoutManager(context)
  private val recycler = object : RecyclerView(context) {
    // Screen removal walks into native containers. A holder must lose its parent when recycled.
    override fun startViewTransition(view: View) = Unit

    private var nativeGesture = false
    private var origin = 0f
    private var velocity: VelocityTracker? = null
    override fun onInterceptTouchEvent(event: MotionEvent): Boolean {
      if (event.actionMasked == MotionEvent.ACTION_DOWN) {
        origin = event.y
        velocity?.recycle()
        velocity = VelocityTracker.obtain()
        velocity?.addMovement(event)
      }
      val intercepted = super.onInterceptTouchEvent(event)
      if (intercepted && !nativeGesture) { nativeGesture = true; NativeGestureUtil.notifyNativeGestureStarted(this, event) }
      return intercepted
    }
    override fun onTouchEvent(event: MotionEvent): Boolean {
      if (event.actionMasked == MotionEvent.ACTION_DOWN) {
        origin = event.y
        velocity?.recycle()
        velocity = VelocityTracker.obtain()
      }
      velocity?.addMovement(event)
      velocity?.computeCurrentVelocity(1000)
      velocityY = -(velocity?.yVelocity ?: 0f) / density / 1000f
      if (event.actionMasked == MotionEvent.ACTION_MOVE) {
        pull = if (!canScrollVertically(-1)) minOf(0f, origin - event.y) else 0f
        onScroll(metrics())
      }
      val handled = super.onTouchEvent(event)
      if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
        if (nativeGesture) NativeGestureUtil.notifyNativeGestureEnded(this, event)
        nativeGesture = false
        velocity?.recycle(); velocity = null
        pull = 0f
      }
      return handled
    }
  }
  internal val cells = mutableListOf<ChatRecyclerCell>()
  private var keys = emptyList<String>()
  private val heights = mutableMapOf<String, Int>()
  private var positions = emptyMap<String, Int>()
  private var geometry = RecyclerHeights(emptyList())
  private val identities = mutableMapOf<String, Long>()
  private var nextIdentity = 0L
  private var estimate = 96
  private var pull = 0f
  private var velocityY = 0f
  var following = true
  private var contentTop = 0
  private var contentBottom = 0
  private var ime = 0
  private var imeTarget = 0
  private var keyboardFloor = 0
  private var animatingIme = false
  private var imeLayout = false
  private var lastWindow = ""
  private var lastContent = -1
  private var jump: Pair<String, Double>? = null
  private val onWindow by EventDispatcher()
  private val onScroll by EventDispatcher()
  private val onScrollBeginDrag by EventDispatcher()
  private val onScrollEndDrag by EventDispatcher()
  private val onMomentumScrollBegin by EventDispatcher()
  private val onMomentumScrollEnd by EventDispatcher()
  private val onContentSize by EventDispatcher()
  private val onVisible by EventDispatcher()
  private val onKeyboardInset by EventDispatcher()
  private val onRowAction by EventDispatcher()
  /** Whether native rows may swipe to reply, as React rows do while a reply can be composed. */
  var rowSwipe = false
  private val bubbleActions = object : BubbleActions {
    override val swipeEnabled get() = rowSwipe
    override fun press(view: TextBubbleView, row: TextRow) = rowAction("press", row, view)
    override fun hold(view: TextBubbleView, row: TextRow) = rowAction("hold", row, view)
    override fun arm(row: TextRow) = rowAction("arm", row)
    override fun reply(row: TextRow) = rowAction("reply", row)
  }
  private var textRows = emptyMap<String, TextRow>()
  private var textStyle: TextRowStyle? = null
  private val textLayouts = mutableMapOf<String, TextBubbleLayout>()
  private val markdownSpans by lazy { MarkdownSpans(context) }
  /** Speaker avatars of group chats, one React cell per run, placed over the list by [placeAvatars]. */
  private val avatarLayer = object : FrameLayout(context), ReactPointerEventsView {
    override fun startViewTransition(view: View) = holdForRemoval(view)
    override fun endViewTransition(view: View) = releaseAfterRemoval(this, view)
    override val pointerEvents = PointerEvents.BOX_NONE
    init { clipChildren = false; clipToPadding = false }
  }
  private val avatars = mutableMapOf<String, ChatRecyclerCell>()
  private var speakerSlots = emptyMap<String, SpeakerSlot>()
  /** The row each run's avatar sits beside, whose swipe to reply the avatar follows. */
  private val besides = mutableMapOf<String, String>()
  private val followSwipes = android.view.ViewTreeObserver.OnPreDrawListener { followRowSwipes(); true }

  private inner class Holder(val box: FrameLayout, val bubble: TextBubbleView? = null) : RecyclerView.ViewHolder(box)
  private val adapter = object : RecyclerView.Adapter<Holder>() {
    override fun getItemId(position: Int) = identities.getValue(keys[position])
    override fun getItemCount() = keys.size
    override fun getItemViewType(position: Int) = if (textLayouts.containsKey(keys[position])) TEXT else CELL
    override fun onCreateViewHolder(parent: ViewGroup, type: Int): Holder {
      if (type == TEXT) {
        val bubble = TextBubbleView(context).also { it.actions = bubbleActions }
        return Holder(TextRowBox(context, bubble).apply { addView(bubble) }, bubble)
      }
      val box = object : FrameLayout(context) {
        // React cells can move between holders while the outgoing screen is still attached.
        override fun startViewTransition(view: View) = holdForRemoval(view)
        override fun endViewTransition(view: View) = releaseAfterRemoval(this, view)
        init { clipChildren = false }
      }
      return Holder(box)
    }
    override fun onBindViewHolder(holder: Holder, position: Int) {
      holder.box.layoutParams = RecyclerView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, heightAt(position))
      holder.box.scaleY = -1f
      if (holder.bubble != null) {
        val layout = textLayouts[keys[position]]
        holder.bubble.layout = layout
        layout?.frame?.let { frame ->
          val left = frame.left.toInt()
          val top = frame.top.toInt()
          holder.bubble.layoutParams = FrameLayout.LayoutParams(ceil(frame.right).toInt() - left, ceil(frame.bottom).toInt() - top).apply {
            leftMargin = left
            topMargin = top
          }
        }
        return
      }
      holder.box.removeAllViews()
      cells.firstOrNull { it.rowKey == keys[position] }?.let { cell ->
        (cell.parent as? ViewGroup)?.removeView(cell)
        holder.box.addView(cell, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      }
    }
    override fun onViewRecycled(holder: Holder) { if (holder.bubble == null) holder.box.removeAllViews() }
  }

  init {
    recycler.layoutManager = manager
    adapter.setHasStableIds(true)
    recycler.adapter = adapter
    recycler.itemAnimator = null
    recycler.scaleY = -1f
    recycler.isScrollContainer = true
    recycler.clipToPadding = false
    recycler.clipChildren = false
    addView(recycler)
    addView(avatarLayer)
    recycler.addOnScrollListener(object : RecyclerView.OnScrollListener() {
      private var dragging = false
      override fun onScrolled(view: RecyclerView, dx: Int, dy: Int) { publish() }
      override fun onScrollStateChanged(view: RecyclerView, state: Int) {
        if (state == RecyclerView.SCROLL_STATE_DRAGGING) {
          jump = null
          following = false
          dragging = true
          onScrollBeginDrag(metrics())
        } else {
          if (dragging) { dragging = false; onScrollEndDrag(metrics()) }
          if (state == RecyclerView.SCROLL_STATE_SETTLING) onMomentumScrollBegin(metrics())
          if (state == RecyclerView.SCROLL_STATE_IDLE) { onMomentumScrollEnd(metrics()); publish() }
        }
      }
    })
    ViewCompat.setOnApplyWindowInsetsListener(recycler) { _, insets ->
      val next = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      if (!animatingIme && next != ime) {
        ime = next
        if (next > 0) imeTarget = next
        applyPadding()
        onKeyboardInset(mapOf("height" to ime / density))
      }
      insets
    }
    ViewCompat.setWindowInsetsAnimationCallback(recycler, object : WindowInsetsAnimationCompat.Callback(DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
      override fun onPrepare(animation: WindowInsetsAnimationCompat) = imeStarted()
      override fun onStart(animation: WindowInsetsAnimationCompat, bounds: WindowInsetsAnimationCompat.BoundsCompat): WindowInsetsAnimationCompat.BoundsCompat {
        imeTarget = bounds.upperBound.bottom
        return bounds
      }
      override fun onProgress(insets: WindowInsetsCompat, running: MutableList<WindowInsetsAnimationCompat>): WindowInsetsCompat {
        imeProgress(insets.getInsets(WindowInsetsCompat.Type.ime()).bottom)
        return insets
      }
      override fun onEnd(animation: WindowInsetsAnimationCompat) = imeEnded()
    })
  }

  private fun rowAction(action: String, row: TextRow, view: TextBubbleView? = null) {
    val event = mutableMapOf<String, Any>("action" to action, "key" to row.key)
    val layout = view?.layout
    if (view != null && layout != null)
      event["anchor"] = windowBounds(view, RectF(layout.bubble).apply { offset(-layout.frame.left, -layout.frame.top) })
    onRowAction(event)
  }

  private fun heightAt(index: Int) = geometry.height(index)
  private fun total() = geometry.prefix(keys.size) + recycler.paddingTop + recycler.paddingBottom
  private fun offset(): Int {
    val first = manager.findFirstVisibleItemPosition()
    if (first < 0) return 0
    val view = manager.findViewByPosition(first) ?: return 0
    return geometry.prefix(first) + recycler.paddingTop - manager.getDecoratedTop(view)
  }
  private fun anchor(): Pair<String, Int>? {
    val first = manager.findFirstVisibleItemPosition()
    val view = manager.findViewByPosition(first) ?: return null
    return keys.getOrNull(first)?.let { it to manager.getDecoratedTop(view) }
  }
  private fun restore(anchor: Pair<String, Int>?) {
    if (following && jump == null) manager.scrollToPositionWithOffset(0, 0)
    else anchor?.let { (key, offset) -> positions[key]?.let { manager.scrollToPositionWithOffset(it, offset - recycler.paddingTop) } }
    requestLayout()
  }

  fun setRows(next: List<String>) {
    if (next == keys) return
    val anchor = anchor()
    val change = rowChange(keys, next)
    keys = next
    positions = next.withIndex().associate { it.value to it.index }
    heights.keys.retainAll(next.toSet())
    identities.keys.retainAll(next.toSet())
    next.forEach { identities.getOrPut(it) { ++nextIdentity } }
    geometry = RecyclerHeights(next.map { heights[it] ?: maxOf(1, (estimate * density).roundToInt()) })
    if (change == null) adapter.notifyDataSetChanged()
    else {
      if (change.removed > 0) adapter.notifyItemRangeRemoved(change.start, change.removed)
      if (change.inserted > 0) adapter.notifyItemRangeInserted(change.start, change.inserted)
    }
    lastWindow = ""
    restore(anchor)
  }
  fun setEstimate(value: Double) { estimate = maxOf(1, value.roundToInt()) }
  fun setTextRows(rows: List<Map<String, Any?>>) {
    val next = rows.mapNotNull(TextRow::from).associateBy { it.key }
    if (next == textRows) return
    val previous = textRows
    textRows = next
    layoutText(previous.keys + next.keys)
  }
  fun setTextStyle(value: Map<String, Any?>) {
    val next = TextRowStyle.from(value)
    if (next == textStyle) return
    textStyle = next
    layoutText(textRows.keys + textLayouts.keys)
  }
  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w != oldw) layoutText(textRows.keys + textLayouts.keys)
  }
  private fun layoutText(changed: Set<String>) {
    val style = textStyle
    if (width <= 0) return
    val anchor = anchor()
    for (key in changed) {
      val row = textRows[key]
      if (row == null || style == null) {
        textLayouts.remove(key)
        positions[key]?.let(::refreshAt)
        continue
      }
      val current = textLayouts[key]
      if (current != null && current.row == row && current.width == width && current.tokens == style) continue
      val layout = TextBubbleLayout(row, style, width, density) { body -> style.markdown?.let { markdownSpans.render(body, it) } }
      textLayouts[key] = layout
      heights[key] = layout.height
      positions[key]?.let { geometry.update(it, layout.height); refreshAt(it) }
    }
    restore(anchor)
  }
  private fun refreshAt(position: Int) {
    if (recycler.isComputingLayout) recycler.post { adapter.notifyItemChanged(position) }
    else adapter.notifyItemChanged(position)
  }
  fun setTop(value: Double) { contentTop = (value * density).roundToInt(); applyPadding() }
  fun setBottom(value: Double) { contentBottom = (value * density).roundToInt(); applyPadding() }
  fun setKeyboardFloor(value: Double) { keyboardFloor = (value * density).roundToInt(); applyPadding() }
  internal fun imeStarted() { animatingIme = true }
  internal fun imeEnded() {
    animatingIme = false
    publish()
    onKeyboardInset(mapOf("height" to ime / density))
  }
  /** One inset-animation frame: padding and layout land in this frame, before its traversal, like the Composer. */
  internal fun imeProgress(next: Int) {
    if (next == ime) return
    ime = next
    imeLayout = true
    try { applyPadding() } finally { imeLayout = false }
    removeCallbacks(layoutChildren)
    if (width <= 0 || height <= 0) return
    recycler.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
    recycler.layout(0, 0, width, height)
    positionJump()
    publish()
  }
  private fun applyPadding() {
    val anchor = anchor()
    recycler.setPadding(0, contentTop + keyboardLift(ime, imeTarget, keyboardFloor), 0, contentBottom)
    restore(anchor)
  }
  fun register(cell: ChatRecyclerCell, index: Int) {
    cells.add(index.coerceAtMost(cells.size), cell)
    val group = cell.rowKey.removePrefix(AVATAR)
    if (group != cell.rowKey) {
      avatars[group] = cell
      (cell.parent as? ViewGroup)?.removeView(cell)
      val size = ((textStyle?.avatar ?: 32f) * density).roundToInt()
      avatarLayer.addView(cell, FrameLayout.LayoutParams(size, size))
      placeAvatars()
      return
    }
    refresh(cell.rowKey)
  }
  fun unregister(cell: ChatRecyclerCell) {
    cells.remove(cell)
    avatars.values.remove(cell)
    if (cell !in removing) (cell.parent as? ViewGroup)?.removeView(cell)
  }

  /**
   * A popped screen asks every view to keep its children drawn until its transition ends, and then
   * Fabric removes each React cell. Android's own transition keeps the old parent set, which would
   * break moving the cell to another holder, so cells removed meanwhile stay in place instead (#6115).
   */
  private val removing = mutableSetOf<View>()
  private fun holdForRemoval(view: View) { if (view is ChatRecyclerCell) removing.add(view) }
  private fun releaseAfterRemoval(parent: ViewGroup, view: View) {
    if (!removing.remove(view)) return
    if (view.parent === parent && view !in cells) parent.removeView(view)
  }
  fun setSpeakerRows(rows: List<Map<String, Any?>>) {
    val next = rows.mapNotNull(SpeakerSlot::from).associateBy { it.key }
    if (next == speakerSlots) return
    speakerSlots = next
    placeAvatars()
  }

  /**
   * Places each run's avatar beside the run's last bubble, keeps it above the composer while that
   * bubble is below it and below the run's first bubble, from row offsets alone, so rows outside
   * the RecyclerView's window still count. The list is flipped: position 0 is at the bottom.
   */
  private fun placeAvatars() {
    if (avatars.isEmpty()) return
    val style = textStyle ?: return
    if (height == 0) return
    val size = style.avatar * density
    val floor = (height - recycler.paddingTop).toFloat()
    val scrolled = offset()
    fun visualTop(position: Int) = (height - (geometry.prefix(position) + recycler.paddingTop - scrolled + heightAt(position))).toFloat()
    val runs = mutableMapOf<String, IntRange>()
    for (slot in speakerSlots.values) {
      val position = positions[slot.key] ?: continue
      val known = runs[slot.group]
      runs[slot.group] = if (known == null) position..position else minOf(known.first, position)..maxOf(known.last, position)
    }
    besides.clear()
    for ((group, cell) in avatars) {
      val run = runs[group]
      val last = run?.let { speakerSlots[keys[it.first]] }
      val first = run?.let { speakerSlots[keys[it.last]] }
      val top = if (run == null || last == null || first == null) null else {
        val runBottom = visualTop(run.first) + heightAt(run.first) - last.bottom * density
        val nameHeight = if (first.name) style.metaLine * style.fontScale * density + style.nameGap * density else 0f
        val runTop = visualTop(run.last) + (if (first.first) style.firstGap else style.joinGap) * density + nameHeight
        SpeakerPlacement.avatarTop(runTop, runBottom, floor, size, height.toFloat())
      }
      if (top == null) cell.visibility = INVISIBLE
      else {
        val center = top + size / 2f
        val rows = run!!.filter { speakerSlots[keys[it]]?.group == group }.map { keys[it] to visualTop(it)..(visualTop(it) + heightAt(it)) }
        SpeakerPlacement.besideRow(rows, center)?.let { besides[group] = it }
        cell.visibility = VISIBLE
        cell.translationX = style.rowInset * density + swipeOffset(besides[group])
        cell.translationY = top
      }
    }
  }

  /** Moves each avatar with the swipe to reply of the row it sits beside, so the whole row moves together. */
  private fun followRowSwipes() {
    if (avatars.isEmpty()) return
    val inset = (textStyle ?: return).rowInset * density
    for ((group, cell) in avatars) {
      val key = besides[group] ?: continue
      val x = inset + swipeOffset(key)
      if (cell.translationX != x) cell.translationX = x
    }
  }

  /** How far the row of [key] is swiped toward reply: a native row's bubble, or a React row's ReplySwipe content. */
  private fun swipeOffset(key: String?): Float {
    val row = key?.let(positions::get)?.let(manager::findViewByPosition) ?: return 0f
    if (row is TextRowBox) return row.bubble.swipeOffset
    val owner = findSwipeOwner(row) ?: return 0f
    return if (owner.childCount == 0) 0f else owner.getChildAt(owner.childCount - 1).translationX
  }

  private fun findSwipeOwner(view: View, depth: Int = 0): ViewGroup? {
    if (view !is ViewGroup || depth > 6) return null
    if (view.getTag(com.facebook.react.R.id.view_tag_native_id) == HORIZONTAL_SWIPE_OWNER) return view
    for (index in 0 until view.childCount) findSwipeOwner(view.getChildAt(index), depth + 1)?.let { return it }
    return null
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnPreDrawListener(followSwipes)
    // A padding change while the screen was detached (another tab in front) has no layout yet.
    if (isLayoutRequested || recycler.isLayoutRequested) { removeCallbacks(layoutChildren); post(layoutChildren) }
  }
  private fun refresh(key: String) {
    val position = positions[key] ?: return
    if (recycler.isComputingLayout) { recycler.post { refresh(key) }; return }
    adapter.notifyItemChanged(position)
  }
  fun measureCell(key: String, dp: Double) {
    if (!dp.isFinite() || dp < 0) return
    val height = maxOf(1, (dp * density).roundToInt())
    // React can report a new row's height before the rows prop that adds it; keep it for setRows.
    if (key !in keys) { heights[key] = height; return }
    if (heights[key] == height) return
    val anchor = anchor()
    heights[key] = height
    geometry.update(positions.getValue(key), height)
    refresh(key)
    restore(anchor)
  }
  fun scrollToOffset(dp: Double, animated: Boolean) {
    jump = null
    val wanted = (dp * density).roundToInt().coerceIn(0, maxOf(0, total() - height))
    if (animated) recycler.smoothScrollBy(0, wanted - offset())
    else {
      var remaining = wanted
      var index = 0
      while (index < keys.lastIndex && remaining >= heightAt(index)) { remaining -= heightAt(index); index++ }
      manager.scrollToPositionWithOffset(index, -remaining)
      requestLayout()
    }
  }
  fun scrollToIndex(index: Int, position: Double) {
    val key = keys.getOrNull(index) ?: return
    recycler.stopScroll()
    following = false
    jump = key to position.coerceIn(0.0, 1.0)
    positionJump()
  }
  private fun positionJump() {
    val (key, fraction) = jump ?: return
    val index = positions[key] ?: run { jump = null; return }
    val available = maxOf(0, height - recycler.paddingTop - recycler.paddingBottom)
    val difference = available - heightAt(index)
    val spacing = if (difference < 0) difference else (difference * fraction).roundToInt()
    val wanted = (geometry.prefix(index) - spacing).coerceIn(0, maxOf(0, total() - height))
    if (kotlin.math.abs(offset() - wanted) <= 1) {
      if (heights.containsKey(key)) jump = null
      return
    }
    val view = manager.findViewByPosition(index)
    if (view == null || manager.getDecoratedTop(view) != recycler.paddingTop + spacing) {
      if (wanted == 0) manager.scrollToPositionWithOffset(0, 0)
      else manager.scrollToPositionWithOffset(index, spacing)
      requestLayout()
    } else if (heights.containsKey(key)) jump = null
  }
  private fun metrics(): Map<String, Any> = mapOf(
    "contentOffset" to mapOf("x" to 0, "y" to (offset() + pull) / density),
    "contentSize" to mapOf("width" to width / density, "height" to total() / density),
    "layoutMeasurement" to mapOf("width" to width / density, "height" to height / density),
    "contentInset" to mapOf("top" to 0, "bottom" to keyboardLift(ime, imeTarget, keyboardFloor) / density, "left" to 0, "right" to 0),
    "velocity" to mapOf("x" to 0, "y" to velocityY),
  )
  private fun publish() {
    if (!isAttachedToWindow || width == 0 || height == 0) return
    val first = maxOf(0, manager.findFirstVisibleItemPosition())
    val last = maxOf(first, manager.findLastVisibleItemPosition())
    val start = maxOf(0, first - 8)
    val end = minOf(keys.size, last + 9, start + 128)
    val window = "$start:$end:$width"
    if (window != lastWindow) {
      lastWindow = window
      onWindow(mapOf("start" to start, "end" to end, "width" to width / density))
    }
    placeAvatars()
    // While the keyboard moves an idle list only changes padding; JS hears the settled metrics once, at the end.
    if (animatingIme && recycler.scrollState == RecyclerView.SCROLL_STATE_IDLE) return
    val size = total()
    if (lastContent != size) {
      lastContent = size
      onContentSize(mapOf("width" to width / density, "height" to size / density))
    }
    onScroll(metrics())
    onVisible(mapOf("indices" to (first..minOf(last, keys.lastIndex)).filter { heights.containsKey(keys[it]) && jump?.first != keys[it] }))
  }
  override fun onMeasure(w: Int, h: Int) {
    setMeasuredDimension(MeasureSpec.getSize(w), MeasureSpec.getSize(h))
    recycler.measure(MeasureSpec.makeMeasureSpec(measuredWidth, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(measuredHeight, MeasureSpec.EXACTLY))
    avatarLayer.measure(MeasureSpec.makeMeasureSpec(measuredWidth, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(measuredHeight, MeasureSpec.EXACTLY))
  }
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    recycler.layout(0, 0, r - l, b - t)
    avatarLayer.layout(0, 0, r - l, b - t)
    positionJump()
    publish()
  }
  private val layoutChildren = Runnable {
    if (isAttachedToWindow && width > 0 && height > 0) {
      measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
      // layout(), not onLayout(): it clears the layout request, so the RecyclerView's next request
      // (notifyItemChanged when React mounts a cell) reaches requestLayout below again (#5175).
      layout(left, top, right, bottom)
    }
  }
  override fun requestLayout() {
    // An inset-animation frame lays the list out itself, so the window skips a full measure pass.
    if (imeLayout) return
    super.requestLayout()
    // RecyclerView requests native relayout; Fabric owns only this outer frame.
    if (isAttachedToWindow) { removeCallbacks(layoutChildren); post(layoutChildren) }
  }
  override fun onDetachedFromWindow() {
    recycler.stopScroll()
    removeCallbacks(layoutChildren)
    viewTreeObserver.removeOnPreDrawListener(followSwipes)
    jump = null
    super.onDetachedFromWindow()
  }
}

/** The list's lift over [ime]: the keyboard covers the [floor] band (the tab bar) as it rises, on the same progress as the Composer. */
internal fun keyboardLift(ime: Int, target: Int, floor: Int): Int =
  if (ime <= 0) 0 else ime - (floor * ime.toFloat() / maxOf(target, ime)).roundToInt()
