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

@OptimizedRecord
data class TileRecord(
  @Field val text: String = "",
  @Field val symbol: Boolean = false,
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
  @Field val fontSize: Float = 0f,
  @Field val minSize: Float = 0f,
) : Record

@OptimizedRecord
data class MenuItemRecord(
  @Field val label: String = "",
  @Field val symbol: String = "",
  @Field val destructive: Boolean = false,
  @Field val testTag: String? = null,
) : Record

@OptimizedRecord
data class RowRecord(
  @Field val key: String = "",
  @Field val title: String = "",
  @Field val detail: String? = null,
  @Field val dotColor: Color? = null,
  @Field val singleLine: Boolean = false,
  @Field val tiles: List<TileRecord> = emptyList(),
  @Field val leadingSymbol: String? = null,
  @Field val leadingIcon: String? = null,
  @Field val badge: BadgeRecord? = null,
  @Field val badgeRoom: Boolean = false,
  @Field val check: Boolean = false,
  @Field val busy: Boolean = false,
  @Field val chevron: Boolean = false,
  @Field val menuLabel: String? = null,
  @Field val menu: List<MenuItemRecord> = emptyList(),
  @Field val selected: Boolean? = null,
  @Field val enabled: Boolean = true,
  @Field val accessibilityLabel: String = "",
  @Field val testTag: String? = null,
) : Record

@OptimizedRecord
data class SectionRecord(
  @Field val key: String = "",
  @Field val title: String? = null,
  @Field val footer: String? = null,
  @Field val rows: List<RowRecord> = emptyList(),
) : Record

@OptimizedRecord
data class ListColors(
  @Field val fill: Color? = null,
  @Field val selectedFill: Color? = null,
  @Field val selectedText: Color? = null,
  @Field val muted: Color? = null,
  @Field val accent: Color? = null,
  @Field val busy: Color? = null,
  @Field val heading: Color? = null,
  @Field val danger: Color? = null,
  @Field val menuIcon: Color? = null,
) : Record

@OptimizedRecord
data class ListMetrics(
  @Field val outerRadius: Float = 0f,
  @Field val innerRadius: Float = 0f,
  @Field val gap: Float = 0f,
  @Field val inset: Float = 0f,
  @Field val textInset: Float = 0f,
  @Field val sectionTop: Float = 0f,
  @Field val sectionGap: Float = 0f,
  @Field val footerTop: Float = 0f,
  @Field val bottom: Float = 0f,
  @Field val icon: Float = 24f,
  @Field val touch: Float = 48f,
  @Field val dot: Float = 8f,
  @Field val dotGap: Float = 8f,
  @Field val badgeRoom: Float = 0f,
  @Field val overlap: Float = 0f,
  @Field val busy: Float = 24f,
  @Field val menuWidth: Float = 0f,
  @Field val menuIcon: Float = 24f,
) : Record

@OptimizedRecord
data class RowEvent(@Field val rowKey: String = "", @Field val index: Int = -1) : Record

@OptimizedComposeProps
data class EnvironmentListProps(
  val sections: List<SectionRecord> = emptyList(),
  val colors: ListColors = ListColors(),
  val metrics: ListMetrics = ListMetrics(),
  val symbolFont: String? = null,
  val busyLabel: String = "",
  val listTestID: String? = null,
  val modifiers: ModifierList = emptyList(),
) : ComposeProps

@Composable
fun FunctionalComposableScope.EnvironmentListContent(
  props: EnvironmentListProps,
  onRowPress: (String) -> Unit,
  onMenuAction: (String, Int) -> Unit,
  onRevealed: () -> Unit,
) {
  EnvironmentList(
    list = props,
    onRowPress = onRowPress,
    onMenuAction = onMenuAction,
    onRevealed = onRevealed,
    modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher),
  )
}

class EnvironmentListModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("EnvironmentList")
    OnCreate { Thread(::preloadEnvironmentList, "environment-list-preload").start() }
    ExpoUIView<EnvironmentListProps>("EnvironmentListView") {
      val onRowPress by Event<RowEvent>()
      val onMenuAction by Event<RowEvent>()
      val onRevealed by Event<RowEvent>()
      Content { props ->
        EnvironmentListContent(
          props,
          onRowPress = { key -> onRowPress(RowEvent(key)) },
          onMenuAction = { key, index -> onMenuAction(RowEvent(key, index)) },
          onRevealed = { onRevealed(RowEvent()) },
        )
      }
    }
  }
}

/**
 * Loads the list view's classes (ours and the Compose components it draws) on a background thread
 * when the module is created, so opening the environment sheet for the first time does not pay
 * for class loading in its first frame.
 */
internal fun preloadEnvironmentList() {
  val loader = EnvironmentListModule::class.java.classLoader ?: return
  PRELOADED_CLASSES.forEach { name ->
    try {
      Class.forName(name, true, loader)
    } catch (_: Throwable) {
    }
  }
}

internal val PRELOADED_CLASSES = listOf(
  "expo.modules.environmentlist.EnvironmentListProps",
  "expo.modules.environmentlist.SectionRecord",
  "expo.modules.environmentlist.RowRecord",
  "expo.modules.environmentlist.TileRecord",
  "expo.modules.environmentlist.BadgeRecord",
  "expo.modules.environmentlist.MenuItemRecord",
  "expo.modules.environmentlist.ListColors",
  "expo.modules.environmentlist.ListMetrics",
  "expo.modules.environmentlist.EnvironmentRowKt",
  "expo.modules.environmentlist.EnvironmentRowModelKt",
  "expo.modules.environmentlist.ListEntry",
  "androidx.compose.foundation.lazy.LazyDslKt",
  "androidx.compose.foundation.lazy.LazyListStateKt",
  "androidx.compose.material3.ListItemKt",
  "androidx.compose.material3.BadgeKt",
  "androidx.compose.material3.AndroidMenu_androidKt",
  "androidx.compose.material3.LoadingIndicatorKt",
)
