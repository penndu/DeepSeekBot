import { FlatList, View } from 'react-native';

import { Pressable } from '../primitives/press';
import { SHEET_GROUP } from '../chat/sheet';
import { useDesignTheme } from '../design/theme';
import { androidSettings, rowFill, space } from '../design/tokens';
import { SheetHeader } from '../primitives/sheet-header';
import { RadioMark } from '../primitives/radio-mark';
import { segmentCorners } from '../design/segment-corners';
import { Text } from '../primitives/text';
import { Toggle } from '../primitives/toggle';
import { useSheetGroupFill } from '../primitives/sheet-group-fill';

export type FilterChoice = {
  key: string;
  label: string;
  selected: boolean;
  testID?: string;
  choose(): void;
};
export type FilterChoiceGroup = { key: string; label: string; choices: FilterChoice[] };
export type FilterSwitch = {
  key: string;
  label: string;
  value: boolean;
  onChange(next: boolean): void;
};
export type FilterSection =
  | ({ kind: 'choices' } & FilterChoiceGroup)
  | ({ kind: 'switch' } & FilterSwitch);
export type FilterReset = { label: string; testID: string; onPress(): void };

type Row =
  | { kind: 'heading'; key: string; label: string }
  | { kind: 'choice'; first: boolean; last: boolean; choice: FilterChoice; key: string }
  | { kind: 'switch'; key: string; item: FilterSwitch };

export function filterRows(sections: readonly FilterSection[]): Row[] {
  return sections.flatMap((section): Row[] => {
    if (section.kind === 'switch')
      return [
        {
          kind: 'switch',
          key: section.key,
          item: section,
        },
      ];
    return [
      { kind: 'heading', key: section.key, label: section.label },
      ...section.choices.map((choice, index) => ({
        kind: 'choice' as const,
        key: choice.key,
        choice,
        first: index === 0,
        last: index === section.choices.length - 1,
      })),
    ];
  });
}

function TextAction({ label, testID, onPress }: FilterReset) {
  const theme = useDesignTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.touch,
        justifyContent: 'center',
        paddingHorizontal: space.x3,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text variant="label" tone="accent" strong>
        {label}
      </Text>
    </Pressable>
  );
}

export function FilterOptionsContent({
  title,
  sections,
  reset,
  fill = false,
  onClose,
}: {
  title: string;
  sections: readonly FilterSection[];
  reset: FilterReset;
  fill?: boolean;
  onClose(): void;
}) {
  const theme = useDesignTheme();
  const group = useSheetGroupFill(SHEET_GROUP);
  return (
    <View testID="filter-options" style={fill ? { flex: 1, flexShrink: 1 } : { flexShrink: 1 }}>
      <SheetHeader title={title} onClose={onClose} />
      <FlatList
        nestedScrollEnabled
        data={filterRows(sections)}
        keyExtractor={(row) => row.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: space.x6 }}
        renderItem={({ item }) => {
          if (item.kind === 'heading')
            return (
              <Text
                variant="meta"
                tone="muted"
                accessibilityRole="header"
                style={{
                  paddingHorizontal: space.x6,
                  paddingTop: space.x6,
                  paddingBottom: space.x3,
                }}
              >
                {item.label}
              </Text>
            );
          if (item.kind === 'switch')
            return (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.x4,
                  marginTop: space.x6,
                  marginHorizontal: space.x5,
                  paddingHorizontal: space.x5,
                  paddingVertical: space.x3,
                  borderRadius: androidSettings.listRadius,
                  backgroundColor: group.fill,
                }}
              >
                <Text style={rowFill}>{item.item.label}</Text>
                <Toggle
                  label={item.item.label}
                  value={item.item.value}
                  on={SHEET_GROUP}
                  onChange={item.item.onChange}
                />
              </View>
            );
          const { choice, first, last } = item;
          return (
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={choice.label}
              accessibilityState={{ checked: choice.selected }}
              {...(choice.testID === undefined ? {} : { testID: choice.testID })}
              onPress={choice.choose}
              style={({ pressed }) => ({
                minHeight: theme.touch,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.x4,
                marginHorizontal: space.x5,
                paddingHorizontal: space.x5,
                paddingVertical: space.x3,
                ...segmentCorners(first, last),
                marginTop: first ? 0 : androidSettings.segmentGap,
                overflow: 'hidden',
                backgroundColor: pressed ? group.pressed : group.fill,
              })}
            >
              <RadioMark selected={choice.selected} />
              <Text style={rowFill}>{choice.label}</Text>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View
            style={{ alignItems: 'flex-start', paddingHorizontal: space.x5, paddingTop: space.x5 }}
          >
            <TextAction {...reset} />
          </View>
        }
      />
    </View>
  );
}
