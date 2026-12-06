import { createAssignmentsBridgeMethods } from '../src/features/assignments/methods.js';
import type { AssignmentsBridgeDeps } from '../src/features/assignments/methods.js';
import type { AssignmentSummary } from '../src/features/assignments/runtime-types.js';
import { channelListPage, readChannelListPage } from '../src/features/channels/list-page.js';
import {
  channelListPreviewMessage,
  channelPreviewMessage,
} from '../src/channels/channel-notice.js';
import {
  readTranscriptWindow,
  summarizeSessionTranscript,
} from '../src/runtime/session-transcript.js';
import type { DshSessionEvent } from '../src/sessions/source.js';
import { createSessionsBridgeMethods } from '../src/features/sessions/methods.js';
import type { SessionsBridgeDeps } from '../src/features/sessions/bridge-deps.js';
import {
  createHumansBridgeMethods,
  type HumansBridgeDeps,
} from '../src/features/humans/methods.js';
import {
  compactUsageRows,
  summarizeIdleCompactions,
} from '../src/features/activity/profile-activity-budget.js';
import type { IdleCompactionRecord } from '../src/usage/idle-compaction.js';
import type { ProfileModelUsageRow } from '@botharness/host-protocol/wire';
import type { HumanContext } from '../src/humans/context.js';

export interface ListSurfaceFixture {
  answer(method: string, args: Record<string, unknown>): unknown;
}

const ZH = '我们先检查一下这个模块的依赖关系，然后再决定怎么拆分接口。';
const EN = 'Checking the module dependencies first, then deciding how to split the interface. ';

function text(language: 'zh' | 'en', chars: number, seed: number): string {
  const unit = language === 'zh' ? ZH : EN;
  const body = `${seed}: ${unit.repeat(Math.ceil(chars / unit.length) + 1)}`;
  return body.slice(0, chars);
}

const TRANSCRIPT_PROFILES = {
  typical: { language: 'en', reasoning: 1_200, reply: 2_500, steps: 6 },
  'heavy-zh': { language: 'zh', reasoning: 3_000, reply: 6_000, steps: 8 },
  'max-zh': { language: 'zh', reasoning: 12_000, reply: 12_000, steps: 8 },
} as const;

export function transcriptEvents(profileName: string, turns: number): DshSessionEvent[] {
  const profile = TRANSCRIPT_PROFILES[profileName as keyof typeof TRANSCRIPT_PROFILES];
  if (profile === undefined) throw new Error(`unknown transcript profile ${profileName}`);
  const events: DshSessionEvent[] = [];
  let seq = 0;
  let time = Date.UTC(2026, 10, 1);
  const push = (type: string, data: unknown) =>
    events.push({ type, seq: ++seq, time: (time += 1_000), data });
  for (let turn = 1; turn <= turns; turn++) {
    push('turn/start', { turn });
    push('user/message', {
      message: { content: [{ type: 'text', text: text(profile.language, 400, turn) }] },
    });
    for (let step = 0; step < profile.steps; step++) {
      const last = step === profile.steps - 1;
      push('assistant/message', {
        step,
        message: {
          content: [
            { type: 'reasoning', text: text(profile.language, profile.reasoning, step) },
            ...(last ? [{ type: 'text', text: text(profile.language, profile.reply, turn) }] : []),
          ],
        },
        usage: { inputTokens: 40_000, outputTokens: 900, cacheReadTokens: 38_000 },
      });
      if (last) break;
      const callId = `call-${turn}-${step}`;
      push('tool/call', {
        callId,
        name: 'shell',
        arguments: JSON.stringify({ command: `pnpm exec vitest run test/module-${step}.test.ts` }),
      });
      push('tool/result', {
        message: {
          toolCallId: callId,
          content: [{ type: 'text', text: 'x'.repeat(20_000) }],
        },
      });
    }
    push('turn/end', { reason: 'stop' });
  }
  return events;
}

export function transcriptFixture(size: string): ListSurfaceFixture {
  const split = size.lastIndexOf('-');
  const events = transcriptEvents(size.slice(0, split), Number(size.slice(split + 1)));
  return { answer: (method, args) => transcriptAnswer(events, method, args) };
}

export function transcriptAnswer(
  events: readonly DshSessionEvent[],
  method: string,
  args: Record<string, unknown>,
) {
  if (method !== 'sessionTranscript') return { ok: true, value: {} };
  const window = readTranscriptWindow(args);
  if (typeof window === 'string')
    return { ok: false, error: { code: 'invalid-input', message: window } };
  return {
    ok: true,
    value: {
      sessionId: args['sessionId'],
      role: 'assignment',
      ...summarizeSessionTranscript({ sessionId: String(args['sessionId']), events, window }),
    },
  };
}

export function assignmentRows(count: number): AssignmentSummary[] {
  return Array.from({ length: count }, (_, index): AssignmentSummary => {
    const at = new Date(Date.UTC(2026, 0, 1) + index * 3_600_000).toISOString();
    return {
      sessionId: `assignment-session-${String(index).padStart(6, '0')}-0b6d7c2e`,
      title: text(index % 2 ? 'zh' : 'en', 48, index),
      description: text(index % 2 ? 'zh' : 'en', 220, index),
      activity: index >= count - 6 ? 'working' : 'idle',
      latestReport: {
        state: 'completed',
        summary: text(index % 2 ? 'zh' : 'en', 600, index),
        at,
      },
      continuityKey: `direction-${index % 400}`,
      permission: {
        grantId: 'grant-0b6d7c2e',
        workspaceId: 'workspace-0b6d7c2e',
        primaryCwd: 'D:/code/project/BotHarness',
        mode: 'workspace-write',
        approval: 'ask',
        presetRevision: 3,
      },
      modelRoute: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
      ...(index < count - 40 ? { archivedAt: at } : {}),
      createdAt: at,
      updatedAt: at,
    } as AssignmentSummary;
  });
}

export function assignmentFixture(size: string): ListSurfaceFixture {
  const rows = assignmentRows(Number(size));
  const methods = createAssignmentsBridgeMethods(
    {} as HumanContext,
    {
      registry: { getHistorical: () => ({}), get: () => ({}) },
      runtime: { listAssignments: () => rows },
    } as unknown as AssignmentsBridgeDeps,
  );
  return { answer: (method, args) => assignmentAnswer(methods, method, args) };
}

export function assignmentAnswer(
  methods: ReturnType<typeof createAssignmentsBridgeMethods>,
  method: string,
  args: Record<string, unknown>,
) {
  return method === 'assignments' ? methods.assignments(args) : { ok: true, value: {} };
}

const BODY_SIZES = [80, 160, 240, 1_200, 2_400, 3_600, 6_000, 12_000, 120, 900] as const;

export function channelRows(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const group = index % 4 === 0;
    const at = new Date(Date.UTC(2026, 10, 1) + index * 60_000).toISOString();
    const slug = `bot-${index % 60}`;
    const message = {
      id: `msg-${index}-4f1c8a`,
      at,
      author: { kind: 'bot', slug },
      body: text(index % 2 ? 'zh' : 'en', BODY_SIZES[index % BODY_SIZES.length]!, index),
      channelRevision: 40 + index,
      mentions: [],
      turnTargets: [{ kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' }],
      deliveries: Array.from({ length: group ? 6 : 1 }, (_, n) => ({
        botSlug: `bot-${n}`,
        state: 'delivered',
        at,
      })),
      humanReceipts: [{ humanId: 'owner', readAt: at }],
      reactions: [],
    };
    return {
      id: group ? `group-${index}` : `dm-${slug}-${index}`,
      type: group ? 'group' : 'dm',
      name: group ? text('zh', 12, index) : slug,
      members: group ? Array.from({ length: 6 }, (_, n) => `bot-${(index + n) % 60}`) : [slug],
      ...(group
        ? {
            ownerBotSlug: slug,
            humanMembers: [{ humanId: 'owner', displayName: 'Owner' }],
            memberBots: Array.from({ length: 6 }, (_, n) => ({
              slug: `bot-${(index + n) % 60}`,
              displayName: `Bot ${(index + n) % 60}`,
            })),
          }
        : { botSlug: slug }),
      createdAt: at,
      updatedAt: at,
      message,
    };
  });
}

export function channelFixture(size: string): ListSurfaceFixture {
  const rows = channelRows(Number(size));
  return {
    answer: (method, args) => {
      if (method !== 'channels') return { ok: true, value: {} };
      const channels = rows.map(({ message, ...row }) => ({
        ...row,
        latestMessage:
          args['preview'] === true
            ? channelListPreviewMessage(message)
            : channelPreviewMessage(message),
      }));
      const page = process.env.PROBE_LEGACY_HOST ? undefined : readChannelListPage(args);
      if (typeof page === 'string')
        return { ok: false, error: { code: 'invalid-input', message: page } };
      return {
        ok: true,
        value: page === undefined ? { channels } : channelListPage(channels, page),
      };
    },
  };
}

export function ownedSessionRoots(count: number) {
  const orchestrators = Math.max(1, Math.round(count / 20));
  const assignments = assignmentRows(count - orchestrators);
  const roots = [
    ...assignments.map((row) => ({
      sessionId: row.sessionId,
      botSlug: 'probe',
      rootRole: 'assignment' as const,
      createdAt: row.createdAt,
      cwdReference: 'D:/code/project/BotHarness/packages/core',
      agentPreset: 'build',
    })),
    ...Array.from({ length: orchestrators }, (_, index) => ({
      sessionId: `orchestrator-session-${String(index).padStart(6, '0')}-0b6d7c2e`,
      botSlug: 'probe',
      rootRole: 'orchestrator' as const,
      createdAt: new Date(Date.UTC(2026, 0, 1) + index * 20 * 3_600_000 + 1_800_000).toISOString(),
      cwdReference: 'D:/code/project/BotHarness',
    })),
  ].sort((left, right) =>
    left.createdAt === right.createdAt
      ? left.sessionId.localeCompare(right.sessionId)
      : left.createdAt < right.createdAt
        ? 1
        : -1,
  );
  return { roots, assignments };
}

export function ownedSessionFixture(size: string): ListSurfaceFixture {
  const { roots, assignments } = ownedSessionRoots(Number(size));
  const route = { provider: 'opencode-go', model: 'deepseek-v4.1-flash', reasoningEffort: 'high' };
  const methods = createSessionsBridgeMethods(
    {} as HumanContext,
    {
      registry: { getHistorical: () => ({}), get: () => ({}) },
      runtime: {
        listAssignments: () => assignments,
        currentOrchestratorSessionId: () =>
          roots.find((root) => root.rootRole === 'orchestrator')?.sessionId,
        triageOpenCount: () => 0,
      },
      ownership: {
        rootsFor: () => roots,
        subagentCounts: (ids: readonly string[]) => new Map(ids.map((id) => [id, 2])),
      },
      usage: { latestRoute: () => route },
      readSessionTitles: async (ids: readonly string[]) =>
        new Map(ids.map((id, index) => [id, text('zh', 40, index)])),
    } as unknown as SessionsBridgeDeps,
    () => true,
    {} as Parameters<typeof createSessionsBridgeMethods>[3],
  );
  return {
    answer: (method, args) => {
      if (method !== 'sessions') return { ok: true, value: {} };
      return methods.sessions(
        process.env.PROBE_LEGACY_HOST
          ? { slug: args['slug'], includeTitles: args['includeTitles'], includeArchived: true }
          : args,
      );
    },
  };
}

export function avatarImage(index: number, kib: number) {
  return {
    humanId: `human-${String(index).padStart(4, '0')}-0b6d7c2e-9a55-4c21`,
    version: index.toString(16).padStart(16, '0'),
    avatar: `data:image/jpeg;base64,${Buffer.alloc(kib * 1024, index).toString('base64')}`,
  };
}

export function humanAvatarFixture(size: string): ListSurfaceFixture {
  const [count, kib] = size.split('x').map(Number) as [number, number];
  const images = Array.from({ length: count }, (_, index) => avatarImage(index, kib ?? 30));
  const byId = new Map(images.map((image) => [image.humanId, image]));
  const methods = createHumansBridgeMethods(
    {} as HumanContext,
    {
      channels: {
        humanAvatars: (_human: HumanContext, ids: readonly string[]) =>
          ids.flatMap((id) => byId.get(id) ?? []),
      },
    } as unknown as HumansBridgeDeps,
    (() => ({})) as never,
  );
  return {
    answer: (method, args) => {
      if (method !== 'humanAvatars') return { ok: true, value: {} };
      if (process.env.PROBE_LEGACY_HOST)
        return {
          ok: true,
          value: {
            avatars: (args['humanIds'] as string[]).flatMap((id) => byId.get(id) ?? []),
          },
        };
      return methods.humanAvatars(args);
    },
  };
}

export function humanAvatarIds(size: string): string[] {
  const count = Number(size.split('x')[0]);
  return Array.from({ length: count }, (_, index) => avatarImage(index, 0).humanId);
}

export function profileActivityRaw(weeks: number, rows: number, idle: number) {
  const days = weeks * 7;
  const last = Date.UTC(2026, 11, 6);
  const usage: ProfileModelUsageRow[] = [];
  const compactions: IdleCompactionRecord[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const day = new Date(last - offset * 86_400_000).toISOString().slice(0, 10);
    for (let n = 0; n < rows; n++)
      usage.push({
        day,
        purpose: n % 2 ? 'assignment' : 'orchestrator',
        provider: 'opencode-go',
        model: `deepseek-v4.1-${['flash', 'pro', 'max', 'mini'][Math.floor(n / 2) % 4]}`,
        inputTokens: 1_234_567 + n,
        outputTokens: 23_456,
        cacheReadTokens: 1_100_000,
        cacheWriteTokens: 0,
        totalTokens: 2_358_023 + n,
      });
    for (let n = 0; n < idle; n++)
      compactions.push({
        botSlug: 'research-bot',
        at: `${day}T${String(3 + n).padStart(2, '0')}:04:05.678Z`,
        provider: 'opencode-go',
        model: 'deepseek-v4.1-flash',
        idleGapMs: 3_600_000,
        cacheLifetimeMs: 300_000,
        cacheLifetimeSource: 'catalog',
        tokensBefore: 180_000,
        tokensAfter: 24_000,
        outcome: 'compacted',
        inputTokens: 180_000,
        cacheReadTokens: 0,
        outputTokens: 3_000,
      });
  }
  return { usage, compactions, today: new Date(last).toISOString().slice(0, 10) };
}

export function profileActivityFixture(size: string): ListSurfaceFixture {
  const [weekText, rowText, idleText] = size.split('-') as [string, string, string];
  const weeks = Number(weekText.replace('w', ''));
  const raw = profileActivityRaw(weeks, Number(rowText), Number(idleText));
  const days = Array.from(new Set(raw.usage.map((row) => row.day)));
  const common = {
    slug: 'probe',
    weeks,
    since: `${days[0]}T00:00:00.000Z`,
    today: raw.today,
    events: days.flatMap((day) =>
      ['human-dm', 'mention', 'schedule', 'assignment-report'].map((reason) => ({
        day,
        reason,
        count: 12,
      })),
    ),
    memoryCommits: days.map((day) => ({ day, count: 3 })),
    tokens: days.map((day) => ({
      day,
      inputTokens: 1,
      outputTokens: 1,
      cacheReadTokens: 1,
      cacheWriteTokens: 1,
    })),
    tokenTotals: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 1, cacheWriteTokens: 1 },
    modelUsageStatus: 'ready',
  };
  return {
    answer: (method) => {
      if (method !== 'profileActivity') return { ok: true, value: {} };
      return {
        ok: true,
        value: process.env.PROBE_LEGACY_HOST
          ? { ...common, modelUsageRows: raw.usage, idleCompactions: raw.compactions }
          : {
              ...common,
              modelUsageRows: compactUsageRows(raw.usage, weeks, raw.today),
              ...summarizeIdleCompactions(raw.compactions),
            },
      };
    },
  };
}

export function nativeSessionRows(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const at = 1_796_510_113_700 - index * 600_000;
    return {
      sessionId: `0193a4c2-7f1e-7c3b-9a55-${String(index).padStart(12, '0')}`,
      source: { kind: 'native' },
      title: text(index % 2 ? 'zh' : 'en', 40, index),
      folderName: 'BotHarness',
      folderLook: { color: 'blue', icon: 'folder' },
      project: { root: 'D:/code/project/BotHarness', name: 'BotHarness' },
      cwd: 'D:/code/project/BotHarness/packages/core',
      running: false,
      status: 'idle',
      model: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
      lastPromptAt: at,
      updatedAt: at,
      createdAt: at - 10_000_000,
    };
  });
}

export function importableSessionFixture(size: string): ListSurfaceFixture {
  const rows = nativeSessionRows(Number(size));
  return {
    answer: (method, args) => {
      if (method === 'workspaceOptions')
        return {
          ok: true,
          value: {
            workspaces: [{ id: 'w', path: 'D:/code/project/BotHarness', title: 'BotHarness' }],
          },
        };
      if (method === 'externalSessions') return { ok: true, value: { sessions: [] } };
      if (method !== 'sessionList') return { ok: true, value: {} };
      const limit =
        typeof args['limit'] === 'number' && !process.env.PROBE_LEGACY_HOST
          ? args['limit']
          : undefined;
      const start = typeof args['cursor'] === 'string' ? Number(args['cursor']) : 0;
      const end = limit === undefined ? rows.length : Math.min(rows.length, start + limit);
      return {
        ok: true,
        value: {
          sessions: rows.slice(start, end),
          queryVersion: 1,
          sources: [],
          ...(end < rows.length ? { nextCursor: String(end) } : {}),
        },
      };
    },
  };
}
