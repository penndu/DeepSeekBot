import type { ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';
import { InfoTip } from '../../ds/info-tip.js';
import { hooked } from '../../ds/hooked.js';
import { RequestCard, RequestHeading, requestCardStyles } from '../../ds/request-card.js';
import { ActionButton, ActionGroup } from '../../ds/action-button.js';
import type { BotHarnessTranslate } from '../../locale.js';
import type { ChannelMessage } from '../../store.js';

type Settlement = 'done' | 'failed' | 'cancelled';

export function renderTakeoverCard({
  request,
  message,
  channelId,
  status,
  busy,
  error,
  unavailable,
  settle,
  open,
  t,
}: {
  request: NonNullable<ChannelMessage['takeoverRequest']>;
  message: ChannelMessage;
  channelId: string | undefined;
  status: 'pending' | NonNullable<ChannelMessage['takeoverResolution']>['outcome'];
  busy: Settlement | undefined;
  error: string | undefined;
  unavailable: boolean;
  settle(outcome: Settlement): void;
  open(): void;
  t: BotHarnessTranslate;
}): ReactElement {
  const pending = status === 'pending';
  const expiresAt = new Date(request.expiresAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <RequestCard
      hook="bh-takeover-card"
      data-takeover-status={status}
      data-takeover-target={request.target}
    >
      <RequestHeading
        info={
          <InfoTip
            label={t('takeover.details')}
            text={[
              t(`takeover.label.${request.target}`),
              t('takeover.expiresAt', { time: expiresAt }),
              t('takeover.note'),
            ].join('\n')}
          />
        }
        tone={pending ? 'warning' : 'neutral'}
        pending={t(pending ? 'takeover.pending' : `takeover.outcome.${status}`)}
      >
        {request.title}
      </RequestHeading>
      <div {...hooked('bh-question-prompt', requestCardStyles.prompt)}>{message.body}</div>
      {pending ? (
        <>
          <div {...stylex.props(requestCardStyles.caption)}>{t('takeover.passwordNote')}</div>
          <ActionGroup stack>
            <ActionButton pill tone="primary" onClick={open}>
              {t('takeover.open')}
            </ActionButton>
            <ActionButton
              pill
              busy={busy === 'done'}
              disabled={busy !== undefined || channelId === undefined}
              onClick={() => settle('done')}
            >
              {t('takeover.done')}
            </ActionButton>
            <ActionButton
              pill
              busy={busy === 'failed'}
              disabled={busy !== undefined || channelId === undefined}
              onClick={() => settle('failed')}
            >
              {t('takeover.failed')}
            </ActionButton>
            <ActionButton
              pill
              busy={busy === 'cancelled'}
              disabled={busy !== undefined || channelId === undefined}
              onClick={() => settle('cancelled')}
            >
              {t('takeover.cancel')}
            </ActionButton>
          </ActionGroup>
        </>
      ) : null}
      {unavailable && pending ? (
        <div role="status" {...stylex.props(requestCardStyles.caption)}>
          {t('takeover.unavailable')}
        </div>
      ) : null}
      {error === undefined ? null : (
        <div {...stylex.props(requestCardStyles.caption, requestCardStyles.error)} role="alert">
          {error}
        </div>
      )}
    </RequestCard>
  );
}
