package expo.modules.dismissibledrawer

/** The strip of content that stays visible beside an open Session drawer. */
const val SESSION_GUTTER_DP = 56f

/** The Session drawer is nearly full width: the window minus a thin closing strip. */
fun sessionDrawerWidthDp(windowWidthDp: Float): Float =
  (windowWidthDp - SESSION_GUTTER_DP).coerceAtLeast(0f)

/**
 * The value to report once the Session drawer stops moving, or null while it still animates or
 * when JavaScript already knows. An interrupted open that settles Closed never changes
 * `currentValue`, so the report is tied to the end of each animation, not to a value change.
 */
fun sessionSettledReport(animating: Boolean, settledOpen: Boolean, lastReported: Boolean): Boolean? =
  if (animating) null else settledReport(settledOpen, lastReported)

enum class DragOwner { Content, Drawer }

/**
 * Who takes a horizontal drag that starts while the Session drawer is closed (#6140). It can't
 * follow a drag toward its own side, so the content keeps that one: a code block scrolls, a row
 * swipes. A drag toward the opening side opens the drawer unless a scroller under the down can
 * still scroll back.
 */
fun closedDrawerDragOwner(towardOpening: Boolean, scrollerCanScrollBack: Boolean): DragOwner =
  if (!towardOpening || scrollerCanScrollBack) DragOwner.Content else DragOwner.Drawer

enum class DragAxis { Horizontal, Vertical }

/**
 * The axis of a drag that moved [dx], [dy] px, or null while it is undecided. Half a touch slop
 * decides a sideways drag, so the content can keep it before the drawer's own slop claims it.
 */
fun dragAxis(dx: Float, dy: Float, slop: Float): DragAxis? {
  val x = kotlin.math.abs(dx)
  val y = kotlin.math.abs(dy)
  return when {
    x > slop / 2 && x > y -> DragAxis.Horizontal
    y > slop -> DragAxis.Vertical
    else -> null
  }
}

/** The smallest change in the open fraction worth reporting to JavaScript. */
private const val PROGRESS_STEP = 0.01f

/** Float slack, so a move of exactly one step (0.5 -> 0.51 is 0.0099999 in Float) still counts. */
private const val PROGRESS_SLACK = 1e-5f

/** Report a new open fraction once it moves a visible step or reaches either end. */
fun progressChanged(last: Float, next: Float): Boolean =
  last < 0f ||
    ((next == 0f || next == 1f) && next != last) ||
    kotlin.math.abs(next - last) >= PROGRESS_STEP - PROGRESS_SLACK
