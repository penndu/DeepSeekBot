@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package expo.modules.materialexpressive

import android.graphics.Color
import androidx.compose.material3.CheckableDropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import expo.modules.ui.ModifierList
import expo.modules.ui.ModifierRegistry
import expo.modules.ui.UIComposableScope
import expo.modules.ui.compose

@OptimizedComposeProps
data class ExpressiveCheckableMenuItemProps(
  val label: String = "",
  val checked: Boolean = false,
  val enabled: Boolean = true,
  val index: Int = 0,
  val count: Int = 1,
  val containerColor: Color? = null,
  val checkedContainerColor: Color? = null,
  val checkedContentColor: Color? = null,
  val modifiers: ModifierList = emptyList(),
) : ComposeProps

@OptimizedRecord
data class MenuItemCheckedEvent(@Field val checked: Boolean = false) : Record

fun toggleState(checked: Boolean): ToggleableState =
  if (checked) ToggleableState.On else ToggleableState.Off

/** A menu item that toggles and leaves the menu open. Its children are the mark of the checked state. */
@Composable
fun FunctionalComposableScope.ExpressiveCheckableMenuItemContent(
  props: ExpressiveCheckableMenuItemProps,
  onCheckedChange: (Boolean) -> Unit,
) {
  CheckableDropdownMenuItem(
    checked = props.checked,
    onCheckedChange = onCheckedChange,
    text = { Text(props.label, style = MaterialTheme.typography.labelLarge) },
    shapes = MenuDefaults.itemShape(index = props.index, count = props.count),
    modifier = ModifierRegistry
      .applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
      .semantics {
        role = Role.Checkbox
        toggleableState = toggleState(props.checked)
      },
    checkedLeadingIcon = { Children(UIComposableScope()) },
    enabled = props.enabled,
    colors = MenuDefaults.selectableItemColors(
      containerColor = props.containerColor.compose,
      selectedContainerColor = props.checkedContainerColor.compose,
      selectedTextColor = props.checkedContentColor.compose,
      selectedLeadingIconColor = props.checkedContentColor.compose,
    ),
  )
}
