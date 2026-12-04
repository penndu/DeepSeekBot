import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { accountProfile } from '../../../src/account/native-account-profile';
import type { SettingsSectionId } from '@botharness/host-client/shared/settings-catalog';
import { onConnected } from '../../../src/host/follow-connection';
import { useHostSession } from '../../../src/host/host-session';
import { useSettingsAccess } from '../../../src/host/settings-access';
import { followMemberAccess, refreshMemberPermissions } from '../../../src/host/member-permissions';
import { loadHumanIdentity, useHumanIdentity } from '../../../src/host/human-profile';
import { loadUsage } from '@botharness/host-client/usage';
import { appBuildLabel } from '../../../src/ui/app-build';
import { copyMessage } from '../../../src/ui/chat/message-menu';
import { currentAppBuild } from '../../../src/ui/native-app-build';
import { StatisticsSettings } from '../../../src/ui/shell/statistics-settings';
import { MessageDisplaySetting } from '../../../src/ui/shell/message-display-settings';
import { ActivityCountLink } from '../../../src/ui/shell/activity-count-settings';
import { HapticFeedbackSetting } from '../../../src/ui/shell/haptic-feedback-setting';
import { DeliveryReceiptSetting } from '../../../src/ui/shell/delivery-receipt-setting';
import { SendJumpSetting } from '../../../src/ui/shell/send-jump-setting';
import { TabBarLink } from '../../../src/features/pinned-tab/tab-bar-settings';
import { SessionRequestsSetting } from '../../../src/features/sessions/session-requests-setting';
import { SHEET_GROUP } from '../../../src/ui/chat/sheet';
import { SettingsRow } from '../../../src/ui/primitives/settings-row';
import { useStrings } from '../../../src/ui/strings';
import { SettingsView } from '../../../src/ui/settings-view';
import { AccountProfileRow } from '../../../src/ui/shell/account-profile-row';
import { SettingsTabPage } from '../../../src/ui/shell/settings-tab-page';
import {
  EnvironmentSettingsRow,
  useEnvironmentFooter,
} from '../../../src/ui/shell/environment-settings-row';

export default function SettingsScreen() {
  const t = useStrings();
  const router = useRouter();
  const { saved, client } = useHostSession();
  const human = useHumanIdentity(client);
  const environmentFooter = useEnvironmentFooter();
  const access = useSettingsAccess();
  const open = (id: SettingsSectionId, path: Parameters<typeof router.push>[0]) =>
    access(id) === 'hidden' ? undefined : () => router.push(path);
  useFocusEffect(
    useCallback(() => {
      void accountProfile.refresh();
      if (client === undefined) return;
      void loadHumanIdentity(client).catch(() => undefined);
      void refreshMemberPermissions(client).catch(() => undefined);
      return followMemberAccess(client);
    }, [client]),
  );
  const usage = useMemo(
    () => (client === undefined ? undefined : () => loadUsage(client, 'week')),
    [client],
  );
  const rereadUsage = useMemo(
    () => (client === undefined ? undefined : (read: () => void) => onConnected(client, read)),
    [client],
  );
  return (
    <SettingsTabPage>
      <SettingsView
        environment={<EnvironmentSettingsRow />}
        environmentFooter={environmentFooter}
        profile={
          <AccountProfileRow
            chat={{ name: human.identity?.displayName, avatar: human.avatar, mount: human.mount }}
            onPress={() => router.push('/settings/profile')}
          />
        }
        statistics={<StatisticsSettings />}
        messageDisplay={<MessageDisplaySetting />}
        sendJump={<SendJumpSetting />}
        activityCount={<ActivityCountLink />}
        hapticFeedback={<HapticFeedbackSetting />}
        deliveryReceipts={<DeliveryReceiptSetting />}
        tabBar={<TabBarLink />}
        sessionRequests={<SessionRequestsSetting />}
        chatBackground={
          <SettingsRow
            on={SHEET_GROUP}
            title={t.chatBackground.global}
            icon="background"
            disclosure
            onPress={() => router.push('/settings/chat-background')}
          />
        }
        key={saved?.hostId}
        loadUsage={usage}
        hostStorage={access('environment-storage') !== 'hidden'}
        rereadUsage={rereadUsage}
        version={appBuildLabel(currentAppBuild())}
        actions={{
          onUsage: () => router.push('/settings/usage'),
          onAppIcon: () => router.push('/settings/app-icon'),
          onNotifications: () => router.push('/settings/notifications'),
          onStorage: () => router.push('/settings/storage'),
          onModelProviders: open('environment-model-providers', '/settings/model-providers'),
          onModels: open('environment-models', '/settings/models'),
          onVoice: open('environment-voice', '/settings/voice'),
          onImApps: open('environment-im-apps', '/settings/im-apps'),
          onPrompts: open('environment-prompts', '/settings/prompts'),
          onCopyVersion: copyMessage,
        }}
      />
    </SettingsTabPage>
  );
}
