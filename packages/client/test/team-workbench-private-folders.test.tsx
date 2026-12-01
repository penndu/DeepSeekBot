// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { en, zhTranslate, type BotHarnessTranslate } from '../src/client/locale.js';
import type { TeamModeView } from '../src/client/team-bridge.js';
import { teamErrorText } from '../src/client/team-settings.js';
import { BridgeCallError } from '../src/client/bridge.js';
import { PrivateFoldersSection } from '../src/client/team-workbench/private-folders-section.js';
import { TeamWorkbench } from '../src/client/team-workbench.js';
import { buttonNamed, flushOverlayFrames } from './primitive-mocks.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  ...(await import('./primitive-mocks.js')).dialogPrimitives(),
}));

type Reply = Awaited<ReturnType<BridgeCall>>;
type Folder = {
  path: string;
  realPath: string;
  conflict?: { code: string; message: string; details?: unknown };
};

const CONFINED = { enforcement: 'full', filesystem: true, network: true, missing: [] } as const;
const t = zhTranslate;
const english: Readonly<Record<string, string>> = en;
const enTranslate: BotHarnessTranslate = (key, params) =>
  Object.entries(params ?? {}).reduce(
    (copy, [name, value]) => copy.replace(`{${name}}`, String(value)),
    english[key] ?? key,
  );
const folder = (path: string): Folder => ({ path, realPath: path });
const ok = (value: unknown): Reply => ({ ok: true, value });
const refuse = (code: string, details: Record<string, unknown> = {}): Reply => ({
  ok: false,
  error: { code, message: 'Host English text', details },
});

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

function privateHost(
  initial: readonly Folder[],
  overrides: Partial<
    Record<string, (args: Record<string, unknown>) => Reply | Promise<Reply>>
  > = {},
  isolation = 'linux-member-shell',
) {
  let folders = [...initial];
  return vi.fn<BridgeCall>(async (method, args) => {
    const override = overrides[method];
    if (override !== undefined) return override(args);
    if (method === 'privateFoldersList') return ok({ folders, isolation });
    if (method === 'privateFolderAdd') {
      folders = [...folders, folder(String(args['path']))];
      return ok({ folders, isolation });
    }
    if (method === 'privateFolderRemove') {
      folders = folders.filter((item) => item.realPath !== args['path']);
      return ok({ folders, isolation });
    }
    if (method === 'folderBrowse')
      return ok({
        path: '/home/ada',
        home: '/home/ada',
        roots: [],
        crumbs: [{ name: 'ada', path: '/home/ada', hidden: false }],
        entries: [],
        truncated: false,
      });
    if (method === 'list') return ok({ bots: [] });
    throw new Error(method);
  });
}

const ownerView: Pick<TeamModeView, 'viewer' | 'confinement'> = {
  viewer: fakeTeamMode().viewer,
  confinement: { ...CONFINED, missing: [] },
};

async function settle(): Promise<void> {
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
}

async function render(
  call: BridgeCall,
  view: Pick<TeamModeView, 'viewer' | 'confinement'> = ownerView,
  translate: BotHarnessTranslate = t,
): Promise<void> {
  await act(async () =>
    root.render(<PrivateFoldersSection call={call} t={translate} view={view} />),
  );
  await settle();
}

const section = () => host.querySelector('[data-private-folders]');
const rows = () => [...host.querySelectorAll<HTMLElement>('[data-private-folder]')];
const addButton = () => host.querySelector<HTMLButtonElement>('[data-private-folder-add]')!;
const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((el) => el.textContent);

async function press(button: HTMLButtonElement): Promise<void> {
  await act(async () => button.click());
  await settle();
}

describe('who sees private folders', () => {
  it('shows the section to the Owner on a Host that reports confinement', async () => {
    await render(privateHost([folder('/srv/finance')]));
    expect(section()?.textContent).toContain('私有文件夹');
    expect(section()?.textContent).toContain('成员 Bot 的 Shell 打不开这些文件夹。');
    expect(rows().map((row) => row.dataset['privateFolder'])).toEqual(['/srv/finance']);
  });

  it.each([
    ['a Host without confinement', { viewer: ownerView.viewer }],
    [
      'an Admin',
      {
        viewer: fakeTeamMode({ kind: 'member', permissions: ['team.settings', 'members.manage'] })
          .viewer,
        confinement: ownerView.confinement,
      },
    ],
    [
      'a member',
      { viewer: fakeTeamMode({ kind: 'member' }).viewer, confinement: ownerView.confinement },
    ],
  ])('renders nothing and reads nothing for %s', async (_who, view) => {
    const call = privateHost([folder('/srv/finance')]);
    await render(call, view);
    expect(section()).toBeNull();
    expect(call).not.toHaveBeenCalled();
  });

  it.each([
    ['owner', {}, true],
    ['Admin', { kind: 'member' as const, permissions: ['team.settings', 'members.manage'] }, false],
  ])('mounts under execution isolation for the %s only', async (_who, viewer, visible) => {
    const inner = privateHost([]);
    const call = vi.fn<BridgeCall>(async (method, args, signal) => {
      if (method === 'teamMode')
        return ok({
          ...fakeTeamMode(viewer),
          enabled: true,
          isolation: 'enforced',
          ...(visible ? { confinement: CONFINED } : {}),
        });
      if (['roles', 'permissionCatalog', 'members'].includes(method)) return ok([]);
      return inner(method, args, signal);
    });
    await act(async () => root.render(<TeamWorkbench call={call} t={t} />));
    await settle();
    await press(host.querySelector<HTMLButtonElement>('[data-team-nav="members"]')!);
    await press(host.querySelector<HTMLButtonElement>('[data-team-member-settings-open]')!);
    const titles = [...host.querySelectorAll('[data-team-member-settings] h3')].map(
      (node) => node.textContent,
    );
    expect(titles.includes('私有文件夹')).toBe(visible);
    expect(titles.indexOf('私有文件夹')).toBe(visible ? titles.indexOf('执行隔离') + 1 : -1);
    expect(inner.mock.calls.some(([method]) => method === 'privateFoldersList')).toBe(visible);
  });
});

describe('private folder list states', () => {
  it('shows a loading state until the list arrives', async () => {
    let answer: (reply: Reply) => void = () => {};
    await render(
      privateHost([], {
        privateFoldersList: () => new Promise<Reply>((resolve) => (answer = resolve)),
      }),
    );
    expect(section()?.getAttribute('data-private-folders')).toBe('loading');
    expect(host.querySelector('[role="status"][aria-label]')?.getAttribute('aria-label')).toBe(
      '正在加载私有文件夹…',
    );
    expect(addButton().disabled).toBe(true);
    await act(async () => answer(ok({ folders: [], isolation: 'linux-member-shell' })));
    await settle();
    expect(section()?.textContent).toContain('还没有私有文件夹');
  });

  it('offers a retry when the list cannot be read', async () => {
    let failing = true;
    await render(
      privateHost([], {
        privateFoldersList: () =>
          failing ? refuse('unavailable') : ok({ folders: [], isolation: 'linux-member-shell' }),
      }),
    );
    expect(alerts()).toEqual(['私有文件夹加载失败。']);
    failing = false;
    await press(buttonNamed(t('team.workbench.retry')));
    expect(section()?.getAttribute('data-private-folders')).toBe('ready');
    expect(alerts()).toEqual([]);
  });

  it('shows the empty state without the not-enforced note on an isolated Host', async () => {
    await render(privateHost([]));
    expect(section()?.textContent).toContain('还没有私有文件夹');
    expect(section()?.textContent).not.toContain('只在成员已隔离时生效');
  });

  it('says when the Host is not isolating members', async () => {
    await render(privateHost([folder('/srv/finance')], {}, 'not-isolated'));
    expect(section()?.textContent).toContain('只在成员已隔离时生效，这台 Host 目前没有隔离。');
    expect(rows()).toHaveLength(1);
  });

  it('reads the limits of the promise from the info button', async () => {
    await render(privateHost([]));
    const info = host.querySelector<HTMLButtonElement>('button[aria-label="私有文件夹"]')!;
    await act(async () => info.focus());
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(
      t('privateFolders.limits'),
    );
  });

  it('keeps a long path whole and shows where a link really points', async () => {
    const long = `/srv/${'very-long-segment-'.repeat(20)}`;
    await render(privateHost([{ path: '/srv/link', realPath: long }]));
    expect(rows()[0]?.textContent).toContain('/srv/link');
    expect(rows()[0]?.textContent).toContain(long);
  });

  it('collapses many folders behind one button', async () => {
    const many = Array.from({ length: 40 }, (_, index) => folder(`/srv/${index}`));
    await render(privateHost(many));
    expect(rows()).toHaveLength(6);
    await press(host.querySelector<HTMLButtonElement>('[data-private-folder-all]')!);
    expect(rows()).toHaveLength(40);
    expect(host.querySelector('[data-private-folder-all]')).toBeNull();
  });

  it.each([
    ['private-folder-host-data', '与这台 Host 的数据文件夹重叠：/data'],
    ['private-folder-system', '与系统文件夹重叠：/data'],
    ['private-folder-node', '与这台 Host 使用的 Node 重叠：/data'],
  ])('marks a listed folder with conflict %s as not in effect', async (code, reason) => {
    await render(
      privateHost([
        {
          ...folder('/srv/finance'),
          conflict: { code, message: 'Host English text', details: { path: '/data' } },
        },
      ]),
    );
    expect(rows()[0]?.textContent).toContain(`目前未生效。${reason}`);
    expect(host.textContent).not.toContain('Host English text');
  });
});

describe('adding a private folder', () => {
  it('adds the browsed folder and reads the list back', async () => {
    const call = privateHost([]);
    await render(call);
    await press(addButton());
    expect(document.body.textContent).toContain('选择私有文件夹');
    expect(document.querySelector('[data-folder-browser-new]')).toBeNull();
    await press(buttonNamed('设为私有'));
    expect(call.mock.calls.find(([method]) => method === 'privateFolderAdd')?.[1]).toEqual({
      path: '/home/ada',
    });
    expect(call.mock.calls.filter(([method]) => method === 'privateFoldersList')).toHaveLength(2);
    expect(rows().map((row) => row.dataset['privateFolder'])).toEqual(['/home/ada']);
    expect(document.querySelector('[data-folder-browser]')).toBeNull();
    await act(async () => flushOverlayFrames());
    expect(document.activeElement).toBe(addButton());
  });

  it('keeps Add folder focusable while it works and opens one picker', async () => {
    let answer: (reply: Reply) => void = () => {};
    const call = privateHost([], {
      folderBrowse: () => new Promise<Reply>((resolve) => (answer = resolve)),
    });
    await render(call);
    addButton().focus();
    await press(addButton());
    await press(addButton());
    expect(addButton().disabled).toBe(false);
    expect(document.activeElement).toBe(addButton());
    expect(call.mock.calls.filter(([method]) => method === 'folderBrowse')).toHaveLength(1);
    await act(async () => answer(refuse('folder-browse/timeout')));
    await settle();
  });

  it('returns focus to Add folder when the picker is cancelled', async () => {
    const call = privateHost([]);
    await render(call);
    await press(addButton());
    await press(buttonNamed(t('common.cancel')));
    await act(async () => flushOverlayFrames());
    expect(document.activeElement).toBe(addButton());
    expect(call.mock.calls.some(([method]) => method === 'privateFolderAdd')).toBe(false);
  });

  const clashes: readonly (readonly [string, Record<string, unknown>, string, string])[] = [
    [
      'private-folder-tool',
      { path: '/opt/tool' },
      '成员的 Shell 要用到其中的工具：/opt/tool',
      'Member Shells need a tool in it: /opt/tool',
    ],
    [
      'private-folder-granted',
      { path: '/work', botSlug: 'ada' },
      '已授权给 Ada Bot：/work',
      'Already shared with Ada Bot: /work',
    ],
    [
      'private-folder-session-root',
      { path: '/work', sessionId: 's1' },
      '有会话正在使用：/work',
      'A Session is using it: /work',
    ],
    [
      'private-folder-overlap',
      { path: '/srv' },
      '与列表中的文件夹重叠：/srv',
      'Overlaps a folder on the list: /srv',
    ],
    [
      'private-folder-host-data',
      { path: '/data' },
      '与这台 Host 的数据文件夹重叠：/data',
      "Overlaps this Host's data folder: /data",
    ],
    [
      'private-folder-system',
      { path: '/usr' },
      '与系统文件夹重叠：/usr',
      'Overlaps a system folder: /usr',
    ],
    [
      'private-folder-node',
      { path: '/opt/node' },
      '与这台 Host 使用的 Node 重叠：/opt/node',
      'Overlaps the Node this Host runs on: /opt/node',
    ],
    [
      'private-folder-overlap',
      {},
      '不能把这个文件夹设为私有，换一个试试。',
      "This folder can't be private. Choose another.",
    ],
    ['private-folder-not-directory', {}, '这个文件夹不存在。', "This folder doesn't exist."],
    ['unexpected', {}, '保存失败，再试一次。', "Couldn't save. Try again."],
  ];

  it.each(
    clashes.flatMap(([code, details, zh, en]) => [
      { code, details, translate: zhTranslate, expected: zh },
      { code, details, translate: enTranslate, expected: en },
    ]),
  )('says "$expected" in the picker', async ({ code, details, translate, expected }) => {
    const call = privateHost([], {
      privateFolderAdd: () => refuse(code, details),
      list: () =>
        ok({
          bots: [{ slug: 'ada', displayName: 'Ada Bot', description: '', tags: [], source: 'x' }],
        }),
    });
    await render(call, ownerView, translate);
    await press(addButton());
    await press(buttonNamed(translate('privateFolders.pickConfirm')));
    expect(alerts()).toEqual([expected]);
    expect(document.querySelector('[data-folder-browser]')).not.toBeNull();
    expect(rows()).toHaveLength(0);
  });

  it('names the Bot by its ID when its profile cannot be read', async () => {
    await render(
      privateHost([], {
        privateFolderAdd: () => refuse('private-folder-granted', { path: '/work', botSlug: 'ada' }),
        list: () => refuse('unavailable'),
      }),
    );
    await press(addButton());
    await press(buttonNamed('设为私有'));
    expect(alerts()).toEqual(['已授权给 ada：/work']);
  });

  it.each([
    ['folder-browse/timeout', t('grant.browseTimeout')],
    ['folder-browse/failed', '文件夹列表加载失败，再试一次。'],
  ])('shows a failed folder listing (%s) in the section', async (code, message) => {
    await render(privateHost([], { folderBrowse: () => refuse(code) }));
    await press(addButton());
    expect(alerts()).toEqual([message]);
    expect(document.querySelector('[data-folder-browser]')).toBeNull();
  });
});

describe('removing a private folder', () => {
  it('asks first, removes by real path and moves focus to Add folder', async () => {
    const call = privateHost([{ path: '/srv/link', realPath: '/srv/finance' }]);
    await render(call);
    await press(buttonNamed('移除「/srv/link」'));
    expect(document.body.textContent).toContain('移除「/srv/link」？');
    expect(document.body.textContent).toContain(
      '文件夹和文件会保留，成员 Bot 的 Shell 可能可以打开它。',
    );
    expect(call.mock.calls.some(([method]) => method === 'privateFolderRemove')).toBe(false);
    await press(buttonNamed('移除'));
    expect(call.mock.calls.find(([method]) => method === 'privateFolderRemove')?.[1]).toEqual({
      path: '/srv/finance',
    });
    expect(rows()).toHaveLength(0);
    await act(async () => flushOverlayFrames());
    expect(document.activeElement).toBe(addButton());
  });

  it('keeps the folder when the dialog is cancelled', async () => {
    const call = privateHost([folder('/srv/finance')]);
    await render(call);
    await press(buttonNamed('移除「/srv/finance」'));
    await press(buttonNamed(t('common.cancel')));
    expect(rows()).toHaveLength(1);
    expect(call.mock.calls.some(([method]) => method === 'privateFolderRemove')).toBe(false);
  });

  it('keeps the dialog open with the error when removal fails', async () => {
    await render(
      privateHost([folder('/srv/finance')], { privateFolderRemove: () => refuse('unavailable') }),
    );
    await press(buttonNamed('移除「/srv/finance」'));
    await press(buttonNamed('移除'));
    expect(alerts()).toContain('保存失败，再试一次。');
    expect(document.body.textContent).toContain('移除「/srv/finance」？');
  });
});

it('tells other people that only the Owner can grant it in shared folders', () => {
  const error = new BridgeCallError('private-folder-owner-required', 'Host English text');
  expect(teamErrorText(zhTranslate, error)).toBe('这是 Owner 的私有文件夹，只有 Owner 能授权。');
  expect(teamErrorText(enTranslate, error)).toBe(
    "This overlaps the Owner's private folder. Only the Owner can grant it.",
  );
});
