package expo.modules.dismissibledrawer

import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import java.lang.ref.WeakReference
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DrawerDefaults
import androidx.compose.material3.DrawerState
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import expo.modules.ui.ModifierList
import expo.modules.ui.ModifierRegistry
import expo.modules.ui.UIComposableScope
import expo.modules.ui.composeOrNull
import expo.modules.ui.isSlotWithName
import kotlinx.coroutines.CancellationException

@OptimizedComposeProps
data class SessionDrawerProps(
  val open: Boolean = false,
  val gesturesEnabled: Boolean = true,
  val containerColor: Color? = null,
  val modifiers: ModifierList = emptyList(),
) : ComposeProps

@OptimizedRecord
data class SessionDrawerChange(@Field val open: Boolean = false) : Record

@OptimizedRecord
data class SessionDrawerProgress(@Field val progress: Float = 0f) : Record

/**
 * Compose Material 3 `ModalNavigationDrawer` for the phone's Session drawer (#5255), wrapped
 * around the React Native Sessions stack: `content` holds the stack and `panel` the drawer
 * contents. The drawer owns the open and close gesture and motion. A horizontal drag anywhere on
 * the stack opens it while [SessionDrawerProps.gesturesEnabled]; the panel slides in over the
 * stack, which stays still under the M3 scrim, and a scrim tap or a drag back closes it.
 * JavaScript owns `open` and holds Back while the drawer is open; [onOpenChange] reports each
 * value the drawer settles at and [onProgress] streams its open fraction for the tab bar fade.
 */
@Composable
fun FunctionalComposableScope.SessionDrawerContent(
  props: SessionDrawerProps,
  onOpenChange: (Boolean) -> Unit,
  onProgress: (Float) -> Unit,
) {
  val drawerState = rememberDrawerState(if (props.open) DrawerValue.Open else DrawerValue.Closed)
  val reported = remember { mutableStateOf(props.open) }

  LaunchedEffect(props.open) {
    reported.value = props.open
    try {
      when (drawerCommand(props.open, drawerState.targetValue == DrawerValue.Open)) {
        DrawerCommand.Open -> drawerState.open()
        DrawerCommand.Close -> drawerState.close()
        DrawerCommand.None -> Unit
      }
    } catch (_: CancellationException) {
      // A drag took the drawer over; it reports where it is going.
    }
  }

  LaunchedEffect(drawerState) {
    snapshotFlow { drawerState.isAnimationRunning to (drawerState.currentValue == DrawerValue.Open) }
      .collect { (running, open) ->
        sessionSettledReport(running, open, reported.value)?.let {
          reported.value = it
          onOpenChange(it)
        }
      }
  }

  // Once the drawer moves under the finger, keep React Native from taking the rest of the gesture.
  val host = view
  val claim = Modifier.pointerInput(drawerState) {
    awaitEachGesture {
      awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
      val start = drawerState.currentOffset
      var claimed = false
      do {
        val event = awaitPointerEvent(PointerEventPass.Final)
        if (!claimed && movedUnderFinger(start, drawerState.currentOffset)) {
          claimed = true
          host.parent?.requestDisallowInterceptTouchEvent(true)
        }
      } while (event.changes.any { it.pressed })
    }
  }

  BoxWithConstraints(
    ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  ) {
    val panelWidth = sessionDrawerWidthDp(maxWidth.value).dp
    val panelPx = with(LocalDensity.current) { panelWidth.toPx() }
    LaunchedEffect(drawerState, panelPx) {
      var last = -1f
      snapshotFlow { openProgress(drawerState.currentOffset, panelPx) }.collect { progress ->
        if (progressChanged(last, progress)) {
          last = progress
          onProgress(progress)
        }
      }
    }
    SessionModalDrawer(
      drawerState = drawerState,
      modifier = claim,
      gesturesEnabled = props.gesturesEnabled || drawerState.targetValue == DrawerValue.Open,
      drawerContent = {
        // No drawerState here: its predictive Back handler would take Back from the React Native
        // callback that JavaScript holds while the drawer is open, and JavaScript closes it.
        ModalDrawerSheet(
          modifier = Modifier.width(panelWidth),
          drawerShape = RectangleShape,
          drawerContainerColor = props.containerColor.composeOrNull ?: DrawerDefaults.modalContainerColor,
          windowInsets = WindowInsets(0, 0, 0, 0),
        ) {
          Box(Modifier.fillMaxSize()) {
            Children(UIComposableScope(boxScope = this), filter = { isSlotWithName(it, "panel") })
          }
        }
      },
    ) {
      Box(Modifier.fillMaxSize()) {
        Children(UIComposableScope(boxScope = this), filter = { isSlotWithName(it, "content") })
      }
    }
  }
}

/**
 * Material's `ModalNavigationDrawer` with the Session drawer's touch rules: while it is closed, the
 * content slot keeps the drags the drawer must not take ([yieldDragsToContent]).
 */
@Composable
internal fun SessionModalDrawer(
  drawerState: DrawerState,
  gesturesEnabled: Boolean,
  modifier: Modifier = Modifier,
  drawerContent: @Composable () -> Unit,
  content: @Composable () -> Unit,
) {
  val gate = rememberContentGate()
  ModalNavigationDrawer(
    drawerState = drawerState,
    modifier = modifier.then(Modifier.yieldDragsToContent(drawerState, gesturesEnabled, gate)),
    gesturesEnabled = gesturesEnabled,
    scrimColor = DrawerDefaults.scrimColor,
    drawerContent = drawerContent,
    content = content,
  )
}

/**
 * Finds the content gate under this composition's own Android view. Expo's composable views (the
 * drawer, its slots and `RNHostView`) hold no Android children: the hosted React Native views sit
 * under the `Host`'s ComposeView. A search from the drawer's view found nothing on the phone, so
 * the drawer never yielded (#6140).
 */
@Composable
internal fun rememberContentGate(): () -> SessionDrawerContentGate? {
  val composeView = LocalView.current
  return remember(composeView) {
    var cached: WeakReference<SessionDrawerContentGate>? = null
    val find: () -> SessionDrawerContentGate? = {
      cached?.get()?.takeIf { it.isAttachedToWindow }
        ?: composeView.findContentGate()?.also { cached = WeakReference(it) }
    }
    find
  }
}

/**
 * Lets the content keep the horizontal drags a closed drawer must not take (#6140). Material's
 * drawer claims any horizontal drag past touch slop in the main pass, before React Native sees that
 * move. A finger crosses slop over several small moves, so the drawer cancelled a code block that
 * was about to scroll, and leftward pans on a closed drawer went nowhere. This decides each drag in
 * the initial pass, at half a slop, and asks [gate] whether the content keeps it.
 */
internal fun Modifier.yieldDragsToContent(
  drawerState: DrawerState,
  enabled: Boolean,
  gate: () -> SessionDrawerContentGate?,
): Modifier =
  if (!enabled) this else pointerInput(drawerState) {
    awaitEachGesture {
      val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
      if (drawerState.currentValue != DrawerValue.Closed || drawerState.isAnimationRunning) return@awaitEachGesture
      val slop = viewConfiguration.touchSlop
      while (true) {
        val event = awaitPointerEvent(PointerEventPass.Initial)
        val change = event.changes.firstOrNull { it.id == down.id }
        if (change == null || !change.pressed || event.changes.size > 1) return@awaitEachGesture
        val delta = change.position - down.position
        when (dragAxis(delta.x, delta.y, slop)) {
          null -> continue
          DragAxis.Vertical -> return@awaitEachGesture
          DragAxis.Horizontal -> {
            val content = gate()
            if (content != null && content.keepsClosedDrawerDrag(down.uptimeMillis, delta.x)) content.keepGesture()
            return@awaitEachGesture
          }
        }
      }
    }
  }

/** The gate is the content slot's React Native root; the drawer finds it on first use. */
private fun View.findContentGate(): SessionDrawerContentGate? {
  if (this is SessionDrawerContentGate) return this
  if (this is ViewGroup) for (i in 0 until childCount) getChildAt(i).findContentGate()?.let { return it }
  return null
}
