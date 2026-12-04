@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package expo.modules.environmentlist

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import expo.modules.ui.composeOrNull

/**
 * One environment-sheet row as a single Compose subtree: a Material 3 `ListItem` in a segmented
 * group with its Host tiles, status dot, count badge and trailing controls. React Native mounts only
 * this view (plus optional slots for a symbol glyph, a React Native tile and the open menu), instead
 * of one view per element, so a list of rows mounts and lays out in one short frame.
 */
@Composable
fun EnvironmentRow(
  row: EnvironmentRowProps,
  onPress: () -> Unit,
  onMenu: () -> Unit,
  modifier: Modifier = Modifier,
  tile: (@Composable () -> Unit)?,
  glyph: (Int) -> (@Composable () -> Unit)?,
  menu: (@Composable () -> Unit)?,
) {
  val metrics = row.metrics
  val colors = row.colors
  val radii = segmentRadii(row.first, row.last, metrics.outerRadius, metrics.innerRadius)
  val shape = RoundedCornerShape(
    topStart = radii.top.dp,
    topEnd = radii.top.dp,
    bottomStart = radii.bottom.dp,
    bottomEnd = radii.bottom.dp,
  )
  val chosen = row.selected == true
  val fill = (if (chosen) colors.selectedFill else colors.fill).composeOrNull
  val press = when (rowPress(row.enabled, row.selected)) {
    RowPress.None -> Modifier
    RowPress.Click -> Modifier.clickable(onClick = onPress)
    RowPress.Select -> Modifier.selectable(selected = chosen, onClick = onPress)
  }
  val lines = if (row.singleLine) 1 else Int.MAX_VALUE
  ListItem(
    modifier = modifier
      .fillMaxWidth()
      .padding(
        start = metrics.inset.dp,
        top = segmentGapAbove(row.first, metrics.gap).dp,
        end = metrics.inset.dp,
      )
      .clip(shape)
      .then(press)
      .semantics {
        contentDescription = row.accessibilityLabel
        testTagsAsResourceId = true
      }
      .then(row.rowTestID?.let { Modifier.testTag(it) } ?: Modifier),
    colors = ListItemDefaults.colors(containerColor = fill ?: ListItemDefaults.containerColor),
    headlineContent = {
      Text(
        row.title,
        color = if (chosen) colors.selectedText.composeOrNull ?: Color.Unspecified else Color.Unspecified,
        style = MaterialTheme.typography.bodyLarge,
        maxLines = lines,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.clearAndSetSemantics {},
      )
    },
    supportingContent = row.detail?.let { detail ->
      {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(metrics.dotGap.dp),
          modifier = Modifier.clearAndSetSemantics {},
        ) {
          row.dotColor.composeOrNull?.let { dot ->
            Box(Modifier.size(metrics.dot.dp).clip(CircleShape).background(dot))
          }
          Text(
            detail,
            style = MaterialTheme.typography.bodyMedium,
            maxLines = lines,
            overflow = TextOverflow.Ellipsis,
          )
        }
      }
    },
    leadingContent = leading(row, tile, glyph),
    trailingContent = trailing(row, onMenu, menu),
  )
}

private fun leading(
  row: EnvironmentRowProps,
  tile: (@Composable () -> Unit)?,
  glyph: (Int) -> (@Composable () -> Unit)?,
): (@Composable () -> Unit)? {
  val metrics = row.metrics
  val icon = when (row.leadingIcon) {
    "add" -> R.drawable.environment_list_add
    "open" -> R.drawable.environment_list_open
    else -> null
  }
  if (icon != null) {
    return { Icon(painterResource(icon), contentDescription = null, modifier = Modifier.size(metrics.icon.dp)) }
  }
  if (tile == null && row.tiles.isEmpty()) return null
  return {
    val room = if (row.badgeRoom) Modifier.padding(top = metrics.badgeRoom.dp, end = metrics.badgeRoom.dp) else Modifier
    val face: @Composable () -> Unit = { tile?.invoke() ?: Tiles(row.tiles, metrics.overlap, glyph) }
    val badge = row.badge
    Box(Modifier.clearAndSetSemantics {}) {
      if (badge == null) {
        Box(room) { face() }
      } else {
        BadgedBox(
          modifier = room.testTag("drawer-host-badge"),
          badge = {
            Badge(
              containerColor = badge.container.composeOrNull ?: MaterialTheme.colorScheme.error,
              contentColor = badge.content.composeOrNull ?: MaterialTheme.colorScheme.onError,
            ) { Text(badge.label) }
          },
        ) { face() }
      }
    }
  }
}

@Composable
private fun Tiles(tiles: List<TileRecord>, overlap: Float, glyph: (Int) -> (@Composable () -> Unit)?) {
  Row(horizontalArrangement = Arrangement.spacedBy((-overlap).dp)) {
    tiles.forEachIndexed { index, tile -> Tile(tile, glyph(index)) }
  }
}

@Composable
private fun Tile(tile: TileRecord, glyph: (@Composable () -> Unit)?) {
  val fontSize = with(LocalDensity.current) { tile.fontSize.dp.toSp() }
  Box(
    contentAlignment = Alignment.Center,
    modifier = Modifier
      .clip(RoundedCornerShape(tile.corner.dp))
      .then(tile.ring.composeOrNull?.let { Modifier.background(it) } ?: Modifier)
      .padding(tile.inset.dp)
      .size(tile.size.dp)
      .clip(RoundedCornerShape(tile.innerCorner.dp))
      .then(tile.fill.composeOrNull?.let { Modifier.background(it) } ?: Modifier),
  ) {
    if (glyph != null) {
      glyph()
    } else {
      Text(
        tile.text,
        color = tile.ink.composeOrNull ?: Color.Unspecified,
        fontSize = fontSize,
        lineHeight = fontSize,
        textAlign = TextAlign.Center,
        maxLines = 1,
      )
    }
  }
}

private fun trailing(
  row: EnvironmentRowProps,
  onMenu: () -> Unit,
  menu: (@Composable () -> Unit)?,
): (@Composable () -> Unit)? {
  val menuLabel = row.menuLabel
  if (!row.check && !row.busy && !row.chevron && menuLabel == null) return null
  val metrics = row.metrics
  val colors = row.colors
  return {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
      if (row.check) {
        Icon(
          painterResource(R.drawable.environment_list_check),
          contentDescription = null,
          tint = colors.accent.composeOrNull ?: MaterialTheme.colorScheme.primary,
          modifier = Modifier.size(metrics.icon.dp),
        )
      }
      if (row.busy) {
        LoadingIndicator(
          color = colors.busy.composeOrNull ?: MaterialTheme.colorScheme.primary,
          modifier = Modifier.size(metrics.busy.dp).semantics { contentDescription = row.busyLabel },
        )
      }
      if (row.chevron) {
        Icon(
          painterResource(R.drawable.environment_list_chevron),
          contentDescription = null,
          modifier = Modifier.size(metrics.icon.dp),
        )
      }
      if (menuLabel != null) {
        Box {
          IconButton(
            onClick = onMenu,
            modifier = Modifier
              .defaultMinSize(minWidth = metrics.touch.dp, minHeight = metrics.touch.dp)
              .semantics { contentDescription = menuLabel }
              .testTag("action-menu-trigger"),
          ) {
            Icon(
              painterResource(R.drawable.environment_list_more),
              contentDescription = null,
              tint = colors.muted.composeOrNull ?: MaterialTheme.colorScheme.onSurfaceVariant,
              modifier = Modifier.size(metrics.icon.dp),
            )
          }
          if (menu != null) Box(Modifier.matchParentSize()) { menu() }
        }
      }
    }
  }
}
