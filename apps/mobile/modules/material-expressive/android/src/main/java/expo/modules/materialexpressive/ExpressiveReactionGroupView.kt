@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package expo.modules.materialexpressive

import android.graphics.Color
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.material3.ToggleButtonShapes
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.unit.dp
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import expo.modules.ui.ModifierList
import expo.modules.ui.ModifierRegistry
import expo.modules.ui.compose

class ReactionItem : Record {
  @Field val emoji: String = ""
  @Field val label: String = ""
  @Field val checked: Boolean = false
}

@OptimizedComposeProps
data class ExpressiveReactionGroupProps(
  val items: List<ReactionItem> = emptyList(),
  val columns: Int = 4,
  val containerColor: Color? = null,
  val checkedContainerColor: Color? = null,
  val reduceMotion: Boolean = false,
  val modifiers: ModifierList = emptyList(),
) : ComposeProps

@OptimizedRecord
data class ReactionEvent(@Field val emoji: String = "", @Field val checked: Boolean = false) : Record

enum class ReactionPlace { Leading, Middle, Trailing }

fun reactionPlace(index: Int, count: Int): ReactionPlace = when {
  index == 0 -> ReactionPlace.Leading
  index == count - 1 -> ReactionPlace.Trailing
  else -> ReactionPlace.Middle
}

/** Connected button groups of emoji toggles, announced as checkboxes with the label JS gives. */
@Composable
fun FunctionalComposableScope.ExpressiveReactionGroupContent(
  props: ExpressiveReactionGroupProps,
  onReact: (ReactionEvent) -> Unit,
) {
  MaterialExpressiveTheme(
    motionScheme = if (props.reduceMotion) MotionScheme.standard() else MotionScheme.expressive(),
  ) {
    Column(
      modifier = ModifierRegistry
        .applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
        .fillMaxWidth()
        .semantics { testTagsAsResourceId = true },
      verticalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
    ) {
      props.items.chunked(props.columns.coerceAtLeast(1)).forEach { row ->
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
        ) {
          row.forEachIndexed { index, item ->
            ToggleButton(
              checked = item.checked,
              onCheckedChange = { onReact(ReactionEvent(item.emoji, it)) },
              modifier = Modifier
                .weight(1f)
                .heightIn(min = 48.dp)
                .testTag("reaction-${item.emoji}")
                .clearAndSetSemantics {
                  role = Role.Checkbox
                  toggleableState = toggleState(item.checked)
                  contentDescription = item.label
                  onClick(label = item.label) {
                    onReact(ReactionEvent(item.emoji, !item.checked))
                    true
                  }
                },
              shapes = reactionShapes(reactionPlace(index, row.size)),
              colors = ToggleButtonDefaults.colors(
                containerColor = props.containerColor.compose,
                checkedContainerColor = props.checkedContainerColor.compose,
              ),
              contentPadding = PaddingValues(0.dp),
            ) {
              Text(item.emoji, style = MaterialTheme.typography.titleLarge)
            }
          }
        }
      }
    }
  }
}

@Composable
private fun reactionShapes(place: ReactionPlace): ToggleButtonShapes = when (place) {
  ReactionPlace.Leading -> ButtonGroupDefaults.connectedLeadingButtonShapes()
  ReactionPlace.Middle -> ButtonGroupDefaults.connectedMiddleButtonShapes()
  ReactionPlace.Trailing -> ButtonGroupDefaults.connectedTrailingButtonShapes()
}
