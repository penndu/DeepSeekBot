import { Form, Host, RNHostView, Section, VStack } from '@expo/ui/swift-ui';
import {
  environment,
  listRowBackground,
  listRowInsets,
  scrollContentBackground,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { useContext, type ReactElement } from 'react';
import { View } from 'react-native';

import { useDesignTheme } from '../design/theme';
import { useFloatingTabInset } from '../shell/floating-tab-inset';
import { floatingTabBar } from '../shell/system-tab-bar';
import { SettingsFormContext, useSettingsFormPlace } from './settings-form-context';
import { SystemSheet } from './system-sheet';
import type { SettingsFormProps } from './settings-form';

export function SettingsForm({ header, testID, reordering, children }: SettingsFormProps) {
  const theme = useDesignTheme();
  const tabInset = useFloatingTabInset();
  const fill = useContext(SystemSheet) ? undefined : theme.overlay.fill;
  const form = (
    <Host style={{ flex: 1, backgroundColor: fill }} colorScheme={theme.scheme}>
      <Form
        {...(testID === undefined ? {} : { testID })}
        modifiers={[
          scrollContentBackground('hidden'),
          tint(theme.color.accent),
          ...(reordering === true ? [environment('editMode', 'active')] : []),
        ]}
      >
        <SettingsFormContext.Provider value="form">
          {children}
          {tabInset > 0 && floatingTabBar() ? (
            <SettingsFormItem>
              <View style={{ height: tabInset }} />
            </SettingsFormItem>
          ) : null}
        </SettingsFormContext.Provider>
      </Form>
    </Host>
  );
  if (header === undefined) return form;
  return (
    <View style={{ flex: 1, backgroundColor: fill }}>
      {header}
      {form}
    </View>
  );
}

export function SettingsFormItem({
  children,
  row = false,
}: {
  children: ReactElement;
  row?: boolean;
}) {
  const place = useSettingsFormPlace();
  if (place === false) return children;
  const hosted = <HostedRow row={row}>{children}</HostedRow>;
  return place === 'section' ? hosted : <Section>{hosted}</Section>;
}

function HostedRow({ children, row }: { children: ReactElement; row: boolean }) {
  return (
    <VStack
      modifiers={[
        listRowInsets({ top: 0, leading: 0, bottom: 0, trailing: 0 }),
        ...(row ? [] : [listRowBackground('clear')]),
      ]}
    >
      <RNHostView matchContents={{ vertical: true }}>
        <SettingsFormContext.Provider value={false}>
          <View>{children}</View>
        </SettingsFormContext.Provider>
      </RNHostView>
    </VStack>
  );
}
