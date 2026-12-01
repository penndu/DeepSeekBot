import { Tag } from './ds/tag.js';
import { Button } from './ds/button.js';
import { useState, type ReactElement } from 'react';

import { closeTopShellLayer } from './ds/shell-layer.js';
import { Icon } from './ds/icon.js';
import type { BotHarnessTranslate } from './locale.js';

import type { BridgeActions } from './actions.js';
import { BOT_SETTINGS_SECTIONS, type BotSettings } from './bot-settings.js';
import { openExternalBindingSettings } from './bot-settings-open.js';
import { externalPlatformLabel } from './bridge-source-label.js';
import { loadMessagingApps, type BridgeCall, type MessagingApp } from './bridge.js';
import { Combobox } from './combobox.js';
import { Field } from './ds/field.js';
import { ConfirmDialog, FormDialog, type DialogLabels } from './ds/form-dialog.js';
import { Note } from './ds/note.js';
import { SettingsRow, SettingsRows, SettingsSection, SettingsValue } from './ds/settings-row.js';
import { CreateAppForm } from './create-app-form.js';
import { useMountedResource } from './mounted-resource.js';
import type { AppSetupDescriptor, ProviderAppSetup } from './provider-app-setup.js';
import type { ClientStore } from './store.js';
import { useTeamMode } from './team-state.js';
import { sameBotNames, useStoreSlice } from './use-client-store.js';

export type ImAppsNotice = 'settings-unavailable';

export interface ImAppsList {
  apps: MessagingApp[];
  setups: AppSetupDescriptor[];
}

export interface ImAppsFace {
  load(): Promise<ImAppsList>;
  manage?(): void;
  takeNotice(): ImAppsNotice | undefined;
  bind(app: MessagingApp, botSlug: string): Promise<void>;
  unbind(app: MessagingApp): Promise<void>;
  bindCreated(botSlug: string): Promise<void>;
  openConnections?(): void;
  appSetup?: ProviderAppSetup;
}

export function createImApps({
  call,
  botSettings,
  actions,
  openConnections,
  openDshSettings = (returned, unavailable) =>
    openExternalBindingSettings(document, returned, () => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]') !== null)
        closeTopShellLayer(document);
      unavailable();
    }),
}: {
  call: BridgeCall;
  botSettings?: Pick<BotSettings, 'open' | 'close'>;
  actions: Pick<BridgeActions, 'messagingIdentity' | 'messagingSnapshot' | 'appSetup'>;
  openConnections?: (() => void) | undefined;
  openDshSettings?: (returned: () => void, unavailable: () => void) => () => void;
}): ImAppsFace {
  let notice: ImAppsNotice | undefined;
  let stop: (() => void) | undefined;
  return {
    load: () => loadMessagingApps(call),
    ...(botSettings === undefined
      ? {}
      : {
          manage: () => {
            stop?.();
            botSettings.close();
            stop = openDshSettings(
              () => {
                botSettings.open(BOT_SETTINGS_SECTIONS.imApps);
              },
              () => {
                notice = 'settings-unavailable';
                botSettings.open(BOT_SETTINGS_SECTIONS.imApps);
              },
            );
          },
        }),
    takeNotice: () => {
      const taken = notice;
      notice = undefined;
      return taken;
    },
    bind: async (app, botSlug) => {
      await actions.messagingIdentity(botSlug, {
        kind: 'bind',
        providerId: app.providerId,
        accountRef: app.ref,
        fingerprint: app.fingerprint,
      });
    },
    unbind: async (app) => {
      if (app.boundBotSlug === undefined || app.bindingId === undefined)
        throw new Error('not-bound');
      let revision = app.bindingRevision;
      if (revision === undefined) {
        const snapshot = await actions.messagingSnapshot(app.boundBotSlug);
        const identity = snapshot.identities?.find((candidate) => candidate.id === app.bindingId);
        if (identity === undefined) throw new Error('binding-missing');
        revision = identity.revision;
      }
      await actions.messagingIdentity(app.boundBotSlug, {
        kind: 'unbind',
        id: app.bindingId,
        expectedRevision: revision,
      });
    },
    bindCreated: async (botSlug) => {
      const setup = actions.appSetup;
      if (setup === undefined) throw new Error('setup-unavailable');
      await actions.messagingIdentity(botSlug, setup.binding(botSlug));
      setup.forget(botSlug);
    },
    ...(openConnections === undefined || botSettings === undefined
      ? {}
      : {
          openConnections: () => {
            botSettings.close();
            openConnections();
          },
        }),
    ...(actions.appSetup === undefined ? {} : { appSetup: actions.appSetup }),
  };
}

type Loaded = { status: 'loading' } | { status: 'failed' } | ({ status: 'ready' } & ImAppsList);

type Dialog =
  | { kind: 'bind'; app: MessagingApp }
  | { kind: 'unbind'; app: MessagingApp }
  | { kind: 'create'; creating: boolean };

export function ImAppsSection({
  imApps,
  store,
  call,
  t,
}: {
  t: BotHarnessTranslate;
  imApps: ImAppsFace;
  store: ClientStore;
  call: BridgeCall;
}): ReactElement {
  const member = useTeamMode(call)?.viewer.kind === 'member';
  const bots = useStoreSlice(
    store,
    (state) => state.bots.filter((bot) => !bot.deleted),
    sameBotNames,
  );
  const bindableBots = useStoreSlice(
    store,
    (state) =>
      state.bots.filter(
        (bot) => !bot.deleted && !bot.paused && (!member || bot.sharedBy === undefined),
      ),
    sameBotNames,
  );
  const [notice] = useState(() => imApps.takeNotice());
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [dialog, setDialog] = useState<Dialog>();
  const [botSlug, setBotSlug] = useState('');
  const hasSelectedBot = bindableBots.some((bot) => bot.slug === botSlug);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const reload = async (): Promise<void> => {
    try {
      setLoaded({ status: 'ready', ...(await imApps.load()) });
    } catch {
      setLoaded({ status: 'failed' });
    }
  };
  const mount = useMountedResource<HTMLDivElement>(() => {
    let active = true;
    imApps.load().then(
      (list) => {
        if (active) setLoaded({ status: 'ready', ...list });
      },
      () => {
        if (active) setLoaded({ status: 'failed' });
      },
    );
    return () => {
      active = false;
    };
  }, [imApps]);
  const botName = (slug: string): string =>
    bots.find((bot) => bot.slug === slug)?.displayName ?? t('imApps.removedBot');
  const open = (next: Dialog): void => {
    setBotSlug('');
    setFailed(false);
    setDialog(next);
  };
  const dismiss = (): void => {
    if (!busy) setDialog(undefined);
  };
  const run = async (operation: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      await operation();
      setDialog(undefined);
      await reload();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const botPicker = (
    <Field label={t('imApps.bot')} group>
      {() => (
        <Combobox
          label={t('imApps.bot')}
          toggleLabel={t('imApps.bot')}
          placeholder={t('imApps.chooseBot')}
          searchable={false}
          disabled={busy}
          value={botSlug}
          onSelect={setBotSlug}
          options={bindableBots.map((bot) => ({
            value: bot.slug,
            label: bot.displayName,
          }))}
        />
      )}
    </Field>
  );
  const error = failed ? t('imApps.failed') : undefined;
  const labels: DialogLabels = {
    close: t('common.close'),
    cancel: t('common.cancel'),
  };
  const canCreate =
    imApps.appSetup !== undefined && loaded.status === 'ready' && loaded.setups.length > 0;
  return (
    <SettingsRows rootRef={mount}>
      <SettingsSection>
        <SettingsRow
          title={t('imApps.allApps')}
          icon={<Icon name="plug" />}
          description={t(member ? 'imApps.memberDescription' : 'imApps.description')}
          control={
            <>
              {canCreate && loaded.status === 'ready' && loaded.apps.length > 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    open({ kind: 'create', creating: false });
                  }}
                >
                  {t('imApps.create')}
                </Button>
              ) : null}
              {member || imApps.manage === undefined ? null : (
                <Button variant="outline" size="sm" onClick={imApps.manage}>
                  {t('imApps.manage')}
                </Button>
              )}
            </>
          }
        >
          {notice === 'settings-unavailable' ? (
            <Note>{t('imApps.settingsUnavailable')}</Note>
          ) : null}
        </SettingsRow>
        {member || imApps.openConnections === undefined ? null : (
          <SettingsRow
            title={t('team.imConnections.title')}
            icon={<Icon name="messages-square" />}
            description={t('team.imConnections.fromSettings')}
            data={{ 'data-im-connections-link': '' }}
            control={
              <Button variant="outline" size="sm" onClick={imApps.openConnections}>
                {t('team.imConnections.openWorkbench')}
              </Button>
            }
          />
        )}
        {loaded.status === 'loading' ? null : loaded.status === 'failed' ? (
          <SettingsRow title={<span role="status">{t('imApps.loadFailed')}</span>} />
        ) : loaded.apps.length === 0 ? (
          <SettingsRow
            title={t('imApps.empty')}
            description={t(
              member
                ? 'imApps.memberEmptyHint'
                : imApps.manage === undefined
                  ? 'imApps.remoteEmptyHint'
                  : 'imApps.emptyHint',
            )}
            control={
              canCreate ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    open({ kind: 'create', creating: false });
                  }}
                >
                  {t('imApps.create')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {loaded.apps.map((app) => (
              <SettingsRow
                key={`${app.providerId}:${app.ref}`}
                data={{ 'data-im-app': app.ref }}
                title={app.name}
                description={`${externalPlatformLabel(app.platform, t)} · ${t(
                  app.connected ? 'imApps.connected' : 'imApps.disconnected',
                )}`}
                control={
                  app.boundBotSlug === undefined ? (
                    <>
                      <Tag>{t('imApps.unbound')}</Tag>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!app.connected || app.unsupported !== undefined}
                        aria-label={t('imApps.bindFor', { app: app.name })}
                        onClick={() => {
                          open({ kind: 'bind', app });
                        }}
                      >
                        {t('imApps.bind')}
                      </Button>
                    </>
                  ) : (
                    <>
                      <SettingsValue>{botName(app.boundBotSlug)}</SettingsValue>
                      {bots.some((bot) => bot.slug === app.boundBotSlug) ? (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={t('imApps.unbindFor', { app: app.name })}
                          onClick={() => {
                            open({ kind: 'unbind', app });
                          }}
                        >
                          {t('imApps.unbind')}
                        </Button>
                      ) : null}
                    </>
                  )
                }
              />
            ))}
          </>
        )}
        {dialog?.kind === 'bind' ? (
          <FormDialog
            title={t('imApps.bindFor', { app: dialog.app.name })}
            labels={labels}
            submitLabel={t('imApps.bind')}
            submitDisabled={!hasSelectedBot}
            busy={busy}
            error={error}
            onCancel={dismiss}
            onSubmit={() => void run(() => imApps.bind(dialog.app, botSlug))}
          >
            {botPicker}
          </FormDialog>
        ) : null}
        {dialog?.kind === 'unbind' ? (
          <ConfirmDialog
            title={t('imApps.unbindFor', { app: dialog.app.name })}
            description={
              dialog.app.boundBotSlug === undefined
                ? undefined
                : t('imApps.unbindHint', {
                    bot: botName(dialog.app.boundBotSlug),
                    app: dialog.app.name,
                  })
            }
            labels={labels}
            confirmLabel={t('imApps.unbind')}
            busy={busy}
            error={error}
            onCancel={dismiss}
            onConfirm={() => void run(() => imApps.unbind(dialog.app))}
          />
        ) : null}
        {dialog?.kind === 'create' && dialog.creating && imApps.appSetup !== undefined ? (
          <CreateAppForm
            client={imApps.appSetup}
            botSlug={botSlug}
            descriptors={loaded.status === 'ready' ? loaded.setups : []}
            t={t}
            title={t('imApps.create')}
            labels={labels}
            error={error}
            onCancel={dismiss}
            onBack={() => {
              setDialog({ kind: 'create', creating: false });
            }}
            onCreated={() => run(() => imApps.bindCreated(botSlug))}
          />
        ) : dialog?.kind === 'create' ? (
          <FormDialog
            title={t('imApps.create')}
            description={t('imApps.createHint')}
            labels={labels}
            submitLabel={t('imApps.next')}
            submitDisabled={!hasSelectedBot}
            error={error}
            onCancel={dismiss}
            onSubmit={() => {
              setDialog({ kind: 'create', creating: true });
            }}
          >
            {botPicker}
          </FormDialog>
        ) : null}
      </SettingsSection>
    </SettingsRows>
  );
}
