// @vitest-environment jsdom
import { type Root } from 'react-dom/client';
import { type BotSettingsSectionRow } from '../src/client/bot-settings.js';
import { type SettingsPins } from '../src/client/settings-home.js';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let member = false;
vi.mock('../src/client/team-state.js', () => ({
  useTeamMember: () => member,
  useTeamMode: () => ({
    viewer: { owner: !member, permissions: [] },
  }),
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
  }: {
    here: { hostId: string; name: string };
    remotes: { hostId: string; name: string }[];
    value: string;
    onChange(hostId: string): void;
  }) =>
    createElement('div', { 'data-switcher': value }, [
      [here, ...remotes].find((option) => option.hostId === value)?.name,
      ...[here, ...remotes].map((option) =>
        createElement('button', {
          key: option.hostId,
          'data-env': option.hostId,
          onClick: () => onChange(option.hostId),
        }),
      ),
    ]),
  RemoteEnvironmentSection: ({ hostId, section }: { hostId: string; section: string }) =>
    createElement('p', {
      'data-remote-models': hostId,
      'data-remote-section': section,
    }),
}));

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  useModalLayer: () => undefined,
}));

import {
  BOT_SETTINGS_SECTIONS,
  BotSettings,
  BotSettingsView,
  DEVICE_SETTINGS_SECTIONS,
} from '../src/client/bot-settings.js';
import { hostSettingsDrafts } from '../src/client/host-settings-drafts.js';
import type { SettingsEnvironments } from '../src/client/settings-environment.js';
import { zhTranslate } from '../src/client/locale.js';

const ROWS: readonly BotSettingsSectionRow[] = [
  { id: 'about', order: 70, label: '关于' },
  { id: 'general', order: 0, label: '通用' },
  { id: 'models', order: 10, label: '模型与运行' },
  { id: 'data-privacy', order: 50, label: '数据与隐私' },
];

let host: HTMLDivElement;
let root: Root;
let rendered: {
  id: string | undefined;
  close: (() => void) | undefined;
  clientOnly?: boolean | undefined;
  pairPhone?: boolean | undefined;
}[];

beforeEach(() => {
  member = false;
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  rendered = [];
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function mount(
  settings: BotSettings,
  rows: readonly BotSettingsSectionRow[] = ROWS,
  environments?: SettingsEnvironments,
  pins?: SettingsPins,
): void {
  const sections = {
    getSnapshot: () => rows,
    subscribe: () => () => undefined,
  };
  act(() => {
    root.render(
      createElement(BotSettingsView, {
        botSettings: settings,
        sections,
        environments,
        pins,
        t: zhTranslate,
        renderSlot: ((
          _name: string,
          owner: { close(): void; clientOnly?: boolean; pairPhone?: boolean },
          options?: { only?: string },
        ) => {
          rendered.push({
            id: options?.only,
            close: owner.close,
            clientOnly: owner.clientOnly,
            pairPhone: owner.pairPhone,
          });
          return createElement('p', { 'data-section': options?.only }, `section:${options?.only}`);
        }) as never,
      }),
    );
  });
}

function navLabels(): string[] {
  return [...document.querySelectorAll('nav button:not([data-env])')].map(
    (button) => button.textContent ?? '',
  );
}

function groupHeadings(): string[] {
  return [...document.querySelectorAll('nav [role="group"]')].map(
    (group) =>
      document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent ?? '',
  );
}

function groupOf(label: string): string | undefined {
  const button = [...document.querySelectorAll('nav button:not([data-env])')].find(
    (item) => item.textContent === label,
  );
  const group = button?.closest('[role="group"]');
  return (
    document.getElementById(group?.getAttribute('aria-labelledby') ?? '')?.textContent ?? undefined
  );
}

async function click(selector: string): Promise<void> {
  await act(async () => {
    document.querySelector<HTMLButtonElement>(selector)?.click();
  });
}

function remoteEnvironments(): SettingsEnvironments & { unpair(): void } {
  const listeners = new Set<() => void>();
  let snapshot = {
    hosts: [{ host: { hostId: 'studio', hostName: 'Studio' } }],
    avatars: new Map(),
    tab: '',
  } as unknown as ReturnType<SettingsEnvironments['getSnapshot']>;
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    client: () => undefined,
    notifications: {} as SettingsEnvironments['notifications'],
    unpair: () => {
      snapshot = { ...snapshot, hosts: [] };
      for (const listener of listeners) listener();
    },
  };
}

function fullRows(): BotSettingsSectionRow[] {
  return Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({
    id,
    order,
    label: id,
  }));
}

function current(): string | null {
  return document.querySelector('nav [aria-current="page"]')?.textContent ?? null;
}

function shownSection(): string | null {
  return document.querySelector('[data-section]')?.getAttribute('data-section') ?? null;
}

it('stays closed until opened and lists sections in order', () => {
  const settings = new BotSettings();
  mount(settings);
  expect(document.querySelector('[role="dialog"]')).toBeNull();

  act(() => {
    settings.open();
  });
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog?.getAttribute('aria-label')).toBe('Bot 设置');
  expect(dialog?.getAttribute('aria-modal')).toBe('true');
  expect(navLabels()).toEqual(['通用', '模型与运行', '数据与隐私', '关于', '环境外观']);
  expect(current()).toBe('通用');
  expect(shownSection()).toBe('general');
  expect(document.querySelector('h2')?.textContent).toBe('通用');
});

const TABS = new Set(['browser', 'model-providers', 'im-defaults', 'im-collaboration']);
const PAGES = new Map([
  ['computer', '电脑与浏览器'],
  ['model-presets', '模型'],
  ['im-apps', 'IM 与协作'],
]);

it('leads every sidebar section with its own glyph and keeps the label as the name', () => {
  const settings = new BotSettings();
  const ids = [...Object.values(BOT_SETTINGS_SECTIONS), 'computer', 'browser'];
  mount(
    settings,
    ids.map((id, order) => ({ id, order, label: id })),
  );
  act(() => {
    settings.open('general');
  });
  const buttons = [...document.querySelectorAll('nav button:not([data-env])')];
  expect(buttons.map((button) => button.textContent)).toEqual([
    ...ids
      .filter((id) => !DEVICE_SETTINGS_SECTIONS.has(id) && !TABS.has(id))
      .map((id) => PAGES.get(id) ?? id),
    'appearance',
    'notifications',
    'shortcuts',
    '环境外观',
    'companions',
  ]);
  const glyphs = buttons.map((button) => {
    const icon = button.firstElementChild;
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.querySelector('svg')).not.toBeNull();
    return icon?.innerHTML;
  });
  expect(new Set(glyphs).size).toBe(ids.length - 3);
  expect(current()).toBe('general');
});

it('gives a plugin section without a mapped glyph the generic settings glyph', () => {
  const settings = new BotSettings();
  mount(settings, [...ROWS, { id: 'some-plugin', order: 80, label: '插件' }]);
  act(() => {
    settings.open('some-plugin');
  });
  expect(document.querySelector('nav [aria-current="page"] svg')).not.toBeNull();
});

it('opens a requested section and falls back to General for an unknown id', () => {
  const settings = new BotSettings();
  mount(settings);
  act(() => {
    settings.open('data-privacy');
  });
  expect(current()).toBe('数据与隐私');
  expect(shownSection()).toBe('data-privacy');

  act(() => {
    settings.close();
    settings.open('no-such-section');
  });
  expect(current()).toBe('通用');
  expect(shownSection()).toBe('general');
});

it('falls back to the first section when General is not registered', () => {
  const settings = new BotSettings();
  mount(
    settings,
    ROWS.filter((row) => row.id !== 'general'),
  );
  act(() => {
    settings.open('missing');
  });
  expect(current()).toBe('模型与运行');
});

it('switches sections from the sidebar and reopens at the last section viewed', () => {
  const settings = new BotSettings();
  mount(settings);
  act(() => {
    settings.open();
  });
  const about = [...document.querySelectorAll('nav button:not([data-env])')].find(
    (button) => button.textContent === '关于',
  );
  act(() => {
    (about as HTMLButtonElement).click();
  });
  expect(shownSection()).toBe('about');

  act(() => {
    settings.close();
  });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  act(() => {
    settings.open();
  });
  expect(current()).toBe('关于');

  const fresh = new BotSettings();
  act(() => {
    settings.close();
  });
  mount(fresh);
  act(() => {
    fresh.open();
  });
  expect(current()).toBe('通用');
});

it('closes from the close button, the mask, and the section itself', () => {
  const settings = new BotSettings();
  mount(settings);
  const isOpen = () => document.querySelector('[role="dialog"]') !== null;

  act(() => {
    settings.open();
  });
  const close = document.querySelector<HTMLButtonElement>('button[aria-label="关闭"]');
  act(() => {
    close?.click();
  });
  expect(isOpen()).toBe(false);

  act(() => {
    settings.open();
  });
  act(() => {
    document.querySelector<HTMLElement>('[data-tobs-dialog-scrim]')?.click();
  });
  expect(isOpen()).toBe(false);

  act(() => {
    settings.open();
  });
  act(() => {
    rendered.at(-1)?.close?.();
  });
  expect(isOpen()).toBe(false);
});

it('notifies subscribers only on change', () => {
  const settings = new BotSettings();
  const listener = vi.fn();
  settings.subscribe(listener);
  settings.open('models');
  settings.open('models');
  settings.close();
  settings.close();
  expect(listener).toHaveBeenCalledTimes(2);
  expect(settings.getSnapshot()).toMatchObject({
    open: false,
    sectionId: 'models',
    pairPhone: false,
  });
});

function frameWidth(narrow: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: !narrow && query.includes('min-width'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

it('renders only the rail in wide frames', () => {
  frameWidth(false);
  const settings = new BotSettings();
  mount(settings);
  act(() => {
    settings.open();
  });
  expect(document.querySelector('nav')).not.toBeNull();
  expect(document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')).toBeNull();
  expect(document.querySelector('[data-modal-autofocus]')?.textContent).toBe('通用');
  vi.unstubAllGlobals();
});

it('opens a compact settings list and keeps detail editors off the list', async () => {
  frameWidth(true);
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open());
  expect(document.querySelector('[data-settings-page]')?.getAttribute('data-settings-page')).toBe(
    'list',
  );
  expect(navLabels()).toEqual(['通用', '模型与运行', '数据与隐私', '关于', '环境外观']);
  expect(shownSection()).toBeNull();

  await click('[data-settings-section="models"]');
  expect(document.querySelector('nav')).toBeNull();
  expect(shownSection()).toBe('models');

  await click('[aria-label="返回设置列表"]');
  expect(shownSection()).toBeNull();
  expect(document.activeElement?.getAttribute('data-settings-section')).toBe('models');
});

it('opens directly to a compact detail when a specific section is requested', async () => {
  frameWidth(true);
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open('models'));
  expect(document.querySelector('h2')?.textContent).toBe('模型与运行');
  expect(shownSection()).toBe('models');
  await click('[aria-label="返回设置列表"]');
  expect(shownSection()).toBeNull();
  expect(document.activeElement?.getAttribute('data-settings-section')).toBe('models');
});

it('moves keyboard focus to the compact detail heading and back to its row', async () => {
  frameWidth(true);
  const settings = new BotSettings();
  mount(settings);
  act(() => settings.open());
  const section = document.querySelector<HTMLButtonElement>('[data-settings-section="about"]')!;
  section.focus();
  expect(document.activeElement).toBe(section);
  expect(section.tabIndex).toBe(0);
  await act(() => {
    section.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
  });
  expect(document.activeElement).toBe(document.querySelector('h2'));
  const back = document.querySelector<HTMLButtonElement>('[aria-label="返回设置列表"]')!;
  back.focus();
  expect(back.tabIndex).toBe(0);
  await act(() => {
    back.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
  });
  expect(document.activeElement?.getAttribute('data-settings-section')).toBe('about');
});

it('searches another page and focuses the matching setting after navigation', () => {
  const settings = new BotSettings();
  const rows = [
    { id: 'general', order: 0, label: '通用' },
    { id: 'appearance', order: 5, label: '界面设置' },
  ];
  act(() => {
    root.render(
      createElement(BotSettingsView, {
        botSettings: settings,
        sections: { getSnapshot: () => rows, subscribe: () => () => {} },
        t: zhTranslate,
        renderSlot: ((_name: string, _owner: unknown, options: { only: string }) =>
          createElement(
            'div',
            { role: 'group', 'aria-labelledby': 'gap-title' },
            createElement(
              'div',
              { id: 'gap-title' },
              options.only === 'appearance' ? '面板间距' : '新手教程',
            ),
          )) as never,
      }),
    );
    settings.open();
  });
  const input = document.querySelector<HTMLInputElement>('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '间距');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const result = document.querySelector<HTMLButtonElement>(
    '[data-settings-search-results] button',
  )!;
  expect(result.textContent).toContain('面板间距');
  act(() => result.click());
  expect(settings.getSnapshot().sectionId).toBe('appearance');
  expect(document.activeElement?.getAttribute('data-settings-highlight')).toBe('');
  expect(input.value).toBe('');
});

it('routes the phone entry to Connections while keeping ordinary settings independent', () => {
  const settings = new BotSettings();
  settings.open('pair-phone');
  expect(settings.getSnapshot()).toMatchObject({
    open: true,
    sectionId: 'devices',
    pairPhone: true,
  });
  settings.close();
  settings.open('devices');
  expect(settings.getSnapshot()).toMatchObject({
    open: true,
    sectionId: 'devices',
    pairPhone: false,
  });
  settings.select('general');
  expect(settings.getSnapshot()).toMatchObject({
    sectionId: 'general',
    pairPhone: false,
  });
});

it('opens Connections as a settings page and passes the phone intent to it', () => {
  const settings = new BotSettings();
  mount(settings, [...ROWS, { id: 'devices', order: 45, label: '连接' }]);
  act(() => settings.open('pair-phone'));
  expect(shownSection()).toBe('devices');
  expect(current()).toBe('连接');
  expect(rendered.at(-1)).toMatchObject({ id: 'devices', pairPhone: true });
});

it('drops the pairing intent when Connections is opened again', () => {
  const settings = new BotSettings();
  settings.open('pair-phone');
  settings.close();
  settings.open();
  expect(settings.getSnapshot()).toMatchObject({
    open: true,
    sectionId: 'devices',
    pairPhone: false,
  });
});

it('limits App preferences navigation and section mounting to Client-local owners', () => {
  const settings = new BotSettings();
  const ids = [...Object.values(BOT_SETTINGS_SECTIONS), 'unclassified-plugin'];
  mount(
    settings,
    ids.map((id, order) => ({ id, order, label: id })),
  );
  act(() => settings.openClientPreferences());
  expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('本应用偏好');
  expect(navLabels()).toEqual([
    'appearance',
    'notifications',
    'shortcuts',
    '环境外观',
    'companions',
  ]);
  expect(shownSection()).toBe('appearance');
  expect(rendered.at(-1)).toMatchObject({ id: 'appearance', clientOnly: true });
  act(() => settings.select('models'));
  expect(shownSection()).toBe('appearance');
  act(() => settings.select('voice'));
  expect(shownSection()).toBe('appearance');
  act(() => settings.select('notifications'));
  expect(rendered.at(-1)).toMatchObject({
    id: 'notifications',
    clientOnly: true,
  });
  act(() => settings.open('models'));
  expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Bot 设置');
  expect(navLabels()).toContain('voice');
  expect(groupHeadings()).toEqual(['本机', '此设备']);
  expect(shownSection()).toBe('models');
  expect(rendered.at(-1)).toMatchObject({ id: 'models', clientOnly: false });
});

it('lists Models once, above Models and runtime', () => {
  const settings = new BotSettings();
  mount(settings, [
    { id: 'models', order: 10, label: '模型与运行' },
    { id: 'model-providers', order: 9, label: '模型提供商' },
    { id: 'model-presets', order: 8, label: '模型预设' },
  ]);
  act(() => settings.open('model-presets'));
  expect(navLabels()).toEqual(['模型', '模型与运行', '环境外观']);
  expect(shownSection()).toBe('model-presets');
});

it('intersects member access with Client preferences for navigation, search and direct section requests', () => {
  member = true;
  const settings = new BotSettings();
  mount(
    settings,
    Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({
      id,
      order,
      label: id,
    })),
  );
  act(() => settings.openClientPreferences());
  expect(navLabels()).toEqual(['appearance', 'notifications', 'shortcuts']);
  for (const id of ['team', 'models', 'companions']) {
    act(() => settings.select(id));
    expect(shownSection()).toBe('appearance');
  }
  const input = document.querySelector<HTMLInputElement>('input');
  if (!input) throw Error('Settings search missing');
  for (const query of ['团队', '伙伴', '模型']) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, query);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(document.querySelectorAll('[data-settings-search-results] button')).toHaveLength(0);
  }
});

it('lists device preferences under This device and Host options under the current Host', () => {
  const settings = new BotSettings();
  mount(
    settings,
    Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({
      id,
      order,
      label: id,
    })),
  );
  act(() => settings.open('appearance'));
  expect(groupHeadings()).toEqual(['本机', '此设备']);
  for (const id of ['appearance', 'notifications', 'shortcuts', 'companions'])
    expect(groupOf(id)).toBe('此设备');
  for (const id of ['account', 'general', 'models', 'team', 'about'])
    expect(groupOf(id)).toBe('本机');
  expect(document.querySelector('[data-switcher]')).toBeNull();
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('只保存在这台设备');
});

it('switches the Host group to a remote Host from the top-right switcher and keeps device sections', async () => {
  const settings = new BotSettings();
  mount(
    settings,
    Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({
      id,
      order,
      label: id,
    })),
    remoteEnvironments(),
  );
  act(() => settings.open('models'));
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('local');
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('保存在 本机');
  await click('[data-env="studio"]');
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
  expect(groupHeadings()).toEqual(['Studio', '此设备']);
  expect(navLabels()).toEqual([
    '模型',
    'Bot 运行',
    '自动审批',
    '提示词',
    '语音',
    'IM 与协作',
    '连接与设备',
    '团队',
    '用量',
    '存储空间',
    '我在这台 Host',
    '高级',
    'appearance',
    'notifications',
    'shortcuts',
    '环境外观',
    'companions',
    '通知 · Studio',
  ]);
  expect(current()).toBe('Bot 运行');
  expect(document.querySelector('[data-remote-models]')?.getAttribute('data-remote-models')).toBe(
    'studio',
  );
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('保存在 Studio');

  await click('[data-settings-section="appearance"]');
  expect(shownSection()).toBe('appearance');
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('只保存在这台设备');

  await click('[data-settings-section="environment-storage"]');
  expect(document.querySelector('[data-remote-section]')?.getAttribute('data-remote-section')).toBe(
    'environment-storage',
  );
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('保存在 Studio');

  await click('[data-settings-section="environment-notifications"]');
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('只保存在这台设备');

  await click('[data-settings-section="environment-models"]');
  await click('[data-env="local"]');
  expect(groupHeadings()).toEqual(['本机', '此设备']);
  expect(shownSection()).toBe('model-presets');
});

it('keeps the environment selector reachable in both compact pages', async () => {
  frameWidth(true);
  const settings = new BotSettings();
  mount(settings, fullRows(), remoteEnvironments());
  act(() => settings.open('models'));
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('local');
  await click('[aria-label="返回设置列表"]');
  await click('[data-env="studio"]');
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
  expect(groupHeadings()).toEqual(['Studio', '此设备']);
  expect(document.querySelector('[data-remote-section]')).toBeNull();
  await click('[data-settings-section="environment-models"]');
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
  expect(document.querySelector('[data-remote-section]')?.getAttribute('data-remote-section')).toBe(
    'environment-models',
  );
  await click('[data-env="local"]');
  expect(shownSection()).toBe('model-presets');
});

it('asks before leaving a remote Host with unsaved model changes', async () => {
  const settings = new BotSettings();
  mount(
    settings,
    Object.values(BOT_SETTINGS_SECTIONS).map((id, order) => ({
      id,
      order,
      label: id,
    })),
    remoteEnvironments(),
  );
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  let dirty = true;
  const discard = vi.fn(() => {
    dirty = false;
  });
  const release = hostSettingsDrafts.register('studio', {
    dirty: () => dirty,
    save: async () => true,
    discard,
  });
  try {
    await act(async () => {
      document.querySelector<HTMLButtonElement>('[data-env="local"]')?.click();
    });
    expect(document.body.textContent).toContain('保存并切换');
    expect(document.querySelector('[data-remote-models]')).not.toBeNull();
    const discardButton = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === '放弃更改',
    );
    await act(async () => {
      discardButton?.click();
    });
    expect(discard).toHaveBeenCalledOnce();
    expect(document.querySelector('[data-remote-models]')).toBeNull();
    expect(shownSection()).toBe('models');
  } finally {
    release();
  }
});

it('returns to the local Host when a local page is opened directly while a remote is selected', async () => {
  const settings = new BotSettings();
  mount(settings, fullRows(), remoteEnvironments());
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  expect(shownSection()).toBeNull();
  act(() => settings.close());
  act(() => settings.open('voice'));
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('local');
  expect(shownSection()).toBe('voice');
});

it('keeps a selected remote Host open after it leaves the paired list', async () => {
  const settings = new BotSettings();
  const environments = remoteEnvironments();
  mount(settings, fullRows(), environments);
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  const release = hostSettingsDrafts.register('studio', {
    dirty: () => true,
    save: async () => true,
    discard: () => undefined,
  });
  try {
    act(() => environments.unpair());
    expect(document.querySelector('[data-remote-models]')?.getAttribute('data-remote-models')).toBe(
      'studio',
    );
    expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
    expect(hostSettingsDrafts.hasDirty('studio')).toBe(true);
    await click('[data-env="local"]');
    expect(document.body.textContent).toContain('保存并切换');
    expect(document.querySelector('[data-remote-models]')).not.toBeNull();
  } finally {
    release();
  }
});

it('drops an open unsaved-changes prompt when Settings closes from elsewhere', async () => {
  const settings = new BotSettings();
  mount(settings, fullRows(), remoteEnvironments());
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  const release = hostSettingsDrafts.register('studio', {
    dirty: () => true,
    save: async () => true,
    discard: () => undefined,
  });
  try {
    await click('[data-env="local"]');
    expect(document.body.textContent).toContain('保存并切换');
    act(() => settings.close());
    act(() => settings.open('appearance'));
    expect(document.body.textContent).not.toContain('保存并切换');
  } finally {
    release();
  }
});

it('opens the retired remote Chat page as IM & collaboration', async () => {
  const settings = new BotSettings();
  mount(settings, fullRows(), remoteEnvironments());
  act(() => settings.openHost({ hostId: 'studio', hostName: 'Studio' }));
  act(() => settings.open('environment-messaging'));
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
  expect(current()).toBe('IM 与协作');
  expect(
    [...document.querySelectorAll('[data-remote-section]')].map((node) =>
      node.getAttribute('data-remote-section'),
    ),
  ).toEqual(['environment-im-apps', 'environment-im-defaults', 'environment-im-collaboration']);
});

it('opens a chosen Host from outside the dialog and returns to this Host when asked', () => {
  const settings = new BotSettings();
  mount(settings, fullRows(), remoteEnvironments());
  act(() => settings.openHost({ hostId: 'studio', hostName: 'Studio' }));
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('studio');
  expect(document.querySelector('[data-remote-section]')?.getAttribute('data-remote-section')).toBe(
    'environment-models',
  );
  act(() => settings.close());
  act(() => settings.openHost());
  expect(document.querySelector('[data-switcher]')?.getAttribute('data-switcher')).toBe('local');
  expect(shownSection()).toBe('model-presets');
});

function memoryPins(initial: readonly string[]): SettingsPins & { saved: string[][] } {
  const listeners = new Set<() => void>();
  let pins = initial;
  const saved: string[][] = [];
  return {
    saved,
    getSnapshot: () => pins,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => {
      pins = next;
      saved.push([...next]);
      for (const listener of listeners) listener();
    },
  };
}

it('opens on Pinned, which leads the sidebar and opens each pinned page from its card', async () => {
  const settings = new BotSettings();
  const pins = memoryPins(['models', 'appearance', 'missing']);
  mount(settings, fullRows(), undefined, pins);
  act(() => settings.open());
  expect(navLabels()[0]).toBe('常用');
  expect(groupHeadings()).toEqual(['本机', '此设备']);
  expect(current()).toBe('常用');
  expect(
    [...document.querySelectorAll('[data-settings-pin]')].map((card) =>
      card.getAttribute('data-settings-pin'),
    ),
  ).toEqual(['models', 'appearance']);
  expect(document.querySelector('[data-settings-pin-toggle]')).toBeNull();

  await click('[data-settings-pin="appearance"] button');
  expect(current()).toBe('appearance');
  expect(shownSection()).toBe('appearance');
});

it.each([400, 1280])('pins and unpins a settings section at %i px', async (width) => {
  frameWidth(width < 600);
  const settings = new BotSettings();
  const pins = memoryPins(['models']);
  mount(settings, fullRows(), undefined, pins);
  act(() => settings.open('about'));
  const toggle = (): HTMLButtonElement | null =>
    document.querySelector<HTMLButtonElement>('[data-settings-pin-toggle]');
  expect(toggle()?.getAttribute('aria-pressed')).toBe('false');
  expect(toggle()?.getAttribute('aria-label')).toBe('固定到常用');
  await click('[data-settings-pin-toggle]');
  expect(pins.saved).toEqual([['models', 'about']]);
  expect(toggle()?.getAttribute('aria-pressed')).toBe('true');

  if (width < 600) await click('[aria-label="返回设置列表"]');
  await click('[data-settings-section="home"]');
  await click('[data-settings-pin="models"] [aria-label="从常用移除models"]');
  expect(pins.saved.at(-1)).toEqual(['about']);
  expect(document.querySelector('[data-settings-pin="models"]')).toBeNull();
});

it('shows pinned Host pages for the chosen remote Host and keeps one pin per page', async () => {
  const settings = new BotSettings();
  const pins = memoryPins(['models', 'appearance']);
  mount(settings, fullRows(), remoteEnvironments(), pins);
  act(() => settings.open('models'));
  await click('[data-env="studio"]');
  await click('[data-settings-section="home"]');
  expect(
    [...document.querySelectorAll('[data-settings-pin]')].map((card) =>
      card.getAttribute('data-settings-pin'),
    ),
  ).toEqual(['environment-bot-run', 'appearance']);
  await click('[data-settings-pin="environment-bot-run"] button');
  expect(document.querySelector('[data-settings-pin-toggle]')?.getAttribute('aria-pressed')).toBe(
    'true',
  );
  await click('[data-settings-pin-toggle]');
  expect(pins.saved).toEqual([['appearance']]);
});

it('keeps App preferences free of Pinned', () => {
  const settings = new BotSettings();
  mount(settings, fullRows(), undefined, memoryPins(['appearance']));
  act(() => settings.openClientPreferences());
  expect(navLabels()).not.toContain('常用');
  expect(document.querySelector('[data-settings-pin-toggle]')).toBeNull();
});

it('keeps phone pairing in Settings and redirects legacy join links to Environments', async () => {
  const openEnvironmentJoin = vi.fn();
  const settings = new BotSettings(openEnvironmentJoin);
  mount(settings, fullRows(), undefined, memoryPins(['pair-phone', 'join-computer']));
  act(() => settings.open());
  expect(
    [...document.querySelectorAll('[data-settings-pin]')].map((card) => card.textContent),
  ).toEqual(['连接手机']);
  await click('[data-settings-pin="pair-phone"] button');
  expect(settings.getSnapshot()).toMatchObject({ sectionId: 'devices', pairPhone: true });
  act(() => settings.open('join-computer'));
  expect(settings.getSnapshot().open).toBe(false);
  expect(openEnvironmentJoin).toHaveBeenCalledOnce();
});

it('restores the default pins from Pinned after they change', async () => {
  const settings = new BotSettings();
  const pins = memoryPins([]);
  mount(settings, fullRows(), undefined, pins);
  act(() => settings.open());
  expect(document.querySelector('[data-settings-pin]')).toBeNull();
  await click('[data-settings-pins-restore]');
  expect(pins.saved.at(-1)).toEqual([
    'models',
    'appearance',
    'pair-phone',
    'auto-approval',
    'notifications',
    'im-apps',
  ]);
  expect(document.querySelector('[data-settings-pins-restore]')).toBeNull();
});

it('shows Computer and Browser as one page and keeps the old ids as aliases', () => {
  const settings = new BotSettings();
  mount(settings, [
    ...ROWS,
    { id: 'computer', order: 30, label: '电脑控制' },
    { id: 'browser', order: 32, label: '浏览器控制' },
  ]);
  act(() => {
    settings.open('browser');
  });
  expect(current()).toBe('电脑与浏览器');
  expect(
    [...document.querySelectorAll('[data-section]')].map((node) =>
      node.getAttribute('data-section'),
    ),
  ).toEqual(['computer', 'browser']);
  expect(navLabels()).not.toContain('浏览器控制');
});

it('lists Host looks under This device and opens it from the old remote page id', () => {
  const settings = new BotSettings();
  mount(settings, [...ROWS, { id: 'account', order: -5, label: '个人资料' }], remoteEnvironments());
  act(() => settings.open('environment-appearance'));
  expect(current()).toBe('环境外观');
  expect(groupOf('环境外观')).toBe('此设备');
  expect(document.querySelector('[data-settings-scope]')?.textContent).toBe('只保存在这台设备');
  expect(navLabels()).not.toContain('本应用中的外观');
  act(() => settings.open('account'));
  expect(shownSection()).toBe('account');
});

it('opens About from the old Plugins page id', () => {
  const settings = new BotSettings();
  mount(settings, ROWS);
  act(() => {
    settings.open('plugins');
  });
  expect(current()).toBe('关于');
  expect(shownSection()).toBe('about');
});
