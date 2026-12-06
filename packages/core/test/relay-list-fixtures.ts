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
