import * as stylex from '@stylexjs/stylex';
import { useState, type ReactElement, type Ref } from 'react';
import type { ConnectorRequestOrigin, ConnectorSender } from '@botharness/host-protocol/wire';

import {
  connectorRequestAccess,
  connectorRequestBotName,
  connectorRequestLogo,
  connectorRequestText,
  connectorRequestView,
  type ConnectorRequestChoice,
  type ConnectorRequestView,
} from '@botharness/host-client/shared/connector-request';
import { MaskedEmail } from './account-quota.js';
import { ActionButton, ActionGroup } from './ds/action-button.js';
import { BrandLogo } from './ds/brand-logo.js';
import { hooked } from './ds/hooked.js';
import { requestCardStyles as styles, RequestOutcome } from './ds/request-card.js';
import { Tag, type TagTone } from './ds/tag.js';
import { space } from './ds/tobs.stylex.js';
import { openSettingsSection } from './environment-settings-source.js';
import type { ConnectorActions } from './features/connectors/bridge.js';
import { ConnectorLogo } from './features/connectors/logos.js';
import { IsolatedCopy } from './isolated-copy.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import type { ToolApprovalRequestCard } from './store.js';

const LOGO = 40;

const local = stylex.create({
  head: { display: 'flex', alignItems: 'center', gap: space.x4, minWidth: 0 },
  who: { display: 'grid', gap: space.x1, minWidth: 0 },
  title: { margin: 0 },
  account: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.x3,
    rowGap: space.x1,
    overflowWrap: 'anywhere',
  },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space.x2, minWidth: 0 },
  source: { display: 'grid', gap: space.x2 },
  wrap: { minWidth: 0, overflowWrap: 'anywhere' },
  reason: { display: 'grid', gap: space.x1, margin: 0 },
  quote: { margin: 0, unicodeBidi: 'isolate' },
});

const senderTone: Record<Exclude<ConnectorSender['kind'], 'owner'>, TagTone> = {
  member: 'outline',
  outside: 'warning',
  bot: 'outline',
  several: 'warning',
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
    <div
      role="group"
      aria-label={t('connectors.request.origin')}
      {...hooked('bh-connector-source', styles.well, local.source)}
    >
      <span {...hooked('bh-connector-request-origin', styles.caption, local.wrap)}>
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
        <span {...hooked('bh-connector-sender', styles.caption, local.line, local.wrap)}>
          {t(`approval.connector.sender.${sender.kind === 'several' ? 'from' : 'latest'}`)}
          {sender.kind === 'owner' ? (
            <span>{t('approval.connector.sender.owner')}</span>
          ) : (
            <Tag tone={senderTone[sender.kind]}>
              {t(`approval.connector.sender.${sender.kind}`)}
            </Tag>
          )}
          {sender.kind !== 'member' ? null : (
            <>
              {sender.username === undefined ? null : <span>@{sender.username}</span>}
              {sender.name === undefined ? null : (
                <bdi {...stylex.props(local.wrap)}>{sender.name}</bdi>
              )}
            </>
          )}
        </span>
      )}
      <span {...hooked('bh-connector-caveat', styles.caption)}>
        {t('approval.connector.caveat')}
      </span>
    </div>
  );
}

function ConnectorAccount({
  account,
  t,
}: {
  account: Account | undefined;
  t: BotHarnessTranslate;
}): ReactElement | null {
  if (account?.label === '') return null;
  return (
    <span {...hooked('bh-connector-request-account', styles.caption, local.account)}>
      {account === undefined ? (
        t('connectors.request.noAccount')
      ) : (
        <>
          <bdi>{account.label}</bdi>
          {account.identity === undefined ? null : account.identity.includes('@') ? (
            <MaskedEmail email={account.identity} t={t} />
          ) : (
            <bdi>{account.identity}</bdi>
          )}
          <span>
            {t(
              account.holder === 'bot' ? 'approval.connector.botOwn' : 'approval.connector.shared',
            )}
          </span>
        </>
      )}
    </span>
  );
}

export function ConnectorRequestSubject({
  request,
  source,
  bot: botName,
  live,
  actions,
  onReady,
  t,
}: {
  request: ConnectorRequestView;
  source: Pick<ToolApprovalRequestCard, 'connectorRequest' | 'connectorRequestOrigin'>;
  bot: string | undefined;
  live: boolean;
  actions: Pick<ConnectorActions, 'connectors' | 'connectorLogos'>;
  onReady: (ready: boolean) => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const [found, setFound] = useState<
    (Account & { provider: string; access?: 'read' | 'write' | undefined }) | undefined
  >();
  const bot = connectorRequestBotName(botName);
  const access = connectorRequestAccess(request, found);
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
                  provider: only.provider,
                  access: only.access,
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
  const logo = connectorRequestLogo(source);
  const name =
    request.name === '' ? t('approval.category.connector') : connectorRequestText(request.name);
  return (
    <div ref={watch} {...hooked('bh-request-summary', styles.group)} data-connector-request="">
      <div {...stylex.props(local.head)}>
        {logo === undefined ? (
          <BrandLogo src={undefined} size={LOGO} />
        ) : (
          <ConnectorLogo service={logo} size={LOGO} logos={actions.connectorLogos} />
        )}
        <div {...stylex.props(local.who)}>
          <h4 {...hooked('bh-tool-approval-sentence', styles.prompt, local.title)}>
            {bot === undefined ? (
              <IsolatedCopy
                copy={(slot) => t('approval.connector.use', { name: slot })}
                values={[name]}
              />
            ) : (
              <IsolatedCopy
                copy={(slot, app) => t('connectors.request.use', { bot: slot, name: app })}
                values={[bot, name]}
              />
            )}
          </h4>
          <ConnectorAccount account={account} t={t} />
        </div>
      </div>
      <div {...hooked('bh-connector-access', styles.caption, local.line)}>
        <span>{t('connectors.request.access')}</span>
        <Tag tone={access === 'read' ? 'neutral' : 'warning'}>
          {access === undefined
            ? t('connectors.request.signIn')
            : t(`approval.connector.${access}`)}
        </Tag>
        <span {...stylex.props(local.wrap)}>
          {access === undefined
            ? request.account === undefined
              ? t('connectors.request.signInDetail', {
                  access: t(`approval.connector.${request.access}`),
                })
              : t('connectors.request.signInKnown')
            : t(`connectors.request.${access}`)}
        </span>
      </div>
      {request.reason === '' ? null : (
        <figure {...stylex.props(local.reason)}>
          <figcaption {...stylex.props(styles.caption)}>
            {bot === undefined ? (
              t('connectors.request.reasonUnnamed')
            ) : (
              <IsolatedCopy
                copy={(slot) => t('connectors.request.reason', { bot: slot })}
                values={[bot]}
              />
            )}
          </figcaption>
          <blockquote {...hooked('bh-connector-request-reason', styles.preview, local.quote)}>
            {connectorRequestText(request.reason)}
          </blockquote>
        </figure>
      )}
      <ConnectorRequestSource origin={source.connectorRequestOrigin} t={t} />
    </div>
  );
}

export function ConnectorRequestOutcome({
  settled,
  choice,
  t,
}: {
  settled: 'denied' | 'allowed' | 'remembered' | 'expired' | 'stopped';
  choice: ConnectorRequestChoice | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <RequestOutcome outcome={settled}>
      {t(
        settled === 'denied'
          ? 'approval.connector.declined'
          : settled === 'expired' || settled === 'stopped'
            ? `approval.outcome.${settled}`
            : choice === 'persistent'
              ? 'approval.connector.turnedOn'
              : choice === 'once'
                ? 'approval.connector.allowedOnce'
                : 'approval.connector.allowed',
      )}
    </RequestOutcome>
  );
}

export function ConnectorRequestActions({
  groupRef,
  ready,
  size,
  disabled,
  pending,
  decide,
  t,
}: {
  groupRef: Ref<HTMLDivElement>;
  ready: boolean;
  size: 'sm' | 'md';
  disabled: boolean;
  pending: ConnectorRequestChoice | undefined;
  decide(choice: ConnectorRequestChoice): void;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <ActionGroup groupRef={groupRef} className="bh-tool-approval-actions" stack>
      {ready ? (
        <>
          <ActionButton
            pill
            tone="primary"
            size={size}
            disabled={disabled}
            busy={pending === 'persistent'}
            onClick={() => decide('persistent')}
          >
            {t('approval.connector.turnOn')}
          </ActionButton>
          <ActionButton
            pill
            size={size}
            disabled={disabled}
            busy={pending === 'once'}
            onClick={() => decide('once')}
          >
            {t('approval.connector.once')}
          </ActionButton>
        </>
      ) : (
        <ActionButton
          pill
          tone="primary"
          icon="settings"
          size={size}
          disabled={disabled}
          onClick={() => openSettingsSection('connectors')}
        >
          {t('approval.connector.openSettings')}
        </ActionButton>
      )}
      <ActionButton
        pill
        size={size}
        tone="danger"
        disabled={disabled}
        busy={pending === 'deny'}
        onClick={() => decide('deny')}
      >
        {t('approval.connector.no')}
      </ActionButton>
    </ActionGroup>
  );
}
