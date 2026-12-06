import { describe, expect, it } from 'vitest';

import {
  botChannels,
  botProfileResource,
  loadBotProfile,
  loadMemoryFile,
  loadMemoryFolderPage,
  loadProfileWork,
  memoryRouteParams,
  pinnedMemory,
  unpinnedEntries,
} from '../src/host/bot-profile';
import { parseProfileActivity, weekGlance } from '../src/host/bot-activity';
import { createHostClient } from '@botharness/host-client/client';
import {
  MEMORY_READ_MAX_BYTES,
  memoryFolderFromFiles,
  type MemorySnapshot,
} from '@botharness/host-client/memory';
import { FakeHost } from '../../../packages/host-client/test/fake-host.js';
import hostWire from '../../../packages/host-client/test/fixtures/host-wire.json';
import profileWire from './fixtures/profile-wire.json';

const recordedActivity = hostWire.rpc.profileActivity[0]!.body.result.value;

const ROUTE = 'https://studio.tailnet-example.ts.net';

type Recorded = keyof typeof profileWire.rpc;
const recorded = (name: Recorded) => () => structuredClone(profileWire.rpc[name]);
const slug = profileWire.bot.slug;
const dm = `dm-${slug}`;

const recordedFolder = (args: Record<string, unknown>) => ({
  page: memoryFolderFromFiles(
    profileWire.rpc.memorySnapshot.snapshot as MemorySnapshot,
    String(args['folder'] ?? ''),
  ),
});

const rootEntries = [
  { kind: 'folder', name: '.botharness', path: '.botharness', count: 2 },
  { kind: 'folder', name: 'notes', path: 'notes', count: 1 },
  { kind: 'file', name: '.gitattributes', path: '.gitattributes' },
];

function host(): FakeHost {
  const fake = new FakeHost();
  fake.methods.set('memorySnapshot', recorded('memorySnapshot'));
  fake.methods.set('memoryFolder', recordedFolder);
  fake.methods.set('memoryFile', (args) =>
    structuredClone(
      profileWire.rpc.memoryFile[args['path'] as keyof typeof profileWire.rpc.memoryFile] ?? {},
    ),
  );
  fake.methods.set('scheduleList', recorded('scheduleList'));
  fake.methods.set('grants', recorded('grants'));
  return fake;
}

function client(fake: FakeHost) {
  return createHostClient({
    routes: [ROUTE],
    credential: fake.credential,
    carrier: fake.carrier,
  });
}

describe('Bot profile', () => {
  it('shows the previous profile during refresh, deduplicates reads and isolates Hosts', async () => {
    const fake = host();
    const connection = client(fake);
    const bot = { slug, dmChannelId: dm };
    const resource = botProfileResource(connection, bot);
    expect(resource.peek()).toBeUndefined();
    const first = await resource.refresh();
    expect(botProfileResource(connection, bot)).toBe(resource);
    let release: (() => void) | undefined;
    fake.methods.set(
      'scheduleList',
      () =>
        new Promise((done) => {
          release = () => done({ schedules: [] });
        }),
    );
    const refresh = resource.refresh();
    expect(resource.refresh()).toBe(refresh);
    expect(resource.peek()).toBe(first);
    await new Promise((done) => setTimeout(done, 0));
    expect(release).toBeDefined();
    release?.();
    expect((await refresh).routines).toEqual({ status: 'ready', value: [] });
    expect(botProfileResource(client(host()), bot).peek()).toBeUndefined();
    expect(
      botProfileResource(connection, {
        slug: 'another',
        dmChannelId: 'other',
      }).peek(),
    ).toBeUndefined();
  });

  it('keeps last successful sections with an explicit stale error when refresh fails', async () => {
    const fake = host();
    const resource = botProfileResource(client(fake), {
      slug,
      dmChannelId: dm,
    });
    const first = await resource.refresh();
    fake.methods.set('memoryFolder', () => {
      throw new Error('offline');
    });
    const next = await resource.refresh();
    expect(next.memory).toEqual({ ...first.memory, staleError: 'offline (code invalid-input)' });
    fake.methods.set('memoryFolder', recordedFolder);
    expect((await resource.refresh()).memory).toEqual(first.memory);
  });

  it('keeps cached Sessions on a failed refresh and replaces them with an empty successful list', async () => {
    const fake = host();
    const resource = botProfileResource(client(fake), { slug, dmChannelId: dm });
    fake.methods.set('sessions', () => ({
      sessions: [
        {
          sessionId: 'session-1',
          createdAt: '2026-11-22T00:00:00Z',
          role: 'orchestrator',
          displayTitle: 'Review the release',
          currentOrchestrator: true,
        },
      ],
    }));
    const first = await resource.refresh();
    expect(first.orchestrators).toEqual({
      status: 'ready',
      value: [
        {
          id: 'session-1',
          createdAt: '2026-11-22T00:00:00Z',
          title: 'Review the release',
          current: true,
        },
      ],
    });
    fake.methods.set('sessions', () => {
      throw new Error('Session read unavailable');
    });
    expect((await resource.refresh()).orchestrators).toEqual({
      ...first.orchestrators,
      staleError: 'Session read unavailable (code invalid-input)',
    });
    fake.methods.set('sessions', () => ({ sessions: [] }));
    expect((await resource.refresh()).orchestrators).toEqual({ status: 'ready', value: [] });
  });

  it('reads the pinned Soul and Core Memory, Memory files, routines and shared folders through the DM', async () => {
    const fake = host();
    const profile = await loadBotProfile(client(fake), {
      slug,
      dmChannelId: dm,
    });

    expect(profile.memory).toEqual({
      status: 'ready',
      value: {
        status: 'attached',
        entries: rootEntries,
        pinned: [
          { role: 'soul', path: 'SOUL.md', present: true },
          { role: 'coreMemory', path: 'MEMORY.md', present: true },
        ],
        more: 0,
      },
    });
    expect(profile.routines).toEqual({
      status: 'ready',
      value: profileWire.rpc.scheduleList.schedules,
    });
    expect(
      profile.files.status === 'ready' && profile.files.value.map((grant) => grant.id),
    ).toEqual(
      profileWire.rpc.grants.grants
        .filter((grant) => !('revokedAt' in grant))
        .map((grant) => grant.id),
    );
    expect(fake.calls.map((call) => [call.method, call.args])).toEqual(
      expect.arrayContaining([
        ['memoryFolder', { channelId: dm, folder: '', limit: 30 }],
        ['scheduleList', { slug }],
        ['grants', { slug }],
      ]),
    );
    expect(fake.calls.some((call) => call.method === 'channelDm')).toBe(false);
    expect(fake.calls.some((call) => call.method === 'memoryFile')).toBe(false);
    expect(fake.calls.some((call) => call.method === 'memorySnapshot')).toBe(false);
  });

  it('reads the whole snapshot only from a Host that predates paged folders', async () => {
    const fake = host();
    fake.absent.add('memoryFolder');
    const profile = await loadBotProfile(client(fake), { slug, dmChannelId: dm });
    expect(profile.memory).toMatchObject({
      status: 'ready',
      value: { status: 'attached', entries: rootEntries, more: 0 },
    });
    expect(fake.calls.map((call) => call.method)).toContain('memorySnapshot');
  });

  it('shows one page of a large root and counts the rest', async () => {
    const fake = host();
    fake.methods.set('memoryFolder', () => ({
      page: {
        head: null,
        folder: '',
        entries: [{ kind: 'file', name: 'a.md', path: 'a.md' }],
        total: 5000,
        nextCursor: 'next',
        provisional: false,
        standing: [],
      },
    }));
    const profile = await loadBotProfile(client(fake), { slug, dmChannelId: dm });
    expect(profile.memory).toMatchObject({
      status: 'ready',
      value: { entries: [{ kind: 'file', name: 'a.md', path: 'a.md' }], more: 4999 },
    });
  });

  it('says Memory is not attached when the Host has no Memory service', async () => {
    const fake = host();
    fake.methods.set('memoryFolder', () => {
      throw Object.assign(new Error('Memory Service unavailable'), { code: 'memory-unavailable' });
    });
    const profile = await loadBotProfile(client(fake), { slug, dmChannelId: dm });
    expect(profile.memory).toEqual({ status: 'ready', value: { status: 'unavailable' } });
    expect(profile.routines.status).toBe('ready');
  });

  it('pins the standing files the Host names, falling back to SOUL.md and MEMORY.md', () => {
    expect(pinnedMemory([{ path: 'persona/SOUL.md', role: 'soul' }])).toEqual([
      { role: 'soul', path: 'persona/SOUL.md', present: true },
      { role: 'coreMemory', path: 'MEMORY.md', present: false },
    ]);
    expect(
      unpinnedEntries(
        memoryFolderFromFiles(profileWire.rpc.memorySnapshot.snapshot as MemorySnapshot, '')
          .entries,
        [
          { role: 'soul', path: 'SOUL.md', present: true },
          { role: 'coreMemory', path: 'MEMORY.md', present: true },
        ],
      ).map((entry) => entry.path),
    ).toEqual(['.botharness', 'notes', '.gitattributes']);
    expect(
      memoryRouteParams(slug, { kind: 'file', name: 'SOUL.md', path: 'SOUL.md', role: 'soul' }),
    ).toEqual({ slug, path: 'SOUL.md', kind: 'file', role: 'soul' });
    expect(
      memoryRouteParams(slug, { kind: 'folder', name: 'notes', path: 'notes', count: 1 }),
    ).toEqual({
      slug,
      path: 'notes',
      kind: 'folder',
    });
  });

  it('opens the DM first when the Bot has none yet, and reports empty sections', async () => {
    const fake = new FakeHost();
    fake.methods.set('memoryFolder', () => ({
      page: { head: null, folder: '', entries: [], total: 0, provisional: false, standing: [] },
    }));
    fake.methods.set('scheduleList', () => ({ schedules: [] }));
    fake.methods.set('grants', () => ({ grants: [] }));
    fake.methods.set('assignments', () => ({ assignments: [] }));
    fake.methods.set('sessions', () => ({ sessions: [] }));

    const profile = await loadBotProfile(client(fake), {
      slug: 'quiet',
      displayName: 'Quiet',
    });

    expect(profile).toEqual({
      memory: {
        status: 'ready',
        value: {
          status: 'attached',
          entries: [],
          pinned: [
            { role: 'soul', path: 'SOUL.md', present: false },
            { role: 'coreMemory', path: 'MEMORY.md', present: false },
          ],
          more: 0,
        },
      },
      routines: { status: 'ready', value: [] },
      files: { status: 'ready', value: [] },
      work: { status: 'ready', value: [] },
      orchestrators: { status: 'ready', value: [] },
      activity: {
        status: 'ready',
        value: parseProfileActivity(recordedActivity),
      },
    });
    expect(fake.calls[0]).toEqual({
      method: 'channelDm',
      args: { slug: 'quiet', displayName: 'Quiet' },
    });
    expect(fake.calls.filter((call) => call.method === 'memoryFile')).toEqual([]);
  });

  it('keeps the other sections when one is refused', async () => {
    const fake = host();
    fake.methods.set('scheduleList', () => {
      throw new Error('Unknown PersonaBot');
    });

    const profile = await loadBotProfile(client(fake), {
      slug,
      dmChannelId: dm,
    });

    expect(profile.routines).toEqual({
      status: 'failed',
      error: 'Unknown PersonaBot (code invalid-input)',
    });
    expect(profile.memory.status).toBe('ready');
    expect(profile.files.status).toBe('ready');
  });

  it('lists the group Channels the Bot is a member of', () => {
    const channel = (id: string, members: string[]) => ({
      id,
      name: id,
      memberCount: members.length,
      members,
    });
    expect(
      botChannels(
        {
          bots: [],
          channels: [channel('team', [slug, 'other']), channel('ops', ['other'])],
        },
        slug,
      ).map((entry) => entry.id),
    ).toEqual(['team']);
    expect(botChannels(undefined, slug)).toEqual([]);
  });

  it('turns an older Host snapshot into one folder page, folders first', () => {
    const snapshot = profileWire.rpc.memorySnapshot.snapshot as MemorySnapshot;
    const entries = (folder: string, files = snapshot.files) =>
      memoryFolderFromFiles({ ...snapshot, files }, folder).entries;
    expect(entries('')).toEqual([
      ...rootEntries,
      { kind: 'file', name: 'MEMORY.md', path: 'MEMORY.md' },
      { kind: 'file', name: 'SOUL.md', path: 'SOUL.md' },
    ]);
    expect(entries('notes')).toEqual([
      { kind: 'file', name: 'reading.md', path: 'notes/reading.md' },
    ]);
    expect(entries('a', ['a/b/c.md', 'a/b/e/f.md', 'a/d.md'])).toEqual([
      { kind: 'folder', name: 'b', path: 'a/b', count: 2 },
      { kind: 'file', name: 'd.md', path: 'a/d.md' },
    ]);
    expect(entries('missing')).toEqual([]);
  });

  it('reads the file list and one file through the DM for the Memory browser', async () => {
    const fake = host();
    const hostClient = client(fake);

    expect(
      (await loadMemoryFolderPage(hostClient, { slug, dmChannelId: dm }, 'notes')).entries,
    ).toEqual([{ kind: 'file', name: 'reading.md', path: 'notes/reading.md' }]);
    await loadMemoryFolderPage(hostClient, { slug, dmChannelId: dm }, 'notes', 'cursor-2');
    expect(fake.calls.at(-1)).toEqual({
      method: 'memoryFolder',
      args: { channelId: dm, folder: 'notes', limit: 120, cursor: 'cursor-2' },
    });
    expect(await loadMemoryFile(hostClient, { slug, dmChannelId: dm }, 'MEMORY.md')).toEqual(
      profileWire.rpc.memoryFile['MEMORY.md'].file,
    );
    expect(await loadMemoryFile(hostClient, { slug, dmChannelId: dm }, 'gone.md')).toBeUndefined();
    expect(fake.calls.at(-1)).toEqual({
      method: 'memoryFile',
      args: { channelId: dm, path: 'gone.md', maxBytes: MEMORY_READ_MAX_BYTES },
    });
  });

  it('reads the last week of activity through the DM, and keeps the profile when it fails', async () => {
    const fake = host();
    const profile = await loadBotProfile(client(fake), {
      slug,
      dmChannelId: dm,
    });
    expect(fake.calls).toContainEqual({
      method: 'profileActivity',
      args: { channelId: dm, weeks: 1 },
    });
    expect(profile.activity.status).toBe('ready');
    const glance = weekGlance(parseProfileActivity(recordedActivity));
    expect(glance.days.at(-1)).toBe(recordedActivity.today);
    expect(glance.total).toEqual({ status: 'ready', total: 207_439 });
    expect(glance.tokens.at(-1)).toBe(207_439);
    expect(glance.activity.at(-1)).toBe(4);
    expect(glance.quiet).toBe(false);

    fake.methods.set('profileActivity', () => {
      throw new Error('Unknown PersonaBot');
    });
    const failed = await loadBotProfile(client(fake), {
      slug,
      dmChannelId: dm,
    });
    expect(failed.activity).toEqual({
      status: 'failed',
      error: 'Unknown PersonaBot (code invalid-input)',
    });
    expect(failed.memory.status).toBe('ready');
    expect(failed.routines.status).toBe('ready');
  });
});

describe('Bot profile Assignments', () => {
  const row = (index: number, archived = false) => ({
    sessionId: `s-${index}`,
    title: `Assignment ${index}`,
    activity: 'idle',
    updatedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    ...(archived ? { archivedAt: '2026-01-01T00:00:00.000Z' } : {}),
  });

  it('reads active Assignments in bounded pages instead of the whole directory', async () => {
    const fake = new FakeHost();
    const asked: Record<string, unknown>[] = [];
    fake.methods.set('assignments', (args) => {
      asked.push(args);
      const page = asked.length;
      return {
        assignments: Array.from({ length: 25 }, (_, index) => row(page * 100 + index)),
        nextCursor: `c${page}`,
      };
    });
    const work = await loadProfileWork(client(fake), 'ada');
    expect(asked).toHaveLength(8);
    expect(asked[0]).toEqual({ slug: 'ada', limit: 25 });
    expect(asked[1]).toEqual({ slug: 'ada', limit: 25, cursor: 'c1' });
    expect(work).toHaveLength(200);
    expect(work[0]!.sessionId).toBe('s-824');
  });

  it('keeps an older Host that ignores paging on its filtered full list', async () => {
    const fake = new FakeHost();
    fake.methods.set('assignments', () => ({ assignments: [row(1), row(2, true), row(3)] }));
    const work = await loadProfileWork(client(fake), 'ada');
    expect(work.map((assignment) => assignment.sessionId)).toEqual(['s-3', 's-1']);
  });
});
