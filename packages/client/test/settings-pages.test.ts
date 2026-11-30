// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ owner: true, permissions: [] as string[] }));
vi.mock('../src/client/team-state.js', () => ({
  useTeamMember: () => !viewer.owner,
  useTeamMode: (call: unknown) => (call === undefined ? { viewer } : undefined),
  currentTeamMode: () => undefined,
  isolateTeamIdentity: () => undefined,
  refreshTeamMode: async () => {},
}));
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  useModalLayer: () => undefined,
}));

import { BOT_SETTINGS_SECTIONS, BotSettings, BotSettingsView } from '../src/client/bot-settings.js';
import { zhTranslate } from '../src/client/locale.js';
import { SETTINGS_CATALOG } from '../src/client/settings-catalog.js';
import { searchSettings } from '../src/client/settings-search.js';
import { SETTINGS_PAGES } from '../src/client/settings-pages.js';
import type { SettingsPins } from '../src/client/settings-home.js';

const ROWS = Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({
  id,
  order,
  label: zhTranslate(SETTINGS_CATALOG.get(id)!.labelKey),
}));
let pinned: readonly string[] = [];
const pins: SettingsPins = {
  getSnapshot: () => pinned,
  subscribe: () => () => undefined,
  set: () => undefined,
};

let root: Root;

beforeEach(() => {
  pinned = [];
  Object.assign(viewer, { owner: true, permissions: [] });
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});

function mount(): BotSettings {
  const settings = new BotSettings();
  act(() =>
    root.render(
      createElement(BotSettingsView, {
        botSettings: settings,
        sections: { getSnapshot: () => ROWS, subscribe: () => () => undefined },
        pins,
        t: zhTranslate,
        renderSlot: ((_name: string, _owner: unknown, options?: { only?: string }) =>
          createElement('p', { 'data-section': options?.only })) as never,
      }),
    ),
  );
  return settings;
}

const nav = () =>
  [...document.querySelectorAll('nav [data-settings-section]')].map((node) =>
    node.getAttribute('data-settings-section'),
  );
const current = () =>
  document.querySelector('nav [aria-current]')?.getAttribute('data-settings-section');
const shown = () => document.querySelector('[data-section]')?.getAttribute('data-section');
const tabs = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-settings-tabs] [role="tab"]')].map(
    (tab) => [tab.textContent, tab.getAttribute('aria-selected')],
  );

it('lists models once and gives providers a tab on that page', () => {
  const settings = mount();
  act(() => settings.open('model-presets'));
  expect(nav()).toContain('model-presets');
  expect(nav()).not.toContain('model-providers');
  expect(shown()).toBe('model-presets');
  expect(tabs()).toEqual([
    ['模型配置', 'true'],
    ['模型提供商', 'false'],
  ]);
});

it('opens an old deep link on its tab and keeps the page selected', () => {
  const settings = mount();
  act(() => settings.open('model-providers'));
  expect(shown()).toBe('model-providers');
  expect(current()).toBe('model-presets');
  expect(tabs()[1]).toEqual(['模型提供商', 'true']);
});

it('switches tabs from the page', async () => {
  const settings = mount();
  act(() => settings.open('model-presets'));
  await act(async () =>
    document.querySelectorAll<HTMLButtonElement>('[data-settings-tabs] [role="tab"]')[1]!.click(),
  );
  expect(shown()).toBe('model-providers');
});

it('still shows a card someone pinned for a page that became a tab', () => {
  pinned = ['model-providers'];
  const settings = mount();
  act(() => settings.open('home'));
  expect(document.querySelector('[data-settings-pin="model-providers"]')).not.toBeNull();
});

it('leaves a member without modelSources.manage the models page without tabs', () => {
  Object.assign(viewer, { owner: false, permissions: [] });
  const settings = mount();
  act(() => settings.open('model-providers'));
  expect(nav()).toContain('model-presets');
  expect(document.body.innerHTML).not.toContain('data-section="model-providers"');
  act(() => settings.open('model-presets'));
  expect(tabs()).toEqual([]);
  Object.assign(viewer, { permissions: ['modelSources.manage'] });
  const allowed = mount();
  act(() => allowed.open('model-presets'));
  expect(tabs().map(([label]) => label)).toEqual(['模型配置', '模型提供商']);
});

it('names real sections in every page', () => {
  for (const page of SETTINGS_PAGES)
    for (const tab of page.tabs) expect(SETTINGS_CATALOG.has(tab), tab).toBe(true);
});

it('finds collaboration settings on the IM page', () => {
  for (const query of ['跳数', '入群邀请'])
    expect(searchSettings(ROWS, query, zhTranslate)[0]?.section, query).toBe('im-collaboration');
});

it('finds every renamed page by its old name in both languages', () => {
  for (const [query, section] of [
    ['个人资料', 'account'],
    ['Profile', 'account'],
    ['数据与隐私', 'data-privacy'],
    ['Data & privacy', 'data-privacy'],
    ['界面设置', 'appearance'],
    ['IM 应用', 'im-apps'],
    ['IM apps', 'im-apps'],
  ] as const)
    expect(searchSettings(ROWS, query, zhTranslate)[0]?.section, query).toBe(section);
});

it('lists the Host before this device', () => {
  const settings = mount();
  act(() => settings.open('models'));
  const order = nav();
  expect(order.indexOf('models')).toBeLessThan(order.indexOf('appearance'));
});

it('gives this Host a Usage page that a remote Host has too', () => {
  expect(SETTINGS_CATALOG.get('usage')).toMatchObject({ environment: 'host', read: 'owner' });
  expect(SETTINGS_CATALOG.get('environment-usage')?.twin).toBe('usage');
  expect(ROWS.some((row) => row.id === 'usage')).toBe(true);
});

it('shows collaboration blocks on one page, each to the people who may change it', () => {
  const blocks = () =>
    [...document.querySelectorAll('[data-section]')].map((node) =>
      node.getAttribute('data-section'),
    );
  let settings = mount();
  act(() => settings.open('im-apps'));
  expect(blocks()).toEqual(['im-apps', 'im-defaults', 'im-collaboration']);
  expect(nav().filter((id) => id?.startsWith('im-'))).toEqual(['im-apps']);
  expect(tabs()).toEqual([]);
  Object.assign(viewer, { owner: false, permissions: ['team.settings'] });
  settings = mount();
  act(() => settings.open('im-defaults'));
  expect(blocks()).toEqual(['im-defaults', 'im-collaboration']);
  expect(document.querySelector('nav [aria-current]')?.textContent).toBe('IM 与协作');
  expect(document.querySelector('[data-settings-readonly]')).toBeNull();
  Object.assign(viewer, { owner: false, permissions: ['im.bind'] });
  settings = mount();
  act(() => settings.open('im-apps'));
  expect(blocks()).toEqual(['im-apps']);
  Object.assign(viewer, { owner: false, permissions: [] });
  settings = mount();
  act(() => settings.open('im-defaults'));
  expect(blocks()).toEqual([]);
});

it('keeps one icon for a page of blocks, whichever block the viewer opens', () => {
  const icons = SETTINGS_PAGES.filter((page) => page.stacked === true).map(
    (page) => new Set(page.tabs.map((tab) => SETTINGS_CATALOG.get(tab)!.icon)).size,
  );
  expect(icons).toEqual([1]);
});
