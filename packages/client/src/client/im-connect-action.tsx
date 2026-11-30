import { readMessagingApps } from '@botharness/host-client/messaging';
import {
  imConnectAccount,
  reconnectImConnectAccount,
} from '@botharness/host-client/im-connect-account';
import type {
  WireImConnectAccount,
  WireImConnectAccountResult,
} from '@botharness/host-protocol/wire';
import { Fragment, useRef, useState, type ReactElement } from 'react';
import type { BridgeActions } from './actions.js';
import { openExternalBindingSettings } from './bot-settings-open.js';
import { externalPlatformLabel } from './bridge-source-label.js';
import { CreateAppForm } from './create-app-form.js';
import { ActionButton, ActionGroup } from './ds/action-button.js';
import { Note } from './ds/note.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMessageHost } from './message-host.js';
import { useMountedResource } from './mounted-resource.js';
import { NativeImSetupDialog } from './native-im-setup-dialog.js';
import type { AppSetupDescriptor, NativeImSetupPlatform } from './provider-app-setup.js';

export function imConnectPlatform(tool: string, input: string) {
  if (tool !== 'im_connect') return undefined;
  try {
    const args: unknown = JSON.parse(input);
    if (typeof args !== 'object' || args === null || !('platform' in args)) return undefined;
    switch (args.platform) {
      case 'qq':
      case 'weixin':
      case 'feishu':
      case 'discord':
      case 'slack':
        return args.platform;
    }
  } catch {
    return undefined;
  }
}

export function ImConnectAction({
  actions,
  botSlug,
  channelId,
  messageId,
  platform,
  size,
  disabled,
  approve,
  accepted,
  t,
}: {
  actions: Pick<
    BridgeActions,
    | 'appSetup'
    | 'imConnectAccount'
    | 'reconnectImConnectAccount'
    | 'messagingApps'
    | 'messagingIdentity'
    | 'requestHost'
    | 'toolApprovalStatus'
  >;
  botSlug: string;
  channelId: string;
  messageId: string;
  platform: NonNullable<ReturnType<typeof imConnectPlatform>>;
  size: 'sm' | 'md';
  disabled: boolean;
  approve(): void;
  accepted(): void;
  t: BotHarnessTranslate;
}): ReactElement {
  const messageHost = useMessageHost();
  const { appSetup } = actions;
  const scope = `im-connect:${messageId}`;
  const [descriptor, setDescriptor] = useState<AppSetupDescriptor>();
  const [native, setNative] = useState<NativeImSetupPlatform>();
  const [busy, setBusy] = useState(false);
  const [guided, setGuided] = useState(false);
  const [failure, setFailure] = useState(false);
  const [unbound, setUnbound] = useState(false);
  const [accounts, setAccounts] =
    useState<Extract<WireImConnectAccountResult, { kind: 'accounts' }>>();
  const [moving, setMoving] =
    useState<Extract<WireImConnectAccount, { state: 'bound-elsewhere' }>>();
  const [retryAuthorization, setRetryAuthorization] = useState(false);
  const [accountError, setAccountError] = useState<
    'appSetup.reconnectFailed' | 'appSetup.accountChanged'
  >();
  const working = useRef(false);
  const mount = useMountedResource<HTMLDivElement>(
    () => () => {
      if (appSetup?.current(scope)) {
        void appSetup.cancel(scope).then(
          () => appSetup.forget(scope),
          () => appSetup.forget(scope),
        );
      }
    },
    [appSetup, scope],
  );
  const dedicated = messageHost?.hostId === undefined;
  const title = t('appSetup.connectPlatform', { platform: externalPlatformLabel(platform, t) });
  const requirePending = async () => {
    if ((await actions.toolApprovalStatus(channelId, messageId)) !== 'pending')
      throw new Error('setup-request-expired');
  };
  const loadApps = () => {
    const host = messageHost?.client ?? actions.requestHost?.();
    return host
      ? readMessagingApps(host)
      : (actions.messagingApps?.() ?? Promise.reject(new Error('setup-host-unavailable')));
  };
  const host = messageHost?.client ?? actions.requestHost?.();
  const request = (selection?: { id: string; confirmMove?: true }) =>
    host
      ? imConnectAccount(host, channelId, messageId, selection)
      : actions.imConnectAccount?.(channelId, messageId, selection);
  const run = async (work: () => Promise<void>, onError: () => void) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setFailure(false);
    setUnbound(false);
    setAccountError(undefined);
    try {
      await requirePending();
      await work();
    } catch {
      onError();
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  const authorize = async () => {
    const { setups } = await loadApps();
    const setup = setups.find((entry) => entry.platform === platform);
    if (dedicated && appSetup) {
      if (setup) {
        setDescriptor(setup);
        return;
      }
      if (platform === 'qq' || platform === 'discord' || platform === 'slack') {
        const state = await appSetup.native(platform, 'connection.status').catch(() => undefined);
        if (state !== undefined) {
          setNative(platform);
          return;
        }
      }
    }
    setAccounts(undefined);
    setGuided(true);
    if (dedicated)
      openExternalBindingSettings(
        document,
        () => {},
        () => setFailure(true),
      );
  };
  const useAccount = async (id: string, confirmMove?: true) => {
    const result = await request(confirmMove ? { id, confirmMove } : { id });
    if (result?.kind !== 'accepted') throw new Error('setup-request-expired');
    setRetryAuthorization(false);
    accepted();
  };
  const begin = () =>
    run(
      async () => {
        const result = await request();
        if (result?.kind === 'accounts') {
          setRetryAuthorization(false);
          const bound = result.choices.find((account) => account.state === 'bound-here');
          if (bound && result.choices.length === 1 && !result.reuseUnavailable)
            return useAccount(bound.id);
          if (result.choices.length > 0 || result.reuseUnavailable) {
            setAccounts(result);
            return;
          }
        }
        if (guided) setUnbound(true);
        else await authorize();
      },
      () => setFailure(true),
    );

  const reconnect = (id: string) =>
    run(
      async () => {
        const result = host
          ? await reconnectImConnectAccount(host, channelId, messageId, id)
          : await actions.reconnectImConnectAccount?.(channelId, messageId, id);
        if (!result) throw new Error('setup-host-unavailable');
        setAccounts(result);
        setRetryAuthorization(false);
      },
      () => {
        setRetryAuthorization(true);
        setAccountError('appSetup.reconnectFailed');
      },
    );
  const select = (id: string, confirmMove?: true) =>
    run(
      () => useAccount(id, confirmMove),
      () => {
        setMoving(undefined);
        setAccounts(undefined);
        setAccountError('appSetup.accountChanged');
      },
    );

  const hasConnectedChoices = accounts?.choices.some(
    (account) => account.state !== 'disconnected' && account.state !== 'reconnect-only',
  );
  return (
    <div ref={mount}>
      {moving ? (
        <ActionGroup stack>
          <Note>{t('appSetup.moveWarning', { account: moving.name, bot: moving.botName })}</Note>
          <ActionButton
            pill
            tone="danger"
            size={size}
            disabled={disabled || busy}
            onClick={() => void select(moving.id, true)}
          >
            {t('appSetup.confirmMove')}
          </ActionButton>
          <ActionButton
            pill
            size={size}
            disabled={disabled || busy}
            onClick={() => setMoving(undefined)}
          >
            {t('common.cancel')}
          </ActionButton>
        </ActionGroup>
      ) : accounts ? (
        <ActionGroup stack>
          {hasConnectedChoices ? <Note>{t('appSetup.existingAccountReplies')}</Note> : null}
          {accounts.choices.map((account) => (
            <Fragment key={account.id}>
              {account.state === 'bound-elsewhere' ||
              (account.state === 'disconnected' && account.botName) ? (
                <Note>{t('appSetup.boundTo', { bot: account.botName ?? '' })}</Note>
              ) : null}
              <ActionButton
                pill
                size={size}
                disabled={disabled || busy}
                onClick={() => {
                  if (account.state === 'bound-elsewhere') setMoving(account);
                  else if (account.state === 'disconnected' || account.state === 'reconnect-only')
                    void reconnect(account.id);
                  else void select(account.id);
                }}
              >
                {t(
                  account.state === 'reconnect-only'
                    ? 'appSetup.reconnectSavedAccount'
                    : account.state === 'disconnected'
                      ? 'appSetup.reconnectAccount'
                      : account.state === 'bound-elsewhere'
                        ? 'appSetup.moveAccount'
                        : 'appSetup.useAccount',
                  { account: account.name },
                )}
              </ActionButton>
            </Fragment>
          ))}
          {accounts.reuseUnavailable ? <Note>{t('appSetup.reuseUnavailable')}</Note> : null}
          {retryAuthorization ||
          accounts.reuseUnavailable ||
          accounts.choices.length === 0 ||
          hasConnectedChoices ? (
            <ActionButton
              pill
              size={size}
              disabled={disabled || busy}
              onClick={() => void run(authorize, () => setFailure(true))}
            >
              {t(retryAuthorization ? 'appSetup.reauthorize' : 'appSetup.connectNew')}
            </ActionButton>
          ) : null}
        </ActionGroup>
      ) : (
        <ActionButton
          pill
          tone="primary"
          size={size}
          disabled={disabled}
          busy={busy}
          onClick={() => void begin()}
        >
          {guided ? t('appSetup.checkConnection') : title}
        </ActionButton>
      )}
      {accountError ? <Note>{t(accountError)}</Note> : null}
      {guided ? <Note>{t(`appSetup.guided.${platform}`)}</Note> : null}
      {unbound ? <Note>{t('appSetup.bindInSettings')}</Note> : null}
      {failure && !descriptor ? <Note>{t('appSetup.connectionFailed')}</Note> : null}
      {native && appSetup && !disabled ? (
        <NativeImSetupDialog
          setup={appSetup}
          platform={native}
          title={title}
          t={t}
          requirePending={requirePending}
          onClose={() => setNative(undefined)}
          bind={async (accountRef) => {
            await requirePending();
            const { apps } = await loadApps();
            const candidates = apps.filter(
              (app) =>
                app.platform === platform &&
                app.providerId === `dsh-im/${platform}` &&
                app.connected &&
                app.unsupported === undefined &&
                app.boundBotSlug === undefined &&
                app.ref === accountRef,
            );
            const [app] = candidates;
            if (candidates.length !== 1 || !app) throw new Error('setup-account-unavailable');
            await actions.messagingIdentity(botSlug, {
              kind: 'bind',
              providerId: app.providerId,
              accountRef: app.ref,
              fingerprint: app.fingerprint,
            });
            setNative(undefined);
            approve();
          }}
        />
      ) : null}
      {descriptor && appSetup && !disabled ? (
        <CreateAppForm
          client={appSetup}
          botSlug={scope}
          descriptors={[descriptor]}
          t={t}
          title={title}
          labels={{ close: t('common.close'), cancel: t('common.cancel') }}
          error={failure ? t('appSetup.connectionFailed') : undefined}
          onCancel={() => setDescriptor(undefined)}
          onBack={() => setDescriptor(undefined)}
          onCreated={async () => {
            await requirePending();
            await actions.messagingIdentity(botSlug, appSetup.binding(scope));
            appSetup.forget(scope);
            setDescriptor(undefined);
            approve();
          }}
        />
      ) : null}
    </div>
  );
}
