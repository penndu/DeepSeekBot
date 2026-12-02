// @vitest-environment jsdom
import { DEFAULT_HOST_LOOK } from '@botharness/host-client/ui/design/host-look';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const here = vi.hoisted(() => ({ value: {} as { id?: string; name?: string } }));
vi.mock('../src/client/this-host.js', () => ({
  useThisHost: () => here.value,
  getThisHost: () => here.value,
}));
vi.mock('../src/client/team-state.js', () => ({
  useTeamMember: () => false,
  useTeamMode: () => ({ viewer: { owner: true, permissions: [] } }),
  refreshTeamMode: async () => {},
}));
vi.mock('../src/client/host-looks.js', () => ({
  useHostLook: (hostId: string | undefined) =>
    hostId === 'studio' ? { ...DEFAULT_HOST_LOOK, name: '工作站' } : DEFAULT_HOST_LOOK,
}));
vi.mock('../src/client/target-name.js', () => ({
  TargetName: ({ hostId, name }: { hostId: string; name: string }) =>
    hostId === 'studio' ? '工作站' : name,
}));
vi.mock('../src/client/settings-environment.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  EnvironmentSwitcher: ({ onChange }: { onChange(hostId: string): void }) =>
    createElement('button', { 'data-env': 'studio', onClick: () => onChange('studio') }),
  RemoteEnvironmentSection: ({ section }: { section: string }) =>
    createElement('p', { 'data-remote-section': section }),
}));
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  useModalLayer: () => undefined,
}));

import { BotSettings, BotSettingsView } from '../src/client/bot-settings.js';
import type { SettingsEnvironments } from '../src/client/settings-environment.js';
import { zhTranslate } from '../src/client/locale.js';

const ROWS = [{ id: 'models', order: 10, label: '模型与运行' }];

it('names a remote Host by the name this device shows for it', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const snapshot = {
    hosts: [{ host: { hostId: 'studio', hostName: 'system-name' } }],
    avatars: new Map(),
    tab: '',
  } as unknown as ReturnType<SettingsEnvironments['getSnapshot']>;
  const environments = {
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    client: () => undefined,
    notifications: {} as SettingsEnvironments['notifications'],
  } as SettingsEnvironments;
  const settings = new BotSettings();
  await act(async () =>
    root.render(
      createElement(BotSettingsView, {
        botSettings: settings,
        sections: {
          getSnapshot: () => ROWS,
          subscribe: () => () => undefined,
        },
        environments,
        t: zhTranslate,
        renderSlot: (() => null) as never,
      }),
    ),
  );
  await act(async () => settings.open('models'));
  await act(async () => document.querySelector<HTMLButtonElement>('[data-env="studio"]')!.click());
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('保存在 工作站');
  const labels = [...document.querySelectorAll('nav button')].map((node) => node.textContent);
  expect(labels).toContain('通知 · 工作站');
  expect(labels.join()).not.toContain('system-name');
  await act(async () => root.unmount());
  container.remove();
});

it('tells two Hosts with the same name apart in the Saved on line', async () => {
  here.value = { id: 'local-a1f3', name: 'same-box' };
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const snapshot = {
    hosts: [{ host: { hostId: 'remote-b7c9', hostName: 'same-box' } }],
    avatars: new Map(),
    tab: '',
  } as unknown as ReturnType<SettingsEnvironments['getSnapshot']>;
  const environments = {
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    client: () => undefined,
    notifications: {} as SettingsEnvironments['notifications'],
  } as SettingsEnvironments;
  const settings = new BotSettings();
  await act(async () =>
    root.render(
      createElement(BotSettingsView, {
        botSettings: settings,
        sections: { getSnapshot: () => ROWS, subscribe: () => () => undefined },
        environments,
        t: zhTranslate,
        renderSlot: (() => null) as never,
      }),
    ),
  );
  await act(async () => settings.open('models'));
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe(
    '保存在 same-box · a1f3',
  );
  await act(async () => root.unmount());
  container.remove();
});
