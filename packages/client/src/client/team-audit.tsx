import { Button } from './ds/button.js';
import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { BridgeCall } from './bridge.js';
import { FormDialog } from './ds/form-dialog.js';
import { Note } from './ds/note.js';
import { SettingsRow, SettingsSection } from './ds/settings-row.js';
import { color, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import type { TeamMember } from './team-bridge.js';
import { teamErrorText } from './team-settings.js';
import {
  auditActionKey,
  loadAuditLog,
  loadPrivateObjects,
  verifyAudit,
  type AuditRecord,
  type PrivateObject,
} from './team-audit-bridge.js';
import { PrivateOpenDialog, privateTime } from './team-private-open.js';

const styles = stylex.create({
  group: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x2,
    minWidth: 0,
  },
  title: {
    margin: 0,
    color: color.muted,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
    fontWeight: text.strong,
  },
});

export function auditLabel(t: BotHarnessTranslate, row: AuditRecord): string {
  if (row.kind === 'host-setting') {
    if (row.memberEnginesAllowed !== undefined)
      return t(
        row.memberEnginesAllowed ? 'team.audit.memberEnginesOn' : 'team.audit.memberEnginesOff',
        { viewer: row.viewerName },
      );
    return t('team.audit.hostSetting', { viewer: row.viewerName, object: row.objectName });
  }
  return row.action === undefined
    ? t('team.audit.entry', {
        viewer: row.viewerName,
        object: row.objectName,
        kind: t(`team.audit.kind.${row.kind}`),
      })
    : t(`team.audit.action.${auditActionKey(row.action)}`, {
        viewer: row.viewerName,
        object: row.objectName,
      });
}

export function AuditLogSection({
  call,
  t,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
}): ReactElement {
  const [rows, setRows] = useState<readonly AuditRecord[]>();
  const [next, setNext] = useState<string>();
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [verified, setVerified] = useState<'intact' | 'broken' | 'failed'>();
  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    loadAuditLog(call, undefined, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setRows(page.records);
        setNext(page.next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [call]);
  return (
    <SettingsSection>
      <div ref={mount}>
        <SettingsRow
          title={t('team.audit.integrity')}
          description={t(
            verified === undefined
              ? 'team.audit.integrityHint'
              : verified === 'failed'
                ? 'team.audit.verifyFailed'
                : `team.audit.${verified}`,
          )}
          data={{ 'data-team-row': 'audit-verify' }}
          control={
            <Button
              variant="outline"
              onClick={() =>
                void verifyAudit(call).then(
                  (ok) => setVerified(ok ? 'intact' : 'broken'),
                  () => setVerified('failed'),
                )
              }
            >
              {t('team.audit.verify')}
            </Button>
          }
        />
        {failed ? <Note tone="danger">{t('team.audit.loadFailed')}</Note> : null}
        {rows !== undefined && rows.length === 0 ? <Note>{t('team.audit.empty')}</Note> : null}
        <div role="list" aria-label={t('team.audit.title')}>
          {(rows ?? []).map((row) => {
            const label = auditLabel(t, row);
            return (
              <div role="listitem" key={row.auditId} data-audit-record={row.auditId}>
                <SettingsRow
                  title={label}
                  description={
                    row.reason === undefined
                      ? privateTime(row.at)
                      : t('team.audit.entryReason', {
                          at: privateTime(row.at),
                          reason: row.reason,
                        })
                  }
                />
              </div>
            );
          })}
        </div>
        {next === undefined ? null : (
          <div>
            <Button
              variant="outline"
              disabled={loadingMore}
              onClick={() => {
                setLoadingMore(true);
                setFailed(false);
                loadAuditLog(call, next)
                  .then((page) => {
                    setRows((current) => [...(current ?? []), ...page.records]);
                    setNext(page.next);
                  })
                  .catch(() => setFailed(true))
                  .finally(() => setLoadingMore(false));
              }}
            >
              {t('team.audit.more')}
            </Button>
          </div>
        )}
      </div>
    </SettingsSection>
  );
}

export function PrivateContentSection({
  call,
  t,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
}): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <SettingsSection>
      <SettingsRow
        title={t('team.private.open')}
        description={t('team.private.listBody')}
        data={{ 'data-team-row': 'private-content' }}
        control={
          <Button variant="outline" onClick={() => setOpen(true)}>
            {t('team.private.view')}
          </Button>
        }
      />
      {open ? <PrivateContentDialog call={call} t={t} onClose={() => setOpen(false)} /> : null}
    </SettingsSection>
  );
}

export function PrivateContentEntry({
  call,
  t,
  member,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  member: TeamMember;
}): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <div {...stylex.props(styles.group)} data-private-entry={member.username}>
      <p {...stylex.props(styles.title)}>{t('team.private.title')}</p>
      <div>
        <Button variant="outline" onClick={() => setOpen(true)}>
          {t('team.private.open')}
        </Button>
      </div>
      {open ? (
        <PrivateContentDialog call={call} t={t} member={member} onClose={() => setOpen(false)} />
      ) : null}
    </div>
  );
}

function PrivateContentDialog({
  call,
  t,
  member,
  onClose,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  member?: TeamMember;
  onClose(): void;
}): ReactElement {
  const humanId = member?.humanId;
  const [objects, setObjects] = useState<readonly PrivateObject[]>();
  const [opening, setOpening] = useState<PrivateObject>();
  const [error, setError] = useState<string>();
  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    loadPrivateObjects(call, humanId, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setObjects(next);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(teamErrorText(t, failure));
      });
    return () => controller.abort();
  }, [call, humanId]);
  const errorNote = error === undefined ? undefined : <Note tone="danger">{error}</Note>;
  if (opening !== undefined)
    return (
      <PrivateOpenDialog
        call={call}
        t={t}
        target={opening}
        owners={member?.displayName ?? opening.ownerNames.join(', ')}
        onCancel={() => setOpening(undefined)}
        onClose={onClose}
      />
    );
  return (
    <FormDialog
      title={
        member === undefined
          ? t('team.private.title')
          : t('team.private.listTitle', { name: member.displayName })
      }
      description={t('team.private.listBody')}
      size="medium"
      scroll
      labels={{ close: t('common.close'), cancel: t('common.close') }}
      submitLabel=""
      showCancel={false}
      error={errorNote}
      onCancel={onClose}
      onClose={onClose}
    >
      <div ref={mount}>
        {objects === undefined && error === undefined ? (
          <Note>{t('team.private.loading')}</Note>
        ) : null}
        {objects !== undefined && objects.length === 0 ? (
          <Note>{t('team.private.none')}</Note>
        ) : null}
        <div role="list">
          {(objects ?? []).map((object) => (
            <div
              role="listitem"
              key={`${object.kind}:${object.objectId}`}
              data-private-object={object.objectId}
            >
              <SettingsRow
                title={object.name}
                description={
                  member === undefined && object.ownerNames.length > 0
                    ? t('team.private.kindOwners', {
                        kind: t(`team.private.kind.${object.kind}`),
                        owners: object.ownerNames.join(', '),
                      })
                    : t(`team.private.kind.${object.kind}`)
                }
                control={
                  <Button
                    variant="outline"
                    aria-label={t('team.private.viewNamed', {
                      name: object.name,
                    })}
                    onClick={() => setOpening(object)}
                  >
                    {t('team.private.view')}
                  </Button>
                }
              />
            </div>
          ))}
        </div>
      </div>
    </FormDialog>
  );
}
