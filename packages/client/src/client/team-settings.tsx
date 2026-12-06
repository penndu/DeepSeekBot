import { Button } from './ds/button.js';
import { useRef, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';
import { MemberInvitationPanel } from './team-invitation.js';

import { BridgeCallError, type BridgeCall } from './bridge.js';
import { ConnectionDiagnostics } from './connection-diagnostics.js';
import { FieldStack, TextField } from './ds/field.js';
import { FormDialog } from './ds/form-dialog.js';
import { Note } from './ds/note.js';
import { IsolationNotes, isolationTexts } from './member-engine-policy.js';
import { SettingsRow, SettingsRows, SettingsSection } from './ds/settings-row.js';
import { ink, layer, space, style } from './ds/tobs.stylex.js';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import { OwnerPasswordDialog } from './owner-password-dialog.js';
import {
  TEAM_ENTRY_PATH,
  loadTeamMode,
  setOwnerPassword,
  signOutMember,
  teamRefusal,
  validUsername,
  type CreatedMember,
  type TeamModeView,
  type TeamRefusal,
} from './team-bridge.js';
import { MemberPasswordDialog } from './team-password-dialog.js';
import { DeviceList } from './team-roles.js';
import { loadMemberDevices, type MemberDevice } from './team-roles-bridge.js';
import { setTeamModeSnapshot } from './team-state.js';
import { font } from './ds/tobs.stylex.js';

const styles = stylex.create({
  secret: {
    display: 'flex',
    alignItems: 'center',
    gap: space.x2,
    padding: space.x4,
    borderRadius: style.radiusContainer,
    backgroundColor: layer.well,
  },
  secretValue: {
    flex: 1,
    minWidth: 0,
    fontFamily: font.familyMono,
    fontSize: style.textUiSize,
    lineHeight: style.textUiLine,
    color: ink.primary,
    overflowWrap: 'anywhere',
    userSelect: 'all',
  },
  facts: {
    margin: 0,
    display: 'grid',
    gridTemplateColumns: 'auto 1fr',
    columnGap: space.x4,
    rowGap: space.x1,
    fontSize: style.textUiSize,
    lineHeight: style.textUiLine,
  },
  factLabel: { color: ink.secondary },
  factValue: { margin: 0, color: ink.primary, overflowWrap: 'anywhere' },
});

export interface TeamSectionProps {
  call: BridgeCall;
  t: BotHarnessTranslate;
  openTeamWorkbench?: (() => void) | undefined;
}

const REFUSAL_COPY: Record<TeamRefusal, BotHarnessKey> = {
  'stale-role': 'team.error.staleRole',
  'owner-password-required': 'team.error.ownerPasswordRequired',
  'password-weak': 'team.error.passwordWeak',
  'password-reused': 'team.error.passwordReused',
  'password-change-required': 'team.error.passwordChangeRequired',
  'credentials-invalid': 'team.error.credentialsInvalid',
  'team-mode-off': 'team.error.teamModeOff',
  'username-invalid': 'team.error.usernameInvalid',
  'username-taken': 'team.error.usernameTaken',
  'channel-not-public': 'team.error.channelNotPublic',
  'channel-not-found': 'team.error.channelNotFound',
  'permission-required': 'team.error.permissionRequired',
  'role-name-invalid': 'team.error.roleNameInvalid',
  'role-name-taken': 'team.error.roleNameTaken',
  'role-builtin': 'team.error.roleBuiltin',
  'owner-protected': 'team.error.ownerProtected',
  'member-not-found': 'team.error.memberNotFound',
  'device-not-found': 'team.error.deviceNotFound',
  'member-suspended': 'team.error.memberSuspended',
  'permission-not-grantable': 'team.error.permissionNotGrantable',
  'permission-conflict': 'team.error.permissionConflict',
  'owner-transfer-target-unverified': 'team.error.ownerTransferUnverified',
  'transfer-target-invalid': 'team.error.transferTargetInvalid',
  'member-transfer-failed': 'team.error.memberTransferFailed',
  'transfer-required': 'team.error.transferRequired',
  'member-active': 'team.error.memberActive',
  'purge-token-invalid': 'team.error.purgeTokenInvalid',
  'role-not-found': 'team.error.roleNotFound',
  'channel-post-restricted': 'team.error.channelPostRestricted',
  'channel-mention-restricted': 'team.error.channelMentionRestricted',
  'stale-channel-policy': 'team.error.staleChannelPolicy',
  'space-name-taken': 'team.error.spaceNameTaken',
  'space-not-empty': 'team.error.spaceNotEmpty',
  'space-not-found': 'team.error.spaceNotFound',
  'grant-foreign-space': 'team.error.grantForeignSpace',
  'grant-protected-path': 'team.error.grantProtectedPath',
  'grant-outside-audience': 'team.error.grantOutsideAudience',
  'private-folder-owner-required': 'privateFolders.refused',
  'private-folder-approval-required': 'privateFolders.refused',
  'role-in-use': 'team.error.roleInUse',
  'model-not-allowed': 'team.error.modelNotAllowed',
  'engine-member-unisolated': 'engine.memberBlocked',
  'bot-principal-inactive': 'team.error.botPrincipalInactive',
  'bot-principal-required': 'team.error.botPrincipalRequired',
  'bot-principal-channel-denied': 'team.error.botPrincipalChannelDenied',
  'bot-channel-join-disabled': 'team.error.botChannelJoinDisabled',
  'bot-channel-access-denied': 'team.error.botChannelAccessDenied',
  'bot-dm-read-only': 'team.error.botDmReadOnly',
  'bot-not-editable': 'team.error.botNotEditable',
  'bot-not-found': 'team.error.botNotFound',
  'channel-member-removed': 'channelRemove.refused.channel-member-removed',
  'bot-proactive-denied': 'team.error.botProactiveDenied',
  'bot-private-target-denied': 'team.error.botPrivateTargetDenied',
  'bot-audience-denied': 'team.error.botAudienceDenied',
  'bot-session-private': 'team.error.botSessionPrivate',
  'object-not-found': 'team.error.objectNotFound',
  'own-content': 'team.error.ownContent',
  'private-views-full': 'team.error.privateViewsFull',
  'audit-integrity-failed': 'team.error.auditIntegrityFailed',
};

export function teamErrorText(t: BotHarnessTranslate, error: unknown): string {
  const code = teamRefusal(error);
  return t(code === undefined ? 'team.error.generic' : REFUSAL_COPY[code]);
}

type Dialog = { kind: 'owner-password' } | { kind: 'own-password' } | { kind: 'my-devices' };

export function TeamSection({ call, t, openTeamWorkbench }: TeamSectionProps): ReactElement {
  const [view, setView] = useState<TeamModeView>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<string>();
  const [dialog, setDialog] = useState<Dialog>();
  const request = useRef(0);
  const passwordSaved = useRef(false);
  const publish = (next: TeamModeView): void => {
    setView(next);
    setTeamModeSnapshot(call, next);
  };

  const refresh = async (signal?: AbortSignal): Promise<void> => {
    const version = ++request.current;
    try {
      const next = await loadTeamMode(call, signal);
      if (signal?.aborted === true || version !== request.current) return;
      publish(next);
      setLoadFailed(false);
    } catch {
      if (signal?.aborted !== true && version === request.current) setLoadFailed(true);
    }
  };

  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [call]);

  if (view === undefined)
    return (
      <SettingsRows rootRef={mount}>
        {loadFailed ? <Note tone="danger">{t('team.error.load')}</Note> : null}
      </SettingsRows>
    );

  const workbench =
    openTeamWorkbench === undefined ? undefined : (
      <Button variant="outline" data-team-open-workbench="" onClick={openTeamWorkbench}>
        {t('team.mode.openWorkbench')}
      </Button>
    );

  if (view.viewer.kind === 'member')
    return (
      <SettingsRows rootRef={mount}>
        <SettingsSection title={t('team.account.title')}>
          <SettingsRow title={view.viewer.displayName} description={t('team.account.memberOf')} />
          <IsolationNotes view={view} t={t} />
          {view.enabled ? <Note>{t('team.private.memberNotice')}</Note> : null}
          {view.enabled && workbench !== undefined ? (
            <SettingsRow
              title={t('team.mode.title')}
              data={{ 'data-team-row': 'mode' }}
              control={workbench}
            />
          ) : null}
          <SettingsRow
            title={t('team.account.password')}
            control={
              <Button variant="outline" onClick={() => setDialog({ kind: 'own-password' })}>
                {t('team.account.changePassword')}
              </Button>
            }
          />
          <SettingsRow
            title={t('team.account.signOut')}
            control={
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  setRowError(undefined);
                  signOutMember()
                    .then(() => window.location.assign(TEAM_ENTRY_PATH))
                    .catch(() => {
                      setRowError(t('team.error.generic'));
                      setBusy(false);
                    });
                }}
              >
                {t('team.account.signOutAction')}
              </Button>
            }
          />
          <SettingsRow
            title={t('team.devices.mine')}
            control={
              <Button variant="outline" onClick={() => setDialog({ kind: 'my-devices' })}>
                {t('team.devices.manage')}
              </Button>
            }
          />
          {rowError === undefined ? null : <Note tone="danger">{rowError}</Note>}
        </SettingsSection>
        {dialog?.kind === 'my-devices' ? (
          <MyDevicesDialog
            call={call}
            t={t}
            humanId={view.viewer.humanId}
            onClose={() => setDialog(undefined)}
          />
        ) : null}
        {dialog?.kind === 'own-password' ? (
          <MemberPasswordDialog
            call={call}
            t={t}
            forced={false}
            onCancel={() => setDialog(undefined)}
            onChanged={() => {
              setDialog(undefined);
              void refresh();
            }}
          />
        ) : null}
      </SettingsRows>
    );

  return (
    <SettingsRows rootRef={mount}>
      <SettingsSection>
        <SettingsRow
          title={t('team.mode.title')}
          description={t(view.enabled ? 'team.mode.on' : 'team.workbench.membersOff')}
          data={{ 'data-team-row': 'mode' }}
          control={workbench}
        />
        {view.enabled ? <IsolationNotes view={view} t={t} /> : null}
        <SettingsRow
          title={t('team.ownerPassword.title')}
          description={t(
            view.ownerPasswordSet ? 'team.ownerPassword.set' : 'team.ownerPassword.unset',
          )}
          data={{ 'data-team-row': 'owner-password' }}
          control={
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setDialog({ kind: 'owner-password' })}
            >
              {t(view.ownerPasswordSet ? 'team.ownerPassword.change' : 'team.ownerPassword.setup')}
            </Button>
          }
        />
        {rowError === undefined ? null : <Note tone="danger">{rowError}</Note>}
      </SettingsSection>

      {dialog?.kind === 'owner-password' ? (
        <TeamOwnerPasswordDialog
          t={t}
          hasPassword={view.ownerPasswordSet}
          thenEnable={false}
          onCancel={() => {
            passwordSaved.current = false;
            setDialog(undefined);
          }}
          onSubmit={async (password, current, signOutOthers) => {
            if (!passwordSaved.current) {
              publish(await setOwnerPassword(call, password, current, signOutOthers));
              passwordSaved.current = true;
            }
            passwordSaved.current = false;
            setDialog(undefined);
            await refresh();
          }}
        />
      ) : null}
    </SettingsRows>
  );
}

export function TeamOwnerPasswordDialog({
  t,
  hasPassword,
  thenEnable,
  onCancel,
  onSubmit,
}: {
  t: BotHarnessTranslate;
  hasPassword: boolean;
  thenEnable: boolean;
  onCancel(): void;
  onSubmit(
    password: string,
    current: string | undefined,
    signOutOthers: boolean | undefined,
  ): Promise<void>;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; code?: string }>();
  const [diagnosing, setDiagnosing] = useState(false);
  if (diagnosing && failure?.code !== undefined)
    return (
      <ConnectionDiagnostics
        failure={{
          code: 'team-owner-password',
          summary: t('team.password.possibleCause', { code: failure.code }),
          observation: `Saving the Team mode Owner password (${hasPassword ? 'change' : 'first setup'}) failed with Host code "${failure.code}".`,
        }}
        onClose={() => setDiagnosing(false)}
        t={t}
      />
    );
  return (
    <OwnerPasswordDialog
      kind="team"
      t={t}
      hasPassword={hasPassword}
      thenEnable={thenEnable}
      busy={busy}
      error={failure?.message}
      onDiagnose={failure?.code === undefined ? undefined : () => setDiagnosing(true)}
      onCancel={onCancel}
      onSubmit={(password, current, signOutOthers) => {
        setBusy(true);
        setFailure(undefined);
        onSubmit(password, current, signOutOthers)
          .catch((error: unknown) => setFailure(ownerPasswordFailure(t, error)))
          .finally(() => setBusy(false));
      }}
    />
  );
}

function ownerPasswordFailure(
  t: BotHarnessTranslate,
  error: unknown,
): { message: string; code?: string } {
  if (teamRefusal(error) !== undefined) return { message: teamErrorText(t, error) };
  if (error instanceof BridgeCallError && error.code === 'invalid-input')
    return { message: t('team.password.invalidInput') };
  return {
    message: t('team.password.saveFailed'),
    code:
      error instanceof BridgeCallError && /^[a-z0-9-]{1,64}$/u.test(error.code)
        ? error.code
        : 'unknown',
  };
}

export function AddMemberDialog({
  t,
  onCancel,
  onCreate,
}: {
  t: BotHarnessTranslate;
  onCancel(): void;
  onCreate(input: { username: string; displayName: string }): Promise<void>;
}): ReactElement {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const normalized = username.trim().toLowerCase();
  const invalid = normalized.length > 0 && !validUsername(normalized);
  const ready = validUsername(normalized) && displayName.trim().length > 0;
  return (
    <FormDialog
      title={t('team.members.addTitle')}
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      submitLabel={t('team.members.create')}
      submitDisabled={!ready}
      busy={busy}
      error={error === undefined ? undefined : <Note tone="danger">{error}</Note>}
      onCancel={onCancel}
      onSubmit={() => {
        setBusy(true);
        setError(undefined);
        onCreate({
          username: normalized,
          displayName: displayName.trim(),
        }).catch((failure: unknown) => {
          setError(teamErrorText(t, failure));
          setBusy(false);
        });
      }}
    >
      <FieldStack>
        <TextField
          label={t('team.members.displayName')}
          value={displayName}
          onChange={setDisplayName}
          autoComplete="off"
          initialFocus
        />
        <TextField
          label={t('team.members.username')}
          value={username}
          onChange={setUsername}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          hint={t('team.members.usernameRule')}
          error={invalid ? t('team.error.usernameInvalid') : undefined}
        />
      </FieldStack>
    </FormDialog>
  );
}

export function InitialPasswordDialog({
  call,
  t,
  created,
  urls,
  view,
  onDone,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  created: CreatedMember;
  urls: readonly string[];
  view: Pick<TeamModeView, 'isolation' | 'memberEnginePolicy'>;
  onDone(): void;
}): ReactElement {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    void navigator.clipboard
      .writeText(created.initialPassword)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };
  return (
    <FormDialog
      title={t('team.members.createdTitle', {
        name: created.member.displayName,
      })}
      description={t('team.members.createdHint')}
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      submitLabel={t('team.done')}
      showCancel={false}
      onCancel={onDone}
      onSubmit={onDone}
    >
      <dl {...stylex.props(styles.facts)}>
        <dt {...stylex.props(styles.factLabel)}>{t('team.members.username')}</dt>
        <dd {...stylex.props(styles.factValue)}>{created.member.username}</dd>
        {urls[0] === undefined ? null : (
          <>
            <dt {...stylex.props(styles.factLabel)}>{t('team.access.address')}</dt>
            <dd {...stylex.props(styles.factValue)}>{urls[0]}</dd>
          </>
        )}
      </dl>
      <div {...stylex.props(styles.secret)} data-team-initial-password="">
        <span {...stylex.props(styles.secretValue)} aria-label={t('team.members.initialPassword')}>
          {created.initialPassword}
        </span>
        <Button variant="outline" type="button" onClick={copy}>
          {t(copied ? 'team.members.copied' : 'team.members.copy')}
        </Button>
      </div>
      <Note tone="warning">{t('team.members.shownOnce')}</Note>
      <MemberInvitationPanel
        call={call}
        t={t}
        humanId={created.member.humanId}
        username={created.member.username}
        password={created.initialPassword}
        urls={urls}
      />
      {view.isolation === 'trial' || view.memberEnginePolicy?.blocked !== true ? (
        <Note>{isolationTexts(view, t)[0]}</Note>
      ) : null}
    </FormDialog>
  );
}

function MyDevicesDialog({
  call,
  t,
  humanId,
  onClose,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  humanId: string;
  onClose(): void;
}): ReactElement {
  const [devices, setDevices] = useState<readonly MemberDevice[]>();
  const [failed, setFailed] = useState(false);
  const load = (signal?: AbortSignal): void => {
    loadMemberDevices(call, humanId, signal)
      .then(setDevices)
      .catch(() => {
        if (signal?.aborted !== true) setFailed(true);
      });
  };
  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [call, humanId]);
  return (
    <FormDialog
      title={t('team.devices.mine')}
      size="medium"
      labels={{ close: t('common.close'), cancel: t('common.close') }}
      submitLabel=""
      showCancel={false}
      onCancel={onClose}
      onClose={onClose}
    >
      <div ref={mount}>
        {failed ? (
          <Note tone="danger">{t('team.error.generic')}</Note>
        ) : (
          <DeviceList
            call={call}
            t={t}
            humanId={humanId}
            devices={devices}
            self
            onRevoked={() => load()}
          />
        )}
      </div>
    </FormDialog>
  );
}
