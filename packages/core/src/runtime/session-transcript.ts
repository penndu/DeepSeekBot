import { isEngineId } from '@botharness/host-protocol/subscription-engine';
import type { TurnModelSwitch, TurnTarget } from '@botharness/host-protocol/turn-target';
import { turnSwitchBetween, type TurnTargetSegment } from './turn-targets.js';
import { SessionId } from '@deepseek-ai/dsh-session';
import type { SessionQueryEngine } from '@deepseek-ai/dsh-session-query';
import type { ToolCallKind } from '@deepseek-ai/dsh-tools';

import { PRIVATE_INPUT_TOOLS } from '../kernel/private-input-tools.js';
import type { DshSessionEvent } from '../sessions/source.js';
import {
  inboundEnvelopeBody,
  inboxWakeBody,
  sessionTitleFromBody,
  type InboundEnvelope,
  parseInboundEnvelope,
} from '../prompts/inbound-envelope.js';
import { isPublicToolDetail, isSessionActivityName } from '../state/tool-activity.js';
import { sessionDirectBody } from './session-direct-message.js';
import {
  isDshModelSwitchEvent,
  isModelSelectionNotice,
  projectDshModelSwitch,
  type DshModelSwitchProjection,
} from '@botharness/host-protocol/dsh-model-switch';
import type { AssignmentTimelineStatus, PublicToolCall } from './assignment-timeline.js';

export type SessionTranscriptTrigger =
  | 'request'
  | 'goal'
  | 'agent'
  | 'team'
  | 'subagent'
  | 'github'
  | 'webhook'
  | 'schedule'
  | 'job'
  | 'plugin';

export interface SessionTurnUsage {
  tokens: number;
  output: number;
  outputMs: number;
}

export interface SessionTranscriptEnvelope {
  kind: InboundEnvelope['kind'];
  channelId?: string;
  messageId?: string;
}

export type SessionTranscriptItem =
  | {
      kind: 'input';
      text: string;
      at: string;
      turn: number;
      source: 'user' | 'system';
      trigger?: SessionTranscriptTrigger;
      origin?: 'session-detail';
      envelope?: SessionTranscriptEnvelope;
    }
  | ({ kind: 'model-switch'; at: string } & TurnModelSwitch)
  | { kind: 'reply'; text: string; at: string; turnTargets?: TurnTarget[] }
  | { kind: 'reasoning'; text: string; at: string; durationMs?: number }
  | {
      kind: 'tool';
      id: string;
      tool: string;
      toolKind: ToolCallKind;
      status: AssignmentTimelineStatus;
      detail?: string;
      command?: string;
      path?: string;
      url?: string;
      added?: number;
      removed?: number;
      at: string;
      endedAt?: string;
    }
  | {
      kind: 'turn-end';
      state: 'done' | 'failed' | 'cancelled';
      at: string;
      message?: string;
      usage?: SessionTurnUsage;
      turnTargets?: TurnTarget[];
    };

export interface SessionTranscript {
  displayTitle?: string;
  items: SessionTranscriptItem[];
  omitted: number;
  start: number;
  running: boolean;
  seq: number;
}

export const TRANSCRIPT_ITEMS = 200;
export const TRANSCRIPT_TEXT_CHARS = 8000;
export const TRANSCRIPT_ANSWER_BYTES = 256 * 1024;
export const TRANSCRIPT_MIN_BYTES = 4 * 1024;

export interface SessionTranscriptWindow {
  before?: number;
  limit?: number;
  maxBytes?: number;
}

export function readTranscriptWindow(
  source: Record<string, unknown>,
): SessionTranscriptWindow | string {
  const window: SessionTranscriptWindow = {};
  const { before, limit, maxBytes } = source;
  if (before !== undefined) {
    if (!Number.isSafeInteger(before) || (before as number) < 0)
      return 'before must be a nonnegative integer';
    window.before = before as number;
  }
  if (limit !== undefined) {
    if (
      !Number.isSafeInteger(limit) ||
      (limit as number) < 1 ||
      (limit as number) > TRANSCRIPT_ITEMS
    )
      return `limit must be an integer from 1 to ${TRANSCRIPT_ITEMS}`;
    window.limit = limit as number;
  }
  if (maxBytes !== undefined) {
    if (
      !Number.isSafeInteger(maxBytes) ||
      (maxBytes as number) < TRANSCRIPT_MIN_BYTES ||
      (maxBytes as number) > TRANSCRIPT_ANSWER_BYTES
    )
      return `maxBytes must be an integer from ${TRANSCRIPT_MIN_BYTES} to ${TRANSCRIPT_ANSWER_BYTES}`;
    window.maxBytes = maxBytes as number;
  }
  return window;
}

export function transcriptWindow(
  items: readonly SessionTranscriptItem[],
  window: SessionTranscriptWindow = {},
): { items: SessionTranscriptItem[]; omitted: number; start: number } {
  const end = Math.min(window.before ?? items.length, items.length);
  const limit = window.limit ?? TRANSCRIPT_ITEMS;
  const budget = window.maxBytes ?? TRANSCRIPT_ANSWER_BYTES;
  let start = end;
  let bytes = 0;
  while (start > 0 && end - start < limit) {
    const size = Buffer.byteLength(JSON.stringify(items[start - 1]));
    if (start < end && bytes + size > budget) break;
    bytes += size;
    start -= 1;
  }
  return { items: items.slice(start, end), omitted: start, start };
}

const TOOL_NAME = /^[A-Za-z0-9_.:/-]{1,80}$/;
const KINDS: readonly ToolCallKind[] = [
  'read',
  'edit',
  'delete',
  'move',
  'search',
  'execute',
  'fetch',
  'other',
];

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function isoTime(time: unknown): string {
  return new Date(Number.isSafeInteger(time) ? (time as number) : 0).toISOString();
}

function clip(text: string): string {
  const trimmed = text.trim();
  return trimmed.length <= TRANSCRIPT_TEXT_CHARS
    ? trimmed
    : `${trimmed.slice(0, TRANSCRIPT_TEXT_CHARS - 1)}…`;
}

function blocks(data: Record<string, unknown>): Record<string, unknown>[] {
  const content = object(data['message'])['content'] ?? data['content'];
  return Array.isArray(content) ? content.map(object) : [];
}

function rawJoined(parts: Record<string, unknown>[], type: string): string {
  return parts
    .filter((part) => part['type'] === type && typeof part['text'] === 'string')
    .map((part) => part['text'] as string)
    .join('\n\n');
}

function joined(parts: Record<string, unknown>[], type: string): string {
  return clip(rawJoined(parts, type));
}

const HOST_BLOCK = /\n+\[Host [^\]\n]{1,80}\][\s\S]*$/u;
const CONTEXT_SOURCES = new Set(['runtime-context', 'skill-catalog']);
const TARGET_CHARS = 400;
const SOURCE_TRIGGERS: Record<string, SessionTranscriptTrigger> = {
  goal: 'goal',
  'agent-message': 'agent',
  'team-message': 'team',
  'subagent-settled': 'subagent',
  schedule: 'schedule',
  'tool-jobs': 'job',
  'cordis-host-runner': 'plugin',
  'botharness-engine-rebuild': 'plugin',
};

export function transcriptTrigger(source: Record<string, unknown>): SessionTranscriptTrigger {
  const kind = typeof source['kind'] === 'string' ? source['kind'] : '';
  if (kind === 'webhook') return source['provider'] === 'github' ? 'github' : 'webhook';
  return SOURCE_TRIGGERS[kind] ?? 'request';
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  return trimmed.length <= TARGET_CHARS ? trimmed : `${trimmed.slice(0, TARGET_CHARS - 1)}…`;
}

export function toolTargets(
  name: string,
  args: unknown,
): Partial<Record<'command' | 'path' | 'url', string>> {
  if (PRIVATE_INPUT_TOOLS.has(name)) return {};
  const source = object(args);
  const command = text(source['command']) ?? text(source['cmd']);
  const path = text(source['file_path']) ?? text(source['path']) ?? text(source['filePath']);
  const url = text(source['url']);
  return {
    ...(command === undefined ? {} : { command }),
    ...(path === undefined ? {} : { path }),
    ...(url === undefined || !/^https?:\/\//iu.test(url) ? {} : { url }),
  };
}

function lineCounts(oldText: string | null, newText: string): { added: number; removed: number } {
  const before = oldText === null || oldText === '' ? [] : oldText.split('\n');
  const after = newText === '' ? [] : newText.split('\n');
  const pool = new Map<string, number>();
  for (const line of before) pool.set(line, (pool.get(line) ?? 0) + 1);
  let kept = 0;
  for (const line of after) {
    const left = pool.get(line) ?? 0;
    if (left > 0) {
      pool.set(line, left - 1);
      kept += 1;
    }
  }
  return { added: after.length - kept, removed: before.length - kept };
}

export function diffTotals(meta: unknown): { added: number; removed: number } | undefined {
  const diffs = object(meta)['diffs'];
  if (!Array.isArray(diffs)) return undefined;
  let added = 0;
  let removed = 0;
  for (const diff of diffs.map(object)) {
    const oldText = typeof diff['oldText'] === 'string' ? diff['oldText'] : null;
    if (typeof diff['newText'] !== 'string') continue;
    const counts = lineCounts(oldText, diff['newText']);
    added += counts.added;
    removed += counts.removed;
  }
  return { added, removed };
}

function streamSpan(
  stream: unknown,
): { start: number; end: number; reasoning: number } | undefined {
  if (!Array.isArray(stream)) return undefined;
  let start = Infinity;
  let end = -Infinity;
  let reasoningStart: number | undefined;
  let reasoning = 0;
  for (const record of stream.map(object)) {
    const from =
      typeof record['time0'] === 'number'
        ? record['time0']
        : typeof record['time'] === 'number'
          ? record['time']
          : undefined;
    if (from === undefined) continue;
    const dt = Array.isArray(record['dt'])
      ? record['dt'].reduce<number>((sum, step) => sum + (typeof step === 'number' ? step : 0), 0)
      : 0;
    start = Math.min(start, from);
    end = Math.max(end, from + dt);
    const chunk = object(record['chunk']);
    if (chunk['type'] === 'block-start' && chunk['blockType'] === 'reasoning')
      reasoningStart = from;
    if (chunk['type'] === 'block-end' && object(chunk['block'])['type'] === 'reasoning') {
      if (reasoningStart !== undefined) reasoning += Math.max(0, from - reasoningStart);
      reasoningStart = undefined;
    }
  }
  return Number.isFinite(start) ? { start, end, reasoning } : undefined;
}

function parsedArgs(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function sameDshSwitch(left: TurnModelSwitch | undefined, right: TurnModelSwitch): boolean {
  const { from, to } = right;
  return (
    left?.from.kind === 'dsh' &&
    left.to.kind === 'dsh' &&
    from.kind === 'dsh' &&
    to.kind === 'dsh' &&
    left.from.provider === from.provider &&
    left.from.model === from.model &&
    left.to.provider === to.provider &&
    left.to.model === to.model
  );
}

function transcriptInput(
  event: DshSessionEvent,
): Extract<SessionTranscriptItem, { kind: 'input' }> | undefined {
  const data = object(event.data);
  const source = object(data['source'] ?? object(data['message'])['source']);
  const kind = source['kind'];
  if (typeof kind === 'string' && CONTEXT_SOURCES.has(kind)) return undefined;
  if (isModelSelectionNotice(data)) return undefined;
  const raw = rawJoined(blocks(data), 'text').trim();
  const direct = sessionDirectBody(raw);
  const fromHuman = direct !== undefined || kind === undefined || kind === 'user';
  const inbox = direct === undefined && fromHuman ? inboxWakeBody(raw) : undefined;
  const human = fromHuman && inbox === undefined;
  const parsed = direct === undefined && human ? parseInboundEnvelope(raw) : undefined;
  const text = clip(
    direct ??
      (parsed === undefined ? (inbox ?? raw).replace(HOST_BLOCK, '') : inboundEnvelopeBody(parsed)),
  );
  if (text === '') return undefined;
  return {
    kind: 'input',
    text,
    at: isoTime(event.time),
    turn: 1,
    source: human ? 'user' : 'system',
    ...(human ? {} : { trigger: transcriptTrigger(source) }),
    ...(direct === undefined ? {} : { origin: 'session-detail' }),
    ...(inbox !== undefined
      ? { envelope: { kind: 'inbox' } }
      : parsed === undefined
        ? {}
        : {
            envelope: {
              kind: parsed.kind,
              ...(parsed.channelId === undefined ? {} : { channelId: parsed.channelId }),
              ...(parsed.messageId === undefined ? {} : { messageId: parsed.messageId }),
            },
          }),
  };
}

export function cleanRecordedSessionTitle(value: unknown): string | undefined {
  const data = object(value);
  const title = data['title'];
  if (!isSessionActivityName(title)) return undefined;
  if (
    object(data['source'])['kind'] === 'fallback' &&
    /^(?:\[(?:Human DM|Human wrote|Group|Bot DM|Bot Inbox|Open Inbox|Host[: ])|Source Event ID:|Current Channel Human:)/u.test(
      title,
    )
  )
    return undefined;
  return title;
}

export function sessionDisplayTitle(events: readonly DshSessionEvent[]): string | undefined {
  const recorded = cleanRecordedSessionTitle(
    events.findLast((event) => event.type === 'session/title')?.data,
  );
  if (recorded !== undefined) return recorded;
  for (const event of events) {
    if (event.type !== 'user/message') continue;
    const input = transcriptInput(event);
    if (
      input?.source === 'user' &&
      input.envelope?.kind !== 'bot-dm' &&
      (input.envelope?.kind !== 'inbox' || input.envelope.messageId !== undefined)
    ) {
      const title = sessionTitleFromBody(input.text);
      if (title !== undefined) return title;
    }
  }
  return undefined;
}

const TITLE_FALLBACK_CONCURRENCY = 4;

type SessionTitleQuery = Pick<SessionQueryEngine, 'readTitleSnapshots' | 'readSession'>;

export async function readSessionTitles(
  query: SessionTitleQuery | undefined,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const titles = new Map<string, string>();
  if (typeof query?.readTitleSnapshots !== 'function') return titles;

  const results = await query.readTitleSnapshots(ids.map(SessionId)).catch(() => []);
  const fallback: SessionId[] = [];
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    const title = cleanRecordedSessionTitle(result.value.title);
    if (title === undefined) fallback.push(result.sessionId);
    else titles.set(result.sessionId, title);
  }

  for (let start = 0; start < fallback.length; start += TITLE_FALLBACK_CONCURRENCY) {
    await Promise.all(
      fallback.slice(start, start + TITLE_FALLBACK_CONCURRENCY).map(async (id) => {
        try {
          const { events } = await query.readSession(id);
          const title = sessionDisplayTitle(events);
          if (title !== undefined) titles.set(id, title);
        } catch {
          return;
        }
      }),
    );
  }
  return titles;
}

export function summarizeSessionTranscript(input: {
  sessionId: string;
  events: readonly DshSessionEvent[];
  segments?: readonly TurnTargetSegment[];
  describe?: (sessionId: string, name: string, args: unknown) => PublicToolCall | undefined;
  window?: SessionTranscriptWindow;
}): SessionTranscript {
  const describe = input.describe ?? (() => undefined);
  const items: SessionTranscriptItem[] = [];
  const open = new Map<string, Extract<SessionTranscriptItem, { kind: 'tool' }>>();
  const approvals = new Map<string, string>();
  const decided = new Map<string, string>();
  let turn = 0;
  let recordedTurn = 0;
  let segmentIndex = 0;
  let request: string | undefined;
  let targets: TurnTarget[] = [];
  const segments = input.segments ?? [];
  const switches = new Map<number, TurnModelSwitch>();
  let previous: TurnTargetSegment | undefined;
  for (const [index, segment] of segments.entries()) {
    if (segments[index + 1]?.turn === segment.turn || segment.target.model === undefined) continue;
    const change = turnSwitchBetween(previous?.target, segment.target, segment.switchReason);
    if (change !== undefined) switches.set(segment.turn, change);
    previous = segment;
  }
  const advanceTargets = (step: number) => {
    while (segmentIndex < segments.length) {
      const segment = segments[segmentIndex]!;
      if (segment.turn > recordedTurn || (segment.turn === recordedTurn && segment.step > step))
        break;
      segmentIndex += 1;
      if (segment.request !== request) {
        request = segment.request;
        targets = [];
      }
      targets = [...targets.slice(-31), segment.target];
    }
  };
  const attribution = () => (targets.length === 0 ? {} : { turnTargets: targets });
  let running = false;
  let seq = 0;
  let usage: SessionTurnUsage | undefined;
  let dshSwitch: DshModelSwitchProjection | undefined;
  for (const event of input.events) {
    const data = object(event.data);
    const at = isoTime(event.time);
    if (typeof event.seq === 'number') seq = Math.max(seq, event.seq);
    if (isDshModelSwitchEvent(event)) {
      dshSwitch = projectDshModelSwitch(dshSwitch, event);
      const marker = dshSwitch.marker;
      if (marker !== undefined && !sameDshSwitch(switches.get(recordedTurn), marker)) {
        const { from, to, time } = marker;
        items.push({ kind: 'model-switch', at: isoTime(time), from, to });
      }
    }
    if (event.type === 'turn/start') {
      turn += 1;
      recordedTurn = typeof data['turn'] === 'number' ? data['turn'] : turn;
      const modelSwitch = switches.get(recordedTurn);
      if (modelSwitch !== undefined) items.push({ kind: 'model-switch', at, ...modelSwitch });
      const previousTargets = targets;
      targets = [];
      const next = segments[segmentIndex];
      if (next?.turn === recordedTurn && request === next.request) targets = previousTargets;
      advanceTargets(0);
      running = true;
      usage = undefined;
    } else if (event.type === 'user/message') {
      const message = transcriptInput(event);
      if (message !== undefined) items.push({ ...message, turn: Math.max(turn, 1) });
    } else if (event.type === 'step/start') {
      if (typeof data['step'] === 'number') advanceTargets(data['step']);
    } else if (event.type === 'assistant/message') {
      if (typeof data['step'] === 'number') advanceTargets(data['step']);
      const source = object(object(data['message'])['source']);
      const provider = source['provider'];
      const model = source['model'];
      const last = targets.at(-1);
      if (last?.kind !== 'engine' && typeof provider === 'string' && provider.trim() !== '') {
        if (last === undefined && isEngineId(provider))
          targets = [{ kind: 'engine', engine: provider }];
        else if (
          typeof model === 'string' &&
          model.trim() !== '' &&
          (last?.provider !== provider || last.model !== model)
        )
          targets = [...targets.slice(-31), { kind: 'dsh', provider, model }];
      }
      const parts = blocks(data);
      const reasoning = joined(parts, 'reasoning');
      const text = joined(parts, 'text');
      const span = streamSpan(data['stream']);
      const tokens = object(data['usage']);
      const count = (key: string): number => {
        const value = tokens[key];
        return typeof value === 'number' && Number.isFinite(value) ? value : 0;
      };
      if (typeof tokens['outputTokens'] === 'number') {
        usage ??= { tokens: 0, output: 0, outputMs: 0 };
        usage.tokens +=
          count('inputTokens') +
          count('outputTokens') +
          count('cacheReadTokens') +
          count('cacheWriteTokens');
        usage.output += count('outputTokens');
        usage.outputMs += span === undefined ? 0 : Math.max(0, span.end - span.start);
      }
      if (reasoning !== '')
        items.push({
          kind: 'reasoning',
          text: reasoning,
          at,
          ...(span !== undefined && span.reasoning > 0 ? { durationMs: span.reasoning } : {}),
        });
      if (text !== '') items.push({ kind: 'reply', text, at, ...attribution() });
    } else if (event.type === 'tool/call') {
      const id = typeof data['callId'] === 'string' ? data['callId'] : '';
      const name = typeof data['name'] === 'string' ? data['name'] : '';
      if (id === '' || !TOOL_NAME.test(name)) continue;
      const args = parsedArgs(data['arguments']);
      let call: PublicToolCall | undefined;
      try {
        call = describe(input.sessionId, name, args);
      } catch {
        call = undefined;
      }
      const item: Extract<SessionTranscriptItem, { kind: 'tool' }> = {
        kind: 'tool',
        id,
        tool: name,
        toolKind: call !== undefined && KINDS.includes(call.kind) ? call.kind : 'other',
        status: 'running',
        ...(isPublicToolDetail(call?.detail) ? { detail: call.detail } : {}),
        ...toolTargets(name, args),
        at,
      };
      items.push(item);
      open.set(id, item);
    } else if (event.type === 'approval/asked') {
      if (typeof data['id'] === 'string' && typeof data['callId'] === 'string')
        approvals.set(data['id'], data['callId']);
    } else if (event.type === 'approval/decided') {
      const callId = approvals.get(typeof data['id'] === 'string' ? data['id'] : '');
      if (callId !== undefined && typeof data['outcome'] === 'string')
        decided.set(callId, data['outcome']);
    } else if (event.type === 'tool/result') {
      const message = object(data['message']);
      const id = typeof message['toolCallId'] === 'string' ? message['toolCallId'] : '';
      const item = open.get(id);
      if (item === undefined) continue;
      open.delete(id);
      const failed = message['isError'] === true || data['error'] !== undefined;
      const approval = decided.get(id);
      const totals = failed ? undefined : diffTotals(data['meta']);
      if (totals !== undefined) Object.assign(item, totals);
      item.endedAt = at;
      item.status = !failed
        ? 'done'
        : approval === 'rejected' || approval === 'unavailable'
          ? 'denied'
          : approval === 'cancelled'
            ? 'cancelled'
            : 'failed';
    } else if (event.type === 'turn/end') {
      advanceTargets(Infinity);
      for (const item of open.values()) item.status = 'cancelled';
      open.clear();
      running = false;
      const reason = data['reason'];
      const kind = typeof reason === 'string' ? reason : object(reason)['kind'];
      const failure = object(object(reason)['error'])['message'];
      items.push({
        kind: 'turn-end',
        state: kind === 'error' ? 'failed' : kind === 'aborted' ? 'cancelled' : 'done',
        at,
        ...(kind === 'error' && typeof failure === 'string' && failure.trim() !== ''
          ? { message: failure.trim().slice(0, 280) }
          : {}),
        ...(usage === undefined ? {} : { usage }),
        ...attribution(),
      });
      usage = undefined;
    }
  }
  return { ...transcriptWindow(items, input.window), running, seq };
}
