import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { accountProfile } from '../../../src/account/native-account-profile';
import { onConnected } from '../../../src/host/follow-connection';
import { useHostSession } from '../../../src/host/host-session';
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
  useFocusEffect(
    useCallback(() => {
      void accountProfile.refresh();
      if (client !== undefined) void loadHumanIdentity(client).catch(() => undefined);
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
        rereadUsage={rereadUsage}
        version={appBuildLabel(currentAppBuild())}
        actions={{
          onUsage: () => router.push('/settings/usage'),
          onAppIcon: () => router.push('/settings/app-icon'),
          onNotifications: () => router.push('/settings/notifications'),
          onStorage: () => router.push('/settings/storage'),
          onModelProviders: () => router.push('/settings/model-providers'),
          onModels: () => router.push('/settings/models'),
          ...(saved != null && saved.member === undefined
            ? {
                onVoice: () => router.push('/settings/voice'),
                onImApps: () => router.push('/settings/im-apps'),
              }
            : {}),
          onPrompts: () => router.push('/settings/prompts'),
          onCopyVersion: copyMessage,
        }}
      />
    </SettingsTabPage>
  );
}
