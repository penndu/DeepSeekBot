import { useState, type ReactElement } from 'react';

import type { HostExternalRole } from '@botharness/host-protocol/external-roles';
import { Button } from '../ds/button.js';
import { ConfirmDialog, DangerTextButton, FormDialog } from '../ds/form-dialog.js';
import { Icon } from '../ds/icon.js';
import { Note } from '../ds/note.js';
import { Select } from '../ds/select.js';
import { SettingsRow, SettingsSection } from '../ds/settings-row.js';
import type { BotHarnessTranslate } from '../locale.js';
import type { BotEntry } from './external-roles-section.js';
import {
  appOnlyText,
  otherBotsInScope,
  requesterName,
  rolesForBot,
  type PendingPairingRequest,
} from './pairing-request-model.js';

export interface DialogFailure {
  readonly text: string;
  readonly stale: boolean;
}

function FailureNote({
  t,
  failure,
  busy,
  onRefresh,
}: {
  t: BotHarnessTranslate;
  failure: DialogFailure;
  busy: boolean;
  onRefresh(): void;
}): ReactElement {
  return (
    <>
      {failure.text}{' '}
      {failure.stale ? (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          data-pairing-request-refresh=""
          onClick={onRefresh}
        >
          {t('team.requests.refresh')}
        </Button>
      ) : null}
    </>
  );
}

export function ApproveRequestDialog({
  t,
  request,
  roles,
  bots,
  botName,
  busy,
  failure,
  onRefresh,
  onOpenRoles,
  onCancel,
  onApprove,
  onReject,
}: {
  t: BotHarnessTranslate;
  request: PendingPairingRequest;
  roles: readonly HostExternalRole[];
  bots: readonly BotEntry[];
  botName(slug: string): string;
  busy: boolean;
  failure: DialogFailure | undefined;
  onRefresh(): void;
  onOpenRoles(): void;
  onCancel(): void;
  onApprove(role: HostExternalRole): void;
  onReject?: (() => void) | undefined;
}): ReactElement {
  const [roleId, setRoleId] = useState('');
  const eligible = rolesForBot(roles, request.botSlug);
  const role = eligible.find((item) => item.id === roleId);
  const others = role === undefined ? [] : otherBotsInScope(role, bots, request);
  const bot = botName(request.botSlug);
  return (
    <FormDialog
      title={t('team.requests.approveTitle', { name: requesterName(request) })}
      description={t('team.requests.wants', { bot })}
      size="medium"
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      submitLabel={t('team.requests.approve')}
      submitDisabled={role === undefined || failure?.stale === true}
      submitData={{ 'data-pairing-request-approve-submit': '' }}
      busy={busy}
      secondary={
        onReject === undefined ? undefined : (
          <DangerTextButton disabled={busy} onClick={onReject}>
            {t('team.requests.reject')}
          </DangerTextButton>
        )
      }
      error={
        failure === undefined ? undefined : (
          <FailureNote t={t} failure={failure} busy={busy} onRefresh={onRefresh} />
        )
      }
      onCancel={onCancel}
      onSubmit={() => {
        if (role !== undefined) onApprove(role);
      }}
    >
      {eligible.length === 0 ? (
        <Note>
          {t('team.requests.noRoles', { bot })}
          <Button
            size="sm"
            variant="outline"
            data-pairing-request-open-roles=""
            onClick={onOpenRoles}
          >
            {t('team.requests.openRoles')}
          </Button>
        </Note>
      ) : (
        <>
          <SettingsSection>
            <SettingsRow
              title={t('team.requests.role')}
              data={{ 'data-pairing-request-role': roleId }}
              control={
                <Select<string>
                  label={t('team.requests.role')}
                  value={roleId}
                  disabled={busy}
                  autoFocus
                  options={[
                    ...(role === undefined
                      ? [{ value: '', label: t('team.requests.selectRole') }]
                      : []),
                    ...eligible.map((item) => ({ value: item.id, label: item.name })),
                  ]}
                  onChange={setRoleId}
                />
              }
            />
          </SettingsSection>
          <SettingsSection
            title={t('team.requests.reach')}
            description={
              role === undefined || !request.crossApp ? undefined : t('team.requests.reach.hint')
            }
          >
            {!request.crossApp ? (
              <SettingsRow
                icon={<Icon name="messages-square" />}
                title={appOnlyText(t, request)}
                data={{ 'data-pairing-request-app-only': '' }}
              />
            ) : role === undefined ? (
              <SettingsRow title={t('team.requests.reach.pick')} />
            ) : others.length === 0 ? (
              <SettingsRow
                title={t('team.requests.reach.only', { bot })}
                data={{ 'data-pairing-request-reach': '' }}
              />
            ) : (
              others.map((other) => (
                <SettingsRow
                  key={other.slug}
                  icon={<Icon name="bot" />}
                  title={other.name}
                  data={{ 'data-pairing-request-reach': other.slug }}
                />
              ))
            )}
            {request.crossApp && role?.botScope.kind === 'all' ? (
              <SettingsRow
                icon={<Icon name="plus" />}
                title={t('team.requests.reach.all')}
                data={{ 'data-pairing-request-reach-all': '' }}
              />
            ) : null}
          </SettingsSection>
        </>
      )}
    </FormDialog>
  );
}

export function RejectRequestDialog({
  t,
  request,
  botName,
  busy,
  failure,
  onRefresh,
  onCancel,
  onReject,
}: {
  t: BotHarnessTranslate;
  request: PendingPairingRequest;
  botName(slug: string): string;
  busy: boolean;
  failure: DialogFailure | undefined;
  onRefresh(): void;
  onCancel(): void;
  onReject(): void;
}): ReactElement {
  return (
    <ConfirmDialog
      title={t('team.requests.rejectTitle', { name: requesterName(request) })}
      description={t('team.requests.rejectBody', { bot: botName(request.botSlug) })}
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      confirmLabel={t('team.requests.reject')}
      busy={busy}
      confirmDisabled={failure?.stale === true}
      error={
        failure === undefined ? undefined : (
          <FailureNote t={t} failure={failure} busy={busy} onRefresh={onRefresh} />
        )
      }
      onCancel={onCancel}
      onConfirm={onReject}
    />
  );
}

export function ApprovedSummary({
  t,
  bot,
  request,
  others,
}: {
  t: BotHarnessTranslate;
  bot: string;
  request: PendingPairingRequest;
  others: readonly BotEntry[];
}): ReactElement {
  return (
    <>
      <Note tone="success">{t('team.requests.approvedBody', { bot })}</Note>
      <SettingsSection
        title={t('team.requests.approvedOthers')}
        description={others.length === 0 ? undefined : t('team.requests.reach.hint')}
      >
        {!request.crossApp ? (
          <SettingsRow
            icon={<Icon name="messages-square" />}
            title={appOnlyText(t, request)}
            data={{ 'data-pairing-request-app-only': '' }}
          />
        ) : others.length === 0 ? (
          <SettingsRow title={t('team.requests.approvedNone')} />
        ) : (
          others.map((other) => (
            <SettingsRow
              key={other.slug}
              icon={<Icon name="bot" />}
              title={other.name}
              data={{ 'data-pairing-request-approved-bot': other.slug }}
            />
          ))
        )}
      </SettingsSection>
    </>
  );
}
