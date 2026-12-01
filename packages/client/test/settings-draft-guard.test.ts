// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const editor = vi.hoisted(() => ({ dirty: false, mounts: 0, unmounts: 0 }));
vi.mock('../src/client/team-state.js', () => ({
  useTeamMember: () => false,
  useTeamMode: () => undefined,
  currentTeamMode: () => undefined,
  isolateTeamIdentity: () => undefined,
  refreshTeamMode: async () => {},
}));
vi.mock('../src/client/target-name.js', () => ({
  TargetName: ({ name }: { name: string }) => name,
}));
vi.mock('../src/client/settings-environment.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  EnvironmentSwitcher: ({ value }: { value: string }) =>
    createElement('div', { 'data-switcher': value }),
  RemoteEnvironmentSection: ({ hostId, section }: { hostId: string; section: string }) =>
    createElement(Editor, { hostId, section }),
}));
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  useModalLayer: () => undefined,
}));

import { BOT_SETTINGS_SECTIONS, BotSettings, BotSettingsView } from '../src/client/bot-settings.js';
import { hostSettingsDrafts } from '../src/client/host-settings-drafts.js';
import { useMountedResource } from '../src/client/mounted-resource.js';
import { zhTranslate } from '../src/client/locale.js';
import type { SettingsEnvironments } from '../src/client/settings-environment.js';
import type { SettingsPins } from '../src/client/settings-home.js';

function Editor({ hostId, section }: { hostId: string; section: string }) {
  const mount = useMountedResource<HTMLElement>(() => {
    if (section !== 'environment-models') return;
    editor.mounts += 1;
    const release = hostSettingsDrafts.register(hostId, {
      dirty: () => editor.dirty,
      save: async () => {
        editor.dirty = false;
        return true;
      },
      discard: () => {
        editor.dirty = false;
      },
    });
    return () => {
      editor.unmounts += 1;
      editor.dirty = false;
      release();
    };
  }, [hostId, section]);
  return createElement('p', { ref: mount, 'data-remote-section': section });
}

const ROWS = Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({ id, order, label: id }));
const NO_PINS: readonly string[] = [];
const pins: SettingsPins = {
  getSnapshot: () => NO_PINS,
  subscribe: () => () => undefined,
  set: () => undefined,
};
const remoteClient = {
  getSnapshot: () => ({ connection: { status: 'connected' } }),
  subscribe: () => () => undefined,
};
const studio = { hostId: 'studio', hostName: 'Studio' };
const attic = { hostId: 'attic', hostName: 'Attic' };
const snapshot = {
  hosts: [{ host: studio }, { host: attic }],
  avatars: new Map(),
  tab: '',
} as unknown as ReturnType<SettingsEnvironments['getSnapshot']>;
const environments = {
  getSnapshot: () => snapshot,
  subscribe: () => () => undefined,
  client: () => remoteClient,
  notifications: {},
} as unknown as SettingsEnvironments;

let root: Root;

beforeEach(() => {
  Object.assign(editor, { dirty: false, mounts: 0, unmounts: 0 });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});

async function editing(withPins: boolean): Promise<BotSettings> {
  const settings = new BotSettings();
  const sections = { getSnapshot: () => ROWS, subscribe: () => () => undefined };
  act(() =>
    root.render(
      createElement(BotSettingsView, {
        botSettings: settings,
        sections,
        environments,
        ...(withPins ? { pins } : {}),
        t: zhTranslate,
        renderSlot: ((_name: string, _owner: unknown, options?: { only?: string }) =>
          createElement('p', { 'data-section': options?.only })) as never,
      }),
    ),
  );
  await act(async () => settings.openHost(studio));
  expect(page()).toEqual(['studio', 'environment-models']);
  editor.dirty = true;
  return settings;
}

function page(): (string | null | undefined)[] {
  return [
    document.querySelector('[data-switcher]')?.getAttribute('data-switcher'),
    document.querySelector('[data-remote-section]')?.getAttribute('data-remote-section') ??
      document.querySelector('[data-section]')?.getAttribute('data-section'),
  ];
}

const prompted = () => document.body.textContent?.includes(zhTranslate('relationships.unsaved'));

async function answer(label: string): Promise<void> {
  const button = [...document.querySelectorAll('button')].find(
    (node) => node.textContent === label,
  );
  expect(button, label).toBeDefined();
  await act(async () => button?.click());
}

function expectUntouched(): void {
  expect(page()).toEqual(['studio', 'environment-models']);
  expect(editor).toEqual({ dirty: true, mounts: 1, unmounts: 0 });
  expect(hostSettingsDrafts.hasDirty('studio')).toBe(true);
}

const REQUESTS: readonly (readonly [string, (settings: BotSettings) => void, string[]])[] = [
  ['a local page', (settings) => settings.open('voice'), ['this-host', 'voice']],
  ['a device page', (settings) => settings.open('appearance'), ['studio', 'appearance']],
  ['this Host from the panel', (settings) => settings.openHost(), ['this-host', 'model-presets']],
  [
    'another Host from the panel',
    (settings) => settings.openHost(attic),
    ['attic', 'environment-models'],
  ],
];

for (const withPins of [true, false])
  for (const [name, request, reached] of REQUESTS) {
    const label = `${withPins ? 'with' : 'without'} pins, opening ${name}`;
    it(`asks before losing unsaved edits ${label}, and Cancel keeps them`, async () => {
      const settings = await editing(withPins);
      await act(async () => request(settings));
      expect(prompted()).toBe(true);
      expectUntouched();
      await answer(zhTranslate('common.cancel'));
      expect(prompted()).toBe(false);
      expectUntouched();
      expect(settings.getSnapshot().sectionId).toBe('environment-models');
      await act(async () => request(settings));
      expect(prompted()).toBe(true);
      await answer(zhTranslate('relationships.discard'));
      expect(prompted()).toBe(false);
      const [host, section] = reached;
      expect(page()[1]).toBe(section);
      if (host !== 'this-host') expect(page()[0]).toBe(host);
      else expect(page()[0]).not.toBe('studio');
    });

    it(`goes there after saving ${label}`, async () => {
      const settings = await editing(withPins);
      await act(async () => request(settings));
      await answer(zhTranslate('environment.settings.saveAndSwitch'));
      expect(page()[1]).toBe(reached[1]);
    });
  }

it('ignores another request while the unsaved-changes prompt is open', async () => {
  const settings = await editing(true);
  await act(async () => settings.open('voice'));
  await act(async () => settings.openHost(attic));
  await act(async () => settings.open('appearance'));
  expect(prompted()).toBe(true);
  expectUntouched();
  await answer(zhTranslate('common.cancel'));
  expectUntouched();
  await act(async () => settings.open('voice'));
  await act(async () => settings.openHost(attic));
  await answer(zhTranslate('relationships.discard'));
  expect(page()[1]).toBe('voice');
});

it('ignores another request while a prompt from the page itself is open', async () => {
  const settings = await editing(true);
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[data-settings-section="appearance"]')?.click(),
  );
  expect(prompted()).toBe(true);
  await act(async () => settings.openHost(attic));
  expectUntouched();
  await answer(zhTranslate('relationships.discard'));
  expect(page()).toEqual(['studio', 'appearance']);
});

it('stays put without asking when the same Host and page are requested again', async () => {
  const settings = await editing(true);
  await act(async () => settings.openHost(studio));
  expect(prompted()).toBe(false);
  expectUntouched();
});

it('moves straight away when nothing is unsaved', async () => {
  const settings = await editing(true);
  editor.dirty = false;
  await act(async () => settings.open('voice'));
  expect(prompted()).toBe(false);
  expect(page()[1]).toBe('voice');
});
