import { HOST_SYMBOLS } from '@botharness/host-client/ui/design/host-look';
import { Box, Host, LazyColumn, RNHostView, Text } from '@expo/ui/jetpack-compose';
import { fillMaxSize, fillMaxWidth, height, padding } from '@expo/ui/jetpack-compose/modifiers';
import { requireNativeView } from 'expo';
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
import { androidSettings, loadingIndicator, radius, space, workspaceStack } from '../design/tokens';
import { ActionMenuColumn } from '../primitives/action-menu-button.android';
import { ComposeTreeContext } from '../primitives/compose-tree';
import { badgeCount } from '../primitives/badge-count';
import type { CountBadgeTone } from '../primitives/count-badge';
import { LoadingIndicator } from '../primitives/loading-indicator';
import { MaterialMenu } from '../primitives/material-menu.android';
import { useSheetContent } from '../primitives/sheet-content';
import { SystemSymbol } from '../primitives/system-symbol';
import { useSheetGroupFill } from '../primitives/sheet-group-fill';
import { useStrings } from '../strings';
import { useFloatingTabInset } from './floating-tab-inset';
import { hostRowBadge } from './host-drawer-model';
import { hostInitial } from './host-tile';
import type {
  EnvironmentListProps,
  EnvironmentNoteProps,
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

type NativeTile = {
  text: string;
  fill: string;
  ink: string;
  size: number;
  inset: number;
  corner: number;
  innerCorner: number;
  ring?: string;
  fontSize: number;
};

type NativeRowProps = {
  title: string;
  detail?: string;
  dotColor?: string;
  singleLine: boolean;
  tiles: NativeTile[];
  badge?: { label: string; container: string; content: string };
  badgeRoom: boolean;
  leadingIcon?: 'add' | 'open';
  check: boolean;
  busy: boolean;
  busyLabel: string;
  chevron: boolean;
  menuLabel?: string;
  selected?: boolean;
  enabled: boolean;
  accessibilityLabel: string;
  rowTestID?: string;
  first: boolean;
  last: boolean;
  colors: Record<string, string>;
  metrics: Record<string, number>;
  onRowPress(event: { nativeEvent: { target: string } }): void;
  children?: ReactNode;
};

const NativeRow = requireNativeView<NativeRowProps>('EnvironmentList', 'EnvironmentRowView');
const Slot = requireNativeView<{ slotName: string; children: ReactNode }>('ExpoUI', 'SlotView');

function badgeColors(theme: ReturnType<typeof useDesignTheme>, tone: CountBadgeTone) {
  return tone === 'needs-you'
    ? { container: theme.color.warning, content: theme.color.onWarning }
    : tone === 'unread'
      ? { container: theme.color.accent, content: theme.color.onAccent }
      : { container: theme.color.field, content: theme.color.muted };
}

function nativeTile(theme: ReturnType<typeof useDesignTheme>, tile: EnvironmentTile): NativeTile {
  const icon = tile.icon;
  return {
    text: icon === undefined ? hostInitial(tile.name) : icon.kind === 'emoji' ? icon.emoji : '',
    fill: tile.fill,
    ink: tile.ink,
    size: tile.size,
    inset: tile.inset,
    corner: tile.corner,
    innerCorner: radius.md,
    ...(tile.ring === undefined ? {} : { ring: tile.ring }),
    fontSize: icon === undefined ? theme.type.title.size : tile.size * 0.86,
  };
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
  const t = useStrings();
  const theme = useDesignTheme();
  const segment = useContext(Segment);
  const colors = settingsColors(theme, SHEET_GROUP);
  const group = useSheetGroupFill(SHEET_GROUP);
  const [open, setOpen] = useState(false);
  const badge = glance === undefined ? undefined : hostRowBadge(glance);
  const symbols = (tiles ?? []).flatMap((entry, index) =>
    entry.icon?.kind === 'symbol' ? [{ index, entry, id: entry.icon.id }] : [],
  );
  return (
    <NativeRow
      title={title}
      {...(detail === undefined ? {} : { detail })}
      {...(detailDot === undefined ? {} : { dotColor: detailDot })}
      singleLine={singleLine && !theme.largeText}
      tiles={(tiles ?? []).map((entry) => nativeTile(theme, entry))}
      {...(badge === undefined
        ? {}
        : { badge: { label: badgeCount(badge.count), ...badgeColors(theme, badge.tone) } })}
      badgeRoom={glance !== undefined}
      {...(icon === undefined ? {} : { leadingIcon: icon })}
      check={check}
      busy={busy}
      busyLabel={t.loading}
      chevron={disclosure}
      {...(menu === undefined ? {} : { menuLabel: menu.label })}
      {...(selected === undefined ? {} : { selected })}
      enabled={onPress !== undefined}
      accessibilityLabel={accessibilityLabel ?? [title, detail].filter((part) => part).join(', ')}
      {...(testID === undefined ? {} : { rowTestID: testID })}
      first={segment.first}
      last={segment.last}
      colors={{
        fill: group.fill,
        selectedFill: colors.selected,
        selectedText: colors.selectedText,
        muted: theme.color.muted,
        accent: theme.color.accent,
        busy: theme.color.accentText,
      }}
      metrics={{
        outerRadius: androidSettings.listRadius,
        innerRadius: androidSettings.innerRadius,
        gap: androidSettings.segmentGap,
        inset: INSET,
        icon: ICON,
        touch: theme.touch,
        dot: space.x3,
        dotGap: space.x3,
        badgeRoom: space.x2,
        overlap: workspaceStack.overlap,
        busy: loadingIndicator.control,
      }}
      onRowPress={({ nativeEvent }) => {
        if (nativeEvent.target === 'menu') setOpen(true);
        else onPress?.();
      }}
    >
      {tiles === undefined && tile !== undefined ? (
        <Slot slotName="tile">
          <RNHostView matchContents>
            <View importantForAccessibility="no-hide-descendants">{tile}</View>
          </RNHostView>
        </Slot>
      ) : null}
      {symbols.map(({ index, entry, id }) => (
        <Slot key={index} slotName={`glyph-${index}`}>
          <RNHostView matchContents>
            <View importantForAccessibility="no-hide-descendants">
              <SystemSymbol
                name={HOST_SYMBOLS[id]}
                size={Math.round(entry.size * 0.58)}
                color={entry.ink}
              />
            </View>
          </RNHostView>
        </Slot>
      ))}
      {open && menu !== undefined ? (
        <Slot slotName="menu">
          <MaterialMenu
            expanded
            onDismissRequest={() => setOpen(false)}
            trigger={<Box modifiers={[fillMaxSize()]} />}
          >
            <ActionMenuColumn actions={menu.actions} onChoose={() => setOpen(false)} />
          </MaterialMenu>
        </Slot>
      ) : null}
    </NativeRow>
  );
}
