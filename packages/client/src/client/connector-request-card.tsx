import * as stylex from '@stylexjs/stylex';
import { useState, type ReactElement } from 'react';
import {
  connectorOriginShared,
  connectorSenderMixed,
} from '@botharness/host-protocol/connector-request-origin';
import type { ConnectorRequestOrigin, ConnectorSender } from '@botharness/host-protocol/wire';

import {
  connectorRequestView,
  type ConnectorRequestView,
} from '@botharness/host-client/shared/connector-request';
import { MaskedEmail } from './account-quota.js';
import { hooked } from './ds/hooked.js';
import { requestCardStyles as styles } from './ds/request-card.js';
import { Tag, type TagTone } from './ds/tag.js';
import { space } from './ds/tobs.stylex.js';
import type { ConnectorActions } from './features/connectors/bridge.js';
import { ConnectorLogo } from './features/connectors/logos.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import type { ToolApprovalRequestCard } from './store.js';

const local = stylex.create({
  title: { display: 'flex', alignItems: 'center', gap: space.x2, minWidth: 0 },
  origin: { overflowWrap: 'anywhere' },
  sender: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x2,
    overflowWrap: 'anywhere',
  },
  senderName: { minWidth: 0 },
  account: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
  },
  who: { display: 'grid', gap: space.x1, minWidth: 0 },
  tags: { display: 'flex', flexWrap: 'wrap', gap: space.x1 },
});

const senderTone: Record<ConnectorSender['kind'], TagTone> = {
  owner: 'info',
  member: 'neutral',
  outside: 'warning',
  bot: 'neutral',
  several: 'warning',
  mixed: 'warning',
  unknown: 'warning',
};

type Account = NonNullable<ConnectorRequestView['account']>;

export function connectorRequestOf(
  request: Pick<ToolApprovalRequestCard, 'toolName' | 'input' | 'connectorRequest'>,
): ConnectorRequestView | undefined {
  return connectorRequestView(request);
}

function ConnectorRequestSource({
  origin = { kind: 'unknown' },
  t,
}: {
  origin: ConnectorRequestOrigin | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const { sender } = origin;
  return (
    <>
      <span {...hooked('bh-connector-request-origin', styles.caption, local.origin)}>
        {t('approval.connector.origin.from', {
          detail: t(`approval.connector.origin.${origin.kind}`),
        })}
        {!('name' in origin) ? null : (
          <>
            {' · '}
            <bdi>{origin.name}</bdi>
          </>
        )}
      </span>
      {sender === undefined ? null : (
        <span {...hooked('bh-connector-sender', styles.caption, local.sender)}>
          {t(`approval.connector.sender.${connectorSenderMixed(sender) ? 'from' : 'latest'}`)}
          <Tag tone={senderTone[sender.kind]}>{t(`approval.connector.sender.${sender.kind}`)}</Tag>
          {sender.kind !== 'member' ? null : (
            <>
              {sender.username === undefined ? null : <span>@{sender.username}</span>}
              {sender.name === undefined ? null : (
                <bdi {...stylex.props(local.senderName)}>{sender.name}</bdi>
              )}
            </>
          )}
        </span>
      )}
      {!connectorOriginShared(origin) ? null : (
        <span {...hooked('bh-connector-others', styles.caption)}>
          {t('approval.connector.others')}
        </span>
      )}
    </>
  );
}

export function ConnectorRequestSubject({
  request,
  origin,
  live,
  actions,
  onReady,
  t,
}: {
  request: ConnectorRequestView;
  origin?: ConnectorRequestOrigin | undefined;
  live: boolean;
  actions: Pick<ConnectorActions, 'connectors' | 'connectorLogos'>;
  onReady: (ready: boolean) => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const [found, setFound] = useState<Account | undefined>();
  const account = request.account ?? found;
  const watch = useMountedResource<HTMLDivElement>(() => {
    if (request.account !== undefined || !live || actions.connectors === undefined) return;
    let active = true;
    const check = () => {
      actions.connectors?.().then(
        (view) => {
          if (!active) return;
          const matches = view.accounts.filter(
            (entry) => entry.service === request.service && entry.status === 'active',
          );
          const only = matches.length === 1 ? matches[0]! : undefined;
          setFound(
            only === undefined
              ? undefined
              : {
                  accountId: only.accountId,
                  label: only.label,
                  ...(only.identity === undefined ? {} : { identity: only.identity }),
                  holder: 'shared',
                },
          );
          onReady(only !== undefined);
        },
        () => undefined,
      );
    };
    check();
    window.addEventListener('focus', check);
    return () => {
      active = false;
      window.removeEventListener('focus', check);
    };
  }, [actions, live, request.account, request.service]);
  const name = request.name === '' ? t('approval.category.connector') : request.name;
  return (
    <div ref={watch} {...hooked('bh-request-summary', styles.group)} data-connector-request="">
      <span {...hooked('bh-tool-approval-sentence', styles.prompt, local.title)}>
        {request.service === '' ? null : (
          <ConnectorLogo service={request.service} size={20} logos={actions.connectorLogos} />
        )}
        {t(account === undefined ? 'approval.connector.connect' : 'approval.connector.use', {
          name,
        })}
      </span>
      <ConnectorRequestSource origin={origin} t={t} />
      {account === undefined || account.label === '' ? null : (
        <div {...hooked('bh-connector-request-account', styles.well, local.account)}>
          <span {...stylex.props(local.who)}>
            <span {...stylex.props(styles.preview)}>{account.label}</span>
            {account.identity === undefined ? null : (
              <span {...stylex.props(styles.caption)}>
                {account.identity.includes('@') ? (
                  <MaskedEmail email={account.identity} t={t} />
                ) : (
                  account.identity
                )}
              </span>
            )}
          </span>
          <span {...stylex.props(local.tags)}>
            <Tag tone={request.access === 'write' ? 'warning' : 'neutral'}>
              {t(
                request.access === 'write' ? 'approval.connector.write' : 'approval.connector.read',
              )}
            </Tag>
            <Tag tone="quiet">
              {t(
                account.holder === 'bot'
                  ? 'approval.connector.botOwn'
                  : 'approval.connector.shared',
              )}
            </Tag>
          </span>
        </div>
      )}
      {request.reason === '' ? null : (
        <span {...hooked('bh-connector-request-reason', styles.caption)}>{request.reason}</span>
      )}
    </div>
  );
}
