import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/core.js';
import { humanContext, OWNER_HUMAN_CONTEXT, type HumanContext } from '../src/humans/context.js';
import {
  withNativeSessionAttention,
  type NativeSessionAttentionEntry,
  type NativeSessionFolder,
} from '../src/features/activity/native-session-attention.js';
import type { HumanAttentionItem, HumanAttentionQuery } from '../src/runtime/human-attention.js';
import { notificationAttentionPage } from '../src/runtime/notification-attention.js';
import { createTempRoot } from './helpers.js';

const botItem = (id: string, createdAt: string): HumanAttentionItem => ({
  id,
  category: 'action',
  kind: 'tool-approval',
  createdAt,
  botSlug: 'ada',
  summary: 'Ada wants to run bash',
  channelId: 'dm-ada',
  channelName: 'Ada',
  messageId: id,
});

const entry = (over: Partial<NativeSessionAttentionEntry> = {}): NativeSessionAttentionEntry => ({
  sessionId: 'native-1',
  requestId: 'event-1',
  input: 'approval',
  summary: 'bash · Deploy the site',
  createdAt: '2026-11-25T10:00:01.000Z',
  sessionTitle: 'Ship the landing page',
  folderName: 'site',
  cwd: '/work/site',
  request: { kind: 'approval', requestId: 'event-1', toolName: 'bash', reason: 'Deploy the site' },
  ...over,
});

function setup(
  options: {
    enabled?: boolean;
    entries?: NativeSessionAttentionEntry[];
    folder?: (cwd: string) => NativeSessionFolder;
  } = {},
) {
  const list = vi.fn<HumanAttentionQuery['list']>((_human, input) => ({
    items:
      input.category === undefined || input.category === 'action'
        ? [
            botItem('approval:1', '2026-11-25T10:00:00.000Z'),
            botItem('approval:2', '2026-11-25T10:00:02.000Z'),
          ]
        : [],
    nextCursor: 'next',
  }));
  const status = vi.fn<HumanAttentionQuery['status']>(() => ({ unreadCount: 2, hasAction: false }));
  const base = { list, status } as unknown as HumanAttentionQuery;
  let enabled = options.enabled ?? true;
  const owner = (human: HumanContext) =>
    human.caller !== 'bot' && human.humanId === OWNER_HUMAN_CONTEXT.humanId;
  const query = withNativeSessionAttention(base, {
    source: () => ({ list: () => options.entries ?? [entry()], subscribe: () => () => {} }),
    enabled: () => enabled,
    owner,
    ...(options.folder === undefined ? {} : { folder: options.folder }),
  });
  return { query, list, status, setEnabled: (value: boolean) => (enabled = value) };
}

describe('native Session attention in Activity', () => {
  it('invalidates live Activity when the look of a pending native Session changes', async () => {
    const core = createCore({ dshHome: createTempRoot('native-attention-look-') });
    const frames = core.live
      .followRoster(OWNER_HUMAN_CONTEXT, AbortSignal.timeout(2_000))
      [Symbol.asyncIterator]();
    const current = () =>
      core.humanAttention.list(OWNER_HUMAN_CONTEXT, { source: 'native' }).items[0]?.nativeSession;
    let stop: (() => void) | undefined;
    try {
      await frames.next();
      stop = core.contributeNativeSessionAttention({
        list: () => [entry()],
        subscribe: () => () => {},
      });
      expect((await frames.next()).value).toEqual({ type: 'attention' });
      expect(current()).not.toHaveProperty('folderLook');
      core.workspaceLooks.set('/work/site', { color: 'purple' });
      expect((await frames.next()).value).toEqual({ type: 'attention' });
      expect(current()?.folderLook).toEqual({ color: 'purple' });

      core.workspaceLooks.clear('/work/site');
      expect((await frames.next()).value).toEqual({ type: 'attention' });
      expect(current()).not.toHaveProperty('folderLook');
    } finally {
      stop?.();
      await frames.return?.();
      core.live.close();
      await core.runtime.close();
      core.operationalDatabase.close();
    }
  });

  it('carries the project and look of the Session folder, and neither for a plain folder', () => {
    const look = { color: 'purple', icon: { kind: 'emoji', emoji: '🧪' } } as const;
    const project = { key: 'remote:github.com/acme/site', name: 'Site', root: '/work/site' };
    const { query } = setup({
      entries: [entry(), entry({ requestId: 'event-2', cwd: '/work/plain' })],
      folder: (cwd) => (cwd === '/work/site' ? { project, look } : {}),
    });
    const native = query
      .list(OWNER_HUMAN_CONTEXT, { category: 'action', source: 'native' })
      .items.map((item) => item.nativeSession);
    expect(native[0]).toMatchObject({ project, folderLook: look });
    expect(native[1]).not.toHaveProperty('folderLook');
    expect(native[1]).not.toHaveProperty('project');
  });

  it('names a worktree request by its repository and shows the main checkout look', async () => {
    const base = realpathSync(createTempRoot('native-attention-project-'));
    const git = (cwd: string, ...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.com',
          '-c',
          'init.defaultBranch=main',
          ...args,
        ],
        {
          cwd,
          stdio: 'ignore',
          windowsHide: true,
          env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
        },
      );
    const main = join(base, 'shop');
    mkdirSync(main);
    git(main, 'init', '-q');
    git(main, 'remote', 'add', 'origin', 'git@github.com:acme/Shop.git');
    git(main, 'commit', '-q', '--allow-empty', '-m', 'init');
    const worktree = join(base, 'shop-wt-login');
    git(main, 'worktree', 'add', '-q', '-b', 'login', worktree);
    const core = createCore({ dshHome: join(base, 'home') });
    const current = () =>
      core.humanAttention.list(OWNER_HUMAN_CONTEXT, { source: 'native' }).items[0]?.nativeSession;
    const stop = core.contributeNativeSessionAttention({
      list: () => [entry({ cwd: worktree, folderName: 'shop-wt-login' })],
      subscribe: () => () => {},
    });
    try {
      await vi.waitFor(() =>
        expect(current()?.project).toEqual({
          key: 'remote:github.com/acme/shop',
          name: 'Shop',
          root: main,
          worktree: 'shop-wt-login',
        }),
      );
      core.workspaceLooks.set(main, { color: 'purple' });
      expect(current()?.folderLook).toEqual({ color: 'purple' });
    } finally {
      stop();
      core.live.close();
      await core.runtime.close();
      core.operationalDatabase.close();
    }
  });

  it('adds native requests to notification discovery only when the read asks and the switch is on', () => {
    const { query, setEnabled } = setup();
    const read = (source?: 'all') =>
      notificationAttentionPage(OWNER_HUMAN_CONTEXT, query, source ? { source } : {}).items.map(
        (item) => item.id,
      );
    expect(read('all')).toContain('native-session:event-1');
    expect(read()).not.toContain('native-session:event-1');
    setEnabled(false);
    expect(read('all')).not.toContain('native-session:event-1');
  });

  it('keeps Activity Bot-only unless the read asks for native Sessions', () => {
    const { query, list } = setup();
    const page = query.list(OWNER_HUMAN_CONTEXT, { category: 'action' });
    expect(page.items.map((item) => item.id)).toEqual(['approval:1', 'approval:2']);
    expect(list.mock.calls[0]?.[1]).not.toHaveProperty('source');
  });

  it('merges native requests into the first action page in the requested order', () => {
    const { query } = setup();
    const oldest = query.list(OWNER_HUMAN_CONTEXT, { category: 'action', source: 'all' });
    expect(oldest.items.map((item) => item.id)).toEqual([
      'approval:1',
      'native-session:event-1',
      'approval:2',
    ]);
    expect(oldest.nextCursor).toBe('next');
    expect(oldest.items[1]).toEqual({
      id: 'native-session:event-1',
      category: 'action',
      kind: 'native-session-input',
      createdAt: '2026-11-25T10:00:01.000Z',
      botSlug: '',
      summary: 'bash · Deploy the site',
      requestId: 'event-1',
      nativeSession: {
        sessionId: 'native-1',
        input: 'approval',
        sessionTitle: 'Ship the landing page',
        folderName: 'site',
        cwd: '/work/site',
        request: {
          kind: 'approval',
          requestId: 'event-1',
          toolName: 'bash',
          reason: 'Deploy the site',
        },
      },
    });
    const newest = query.list(OWNER_HUMAN_CONTEXT, { source: 'all', sort: 'newest' });
    expect(newest.items.map((item) => item.id)).toEqual([
      'approval:2',
      'native-session:event-1',
      'approval:1',
    ]);
  });

  it('lists only native requests for the native source and skips the database read', () => {
    const { query, list } = setup();
    expect(
      query.list(OWNER_HUMAN_CONTEXT, { source: 'native' }).items.map((item) => item.id),
    ).toEqual(['native-session:event-1']);
    expect(list).not.toHaveBeenCalled();
  });

  it('shows native requests only to the Host Owner, never to Team members or Bot callers', () => {
    const { query } = setup();
    const member = humanContext('alice');
    const bot = Object.freeze({ ...OWNER_HUMAN_CONTEXT, caller: 'bot' as const });
    for (const human of [member, bot])
      expect(query.list(human, { source: 'all' }).items.some((item) => item.botSlug === '')).toBe(
        false,
      );
  });

  it('reports native-only status from native requests alone, never Bot actions', () => {
    const { query, status } = setup({ entries: [] });
    status.mockReturnValue({ unreadCount: 2, hasAction: true });
    expect(query.status(OWNER_HUMAN_CONTEXT, false, 'native').hasAction).toBe(false);
    expect(query.status(OWNER_HUMAN_CONTEXT, false, 'all').hasAction).toBe(true);
    expect(query.status(OWNER_HUMAN_CONTEXT, false).hasAction).toBe(true);
    const withNative = setup();
    withNative.status.mockReturnValue({ unreadCount: 2, hasAction: false });
    expect(withNative.query.status(OWNER_HUMAN_CONTEXT, false, 'native').hasAction).toBe(true);
  });

  it('ends native-only notification discovery before replies and Bot DM replies', () => {
    const { query } = setup();
    const dmReplies = vi.fn(() => [botItem('dm-reply', '2026-11-25T10:00:03.000Z')]);
    const attention = {
      list: (human: HumanContext, input: Parameters<HumanAttentionQuery['list']>[1]) => {
        const { nextCursor: _next, ...page } = query.list(human, input);
        return page;
      },
      dmReplies,
    } as unknown as Pick<HumanAttentionQuery, 'list' | 'dmReplies'>;
    const walk = (source?: 'native' | 'all') => {
      const ids: string[] = [];
      let cursor: string | undefined;
      for (let guard = 0; guard < 10; guard++) {
        const page = notificationAttentionPage(OWNER_HUMAN_CONTEXT, attention, {
          ...(source === undefined ? {} : { source }),
          ...(cursor === undefined ? {} : { cursor }),
        });
        ids.push(...page.items.map((item) => item.id));
        cursor = page.nextCursor;
        if (cursor === undefined) break;
      }
      return ids;
    };
    expect(walk('native')).toEqual(['native-session:event-1']);
    expect(dmReplies).not.toHaveBeenCalled();
    expect(walk('all')).toContain('dm-reply');
    expect(walk('all')).toContain('native-session:event-1');
  });

  it('drops native requests from Activity while nativeSessionAttention is off', () => {
    const { query, setEnabled } = setup();
    setEnabled(false);
    expect(query.list(OWNER_HUMAN_CONTEXT, { source: 'native' }).items).toEqual([]);
    expect(query.status(OWNER_HUMAN_CONTEXT, false, 'all').hasAction).toBe(false);
    setEnabled(true);
    expect(query.status(OWNER_HUMAN_CONTEXT, false, 'all').hasAction).toBe(true);
    expect(query.status(OWNER_HUMAN_CONTEXT, false).hasAction).toBe(false);
  });

  it('keeps native requests off later pages and out of Bot, Channel and set-aside filters', () => {
    const { query } = setup();
    const native = (input: Parameters<HumanAttentionQuery['list']>[1]) =>
      query
        .list(OWNER_HUMAN_CONTEXT, { source: 'all', ...input })
        .items.filter((item) => item.kind === 'native-session-input');
    expect(native({ cursor: 'page-2' })).toEqual([]);
    expect(native({ botSlug: 'ada' })).toEqual([]);
    expect(native({ channelId: 'dm-ada' })).toEqual([]);
    expect(native({ snoozed: true })).toEqual([]);
    expect(native({ dismissed: true })).toEqual([]);
    expect(native({ category: 'replies' })).toEqual([]);
    expect(native({ search: 'landing' })).toHaveLength(1);
    expect(native({ search: 'nothing like it' })).toEqual([]);
  });
});
