import { readWorkspaceGrants } from '@botharness/host-client/access-readers';
import { openBotDm } from '@botharness/host-client/channel-management';
import { orchestratorSessions, type ProfileOrchestrator } from './session-detail';
import { loadProfileActivity } from './bot-activity';
import { failureDetail } from './failure-detail';
import { loadSchedules } from '@botharness/host-client/schedules';
import {
  loadMemoryFile as loadHostMemoryFile,
  loadMemoryFolder,
  type MemoryFolderPage,
} from '@botharness/host-client/memory';
import {
  MethodRefused,
  type HostClient,
  type RosterChannel,
  type RosterView,
} from '@botharness/host-client/client';
import type {
  BotScheduleSummary,
  MemoryFile,
  MemoryStanding,
  ProfileActivity,
  WorkspaceGrantSummary,
} from '@botharness/host-protocol/wire';

export type ProfilePart<T> =
  | { status: 'ready'; value: T; staleError?: string }
  | { status: 'failed'; error: string };

export type PinnedRole = MemoryStanding['role'];

export interface PinnedMemory {
  role: PinnedRole;
  path: string;
  present: boolean;
}

export type ProfileMemory =
  | {
      status: 'attached';
      entries: MemoryEntry[];
      pinned: PinnedMemory[];
      more: number;
    }
  | { status: 'unavailable' };

export const PROFILE_MEMORY_PAGE = 30;

export type MemoryEntry =
  | { kind: 'folder'; name: string; path: string; count: number }
  | { kind: 'file'; name: string; path: string; role?: PinnedRole };

export interface ProfileBotRef {
  slug: string;
  displayName?: string;
  dmChannelId?: string;
}

export interface ProfileAssignment {
  sessionId: string;
  botSlug?: string;
  title: string;
  description?: string;
  activity: 'working' | 'idle' | 'error' | 'stopping' | 'stopped';
  latestReport?: {
    state: 'progress' | 'completed' | 'blocked' | 'waiting-human' | 'failed';
    summary: string;
    at: string;
  };
  archivedAt?: string;
  updatedAt: string;
}

export interface BotProfile {
  orchestrators?: ProfilePart<ProfileOrchestrator[]>;
  work: ProfilePart<ProfileAssignment[]>;
  memory: ProfilePart<ProfileMemory>;
  routines: ProfilePart<BotScheduleSummary[]>;
  files: ProfilePart<WorkspaceGrantSummary[]>;
  activity: ProfilePart<ProfileActivity>;
}

export interface BotProfileResource {
  peek(): BotProfile | undefined;
  refresh(): Promise<BotProfile>;
}

const profiles = new WeakMap<
  HostClient,
  { queries: QueryClient; resources: Map<string, BotProfileResource> }
>();
const PROFILE_CACHE_LIMIT = 24;

function keepSuccessful<T>(
  next: ProfilePart<T>,
  previous: ProfilePart<T> | undefined,
): ProfilePart<T> {
  return next.status === 'failed' && previous?.status === 'ready'
    ? { ...previous, staleError: next.error }
    : next;
}

export function botProfileResource(client: HostClient, bot: ProfileBotRef): BotProfileResource {
  let owner = profiles.get(client);
  if (owner === undefined) {
    owner = {
      queries: new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 10 * 60 * 1000 } },
      }),
      resources: new Map(),
    };
    profiles.set(client, owner);
  }
  const { queries, resources: cache } = owner;
  const key = `${bot.slug}:${bot.dmChannelId ?? ''}`;
  const queryKey = ['bot-profile', key];
  const existing = cache.get(key);
  if (existing !== undefined) {
    cache.delete(key);
    cache.set(key, existing);
    return existing;
  }
  let pending: Promise<BotProfile> | undefined;
  const resource: BotProfileResource = {
    peek: () => queries.getQueryData<BotProfile>(queryKey),
    refresh() {
      pending ??= queries
        .fetchQuery({
          queryKey,
          staleTime: 0,
          queryFn: async () => {
            const next = await loadBotProfile(client, bot);
            const value = queries.getQueryData<BotProfile>(queryKey);
            return {
              ...(next.orchestrators === undefined
                ? {}
                : { orchestrators: keepSuccessful(next.orchestrators, value?.orchestrators) }),
              work: keepSuccessful(next.work, value?.work),
              memory: keepSuccessful(next.memory, value?.memory),
              routines: keepSuccessful(next.routines, value?.routines),
              files: keepSuccessful(next.files, value?.files),
              activity: keepSuccessful(next.activity, value?.activity),
            };
          },
        })
        .finally(() => {
          pending = undefined;
        });
      return pending;
    },
  };
  cache.set(key, resource);
  if (cache.size > PROFILE_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
      queries.removeQueries({ queryKey: ['bot-profile', oldest], exact: true });
    }
  }
  return resource;
}

const PINNED: readonly { role: PinnedRole; path: string }[] = [
  { role: 'soul', path: 'SOUL.md' },
  { role: 'coreMemory', path: 'MEMORY.md' },
];

export function pinnedMemory(
  standing: readonly Pick<MemoryStanding, 'role' | 'path'>[],
): PinnedMemory[] {
  return PINNED.map(({ role, path: fallback }) => {
    const present = standing.find((entry) => entry.role === role);
    return { role, path: present?.path ?? fallback, present: present !== undefined };
  });
}

export function profileMemory(root: MemoryFolderPage): ProfileMemory {
  const pinned = pinnedMemory(root.standing ?? []);
  const entries = unpinnedEntries(root.entries, pinned);
  return {
    status: 'attached',
    entries,
    pinned,
    more: Math.max(0, root.total - root.entries.length),
  };
}

export function memoryUnavailable(error: unknown): boolean {
  return error instanceof MethodRefused && error.code === 'memory-unavailable';
}

function settle<T>(work: Promise<T>): Promise<ProfilePart<T>> {
  return work.then(
    (value) => ({ status: 'ready', value }),
    (error: unknown) => ({ status: 'failed', error: failureDetail(error) }),
  );
}

export function dmChannel(client: HostClient, bot: ProfileBotRef): Promise<string> {
  if (bot.dmChannelId !== undefined) return Promise.resolve(bot.dmChannelId);
  return openBotDm(client, {
    slug: bot.slug,
    ...(bot.displayName === undefined ? {} : { displayName: bot.displayName }),
  }).then((channel) => channel.id);
}

export async function loadMemoryFolderPage(
  client: HostClient,
  bot: ProfileBotRef,
  folder: string,
  cursor?: string,
): Promise<MemoryFolderPage> {
  return loadMemoryFolder(client, await dmChannel(client, bot), {
    folder,
    ...(cursor === undefined ? {} : { cursor }),
  });
}

export async function loadMemoryFile(
  client: HostClient,
  bot: ProfileBotRef,
  path: string,
): Promise<MemoryFile | undefined> {
  return loadHostMemoryFile(client, await dmChannel(client, bot), path);
}

export async function loadBotActivity(
  client: HostClient,
  bot: ProfileBotRef,
  window: { weeks: number; before?: string },
): Promise<ProfileActivity> {
  return loadProfileActivity(client, await dmChannel(client, bot), window);
}

export function memoryRouteParams(slug: string, entry: MemoryEntry) {
  return {
    slug,
    path: entry.path,
    kind: entry.kind,
    ...(entry.kind === 'file' && entry.role !== undefined ? { role: entry.role } : {}),
  };
}

export function unpinnedEntries(
  entries: readonly MemoryEntry[],
  pinned: readonly PinnedMemory[],
): MemoryEntry[] {
  const paths = new Set(pinned.map((entry) => entry.path));
  return entries.filter((entry) => entry.kind === 'folder' || !paths.has(entry.path));
}

export async function loadBotProfile(client: HostClient, bot: ProfileBotRef): Promise<BotProfile> {
  const channel = dmChannel(client, bot);
  const root = channel.then((channelId) =>
    loadMemoryFolder(client, channelId, { folder: '', limit: PROFILE_MEMORY_PAGE }),
  );
  const [work, memory, routines, files, activity, orchestrators] = await Promise.all([
    settle(loadProfileWork(client, bot.slug)),
    settle(
      root.then(
        (current) => profileMemory(current),
        (error: unknown): ProfileMemory => {
          if (memoryUnavailable(error)) return { status: 'unavailable' };
          throw error;
        },
      ),
    ),
    settle<BotScheduleSummary[]>(loadSchedules(client, bot.slug)),
    settle(
      readWorkspaceGrants(client, { slug: bot.slug }).then((result) =>
        result.grants.filter((grant) => grant.revokedAt === undefined),
      ),
    ),
    settle(channel.then((channelId) => loadProfileActivity(client, channelId, { weeks: 1 }))),
    settle(orchestratorSessions(client, bot.slug)),
  ]);
  return { work, memory, routines, files, activity, orchestrators };
}

export const PROFILE_WORK_PAGE = 25;
export const PROFILE_WORK_PAGES = 8;

export async function loadProfileWork(
  client: Pick<HostClient, 'call'>,
  slug: string,
): Promise<ProfileAssignment[]> {
  const rows: ProfileAssignment[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < PROFILE_WORK_PAGES; page++) {
    const result = await client.call<{ assignments: ProfileAssignment[]; nextCursor?: string }>(
      'assignments',
      { slug, limit: PROFILE_WORK_PAGE, ...(cursor === undefined ? {} : { cursor }) },
    );
    rows.push(...result.assignments);
    cursor = result.nextCursor;
    if (cursor === undefined) break;
  }
  return workRows(rows);
}

export function workRows(assignments: readonly ProfileAssignment[]): ProfileAssignment[] {
  return assignments
    .filter((assignment) => assignment.archivedAt === undefined)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function botChannels(roster: RosterView | undefined, slug: string): RosterChannel[] {
  return roster?.channels.filter((channel) => channel.members.includes(slug)) ?? [];
}
import { QueryClient } from '@tanstack/react-query';
