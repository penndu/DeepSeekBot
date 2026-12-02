import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { SettingsSectionId } from '@botharness/host-client/shared/settings-catalog';
import { useSettingsAccess } from '../host/settings-access';
import { space } from './design/tokens';
import { SettingsForm, SettingsFormItem } from './primitives/settings-form';
import { OwnerOnlyNote } from './request-parts';

export function SettingsAccessGate({
  section,
  children,
}: {
  section: SettingsSectionId;
  children: ReactNode;
}) {
  const access = useSettingsAccess();
  if (access(section) !== 'hidden') return children;
  return (
    <SettingsForm testID="settings-owner-only">
      <SettingsFormItem>
        <View style={{ padding: space.x5 }}>
          <OwnerOnlyNote />
        </View>
      </SettingsFormItem>
    </SettingsForm>
  );
}
