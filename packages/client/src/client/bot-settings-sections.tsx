import { OverviewMemoryView } from './overview-memory-view.js';
import { OverviewUsageView } from './overview-usage-view.js';
import { MessagingDefaultsSettings } from './messaging-defaults-settings.js';
import type { Context as ClientContext } from '@deepseek-ai/cordis';
import { BOT_SETTINGS_SECTIONS } from './bot-settings.js';
import { LOCALE_NS } from './locale.js';
import { ModelPresetsSettings } from './model-presets-settings.js';
import { useTeamMode } from './team-state.js';
import { canConfigureModels } from './team-bridge.js';
import { ModelProvidersSettings } from './model-providers-settings.js';
import { WindowZoomSetup } from './window-zoom-setup.js';
import type { ZoomSurface } from './window-zoom-mount.js';
import { useSyncExternalStore, type ReactElement, type ReactNode } from 'react';
import type { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client';
import { Select } from './ds/select.js';

import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots';

import type { BridgeActions } from './actions.js';
import { AccountProfileSettings } from './account-profile-settings.js';
import { MyUploadsSettingsRow } from './market-mine.js';
import type { ConnectSignInCode } from './connect-sign-in.js';
import { ApprovalReviewerModelSetting } from './approval-reviewer-model-setting.js';
import { VoiceProviderSettings } from './voice-settings.js';
import {
  AssignmentConcurrencyRow,
  BotHopLimitRow,
  BotIconSetting,
  ApprovalReviewSessionsVisibilitySetting,
  BotSessionsVisibilitySetting,
  DeveloperModeSetting,
  GroupAutoAcceptSetting,
  MotionSetting,
  SendKeySetting,
  AutoCollapseMessagesSetting,
  DeliveryReceiptsSetting,
  DmAvatarSetting,
  OwnAvatarSetting,
  StreamRepliesSetting,
  SessionCollapseSetting,
  SessionDetailLevelSetting,
  SessionFoldedRepliesSetting,
} from './bot-mode-setting-rows.js';
import { ApprovalTemplateLibrarySettings } from './approval-template-library.js';
import { PromptPresetSettings } from './prompt-preset-settings.js';
import { BotOverridesSection } from './bot-overrides.js';
import { ConnectorsSettings } from './connectors-settings.js';
import { BotModeDefaultSetting, BotModeTemplateSettings } from './bot-mode-settings.js';
import { buildLabel, clientBuild } from './build-id.js';
import { DataResetSettings } from './data-reset-settings.js';
import { StorageSettings } from './storage-settings.js';
import { botModePrefsFace, type BotModePrefs, type BotModePrefsFace } from './bot-mode-prefs.js';
import type { BridgeCall } from './bridge.js';
import { Note } from './ds/note.js';
import { useSettingsReadOnly } from './settings-read-only.js';
import { SettingsRow, SettingsRows, SettingsSection } from './ds/settings-row.js';
import { GitSettings } from './git-settings.js';
import { HumanNameSettings } from './human-name-settings.js';
import { HumanAvatarSettings } from './human-avatar-settings.js';
import { CompactionThresholdSetting } from './compaction-threshold-setting.js';
import { IdleCompactionSetting } from './idle-compaction-setting.js';
import { OnboardingSetting } from './onboarding-view.js';
import { ConnectionsPage } from './connections-dialog.js';
import type { BotSettingsSectionOwnerProps } from './bot-settings-slot.js';
import { ProfileBackupSettings } from './profile-backup.js';
import type { ReleaseNotesController } from './release-notes.js';
import { ReleaseSettings } from './release-notes-view.js';
import { PluginsSettings } from './plugin-updates-view.js';
import type { UpdateRunsController } from './update-runs.js';
import type { ClientStore } from './store.js';
import { TelemetrySettings } from './telemetry-settings.js';
import type { WindowCompanions } from './window-companions.js';
import { CompanionSettings } from './window-companions-view.js';

type SectionProps<Face extends object> = PropsLocale<'botharness'> & InjectFace<Face>;

function Rows({ children }: { children: ReactNode }): ReactElement {
  return <SettingsRows>{children}</SettingsRows>;
}

export type LocaleSource = Pick<LocaleRuntime, 'getSnapshot' | 'subscribe' | 'setLocale'>;

export type GeneralSectionFace = BotModePrefsFace & {
  zoomSurface: ZoomSurface;
  actions: BridgeActions;
  closeBotSettings(): void;
  localeSource: LocaleSource;
};

function LanguageSetting({
  localeSource,
  t,
}: {
  localeSource: LocaleSource;
  t: SectionProps<object>['t'];
}): ReactElement {
  const locale = useSyncExternalStore(localeSource.subscribe, localeSource.getSnapshot);
  const readOnly = useSettingsReadOnly();
  return (
    <SettingsRow
      title={t('settings.language')}
      control={
        <Select
          label={t('settings.language')}
          value={locale.active}
          disabled={readOnly}
          options={locale.locales.map((item) => ({ value: item.id, label: item.label }))}
          onChange={localeSource.setLocale}
        />
      }
    />
  );
}
export type MessagingSectionFace = BotModePrefsFace & {
  call: BridgeCall;
  store: ClientStore;
  onSaved(): Promise<void>;
};

export function ChatProfileSettings({
  actions,
  call,
  store,
  onSaved,
  t,
}: {
  actions: BridgeActions;
  call: BridgeCall;
  store: ClientStore;
  onSaved(): Promise<void>;
  t: SectionProps<object>['t'];
}): ReactElement {
  return (
    <SettingsSection
      title={t('profile.section.chat')}
      description={t('profile.section.chatHint')}
      data={{ 'data-chat-profile': '' }}
    >
      <HumanAvatarSettings actions={actions} t={t} />
      <HumanNameSettings call={call} store={store} onSaved={onSaved} t={t} />
    </SettingsSection>
  );
}

export function AccountSection(
  props: SectionProps<{
    actions: BridgeActions;
    startSignIn(): Promise<ConnectSignInCode>;
    call: BridgeCall;
    store: ClientStore;
    onSaved(): Promise<void>;
  }>,
): ReactElement {
  const viewer = useTeamMode(props.call)?.viewer;
  return (
    <Rows>
      <ChatProfileSettings {...props} />
      {viewer?.owner === false ? null : (
        <AccountProfileSettings
          actions={props.actions}
          startSignIn={props.startSignIn}
          uploads={<MyUploadsSettingsRow actions={props.actions} t={props.t} />}
          t={props.t}
        />
      )}
    </Rows>
  );
}

export function GeneralSection(props: SectionProps<GeneralSectionFace>): ReactElement {
  return (
    <Rows>
      <SettingsSection title={props.t('general.section.language')}>
        <LanguageSetting localeSource={props.localeSource} t={props.t} />
      </SettingsSection>
      <WindowZoomSetup surface={props.zoomSurface} t={props.t} />
      <SettingsSection title={props.t('general.section.icon')}>
        <BotIconSetting {...props} />
      </SettingsSection>
      <SettingsSection title={props.t('general.section.motion')}>
        <MotionSetting {...props} />
      </SettingsSection>
      <SettingsSection title={props.t('general.section.onboarding')}>
        <OnboardingSetting
          actions={props.actions}
          closeBotSettings={props.closeBotSettings}
          t={props.t}
        />
      </SettingsSection>
    </Rows>
  );
}

export function BotRunSettings({
  actions,
  call,
  concurrency,
  t,
}: {
  actions: BridgeActions;
  call: BridgeCall;
  concurrency: ReactNode;
  t: SectionProps<object>['t'];
}): ReactElement {
  const viewer = useTeamMode(call)?.viewer;
  if (!canConfigureModels(viewer)) return <Rows>{null}</Rows>;
  return (
    <Rows>
      <SettingsSection title={t('models.section.mode')}>
        <BotModeDefaultSetting actions={actions} t={t} />
      </SettingsSection>
      <BotOverridesSection section="loadouts" actions={actions} t={t} />
      <BotModeTemplateSettings actions={actions} t={t} />
      <SettingsSection title={t('models.section.context')}>
        <IdleCompactionSetting call={call} t={t} />
        <CompactionThresholdSetting call={call} t={t} />
      </SettingsSection>
      {viewer?.owner === true ? concurrency : null}
    </Rows>
  );
}

export function ModelsSection(
  props: SectionProps<BotModePrefsFace & { actions: BridgeActions; call: BridgeCall }>,
): ReactElement {
  return (
    <BotRunSettings
      actions={props.actions}
      call={props.call}
      concurrency={
        <SettingsSection title={props.t('models.section.run')}>
          <AssignmentConcurrencyRow {...props} />
        </SettingsSection>
      }
      t={props.t}
    />
  );
}

export function AutoApprovalSection(
  props: SectionProps<{ actions: BridgeActions; call: BridgeCall; store: ClientStore }>,
): ReactElement {
  return (
    <Rows>
      <SettingsSection>
        <ApprovalReviewerModelSetting actions={props.actions} t={props.t} />
      </SettingsSection>
      <ApprovalTemplateLibrarySettings call={props.call} store={props.store} t={props.t} />
      <BotOverridesSection section="approvals" actions={props.actions} t={props.t} />
    </Rows>
  );
}

export function PromptsSection(props: SectionProps<{ actions: BridgeActions }>): ReactElement {
  return (
    <Rows>
      <PromptPresetSettings actions={props.actions} t={props.t} />
      <BotOverridesSection section="prompts" actions={props.actions} t={props.t} />
    </Rows>
  );
}

export function ConnectorsSection(
  props: SectionProps<{ actions: BridgeActions; call: BridgeCall }>,
): ReactElement {
  return (
    <Rows>
      <ConnectorsSettings actions={props.actions} t={props.t} />
      <BotOverridesSection section="connectors" actions={props.actions} t={props.t} />
    </Rows>
  );
}

export function VoiceSection(props: SectionProps<{ actions: BridgeActions }>): ReactElement {
  return (
    <Rows>
      <VoiceProviderSettings actions={props.actions} t={props.t} />
      <BotOverridesSection section="voice" actions={props.actions} t={props.t} />
    </Rows>
  );
}

export function MessagingSection(props: SectionProps<MessagingSectionFace>): ReactElement {
  return (
    <Rows>
      <SettingsSection title={props.t('messaging.section.input')}>
        <SendKeySetting {...props} />
      </SettingsSection>
      <SettingsSection title={props.t('messaging.section.display')}>
        <AutoCollapseMessagesSetting {...props} />
        <DmAvatarSetting {...props} />
        <OwnAvatarSetting {...props} />
        <DeliveryReceiptsSetting {...props} />
        <StreamRepliesSetting {...props} />
      </SettingsSection>
      <SettingsSection title={props.t('sessions.settings.section')}>
        <SessionDetailLevelSetting {...props} />
        <SessionCollapseSetting {...props} />
        <SessionFoldedRepliesSetting {...props} />
      </SettingsSection>
    </Rows>
  );
}

export function ImDefaultsSection({ call, t }: SectionProps<{ call: BridgeCall }>): ReactElement {
  return (
    <Rows>
      <MessagingDefaultsSettings call={call} t={t} />
    </Rows>
  );
}

export function ImCollaborationSection(props: SectionProps<BotModePrefsFace>): ReactElement {
  return (
    <Rows>
      <SettingsSection title={props.t('messaging.section.bots')}>
        <GroupAutoAcceptSetting {...props} />
        <BotHopLimitRow {...props} />
      </SettingsSection>
    </Rows>
  );
}

export function CompanionsSection({
  companion,
  t,
}: SectionProps<{ companion: WindowCompanions }>): ReactElement {
  return (
    <SettingsSection>
      <CompanionSettings companion={companion} t={t} />
    </SettingsSection>
  );
}

export function DevicesSection({
  call,
  t,
  pairPhone,
}: SectionProps<BotSettingsSectionOwnerProps & { call: BridgeCall }>): ReactElement {
  return <ConnectionsPage call={call} t={t} pairPhone={pairPhone} />;
}

export function UsageSection({
  actions,
  t,
}: SectionProps<{ actions: BridgeActions }>): ReactElement {
  return (
    <Rows>
      <OverviewUsageView actions={actions} t={t} />
      <OverviewMemoryView actions={actions} t={t} />
    </Rows>
  );
}

export function DataPrivacySection({ call, t }: SectionProps<{ call: BridgeCall }>): ReactElement {
  return (
    <Rows>
      <ProfileBackupSettings t={t} />
      <TelemetrySettings call={call} t={t} />
      <StorageSettings call={call} t={t} />
      <DataResetSettings call={call} t={t} />
    </Rows>
  );
}

export function AdvancedSection(
  props: SectionProps<BotModePrefsFace & { call: BridgeCall }>,
): ReactElement {
  return (
    <Rows>
      <SettingsSection title={props.t('advanced.section.developer')}>
        <DeveloperModeSetting {...props} />
        <BotSessionsVisibilitySetting {...props} />
        <ApprovalReviewSessionsVisibilitySetting {...props} />
      </SettingsSection>
      <SettingsSection>
        <GitSettings call={props.call} t={props.t} />
      </SettingsSection>
    </Rows>
  );
}

export function AboutSection({
  releaseNotes,
  call,
  updateRuns,
  t,
}: SectionProps<{
  releaseNotes: ReleaseNotesController;
  call: BridgeCall;
  updateRuns: UpdateRunsController;
}>): ReactElement {
  return (
    <Rows>
      <SettingsSection title={t('about.section.version')}>
        <ReleaseSettings releaseNotes={releaseNotes} t={t} />
        <SettingsRow
          title={t('build.row.title')}
          description={<span data-build-id>{buildLabel(clientBuild())}</span>}
        />
      </SettingsSection>
      <PluginsSettings
        call={call}
        updateRuns={updateRuns}
        title={t('about.section.plugins')}
        t={t}
      />
    </Rows>
  );
}

export function registerModelSettingsSections(
  settingsCtx: ClientContext,
  {
    t,
    prefs,
    actions,
    call,
    store,
  }: {
    t: SectionProps<object>['t'];
    prefs: BotModePrefs;
    actions: BridgeActions;
    call: BridgeCall;
    store: ClientStore;
  },
): void {
  settingsCtx.slots.inject('botharness.settings.section', () =>
    settingsCtx.slots.register(
      {
        name: 'botharness.settings.section',
        id: BOT_SETTINGS_SECTIONS.modelProviders,
        order: 9,
        label: () => t('botSettings.section.modelProviders'),
        locale: LOCALE_NS,
        inject: () => ({ call }),
      },
      ModelProvidersSettings,
    ),
  );
  settingsCtx.slots.inject('botharness.settings.section', () =>
    settingsCtx.slots.register(
      {
        name: 'botharness.settings.section',
        id: BOT_SETTINGS_SECTIONS.models,
        order: 10,
        label: () => t('botSettings.section.models'),
        locale: LOCALE_NS,
        inject: () => ({ ...botModePrefsFace(prefs), actions, call }),
      },
      ModelsSection,
    ),
  );
  settingsCtx.slots.inject('botharness.settings.section', () =>
    settingsCtx.slots.register(
      {
        name: 'botharness.settings.section',
        id: BOT_SETTINGS_SECTIONS.modelPresets,
        order: 8,
        label: () => t('botSettings.section.modelPresets'),
        locale: LOCALE_NS,
        inject: () => ({ call, actions }),
      },
      ModelPresetsSettings,
    ),
  );
  settingsCtx.slots.inject('botharness.settings.section', () =>
    settingsCtx.slots.register(
      {
        name: 'botharness.settings.section',
        id: BOT_SETTINGS_SECTIONS.autoApproval,
        order: 15,
        label: () => t('botSettings.section.autoApproval'),
        locale: LOCALE_NS,
        inject: () => ({ actions, call, store }),
      },
      AutoApprovalSection,
    ),
  );
}
