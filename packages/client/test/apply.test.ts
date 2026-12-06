import assert from 'node:assert/strict';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const stub = () => null;
  return {
    ...(await import('./primitive-mocks.js')).shellPrimitives(),

    IconTriangleRightFill14: stub,

    MarkdownText: stub,

    StateDot: stub,

    relativeTime: () => ({ unit: 'now', n: 0 }),
  };
});

const viewport = vi.hoisted(() => ({ windowClass: 'expanded' as WindowClass }));
vi.mock('../src/client/ds/window-class.js', async (original) => ({
  ...(await original<typeof import('../src/client/ds/window-class.js')>()),
  getWindowClass: () => viewport.windowClass,
  subscribeWindowClass: () => () => undefined,
}));

import { apply, PANEL_ID } from '../src/client/index.js';
import type { WindowClass } from '../src/client/ds/window-class.js';
import { store } from '../src/client/store.js';
import { WindowCompanions } from '../src/client/window-companions.js';
import * as environments from '../src/client/environment-panel.js';
import * as docking from '../src/client/dock-panels.js';
import * as accountEnvironments from '../src/client/account-environments.js';
import * as ownerSources from '../src/client/remote-hosts.js';
import * as compatibility from '../src/client/host-compatibility.js';

interface Spec {
  name: string;
  id?: string;
  key?: string;
  priority?: number;
  order?: number;
  label?: string;
  inject?: () => unknown;
  children?: Record<string, unknown>;
}

interface FakeScope {
  getSnapshot(): {
    status: 'ready';
    value: {
      motionPreference: 'system';
      sortMode: 'updated';
      sortModes: Record<string, never>;
    };
    user: Record<string, never>;
    writable: boolean;
    mode: 'host';
  };
  subscribe(listener: () => void): () => void;
  set(field: string, value: unknown): Promise<void>;
  mutate(ops: readonly unknown[]): Promise<void>;
}

function fakeScope(): FakeScope {
  return {
    getSnapshot: () => ({
      status: 'ready',
      value: {
        botIcon: 'mascot' as const,
        autoAcceptGroupInvites: true,
        assignmentConcurrencyLimit: 3,
        developerMode: false,
        motionPreference: 'system',
        sortMode: 'updated',
        sortModes: {},
      },
      user: {},
      writable: true,
      mode: 'host',
    }),
    subscribe: () => () => undefined,
    set: async () => undefined,
    mutate: async () => undefined,
  };
}

function createScoped(specs: Spec[], disposed: Spec[], withSettings = false, withPanelInfo = true) {
  const scoped: Record<string, unknown> = {
    shortcuts: {
      register: () => () => undefined,
      config: { getSnapshot: () => ({ status: 'loading' }), subscribe: () => () => undefined },
      catalog: { getSnapshot: () => [], subscribe: () => () => undefined },
    },
    slots: {
      inject: (_name: string, callback: () => unknown) => callback(),
      register: (spec: Spec) => {
        specs.push(spec);
        return () => {
          disposed.push(spec);
        };
      },
    },
    remote: {
      session: {
        canOpenWorkspacePath: async () => ({ ok: true, value: false }),
        workspacePathApplications: async () => ({ ok: true, value: [] }),
        openWorkspacePath: async () => ({ ok: true, value: { opened: true } }),
      },
    },
    connection: {
      rpc: {
        call: async () => ({ ok: true, value: { bots: [], channels: [] } }),
      },
    },
    layout: {
      selectPanel: () => undefined,
      ...(withPanelInfo
        ? {
            panelInfo: {
              getSnapshot: () => ({ activePanelId: null }),
              subscribe: () => () => undefined,
            },
          }
        : {}),
    },
    inputTriggers: {
      registerSource: () => () => undefined,
    },
    uiConversation: {
      events: { register: () => () => undefined },
    },
    locale: {
      register: () => () => undefined,
      bind: () => (key: string) => key,
      subscribe: () => () => undefined,
      getSnapshot: () => ({ active: 'zh' }),
    },
    provide: () => () => undefined,
    on: () => () => undefined,
    effect: (callback: () => unknown) => {
      callback();
      return () => undefined;
    },
    inject: (_deps: string[], callback: (ctx: unknown) => unknown) => {
      if (withSettings) {
        callback({ ...scoped, configForms: { get: () => fakeScope() } });
      }
      return () => undefined;
    },
  };
  return scoped;
}

function dictionaryLocale() {
  const listeners = new Set<() => void>();
  const dictionaries = new Map<string, Record<string, Record<string, string>>>();
  let active = 'zh';
  const publish = (): void => {
    for (const listener of [...listeners]) listener();
  };
  return {
    register(ns: string, locales: Record<string, Record<string, string>>) {
      dictionaries.set(ns, locales);
      publish();
      return () => {
        dictionaries.delete(ns);
        publish();
      };
    },
    bind: (ns: string) => (key: string) => dictionaries.get(ns)?.[active]?.[key] ?? key,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => ({ active }),
    switchTo(next: string) {
      active = next;
      publish();
    },
  };
}

describe('client apply', () => {
  it.each([
    ['0.2.4-alpha.1', false, 'unsupported-dsh-version'],
    ['0.2.3-alpha.3', true, 'plugin-not-loaded'],
  ] as const)(
    'stops roster startup on %s when Channels are unavailable',
    async (dshVersion, supported, code) => {
      const readCompatibility = vi
        .spyOn(compatibility, 'readLocalHostCompatibility')
        .mockResolvedValue({ dshVersion, supported });
      const call = vi.fn(async (_channel: string, endpoint: string) => {
        if (endpoint === 'botharness/list')
          throw new Error('transport failure for /api/botharness/list: HTTP 404');
        return { ok: true, value: { bots: [], channels: [] } };
      });
      const mountLive = vi.fn();
      const ctx = {
        ...createScoped([], []),
        connection: { rpc: { call } },
        effect(effect: () => unknown, name?: string) {
          if (name?.includes('live subscription') || name?.includes('activity subscription'))
            mountLive();
          else effect();
        },
      };
      try {
        apply(ctx as never);
        await vi.waitFor(() => expect(store.getSnapshot().error).toEqual({ code, dshVersion }));
        expect(call.mock.calls.some(([, endpoint]) => endpoint === 'botharness/list')).toBe(true);
        expect(readCompatibility).toHaveBeenCalledTimes(1);
        expect(mountLive).not.toHaveBeenCalled();
      } finally {
        store.setRosterStatus('idle', undefined);
        readCompatibility.mockRestore();
      }
    },
  );

  it.each(['member', 'admin'])('does not register Owner environments in the %s page', (role) => {
    vi.stubGlobal('__DSH_REMOTE_ACCESS__', { owner: false, role });
    const create = vi.spyOn(environments, 'createEnvironmentPanel');
    const dock = vi.spyOn(docking, 'createDockPanelRegistry');
    const coordinator = vi.spyOn(accountEnvironments, 'startAccountEnvironments');
    const remote = vi.spyOn(ownerSources, 'remoteHosts');
    try {
      store.setMode('dsh');
      const registrations: Spec[] = [];
      apply(createScoped(registrations, []) as never);
      expect(create).not.toHaveBeenCalled();
      expect(coordinator).not.toHaveBeenCalled();
      expect(remote).not.toHaveBeenCalled();
      const registry = dock.mock.results[0];
      if (registry?.type !== 'return') throw new Error('Dock registry unavailable');
      const ids = registry.value.panels().map((panel) => panel.id);
      expect(ids).not.toContain('environments');
      expect(ids).toContain('activity-center');
      expect(ids).toContain('bot-market');
      expect(registrations.some((spec) => spec.id === PANEL_ID)).toBe(true);
    } finally {
      create.mockRestore();
      dock.mockRestore();
      coordinator.mockRestore();
      remote.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it('keeps canonical Activity health independent of floating companion failures and removal', async () => {
    const streams: EventTarget[] = [];
    vi.stubGlobal('fetch', async () => Response.json({ profileId: 'qa' }));
    vi.stubGlobal(
      'EventSource',
      class extends EventTarget {
        constructor() {
          super();
          streams.push(this);
        }
        close() {}
      },
    );
    store.setMode('dsh');
    store.setActivitySync('live');
    const calls = vi.spyOn(store, 'setActivitySync');
    const specs: Spec[] = [];
    let companion: WindowCompanions | undefined;
    try {
      apply(createScoped(specs, []) as never);
      const value = specs.find((spec) => spec.id === 'botharness-window-companion')?.inject?.();
      if (
        typeof value !== 'object' ||
        value === null ||
        !('companion' in value) ||
        !(value.companion instanceof WindowCompanions)
      )
        throw new Error('Companion overlay unavailable');
      companion = value.companion;
      await vi.waitFor(() => expect(companion!.getSnapshot().ready).toBe(true));
      store.setRosterStatus('loading', undefined);
      calls.mockClear();
      companion.select('ada');
      await vi.waitFor(() => expect(streams).toHaveLength(1));
      streams[0]!.dispatchEvent(new Event('error'));
      companion.get('ada')!.reading(true);
      companion.get('ada')!.configure({ walking: false });
      expect(calls.mock.calls).toEqual([]);
      store.setActivitySync('stale');
      calls.mockClear();
      companion.remove('ada');
      expect(store.getSnapshot().activitySync).toBe('stale');
      expect(calls.mock.calls).toEqual([]);
    } finally {
      companion?.dispose();
      calls.mockRestore();
      store.setActivitySync('live');
      vi.unstubAllGlobals();
    }
  });
  it('registers the bot-mode entry, the main panel, and the mode shadows', () => {
    store.setMode('dsh');
    const registrations: Spec[] = [];
    const disposed: Spec[] = [];
    apply(createScoped(registrations, disposed) as never);
    expect(
      registrations.find((spec) => spec.id === 'botharness-bot-session-folders'),
    ).toMatchObject({
      name: 'shell.overlay',
      locale: 'botharness',
      inject: expect.any(Function),
    });
    expect(registrations.find((spec) => spec.id === 'botharness-window-companion')).toMatchObject({
      name: 'shell.overlay',
      id: 'botharness-window-companion',
      locale: 'botharness',
      inject: expect.any(Function),
    });
    expect(registrations.find((spec) => spec.id === 'botharness-bot-settings')).toMatchObject({
      name: 'shell.overlay',
      id: 'botharness-bot-settings',
    });
    expect(registrations.find((spec) => spec.id === 'botharness-shortcut-help')).toBeUndefined();
    const marker = registrations.find((spec) => spec.name === 'conversation.chat.node');
    expect(marker).toMatchObject({ key: 'botharness-model-switch', locale: 'botharness' });
    const modeRegistrations = () =>
      registrations.filter(
        (spec) => spec.name !== 'shell.overlay' && spec.name !== 'conversation.chat.node',
      );
    const specs = modeRegistrations();

    expect(specs.map((spec) => spec.name)).toEqual([
      'sidebar.panellist',
      'main',
      'conversation.session.header.actions',
      'sidebar.session.row.leading',
      'sidebar.workspaces.session.menu.item',
    ]);
    expect(specs[0]).toMatchObject({
      id: PANEL_ID,
      order: 10,
      label: expect.any(Function),
      locale: 'botharness',
    });
    expect(specs[1]).toMatchObject({ key: PANEL_ID });

    expect(specs[2]).toMatchObject({
      name: 'conversation.session.header.actions',
      id: 'botharness-return-to-bot',
      order: 15,
      locale: 'botharness',
    });
    expect(specs[3]).toMatchObject({
      name: 'sidebar.session.row.leading',
      id: 'botharness-session-owner-avatar',
      order: 20,
      locale: 'botharness',
    });
    expect(specs[4]).toMatchObject({
      name: 'sidebar.workspaces.session.menu.item',
      id: 'botharness-return-to-bot-menu',
      order: 500,
      locale: 'botharness',
    });

    store.setMode('bot');
    specs.splice(0, specs.length, ...modeRegistrations());
    expect(specs.map((spec) => spec.name)).toEqual([
      'sidebar.panellist',
      'main',
      'conversation.session.header.actions',
      'sidebar.session.row.leading',
      'sidebar.workspaces.session.menu.item',
      'sidebar',
      'sidebar.workspaces',
      'main',
    ]);
    expect(specs[6]).toMatchObject({
      name: 'sidebar.workspaces',
      priority: -101,
      locale: 'botharness',
    });
    expect(specs[7]).toMatchObject({ name: 'main', key: 'conversation', priority: -101 });

    store.setMode('dsh');
    expect(disposed.map((spec) => spec.name)).toEqual(['sidebar', 'sidebar.workspaces', 'main']);
    expect(disposed).not.toContain(marker);
    for (const overlay of registrations.filter((spec) => spec.name === 'shell.overlay'))
      expect(disposed).not.toContain(overlay);
  });

  it('shadows the whole sidebar at -2 in desktop Bot mode and returns it on exit', () => {
    store.setMode('dsh');
    try {
      const registrations: Spec[] = [];
      const disposed: Spec[] = [];
      apply(createScoped(registrations, disposed) as never);
      expect(registrations.some((spec) => spec.name === 'sidebar')).toBe(false);

      store.setMode('bot');
      const sidebar = registrations.find((spec) => spec.name === 'sidebar');
      expect(sidebar).toMatchObject({ name: 'sidebar', priority: -2, locale: 'botharness' });
      expect(sidebar?.inject?.()).toMatchObject({
        exitBotMode: expect.any(Function),
        toggleSidebar: expect.any(Function),
        openBotSettings: expect.any(Function),
      });

      store.setMode('dsh');
      expect(disposed.map((spec) => spec.name)).toContain('sidebar');
    } finally {
      store.setMode('dsh');
    }
  });

  it.each(['compact', 'medium'] as const)(
    'keeps the native sidebar slots unshadowed at %s width',
    (windowClass) => {
      viewport.windowClass = windowClass;
      try {
        const registrations: Spec[] = [];
        apply(createScoped(registrations, []) as never);
        store.setMode('bot');
        expect(registrations.some((spec) => spec.name === 'sidebar')).toBe(false);
        expect(registrations.some((spec) => spec.name === 'sidebar.workspaces')).toBe(false);
      } finally {
        store.setMode('dsh');
        viewport.windowClass = 'expanded';
      }
    },
  );

  it('registers Bot Settings on the overlay and its sections only while configForms is served', () => {
    store.setMode('dsh');
    const specs: Spec[] = [];
    const disposed: Spec[] = [];
    apply(createScoped(specs, disposed, true) as never);

    expect(specs.find((spec) => spec.id === 'botharness-bot-settings')).toMatchObject({
      name: 'shell.overlay',
      locale: 'botharness',
      inject: expect.any(Function),
      children: { 'botharness.settings.section': { kind: 'list', scope: 'root' } },
    });
    const sections = specs.filter((spec) => spec.name === 'botharness.settings.section');
    expect(sections.map(({ id, order }) => ({ id, order }))).toEqual([
      { id: 'account', order: 55 },
      { id: 'general', order: 56 },
      { id: 'appearance', order: 5 },
      { id: 'notifications', order: 21 },
      { id: 'shortcuts', order: 22 },
      { id: 'model-providers', order: 9 },
      { id: 'models', order: 10 },
      { id: 'model-presets', order: 8 },
      { id: 'auto-approval', order: 15 },
      { id: 'prompts', order: 16 },
      { id: 'connectors', order: 19 },
      { id: 'voice', order: 17 },
      { id: 'messaging', order: 20 },
      { id: 'im-apps', order: 18 },
      { id: 'im-defaults', order: 18 },
      { id: 'im-collaboration', order: 18 },
      { id: 'companions', order: 40 },
      { id: 'team', order: 45 },
      { id: 'devices', order: 44 },
      { id: 'usage', order: 48 },
      { id: 'data-privacy', order: 50 },
      { id: 'advanced', order: 60 },
      { id: 'about', order: 70 },
    ]);
    for (const section of sections) {
      expect(section).toMatchObject({ locale: 'botharness', label: expect.any(Function) });
      expect(section.inject).toBeTypeOf('function');
    }

    const native = specs.find((spec) => spec.name === 'settings.section');
    expect(native).toMatchObject({ id: 'botharness', order: 25, locale: 'botharness' });
    expect(native?.children).toBeUndefined();
    expect(native?.label).toBeTypeOf('function');

    const withoutSettings: Spec[] = [];
    apply(createScoped(withoutSettings, []) as never);
    expect(withoutSettings.some((spec) => spec.name === 'settings.section')).toBe(false);
    expect(withoutSettings.some((spec) => spec.name === 'botharness.settings.section')).toBe(false);
    expect(withoutSettings.some((spec) => spec.id === 'botharness-bot-settings')).toBe(true);
  });

  it('opens Bot Settings from each entry point at its section', () => {
    store.setMode('dsh');
    const specs: Spec[] = [];
    apply(createScoped(specs, [], true) as never);
    const inject = (spec: Spec | undefined): unknown => {
      assert.ok(
        spec?.inject,
        `Expected an injection for ${spec?.id ?? spec?.name ?? 'the missing slot'}`,
      );
      return spec.inject();
    };
    const overlay = specs.find((spec) => spec.id === 'botharness-bot-settings');
    const { botSettings } = inject(overlay) as {
      botSettings: { getSnapshot(): { open: boolean; sectionId?: string }; close(): void };
    };
    const panel = specs.find((spec) => spec.name === 'sidebar.panellist');
    (inject(panel) as { openSettings(): void }).openSettings();
    expect(botSettings.getSnapshot().open).toBe(true);

    botSettings.close();
    const companion = specs.find((spec) => spec.id === 'botharness-window-companion');
    (inject(companion) as { openSettings(): void }).openSettings();
    expect(botSettings.getSnapshot()).toMatchObject({
      open: true,
      sectionId: 'companions',
      pairPhone: false,
    });

    botSettings.close();
    const main = specs.find((spec) => spec.name === 'main' && spec.key === PANEL_ID);
    (inject(main) as { telemetryNotice: { openSettings(): void } }).telemetryNotice.openSettings();
    expect(botSettings.getSnapshot()).toMatchObject({
      open: true,
      sectionId: 'data-privacy',
      pairPhone: false,
    });

    botSettings.close();
    const native = specs.find((spec) => spec.name === 'settings.section');
    (inject(native) as { openBotSettings(): void }).openBotSettings();
    expect(botSettings.getSnapshot().open).toBe(true);
  });

  it('keeps Dock panels registered when another plugin registers a dictionary (#6247)', () => {
    store.setMode('dsh');
    const dock = vi.spyOn(docking, 'createDockPanelRegistry');
    const locale = dictionaryLocale();
    try {
      apply({ ...createScoped([], []), locale } as never);
      const registry = dock.mock.results[0];
      if (registry?.type !== 'return') throw new Error('Dock registry unavailable');
      const panel = (id: string) => registry.value.panels().find((entry) => entry.id === id);
      const team = panel('team-workbench');
      const activity = panel('activity-center');
      expect(team?.title).toBe('Team');
      expect(activity?.title).toBe('活动');

      locale.register('another-plugin', { zh: { title: '其他' }, en: { title: 'Other' } });
      expect(panel('team-workbench')).toBe(team);
      expect(panel('activity-center')).toBe(activity);

      locale.switchTo('en');
      expect(panel('team-workbench')).not.toBe(team);
      expect(panel('activity-center')?.title).toBe('Activity');
    } finally {
      dock.mockRestore();
    }
  });

  it('boots without the panelInfo facet, skipping view-persist', () => {
    store.setMode('dsh');
    const specs: Spec[] = [];
    const disposed: Spec[] = [];
    expect(() => apply(createScoped(specs, disposed, false, false) as never)).not.toThrow();
    expect(specs.map((spec) => spec.name)).toContain('sidebar.panellist');
    expect(specs.map((spec) => spec.name)).toContain('main');
  });
});
