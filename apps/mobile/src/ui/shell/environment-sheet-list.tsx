import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { HostGlance } from '../../host/host-glance';
import { SHEET_GROUP } from '../chat/sheet';
import { space } from '../design/tokens';
import { ActionMenuButton } from '../primitives/action-menu-button';
import { CountBadge } from '../primitives/count-badge';
import { SettingsForm, SettingsFormItem } from '../primitives/settings-form';
import { SettingsRow, SettingsSection } from '../primitives/settings-row';
import { useStrings } from '../strings';
import { hostRowBadge } from './host-drawer-model';
import type {
  EnvironmentListProps,
  EnvironmentNoteProps,
  EnvironmentRowProps,
  EnvironmentSectionProps,
} from './environment-sheet-list-model';

export function EnvironmentList({ header, testID, children }: EnvironmentListProps) {
  return (
    <SettingsForm header={header} testID={testID}>
      {children}
    </SettingsForm>
  );
}

export function EnvironmentSection({ title, footer, children }: EnvironmentSectionProps) {
  return (
    <SettingsSection {...(title === undefined ? {} : { title })} footer={footer} on={SHEET_GROUP}>
      {children}
    </SettingsSection>
  );
}

export function EnvironmentNote({ children }: EnvironmentNoteProps) {
  return <SettingsFormItem>{children}</SettingsFormItem>;
}

function BadgedHostTile({ glance, children }: { glance: HostGlance; children: ReactNode }) {
  const t = useStrings();
  const badge = hostRowBadge(glance);
  return (
    <View style={{ paddingTop: space.x2, paddingRight: space.x2 }}>
      {children}
      {badge === undefined ? null : (
        <View
          testID="drawer-host-badge"
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, right: 0 }}
        >
          <CountBadge
            compact
            count={badge.count}
            tone={badge.tone}
            label={
              badge.tone === 'needs-you' ? t.hostPending(badge.count) : t.hostUnread(badge.count)
            }
          />
        </View>
      )}
    </View>
  );
}

export function EnvironmentRow({
  title,
  detail,
  detailDot,
  singleLine,
  tile,
  glance,
  icon,
  check,
  busy,
  disclosure,
  selected,
  menu,
  accessibilityLabel,
  testID,
  onPress,
}: EnvironmentRowProps) {
  const leading =
    tile === undefined ? undefined : glance === undefined ? (
      tile
    ) : (
      <BadgedHostTile glance={glance}>{tile}</BadgedHostTile>
    );
  return (
    <SettingsRow
      on={SHEET_GROUP}
      title={title}
      {...(detail === undefined ? {} : { detail })}
      {...(detailDot === undefined ? {} : { detailDot })}
      {...(singleLine === undefined ? {} : { singleLine })}
      {...(leading === undefined ? {} : { leading })}
      {...(icon === undefined ? {} : { icon })}
      {...(check === true
        ? { control: { kind: 'check' as const } }
        : busy === true
          ? { control: { kind: 'busy' as const } }
          : {})}
      {...(disclosure === undefined ? {} : { disclosure })}
      {...(selected === undefined ? {} : { selected })}
      {...(menu === undefined
        ? {}
        : {
            accessory: (
              <ActionMenuButton label={menu.label} actions={menu.actions} onOpen={menu.onOpen} />
            ),
          })}
      {...(accessibilityLabel === undefined ? {} : { accessibilityLabel })}
      {...(testID === undefined ? {} : { testID })}
      onPress={onPress}
    />
  );
}
