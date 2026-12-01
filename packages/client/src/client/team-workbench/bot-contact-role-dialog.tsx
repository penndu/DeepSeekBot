import { useId, useState, type ReactElement } from 'react';

import type { HostExternalRole } from '@botharness/host-protocol/external-roles';
import { Button } from '../ds/button.js';
import { FormDialog } from '../ds/form-dialog.js';
import { Note } from '../ds/note.js';
import { SegmentedControl } from '../ds/segmented.js';
import { Select } from '../ds/select.js';
import { SettingsRow, SettingsSection } from '../ds/settings-row.js';
import type { BotHarnessTranslate } from '../locale.js';
import {
  EXCEPTION_CAPABILITIES,
  EXCEPTION_CHOICES,
  EXCEPTION_LABEL,
  changedChoices,
  exceptionChoices,
  sameChoices,
  type ContactPairing,
  type ExceptionChoices,
} from './bot-contacts-model.js';
import type { DialogFailure } from './pairing-request-dialogs.js';

export interface RoleDraft {
  readonly pairingId: string;
  readonly roleId?: string | undefined;
  readonly choices: Partial<ExceptionChoices>;
}

export interface RoleChange {
  readonly pairing: ContactPairing;
  readonly role: HostExternalRole | undefined;
  readonly choices: ExceptionChoices | undefined;
  readonly draft: RoleDraft;
}

export function ContactRoleDialog({
  t,
  name,
  bot,
  pairings,
  roles,
  draft,
  busy,
  failure,
  onRefresh,
  onCancel,
  onSave,
}: {
  t: BotHarnessTranslate;
  name: string;
  bot: string;
  pairings: readonly ContactPairing[];
  roles: readonly HostExternalRole[];
  draft?: RoleDraft | undefined;
  busy: boolean;
  failure: DialogFailure | undefined;
  onRefresh(draft: RoleDraft | undefined): void;
  onCancel(): void;
  onSave(change: RoleChange): void;
}): ReactElement {
  const id = useId();
  const [pairingId, setPairingId] = useState(draft?.pairingId ?? pairings[0]?.id ?? '');
  const pairing = pairings.find((item) => item.id === pairingId) ?? pairings[0];
  const kept = draft !== undefined && draft.pairingId === pairing?.id ? draft : undefined;
  const [roleId, setRoleId] = useState(
    roles.some((item) => item.id === kept?.roleId) ? (kept?.roleId ?? '') : (pairing?.roleId ?? ''),
  );
  const [choices, setChoices] = useState<ExceptionChoices | undefined>(
    pairing === undefined ? undefined : { ...exceptionChoices(pairing), ...kept?.choices },
  );
  const initial = pairing === undefined ? undefined : exceptionChoices(pairing);
  const role = roles.find((item) => item.id === roleId);
  const roleChanged = role !== undefined && role.id !== pairing?.roleId;
  const choicesChanged =
    choices !== undefined && initial !== undefined && !sameChoices(choices, initial);
  const unsaved: RoleDraft | undefined =
    pairing === undefined
      ? undefined
      : {
          pairingId: pairing.id,
          roleId: roleChanged ? role.id : undefined,
          choices:
            choices === undefined || initial === undefined ? {} : changedChoices(initial, choices),
        };
  const pick = (next: string): void => {
    const target = pairings.find((item) => item.id === next);
    setPairingId(next);
    setRoleId(target?.roleId ?? '');
    setChoices(target === undefined ? undefined : exceptionChoices(target));
  };
  return (
    <FormDialog
      title={t('team.botContacts.roleTitle', { name, bot })}
      description={t('team.botContacts.roleBody', { bot })}
      size="medium"
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      submitLabel={t('team.botContacts.save')}
      submitDisabled={
        pairing === undefined || (!roleChanged && !choicesChanged) || failure?.stale === true
      }
      submitData={{ 'data-bot-contact-role-submit': '' }}
      busy={busy}
      error={
        failure === undefined ? undefined : (
          <>
            {failure.text}{' '}
            {failure.stale ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                data-bot-contact-role-refresh=""
                onClick={() => onRefresh(unsaved)}
              >
                {t('team.requests.refresh')}
              </Button>
            ) : null}
          </>
        )
      }
      onCancel={onCancel}
      onSubmit={() => {
        if (pairing === undefined || unsaved === undefined) return;
        onSave({
          pairing,
          role: roleChanged ? role : undefined,
          choices: choicesChanged ? choices : undefined,
          draft: unsaved,
        });
      }}
    >
      <SettingsSection>
        {pairings.length > 1 ? (
          <SettingsRow
            title={t('team.botContacts.app')}
            control={
              <Select<string>
                label={t('team.botContacts.app')}
                value={pairing?.id ?? ''}
                disabled={busy}
                options={pairings.map((item) => ({ value: item.id, label: item.accountName }))}
                onChange={pick}
              />
            }
          />
        ) : (
          <SettingsRow title={t('team.botContacts.app')} description={pairing?.accountName} />
        )}
        <SettingsRow
          title={t('team.botContacts.role')}
          data={{ 'data-bot-contact-role': roleId }}
          control={
            roles.length === 0 ? undefined : (
              <Select<string>
                label={t('team.botContacts.role')}
                value={roleId}
                disabled={busy}
                autoFocus
                options={[
                  ...(roles.some((item) => item.id === roleId)
                    ? []
                    : [{ value: roleId, label: t('team.botContacts.noRole') }]),
                  ...roles.map((item) => ({ value: item.id, label: item.name })),
                ]}
                onChange={setRoleId}
              />
            )
          }
        />
      </SettingsSection>
      {roles.length === 0 ? <Note>{t('team.botContacts.noRoles', { bot })}</Note> : null}
      {choices === undefined ? null : (
        <SettingsSection
          title={t('team.botContacts.exceptions')}
          description={t('team.botContacts.exceptions.hint')}
        >
          {EXCEPTION_CAPABILITIES.map((capability) => (
            <SettingsRow
              key={capability}
              title={t(EXCEPTION_LABEL[capability])}
              data={{ 'data-bot-contact-exception': capability }}
              control={
                <SegmentedControl
                  id={`${id}-${capability}`}
                  label={t(EXCEPTION_LABEL[capability])}
                  value={choices[capability]}
                  disabled={busy}
                  options={EXCEPTION_CHOICES.map((choice) => ({
                    value: choice,
                    label: t(`team.botContacts.choice.${choice}`),
                  }))}
                  onChange={(next) => setChoices({ ...choices, [capability]: next })}
                />
              }
            />
          ))}
        </SettingsSection>
      )}
    </FormDialog>
  );
}
