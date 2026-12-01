package expo.modules.materialexpressive

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ui.ExpoUIView

class MaterialExpressiveModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MaterialExpressive")
    ExpoUIView<ExpressiveIconButtonProps>("ExpressiveIconButtonView") {
      val onButtonPress by Event<ButtonPressEvent>()

      Content { props ->
        ExpressiveIconButtonContent(props) { onButtonPress(ButtonPressEvent()) }
      }
    }
    ExpoUIView<ExpressiveCheckableMenuItemProps>("ExpressiveCheckableMenuItemView") {
      val onMenuItemChecked by Event<MenuItemCheckedEvent>()

      Content { props ->
        ExpressiveCheckableMenuItemContent(props) { onMenuItemChecked(MenuItemCheckedEvent(it)) }
      }
    }
    ExpoUIView<ExpressiveReactionGroupProps>("ExpressiveReactionGroupView") {
      val onReaction by Event<ReactionEvent>()

      Content { props ->
        ExpressiveReactionGroupContent(props) { onReaction(it) }
      }
    }
  }
}
