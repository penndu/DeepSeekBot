import type { ChannelAssignmentSummary, ChannelListItem } from '@botharness/host-protocol/wire';
import { expect, it } from 'vitest';

import {
  createRosterSection,
  readChannelAssignments,
  readChannels,
} from '../src/channel-management';
import { MethodRefused } from '../src/client-errors';
import { HostAnswerInvalid } from '../src/host-answer';

const at = '2026-11-20T00:00:00Z';
const channel = { id: 'group-team', type: 'group', name: 'Team', members: ['ada'] };
const humanMember = { humanId: 'human-1', displayName: 'Lee', avatarVersion: 'v1' };
const invitation = { id: 'invite-1', targetBotSlug: 'ada', status: 'pending' } as const;
const joinRequest = { id: 'join-1', requesterBotSlug: 'grace', status: 'accepted' } as const;
const latestMessage = { id: 'message-1', at, body: 'Ready' };

it('preserves Channels with absent or valid optional fields', async () => {
  const detailed = {
    ...channel,
    id: 'group-archived',
    createdAt: at,
    updatedAt: at,
    deletedAt: at,
    avatar: 'avatar',
    ownerBotSlug: 'ada',
    humanParticipants: ['human-1'],
    humanMembers: [humanMember],
    invitations: [invitation],
    joinRequests: [joinRequest],
    latestMessage: {
      ...latestMessage,
      author: { kind: 'human', humanId: humanMember.humanId, displayName: humanMember.displayName },
    },
  } satisfies ChannelListItem;
  const dm = { ...channel, id: 'dm-ada', type: 'dm', botSlug: 'ada', latestMessage };
  const channels = [channel, detailed, dm];
  await expect(readChannels({ call: async () => ({ channels }) })).resolves.toEqual(channels);
});

it.each<[string, unknown]>([
  ['createdAt', 1],
  ['updatedAt', null],
  ['deletedAt', false],
  ['botSlug', null],
  ['humanParticipants', ['human-1', 3]],
  ['humanMembers', [{ ...humanMember, avatarVersion: 2 }]],
  ['avatar', {}],
  ['ownerBotSlug', 3],
  ['invitations', [{ ...invitation, targetBotSlug: null }]],
  ['joinRequests', [{ ...joinRequest, status: 'unknown' }]],
  ['latestMessage', { ...latestMessage, body: 7 }],
  ['latestMessage', { ...latestMessage, author: { kind: 'bot' } }],
  ['latestMessage', { ...latestMessage, author: { kind: 'human', displayName: null } }],
  ['latestMessage', { ...latestMessage, author: null }],
])('rejects a Channel with malformed %s', async (field, value) => {
  const channels = [channel, { ...channel, [field]: value }];
  await expect(readChannels({ call: async () => ({ channels }) })).rejects.toBeInstanceOf(
    HostAnswerInvalid,
  );
});

const assignment = {
  sessionId: 'session-1',
  botSlug: 'ada',
  title: 'Review',
  description: '',
  activity: 'working',
  createdAt: at,
  updatedAt: at,
} satisfies ChannelAssignmentSummary;
const report = { state: 'progress', summary: 'Ready', at } as const;
const route = { provider: 'deepseek', model: 'deepseek-v4-flash' };

it('preserves Assignments with absent or valid optional fields', async () => {
  const detailed = {
    ...assignment,
    sessionId: 'session-2',
    archivedAt: at,
    subagentCount: 0,
    modelRoute: { ...route, reasoningEffort: 'high' },
    latestReport: { ...report, expectsReply: false },
  } satisfies ChannelAssignmentSummary;
  const assignments = [assignment, detailed];
  await expect(
    readChannelAssignments({ call: async () => ({ assignments }) }, channel.id),
  ).resolves.toEqual(assignments);
});

it.each<[string, unknown]>([
  ['archivedAt', null],
  ['subagentCount', '1'],
  ['modelRoute', null],
  ['modelRoute', { ...route, provider: 5 }],
  ['modelRoute', { ...route, model: null }],
  ['modelRoute', { ...route, reasoningEffort: null }],
  ['latestReport', { ...report, expectsReply: 'yes' }],
])('rejects an Assignment with malformed %s', async (field, value) => {
  const assignments = [assignment, { ...assignment, [field]: value }];
  await expect(
    readChannelAssignments({ call: async () => ({ assignments }) }, channel.id),
  ).rejects.toBeInstanceOf(HostAnswerInvalid);
});

it('rejects malformed Section membership instead of replacing it', async () => {
  const answer = (channelIds: unknown) => ({
    call: async () => ({ section: { id: 'section-1', name: 'Work', channelIds } }),
  });
  await expect(createRosterSection(answer(['group-team']) as never, 'Work')).resolves.toEqual({
    id: 'section-1',
    name: 'Work',
    channelIds: ['group-team'],
  });
  await expect(createRosterSection(answer(undefined) as never, 'Work')).resolves.toEqual({
    id: 'section-1',
    name: 'Work',
    channelIds: [],
  });
  for (const invalid of [[42], ['group-team', ''], 'group-team', null])
    await expect(createRosterSection(answer(invalid) as never, 'Work')).rejects.toBeInstanceOf(
      HostAnswerInvalid,
    );
});

it('pages the preview Channel list and keeps an older Host on its full answer', async () => {
  const rows = Array.from({ length: 3 }, (_, index) => ({ ...channel, id: `group-${index}` }));
  const calls: unknown[] = [];
  const partial: number[] = [];
  const paged = await readChannels(
    {
      call: async (_method: string, args?: Record<string, unknown>) => {
        calls.push(args);
        return args?.['cursor'] === undefined
          ? { channels: rows.slice(0, 2), nextCursor: 'c1' }
          : { channels: rows.slice(2) };
      },
    },
    { preview: true, onPage: (page) => partial.push(page.length) },
  );
  expect(paged).toEqual(rows);
  expect(partial).toEqual([2]);
  expect(calls).toEqual([
    { preview: true, limit: 20 },
    { preview: true, limit: 200, cursor: 'c1' },
  ]);
  const older = await readChannels(
    { call: async () => ({ channels: rows }) },
    { preview: true, onPage: () => partial.push(-1) },
  );
  expect(older).toEqual(rows);
  expect(partial).toEqual([2]);
});

it('stops paging when a Host repeats its cursor', async () => {
  let calls = 0;
  const rows = await readChannels(
    {
      call: async () => {
        calls += 1;
        return { channels: [channel], nextCursor: 'same' };
      },
    },
    { preview: true },
  );
  expect(rows).toHaveLength(2);
  expect(calls).toBe(2);
});

it('reads the whole list once when an older Host refuses the page arguments', async () => {
  const calls: unknown[] = [];
  const rows = await readChannels(
    {
      call: async (_method: string, args?: Record<string, unknown>) => {
        calls.push(args);
        if (args?.['limit'] !== undefined)
          throw new MethodRefused('gateway/arguments-invalid', 'unexpected "preview", "limit"');
        return { channels: [channel] };
      },
    },
    { preview: true },
  );
  expect(rows).toEqual([channel]);
  expect(calls).toEqual([{ preview: true, limit: 20 }, {}]);
  await expect(
    readChannels(
      {
        call: async () => {
          throw new MethodRefused('permission-required', 'no');
        },
      },
      { preview: true },
    ),
  ).rejects.toMatchObject({ code: 'permission-required' });
});
