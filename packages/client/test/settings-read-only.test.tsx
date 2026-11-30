// @vitest-environment jsdom
import { button, translate } from './model-preset-profile-fixtures.js';
import { createHostClient } from '@botharness/host-client/client';
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MEMBER_METHODS } from '../../core/src/team/member-methods.js';
import { teamModelFixture } from '../../core/test/team-model-fixture.js';
import { GeneralSection } from '../src/client/bot-settings-sections.js';
import { RemoteHostModels } from '../src/client/remote-host-models.js';
import { SettingsReadOnly } from '../src/client/settings-read-only.js';
import { SETTINGS_CATALOG } from '../src/client/settings-catalog.js';
import type { BotHarnessTranslate } from '../src/client/locale.js';

const t = translate as BotHarnessTranslate;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

async function render(readOnly: boolean, page: ReactElement): Promise<void> {
  await act(async () =>
    root.render(createElement(SettingsReadOnly.Provider, { value: readOnly }, page)),
  );
}

function remoteMember() {
  const fixture = teamModelFixture();
  const route = { provider: 'provider', model: 'allowed' };
  fixture.deps.modelPresets.create({
    name: 'Shared',
    orchestrator: route,
    assignmentDefault: route,
  });
  const called: string[] = [];
  const client = createHostClient({
    routes: ['https://source.example.ts.net'],
    credential: 'test-only',
    carrier: {
      async request(url, init) {
        const method = url.split('/').at(-1)!;
        called.push(method);
        expect(MEMBER_METHODS.has(method), method).toBe(true);
        const operation: unknown = Reflect.get(fixture.methods, method);
        if (typeof operation !== 'function') throw new Error(`Unexpected method ${method}`);
        const { payload } = JSON.parse(String(init.body)) as { payload: { args: unknown[] } };
        const result: unknown = await Reflect.apply(operation, fixture.methods, payload.args);
        return {
          status: 200,
          text: async () => JSON.stringify({ type: 'server-response', result }),
        };
      },
      openSocket() {
        throw new Error('Unexpected socket');
      },
    },
  });
  return { called, client, fixture };
}

const disabledOf = (name: string): boolean =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.disabled;

it('shows a member without 模型配置 the remote Models page the Host lets them read', async () => {
  const { called, client } = remoteMember();
  await render(true, createElement(RemoteHostModels, { hostId: 'remote', client, t }));
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(called).toEqual(expect.arrayContaining(['modelCatalog', 'modelPresets']));
  expect(button(t('onboarding.refreshModels')).disabled).toBe(false);
  expect(disabledOf(t('remoteHosts.settings.models'))).toBe(false);
  expect(disabledOf(t('onboarding.defaultTitle'))).toBe(true);
  expect(document.querySelector('input')).toBeNull();
  expect(() => button(t('modelPreset.saveAs'))).toThrow();
  await act(async () =>
    document
      .querySelector<HTMLButtonElement>(`button[aria-label="${t('remoteHosts.settings.models')}"]`)!
      .click(),
  );
  await act(async () => button('Shared').click());
  expect(disabledOf(t('modelPreset.orchestrator'))).toBe(true);
  expect(disabledOf(t('modelPreset.addAllowed'))).toBe(true);
  expect(document.querySelector('input')?.disabled).toBe(true);
  expect(() => button(t('relationships.save'))).toThrow();
});

it('refuses a member without 模型配置 the same page’s writes on the Host', async () => {
  const { fixture } = remoteMember();
  for (const write of ['modelPresetCreate', 'modelPresetUpdate', 'onboardingModel']) {
    const operation = Reflect.get(fixture.methods, write) as (input: unknown) => unknown;
    expect(await operation({ globalDefault: true }), write).toMatchObject({
      ok: false,
      error: { code: 'permission-required' },
    });
  }
});

function general(): ReactElement {
  const noop = vi.fn();
  return createElement(GeneralSection as (props: Record<string, unknown>) => ReactElement, {
    t,
    useBotModePrefs: (select: (value: object) => unknown) =>
      select({ botIcon: 'mascot', motionPreference: 'system', effectiveMotion: 'full' }),
    setBotIcon: noop,
    setMotionPreference: noop,
    closeBotSettings: noop,
    actions: { resetOnboarding: noop },
    zoomSurface: { subscribe: () => noop, getSnapshot: () => null },
    localeSource: {
      subscribe: () => noop,
      getSnapshot: () => locale,
      setLocale: noop,
    },
  });
}

const locale = { active: 'en', locales: [{ id: 'en', label: 'English' }] };

it('locks only the General controls that write the Host', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ supported: true, enabled: false }));
  await render(true, general());
  expect(disabledOf(t('settings.language'))).toBe(true);
  const choices = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"], [role="tab"]')];
  expect(choices).toHaveLength(7);
  expect(choices.every((choice) => choice.disabled)).toBe(true);
  const free = [...document.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  expect(free.map((item) => item.textContent)).toEqual([
    t('zoom.setup.enableAction'),
    t('onboarding.start'),
  ]);
  await render(false, general());
  expect(document.querySelectorAll('button:disabled')).toHaveLength(0);
});

it('lists every section that a viewer may open but not change', () => {
  expect(
    [...SETTINGS_CATALOG.values()]
      .filter((entry) => entry.read !== entry.write)
      .map((entry) => entry.id),
  ).toEqual(['general', 'model-presets', 'environment-models']);
});
