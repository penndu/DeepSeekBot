import { readMessagingApps } from '@botharness/host-client/messaging';
import { useState, type ReactElement } from 'react';
import type { BridgeActions } from './actions.js';
import { openExternalBindingSettings } from './bot-settings-open.js';
import { externalPlatformLabel } from './bridge-source-label.js';
import { CreateAppForm } from './create-app-form.js';
import { ActionButton } from './ds/action-button.js';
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
  t,
}: {
  actions: Pick<
    BridgeActions,
    'appSetup' | 'messagingApps' | 'messagingIdentity' | 'requestHost' | 'toolApprovalStatus'
  >;
  botSlug: string;
  channelId: string;
  messageId: string;
  platform: NonNullable<ReturnType<typeof imConnectPlatform>>;
  size: 'sm' | 'md';
  disabled: boolean;
  approve(): void;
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
  const begin = async () => {
    setBusy(true);
    setFailure(false);
    setUnbound(false);
    try {
      await requirePending();
      const { apps, setups } = await loadApps();
      if (
        apps.some(
          (app) =>
            app.platform === platform &&
            app.connected &&
            !app.unsupported &&
            app.boundBotSlug === botSlug,
        )
      ) {
        approve();
        return;
      }
      if (guided) {
        setUnbound(true);
        return;
      }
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
      setGuided(true);
      if (dedicated)
        openExternalBindingSettings(
          document,
          () => {},
          () => setFailure(true),
        );
    } catch {
      setFailure(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={mount}>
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
