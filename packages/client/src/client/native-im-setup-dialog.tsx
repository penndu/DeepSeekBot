import * as stylex from '@stylexjs/stylex';
import { readQqProvisioning, type QqProvisioning } from '@botharness/host-client/messaging';
import { useRef, useState, type ReactElement } from 'react';
import { FormDialog } from './ds/form-dialog.js';
import { FieldStack, TextField } from './ds/field.js';
import { Note } from './ds/note.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import type { NativeImSetupPlatform, ProviderAppSetup } from './provider-app-setup.js';

const style = stylex.create({
  qr: { display: 'block', maxWidth: '100%', height: 'auto', alignSelf: 'center' },
});

function nativeBots(snapshot: unknown) {
  if (
    typeof snapshot !== 'object' ||
    snapshot === null ||
    !('bots' in snapshot) ||
    !Array.isArray(snapshot.bots)
  )
    throw new Error('invalid-im-apps');
  return (snapshot.bots as unknown[]).flatMap((row) =>
    typeof row === 'object' &&
    row !== null &&
    'botId' in row &&
    typeof row.botId === 'string' &&
    'connected' in row &&
    typeof row.connected === 'boolean'
      ? [{ id: row.botId, connected: row.connected }]
      : [],
  );
}

export function NativeImSetupDialog({
  setup,
  platform,
  title,
  t,
  onClose,
  requirePending,
  bind,
}: {
  setup: ProviderAppSetup;
  platform: NativeImSetupPlatform;
  title: string;
  t: BotHarnessTranslate;
  onClose(): void;
  requirePending(): Promise<void>;
  bind(accountRef: string): Promise<void>;
}): ReactElement {
  const [token, setToken] = useState('');
  const [appToken, setAppToken] = useState('');
  const [qr, setQr] = useState<QqProvisioning>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(false);
  const active = useRef<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mount = useMountedResource<HTMLDivElement>(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(timer.current);
      if (active.current)
        void setup.native('qq', 'provision.cancel', { attemptId: active.current }).catch(() => {});
    };
  }, [setup]);

  async function showProvisioning(next: QqProvisioning) {
    if (!mounted.current) {
      await setup.native('qq', 'provision.cancel', { attemptId: next.attemptId }).catch(() => {});
      return;
    }
    setQr(next);
    if (next.status === 'connected') {
      active.current = undefined;
      if (!next.accountRef) throw new Error('qq-account-unavailable');
      await bind(next.accountRef);
      return;
    }
    if (next.status === 'failed' || next.status === 'cancelled' || Date.now() >= next.expiresAt) {
      active.current = undefined;
      setQr(undefined);
      setFailed(true);
      return;
    }
    active.current = next.attemptId;
    timer.current = setTimeout(() => {
      if (!mounted.current) return;
      void setup
        .native('qq', 'provision.poll', { attemptId: next.attemptId })
        .then((value) => showProvisioning(readQqProvisioning(value, next.attemptId)))
        .catch(() => {
          if (mounted.current) setFailed(true);
        });
    }, next.pollIntervalMs);
  }

  const submit = async () => {
    setFailed(false);
    setBusy(true);
    try {
      await requirePending();
      if (platform === 'qq') {
        if (qr?.status === 'connected' && qr.accountRef) await bind(qr.accountRef);
        else if (qr)
          await showProvisioning(
            readQqProvisioning(
              await setup.native('qq', 'provision.poll', { attemptId: qr.attemptId }),
              qr.attemptId,
            ),
          );
        else
          await showProvisioning(
            readQqProvisioning(await setup.native('qq', 'provision.begin', { locale: 'zh-CN' })),
          );
      } else {
        const prior = new Set(
          nativeBots(await setup.native(platform, 'connection.status')).map(({ id }) => id),
        );
        const updated = await setup.native(
          platform,
          'bot.bind-credentials',
          platform === 'discord'
            ? { token: token.trim() }
            : { botToken: token.trim(), appToken: appToken.trim() },
        );
        setToken('');
        setAppToken('');
        const added = nativeBots(updated).filter(({ id }) => !prior.has(id));
        if (added.length !== 1 || !added[0]?.connected) throw new Error('im-account-unavailable');
        await bind(added[0].id);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog
      title={title}
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      submitLabel={
        platform === 'qq'
          ? t(qr === undefined ? 'appSetup.startQqQr' : 'appSetup.checkConnection')
          : t('appSetup.createBind')
      }
      busy={busy}
      submitDisabled={
        platform === 'qq'
          ? qr !== undefined && !failed
          : !token.trim() || (platform === 'slack' && !appToken.trim())
      }
      error={failed ? t('appSetup.connectionFailed') : undefined}
      onCancel={onClose}
      onSubmit={() => void submit()}
    >
      <div ref={mount}>
        <FieldStack>
          {platform === 'qq' ? (
            <>
              {qr?.qrDataUrl && qr.status !== 'connected' ? (
                <img
                  src={qr.qrDataUrl}
                  alt={t('appSetup.qqQr')}
                  width={320}
                  height={320}
                  {...stylex.props(style.qr)}
                />
              ) : null}
              {qr && qr.status !== 'connected' ? <Note>{t('appSetup.scanPrompt')}</Note> : null}
            </>
          ) : (
            <>
              <TextField
                label={t('appSetup.botToken')}
                name="botToken"
                type="password"
                value={token}
                onChange={setToken}
                disabled={busy}
                autoComplete="off"
              />
              {platform === 'slack' ? (
                <TextField
                  label={t('appSetup.appToken')}
                  name="appToken"
                  type="password"
                  value={appToken}
                  onChange={setAppToken}
                  disabled={busy}
                  autoComplete="off"
                />
              ) : null}
            </>
          )}
        </FieldStack>
      </div>
    </FormDialog>
  );
}
