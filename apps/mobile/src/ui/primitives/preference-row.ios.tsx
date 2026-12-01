import {
  Host,
  HStack,
  Image,
  Label,
  Menu,
  Picker,
  RNHostView,
  Spacer,
  Text,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityElement,
  accessibilityLabel,
  accessibilityValue,
  buttonStyle,
  contentShape,
  font,
  foregroundStyle,
  frame,
  pickerStyle,
  shapes,
  tag,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { StyleSheet, View } from 'react-native';
import { accessibilityTextSize } from '../design/large-text-fallback';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { rowSymbol } from './row-icon';
import { useSettingsFormPlace } from './settings-form-context';
import { SettingsRow } from './settings-row';
import { SystemSymbol } from './system-symbol';
import { Text as RowText } from './text';
import type { PreferenceRowProps } from './preference-row';

export function PreferenceRow<T extends string>({
  title,
  icon,
  on = 'sheet',
  testID,
  value,
  options,
  onChange,
}: PreferenceRowProps<T>) {
  const theme = useDesignTheme();
  const place = useSettingsFormPlace();
  const selected = options.find((option) => option.value === value)?.label ?? value;
  const choices = (
    <Picker<T> selection={value} onSelectionChange={onChange} modifiers={[pickerStyle('inline')]}>
      {options.map((option) => (
        <Text key={option.value} modifiers={[tag(option.value)]}>
          {option.label}
        </Text>
      ))}
    </Picker>
  );
  if (place !== false && accessibilityTextSize(theme.fontScale))
    return (
      <Menu
        testID={testID}
        label={
          <HStack spacing={space.x5}>
            {icon === undefined ? null : (
              <Image
                systemName={rowSymbol(icon).ios}
                modifiers={[font({ textStyle: 'body' }), frame({ minWidth: 50 })]}
              />
            )}
            <VStack alignment="leading" spacing={space.x1}>
              <Text modifiers={[font({ textStyle: 'body' })]}>{title}</Text>
              <Text
                modifiers={[
                  font({ textStyle: 'body' }),
                  foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
                ]}
              >
                {selected}
              </Text>
            </VStack>
            <Spacer />
            <Image
              systemName="chevron.up.chevron.down"
              modifiers={[
                font({ textStyle: 'footnote' }),
                foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
              ]}
            />
          </HStack>
        }
        modifiers={[
          buttonStyle('plain'),
          accessibilityElement('ignore'),
          accessibilityLabel(title),
          accessibilityValue(selected),
          accessibilityAddTraits(['isButton']),
        ]}
      >
        {choices}
      </Menu>
    );
  if (place !== false)
    return (
      <Picker<T>
        testID={testID}
        label={
          <Label
            title={title}
            {...(icon === undefined ? {} : { systemImage: rowSymbol(icon).ios })}
            modifiers={[foregroundStyle({ type: 'hierarchical', style: 'primary' })]}
          />
        }
        selection={value}
        onSelectionChange={onChange}
        modifiers={[
          pickerStyle('menu'),
          tint(theme.color.muted),
          accessibilityElement('combine'),
          accessibilityLabel(title),
          accessibilityValue(selected),
          accessibilityAddTraits(['isButton']),
        ]}
      >
        {options.map((option) => (
          <Text key={option.value} modifiers={[tag(option.value)]}>
            {option.label}
          </Text>
        ))}
      </Picker>
    );
  const chevrons = (
    <SystemSymbol
      name="chevron.up.chevron.down"
      size={theme.type.meta.size}
      color={theme.color.muted}
    />
  );
  if (theme.largeText)
    return (
      <View>
        <View pointerEvents="none" accessible={false} accessibilityElementsHidden>
          <SettingsRow
            on={on}
            title={title}
            {...(icon === undefined ? {} : { icon })}
            detail={selected}
            trailing={chevrons}
          />
        </View>
        <Host colorScheme={theme.scheme} style={StyleSheet.absoluteFill}>
          <Menu
            testID={testID}
            label={
              <Spacer
                modifiers={[
                  frame({ maxWidth: Infinity, maxHeight: Infinity }),
                  contentShape(shapes.rectangle()),
                ]}
              />
            }
            modifiers={[
              buttonStyle('plain'),
              frame({ maxWidth: Infinity, maxHeight: Infinity }),
              accessibilityElement('ignore'),
              accessibilityLabel(`${title}, ${selected}`),
            ]}
          >
            {choices}
          </Menu>
        </Host>
      </View>
    );
  return (
    <Host
      colorScheme={theme.scheme}
      matchContents={{ vertical: true }}
      style={{ alignSelf: 'stretch', minHeight: theme.touch }}
    >
      <Menu
        testID={testID}
        label={
          <RNHostView matchContents={{ vertical: true }}>
            <View pointerEvents="none" accessible={false} accessibilityElementsHidden>
              <SettingsRow
                on={on}
                title={title}
                {...(icon === undefined ? {} : { icon })}
                trailing={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2 }}>
                    <RowText tone="muted" numberOfLines={1}>
                      {selected}
                    </RowText>
                    {chevrons}
                  </View>
                }
              />
            </View>
          </RNHostView>
        }
        modifiers={[
          buttonStyle('plain'),
          frame({ maxWidth: Infinity, alignment: 'leading' }),
          accessibilityElement('ignore'),
          accessibilityLabel(`${title}, ${selected}`),
        ]}
      >
        {choices}
      </Menu>
    </Host>
  );
}
