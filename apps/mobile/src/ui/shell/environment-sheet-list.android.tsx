import { HOST_SYMBOLS } from '@botharness/host-client/ui/design/host-look';
import { Host } from '@expo/ui/jetpack-compose';
import { requireNativeView } from 'expo';
import { isLoaded, loadAsync } from 'expo-font';
import regular from 'expo-symbols/androidWeights/regular';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { SHEET_GROUP } from '../chat/sheet';
import { settingsColors } from '../design/controls';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme, type DesignTheme } from '../design/theme';
import {
  androidSettings,
  cornerBadge,
  loadingIndicator,
  materialMenu,
  radius,
  space,
  workspaceStack,
} from '../design/tokens';
import { useMounted } from '../mounted';
import { badgeCount } from '../primitives/badge-count';
import type { CountBadgeTone } from '../primitives/count-badge';
import { LoadingIndicator } from '../primitives/loading-indicator';
import { menuSymbols } from '../primitives/menu-icon';
import { useSheetContent } from '../primitives/sheet-content';
import { useSheetGroupFill } from '../primitives/sheet-group-fill';
import { useStrings } from '../strings';
import { useFloatingTabInset } from './floating-tab-inset';
import { hostRowBadge } from './host-drawer-model';
import { hostInitial } from './host-tile';
import type {
  EnvironmentBlock,
  EnvironmentListProps,
  EnvironmentRowModel,
  EnvironmentTile,
} from './environment-sheet-list-model';

const ICON = space.x6;
const INSET = space.x5;

type NativeTile = {
  text: string;
  symbol: boolean;
  fill: string;
  ink: string;
  size: number;
  inset: number;
  corner: number;
  innerCorner: number;
  ring?: string;
  fontSize: number;
};

type NativeRow = {
  key: string;
  title: string;
  detail?: string;
  dotColor?: string;
  singleLine: boolean;
  tiles: NativeTile[];
  leadingSymbol?: string;
  leadingIcon?: 'add' | 'open';
  badge?: {
    label: string;
    container: string;
    content: string;
    fontSize: number;
    minSize: number;
  };
  badgeRoom: boolean;
  check: boolean;
  busy: boolean;
  chevron: boolean;
  menuLabel?: string;
  menu: { label: string; symbol: string; destructive: boolean; testTag?: string }[];
  selected?: boolean;
  enabled: boolean;
  accessibilityLabel: string;
  testTag?: string;
};

type NativeSection = { key: string; title?: string; footer?: string; rows: NativeRow[] };

type RowEvent = { nativeEvent: { rowKey: string; index: number } };

type NativeListProps = {
  sections: NativeSection[];
  colors: Record<string, string>;
  metrics: Record<string, number>;
  symbolFont?: string;
  busyLabel: string;
  listTestID: string;
  onRowPress(event: RowEvent): void;
  onMenuAction(event: RowEvent): void;
  onRevealed(): void;
};

const NativeList = requireNativeView<NativeListProps>('EnvironmentList', 'EnvironmentListView');

type FontState = 'loading' | 'ready' | 'failed';

function useSymbolFont() {
  const [state, setState] = useState<FontState>(() =>
    isLoaded(regular.name) ? 'ready' : 'loading',
  );
  const mount = useMounted<ViewInstance>(() => {
    if (isLoaded(regular.name)) return;
    let live = true;
    loadAsync({ [regular.name]: regular.font }).then(
      () => live && setState('ready'),
      () => live && setState('failed'),
    );
    return () => {
      live = false;
    };
  }, []);
  return { state, mount };
}

function useNextFrame() {
  const [done, setDone] = useState(false);
  const mount = useMounted<ViewInstance>(() => {
    const frame = requestAnimationFrame(() => setDone(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return { done, mount };
}

function ListHost({ children }: { children(rows: boolean): ReactNode }) {
  const theme = useDesignTheme();
  const next = useNextFrame();
  return (
    <View ref={next.mount} collapsable={false} style={{ flex: 1 }}>
      <Host {...hostTheme(theme)} style={{ flex: 1 }}>
        {children(next.done)}
      </Host>
    </View>
  );
}

function badgeColors(theme: DesignTheme, tone: CountBadgeTone) {
  return tone === 'needs-you'
    ? { container: theme.color.warning, content: theme.color.onWarning }
    : tone === 'unread'
      ? { container: theme.color.accent, content: theme.color.onAccent }
      : { container: theme.color.field, content: theme.color.muted };
}

function nativeTile(theme: DesignTheme, tile: EnvironmentTile): NativeTile {
  const icon = tile.icon;
  return {
    text:
      icon === undefined
        ? hostInitial(tile.name)
        : icon.kind === 'emoji'
          ? icon.emoji
          : HOST_SYMBOLS[icon.id].android,
    symbol: icon?.kind === 'symbol',
    fill: tile.fill,
    ink: tile.ink,
    size: tile.size,
    inset: tile.inset,
    corner: tile.corner,
    innerCorner: radius.md,
    ...(tile.ring === undefined ? {} : { ring: tile.ring }),
    fontSize:
      icon === undefined
        ? theme.type.title.size
        : icon.kind === 'symbol'
          ? Math.round(tile.size * 0.58)
          : tile.size * 0.86,
  };
}

function nativeRow(theme: DesignTheme, row: EnvironmentRowModel): NativeRow {
  const badge = row.glance === undefined ? undefined : hostRowBadge(row.glance);
  return {
    key: row.key,
    title: row.title,
    ...(row.detail === undefined ? {} : { detail: row.detail }),
    ...(row.detailDot === undefined ? {} : { dotColor: row.detailDot }),
    singleLine: row.singleLine === true && !theme.largeText,
    tiles: (row.tiles ?? []).map((tile) => nativeTile(theme, tile)),
    ...(row.symbol === undefined ? {} : { leadingSymbol: row.symbol }),
    ...(row.icon === undefined ? {} : { leadingIcon: row.icon }),
    ...(badge === undefined
      ? {}
      : {
          badge: {
            label: badgeCount(badge.count),
            ...badgeColors(theme, badge.tone),
            fontSize: cornerBadge.materialLabel * theme.fontScale,
            minSize: cornerBadge.materialSize * theme.fontScale,
          },
        }),
    badgeRoom: row.glance !== undefined,
    check: row.check === true,
    busy: row.busy === true,
    chevron: row.disclosure === true,
    ...(row.menu === undefined ? {} : { menuLabel: row.menu.label }),
    menu: (row.menu?.actions ?? []).map((action) => ({
      label: action.label,
      symbol: menuSymbols[action.icon].android,
      destructive: action.destructive === true,
      ...(action.testID === undefined ? {} : { testTag: action.testID }),
    })),
    ...(row.selected === undefined ? {} : { selected: row.selected }),
    enabled: row.onPress !== undefined,
    accessibilityLabel:
      row.accessibilityLabel ?? [row.title, row.detail].filter((part) => part).join(', '),
    ...(row.testID === undefined ? {} : { testTag: row.testID }),
  };
}

function sectionsOf(blocks: readonly EnvironmentBlock[]) {
  return blocks.flatMap((block) => (block.kind === 'section' ? [block] : []));
}

export function EnvironmentList({ header, testID, blocks }: EnvironmentListProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const tabInset = useFloatingTabInset();
  const colors = settingsColors(theme, SHEET_GROUP);
  const sheetColors = settingsColors(theme, 'sheet');
  const group = useSheetGroupFill(SHEET_GROUP);
  const { ready, mount } = useSheetContent();
  const font = useSymbolFont();
  const [revealed, setRevealed] = useState(false);
  const shown = ready && font.state !== 'loading';
  const sections = sectionsOf(blocks);
  const rowOf = (key: string) =>
    sections.flatMap((section) => section.rows).find((row) => row.key === key);
  return (
    <View
      ref={mount}
      testID={testID}
      collapsable={false}
      style={{ flex: 1, backgroundColor: theme.overlay.fill }}
    >
      {header}
      {blocks.flatMap((block) =>
        block.kind === 'note'
          ? [
              <View key={block.key} style={{ paddingHorizontal: INSET, paddingTop: space.x3 }}>
                {block.node}
              </View>,
            ]
          : [],
      )}
      <View ref={font.mount} collapsable={false} style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>
          {shown ? (
            <ListHost>
              {(rows) => (
                <NativeList
                  listTestID={`${testID}-list`}
                  sections={
                    rows
                      ? sections.map((section) => ({
                          key: section.key,
                          ...(section.title === undefined ? {} : { title: section.title }),
                          ...(section.footer === undefined ? {} : { footer: section.footer }),
                          rows: section.rows.map((row) => nativeRow(theme, row)),
                        }))
                      : []
                  }
                  {...(font.state === 'ready' ? { symbolFont: regular.name } : {})}
                  busyLabel={t.loading}
                  colors={{
                    fill: group.fill,
                    selectedFill: colors.selected,
                    selectedText: colors.selectedText,
                    muted: theme.color.muted,
                    accent: theme.color.accent,
                    busy: theme.color.accentText,
                    heading: sheetColors.heading,
                    danger: theme.color.danger,
                    menuIcon: theme.color.fg,
                  }}
                  metrics={{
                    outerRadius: androidSettings.listRadius,
                    innerRadius: androidSettings.innerRadius,
                    gap: androidSettings.segmentGap,
                    inset: INSET,
                    textInset: INSET * 2,
                    sectionTop: space.x6,
                    sectionGap: androidSettings.sectionGap,
                    footerTop: space.x2,
                    bottom: space.x5 + tabInset,
                    icon: ICON,
                    touch: theme.touch,
                    dot: space.x3,
                    dotGap: space.x3,
                    badgeRoom: space.x2,
                    overlap: workspaceStack.overlap,
                    busy: loadingIndicator.control,
                    menuWidth: materialMenu.width,
                    menuIcon: materialMenu.iconSize,
                  }}
                  onRowPress={({ nativeEvent }) => rowOf(nativeEvent.rowKey)?.onPress?.()}
                  onMenuAction={({ nativeEvent }) =>
                    rowOf(nativeEvent.rowKey)?.menu?.actions[nativeEvent.index]?.run()
                  }
                  onRevealed={() => setRevealed(true)}
                />
              )}
            </ListHost>
          ) : null}
          {shown && revealed ? null : (
            <View
              testID="environment-sheet-loading"
              style={[
                StyleSheet.absoluteFill,
                {
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  paddingTop: space.x6,
                  backgroundColor: theme.overlay.fill,
                },
              ]}
            >
              <LoadingIndicator presenting />
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
