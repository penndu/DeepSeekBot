// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { dialogPrimitives, shellPrimitives } = await import('./primitive-mocks.js');
  return {
    ...shellPrimitives(),
    ...dialogPrimitives(),
    relativeTime: () => ({ unit: 'minutes', n: 5 }),
  };
});

import type { ImportableSession, ImportProduct } from '@botharness/host-client/session-bot';
import { CreateBotFromSessionsModal } from '../src/client/bot-create-sessions.js';
import { zhTranslate as t } from '../src/client/locale.js';

const now = Date.now();
const row = (
  sessionId: string,
  cwd: string,
  minutes: number,
  title?: string,
): ImportableSession => ({
  sessionId,
  source: { kind: 'native' },
  product: 'deepseek',
  cwd,
  workspacePath: cwd === '/work/app/api' ? '/work/app' : cwd,
  folderName: cwd.split('/').pop()!,
  running: false,
  lastPromptAt: now - minutes * 60_000,
  updatedAt: now - minutes * 60_000,
  ...(title === undefined ? {} : { title }),
});

const rows = [
  row('a1', '/work/app', 5, 'Fix login'),
  row('b1', '/work/docs', 10, 'Write guide'),
  row('a2', '/work/app', 20, 'Add tests'),
  row('a3', '/work/app/api', 30),
];

async function mount(
  sessions: ImportableSession[],
  createBotFromSessions: (...args: never[]) => Promise<never>,
  extra: { product?: ImportProduct; sectionId?: string } = {},
) {
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const onCreated = vi.fn();
  await act(() =>
    root.render(
      createElement(CreateBotFromSessionsModal, {
        t,
        actions: { importableSessions: async () => sessions, createBotFromSessions },
        onCancel: vi.fn(),
        onCreated,
        ...extra,
      }),
    ),
  );
  await act(async () => {});
  const q = <E extends HTMLElement = HTMLElement>(selector: string, scope: ParentNode = document) =>
    scope.querySelector<E>(selector)!;
  const bots = () =>
    [...document.body.querySelectorAll<HTMLElement>('[data-import-bot]')].map((item) => ({
      item,
      name: item.querySelector('input')!.value,
      folders: [...item.querySelectorAll('[data-import-bot-folder]')].map((chip) =>
        chip.getAttribute('data-import-bot-folder'),
      ),
    }));
  const type = async (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(() => {
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const click = async (element: HTMLElement) => act(async () => element.click());
  return {
    q,
    bots,
    type,
    click,
    onCreated,
    unmount: async () => {
      await act(() => root.unmount());
      node.remove();
    },
  };
}

it('plans one Bot per Session folder and creates them all in one submit', async () => {
  const createBotFromSessions = vi.fn(async () => ({}) as never);
  const view = await mount(rows, createBotFromSessions, { sectionId: 'sec-1' });
  try {
    expect(view.q('[data-import-source="deepseek"]').getAttribute('aria-pressed')).toBe('true');
    expect(view.bots().map(({ name, folders }) => ({ name, folders }))).toEqual([
      { name: 'app', folders: ['/work/app'] },
      { name: 'docs', folders: ['/work/docs'] },
    ]);
    const submit = view.q<HTMLButtonElement>('[data-sessions-create]');
    expect(submit.textContent).toBe('创建 2 个 Bot');

    const docs = view.bots()[1]!.item;
    await view.click(view.q('[data-import-bot-edit]', docs));
    await view.type(
      view.q<HTMLInputElement>('input[data-import-bot-about]', docs),
      'Keeps the guides',
    );
    await view.type(docs.querySelector('input')!, 'Doc keeper');

    await view.click(submit);
    expect(createBotFromSessions).toHaveBeenCalledTimes(2);
    expect(createBotFromSessions).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        displayName: 'app',
        sessionIds: ['a1', 'a2', 'a3'],
        language: 'zh',
        workspacePaths: ['/work/app'],
      }),
      'sec-1',
    );
    expect(createBotFromSessions).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        displayName: 'Doc keeper',
        description: 'Keeps the guides',
        sessionIds: ['b1'],
        workspacePaths: ['/work/docs'],
      }),
      'sec-1',
    );
    expect(view.onCreated).toHaveBeenCalledOnce();
  } finally {
    await view.unmount();
  }
});

it('guides to DeepSeek when the computer has no Sessions yet', async () => {
  const view = await mount([], vi.fn());
  try {
    expect(document.body.textContent).toContain('这台电脑上还没有 Session');
    expect(view.q<HTMLButtonElement>('[data-sessions-create]').disabled).toBe(true);
  } finally {
    await view.unmount();
  }
});

it('retries only the Bots that failed, with the same operation key', async () => {
  const createBotFromSessions = vi
    .fn()
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue({});
  const view = await mount(rows, createBotFromSessions);
  try {
    const submit = view.q<HTMLButtonElement>('[data-sessions-create]');
    await view.click(submit);
    expect(view.q('[data-intro-import-create-failed]')).not.toBeNull();
    expect(view.bots()[0]!.item.hasAttribute('data-import-bot-created')).toBe(true);
    expect(submit.textContent).toBe('创建 1 个 Bot');
    expect(view.onCreated).not.toHaveBeenCalled();

    await view.click(submit);
    expect(createBotFromSessions).toHaveBeenCalledTimes(3);
    const keys = createBotFromSessions.mock.calls.map(
      ([input]) => (input as { operationKey: string }).operationKey,
    );
    expect(keys[1]).toMatch(/^sessions:/);
    expect(keys[2]).toBe(keys[1]);
    expect(view.onCreated).toHaveBeenCalledOnce();
  } finally {
    await view.unmount();
  }
});

it('starts from the chosen product, adds another, and marks folders that become Workspaces', async () => {
  const createBotFromSessions = vi.fn(async () => ({}) as never);
  const imported: ImportableSession[] = [
    {
      ...row('claude-code:c1', '/home/me/shop', 1, 'Checkout'),
      product: 'claude-code',
      addsWorkspace: true,
    },
    {
      ...row('claude-code:c2', '/home/me/shop/web', 2),
      product: 'claude-code',
      addsWorkspace: true,
    },
    { ...row('codex:x1', '/work/app', 3, 'Rate limit'), product: 'codex' },
  ];
  const view = await mount([...rows, ...imported], createBotFromSessions, {
    product: 'claude-code',
  });
  try {
    expect(view.q('[data-import-source="claude-code"]').getAttribute('aria-pressed')).toBe('true');
    expect(view.q('[data-import-source="deepseek"]').getAttribute('aria-pressed')).toBe('false');
    expect(view.bots().map(({ name, folders }) => ({ name, folders }))).toEqual([
      { name: 'shop', folders: ['/home/me/shop'] },
      { name: 'web', folders: ['/home/me/shop/web'] },
    ]);
    expect(view.q('[data-import-bot-folder="/home/me/shop"]').textContent).toContain('新工作区');

    await view.click(view.q('[data-import-source="codex"]'));
    expect(view.bots().map(({ name }) => name)).toEqual(['shop', 'web', 'app']);

    await view.click(view.q('[data-import-bot-remove]', view.bots()[1]!.item));
    const shop = view.bots()[0]!.item;
    await view.click(view.q('[data-import-bot-edit]', shop));
    await view.click(
      view.q('[data-import-folder="/home/me/shop/web"] input[type="checkbox"]', shop),
    );
    await view.click(view.q<HTMLButtonElement>('[data-sessions-create]'));
    expect(createBotFromSessions).toHaveBeenCalledWith(
      expect.objectContaining({
        displayName: 'shop',
        sessionIds: ['claude-code:c1', 'claude-code:c2'],
        workspacePaths: ['/home/me/shop'],
        addWorkspaces: true,
      }),
      undefined,
    );
    expect(createBotFromSessions).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'app', sessionIds: ['codex:x1'] }),
      undefined,
    );
  } finally {
    await view.unmount();
  }
});

it('plans one Bot per repository across its worktrees, named and pictured by the project', async () => {
  const createBotFromSessions = vi.fn(async () => ({}) as never);
  const project = { key: 'remote:github.com/acme/shop', name: 'Shop', root: '/work/shop' };
  const favicon = '/api/botharness/workspace-favicon?w=1&v=1';
  const view = await mount(
    [
      { ...row('s1', '/work/shop', 1, 'Checkout'), project, folderLook: { favicon } },
      {
        ...row('s2', '/work/shop-wt-login', 2, 'Login'),
        workspacePath: '/work/shop',
        project: { ...project, worktree: 'shop-wt-login' },
      },
      row('d1', '/work/docs', 3),
    ],
    createBotFromSessions,
  );
  try {
    expect(view.bots().map(({ name, folders }) => ({ name, folders }))).toEqual([
      { name: 'Shop', folders: ['/work/shop'] },
      { name: 'docs', folders: ['/work/docs'] },
    ]);
    const shop = view.bots()[0]!.item;
    expect(view.q<HTMLImageElement>('[data-folder-favicon]', shop).getAttribute('src')).toBe(
      `.${favicon}`,
    );
    await view.click(view.q('[data-import-bot-edit]', shop));
    expect(view.q('[data-import-folder="/work/shop"]', shop).textContent).toContain(
      '/work/shop · 1 个 worktree',
    );
    await view.click(view.q<HTMLButtonElement>('[data-sessions-create]'));
    expect(createBotFromSessions).toHaveBeenCalledWith(
      expect.objectContaining({
        displayName: 'Shop',
        sessionIds: ['s1', 's2'],
        workspacePaths: ['/work/shop'],
      }),
      undefined,
    );
  } finally {
    await view.unmount();
  }
});

it('shows the first Sessions while older ones load, and enables Create once all arrive', async () => {
  let finish: (all: ImportableSession[]) => void = () => {};
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const older = [...rows, row('c1', '/work/old', 600, 'Old notes')];
  await act(() =>
    root.render(
      createElement(CreateBotFromSessionsModal, {
        t,
        actions: {
          importableSessions: (onRows?: (shown: ImportableSession[]) => void) =>
            new Promise<ImportableSession[]>((resolve) => {
              onRows?.(rows.slice(0, 2));
              finish = resolve;
            }),
          createBotFromSessions: vi.fn(),
        },
        onCancel: vi.fn(),
        onCreated: vi.fn(),
      }),
    ),
  );
  try {
    const submit = () => document.querySelector<HTMLButtonElement>('[data-sessions-create]')!;
    const names = () =>
      [...document.querySelectorAll<HTMLElement>('[data-import-bot] input')].map(
        (input) => (input as HTMLInputElement).value,
      );
    expect(names()).toEqual(['app', 'docs']);
    expect(submit().disabled).toBe(true);
    expect(submit().textContent).toBe(t('bot.create.sessions.loading'));

    await act(async () => finish(older));
    expect(submit().disabled).toBe(false);
    expect(names()).toEqual(['app', 'docs', 'old']);
    expect(submit().textContent).toBe('创建 3 个 Bot');
  } finally {
    await act(() => root.unmount());
    node.remove();
  }
});
