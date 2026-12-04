import { HOST_SYMBOLS } from '@botharness/host-client/ui/design/host-look';
import {
  BadgedBox,
  Box,
  Host,
  Icon,
  IconButton,
  LazyColumn,
  ListItem,
  RNHostView,
  Row,
  Text,
} from '@expo/ui/jetpack-compose';
import {
  Shapes,
  background,
  clickable,
  clip,
  defaultMinSize,
  fillMaxSize,
  fillMaxWidth,
  height,
  padding,
  selectable,
  semantics,
  size,
  testID as testTag,
} from '@expo/ui/jetpack-compose/modifiers';
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { View } from 'react-native';

import { SHEET_GROUP } from '../chat/sheet';
import { settingsColors } from '../design/controls';
import { hostTheme, materialType } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { androidSettings, radius, space, workspaceStack } from '../design/tokens';
import { ActionMenuColumn } from '../primitives/action-menu-button.android';
import { ComposeTreeContext } from '../primitives/compose-tree';
import { MaterialCountBadge } from '../primitives/count-badge.android';
import { InlineLoadingIndicator } from '../primitives/inline-loading-indicator.android';
import { LoadingIndicator } from '../primitives/loading-indicator';
import { MaterialMenu } from '../primitives/material-menu.android';
import { ROW_ICON_SOURCES } from '../primitives/row-icon-source.android';
import { useSheetContent } from '../primitives/sheet-content';
import { SystemSymbol } from '../primitives/system-symbol';
import { useSheetGroupFill } from '../primitives/sheet-group-fill';
import { useFloatingTabInset } from './floating-tab-inset';
import { hostRowBadge } from './host-drawer-model';
import { hostInitial } from './host-tile';
import type {
  EnvironmentListProps,
  EnvironmentNoteProps,
  EnvironmentRowMenu,
  EnvironmentRowProps,
  EnvironmentSectionProps,
  EnvironmentTile,
} from './environment-sheet-list-model';

const ICON = space.x6;
const INSET = space.x5;
const TEXT_INSET = space.x5 * 2;

const SEGMENTS = [
  { first: false, last: false },
  { first: true, last: false },
  { first: false, last: true },
  { first: true, last: true },
] as const;

const Segment = createContext<{ first: boolean; last: boolean }>(SEGMENTS[3]);

function Rows({ children }: { children: ReactNode }) {
  const theme = useDesignTheme();
  const tabInset = useFloatingTabInset();
  return (
    <Host {...hostTheme(theme)} style={{ flex: 1 }}>
      <ComposeTreeContext value={{ fill: false }}>
        <LazyColumn contentPadding={{ bottom: space.x5 + tabInset }} modifiers={[fillMaxSize()]}>
          {children}
        </LazyColumn>
      </ComposeTreeContext>
    </Host>
  );
}

export function EnvironmentList({ header, testID, children }: EnvironmentListProps) {
  const theme = useDesignTheme();
  const { ready, mount } = useSheetContent();
  return (
    <View
      ref={mount}
      testID={testID}
      collapsable={false}
      style={{ flex: 1, backgroundColor: theme.overlay.fill }}
    >
      {header}
      {ready ? (
        <Rows>{children}</Rows>
      ) : (
        <View
          testID="environment-sheet-loading"
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        >
          <LoadingIndicator />
        </View>
      )}
    </View>
  );
}

export function EnvironmentSection({ title, footer, children }: EnvironmentSectionProps) {
  const theme = useDesignTheme();
  const rows = Children.toArray(children);
  return (
    <>
      {title === undefined ? (
        <Box modifiers={[fillMaxWidth(), height(space.x6)]} />
      ) : (
        <Text
          color={settingsColors(theme, 'sheet').heading}
          style={{ typography: materialType.label, fontWeight: 'bold' }}
          modifiers={[padding(TEXT_INSET, space.x6, TEXT_INSET, androidSettings.sectionGap)]}
        >
          {title}
        </Text>
      )}
      {rows.map((child, index) => (
        <Segment
          key={isValidElement(child) && child.key !== null ? child.key : index}
          value={SEGMENTS[(index === 0 ? 1 : 0) + (index === rows.length - 1 ? 2 : 0)]!}
        >
          {child}
        </Segment>
      ))}
      {footer === undefined ? null : (
        <Text
          color={theme.color.muted}
          style={{ typography: materialType.meta }}
          modifiers={[padding(TEXT_INSET, space.x2, TEXT_INSET, 0)]}
        >
          {footer}
        </Text>
      )}
    </>
  );
}

export function EnvironmentNote({ children }: EnvironmentNoteProps) {
  return (
    <RNHostView
      matchContents={{ vertical: true }}
      modifiers={[fillMaxWidth(), padding(INSET, space.x6, INSET, 0)]}
    >
      <View>{children}</View>
    </RNHostView>
  );
}

function RowMenu({ menu }: { menu: EnvironmentRowMenu }) {
  const theme = useDesignTheme();
  const [open, setOpen] = useState(false);
  const button = (
    <IconButton
      onClick={() => setOpen(true)}
      modifiers={[
        defaultMinSize({ minWidth: theme.touch, minHeight: theme.touch }),
        semantics({ contentDescription: menu.label }),
        testTag('action-menu-trigger'),
      ]}
    >
      <Icon source={ROW_ICON_SOURCES.more} tint={theme.color.muted} size={ICON} />
    </IconButton>
  );
  if (!open) return button;
  return (
    <MaterialMenu expanded onDismissRequest={() => setOpen(false)} trigger={button}>
      <ActionMenuColumn actions={menu.actions} onChoose={() => setOpen(false)} />
    </MaterialMenu>
  );
}

function TileGlyph({ tile }: { tile: EnvironmentTile }) {
  const theme = useDesignTheme();
  const icon = tile.icon;
  if (icon?.kind === 'symbol') {
    const glyph = Math.round(tile.size * 0.58);
    return (
      <RNHostView matchContents>
        <View importantForAccessibility="no-hide-descendants">
          <SystemSymbol name={HOST_SYMBOLS[icon.id]} size={glyph} color={tile.ink} />
        </View>
      </RNHostView>
    );
  }
  return (
    <Text
      color={tile.ink}
      style={{
        fontSize: (icon === undefined ? theme.type.title.size : tile.size * 0.86) / theme.fontScale,
        textAlign: 'center',
      }}
    >
      {icon === undefined ? hostInitial(tile.name) : icon.emoji}
    </Text>
  );
}

const BADGE_ROOM = padding(0, space.x2, space.x2, 0);

function TileBox({ tile, room = false }: { tile: EnvironmentTile; room?: boolean }) {
  return (
    <Box
      contentAlignment="center"
      modifiers={[
        ...(room ? [BADGE_ROOM] : []),
        clip(Shapes.RoundedCorner(tile.corner)),
        ...(tile.ring === undefined ? [] : [background(tile.ring)]),
        padding(tile.inset, tile.inset, tile.inset, tile.inset),
        size(tile.size, tile.size),
        clip(Shapes.RoundedCorner(radius.md)),
        background(tile.fill),
      ]}
    >
      <TileGlyph tile={tile} />
    </Box>
  );
}

function TileStack({ tiles, room = false }: { tiles: readonly EnvironmentTile[]; room?: boolean }) {
  if (tiles.length === 1) return <TileBox tile={tiles[0]!} room={room} />;
  return (
    <Row
      horizontalArrangement={{ spacedBy: -workspaceStack.overlap }}
      modifiers={room ? [BADGE_ROOM] : []}
    >
      {tiles.map((tile) => (
        <TileBox key={tile.key} tile={tile} />
      ))}
    </Row>
  );
}

export function EnvironmentRow({
  title,
  detail,
  detailDot,
  singleLine = false,
  tile,
  tiles,
  glance,
  icon,
  check = false,
  busy = false,
  disclosure = false,
  selected,
  menu,
  accessibilityLabel,
  testID,
  onPress,
}: EnvironmentRowProps) {
  const theme = useDesignTheme();
  const segment = useContext(Segment);
  const colors = settingsColors(theme, SHEET_GROUP);
  const group = useSheetGroupFill(SHEET_GROUP);
  const fill = selected === true ? colors.selected : group.fill;
  const top = segment.first ? androidSettings.listRadius : androidSettings.innerRadius;
  const bottom = segment.last ? androidSettings.listRadius : androidSettings.innerRadius;
  const lines =
    singleLine && !theme.largeText ? { maxLines: 1, overflow: 'ellipsis' as const } : {};
  const label = accessibilityLabel ?? [title, detail].filter((part) => part).join(', ');
  const badge = glance === undefined ? undefined : hostRowBadge(glance);
  const press =
    onPress === undefined
      ? []
      : selected === undefined
        ? [clickable(onPress)]
        : [selectable(selected, onPress)];
  const face =
    tiles !== undefined ? (
      <TileStack tiles={tiles} />
    ) : tile === undefined ? null : (
      <RNHostView matchContents>
        <View importantForAccessibility="no-hide-descendants">{tile}</View>
      </RNHostView>
    );
  const leading =
    icon !== undefined ? (
      <Icon source={ROW_ICON_SOURCES[icon]} size={ICON} />
    ) : glance === undefined ? (
      face
    ) : badge === undefined ? (
      tiles !== undefined ? (
        <TileStack tiles={tiles} room />
      ) : (
        <Box modifiers={[BADGE_ROOM]}>{face}</Box>
      )
    ) : (
      <BadgedBox modifiers={[BADGE_ROOM, testTag('drawer-host-badge')]}>
        <BadgedBox.Badge>
          <MaterialCountBadge count={badge.count} tone={badge.tone} />
        </BadgedBox.Badge>
        {face}
      </BadgedBox>
    );
  const marks = [check, busy, disclosure, menu !== undefined].filter(Boolean).length;
  const end =
    marks === 0 ? null : marks === 1 && menu !== undefined ? (
      <RowMenu menu={menu} />
    ) : marks === 1 && check ? (
      <Icon source={ROW_ICON_SOURCES.check} tint={theme.color.accent} size={ICON} />
    ) : marks === 1 && disclosure ? (
      <Icon source={ROW_ICON_SOURCES.chevron} size={ICON} />
    ) : (
      <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: space.x2 }}>
        {check ? (
          <Icon source={ROW_ICON_SOURCES.check} tint={theme.color.accent} size={ICON} />
        ) : null}
        {busy ? <InlineLoadingIndicator /> : null}
        {disclosure ? <Icon source={ROW_ICON_SOURCES.chevron} size={ICON} /> : null}
        {menu === undefined ? null : <RowMenu menu={menu} />}
      </Row>
    );
  return (
    <ListItem
      colors={{ containerColor: fill }}
      modifiers={[
        padding(INSET, segment.first ? 0 : androidSettings.segmentGap, INSET, 0),
        clip(
          Shapes.RoundedCorner({
            topStart: top,
            topEnd: top,
            bottomStart: bottom,
            bottomEnd: bottom,
          }),
        ),
        ...press,
        semantics({ contentDescription: label }),
        ...(testID === undefined ? [] : [testTag(testID)]),
      ]}
    >
      <ListItem.HeadlineContent>
        <Text
          {...(selected === true ? { color: colors.selectedText } : {})}
          {...lines}
          style={{ typography: materialType.body, letterSpacing: 0 }}
        >
          {title}
        </Text>
      </ListItem.HeadlineContent>
      {detail === undefined ? null : (
        <ListItem.SupportingContent>
          <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: space.x3 }}>
            {detailDot === undefined ? null : (
              <Box
                modifiers={[size(space.x3, space.x3), clip(Shapes.Circle), background(detailDot)]}
              />
            )}
            <Text style={{ typography: materialType.support, letterSpacing: 0 }} {...lines}>
              {detail}
            </Text>
          </Row>
        </ListItem.SupportingContent>
      )}
      {leading === null ? null : <ListItem.LeadingContent>{leading}</ListItem.LeadingContent>}
      {end === null ? null : <ListItem.TrailingContent>{end}</ListItem.TrailingContent>}
    </ListItem>
  );
}
