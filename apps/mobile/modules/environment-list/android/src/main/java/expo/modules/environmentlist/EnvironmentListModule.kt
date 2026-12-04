package expo.modules.environmentlist

import android.graphics.Color
import androidx.compose.runtime.Composable
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import expo.modules.ui.ExpoUIView
import expo.modules.ui.ModifierList
import expo.modules.ui.ModifierRegistry
import expo.modules.ui.findChildSlotView
import expo.modules.ui.renderSlot

@OptimizedRecord
data class TileRecord(
  @Field val text: String = "",
  @Field val fill: Color? = null,
  @Field val ink: Color? = null,
  @Field val size: Float = 0f,
  @Field val inset: Float = 0f,
  @Field val corner: Float = 0f,
  @Field val innerCorner: Float = 0f,
  @Field val ring: Color? = null,
  @Field val fontSize: Float = 0f,
) : Record

@OptimizedRecord
data class BadgeRecord(
  @Field val label: String = "",
  @Field val container: Color? = null,
  @Field val content: Color? = null,
) : Record

@OptimizedRecord
data class RowColors(
  @Field val fill: Color? = null,
  @Field val selectedFill: Color? = null,
  @Field val selectedText: Color? = null,
  @Field val muted: Color? = null,
  @Field val accent: Color? = null,
  @Field val busy: Color? = null,
) : Record

@OptimizedRecord
data class RowMetrics(
  @Field val outerRadius: Float = 0f,
  @Field val innerRadius: Float = 0f,
  @Field val gap: Float = 0f,
  @Field val inset: Float = 0f,
  @Field val icon: Float = 24f,
  @Field val touch: Float = 48f,
  @Field val dot: Float = 8f,
  @Field val dotGap: Float = 8f,
  @Field val badgeRoom: Float = 0f,
  @Field val overlap: Float = 0f,
  @Field val busy: Float = 24f,
) : Record

@OptimizedRecord
data class RowPressEvent(@Field val target: String = "") : Record

@OptimizedComposeProps
data class EnvironmentRowProps(
  val title: String = "",
  val detail: String? = null,
  val dotColor: Color? = null,
  val singleLine: Boolean = false,
  val tiles: List<TileRecord> = emptyList(),
  val badge: BadgeRecord? = null,
  val badgeRoom: Boolean = false,
  val leadingIcon: String? = null,
  val check: Boolean = false,
  val busy: Boolean = false,
  val busyLabel: String = "",
  val chevron: Boolean = false,
  val menuLabel: String? = null,
  val selected: Boolean? = null,
  val enabled: Boolean = true,
  val accessibilityLabel: String = "",
  val rowTestID: String? = null,
  val first: Boolean = true,
  val last: Boolean = true,
  val colors: RowColors = RowColors(),
  val metrics: RowMetrics = RowMetrics(),
  val modifiers: ModifierList = emptyList(),
) : ComposeProps

@Composable
fun FunctionalComposableScope.EnvironmentRowContent(
  props: EnvironmentRowProps,
  onPress: () -> Unit,
  onMenu: () -> Unit,
) {
  val tileSlot = findChildSlotView(view, "tile")
  val menuSlot = findChildSlotView(view, "menu")
  val glyphSlots = props.tiles.indices.map { findChildSlotView(view, glyphSlot(it)) }
  EnvironmentRow(
    row = props,
    onPress = onPress,
    onMenu = onMenu,
    modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher),
    tile = tileSlot?.let { slot -> { slot.renderSlot() } },
    glyph = { index -> glyphSlots.getOrNull(index)?.let { slot -> { slot.renderSlot() } } },
    menu = menuSlot?.let { slot -> { slot.renderSlot() } },
  )
}

class EnvironmentListModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EnvironmentList")
    ExpoUIView<EnvironmentRowProps>("EnvironmentRowView") {
      val onRowPress by Event<RowPressEvent>()
      Content { props ->
        EnvironmentRowContent(
          props,
          onPress = { onRowPress(RowPressEvent("row")) },
          onMenu = { onRowPress(RowPressEvent("menu")) },
        )
      }
    }
  }
}
