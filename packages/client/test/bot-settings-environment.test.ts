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
    onChange,
  }: {
    here: { hostId: string; name: string };
    remotes: { hostId: string; name: string }[];
    onChange(hostId: string): void;
  }) =>
    createElement(
      'div',
      { 'data-switcher': '' },
      [here, ...remotes].map((option) =>
        createElement('button', {
          key: option.hostId,
          'data-env': option.hostId,
          onClick: () => onChange(option.hostId),
        }),
      ),
    ),
  RemoteEnvironmentSection: ({ section }: { section: string }) =>
    createElement('p', { 'data-remote-section': section }),
}));
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  useModalLayer: () => undefined,
}));

import { BOT_SETTINGS_SECTIONS, BotSettings, BotSettingsView } from '../src/client/bot-settings.js';
import type { SettingsEnvironments } from '../src/client/settings-environment.js';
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

function environments(): SettingsEnvironments {
  const snapshot = {
    hosts: [{ host: { hostId: 'studio', hostName: 'Studio' } }],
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

function mount(settings: BotSettings): void {
  const sections = { getSnapshot: () => ROWS, subscribe: () => () => undefined };
  const known = environments();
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
