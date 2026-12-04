import * as stylex from '@stylexjs/stylex';
import { Note } from './ds/note.js';
import { layer, space, style } from './ds/tobs.stylex.js';
import { observeResource } from './messaging-defaults-live.js';
import { visibleInterval } from './visible-interval.js';
import { Checkbox } from './ds/checkbox.js';
import { Tag } from './ds/tag.js';
import { Button } from './ds/button.js';
import { ChoiceButton } from './ds/choice-button.js';
import { Icon } from './ds/icon.js';
import {
  selectConversationChannel,
  selectConversationSending,
  useClientFields,
  useClientStore,
} from './use-client-store.js';
import { useState, useSyncExternalStore, type ReactElement } from 'react';

import type { TutorialAction } from '../../../core/src/onboarding/types.js';
import type { BridgeActions } from './actions.js';
import { PersonaBotAvatar } from './avatar.js';
import { BotBannerArt, bannerOf } from './bot-banner.js';
import { botModeSidebarViewport } from './bot-mode-sidebar-viewport.js';
import type { ModelCatalogEntryView, ModelCatalogGroupView, ModelRouteView } from './bridge.js';
import { errorMessage } from './bridge.js';
import { ModelPicker } from './model-picker.js';
import { ModelBrandIcon } from './model-brand.js';
import { ChannelSidebarIcon } from './channel-sidebar-icon.js';
import { catalogMenuItems, groupMenuId, groupMenuKey } from './model-menu.js';
import { SidebarCardList, SidebarCardRow } from './sidebar-card.js';
import { SettingsRow } from './ds/settings-row.js';
import { Modal } from './modal.js';
import { OnboardingMemory } from './onboarding-memory.js';
import { OnboardingAppBinding } from './onboarding-binding.js';
import { openModelsSettings } from './bot-settings-open.js';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import { onboardingFor, requestBotCreation } from './onboarding.js';
import { webModalOpen } from './channel-shortcuts.js';
import { store } from './store.js';
import type { WindowCompanions } from './window-companions.js';
import { startInternalTour, type InternalTourSpec } from './internal-tour.js';
import { CHANNEL_BODY_PANEL } from './channel-dock-layout.js';
import { readLayoutMode, type LayoutMode } from './layout-mode.js';
import { OnboardingChecklist, markBotModeEntered } from './onboarding-checklist-view.js';
import { hostAcknowledgements } from './host-acknowledgements.js';
import { checklistSettled } from './onboarding-checklist.js';
import { startBotSessionsTour, takeSessionsTourReturn } from './onboarding-sessions-tour.js';

const ONBOARDING_VIEW_FIELDS = ['bots', 'channels'] as const;

const modelStyles = stylex.create({
  form: { display: 'grid', gap: space.x5, minWidth: 0, lineHeight: style.textUiLine },
  request: {
    display: 'grid',
    gap: space.x2,
    padding: space.x4,
    borderRadius: style.radiusContainer,
    backgroundColor: layer.well,
  },
  prompt: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  action: { justifySelf: 'start' },
  scope: { display: 'grid', gap: space.x2 },
});

export function OnboardingModelDialog({
  actions,
  slug,
  title,
  onClose,
  onConfirm,
  t,
  globalOnly = false,
  onProviderSettings,
  request,
}: {
  actions: BridgeActions;
  slug?: string;
  title: string;
  onClose(): void;
  onConfirm(
    choice: ModelRouteView | { groupId: string; effort?: string },
    globalDefault: boolean,
    revision: number,
  ): Promise<void>;
  t: BotHarnessTranslate;
  globalOnly?: boolean;
  onProviderSettings?: () => void;
  request?: string | undefined;
}): ReactElement {
  const [models, setModels] = useState<ModelCatalogEntryView[]>([]);
  const [groups, setGroups] = useState<ModelCatalogGroupView[]>([]);
  const [route, setRoute] = useState<ModelRouteView>();
  const [groupId, setGroupId] = useState<string | null>();
  const [groupEffort, setGroupEffort] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [globalDefault, setGlobalDefault] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const load = async (): Promise<void> => {
    setError(undefined);
    try {
      const [catalog, state] = await Promise.all([
        actions.modelCatalog(),
        slug ? actions.modelPlanState(slug) : Promise.resolve(undefined),
      ]);
      setModels(catalog.models);
      setGroups(catalog.groups ?? []);
      setRevision(state?.revision ?? state?.plan?.revision ?? 0);
      setGroupId((previous) =>
        previous !== undefined
          ? previous
          : state?.plan === undefined
            ? (catalog.defaultGroupId ?? null)
            : (state.plan.orchestratorGroupId ?? null),
      );
      setGroupEffort(
        (previous) =>
          previous ??
          (state?.plan === undefined
            ? catalog.defaultGroupEffort
            : state.plan.orchestratorGroupEffort) ??
          '',
      );
      const selected = state?.plan?.orchestrator ?? catalog.default;
      setRoute(
        (previous) =>
          previous ??
          selected ??
          (catalog.models.find((model) => model.credential === undefined)
            ? {
                provider: catalog.models.find((model) => model.credential === undefined)!.provider,
                model: catalog.models.find((model) => model.credential === undefined)!.model,
              }
            : undefined),
      );
      setLoaded(true);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };
  const mount = useMountedResource<HTMLDivElement>(() => {
    void load();
  }, [actions, slug]);
  const selected = models.find(
    (model) => model.provider === route?.provider && model.model === route.model,
  );
  const group =
    typeof groupId === 'string'
      ? catalogMenuItems(models, t, groups).find((item) => item.group === groupId)
      : undefined;
  const ready =
    group !== undefined
      ? group.disabled !== true
      : typeof groupId !== 'string' &&
        route !== undefined &&
        selected !== undefined &&
        selected.credential === undefined;
  const confirm = async (): Promise<void> => {
    if (!ready || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm(
        group !== undefined
          ? { groupId: group.group!, ...(groupEffort ? { effort: groupEffort } : {}) }
          : route!,
        globalDefault,
        revision,
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={title}
      closeLabel={t('common.close')}
      onClose={onClose}
      footer={
        <Button variant="primary" disabled={busy || !ready} onClick={() => void confirm()}>
          {t(globalOnly ? 'onboarding.saveDefault' : 'onboarding.saveModel')}
        </Button>
      }
    >
      <div ref={mount} {...stylex.props(modelStyles.form)}>
        {request ? (
          <div data-onboarding-request="" {...stylex.props(modelStyles.request)}>
            <Note>{t('onboarding.requestLabel')}</Note>
            <p {...stylex.props(modelStyles.prompt)}>{request}</p>
          </div>
        ) : null}
        <ModelPicker
          title={t('onboarding.model')}
          hint={t(globalOnly ? 'onboarding.defaultDescription' : 'onboarding.modelHint')}
          choice={{
            key:
              group !== undefined
                ? group.value
                : route
                  ? JSON.stringify([route.provider, route.model])
                  : '',
            effort: group !== undefined ? (groupEffort ?? '') : (route?.reasoningEffort ?? ''),
          }}
          catalog={models}
          groups={groups}
          groupEffort
          options={models.map((model) => ({
            value: JSON.stringify([model.provider, model.model]),
            label: model.modelName,
            hint: model.providerName + (model.credential ? ' · ' + t('onboarding.needsKey') : ''),
          }))}
          onChange={({ key, effort }) => {
            const picked = groupMenuId(key);
            if (picked !== undefined) {
              setGroupId(picked);
              setGroupEffort(effort);
              return;
            }
            setGroupId(null);
            const [provider, model] = JSON.parse(key) as [string, string];
            setRoute({
              provider,
              model,
              ...(effort ? { reasoningEffort: effort } : {}),
            });
          }}
          disabled={busy}
          t={t}
        />
        {!loaded ? <p role="status">{t('modelPreset.loading')}</p> : null}
        <ChoiceButton
          leading={<Icon name="settings" />}
          title={t('failure.openModels')}
          description={
            selected?.credential || (loaded && models.length === 0)
              ? t('onboarding.keyHint')
              : t('onboarding.providerSettingsHint')
          }
          disabled={busy}
          onClick={() => {
            if (onProviderSettings) onProviderSettings();
            else {
              onClose();
              openModelsSettings();
            }
          }}
        />
        <Button
          variant="ghost"
          className={stylex.props(modelStyles.action).className}
          disabled={busy}
          onClick={() => void load()}
        >
          {t('onboarding.refreshModels')}
        </Button>
        <div {...stylex.props(modelStyles.scope)}>
          {!globalOnly ? (
            <Checkbox
              checked={globalDefault}
              onChange={setGlobalDefault}
              label={t('onboarding.globalCheckbox')}
              disabled={busy}
            />
          ) : null}
          <Note>{t('onboarding.globalHint')}</Note>
        </div>
        {error ? <Note tone="danger">{error}</Note> : null}
      </div>
    </Modal>
  );
}

export function OnboardingWelcome({
  actions,
  channelId,
  t,
}: {
  actions: BridgeActions;
  channelId: string;
  t: BotHarnessTranslate;
}): ReactElement {
  const controller = onboardingFor(actions);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const client = useClientFields(ONBOARDING_VIEW_FIELDS);
  const conversationChannel = useClientStore(selectConversationChannel);
  const sending = useClientStore(selectConversationSending);
  const channel =
    client.channels.find((candidate) => candidate.id === channelId) ??
    (conversationChannel?.id === channelId ? conversationChannel : undefined);
  const botSlug = channel?.botSlug;
  const bot =
    botSlug === undefined ? undefined : client.bots.find((entry) => entry.slug === botSlug);
  const botName = bot?.displayName ?? botSlug ?? t('onboarding.letter.defaultName');
  const [modelLabel, setModelLabel] = useState('');
  const [timeZone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    } catch {
      return undefined;
    }
  });
  const mount = useMountedResource<HTMLDivElement>(() => {
    let active = true;
    void Promise.all([
      actions.modelCatalog(),
      botSlug ? actions.modelPlanState(botSlug) : Promise.resolve(undefined),
    ])
      .then(([catalog, plan]) => {
        const route = plan?.plan?.orchestrator ?? catalog.default;
        const model = catalog.models.find(
          (entry) => entry.provider === route?.provider && entry.model === route.model,
        );
        if (active)
          setModelLabel(
            route
              ? `${model?.modelName ?? route.model} · ${model?.providerName ?? route.provider}`
              : t('modelPreset.noPlan'),
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [actions, botSlug, state.modelOpen]);
  return (
    <div ref={mount} className="bh-onboarding-welcome" data-onboarding-welcome>
      <div className="bh-welcome-banner" aria-hidden="true">
        <BotBannerArt banner={bannerOf(bot?.banner, botName)} />
      </div>
      <div className="bh-welcome-identity">
        <span className="bh-welcome-avatar">
          <PersonaBotAvatar
            t={t}
            personaBotId={botSlug ?? ''}
            name={botName}
            src={bot?.avatar}
            appearance={bot?.appearance}
            avatarSeed={bot?.avatarSeed}
            size={56}
            indicator={false}
            still
          />
        </span>
        <span className="bh-welcome-identity-text">
          <span className="bh-welcome-name">{botName}</span>
          <span className="bh-welcome-roles">
            <Tag tone="outline">{t('onboarding.letter.tag')}</Tag>
            {(bot?.roles ?? []).map((role) => (
              <Tag key={role} tone="neutral">
                {role}
              </Tag>
            ))}
          </span>
        </span>
      </div>
      <div className="bh-welcome-letter">
        <strong>{t('onboarding.letter.greeting', { name: botName })}</strong>
        <p>{t('onboarding.letter.body')}</p>
        <p className="bh-welcome-signature">{t('onboarding.letter.signature')}</p>
      </div>
      <SidebarCardList className="bh-message-card-list" label={t('onboarding.prompt')}>
        {(
          [
            'onboarding.firstRequest',
            state.receipt?.newsAvailable === true
              ? 'onboarding.newsRequest'
              : 'onboarding.exampleRequest',
            'onboarding.dailyRequest',
            'onboarding.testRequest',
          ] as const
        ).map((key) => {
          const scheduled = key === 'onboarding.testRequest' || key === 'onboarding.dailyRequest';
          const prefix = key === 'onboarding.dailyRequest' ? 'daily' : 'reminder';
          return (
            <SidebarCardRow
              key={key}
              title={t(key)}
              meta={
                scheduled
                  ? timeZone
                    ? t(`onboarding.${prefix}Hint`, { timeZone })
                    : t('onboarding.reminderUnknownHint')
                  : undefined
              }
              disabled={state.busy || sending}
              onClick={() =>
                void controller.request(
                  channelId,
                  scheduled
                    ? timeZone
                      ? t(`onboarding.${prefix}Body`, { timeZone })
                      : t(`onboarding.${prefix}UnknownBody`)
                    : key === 'onboarding.newsRequest'
                      ? t('onboarding.newsBody')
                      : t(key),
                )
              }
            />
          );
        })}
      </SidebarCardList>
      <p className="bh-note">{t('onboarding.freeform')}</p>
      <SidebarCardList className="bh-message-card-list" label={t('onboarding.model')}>
        <SidebarCardRow
          icon="bot"
          title={t('onboarding.chooseModel')}
          meta={modelLabel || t('modelPreset.loading')}
          disabled={state.busy}
          dialog
          onClick={() => {
            if (botSlug) controller.chooseModel(channelId, botSlug);
          }}
        />
      </SidebarCardList>
      <div className="bh-onboarding-actions">
        {state.pending?.channelId === channelId ? (
          <Button variant="outline" onClick={() => controller.reviewPending()}>
            {t('onboarding.unsent')}
          </Button>
        ) : null}
        <Button variant="outline" className="bh-onboarding-create" onClick={requestBotCreation}>
          {t('roster.menu.createBot')}
        </Button>
        <OnboardingMemory key={channelId} actions={actions} channelId={channelId} t={t} />
        <OnboardingAppBinding
          key={`binding-${channelId}`}
          actions={actions}
          channelId={channelId}
          t={t}
        />
      </div>
      <p className="bh-welcome-provenance">{t('onboarding.productMessage')}</p>
    </div>
  );
}

export function desktopLayoutTourSteps(
  t: BotHarnessTranslate,
  mode?: LayoutMode,
): InternalTourSpec[] {
  if (mode === 'simple')
    return [
      {
        selector: '.bh-workspace-rail',
        title: t('onboarding.short.views'),
        description: t('onboarding.short.viewsHint'),
      },
      {
        selector: `.bh-workspace-rail [data-pinned-panel="${CHANNEL_BODY_PANEL}"]`,
        fallback: '.bh-workspace-rail',
        title: t('onboarding.short.messages'),
        description: t('onboarding.short.messagesHint'),
      },
      {
        selector: '[data-workspace-enabled]',
        title: t('onboarding.short.column'),
        description: t('onboarding.short.columnHint'),
      },
      {
        selector: '[data-workspace-enabled]',
        title: t('onboarding.short.switchMode'),
        description: t('onboarding.short.switchModeHint'),
      },
    ];
  return [
    {
      selector: '[data-dock-header]',
      title: t('onboarding.short.move'),
      description: t('onboarding.short.moveHint'),
    },
    {
      selector: '[data-workspace-enabled] .dv-sash',
      fallback: '[data-workspace-enabled]',
      title: t('onboarding.short.resize'),
      description: t('onboarding.short.resizeHint'),
    },
    {
      selector: '[data-dock-header] button[data-panel-head]',
      fallback: '[data-dock-header]',
      title: t('onboarding.short.hide'),
      description: t('onboarding.short.hideHint'),
    },
    {
      selector: '.bh-workspace-rail',
      title: t('onboarding.short.restore'),
      description: t('onboarding.short.restoreHint'),
    },
  ];
}

function onboardingTourSteps(t: BotHarnessTranslate): InternalTourSpec[] {
  const ownSidebar = botModeSidebarViewport();
  if (document.querySelector('[data-workspace-enabled]'))
    return [
      {
        selector: '.bh-workspace-rail',
        title: t('onboarding.tour.rail.title'),
        description: t('onboarding.tour.rail.hint'),
      },
      {
        selector: '[data-dock-panel="bh:channels"]',
        fallback: '.bh-workspace-rail [data-pinned-panel="bh:channels"]',
        title: t('onboarding.tour.channels.title'),
        description: t('onboarding.tour.channels.hint'),
      },
      {
        selector: '[data-dock-panel="bh:channel-body"]',
        fallback: '.bh-workspace-rail [data-pinned-panel="bh:channel-body"]',
        title: t('onboarding.tour.messages.title'),
        description: t('onboarding.tour.messages.hint'),
      },
      {
        selector: '[data-workspace-enabled]',
        title: t('onboarding.tour.panels.title'),
        description: t('onboarding.tour.panels.hint'),
      },
      {
        selector: '[data-channel-subpanel="sessions"]',
        fallback: '[data-dock-header="bh:channel-body"]',
        title: t('onboarding.tour.tools.title'),
        description: t('onboarding.tour.tools.hint'),
      },
    ];
  return [
    {
      selector: '[data-onboarding-welcome]',
      title: t('onboarding.tour.welcome.title'),
      description: t('onboarding.tour.welcome.hint'),
    },
    {
      selector: '[data-bh-tour="roster"]',
      title: t('onboarding.tour.roster.title'),
      description: t('onboarding.tour.roster.hint'),
    },
    {
      selector: '[data-bh-tour="inbox"]',
      title: t('onboarding.tour.inbox.title'),
      description: t('onboarding.tour.inbox.hint'),
    },
    {
      selector: '[data-bh-tour="bot-settings"]',
      title: t('onboarding.tour.settings.title'),
      description: t('onboarding.tour.settings.hint'),
    },
    {
      selector: '[data-bh-tour="topbar"]',
      title: t('onboarding.tour.header.title'),
      description: t('onboarding.tour.header.hint'),
    },
    {
      selector: '[data-bh-tour="composer"]',
      title: t('onboarding.tour.composer.title'),
      description: t('onboarding.tour.composer.hint'),
    },
    {
      selector: '[data-bh-tour="channel-sidebar"]',
      title: t('onboarding.tour.sidebar.title'),
      description: t('onboarding.tour.sidebar.hint'),
    },
    {
      selector: '[data-bh-tour="companion"]',
      title: t('onboarding.tour.companion.title'),
      description: t('onboarding.tour.companion.hint'),
    },
    {
      selector: '[data-bh-tour="bot-mode"]',
      title: t(ownSidebar ? 'onboarding.tour.exit.titleSidebar' : 'onboarding.tour.exit.title'),
      description: t(ownSidebar ? 'onboarding.tour.exit.hintSidebar' : 'onboarding.tour.exit.hint'),
    },
  ];
}

export function OnboardingOverlay({
  actions,
  companion,
  t,
}: {
  actions: BridgeActions;
  companion?: WindowCompanions | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const controller = onboardingFor(actions);
  controller.attachCompanion(companion);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const enter = async (live: () => boolean = () => true): Promise<void> => {
    await Promise.all([controller.enter(companion), hostAcknowledgements()?.load()]);
    if (live()) void controller.refreshEvidence();
  };
  const mount = useMountedResource<HTMLSpanElement>(
    (anchor) => {
      let active = true;
      let key = '';
      let mode = store.getSnapshot().mode;
      markBotModeEntered();
      actions.telemetryEvent('app:bot_mode_enter', {
        layout: readLayoutMode().mode,
      });
      const returned = takeSessionsTourReturn();
      const doc = anchor.ownerDocument;
      let observer: MutationObserver | undefined;
      let entered = false;
      let autoOpenHandled = false;
      const tryAutoOpen = (): void => {
        if (!active || !entered || autoOpenHandled) return;
        const { receipt, intro, guideOpen } = controller.getSnapshot();
        if (!receipt) return;
        if (store.getSnapshot().mode !== 'bot' || webModalOpen(doc)) {
          if (!observer) {
            observer = new MutationObserver(tryAutoOpen);
            observer.observe(doc.body, {
              subtree: true,
              childList: true,
              attributes: true,
              attributeFilter: ['role', 'aria-modal', 'open'],
            });
          }
          return;
        }
        autoOpenHandled = true;
        observer?.disconnect();
        unsubscribeReceipt();
        if (controller.introPending()) {
          if (!intro) controller.openIntro();
        } else if (
          !intro &&
          !(receipt.journey?.done ?? receipt.completed) &&
          receipt.tutorial === 'not-started' &&
          (!receipt.journey || doc.querySelector('[data-workspace-enabled]') !== null)
        )
          void controller.refresh(undefined, 'start', undefined, true);
        else if (
          !intro &&
          receipt.journey &&
          !receipt.journey.done &&
          receipt.tutorial === 'active' &&
          !guideOpen
        )
          void controller.startTour();
        if (returned && !receipt.journey) controller.openChecklist();
      };
      const unsubscribeReceipt = controller.subscribe(tryAutoOpen);
      void enter(() => active).then(() => {
        entered = true;
        tryAutoOpen();
      });
      const unsubscribe = store.subscribe(() => {
        const snapshot = store.getSnapshot();
        if (mode !== snapshot.mode) {
          mode = snapshot.mode;
          if (mode === 'bot' && !autoOpenHandled) queueMicrotask(tryAutoOpen);
        }
        const channel = snapshot.conversation.channel;
        const next = `${channel?.id}:${snapshot.conversation.revision}:${snapshot.git?.available}`;
        if (!active || key === next || snapshot.mode !== 'bot') return;
        key = next;
        if (controller.getSnapshot().receipt && channel?.botSlug)
          void controller.refresh(channel.botSlug);
        else if (snapshot.git?.available && controller.getSnapshot().error === 'git-not-found')
          void controller.enter(companion);
      });
      const stopObserving = observeResource('onboarding', () => {
        if (active && store.getSnapshot().mode === 'bot')
          return controller.refresh(store.getSnapshot().conversation.channel?.botSlug);
      });
      const stopEvidence = visibleInterval(() => {
        const snapshot = controller.getSnapshot();
        if (
          active &&
          store.getSnapshot().mode === 'bot' &&
          !checklistSettled(snapshot.receipt, snapshot.evidence)
        )
          void controller.refreshEvidence();
      }, 20_000);
      const unsubscribeCompanion = companion?.subscribe(() => controller.syncCompanionEvidence());
      return () => {
        active = false;
        observer?.disconnect();
        unsubscribeReceipt();
        controller.pauseGuide();
        controller.closeSessionsTour(false);
        controller.closeChecklist();
        unsubscribe();
        unsubscribeCompanion?.();
        stopObserving();
        stopEvidence();
      };
    },
    [actions, companion],
  );
  const tourMount = useMountedResource<HTMLSpanElement>(() => {
    if (
      !state.guideOpen ||
      state.receipt?.tutorial !== 'active' ||
      state.modelOpen ||
      state.sendOpen
    )
      return;
    return startInternalTour(
      state.receipt?.journey ? desktopLayoutTourSteps(t, state.layoutMode) : onboardingTourSteps(t),
      {
        closeLabel: t('common.close'),
        skipLabel: t('onboarding.skip'),
        previousLabel: t('onboarding.tour.previous'),
        nextLabel: t('onboarding.tour.next'),
        doneLabel: t(state.receipt?.journey ? 'onboarding.tour.next' : 'onboarding.tour.done'),
        onClosed: () => {
          if (controller.getSnapshot().receipt?.journey) controller.finishTour();
          else controller.pauseGuide();
        },
        onInterrupted: () => {
          controller.pauseGuide();
        },
        onFinished: () => {
          controller.finishTour();
        },
        onSkip: () => {
          void controller.refresh(undefined, 'skip');
        },
      },
    );
  }, [
    state.guideOpen,
    state.receipt?.tutorial,
    state.receipt?.completed,
    state.modelOpen,
    state.sendOpen,
    state.layoutMode,
  ]);
  const sessionsTourMount = useMountedResource<HTMLSpanElement>(() => {
    if (!state.sessionsTourOpen || state.receipt?.tutorial !== 'active') return;
    return startBotSessionsTour(t, {
      onClosed: () => controller.closeSessionsTour(true),
      onSkip: () => controller.skipTutorial(),
    });
  }, [state.sessionsTourOpen, state.receipt?.tutorial]);
  return (
    <>
      <span ref={mount} hidden aria-hidden="true" />
      <span ref={tourMount} hidden />
      <span ref={sessionsTourMount} hidden />
      <OnboardingChecklist actions={actions} t={t} />
      {state.error && !state.modelOpen && !state.sendOpen ? (
        <div role="alert" className="bh-root bh-onboarding-notice">
          <span className="bh-onboarding-notice-text">{state.error}</span>
          <Button variant="ghost" onClick={() => void enter()}>
            {t('onboarding.retryPrepare')}
          </Button>
        </div>
      ) : null}
      {state.modelOpen && state.modelTarget ? (
        <OnboardingModelDialog
          actions={actions}
          slug={state.modelTarget.slug}
          request={
            state.pending?.channelId === state.modelTarget.channelId
              ? state.pending.body
              : undefined
          }
          title={t('onboarding.modelTitle')}
          t={t}
          onClose={() => controller.closeModel()}
          onConfirm={(route, globalDefault, revision) =>
            controller.saveModel(route, globalDefault, revision)
          }
        />
      ) : null}
      {state.sendOpen && state.pending ? (
        <Modal
          open
          title={t('onboarding.sendTitle')}
          closeLabel={t('common.close')}
          onClose={() => controller.closeSend()}
          footer={
            <Button
              variant="primary"
              disabled={state.busy}
              onClick={() => void controller.sendPending()}
            >
              {t('onboarding.confirmSend')}
            </Button>
          }
        >
          <div {...stylex.props(modelStyles.form)}>
            <p className="bh-note">{t('onboarding.sendHint')}</p>
            <div data-onboarding-request="" {...stylex.props(modelStyles.request)}>
              <Note>{t('onboarding.requestLabel')}</Note>
              <p>{state.pending.body}</p>
            </div>
            <Button
              variant="outline"
              disabled={state.busy}
              onClick={() => controller.chooseModel(state.pending!.channelId, state.pending!.slug)}
            >
              {t('onboarding.chooseModel')}
            </Button>
            {state.error ? (
              <p role="alert" className="bh-error">
                {state.error}
              </p>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}

export function OnboardingSetting({
  actions,
  closeBotSettings,
  t,
}: {
  actions: BridgeActions;
  closeBotSettings(): void;
  t: BotHarnessTranslate;
}): ReactElement {
  const controller = onboardingFor(actions);
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const receipt = state.receipt;
  const action: TutorialAction =
    receipt !== undefined &&
    ((receipt.journey?.done ?? receipt.completed) || receipt.tutorial === 'skipped')
      ? 'restart'
      : receipt === undefined || receipt.tutorial === 'not-started'
        ? 'start'
        : 'continue';
  const label: BotHarnessKey =
    action === 'restart'
      ? 'onboarding.restart'
      : action === 'start'
        ? 'onboarding.start'
        : 'onboarding.continue';
  return (
    <SettingsRow
      title={t('onboarding.settings.title')}
      description={t('onboarding.settings.description')}
      control={
        <Button
          variant="outline"
          size="sm"
          disabled={state.busy}
          onClick={() => {
            closeBotSettings();
            void controller.refresh(undefined, action, undefined, true);
          }}
        >
          {t(label)}
        </Button>
      }
    />
  );
}

export function DefaultModelSettings({
  actions,
  canConfigure,
  t,
}: {
  actions: BridgeActions;
  canConfigure: boolean;
  t: BotHarnessTranslate;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<readonly ModelCatalogEntryView[]>([]);
  const [groups, setGroups] = useState<readonly ModelCatalogGroupView[]>([]);
  const [current, setCurrent] = useState<string>();
  const load = (): void => {
    void actions.modelCatalog().then((catalog) => {
      setModels(catalog.models);
      setGroups(catalog.groups ?? []);
      setCurrent(
        catalog.defaultGroupId !== undefined
          ? groupMenuKey(catalog.defaultGroupId)
          : catalog.default === undefined
            ? ''
            : JSON.stringify([catalog.default.provider, catalog.default.model]),
      );
    });
  };
  const mount = useMountedResource<HTMLDivElement>(load, [actions]);
  const item = catalogMenuItems(models, t, groups).find((entry) => entry.value === current);
  const label = (
    <>
      {item?.model === undefined ? null : <ModelBrandIcon brand={item.brand} size={16} />}
      {item?.group === undefined ? null : <ChannelSidebarIcon name="git-branch" size={16} />}
      {item?.label ??
        (current === ''
          ? t('modelPreset.noDefault')
          : current === undefined
            ? t('onboarding.model')
            : groupMenuId(current) !== undefined
              ? t('modelPreset.routeUnavailable')
              : (JSON.parse(current) as string[]).join(' / '))}
    </>
  );
  return (
    <SettingsRow
      rootRef={mount}
      title={t('onboarding.defaultTitle')}
      description={t('onboarding.defaultDescription')}
      control={
        canConfigure ? (
          <Button
            variant="outline"
            size="sm"
            title={item?.name}
            aria-label={
              item === undefined
                ? t('onboarding.defaultTitle')
                : `${t('onboarding.defaultTitle')} · ${item.name}`
            }
            onClick={() => setOpen(true)}
          >
            {label}
          </Button>
        ) : (
          <Tag tone="neutral">{label}</Tag>
        )
      }
    >
      {canConfigure && open ? (
        <OnboardingModelDialog
          actions={actions}
          title={t('onboarding.defaultTitle')}
          t={t}
          globalOnly
          onClose={() => setOpen(false)}
          onConfirm={async (choice) => {
            await actions.onboardingModel(undefined, 0, choice, true);
            setOpen(false);
            load();
          }}
        />
      ) : null}
    </SettingsRow>
  );
}
