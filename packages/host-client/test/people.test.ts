import { describe, expect, it, vi } from 'vitest';
import { MethodRefused } from '../src/client-errors';
import { HostAnswerInvalid } from '../src/host-answer';
import {
  botAttentionItems,
  dismissHumanAttention,
  readHumanAssignmentContext,
  readHumanAttention,
  readTeamMode,
} from '../src/people';

const host = (value: unknown) => ({ call: vi.fn().mockResolvedValue(value) });
const at = '2026-11-20T00:00:00Z';
const item = {
  id: 'a',
  botSlug: 'tea',
  summary: 'Choose tea',
  createdAt: at,
  kind: 'user-question',
  category: 'action',
  channelId: 'dm-tea',
  channelName: 'Tea',
};
const contextRef = { slug: 'tea', sessionId: 's', sourceEventId: 'report' };
const context = {
  botSlug: 'tea',
  sessionId: 's',
  sourceEventId: 'report',
  title: 'Tea',
  description: 'Brew tea',
  purpose: 'Brew tea',
  canReply: true,
  reports: [{ sourceEventId: 'report', summary: 'Which tea?', state: 'waiting-human', at }],
};
const team = {
  isolation: 'trial',
  enabled: true,
  activeMembers: 1,
  ownerPasswordSet: true,
  insecureHttpAllowed: false,
  memberUrls: [],
  viewer: {
    humanId: 'mia',
    kind: 'member',
    displayName: 'Mia',
    mustChangePassword: false,
    models: { all: true },
    permissions: ['bots.createPrivate'],
    roleIds: ['member'],
    owner: false,
  },
};

describe('Human attention', () => {
  it('reads a normal page and a notification-only DM reply without a Channel name', async () => {
    const page = { items: [item] };
    await expect(readHumanAttention(host(page), {})).resolves.toEqual(page);
    const reply = {
      ...item,
      kind: 'channel-reply',
      category: 'replies',
      channelName: undefined,
      messageId: 'msg',
      sourceEventId: 'event',
      isUnread: true,
    };
    const notification = { items: [reply], notificationVersion: 1, nextCursor: 'next' };
    await expect(readHumanAttention(host(notification), { notifications: true })).resolves.toEqual(
      notification,
    );
  });

  it('reads the 1.8.0 Host action page whose repair item names its Human author (#6238)', async () => {
    const repair = {
      id: 'repair:7c1d2c0e-6d3a-4bb4-9c43-3f0d8f3f4a21:bot-b5981b5d5bae47a2b03f39a917b29a9b',
      category: 'action',
      kind: 'bot-message-needs-repair',
      createdAt: at,
      channelId: 'grp-2f0c6f7a-4f1e-4b8e-9d4e-0e2b8f3c1a77',
      channelName: 'Feedback group',
      botSlug: 'bot-b5981b5d5bae47a2b03f39a917b29a9b',
      summary: 'Can you check why the export fails?',
      messageId: 'msg-8f3a',
      sourceEventId: '7c1d2c0e-6d3a-4bb4-9c43-3f0d8f3f4a21',
      author: { kind: 'human', humanId: 'local-human', displayName: 'Vain' },
    };
    const handled = {
      ...item,
      id: 'handled:approval',
      kind: 'tool-approval',
      category: 'handled',
      messageId: 'request',
      sourceEventId: 'request-event',
      responseMessageId: 'decision',
      responseSourceEventId: 'decision-event',
      author: { kind: 'bot', slug: 'tea', displayName: 'Tea' },
    };
    const page = { items: [repair, handled], queryVersion: 1, source: 'all' };
    await expect(
      readHumanAttention(host(page), { category: 'action', queryVersion: 1, source: 'all' }),
    ).resolves.toEqual(page);
    const notifications = { items: [repair], notificationVersion: 1, nextCursor: 'next' };
    await expect(readHumanAttention(host(notifications), { notifications: true })).resolves.toEqual(
      notifications,
    );
  });

  it.each([
    { id: null },
    { kind: 'unknown' },
    { channelName: null },
    { unreadCount: -1 },
    { isUnread: 'true' },
    { author: { kind: 'bot', slug: 1 } },
    { author: { kind: 'human', displayName: 1 } },
    { author: { kind: 'remote-bot', hostId: 'h', slug: 'tea' } },
    {
      approval: {
        masked: true,
        kind: 'user-question',
        state: 'pending',
        botSlug: 'tea',
        requestedAt: at,
        decidedAt: 1,
      },
    },
    ...[
      'channelId',
      'messageId',
      'requestId',
      'assignmentSessionId',
      'sourceEventId',
      'responseMessageId',
      'responseSourceEventId',
      'snoozedUntil',
    ].map((key) => ({ [key]: null })),
    {
      kind: 'auto-rejection',
      messageId: 'm',
      sourceEventId: 'event',
      autoRejection: { toolName: 'reader' },
    },
    { category: 'handled', responseMessageId: 'reply' },
  ])('rejects a malformed attention row %j', async (change) => {
    await expect(
      readHumanAttention(host({ items: [{ ...item, ...change }] }), {}),
    ).rejects.toBeInstanceOf(HostAnswerInvalid);
  });

  it.each([
    { nextCursor: null },
    { queryVersion: '1' },
    { notificationVersion: 2 },
    { dismissed: 1 },
  ])('validates optional attention page fields %j', async (change) => {
    await expect(readHumanAttention(host({ items: [], ...change }), {})).rejects.toBeInstanceOf(
      HostAnswerInvalid,
    );
  });

  it('reads native Session requests without a Bot and rejects malformed ones', async () => {
    const native = {
      id: 'native-session:event-1',
      category: 'action',
      kind: 'native-session-input',
      createdAt: at,
      botSlug: '',
      summary: 'bash',
      requestId: 'event-1',
      nativeSession: {
        sessionId: 'native-1',
        input: 'approval',
        sessionTitle: 'Ship it',
        folderName: 'site',
        cwd: '/work/site',
        project: { key: 'remote:github.com/acme/site', name: 'Site', worktree: 'site' },
        request: { kind: 'approval', requestId: 'event-1', toolName: 'bash', reason: 'Deploy' },
      },
    };
    const page = { items: [item, native], source: 'all' };
    const read = await readHumanAttention(host(page), { source: 'all' });
    expect(read).toEqual(page);
    expect(botAttentionItems(read.items)).toEqual([item]);
    for (const folderLook of [
      { color: 'purple' },
      { favicon: '/api/botharness/workspace-favicon?w=abc&v=1' },
      { icon: { kind: 'monogram' } },
      { icon: { kind: 'symbol', id: 'globe' } },
      { icon: { kind: 'emoji', emoji: '🧪' } },
    ]) {
      const items = [{ ...native, nativeSession: { ...native.nativeSession, folderLook } }];
      await expect(readHumanAttention(host({ items }), {})).resolves.toMatchObject({ items });
    }
    for (const bad of [
      { ...native, botSlug: 'tea' },
      { ...native, category: 'info' },
      { ...native, requestId: undefined },
      { ...native, nativeSession: { sessionId: 'native-1', input: 'other' } },
      { ...native, nativeSession: { input: 'approval' } },
      { ...native, nativeSession: { ...native.nativeSession, folderName: 7 } },
      { ...native, nativeSession: { ...native.nativeSession, cwd: 7 } },
      { ...native, nativeSession: { ...native.nativeSession, project: { key: 'k' } } },
      { ...native, nativeSession: { ...native.nativeSession, project: 'Site' } },
      ...[
        null,
        [],
        { color: 7 },
        { favicon: 7 },
        { favicon: 'https://example.test/favicon.png' },
        { icon: { kind: 'other' } },
        { icon: { kind: 'symbol' } },
        { icon: { kind: 'symbol', id: 7 } },
        { icon: { kind: 'emoji', emoji: 7 } },
      ].map((folderLook) => ({
        ...native,
        nativeSession: { ...native.nativeSession, folderLook },
      })),
      { ...native, unreadCount: 'bad' },
      { ...native, isUnread: 'yes' },
      { ...native, snoozedUntil: 7 },
      ...[{ reason: 7 }, { callId: 7 }, { preview: 7 }, { toolName: '' }].map((bad) => ({
        ...native,
        nativeSession: {
          ...native.nativeSession,
          request: { ...native.nativeSession.request, ...bad },
        },
      })),
      ...[
        [{ id: 'q', question: 7 }],
        [{ id: 'q', question: 'Which?', options: [{ label: 7 }] }],
        [{ id: 'q', question: 'Which?', multiSelect: 'yes' }],
        [{ question: 'Which?' }],
      ].map((questions) => ({
        ...native,
        nativeSession: {
          ...native.nativeSession,
          input: 'question',
          request: { kind: 'question', requestId: 'event-1', questions },
        },
      })),
      {
        ...native,
        nativeSession: {
          ...native.nativeSession,
          request: { kind: 'approval', requestId: 'other', toolName: 'bash' },
        },
      },
      {
        ...native,
        nativeSession: {
          ...native.nativeSession,
          request: { kind: 'question', requestId: 'event-1', questions: [] },
        },
      },
      { ...item, nativeSession: native.nativeSession },
    ])
      await expect(readHumanAttention(host({ items: [bad] }), {})).rejects.toBeInstanceOf(
        HostAnswerInvalid,
      );
    await expect(
      readHumanAttention(host({ items: [], source: 'everything' }), {}),
    ).rejects.toBeInstanceOf(HostAnswerInvalid);
  });

  it('retries without source when an older Host gateway refuses the argument', async () => {
    const call = vi
      .fn()
      .mockRejectedValueOnce(new MethodRefused('gateway/arguments-invalid', 'unexpected "source"'))
      .mockResolvedValueOnce({ items: [item] });
    await expect(
      readHumanAttention({ call }, { category: 'action', source: 'all' }),
    ).resolves.toEqual({ items: [item] });
    expect(call.mock.calls).toEqual([
      ['humanAttention', { category: 'action', source: 'all' }],
      ['humanAttention', { category: 'action' }],
    ]);
    const refused = vi.fn().mockRejectedValue(new MethodRefused('remote-access/denied', 'no'));
    await expect(readHumanAttention({ call: refused }, { source: 'all' })).rejects.toThrow('no');
    expect(refused).toHaveBeenCalledTimes(1);
    const old = vi.fn().mockRejectedValue(new MethodRefused('gateway/arguments-invalid', 'x'));
    await expect(readHumanAttention({ call: old }, { category: 'action' })).rejects.toThrow('x');
    expect(old).toHaveBeenCalledTimes(1);
  });

  it('requires both counts and a boolean continuation on the dismissal receipt', async () => {
    const receipt = { accepted: true, dismissed: 3, read: 2, more: false };
    await expect(dismissHumanAttention(host(receipt), { category: 'action' })).resolves.toEqual(
      receipt,
    );
    for (const change of [
      { accepted: false },
      { dismissed: undefined },
      { read: undefined },
      { read: -1 },
      { more: 0 },
    ])
      await expect(
        dismissHumanAttention(host({ ...receipt, ...change }), {}),
      ).rejects.toBeInstanceOf(HostAnswerInvalid);
  });
});

describe('Human Assignment context', () => {
  it('returns the requested context with and without reply and navigation fields', async () => {
    await expect(readHumanAssignmentContext(host({ context }), contextRef)).resolves.toEqual({
      context,
    });
    const complete = {
      ...context,
      hasOlder: true,
      hasNewer: false,
      reply: { id: 'reply', at, body: 'Green' },
    };
    await expect(
      readHumanAssignmentContext(host({ context: complete }), contextRef),
    ).resolves.toEqual({ context: complete });
  });

  it.each([
    { hasOlder: null },
    { hasNewer: 0 },
    { purpose: undefined },
    { sessionId: 'other' },
    { reply: { id: 'reply', body: 'Green' } },
    { reports: [] },
    { reports: [{ ...context.reports[0], state: 'done' }] },
    { reports: [{ ...context.reports[0], sourceEventId: 'other' }] },
  ])('rejects malformed or mismatched context %j', async (change) => {
    await expect(
      readHumanAssignmentContext(host({ context: { ...context, ...change } }), contextRef),
    ).rejects.toBeInstanceOf(HostAnswerInvalid);
  });
});

describe('Team mode', () => {
  it('reads member status and optional Host confinement fields', async () => {
    await expect(readTeamMode(host(team))).resolves.toEqual(team);
    const owner = {
      ...team,
      suspendedMembers: 2,
      privateAccessNotice: true,
      confinement: { enforcement: 'partial', filesystem: true, network: false, missing: ['nft'] },
      viewer: {
        ...team.viewer,
        kind: 'owner',
        owner: true,
        models: { all: false, providers: ['p'], routes: [] },
      },
    };
    await expect(readTeamMode(host(owner))).resolves.toEqual(owner);
  });

  it.each([
    { enabled: 'true' },
    { privateAccessNotice: false },
    { suspendedMembers: null },
    { confinement: { enforcement: 'full', filesystem: true, network: true, missing: [42] } },
    { viewer: { ...team.viewer, permissions: [false] } },
    { viewer: { ...team.viewer, models: { all: false, providers: [] } } },
  ])('rejects invalid Team mode data %j', async (change) => {
    await expect(readTeamMode(host({ ...team, ...change }))).rejects.toBeInstanceOf(
      HostAnswerInvalid,
    );
  });
});
