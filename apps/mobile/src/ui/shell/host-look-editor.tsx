import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  DEFAULT_HOST_LOOK,
  HOST_COLOR_IDS,
  HOST_COLORS,
  HOST_EMOJI,
  HOST_NAME_MAX,
  HOST_SYMBOL_IDS,
  hostColorInk,
  hostTileFill,
  shownHostName,
  withHostColor,
  withHostIcon,
  withHostName,
  type HostColorId,
  type HostIcon,
  type HostLook,
} from '@botharness/host-client/ui/design/host-look';
import { Pressable } from '../primitives/press';
import { contrast } from '../design/resolve-theme';
import { useDesignTheme } from '../design/theme';
import { surfaceEdge } from '../design/surface-edge';
import { edge, radius, space } from '../design/tokens';
import type { LayerName } from '../design/layers';
import { confirmDestructive } from '../primitives/app-dialog';
import { SheetHeader } from '../primitives/sheet-header';
import { SheetSaveButton } from '../primitives/sheet-save-button';
import { KeyboardFormScroll } from '../primitives/keyboard-form';
import { Segmented } from '../primitives/segmented';
import { SettingsHeading, SettingsRow, SettingsSection } from '../primitives/settings-row';
import { Text } from '../primitives/text';
import { TextField } from '../primitives/text-field';
import { labelInField } from '../primitives/field-label';
import { useStrings } from '../strings';
import { useMounted } from '../mounted';
import { HostGlyph } from './host-tile';
import { CheckIcon } from './icons';

export interface HostLookActions {
  onSave(look: HostLook): Promise<void> | void;
  onClose(): void;
}

type IconSet = HostIcon['kind'];

const SHEET_GROUP: LayerName = 'raised';

function Preview({ hostName, look }: { hostName: string; look: HostLook }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const ink = hostColorInk(theme.scheme, theme.color, look.color);
  const tab = (label: string, selected: boolean, leading?: ReactNode) => (
    <View style={{ flexShrink: selected ? 1 : 0, minWidth: 0 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.x2,
          paddingHorizontal: space.x5,
          paddingVertical: space.x4,
          minHeight: theme.touch,
        }}
      >
        {leading}
        <Text
          strong
          tone={selected ? 'fg' : 'muted'}
          numberOfLines={1}
          ellipsizeMode="tail"
          style={{ flexShrink: 1 }}
        >
          {label}
        </Text>
      </View>
      <View
        style={{
          height: edge.focus,
          backgroundColor: selected ? ink : 'transparent',
        }}
      />
    </View>
  );
  return (
    <View
      accessible
      accessibilityLabel={`${t.hostLookPreview}: ${hostName}`}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        overflow: 'hidden',
        borderRadius: radius.md,
        backgroundColor: theme.color.base,
        ...surfaceEdge(theme.layer[SHEET_GROUP].divider),
      }}
    >
      {tab(t.allEnvironments, false)}
      {tab(
        hostName,
        true,
        <HostGlyph
          icon={look.icon}
          size={theme.type.meta.line * theme.fontScale}
          color={look.color === undefined ? theme.color.fg : ink}
        />,
      )}
    </View>
  );
}

export function LookSwatch({
  label,
  selected,
  ring,
  fill,
  insetSelection = false,
  testID,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  ring: string;
  fill: string;
  insetSelection?: boolean;
  testID?: string;
  onPress(): void;
  children?: ReactNode;
}) {
  const theme = useDesignTheme();
  const cellSize = theme.touch + space.x2;
  const selectionSize = insetSelection ? theme.touch : cellSize;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        width: cellSize,
        height: cellSize,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: selectionSize,
          height: selectionSize,
          padding: space.x1 / 2,
          borderRadius: selectionSize / 2,
          borderWidth: edge.focus,
          borderColor: selected ? ring : 'transparent',
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            flex: 1,
            borderRadius: selectionSize / 2,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: fill,
          }}
        >
          {children}
        </View>
      </View>
    </Pressable>
  );
}

export function LookCard({
  children,
  alignStart = false,
}: {
  children: ReactNode;
  alignStart?: boolean;
}) {
  const theme = useDesignTheme();
  const [width, setWidth] = useState(0);
  const cell = theme.touch + space.x2;
  const columns = Math.max(1, Math.floor((width - 2 * space.x3 + space.x2) / (cell + space.x2)));
  const rowWidth = columns * cell + (columns - 1) * space.x2;
  const inset = alignStart ? Math.max(space.x3, Math.floor((width - rowWidth) / 2)) : space.x3;
  return (
    <View
      onLayout={alignStart ? (event) => setWidth(event.nativeEvent.layout.width) : undefined}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: alignStart ? 'flex-start' : 'center',
        gap: space.x2,
        paddingVertical: space.x3,
        paddingHorizontal: inset,
        borderRadius: radius.md,
        backgroundColor: theme.layer[SHEET_GROUP].fill,
      }}
    >
      {children}
    </View>
  );
}

const sameIcon = (a: HostIcon, b: HostIcon) =>
  a.kind === 'symbol'
    ? b.kind === 'symbol' && a.id === b.id
    : b.kind === 'emoji' && a.emoji === b.emoji;

export function HostLookEditor({
  hostName,
  look: initialLook,
  actions,
}: {
  hostName: string;
  look: HostLook;
  actions: HostLookActions;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const [look, setLook] = useState(initialLook);
  const [set, setSet] = useState<IconSet>(look.icon.kind);
  const [nameDraft, setNameDraft] = useState(look.name ?? '');
  const [stored, setStored] = useState(initialLook);
  const edited = useRef(false);
  const saving = useRef(false);
  const live = useRef(false);
  const mounted = useMounted(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (stored !== initialLook) {
    setStored(initialLook);
    if (!edited.current) {
      setLook(initialLook);
      setSet(initialLook.icon.kind);
      setNameDraft(initialLook.name ?? '');
    }
  }
  const change = (next: HostLook) => {
    edited.current = true;
    setLook(next);
  };
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await actions.onSave(look);
      if (live.current) actions.onClose();
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const shown = shownHostName(look, hostName);
  const ink = hostColorInk(theme.scheme, theme.color, look.color);
  const tile = hostTileFill(theme.scheme, theme.color, look.color, theme.layer[SHEET_GROUP].inset);
  const glyph = look.color === undefined ? theme.color.fg : ink;
  const ring = look.color === undefined ? theme.color.fg : ink;
  const setIcon = (icon: HostIcon) => change(withHostIcon(look, icon));
  const setColor = (color: HostColorId | undefined) => change(withHostColor(look, color));
  const iconSize = theme.type.title.line;

  return (
    <View ref={mounted} style={{ flex: 1 }}>
      <SheetHeader
        title={t.hostLook}
        onBack={actions.onClose}
        trailing={
          <SheetSaveButton
            label={t.hostLookSave}
            testID="host-look-save"
            busy={busy}
            disabled={false}
            onPress={() => void save()}
          />
        }
      />
      <KeyboardFormScroll
        pointerEvents={busy ? 'none' : 'auto'}
        nestedScrollEnabled
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: space.x6, padding: space.x5 }}
      >
        <Preview hostName={shown} look={look} />
        {failed ? <Text tone="danger">{t.hostLookSaveFailed}</Text> : null}

        <View style={{ gap: space.x2 }}>
          {labelInField ? null : <SettingsHeading>{t.hostLookName}</SettingsHeading>}
          <TextField
            editable={!busy}
            accessibilityLabel={t.hostLookName}
            value={nameDraft}
            placeholder={hostName}
            maxLength={HOST_NAME_MAX}
            autoCorrect={false}
            returnKeyType="done"
            onChangeText={(text) => {
              setNameDraft(text);
              change(withHostName(look, text));
            }}
          />
        </View>

        <View style={{ gap: space.x2 }}>
          <SettingsHeading>{t.hostIcon}</SettingsHeading>
          <Segmented<IconSet>
            label={t.hostIcon}
            on={SHEET_GROUP}
            value={set}
            onChange={setSet}
            options={[
              { value: 'symbol', label: t.hostIconSymbols },
              { value: 'emoji', label: t.hostIconEmoji },
            ]}
          />
          <LookCard alignStart={set === 'symbol'}>
            {set === 'symbol'
              ? HOST_SYMBOL_IDS.map((id) => {
                  const icon: HostIcon = { kind: 'symbol', id };
                  const selected = sameIcon(look.icon, icon);
                  return (
                    <LookSwatch
                      key={id}
                      testID={`host-icon-${id}`}
                      label={t.hostSymbol[id]}
                      selected={selected}
                      ring={ring}
                      fill={selected ? tile : 'transparent'}
                      insetSelection
                      onPress={() => setIcon(icon)}
                    >
                      <HostGlyph
                        icon={icon}
                        size={iconSize}
                        color={selected ? glyph : theme.color.muted}
                      />
                    </LookSwatch>
                  );
                })
              : HOST_EMOJI.map((emoji) => {
                  const icon: HostIcon = { kind: 'emoji', emoji };
                  const selected = sameIcon(look.icon, icon);
                  return (
                    <LookSwatch
                      key={emoji}
                      label={emoji}
                      selected={selected}
                      ring={ring}
                      fill={selected ? tile : 'transparent'}
                      onPress={() => setIcon(icon)}
                    >
                      <HostGlyph icon={icon} size={iconSize} color={glyph} />
                    </LookSwatch>
                  );
                })}
          </LookCard>
        </View>

        <View style={{ gap: space.x2 }}>
          <SettingsHeading>{t.hostAccent}</SettingsHeading>
          <LookCard>
            <LookSwatch
              testID="host-color-default"
              label={t.hostColorDefault}
              selected={look.color === undefined}
              ring={theme.color.fg}
              fill={theme.color.accent}
              onPress={() => setColor(undefined)}
            >
              {look.color === undefined ? (
                <CheckIcon color={theme.color.onAccent} size={iconSize} />
              ) : null}
            </LookSwatch>
            {HOST_COLOR_IDS.map((id) => {
              const swatch = HOST_COLORS[id][theme.scheme];
              const selected = look.color === id;
              return (
                <LookSwatch
                  key={id}
                  testID={`host-color-${id}`}
                  label={t.hostColorName[id]}
                  selected={selected}
                  ring={hostColorInk(theme.scheme, theme.color, id)}
                  fill={swatch}
                  onPress={() => setColor(id)}
                >
                  {selected ? (
                    <CheckIcon
                      color={
                        contrast(swatch, theme.color.base) > contrast(swatch, theme.color.fg)
                          ? theme.color.base
                          : theme.color.fg
                      }
                      size={iconSize}
                    />
                  ) : null}
                </LookSwatch>
              );
            })}
          </LookCard>
          <Text variant="meta" tone="muted" style={{ paddingHorizontal: space.x5 }}>
            {t.hostColorHint}
          </Text>
        </View>

        <SettingsSection on={SHEET_GROUP}>
          <SettingsRow
            on={SHEET_GROUP}
            title={t.hostLookReset}
            tone="danger"
            onPress={() =>
              confirmDestructive(
                t.confirmAction(t.hostLookReset),
                undefined,
                t.hostLookReset,
                () => {
                  setSet('symbol');
                  setNameDraft('');
                  change(DEFAULT_HOST_LOOK);
                },
              )
            }
          />
        </SettingsSection>
      </KeyboardFormScroll>
    </View>
  );
}
