// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/client/team-state.js', () => ({
  useTeamMember: () => false,
  useTeamMode: () => ({ viewer: { owner: true, permissions: [] } }),
  refreshTeamMode: async () => {},
}));
vi.mock('../src/client/target-name.js', () => ({
  TargetName: ({ name }: { name: string }) => name,
}));
vi.mock('../src/client/settings-environment.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  EnvironmentSwitcher: ({
    here,
    remotes,
    value,
    onChange,
    onJoin,
  }: {
    here: { hostId: string; name: string };
    remotes: { hostId: string; name: string }[];
    value: string;
    onChange(hostId: string): void;
    onJoin?: () => void;
  }) =>
    createElement('div', { 'data-switcher': value }, [
      ...[here, ...remotes].map((option) =>
        createElement('button', {
          key: option.hostId,
          'data-env': option.hostId,
          onClick: () => onChange(option.hostId),
        }),
      ),
      onJoin === undefined
        ? null
        : createElement('button', { key: 'join', 'data-env': 'join', onClick: onJoin }),
    ]),
  RemoteEnvironmentSection: ({ section }: { section: string }) =>
    createElement('p', { 'data-remote-section': section }),
}));
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  useModalLayer: () => undefined,
}));

import { BOT_SETTINGS_SECTIONS, BotSettings, BotSettingsView } from '../src/client/bot-settings.js';
import type { SettingsEnvironments } from '../src/client/settings-environment.js';
import { hostSettingsDrafts } from '../src/client/host-settings-drafts.js';
import { zhTranslate } from '../src/client/locale.js';

const ROWS = Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({ id, order, label: id }));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});

function environments(paired = true): SettingsEnvironments {
  const snapshot = {
    hosts: paired ? [{ host: { hostId: 'studio', hostName: 'Studio' } }] : [],
    avatars: new Map(),
    tab: '',
  } as unknown as ReturnType<SettingsEnvironments['getSnapshot']>;
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    client: () => undefined,
    notifications: {} as SettingsEnvironments['notifications'],
  } as SettingsEnvironments;
}

function mount(settings: BotSettings, paired = true): void {
  const sections = { getSnapshot: () => ROWS, subscribe: () => () => undefined };
  const known = environments(paired);
  act(() =>
    root.render(
      createElement(BotSettingsView, {
        botSettings: settings,
        sections,
        environments: known,
        t: zhTranslate,
        renderSlot: ((_name: string, _owner: unknown, options?: { only?: string }) =>
          createElement('p', { 'data-section': options?.only })) as never,
      }),
    ),
  );
}

async function click(selector: string): Promise<void> {
  await act(async () => document.querySelector<HTMLButtonElement>(selector)?.click());
}

function shown(): string | null {
  return (
    document.querySelector('[data-section]')?.getAttribute('data-section') ??
    document.querySelector('[data-remote-section]')?.getAttribute('data-remote-section') ??
    null
  );
}

it('returns from a remote Host’s notifications to this device’s notifications', async () => {
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  await click('[data-settings-section="environment-notifications"]');
  expect(shown()).toBe('environment-notifications');
  await click('[data-env="local"]');
  expect(shown()).toBe('notifications');
});

it('keeps the same page when switching Host and falls back to Models without a twin', async () => {
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open('auto-approval'));
  await click('[data-env="studio"]');
  expect(shown()).toBe('environment-approvals');
  await click('[data-env="local"]');
  expect(shown()).toBe('auto-approval');
  await click('[data-env="studio"]');
  await click('[data-settings-section="environment-usage"]');
  await click('[data-env="local"]');
  expect(shown()).toBe('models');
  await click('[data-settings-section="appearance"]');
  await click('[data-env="studio"]');
  expect(shown()).toBe('appearance');
});

it('shows the environment picker at the top of the Host group even with one Host', async () => {
  const join = vi.fn();
  const settings = new BotSettings(join);
  mount(settings, false);
  act(() => settings.open('models'));
  const picker = document.querySelector('nav [data-settings-environment] [data-switcher]');
  expect(picker).not.toBeNull();
  expect(document.querySelectorAll('[data-switcher]')).toHaveLength(1);
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('保存在 本机');
  await click('[data-env="join"]');
  expect(join).toHaveBeenCalledOnce();
  expect(settings.getSnapshot().open).toBe(false);
});

it('opens Settings for a Host on the page that matches the one last viewed', () => {
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open('auto-approval'));
  act(() => settings.close());
  act(() => settings.openHost({ hostId: 'studio', hostName: 'Studio' }));
  expect(shown()).toBe('environment-approvals');
  act(() => settings.select('environment-prompts'));
  act(() => settings.openHost());
  expect(shown()).toBe('prompts');
  act(() => settings.select('environment-usage'));
  act(() => settings.openHost());
  expect(shown()).toBe('models');
  act(() => settings.select('appearance'));
  act(() => settings.openHost({ hostId: 'studio', hostName: 'Studio' }));
  expect(shown()).toBe('appearance');
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
});

it('switches to this Host on purpose when a local page is requested from a remote one', async () => {
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  act(() => settings.open('data-privacy'));
  expect(shown()).toBe('data-privacy');
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('local');
  await click('[data-env="studio"]');
  let dirty = true;
  const release = hostSettingsDrafts.register('studio', {
    dirty: () => dirty,
    save: async () => true,
    discard: () => {
      dirty = false;
    },
  });
  try {
    await act(async () => settings.open('voice'));
    expect(document.body.textContent).toContain('保存并切换');
    const button = (label: string) =>
      [...document.querySelectorAll('button')].find((node) => node.textContent === label);
    await act(async () => button('取消')?.click());
    expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
    expect(shown()).toBe('environment-storage');
    await act(async () => settings.open('voice'));
    await act(async () => button('放弃更改')?.click());
    expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('local');
    expect(shown()).toBe('voice');
  } finally {
    release();
  }
});

async function remotePage(connection: Record<string, unknown>, retryNow = vi.fn()) {
  const actual = await vi.importActual<typeof import('../src/client/settings-environment.js')>(
    '../src/client/settings-environment.js',
  );
  const remote = { host: { hostId: 'studio', hostName: 'Studio' }, snapshot: { connection } };
  const offline = {
    getSnapshot: () => ({ hosts: [remote], avatars: new Map(), tab: '' }),
    subscribe: () => () => undefined,
    client: () => ({ retryNow }),
    notifications: {},
  } as unknown as SettingsEnvironments;
  act(() =>
    root.render(
      createElement(actual.RemoteEnvironmentSection, {
        environments: offline,
        hostId: 'studio',
        name: 'Studio',
        section: 'environment-storage',
        t: zhTranslate,
      }),
    ),
  );
  return [...container.querySelectorAll('button')].find(
    (node) => node.textContent === zhTranslate('environment.reconnect'),
  );
}

it('offers Reconnect on a remote page while that Host is offline', async () => {
  const retryNow = vi.fn();
  const button = await remotePage(
    { status: 'unreachable', route: 'lan', attempt: 2, reason: 'x' },
    retryNow,
  );
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Studio');
  await act(async () => button?.click());
  expect(retryNow).toHaveBeenCalledWith('manual_retry');
});

it('shows progress while reconnecting and no Reconnect where retrying cannot work', async () => {
  expect(await remotePage({ status: 'reconnecting', route: 'lan', attempt: 1 })).toBeUndefined();
  expect(container.textContent).toContain(zhTranslate('environment.reconnecting'));
  for (const code of [
    'sign-in-required',
    'device-revoked',
    'device-unknown',
    'device-credential-missing',
    'host-key-changed',
    'member-suspended',
  ])
    expect(
      await remotePage({ status: 'refused', route: 'connect', code, reason: 'x' }),
      code,
    ).toBeUndefined();
  expect(await remotePage({ status: 'stopped', route: 'connect' })).toBeUndefined();
});

it('shows where a page saves as a chip with the Host name', async () => {
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  const chip = document.querySelector('[data-settings-scope] [data-save-target]');
  expect(chip?.getAttribute('data-save-target')).toBe('studio');
  expect(chip?.textContent).toBe('Studio');
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('保存在 Studio');
  await click('[data-settings-section="appearance"]');
  expect(document.querySelector('[data-settings-scope] [data-save-target]')).toBeNull();
});
