@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package expo.modules.environmentlist

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.facebook.react.common.assets.ReactFontManager
import expo.modules.ui.composeOrNull
import androidx.compose.ui.text.font.Typeface as ComposeTypeface

/**
 * The Android environment sheet's whole list as one Compose tree: section headings, segmented
 * Material 3 `ListItem` rows with Host tiles, status dot, count badge, check, busy indicator,
 * chevron and an anchored ⋯ menu, and section footers. React Native mounts this one view instead
 * of a view per row element, so the list mounts and lays out in one short frame.
 */
private const val REVEAL_PER_FRAME = 2

@Composable
fun EnvironmentList(
  list: EnvironmentListProps,
  onRowPress: (String) -> Unit,
  onMenuAction: (String, Int) -> Unit,
  onRevealed: () -> Unit,
  modifier: Modifier = Modifier,
) {
  val symbols = symbolFamily(list.symbolFont)
  val entries = remember(list.sections) { listEntries(list.sections) }
  var shown by remember { mutableIntStateOf(0) }
  var announced by remember { mutableStateOf(false) }
  val revealed by rememberUpdatedState(onRevealed)
  LaunchedEffect(entries.size) {
    while (shown < entries.size) {
      shown = nextShown(shown, entries.size, REVEAL_PER_FRAME)
      withFrameNanos {}
      if (!announced) {
        withFrameNanos {}
        announced = true
        revealed()
      }
    }
    if (!announced) {
      withFrameNanos {}
      announced = true
      revealed()
    }
  }
  val metrics = list.metrics
  LazyColumn(
    modifier = modifier
      .fillMaxSize()
      .semantics { testTagsAsResourceId = true }
      .then(list.listTestID?.let { Modifier.testTag(it) } ?: Modifier),
    contentPadding = PaddingValues(bottom = metrics.bottom.dp),
  ) {
    itemsIndexed(entries, key = { _, entry -> entry.key }) { index, entry ->
      val visible by remember(index) { derivedStateOf { index < shown } }
      if (!visible) return@itemsIndexed
      when (entry) {
        is ListEntry.Heading -> Heading(entry.title, list)
        is ListEntry.Footer -> Text(
          entry.text,
          color = list.colors.muted.composeOrNull ?: Color.Unspecified,
          style = MaterialTheme.typography.bodySmall,
          modifier = Modifier.padding(start = metrics.textInset.dp, top = metrics.footerTop.dp, end = metrics.textInset.dp),
        )
        is ListEntry.Row -> {
          val row = list.sections[entry.section].rows[entry.index]
          EnvironmentRow(row, entry.first, entry.last, list, symbols, onRowPress, onMenuAction)
        }
      }
    }
  }
}

@Composable
private fun symbolFamily(name: String?): FontFamily? {
  val context = LocalContext.current
  return remember(name) {
    name?.let {
      val typeface = ReactFontManager.getInstance().getTypeface(it, android.graphics.Typeface.NORMAL, context.assets)
      FontFamily(ComposeTypeface(typeface))
    }
  }
}

@Composable
private fun Heading(title: String?, list: EnvironmentListProps) {
  val metrics = list.metrics
  if (title == null) {
    Spacer(Modifier.fillMaxWidth().height(metrics.sectionTop.dp))
    return
  }
  Text(
    title,
    color = list.colors.heading.composeOrNull ?: MaterialTheme.colorScheme.primary,
    style = MaterialTheme.typography.labelLarge,
    fontWeight = FontWeight.Bold,
    modifier = Modifier
      .padding(start = metrics.textInset.dp, top = metrics.sectionTop.dp, end = metrics.textInset.dp, bottom = metrics.sectionGap.dp)
      .semantics { heading() },
  )
}

@Composable
private fun Symbol(name: String, family: FontFamily, color: Color, size: Float) {
  val fontSize = with(LocalDensity.current) { size.dp.toSp() }
  Text(
    name,
    fontFamily = family,
    color = color,
    fontSize = fontSize,
    lineHeight = fontSize,
    maxLines = 1,
    modifier = Modifier.clearAndSetSemantics {},
  )
}

@Composable
private fun EnvironmentRow(
  row: RowRecord,
  first: Boolean,
  last: Boolean,
  list: EnvironmentListProps,
  symbols: FontFamily?,
  onRowPress: (String) -> Unit,
  onMenuAction: (String, Int) -> Unit,
) {
  val metrics = list.metrics
  val colors = list.colors
  val radii = segmentRadii(first, last, metrics.outerRadius, metrics.innerRadius)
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
    RowPress.Click -> Modifier.clickable { onRowPress(row.key) }
    RowPress.Select -> Modifier.selectable(selected = chosen) { onRowPress(row.key) }
  }
  val lines = if (row.singleLine) 1 else Int.MAX_VALUE
  ListItem(
    modifier = Modifier
      .fillMaxWidth()
      .padding(start = metrics.inset.dp, top = segmentGapAbove(first, metrics.gap).dp, end = metrics.inset.dp)
      .clip(shape)
      .then(press)
      .semantics { contentDescription = row.accessibilityLabel }
      .then(row.testTag?.let { Modifier.testTag(it) } ?: Modifier),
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
          Text(detail, style = MaterialTheme.typography.bodyMedium, maxLines = lines, overflow = TextOverflow.Ellipsis)
        }
      }
    },
    leadingContent = leading(row, list, symbols),
    trailingContent = trailing(row, list, symbols, onMenuAction),
  )
}

private fun leading(row: RowRecord, list: EnvironmentListProps, symbols: FontFamily?): (@Composable () -> Unit)? {
  val metrics = list.metrics
  val icon = when (row.leadingIcon) {
    "add" -> R.drawable.environment_list_add
    "open" -> R.drawable.environment_list_open
    else -> null
  }
  if (icon != null) {
    return { Icon(painterResource(icon), contentDescription = null, modifier = Modifier.size(metrics.icon.dp)) }
  }
  val symbol = row.leadingSymbol
  if (symbol != null && symbols != null && row.tiles.isEmpty()) {
    return { Symbol(symbol, symbols, list.colors.muted.composeOrNull ?: Color.Unspecified, metrics.icon) }
  }
  if (row.tiles.isEmpty()) return null
  return {
    val room = if (row.badgeRoom) Modifier.padding(top = metrics.badgeRoom.dp, end = metrics.badgeRoom.dp) else Modifier
    val badge = row.badge
    Box(Modifier.clearAndSetSemantics {}) {
      if (badge == null) {
        Box(room) { Tiles(row.tiles, metrics.overlap, symbols) }
      } else {
        BadgedBox(
          modifier = room.testTag("drawer-host-badge"),
          badge = {
            Badge(
              modifier = Modifier.defaultMinSize(minWidth = badge.minSize.dp, minHeight = badge.minSize.dp),
              containerColor = badge.container.composeOrNull ?: MaterialTheme.colorScheme.error,
              contentColor = badge.content.composeOrNull ?: MaterialTheme.colorScheme.onError,
            ) { BadgeLabel(badge) }
          },
        ) { Tiles(row.tiles, metrics.overlap, symbols) }
      }
    }
  }
}

@Composable
private fun BadgeLabel(badge: BadgeRecord) {
  if (badge.fontSize <= 0f) {
    Text(badge.label)
    return
  }
  val fontSize = with(LocalDensity.current) { badge.fontSize.dp.toSp() }
  Text(badge.label, fontSize = fontSize, lineHeight = fontSize)
}

@Composable
private fun Tiles(tiles: List<TileRecord>, overlap: Float, symbols: FontFamily?) {
  Row(horizontalArrangement = Arrangement.spacedBy((-overlap).dp)) {
    tiles.forEach { Tile(it, symbols) }
  }
}

@Composable
private fun Tile(tile: TileRecord, symbols: FontFamily?) {
  val fontSize = with(LocalDensity.current) { tile.fontSize.dp.toSp() }
  val ink = tile.ink.composeOrNull ?: Color.Unspecified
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
    if (tile.symbol && symbols != null) {
      Symbol(tile.text, symbols, ink, tile.fontSize)
    } else {
      Text(
        if (tile.symbol) "" else tile.text,
        color = ink,
        fontSize = fontSize,
        lineHeight = fontSize,
        textAlign = TextAlign.Center,
        maxLines = 1,
      )
    }
  }
}

private fun trailing(
  row: RowRecord,
  list: EnvironmentListProps,
  symbols: FontFamily?,
  onMenuAction: (String, Int) -> Unit,
): (@Composable () -> Unit)? {
  val menuLabel = row.menuLabel
  if (!row.check && !row.busy && !row.chevron && menuLabel == null) return null
  val metrics = list.metrics
  val colors = list.colors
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
          modifier = Modifier.size(metrics.busy.dp).semantics { contentDescription = list.busyLabel },
        )
      }
      if (row.chevron) {
        Icon(
          painterResource(R.drawable.environment_list_chevron),
          contentDescription = null,
          modifier = Modifier.size(metrics.icon.dp),
        )
      }
      if (menuLabel != null) RowMenu(row, menuLabel, list, symbols, onMenuAction)
    }
  }
}

@Composable
private fun RowMenu(
  row: RowRecord,
  label: String,
  list: EnvironmentListProps,
  symbols: FontFamily?,
  onMenuAction: (String, Int) -> Unit,
) {
  val metrics = list.metrics
  val colors = list.colors
  var expanded by rememberSaveable(row.key) { mutableStateOf(false) }
  Box {
    IconButton(
      onClick = { expanded = true },
      modifier = Modifier
        .defaultMinSize(minWidth = metrics.touch.dp, minHeight = metrics.touch.dp)
        .semantics { contentDescription = label }
        .testTag("action-menu-trigger"),
    ) {
      Icon(
        painterResource(R.drawable.environment_list_more),
        contentDescription = null,
        tint = colors.muted.composeOrNull ?: MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.size(metrics.icon.dp),
      )
    }
    DropdownMenu(
      expanded = expanded,
      onDismissRequest = { expanded = false },
      modifier = Modifier.width(metrics.menuWidth.dp),
    ) {
      menuGroups(row.menu).forEachIndexed { group, indices ->
        if (group > 0) HorizontalDivider()
        indices.forEach { index ->
          val item = row.menu[index]
          val tint = if (item.destructive) colors.danger.composeOrNull ?: MaterialTheme.colorScheme.error
          else colors.menuIcon.composeOrNull ?: MaterialTheme.colorScheme.onSurface
          DropdownMenuItem(
            text = { Text(item.label) },
            onClick = {
              expanded = false
              onMenuAction(row.key, index)
            },
            leadingIcon = symbols?.let { family -> { Symbol(item.symbol, family, tint, metrics.menuIcon) } },
            colors = if (item.destructive) MenuDefaults.itemColors(textColor = tint) else MenuDefaults.itemColors(),
            modifier = Modifier
              .semantics { role = Role.Button }
              .then(item.testTag?.let { Modifier.testTag(it) } ?: Modifier),
          )
        }
      }
    }
  }
}
