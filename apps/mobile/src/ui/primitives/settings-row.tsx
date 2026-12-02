import { Children, isValidElement, useContext, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { Pressable } from './press';
import type { LayerName } from '../design/layers';
import { settingsColors } from '../design/controls';
import { androidSettings, edge, radius, rowFill, space } from '../design/tokens';
import { accessibilityTextSize } from '../design/large-text-fallback';
import { useDesignTheme } from '../design/theme';
import { ChevronRightIcon, PlusIcon } from '../shell/icons';
import { LoadingIndicator } from './loading-indicator';
import { RowIcon } from './row-icon';
import { SettingsListItem } from './settings-list-item';
import type { SettingsRowControl, SettingsRowProps } from './settings-row-model';
export type { SettingsRowControl, SettingsRowProps } from './settings-row-model';
import { SystemSymbol } from './system-symbol';
import { Text } from './text';
import { Toggle } from './toggle';
import { segmentCorners } from '../design/segment-corners';
import { useSettingsFormPlace } from './settings-form-context';
import { FormRow, FormSection } from './settings-form-row';
import { useSheetGroupFill } from './sheet-group-fill';
import { GroupFill } from './group-fill';

function ControlView({
  control,
  label,
  on,
  oneLine,
}: {
  control: SettingsRowControl;
  label: string;
  on: LayerName;
  oneLine: boolean;
}) {
  const theme = useDesignTheme();
  switch (control.kind) {
    case 'switch':
      return (
        <Toggle
          {...(control.testID === undefined ? {} : { testID: control.testID })}
          on={on}
          label={label}
          value={control.value}
          disabled={control.disabled === true}
          onChange={control.onChange}
        />
      );
    case 'check':
      return (
        <SystemSymbol
          name={{ ios: 'checkmark', android: 'check' }}
          size={theme.type.title.line * theme.fontScale}
          color={theme.color.accent}
        />
      );
    case 'value':
      return (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.x2,
            ...(oneLine ? { flexShrink: 1, maxWidth: '65%' } : {}),
          }}
        >
          <Text
            variant="support"
            tone="muted"
            style={{ fontVariant: ['tabular-nums'], flexShrink: 1 }}
            {...(oneLine ? { numberOfLines: 1 } : {})}
          >
            {control.text}
          </Text>
          {control.chevron === true ? (
            <ChevronRightIcon
              color={theme.color.muted}
              size={theme.type.body.line * theme.fontScale}
            />
          ) : null}
        </View>
      );
    case 'busy':
      return <LoadingIndicator size="control" />;
    case 'chevron':
      return (
        <ChevronRightIcon color={theme.color.muted} size={theme.type.body.line * theme.fontScale} />
      );
    case 'add':
      return <PlusIcon color={theme.color.muted} size={theme.type.title.line * theme.fontScale} />;
  }
}

export function SettingsRow(props: SettingsRowProps) {
  if (Platform.OS === 'android') return <SettingsListItem {...props} />;
  return <SettingsRowByPlace {...props} />;
}

function SettingsRowByPlace(props: SettingsRowProps) {
  if (useSettingsFormPlace() !== false) return <FormRow {...props} />;
  return <ReactNativeSettingsRow {...props} />;
}

function ReactNativeSettingsRow({
  title,
  detail,
  detailDot,
  singleLine = false,
  tone = 'fg',
  strong = false,
  icon,
  iconTone,
  leading,
  control,
  trailing,
  accessory,
  selected,
  expanded,
  accessibilityLabel,
  testID,
  on = 'sheet',
  onPress,
}: SettingsRowProps) {
  const theme = useDesignTheme();
  const layer = theme.layer[on];
  const oneLine = singleLine && !theme.largeText;
  const stacked =
    accessibilityTextSize(theme.fontScale) && (icon !== undefined || leading !== undefined);
  const glyph =
    icon === undefined && leading === undefined ? null : (
      <>
        {icon === undefined ? null : (
          <RowIcon
            name={icon}
            size={theme.type.title.line * theme.fontScale}
            {...(iconTone === undefined ? {} : { color: theme.color[iconTone] })}
          />
        )}
        {leading}
      </>
    );
  const text = (
    <View
      style={
        stacked
          ? { alignSelf: 'stretch', gap: space.x1 }
          : { ...rowFill, minWidth: 0, gap: space.x1 }
      }
    >
      <Text variant="body" tone={tone} strong={strong} {...(oneLine ? { numberOfLines: 1 } : {})}>
        {title}
      </Text>
      {detail === undefined ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3 }}>
          {detailDot === undefined ? null : (
            <View
              style={{
                width: space.x3,
                height: space.x3,
                borderRadius: radius.round,
                backgroundColor: detailDot,
              }}
            />
          )}
          <Text
            variant="meta"
            tone="muted"
            {...(oneLine ? { numberOfLines: 1 } : {})}
            style={{ flexShrink: 1 }}
          >
            {detail}
          </Text>
        </View>
      )}
    </View>
  );
  const row = (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={onPress === undefined}
      accessible={onPress === undefined ? false : undefined}
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={
        onPress === undefined
          ? undefined
          : (accessibilityLabel ?? (detail === undefined ? title : `${title}, ${detail}`))
      }
      accessibilityState={
        selected === undefined && expanded === undefined ? undefined : { selected, expanded }
      }
      style={({ pressed }) => ({
        flex: accessory === undefined ? undefined : 1,
        minHeight: theme.touch,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.x4,
        paddingHorizontal: space.x5,
        paddingVertical: space.x3,
        backgroundColor: pressed ? layer.pressed : layer.fill,
      })}
    >
      {stacked ? (
        <View style={{ ...rowFill, minWidth: 0, alignItems: 'flex-start', gap: space.x3 }}>
          {glyph}
          {text}
        </View>
      ) : (
        <>
          {glyph}
          {text}
        </>
      )}
      {trailing ??
        (control === undefined ? null : (
          <ControlView
            control={control}
            label={accessibilityLabel ?? title}
            on={on}
            oneLine={oneLine}
          />
        ))}
    </Pressable>
  );
  if (accessory === undefined) return row;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingRight: space.x3,
        backgroundColor: layer.fill,
      }}
    >
      {row}
      {accessory}
    </View>
  );
}

type SettingsSectionProps = {
  title?: string;
  footer?: string | undefined;
  on?: LayerName;
  children: ReactNode;
};

export function SettingsSection(props: SettingsSectionProps) {
  if (useSettingsFormPlace() !== false) return <FormSection {...props} />;
  return <SettingsSectionView {...props} />;
}

function SettingsSectionView({ title, footer, on = 'sheet', children }: SettingsSectionProps) {
  const theme = useDesignTheme();
  const groupFill = useContext(GroupFill);
  const android = Platform.OS === 'android';
  const rows = android ? Children.toArray(children) : [];
  return (
    <View style={{ gap: android ? androidSettings.sectionGap : space.x2 }}>
      {title === undefined ? null : <SettingsHeading>{title}</SettingsHeading>}
      {android ? (
        <View style={{ gap: androidSettings.segmentGap }}>
          {rows.map((child, index) => (
            <View
              key={isValidElement(child) ? child.key : index}
              style={{
                backgroundColor: theme.layer[on].fill,
                overflow: 'hidden',
                ...segmentCorners(index === 0, index === rows.length - 1),
              }}
            >
              {child}
            </View>
          ))}
        </View>
      ) : (
        <View
          style={{
            backgroundColor: groupFill ?? theme.layer[on].fill,
            borderRadius: radius.md,
            overflow: 'hidden',
          }}
        >
          {children}
        </View>
      )}
      {footer === undefined ? null : <SettingsFooter>{footer}</SettingsFooter>}
    </View>
  );
}

export function SettingsHeading({ children }: { children: string }) {
  const android = Platform.OS === 'android';
  const theme = useDesignTheme();
  return (
    <Text
      variant={android ? 'label' : 'meta'}
      tone={android ? 'accent' : 'muted'}
      strong={android}
      accessibilityRole="header"
      style={{
        paddingHorizontal: space.x5,
        ...(android ? { color: settingsColors(theme, 'sheet').heading } : {}),
      }}
    >
      {children}
    </Text>
  );
}

export function SettingsFooter({ children }: { children: string }) {
  return (
    <Text variant="meta" tone="muted" style={{ paddingHorizontal: space.x5 }}>
      {children}
    </Text>
  );
}

export function SettingsGroupItem({
  first,
  last,
  on = 'sheet',
  children,
}: {
  first: boolean;
  last: boolean;
  on?: LayerName;
  children: ReactNode;
}) {
  const theme = useDesignTheme();
  const layer = useSheetGroupFill(on);
  const android = Platform.OS === 'android';
  if (android)
    return (
      <View
        style={{
          marginHorizontal: space.x5,
          marginTop: first ? 0 : androidSettings.segmentGap,
          backgroundColor: layer.fill,
          overflow: 'hidden',
          ...segmentCorners(first, last),
        }}
      >
        {children}
      </View>
    );
  return (
    <View
      style={{
        marginHorizontal: space.x5,
        backgroundColor: layer.fill,
        borderTopLeftRadius: first ? radius.md : 0,
        borderTopRightRadius: first ? radius.md : 0,
        borderBottomLeftRadius: last ? radius.md : 0,
        borderBottomRightRadius: last ? radius.md : 0,
        borderTopWidth: first ? 0 : edge.hairline,
        borderTopColor: layer.divider,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}
