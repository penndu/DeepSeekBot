import { observeHostResource } from './messaging-defaults-live.js';
import * as stylex from '@stylexjs/stylex';
import { hooked } from './ds/hooked.js';
import { RequestCard, RequestHeading, requestCardStyles as styles } from './ds/request-card.js';
import { Input } from './ds/input.js';
import { ActionButton, ActionGroup } from './ds/action-button.js';
import { MethodRefused } from '@botharness/host-client/client';
import { isConnectRoute } from '@botharness/host-protocol/route';
import { BridgeCallError } from './bridge.js';
import { useMessageHost } from './message-host.js';
import { useId, useRef, useState, type ReactElement } from 'react';
import { useMountedResource } from './mounted-resource.js';

import type { BridgeActions } from './actions.js';
import type { BotHarnessTranslate } from './locale.js';
import { store, type ChannelMessage } from './store.js';
import type {
  PrivateInputStatus,
  PrivateSubmissionRefusal,
} from '../../../core/src/credentials/contracts.js';
import { PrivateAccountControls } from './private-account-controls.js';
import { MessagingHelp } from './messaging-help.js';

const PRIVATE_SUBMISSION_REFUSALS: readonly string[] = [
  'not-owner',
  'not-pending',
  'busy',
  'invalid-fields',
  'store-unavailable',
  'expired',
  'version-changed',
  'save-failed',
  'not-committed',
] satisfies readonly PrivateSubmissionRefusal[];

type PrivateCardMount = {
  node: HTMLFormElement;
  requestId: string;
  active: boolean;
  terminal: PrivateInputStatus | undefined;
};

export function PrivateInputCard({
  message,
  actions,
  channelId: sourceChannelId,
  t,
}: {
  message: ChannelMessage;
  actions: Pick<
    BridgeActions,
    | 'privateInputStatus'
    | 'privateInputSubmit'
    | 'privateInputCancel'
    | 'privateAccountStatus'
    | 'privateInputReplace'
    | 'privateAccountRevoke'
  >;
  channelId?: string | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const host = useMessageHost();
  const request = message.privateInputRequest!;
  const channelId =
    sourceChannelId ?? 'dm-' + (message.author.kind === 'bot' ? message.author.slug : '');
  const id = useId();
  const mounted = useRef<PrivateCardMount>();
  const submitting = useRef(false);
  const [status, setStatus] = useState<PrivateInputStatus | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [routeRefused, setRouteRefused] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const connectBlocked =
    (host !== undefined &&
      (host.client.secretInputAllowed?.() === false ||
        (host.client.secretInputAllowed === undefined &&
          isConnectRoute(host.client.resource('/').uri)))) ||
    routeRefused;
  const [retry, setRetry] = useState(0);
  const mount = useMountedResource<HTMLFormElement>(
    (node) => {
      const replacing = mounted.current?.requestId !== message.id;
      const lease: PrivateCardMount = {
        node,
        requestId: message.id,
        active: true,
        terminal: undefined,
      };
      mounted.current = lease;
      submitting.current = false;
      setStatus('loading');
      setBusy(false);
      if (replacing) {
        setError(false);
        setRefusal(undefined);
      }
      let failedStatusRead = false;
      const stop = observeHostResource(
        'private-inputs',
        async () => {
          if (lease.terminal !== undefined) return;
          try {
            const current = await actions.privateInputStatus?.(channelId, message.id);
            if (!lease.active || lease.terminal !== undefined || current === undefined) return;
            setStatus(current);
            if (failedStatusRead || current !== 'pending') setError(false);
            failedStatusRead = false;
            if (current !== 'pending') {
              lease.terminal = current;
              stop();
              node.reset();
            }
          } catch {
            if (lease.active && lease.terminal === undefined) {
              failedStatusRead = true;
              setError(true);
            }
          }
        },
        host?.client,
      );
      return () => {
        lease.active = false;
        stop();
        node.reset();
      };
    },
    [actions, channelId, host?.client, message.id, retry],
  );
  const disabled = status !== 'pending' || busy || actions.privateInputSubmit === undefined;
  const refusalShown = refusal !== undefined && status !== 'configured';
  const details = [
    request.replacesMessageId === undefined ? undefined : t('privateInput.replacementNote'),
    request.expiresAt === undefined
      ? undefined
      : t('privateInput.expiresAt', {
          time: new Date(request.expiresAt).toLocaleString(),
        }),
    t('privateInput.note'),
    status === 'configured' ? t('privateInput.configured') : undefined,
  ]
    .filter((text) => text !== undefined)
    .join('\n\n');
  const settle = async (cancel: boolean): Promise<void> => {
    if (
      disabled ||
      (!cancel && connectBlocked) ||
      submitting.current ||
      mounted.current?.active !== true ||
      (host === undefined
        ? store.getSnapshot().conversation.channel?.id !== channelId
        : !host.current(channelId))
    )
      return;
    const lease = mounted.current;
    submitting.current = true;
    setBusy(true);
    setError(false);
    setRefusal(undefined);
    const values: Record<string, string> = {};
    try {
      if (cancel) await actions.privateInputCancel?.(channelId, message.id);
      else {
        const data = new FormData(lease.node);
        for (const field of request.fields) values[field.id] = String(data.get(field.id) ?? '');
        lease.node.reset();
        await actions.privateInputSubmit!(channelId, message.id, values);
      }
      const current = (await actions.privateInputStatus?.(channelId, message.id)) ?? 'expired';
      if (lease.active) {
        if (current !== 'pending') lease.terminal = current;
        setStatus(current);
      }
    } catch (failure) {
      if (
        (failure instanceof BridgeCallError || failure instanceof MethodRefused) &&
        failure.code === 'secret-route-refused'
      )
        setRouteRefused(true);
      if (
        lease.active &&
        failure instanceof BridgeCallError &&
        failure.code === 'private-input-not-accepted'
      ) {
        const reason = (failure.details as { reason?: unknown } | undefined)?.reason;
        setRefusal(
          typeof reason === 'string' && /^[a-z-]{1,40}$/.test(reason) ? reason : 'unknown',
        );
      }
      if (lease.active && lease.terminal === undefined) {
        setError(true);
        setRetry((value) => value + 1);
      }
    } finally {
      for (const key of Object.keys(values)) delete values[key];
      if (lease.active) {
        lease.node.reset();
        submitting.current = false;
        setBusy(false);
      }
    }
  };
  return (
    <RequestCard
      as="form"
      cardRef={mount}
      hook="bh-private-input-card"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        void settle(false);
      }}
    >
      <RequestHeading
        info={<MessagingHelp title={t('privateInput.title')} text={details} t={t} />}
        tone={status === 'pending' ? 'warning' : 'neutral'}
        pending={
          status === 'pending' || status === 'configured'
            ? t(status === 'pending' ? 'privateInput.pending' : 'privateInput.received')
            : undefined
        }
      >
        {t('privateInput.title')}
      </RequestHeading>
      <div {...hooked('bh-question-prompt', styles.prompt)}>{request.purpose}</div>
      <div {...stylex.props(styles.caption)}>
        {t('privateInput.account')}: {request.account}
      </div>
      {connectBlocked ? (
        <div role="status" {...stylex.props(styles.caption)}>
          {t('privateInput.connectRefused')}
        </div>
      ) : null}
      {status === 'pending' && !connectBlocked ? (
        request.fields.map((field) => (
          <div {...hooked('bh-question-item', styles.group)} key={field.id}>
            <label {...stylex.props(styles.caption)} htmlFor={id + field.id}>
              {field.label}
              {field.required ? ' *' : ''}
            </label>
            <Input
              id={id + field.id}
              name={field.id}
              type="password"
              required={field.required}
              maxLength={16384}
              autoComplete="new-password"
              disabled={disabled || connectBlocked}
            />
          </div>
        ))
      ) : status === 'configured' || (status === 'pending' && connectBlocked) ? null : (
        <div role="status" {...stylex.props(styles.caption)}>
          {status === 'loading'
            ? t('approval.loading')
            : status === 'cancelled'
              ? t('question.cancelled')
              : t('privateInput.expired')}
        </div>
      )}
      {status === 'pending' ? (
        <ActionGroup className="bh-private-input-actions" stack>
          <ActionButton
            pill
            type="submit"
            tone="primary"
            busy={busy}
            disabled={disabled || connectBlocked}
          >
            {t('privateInput.submit')}
          </ActionButton>
          <ActionButton pill type="button" disabled={disabled} onClick={() => void settle(true)}>
            {t('privateInput.cancel')}
          </ActionButton>
        </ActionGroup>
      ) : null}
      {refusalShown ? (
        <div {...stylex.props(styles.caption, styles.error)} role="alert">
          {t('privateInput.refused', {
            reason: refusal,
            detail: PRIVATE_SUBMISSION_REFUSALS.includes(refusal)
              ? t(`privateInput.refused.${refusal as PrivateSubmissionRefusal}`)
              : t('privateInput.refused.unknown'),
          })}
        </div>
      ) : null}
      {error && !routeRefused && !refusalShown ? (
        <div {...stylex.props(styles.caption, styles.error)} role="alert">
          {t('privateInput.error')}{' '}
          <ActionButton
            icon="refresh"
            type="button"
            tone="primary"
            size="sm"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('question.retry')}
          </ActionButton>
        </div>
      ) : null}
      {status === 'configured' && actions.privateAccountStatus !== undefined ? (
        <PrivateAccountControls
          channelId={channelId}
          messageId={message.id}
          actions={actions}
          t={t}
        />
      ) : null}
    </RequestCard>
  );
}
