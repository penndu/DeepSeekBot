@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package expo.modules.materialexpressive

import android.graphics.Color
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.runtime.Composable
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
data class ExpressiveIconButtonProps(
  val enabled: Boolean = true,
  val containerColor: Color? = null,
  val contentColor: Color? = null,
  val reduceMotion: Boolean = false,
  val modifiers: ModifierList = emptyList(),
) : ComposeProps

@OptimizedRecord
class ButtonPressEvent : Record

enum class IconButtonKind { Filled, Plain }

fun iconButtonKind(container: Color?): IconButtonKind =
  if (container == null) IconButtonKind.Plain else IconButtonKind.Filled

/**
 * An icon button whose corner shape morphs while it is pressed. With a container colour it is a
 * filled button, without one a standard button. Disabled colours are Material's own.
 */
@Composable
fun FunctionalComposableScope.ExpressiveIconButtonContent(
  props: ExpressiveIconButtonProps,
  onPress: () -> Unit,
) {
  val modifier =
    ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  MaterialExpressiveTheme(
    motionScheme = if (props.reduceMotion) MotionScheme.standard() else MotionScheme.expressive(),
  ) {
    when (iconButtonKind(props.containerColor)) {
      IconButtonKind.Filled ->
        FilledIconButton(
          onClick = onPress,
          shapes = IconButtonDefaults.shapes(),
          modifier = modifier,
          enabled = props.enabled,
          colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = props.containerColor.compose,
            contentColor = props.contentColor.compose,
          ),
        ) { Children(UIComposableScope()) }

      IconButtonKind.Plain ->
        IconButton(
          onClick = onPress,
          shapes = IconButtonDefaults.shapes(),
          modifier = modifier,
          enabled = props.enabled,
          colors = IconButtonDefaults.iconButtonColors(contentColor = props.contentColor.compose),
        ) { Children(UIComposableScope()) }
    }
  }
}
