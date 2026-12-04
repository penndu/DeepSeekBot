import { Platform } from 'react-native';
import { useState, type ReactNode } from 'react';

import type { OverviewUsage } from '@botharness/host-client/usage';
import { SHEET_GROUP } from './chat/sheet';
import { SettingsForm, SettingsFormItem } from './primitives/settings-form';
import { SettingsRow, SettingsSection } from './primitives/settings-row';
import { UsageCard, type Reread } from './shell/usage-card';
import {
  AppearanceSetting,
  AccentDepthSetting,
  ColorStyleSetting,
  ThemeColorSetting,
  HideBarsSetting,
  InterfaceSaveNotice,
  LanguageSetting,
  SessionNavigationSettings,
  SessionsTabSetting,
} from './interface-settings';
import { useStrings } from './strings';

export interface SettingsActions {
  onUsage(): void;
  onAppIcon(): void;
  onNotifications(): void;
  onStorage(): void;
  onModelProviders?: (() => void) | undefined;
  onModels?: (() => void) | undefined;
  onVoice?: (() => void) | undefined;
  onImApps?: (() => void) | undefined;
  onPrompts?: (() => void) | undefined;
  onCopyVersion(text: string): void;
}

export function SettingsView({
  environment,
  environmentFooter,
  profile,
  loadUsage,
  rereadUsage,
  version,
  actions,
  statistics,
  messageDisplay,
  sendJump,
  activityCount,
  chatBackground,
  hapticFeedback,
  deliveryReceipts,
  tabBar,
  sessionRequests,
  hostStorage = true,
}: {
  environment?: ReactNode;
  environmentFooter?: string | undefined;
  profile?: ReactNode;
  loadUsage?: (() => Promise<OverviewUsage>) | undefined;
  rereadUsage?: Reread | undefined;
  version: string;
  actions: SettingsActions;
  statistics?: ReactNode;
  messageDisplay?: ReactNode;
  sendJump?: ReactNode;
  activityCount?: ReactNode;
  chatBackground?: ReactNode;
  hapticFeedback?: ReactNode;
  deliveryReceipts?: ReactNode;
  tabBar?: ReactNode;
  sessionRequests?: ReactNode;
  hostStorage?: boolean;
}) {
  const t = useStrings();
  const [versionCopied, setVersionCopied] = useState(false);
  return (
    <SettingsForm>
      {profile}
      {environment === undefined ? null : (
        <SettingsSection title={t.environmentSheet.settings} on={SHEET_GROUP}>
          {environment}
        </SettingsSection>
      )}
      <SettingsFormItem>
        <UsageCard
          load={loadUsage}
          reread={rereadUsage}
          on={SHEET_GROUP}
          onOpen={actions.onUsage}
        />
      </SettingsFormItem>
      <SettingsSection on={SHEET_GROUP} footer={environmentFooter}>
        {actions.onModelProviders === undefined ? null : (
          <SettingsRow
            on={SHEET_GROUP}
            title={t.modelProviders.title}
            icon="encrypted"
            detail={t.modelProviders.hint}
            disclosure
            testID="settings-model-providers"
            onPress={actions.onModelProviders}
          />
        )}
        {actions.onVoice === undefined ? null : (
          <SettingsRow
            on={SHEET_GROUP}
            title={t.voiceSettings.title}
            icon="voice"
            detail={t.voiceSettings.rowHint}
            disclosure
            testID="settings-voice"
            onPress={actions.onVoice}
          />
        )}
        {actions.onModels === undefined ? null : (
          <SettingsRow
            on={SHEET_GROUP}
            title={t.modelConfig.title}
            icon="model"
            detail={t.modelConfig.rowHint}
            disclosure
            testID="settings-models"
            onPress={actions.onModels}
          />
        )}
        {actions.onImApps === undefined ? null : (
          <SettingsRow
            on={SHEET_GROUP}
            title={t.imApps.title}
            icon="messageDisplay"
            detail={t.imApps.rowHint}
            disclosure
            testID="settings-im-apps"
            onPress={actions.onImApps}
          />
        )}
        {actions.onPrompts === undefined ? null : (
          <SettingsRow
            on={SHEET_GROUP}
            title={t.prompts.title}
            icon="prompts"
            detail={t.prompts.hint}
            disclosure
            testID="settings-prompts"
            onPress={actions.onPrompts}
          />
        )}
        <SettingsRow
          on={SHEET_GROUP}
          title={t.storage.title}
          icon="storage"
          detail={hostStorage ? t.storage.hint : t.storage.phoneHint}
          disclosure
          testID="settings-storage"
          onPress={actions.onStorage}
        />
      </SettingsSection>
      <SettingsSection
        title={t.environmentSheet.phone}
        on={SHEET_GROUP}
        footer={t.interfacePreferences.local}
      >
        <SettingsRow
          on={SHEET_GROUP}
          title={t.notifications}
          icon="notifications"
          disclosure
          onPress={actions.onNotifications}
        />
        <LanguageSetting on={SHEET_GROUP} />
        <AppearanceSetting on={SHEET_GROUP} />
        {Platform.OS === 'android' ? <ColorStyleSetting on={SHEET_GROUP} /> : null}
        {Platform.OS === 'android' ? <ThemeColorSetting on={SHEET_GROUP} /> : null}
        {Platform.OS === 'android' ? <AccentDepthSetting on={SHEET_GROUP} /> : null}
        <SessionsTabSetting on={SHEET_GROUP} />
        {tabBar}
        <HideBarsSetting on={SHEET_GROUP} />
        {messageDisplay}
        {sendJump}
        <SettingsRow
          on={SHEET_GROUP}
          title={t.appIcon}
          icon="appIcon"
          disclosure
          onPress={actions.onAppIcon}
        />
        {activityCount}
        {chatBackground}
        {hapticFeedback}
        {deliveryReceipts}
      </SettingsSection>
      <SessionNavigationSettings on={SHEET_GROUP} />
      {sessionRequests}
      <InterfaceSaveNotice />
      <SettingsSection title={t.about} on={SHEET_GROUP}>
        <SettingsRow
          on={SHEET_GROUP}
          title={t.appVersion}
          icon="version"
          detail={
            version === ''
              ? t.appVersionUnknown
              : versionCopied
                ? `${version} · ${t.copied}`
                : version
          }
          accessibilityLabel={`${t.appVersion}, ${version === '' ? t.appVersionUnknown : version}, ${t.copy}`}
          onPress={
            version === ''
              ? undefined
              : () => {
                  actions.onCopyVersion(version);
                  setVersionCopied(true);
                  setTimeout(() => setVersionCopied(false), 1500);
                }
          }
        />
      </SettingsSection>
      {statistics}
    </SettingsForm>
  );
}
