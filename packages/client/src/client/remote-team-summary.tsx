import type { ReactElement } from 'react';

import type { BridgeCall } from './bridge.js';
import { Note } from './ds/note.js';
import { ReadFailure } from './ds/read-failure.js';
import { SettingsRow, SettingsRows, SettingsSection } from './ds/settings-row.js';
import type { BotHarnessTranslate } from './locale.js';
import { refreshTeamMode, useTeamModeRead } from './team-state.js';

export function RemoteTeamSummary({
  call,
  t,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
}): ReactElement {
  const { value: view, failed } = useTeamModeRead(call);
  if (view === undefined)
    return failed ? (
      <ReadFailure retryLabel={t('engine.reload')} onRetry={() => void refreshTeamMode(call)}>
        {t('team.error.load')}
      </ReadFailure>
    ) : (
      <SettingsRows>{null}</SettingsRows>
    );
  return (
    <SettingsRows>
      {view.viewer.kind === 'member' ? (
        <SettingsSection title={t('team.account.title')}>
          <SettingsRow title={view.viewer.displayName} description={t('team.account.memberOf')} />
          {view.enabled ? <Note>{t('team.private.memberNotice')}</Note> : null}
        </SettingsSection>
      ) : (
        <SettingsSection>
          <SettingsRow
            title={t('team.mode.title')}
            description={t(view.enabled ? 'team.mode.on' : 'team.workbench.membersOff')}
            data={{ 'data-team-row': 'mode' }}
          />
          <SettingsRow
            title={t('team.ownerPassword.title')}
            description={t(
              view.ownerPasswordSet ? 'team.ownerPassword.set' : 'team.ownerPassword.unset',
            )}
            data={{ 'data-team-row': 'owner-password' }}
          />
        </SettingsSection>
      )}
    </SettingsRows>
  );
}
