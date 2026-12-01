import { Platform, PlatformColor, View } from 'react-native';
import {
  creationTags,
  type CreationTagDraft,
  type CreationTagEdit,
} from '@botharness/host-client/bot-creation-tags';
import { Pressable } from './press';
import { capsuleRadius } from '../design/large-text-fallback';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { CloseIcon } from '../shell/icons';
import { useStrings } from '../strings';
import { CreationField } from './creation-field';
import { SettingsFormItem } from './settings-form';
import { useSettingsFormPlace } from './settings-form-context';
import { Text } from './text';

export interface CreationTagsFieldProps {
  value: CreationTagDraft;
  onChange(action: CreationTagEdit): void;
  disabled: boolean;
}

export function CreationTagsField({ value, onChange, disabled }: CreationTagsFieldProps) {
  const t = useStrings();
  const theme = useDesignTheme();
  const form = useSettingsFormPlace() !== false;
  const tags = creationTags(value.tags);
  const chips = (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: space.x2,
        ...(form ? { paddingHorizontal: space.x5 } : {}),
      }}
    >
      {tags.map((tag, index) => (
        <Pressable
          key={tag}
          testID={`create-bot-tag-${index}`}
          accessibilityRole="button"
          accessibilityLabel={t.botCreation.removeTag(tag)}
          disabled={disabled}
          onPress={() => onChange({ kind: 'remove', value: tag })}
          style={{
            minHeight: theme.touch,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.x2,
            paddingHorizontal: space.x3,
            borderRadius: capsuleRadius(theme.fontScale),
            backgroundColor:
              Platform.OS === 'ios' ? PlatformColor('tertiarySystemFill') : theme.layer.field.fill,
          }}
        >
          <Text>{tag}</Text>
          <CloseIcon color={theme.color.muted} size={theme.type.meta.line * theme.fontScale} />
        </Pressable>
      ))}
    </View>
  );
  const field = (
    <CreationField
      testID="create-bot-tags"
      accessibilityLabel={t.botCreation.tags}
      supportingText={t.botCreation.tagInputHint}
      value={value.tagInput ?? ''}
      autoCapitalize="none"
      autoCorrect={false}
      editable={!disabled}
      returnKeyType="done"
      submitBehavior="submit"
      onChangeText={(text) => onChange({ kind: 'input', value: text })}
      onSubmitEditing={({ nativeEvent }) => onChange({ kind: 'add', value: nativeEvent.text })}
    />
  );
  if (form)
    return (
      <>
        {tags.length === 0 ? null : <SettingsFormItem>{chips}</SettingsFormItem>}
        {field}
      </>
    );
  return (
    <View style={{ gap: space.x3 }}>
      {chips}
      {field}
    </View>
  );
}
