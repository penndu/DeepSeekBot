import { FlatList } from 'react-native';
import { Pressable } from '../primitives/press';
import { Sheet } from '../chat/sheet';
import { segmentCorners } from '../design/segment-corners';
import { useDesignTheme } from '../design/theme';
import { androidSettings, rowFill, space } from '../design/tokens';
import { RadioMark } from '../primitives/radio-mark';
import { SystemListSheet } from '../primitives/system-list-sheet';
import { Text } from '../primitives/text';
import { useStrings } from '../strings';

type Choice = { id: string; label: string; select(): void };
export type SessionOptionGroup = {
  id: string;
  label: string;
  selected: string;
  choices: Choice[];
};

type HostSessionOptionsSheetProps = {
  open: boolean;
  groups: readonly SessionOptionGroup[];
  onClose(): void;
};

type Row =
  | { kind: 'heading'; key: string; label: string }
  | {
      kind: 'choice';
      key: string;
      choice: Choice;
      selected: boolean;
      first: boolean;
      last: boolean;
    };

export function HostSessionOptionsSheet({ open, groups, onClose }: HostSessionOptionsSheetProps) {
  const t = useStrings().hostSessions;
  const theme = useDesignTheme();
  const close = useStrings().close;
  if (SystemListSheet !== undefined)
    return (
      <SystemListSheet
        visible={open}
        title={t.options}
        closeLabel={close}
        onClose={onClose}
        sections={groups.map((group) => ({
          key: group.id,
          title: group.label,
          rows: group.choices.map((choice) => ({
            kind: 'choice' as const,
            key: choice.id,
            testID: `host-sessions-${group.id}-${choice.id}`,
            label: choice.label,
            selected: group.selected === choice.id,
            onPress: choice.select,
          })),
        }))}
      />
    );
  if (!open) return null;
  const rows = groups.flatMap((group): Row[] => [
    { kind: 'heading', key: group.id, label: group.label },
    ...group.choices.map((choice, index): Row => ({
      kind: 'choice',
      key: `${group.id}:${choice.id}`,
      choice,
      selected: group.selected === choice.id,
      first: index === 0,
      last: index === group.choices.length - 1,
    })),
  ]);
  return (
    <Sheet visible label={t.options} title={t.options} onClose={onClose}>
      <FlatList
        nestedScrollEnabled
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={{ paddingHorizontal: space.x5, paddingBottom: space.x5 }}
        renderItem={({ item }) => {
          if (item.kind === 'heading')
            return (
              <Text
                variant="meta"
                tone="muted"
                accessibilityRole="header"
                style={{ paddingVertical: space.x3 }}
              >
                {item.label}
              </Text>
            );
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={item.choice.label}
              accessibilityState={{ checked: item.selected }}
              testID={`host-sessions-${item.key.replaceAll(':', '-')}`}
              onPress={item.choice.select}
              style={({ pressed }) => ({
                minHeight: theme.touch,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.x4,
                paddingHorizontal: space.x5,
                paddingVertical: space.x3,
                ...segmentCorners(item.first, item.last),
                marginTop: item.first ? 0 : androidSettings.segmentGap,
                backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
              })}
            >
              <RadioMark selected={item.selected} />
              <Text style={rowFill}>{item.choice.label}</Text>
            </Pressable>
          );
        }}
      />
    </Sheet>
  );
}
