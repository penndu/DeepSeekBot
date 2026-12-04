import {
  Box,
  Column,
  Host,
  Icon,
  IconButton,
  LazyColumn,
  LazyRow,
  ListItem,
  ModalBottomSheet,
  RNHostView,
  Row,
  Text,
  TextButton,
} from '@expo/ui/jetpack-compose';
import {
  Shapes,
  background,
  clickable,
  clip,
  defaultMinSize,
  fillMaxSize,
  fillMaxWidth,
  matchParentSize,
  onSizeChanged,
  padding,
  selectable,
  semantics,
  size,
  testID,
  weight,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { materialMenu, space } from '../design/tokens';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { InlineLoadingIndicator } from '../primitives/inline-loading-indicator.android';
import { MaterialMenu, MaterialMenuGroup } from '../primitives/material-menu.android';
import { ROW_ICON_SOURCES } from '../primitives/row-icon-source.android';
import { ModelTargetIcon } from './model-target-icon';
import { ModelFilterGlyph } from './session-model-filter-strip';
import type { SessionModelSheetProps, SessionModelSheetRow } from './session-model-native';
import { SHEET_GROUP } from './sheet';

const ICON = space.x6;
const CLOSE = require('../../../assets/toolbar/close.png');

function Glyph({ children, box }: { children: ReactNode; box: number }) {
  return (
    <RNHostView matchContents>
      <View
        importantForAccessibility="no-hide-descendants"
        style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}
      >
        {children}
      </View>
    </RNHostView>
  );
}

export function NativeSessionModelSheet({
  visible,
  title,
  closeLabel,
  note,
  failure,
  retryLabel,
  sections,
  filters,
  filter,
  filterLabel,
  effort,
  effortLabel,
  current,
  saving,
  savingLabel,
  loading,
  refreshLabel,
  refreshingLabel,
  refreshing,
  onClose,
  onRetry,
  onRefresh,
  onFilter,
  onEffort,
  onChoose,
  selected,
  confirm,
}: SessionModelSheetProps) {
  const theme = useDesignTheme();
  const [effortOpen, setEffortOpen] = useState(false);
  const [placed, setPlaced] = useState(false);
  if ((!visible || loading) && placed) setPlaced(false);
  if (!visible) return null;
  const layer = theme.layer[SHEET_GROUP];
  const fill = hostTheme(theme).colorOverrides.surfaceContainerLow;
  const glyph = theme.type.title.line;
  const checked = (key: string) =>
    selected === undefined ? current === key : selected.includes(key);
  const firstKey = sections.find((section) => section.data.length > 0)?.data[0]?.key;
  const pending = loading || (firstKey !== undefined && !placed);
  const ids = sections.map((section) => section.id);
  const stripAfter = ids.includes('presets')
    ? 'presets'
    : ids.includes('default')
      ? 'default'
      : undefined;

  const strip =
    filters.length === 0 ? null : (
      <LazyRow
        key="filters"
        horizontalArrangement={{ spacedBy: space.x2 }}
        contentPadding={{ start: space.x5, end: space.x5, top: space.x2, bottom: space.x2 }}
        modifiers={[
          fillMaxWidth(),
          background(fill),
          testID('model-family-filters'),
          semantics({ contentDescription: filterLabel }),
        ]}
      >
        {filters.map((entry) => {
          const picked = entry.key === filter;
          return (
            <Box
              key={entry.key}
              contentAlignment="center"
              modifiers={[
                size(theme.touch, theme.touch),
                clip(Shapes.Circle),
                background(picked ? layer.chosen : layer.fill),
              ]}
            >
              <Glyph box={glyph}>
                <ModelFilterGlyph
                  brand={entry.brand}
                  sub={entry.source === 'sub'}
                  group={entry.source === 'group'}
                  size={glyph}
                />
              </Glyph>
              <Box
                modifiers={[
                  matchParentSize(),
                  selectable(picked, () => onFilter(picked ? undefined : entry.key), 'tab'),
                  semantics({ contentDescription: entry.accessible }),
                  testID(`session-model-filter-${entry.key}`),
                ]}
              />
            </Box>
          );
        })}
      </LazyRow>
    );

  const row = (item: SessionModelSheetRow, sectionId: string, index: number) => {
    const busy = saving === item.key;
    const on = checked(item.key);
    const off = item.disabled === true || saving !== undefined;
    return (
      <ListItem
        key={`${item.key}:${on ? 'on' : 'off'}:${busy ? 'busy' : 'idle'}`}
        colors={{ containerColor: fill }}
        modifiers={[
          ...(off
            ? []
            : [
                selectable(
                  on,
                  () => onChoose(item.key),
                  selected === undefined ? 'radioButton' : 'checkbox',
                ),
              ]),
          semantics({ contentDescription: item.accessible }),
          testID(item.testID ?? `model-sheet-option-${sectionId}-${index}`),
          ...(item.key === firstKey && !placed
            ? [onSizeChanged((box) => box.height > 0 && setPlaced(true))]
            : []),
        ]}
      >
        <ListItem.HeadlineContent>
          <Text color={item.disabled === true ? theme.color.muted : theme.color.fg}>
            {item.name}
          </Text>
        </ListItem.HeadlineContent>
        {busy || item.detail !== undefined ? (
          <ListItem.SupportingContent>
            <Text color={theme.color.muted}>{busy ? savingLabel : item.detail}</Text>
          </ListItem.SupportingContent>
        ) : null}
        <ListItem.LeadingContent>
          <Glyph box={glyph}>
            <ModelTargetIcon target={item} size={glyph} color={theme.color.muted} />
          </Glyph>
        </ListItem.LeadingContent>
        {item.tag === undefined && !busy && !on ? null : (
          <ListItem.TrailingContent>
            <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: space.x2 }}>
              {item.tag === undefined ? null : (
                <Text color={theme.color.muted} style={{ typography: 'bodyMedium' }}>
                  {item.tag}
                </Text>
              )}
              {busy ? (
                <InlineLoadingIndicator accessibilityLabel={savingLabel} />
              ) : on ? (
                <Icon source={ROW_ICON_SOURCES.check} tint={theme.color.accentText} size={ICON} />
              ) : null}
            </Row>
          </ListItem.TrailingContent>
        )}
      </ListItem>
    );
  };

  const effortRow =
    effort === undefined ? null : (
      <MaterialMenu
        key={`${effort.key}:effort`}
        expanded={effortOpen}
        onDismissRequest={() => setEffortOpen(false)}
        trigger={
          <ListItem
            colors={{ containerColor: fill }}
            modifiers={[
              ...(saving === undefined ? [clickable(() => setEffortOpen(true))] : []),
              testID('session-model-effort'),
            ]}
          >
            <ListItem.HeadlineContent>
              <Text>{effortLabel}</Text>
            </ListItem.HeadlineContent>
            <ListItem.SupportingContent>
              <Text color={theme.color.muted}>
                {effort.options.find((option) => option.id === effort.current)?.name ??
                  effort.current}
              </Text>
            </ListItem.SupportingContent>
          </ListItem>
        }
      >
        <Column modifiers={[width(materialMenu.width)]}>
          <MaterialMenuGroup
            items={effort.options.map((option) => ({
              key: option.id,
              label: option.name,
              selected: option.id === effort.current,
              testID: `session-model-effort-${option.id}`,
              onPress: () => {
                setEffortOpen(false);
                onEffort(option.id);
              },
            }))}
          />
        </Column>
      </MaterialMenu>
    );

  const body =
    failure !== undefined ? (
      <Column modifiers={[fillMaxWidth(), padding(space.x6, space.x3, space.x6, space.x3)]}>
        <Text color={theme.color.danger}>{failure}</Text>
        <TextButton onClick={onRetry} modifiers={[testID('session-model-retry')]}>
          <Text>{retryLabel}</Text>
        </TextButton>
      </Column>
    ) : (
      <Box contentAlignment="topCenter" modifiers={[fillMaxWidth(), weight(1)]}>
        {pending ? (
          <Box modifiers={[padding(0, space.x6, 0, 0), testID('session-model-loading')]}>
            <InlineLoadingIndicator size="page" accessibilityLabel={refreshingLabel} />
          </Box>
        ) : null}
        {loading ? null : (
          <LazyColumn contentPadding={{ bottom: space.x6 }} modifiers={[fillMaxSize()]}>
            {note === undefined ? null : (
              <Text
                key="note"
                color={theme.color.muted}
                style={{ typography: 'bodyMedium' }}
                modifiers={[
                  fillMaxWidth(),
                  background(fill),
                  padding(space.x6, space.x2, space.x6, space.x2),
                ]}
              >
                {note}
              </Text>
            )}
            {stripAfter === undefined ? strip : null}
            {sections.flatMap((section) => [
              ...(section.title === '' || section.data.length === 0
                ? []
                : [
                    <Text
                      key={`${section.id}:title`}
                      color={theme.color.accentText}
                      style={{ typography: 'labelLarge' }}
                      modifiers={[
                        fillMaxWidth(),
                        background(fill),
                        padding(space.x6, space.x5, space.x6, space.x2),
                      ]}
                    >
                      {section.title}
                    </Text>,
                  ]),
              ...section.data.flatMap((item, index) => [
                row(item, section.id, index),
                ...(effort !== undefined && effort.key === item.key ? [effortRow] : []),
              ]),
              ...(section.id === stripAfter ? [strip] : []),
            ])}
          </LazyColumn>
        )}
      </Box>
    );

  return (
    <Host {...hostTheme(theme)} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <ModalBottomSheet onDismissRequest={onClose}>
        <Column modifiers={[fillMaxSize()]}>
          <Row
            verticalAlignment="center"
            modifiers={[fillMaxWidth(), padding(space.x6, 0, space.x3, space.x2)]}
          >
            <Text style={{ typography: 'titleLarge' }} modifiers={[weight(1)]}>
              {title}
            </Text>
            {refreshing ? (
              <Box
                contentAlignment="center"
                modifiers={[size(theme.touch, theme.touch), testID('session-model-refreshing')]}
              >
                <InlineLoadingIndicator accessibilityLabel={refreshingLabel} />
              </Box>
            ) : (
              <IconButton
                onClick={onRefresh}
                enabled={saving === undefined}
                modifiers={[
                  defaultMinSize({ minWidth: theme.touch, minHeight: theme.touch }),
                  semantics({ contentDescription: refreshLabel }),
                  testID('session-model-refresh'),
                ]}
              >
                <Icon source={ROW_ICON_SOURCES.refresh} tint={theme.color.fg} size={glyph} />
              </IconButton>
            )}
            {confirm === undefined ? null : (
              <TextButton
                enabled={!confirm.disabled && saving === undefined}
                onClick={confirm.onPress}
                modifiers={[
                  semantics({ contentDescription: confirm.label }),
                  testID('model-sheet-confirm'),
                ]}
              >
                <Text>{confirm.label}</Text>
              </TextButton>
            )}
            <IconButton
              onClick={onClose}
              modifiers={[
                defaultMinSize({ minWidth: theme.touch, minHeight: theme.touch }),
                semantics({ contentDescription: closeLabel }),
                testID('session-model-close'),
              ]}
            >
              <Icon source={CLOSE} size={glyph} />
            </IconButton>
          </Row>
          {body}
        </Column>
      </ModalBottomSheet>
    </Host>
  );
}
