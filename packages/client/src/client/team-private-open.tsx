import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { BridgeCall } from './bridge.js';
import { Button } from './ds/button.js';
import { TextField } from './ds/field.js';
import { FormDialog } from './ds/form-dialog.js';
import { Note } from './ds/note.js';
import { color, radius, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import {
  loadPrivatePage,
  openPrivateContent,
  PRIVATE_PAGE_SIZE,
  type PrivateMessage,
  type PrivateTarget,
  type PrivateView,
} from './team-audit-bridge.js';
import { teamErrorText } from './team-settings.js';

const styles = stylex.create({
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x2,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x1,
    paddingBlock: space.x2,
    paddingInline: space.x3,
    borderRadius: radius.md,
    backgroundColor: color.well,
    minWidth: 0,
  },
  meta: {
    color: color.muted,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
  },
  heading: {
    margin: 0,
    color: color.muted,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
    fontWeight: text.strong,
  },
  clamped: {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 6,
    overflow: 'hidden',
  },
  body: {
    color: color.fg,
    fontSize: text.bodySize,
    lineHeight: text.bodyLine,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
});

export function privateTime(at: string): string {
  const date = new Date(at);
  const language = typeof document === 'undefined' ? undefined : document.documentElement.lang;
  return Number.isNaN(date.getTime())
    ? at
    : date.toLocaleString(language || undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
}

interface Opened {
  readonly view: PrivateView;
  readonly messages: readonly PrivateMessage[];
  readonly more: boolean;
}

export function PrivateOpenDialog({
  call,
  t,
  target,
  owners,
  onCancel,
  onClose,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  target: PrivateTarget;
  owners?: string | undefined;
  onCancel(): void;
  onClose(): void;
}): ReactElement {
  const [opened, setOpened] = useState<Opened>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const errorNote = error === undefined ? undefined : <Note tone="danger">{error}</Note>;
  if (opened === undefined)
    return (
      <FormDialog
        title={t('team.private.confirmTitle', { name: target.name })}
        description={
          owners === undefined || owners === ''
            ? t('team.private.confirmOwnerNotified')
            : t('team.private.confirmBody', { name: owners })
        }
        labels={{ close: t('common.close'), cancel: t('common.cancel') }}
        submitLabel={t('team.private.view')}
        submitData={{ 'data-private-open-confirm': target.objectId }}
        busy={busy}
        error={errorNote}
        onCancel={onCancel}
        onClose={onClose}
        onSubmit={() => {
          setBusy(true);
          setError(undefined);
          openPrivateContent(call, target, reason)
            .then((view) =>
              setOpened({
                view,
                messages: view.messages,
                more: view.messages.length >= PRIVATE_PAGE_SIZE,
              }),
            )
            .catch((failure: unknown) => setError(teamErrorText(t, failure)))
            .finally(() => setBusy(false));
        }}
      >
        <Note tone="warning">{t('team.private.audited')}</Note>
        <TextField
          label={t('team.private.reason')}
          value={reason}
          onChange={setReason}
          maxLength={200}
          initialFocus
        />
      </FormDialog>
    );
  const { view, messages, more } = opened;
  const loadEarlier = (): void => {
    const oldest = messages.at(-1);
    if (oldest === undefined) return;
    setBusy(true);
    setError(undefined);
    loadPrivatePage(call, view.viewId, oldest.id)
      .then((older) =>
        setOpened({
          view,
          messages: [...messages, ...older],
          more: older.length >= PRIVATE_PAGE_SIZE,
        }),
      )
      .catch((failure: unknown) => setError(teamErrorText(t, failure)))
      .finally(() => setBusy(false));
  };
  return (
    <FormDialog
      title={target.name}
      size="medium"
      scroll
      labels={{ close: t('common.close'), cancel: t('common.close') }}
      submitLabel={t('team.done')}
      showCancel={false}
      onCancel={onClose}
      onClose={onClose}
      onSubmit={onClose}
    >
      <Note tone="warning">{t('team.private.recorded')}</Note>
      {errorNote}
      {view.description === undefined ? null : (
        <span {...stylex.props(styles.body)} data-private-description="">
          {view.description}
        </span>
      )}
      {view.memoryFiles.length === 0 ? null : (
        <>
          <p {...stylex.props(styles.heading)}>{t('team.private.memory')}</p>
          <ul {...stylex.props(styles.list)} data-private-memory={view.viewId}>
            {view.memoryFiles.map((file) => (
              <li key={file.path} {...stylex.props(styles.item)}>
                <span {...stylex.props(styles.meta)}>{file.path}</span>
                <span {...stylex.props(styles.body, styles.clamped)} title={file.body}>
                  {file.body}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {target.kind === 'bot' && view.memoryFiles.length > 0 ? (
        <p {...stylex.props(styles.heading)}>{t('team.private.messages')}</p>
      ) : null}
      {more ? (
        <div>
          <Button variant="outline" disabled={busy} onClick={loadEarlier}>
            {t('team.private.earlier')}
          </Button>
        </div>
      ) : null}
      {messages.length === 0 ? (
        <Note>{t('team.private.noMessages')}</Note>
      ) : (
        <ul {...stylex.props(styles.list)} data-private-view={view.viewId}>
          {[...messages].reverse().map((message) => (
            <li key={message.id} {...stylex.props(styles.item)}>
              <span {...stylex.props(styles.meta)}>
                {`${message.author} · ${privateTime(message.at)}`}
              </span>
              <span {...stylex.props(styles.body)}>{message.body}</span>
            </li>
          ))}
        </ul>
      )}
    </FormDialog>
  );
}
