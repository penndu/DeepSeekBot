// @vitest-environment jsdom
import { type Root } from 'react-dom/client';
import { type OnboardingSnapshot } from '../../core/src/onboarding/types.js';
import { type TutorialAction } from '../../core/src/onboarding/types.js';
import { type ModelCatalogEntryView } from '../src/client/bridge.js';
import { act, createElement, Fragment } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const tour = vi.hoisted(() =>
  vi.fn((..._args: unknown[]) => () => {}),
);
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));
vi.mock('../src/client/model-picker.js', () => ({ ModelPicker: () => null }));
vi.mock('../src/client/onboarding-memory.js', () => ({ OnboardingMemory: () => null }));
vi.mock('../src/client/onboarding-binding.js', () => ({ OnboardingAppBinding: () => null }));
vi.mock('../src/client/bot-settings-open.js', () => ({ openModelsSettings: vi.fn() }));
vi.mock('../src/client/internal-tour.js', () => ({ startInternalTour: tour }));

import type { BridgeActions } from '../src/client/actions.js';

import { BotIntro } from '../src/client/bot-intro.js';
import { Dialog } from '../src/client/ds/dialog.js';
import { zhTranslate } from '../src/client/locale.js';
import { onboardingFor } from '../src/client/onboarding.js';
import { OnboardingOverlay, OnboardingSetting } from '../src/client/onboarding-view.js';
import { store } from '../src/client/store.js';
import { resourceEvents } from './resource-events-fixture.js';
import { channelSidebarPrefs } from '../src/client/channel-sidebar-prefs.js';
import { buttonNamed } from './primitive-mocks.js';

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  sessionStorage.clear();
  localStorage.clear();
  tour.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  store.setMode('bot');
  store.setConversation({ sending: false });
  const nav = document.createElement('nav');
  const row = document.createElement('span');
  row.dataset['bhOnboardingLauncher'] = 'row';
  row.getBoundingClientRect = () => ({ width: 18, right: 240, top: 80 }) as DOMRect;
  nav.append(row);
  document.body.append(nav);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.querySelector('nav')?.remove();
});
function harness(
  tutorial: OnboardingSnapshot['tutorial'],
  completed = false,
  journey?: OnboardingSnapshot['journey'],
) {
  const shared: OnboardingSnapshot = {
    ...(journey === undefined ? {} : { journey }),
    profileId: 'overlay',
    completed,
    preparation: 'ready',
    tutorial,
    channelId: 'dm-ada',
    defaultBotSlug: 'ada',
  };
  const actions = {
    onboarding: vi.fn(async (_slug?: string, action?: TutorialAction) => {
      if (action === 'start') shared.tutorial = 'active';
      if (action === 'pause') shared.tutorial = 'paused';
      if (action === 'skip') shared.tutorial = 'skipped';
      if (action === 'continue' || action === 'restart') shared.tutorial = 'active';
      return { ...shared };
    }),
    load: vi.fn(async () => {}),
    openChannel: vi.fn(async () => {}),
    modelCatalog: vi.fn(
      async (): Promise<{
        default: { provider: string; model: string };
        models: ModelCatalogEntryView[];
      }> => ({
        default: { provider: 'deepseek', model: 'chat' },
        models: [
          {
            provider: 'deepseek',
            model: 'chat',
            providerName: 'DeepSeek',
            modelName: 'Chat',
            efforts: [],
          },
        ],
      }),
    ),
    modelPlanState: vi.fn(async () => ({ revision: 0 })),
    onboardingModel: vi.fn(async () => {}),
    send: vi.fn(async () => true),
    memoryHistory: vi.fn(async () => [] as { causeKind: string; sha: string }[]),
    memoryWorkingChanges: vi.fn(async () => [] as { path: string }[]),
    memoryGitCommitDiff: vi.fn(async (_channelId: string, sha: string) => ({
      sha,
      files:
        sha === 'profile'
          ? [{ path: '.botharness/bot.json', status: 'M' }]
          : [{ path: 'MEMORY.md', status: 'M' }],
      diff: '',
    })),
    messagingSnapshot: vi.fn(async () => ({ accounts: [], grants: [], intents: [] })),
    botSchedules: vi.fn(async () => [] as unknown[]),
    telemetryEvent: vi.fn(),
  };
  const bridge = actions as unknown as BridgeActions;
  const render = async (settingsOpen = false, closeBotSettings = () => {}) => {
    await act(async () => {
      root.render(
        createElement(
          Fragment,
          null,
          createElement(OnboardingOverlay, { actions: bridge, t: zhTranslate }),
          createElement(BotIntro, { actions: bridge, t: zhTranslate }),
          createElement(
            Dialog,
            { open: settingsOpen, title: 'Bot settings', onClose: closeBotSettings },
            createElement(OnboardingSetting, { actions: bridge, closeBotSettings, t: zhTranslate }),
          ),
        ),
      );
      await Promise.resolve();
    });
  };
  return { actions, bridge, render, controller: onboardingFor(bridge) };
}
function checklist(): HTMLElement | null {
  return document.querySelector('.bh-onboarding-checklist');
}
function itemState(item: string): string | undefined {
  return (
    checklist()?.querySelector<HTMLElement>(`[data-item="${item}"]`)?.dataset['state'] ?? undefined
  );
}
async function flush(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 5; index += 1) await Promise.resolve();
  });
}

const freshJourney = { version: 2, done: false } satisfies OnboardingSnapshot['journey'];

function welcomeDialog(): Element | null {
  return document.querySelector(`[role="dialog"][aria-label="${zhTranslate('intro.title')}"]`);
}

it('leaves focus in an open user dialog even if it does not declare aria-modal', async () => {
  const { render } = harness('not-started', false, freshJourney);
  const dialog = document.createElement('section');
  dialog.setAttribute('role', 'dialog');
  const button = document.createElement('button');
  dialog.append(button);
  Object.defineProperty(dialog, 'getClientRects', {
    value: () => (dialog.hidden ? [] : [new DOMRect(0, 0, 200, 80)]),
  });
  document.body.append(dialog);
  button.focus();
  try {
    await render();
    expect(welcomeDialog()).toBeNull();
    expect(document.activeElement).toBe(button);
    await act(async () => {
      dialog.hidden = true;
    });
    expect(welcomeDialog()).not.toBeNull();
  } finally {
    dialog.remove();
  }
});

it('defers the welcome dialog until Bot settings and the last modal close', async () => {
  const { actions, render } = harness('not-started', false, freshJourney);
  const nativeDialog = document.createElement('dialog');
  document.body.append(nativeDialog);
  try {
    await render(true);
    expect(document.querySelector('[role="dialog"][aria-label="Bot settings"]')).not.toBeNull();
    expect(welcomeDialog()).toBeNull();

    await act(async () => nativeDialog.setAttribute('open', ''));
    await render();
    expect(welcomeDialog()).toBeNull();

    await act(async () => nativeDialog.removeAttribute('open'));
    expect(welcomeDialog()).not.toBeNull();
    await act(async () => buttonNamed(zhTranslate('common.close'), welcomeDialog()!).click());
    await render(true);
    await render();
    expect(welcomeDialog()).toBeNull();
    expect(
      actions.telemetryEvent.mock.calls.filter(([event]) => event === 'onboarding:intro_view'),
    ).toHaveLength(1);
  } finally {
    nativeDialog.remove();
  }
});

it('waits for the Bot main surface after the modal closes', async () => {
  const { render } = harness('not-started', false, freshJourney);
  await render(true);
  await act(async () => store.setMode('dsh'));
  await render();
  expect(welcomeDialog()).toBeNull();
  await act(async () => store.setMode('bot'));
  expect(welcomeDialog()).not.toBeNull();
});

it('reopens the welcome dialog from Bot settings when the tutorial was skipped', async () => {
  const { render } = harness('skipped', false, freshJourney);
  const closeSettings = () => void render();
  await render(true, closeSettings);
  expect(welcomeDialog()).toBeNull();
  await act(async () => buttonNamed(zhTranslate('onboarding.restart')).click());
  expect(document.querySelector('[role="dialog"][aria-label="Bot settings"]')).toBeNull();
  expect(welcomeDialog()).not.toBeNull();
});

it('opens the getting-started checklist on the first Bot-mode entry instead of a full-screen tour', async () => {
  const { actions, render, controller } = harness('not-started');
  await render();
  await flush();
  expect(actions.onboarding).toHaveBeenCalledWith(undefined, 'start');
  expect(actions.openChannel).toHaveBeenCalledWith('dm-ada');
  expect(controller.getSnapshot()).toMatchObject({
    checklistOpen: true,
    guideOpen: false,
    receipt: { tutorial: 'active' },
  });
  expect(tour).not.toHaveBeenCalled();
  expect(checklist()?.getAttribute('aria-label')).toBe(zhTranslate('onboarding.checklist.title'));
  expect(
    [...checklist()!.querySelectorAll<HTMLElement>('[data-item]')].map(
      (node) => node.dataset['item'],
    ),
  ).toEqual(['model', 'conversation', 'sessions', 'memory', 'im', 'schedule', 'companion']);
  expect(itemState('model')).toBe('done');
  expect(itemState('conversation')).toBe('todo');
  expect(itemState('sessions')).toBe('locked');
  expect(itemState('memory')).toBe('locked');
  expect(itemState('im')).toBe('locked');
  expect(itemState('schedule')).toBe('locked');
  expect(itemState('companion')).toBe('todo');
});
it.each(['paused', 'skipped'] as const)(
  'stays quiet when the shared tutorial is %s',
  async (tutorial) => {
    const { actions, render, controller } = harness(tutorial);
    await render();
    await flush();
    expect(actions.onboarding).not.toHaveBeenCalledWith(undefined, 'start');
    expect(controller.getSnapshot().checklistOpen).toBe(false);
    expect(checklist()).toBeNull();
  },
);
it('reads each experience from its own authority after the first reply', async () => {
  const { actions, render, controller } = harness('paused', true);
  actions.memoryHistory.mockResolvedValue([
    { causeKind: 'source-event', sha: 'profile' },
    { causeKind: 'source-event', sha: 'note' },
    { causeKind: 'repository-init', sha: 'init' },
  ]);
  actions.botSchedules.mockResolvedValue([{ id: 'daily' }]);
  await render();
  await flush();
  await act(async () => controller.openChecklist());
  await flush();
  expect(actions.onboarding).toHaveBeenCalledWith(undefined, 'continue');
  expect(actions.memoryHistory).toHaveBeenCalledWith('dm-ada');
  expect(actions.messagingSnapshot).toHaveBeenCalledWith('ada');
  expect(actions.botSchedules).toHaveBeenCalledWith('ada');
  expect(itemState('conversation')).toBe('done');
  expect(itemState('memory')).toBe('done');
  expect(itemState('im')).toBe('todo');
  expect(itemState('schedule')).toBe('done');
});
it('starts the interface walkthrough from the checklist and ends it on the Bot-mode entry', async () => {
  const { render, controller } = harness('not-started');
  await render();
  await flush();
  await act(async () => controller.startTour());
  await flush();
  expect(controller.getSnapshot()).toMatchObject({ guideOpen: true, checklistOpen: false });
  expect(tour).toHaveBeenCalledOnce();
  const specs = tour.mock.calls[0]![0] as { selector: string }[];
  expect(specs.map((spec) => spec.selector)).toEqual([
    '[data-onboarding-welcome]',
    '[data-bh-tour="roster"]',
    '[data-bh-tour="inbox"]',
    '[data-bh-tour="bot-settings"]',
    '[data-bh-tour="topbar"]',
    '[data-bh-tour="composer"]',
    '[data-bh-tour="channel-sidebar"]',
    '[data-bh-tour="companion"]',
    '[data-bh-tour="bot-mode"]',
  ]);
  const options = tour.mock.calls[0]![1] as { onFinished(): void };
  await act(async () => {
    options.onFinished();
  });
  expect(controller.getSnapshot()).toMatchObject({ guideOpen: false, checklistOpen: true });
});
it('pauses the shared receipt when the checklist is closed and skips from its footer', async () => {
  const { actions, render, controller } = harness('not-started');
  await render();
  await flush();
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
  await flush();
  expect(actions.onboarding).toHaveBeenCalledWith(undefined, 'pause');
  expect(controller.getSnapshot().checklistOpen).toBe(false);
  await act(async () => controller.openChecklist());
  await flush();
  const skip = [...checklist()!.querySelectorAll('button')].find(
    (button) => button.textContent === zhTranslate('onboarding.checklist.skip'),
  );
  await act(async () => skip!.click());
  await flush();
  expect(actions.onboarding).toHaveBeenLastCalledWith(undefined, 'skip');
  expect(checklist()).toBeNull();
});
it('does not count a profile-only Memory commit as the Bot remembering something', async () => {
  const { actions, render, controller } = harness('paused', true);
  actions.memoryHistory.mockResolvedValue([
    { causeKind: 'source-event', sha: 'profile' },
    { causeKind: 'repository-init', sha: 'init' },
  ]);
  await render();
  await flush();
  await act(async () => controller.openChecklist());
  await flush();
  expect(actions.memoryGitCommitDiff).toHaveBeenCalledWith('dm-ada', 'profile');
  expect(actions.memoryGitCommitDiff).not.toHaveBeenCalledWith('dm-ada', 'init');
  expect(itemState('memory')).toBe('todo');
  actions.memoryWorkingChanges.mockResolvedValue([{ path: 'notes/preferences.md' }]);
  await act(async () => controller.refreshEvidence());
  await flush();
  expect(itemState('memory')).toBe('done');
});
it('shows one task per page in the mobile sheet and starts on the next open task', async () => {
  document.querySelector('nav')?.remove();
  const { render } = harness('not-started');
  await render();
  await flush();
  expect(checklist()?.dataset['placement']).toBe('sheet');
  expect(
    [...checklist()!.querySelectorAll<HTMLElement>('[data-item]')].map(
      (node) => node.dataset['item'],
    ),
  ).toEqual(['conversation']);
  const next = checklist()!.querySelector<HTMLButtonElement>(
    `[aria-label="${zhTranslate('onboarding.checklist.next')}"]`,
  )!;
  await act(async () => next.click());
  expect(itemState('sessions')).toBe('locked');
  expect(checklist()!.querySelectorAll('[data-item]')).toHaveLength(1);
});
it('walks from the Bot sessions list into DSH and remembers the jump for the DSH side', async () => {
  const { render, controller } = harness('paused', true);
  await render();
  await flush();
  await act(async () => controller.openChecklist());
  await flush();
  expect(itemState('sessions')).toBe('todo');
  const show = [...checklist()!.querySelectorAll('button')].find(
    (button) => button.textContent === zhTranslate('onboarding.checklist.sessions.action'),
  );
  await act(async () => show!.click());
  await flush();
  expect(controller.getSnapshot()).toMatchObject({ sessionsTourOpen: true, checklistOpen: false });
  const prefs = channelSidebarPrefs.getSnapshot();
  expect(prefs.collapsedSidebars).not.toContain('personabot:ada');
  expect(prefs.selectedTabs['personabot:ada']).toBe('conversation');
  expect(tour).toHaveBeenCalledOnce();
  const specs = tour.mock.calls[0]![0] as { selector: string }[];
  expect(specs.map((spec) => spec.selector)).toEqual([
    '[data-bh-tour="channel-sidebar"] [role="tab"][data-tab-id="conversation"]',
    '[data-bh-tour="channel-sidebar"] [data-sessions] button.bh-session-row:not(:disabled)',
  ]);
  expect(sessionStorage.getItem('botharness/onboarding/sessions-tour')).not.toBeNull();
  const sidebar = document.createElement('div');
  sidebar.dataset['bhTour'] = 'channel-sidebar';
  sidebar.innerHTML = '<div data-sessions=""><button class="bh-session-row">Task</button></div>';
  document.body.append(sidebar);
  const open = vi.fn();
  sidebar.querySelector('button')!.addEventListener('click', open);
  const options = tour.mock.calls[0]![1] as {
    doneLabel: string;
    doneIcon?: string;
    onFinished(): void;
    onClosed(): void;
  };
  expect(options).toMatchObject({
    doneLabel: zhTranslate('onboarding.tour.sessions.open'),
    doneIcon: 'next',
    progress: { offset: 0, total: 4 },
  });
  options.onFinished();
  expect(open).toHaveBeenCalledOnce();
  sidebar.remove();
  await act(async () => options.onClosed());
  expect(sessionStorage.getItem('botharness/onboarding/sessions-tour')).toBeNull();
  expect(controller.getSnapshot()).toMatchObject({ sessionsTourOpen: false, checklistOpen: true });
});
it('marks the sessions task done and reopens the checklist after returning from DSH', async () => {
  localStorage.setItem('botharness/onboarding/sessions-seen', '1');
  sessionStorage.setItem('botharness/onboarding/sessions-return', '1');
  const { render, controller } = harness('active', true);
  await render();
  await flush();
  await flush();
  expect(controller.getSnapshot().checklistOpen).toBe(true);
  expect(sessionStorage.getItem('botharness/onboarding/sessions-return')).toBeNull();
  expect(itemState('sessions')).toBe('done');
});
it('jumps straight to the current Bot session in DSH when the sidebar has no room', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })),
  );
  const { actions, bridge, render, controller } = harness('paused', true);
  const openSession = vi.fn();
  Object.assign(actions, {
    openSession,
    refreshSessions: vi.fn(async () => {
      store.setSessions({
        status: 'ready',
        error: undefined,
        items: [
          { sessionId: 'old', role: 'orchestrator', createdAt: '1' },
          { sessionId: 'live', role: 'orchestrator', createdAt: '2', currentOrchestrator: true },
        ],
      });
    }),
  });
  await render();
  await flush();
  await act(async () => onboardingFor(bridge).startSessionsTour());
  expect(openSession).toHaveBeenCalledWith('live');
  expect(sessionStorage.getItem('botharness/onboarding/sessions-tour')).toMatch(/:0$/);
  expect(controller.getSnapshot().sessionsTourOpen).toBe(false);
  expect(tour).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it.each([
  ['active', 1],
  ['paused', 0],
] as const)(
  'reopens an unfinished layout tour on Bot-mode entry only while it is %s',
  async (tutorial, tours) => {
    localStorage.setItem('botharness/onboarding/intro-v1/overlay', '1');
    const { actions, render } = harness(tutorial, false, { version: 2, done: false });
    await render();
    await flush();
    expect(actions.onboarding).not.toHaveBeenCalledWith(undefined, 'continue');
    expect(tour).toHaveBeenCalledTimes(tours);
  },
);

it('refreshes the onboarding receipt on a Host event and reconnect', async () => {
  vi.useFakeTimers();
  const events = resourceEvents();
  const { actions, render, controller } = harness('paused');
  try {
    await render();
    await act(async () => vi.advanceTimersByTimeAsync(30));
    const initial = actions.onboarding.mock.calls.length;
    actions.onboarding.mockResolvedValue({
      ...controller.getSnapshot().receipt!,
      completed: true,
    });
    await act(async () => vi.advanceTimersByTimeAsync(5_100));
    expect(actions.onboarding).toHaveBeenCalledTimes(initial);
    expect(controller.getSnapshot().receipt?.completed).toBe(false);
    await act(async () => {
      events.emit('onboarding');
      await vi.advanceTimersByTimeAsync(30);
    });
    expect(controller.getSnapshot().receipt?.completed).toBe(true);
    await act(async () => {
      events.reconnect();
      await vi.advanceTimersByTimeAsync(30);
    });
    expect(actions.onboarding).toHaveBeenCalledTimes(initial + 2);
  } finally {
    events.dispose();
    vi.useRealTimers();
  }
});
