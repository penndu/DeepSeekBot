import { describe, expect, it } from 'vitest';
import {
  readTranscriptWindow,
  summarizeSessionTranscript,
  TRANSCRIPT_ANSWER_BYTES,
  TRANSCRIPT_TEXT_CHARS,
} from '../src/runtime/session-transcript.js';
import {
  CHANNEL_LIST_PREVIEW_CHARS,
  channelListPreviewMessage,
} from '../src/channels/channel-notice.js';
import { channelListPage, readChannelListPage } from '../src/features/channels/list-page.js';
import { assignmentFixture, channelRows, transcriptEvents } from './relay-list-fixtures.js';

const PAGE_BYTES = 48 * 1024;
const ITEM_CEILING = TRANSCRIPT_TEXT_CHARS * 3 + 1024;
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

describe('Session transcript answers stay within the relay budget', () => {
  const events = transcriptEvents('max-zh', 40);

  it('caps the default answer an older client asks for', () => {
    const transcript = summarizeSessionTranscript({ sessionId: 's', events });
    expect(bytes(transcript.items)).toBeLessThanOrEqual(TRANSCRIPT_ANSWER_BYTES);
    expect(transcript.items.length).toBeGreaterThan(0);
    expect(transcript.omitted).toBe(transcript.start);
    expect(transcript.items.at(-1)?.kind).toBe('turn-end');
  });

  it('walks every item exactly once in 48 KiB pages from the newest back', () => {
    const all = summarizeSessionTranscript({
      sessionId: 's',
      events,
      window: { limit: 200, maxBytes: TRANSCRIPT_ANSWER_BYTES },
    });
    const seen: unknown[] = [];
    let before: number | undefined;
    let pages = 0;
    do {
      const page = summarizeSessionTranscript({
        sessionId: 's',
        events,
        window: { maxBytes: PAGE_BYTES, ...(before === undefined ? {} : { before }) },
      });
      expect(bytes(page.items)).toBeLessThanOrEqual(PAGE_BYTES + ITEM_CEILING);
      expect(page.items.length).toBeGreaterThan(0);
      seen.unshift(...page.items);
      before = page.start;
      pages += 1;
    } while (before > 0);
    expect(pages).toBeGreaterThan(1);
    expect(seen.slice(-all.items.length)).toEqual(all.items);
    expect(seen).toHaveLength(all.start + all.items.length);
  });

  it('refuses windows outside the supported range', () => {
    expect(readTranscriptWindow({ before: -1 })).toMatch(/before/);
    expect(readTranscriptWindow({ limit: 201 })).toMatch(/limit/);
    expect(readTranscriptWindow({ maxBytes: TRANSCRIPT_ANSWER_BYTES + 1 })).toMatch(/maxBytes/);
    expect(readTranscriptWindow({})).toEqual({});
  });
});

describe('Channel list answers page in recency order', () => {
  const rows = channelRows(1000).map(({ message, ...row }) => ({
    ...row,
    latestMessage: channelListPreviewMessage(message),
  }));

  it('keeps each preview page under the first-content budget', () => {
    const page = channelListPage(rows, { limit: 50 });
    expect(bytes(page)).toBeLessThanOrEqual(PAGE_BYTES);
    for (const row of rows)
      expect(row.latestMessage.body.length).toBeLessThanOrEqual(CHANNEL_LIST_PREVIEW_CHARS);
  });

  it('lists every Channel exactly once, newest first, across cursors', () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const query = readChannelListPage({ limit: 50, ...(cursor === undefined ? {} : { cursor }) });
      if (query === undefined || typeof query === 'string') throw new Error(String(query));
      const page = channelListPage(rows, query);
      seen.push(...page.channels.map((channel) => channel.id));
      cursor = page.nextCursor;
    } while (cursor !== undefined);
    expect(new Set(seen).size).toBe(rows.length);
    const order = [...rows]
      .sort((left, right) =>
        left.latestMessage.at === right.latestMessage.at
          ? left.id.localeCompare(right.id)
          : left.latestMessage.at < right.latestMessage.at
            ? 1
            : -1,
      )
      .map((row) => row.id);
    expect(seen).toEqual(order);
  });

  it('keeps what a row reads and drops a tool request’s large fields', () => {
    const at = '2026-11-01T00:00:00.000Z';
    const request = {
      sessionId: 's',
      callId: 'c',
      toolName: 'write_file',
      role: 'assignment',
      cwd: '/w',
      input: 'x'.repeat(50_000),
      botCreatePreview: { memoryFolder: '/m', defaultLocation: true, avatar: 'A'.repeat(50_000) },
    };
    const projected = channelListPreviewMessage({
      id: 'm',
      at,
      body: 'Approve write_file',
      author: { kind: 'bot', slug: 'ada' },
      toolApprovalRequest: request,
      perf: { totalMs: 1 },
    });
    expect(projected).toEqual({
      id: 'm',
      at,
      body: 'Approve write_file',
      author: { kind: 'bot', slug: 'ada' },
      toolApprovalRequest: {
        sessionId: 's',
        callId: 'c',
        toolName: 'write_file',
        role: 'assignment',
        cwd: '/w',
        input: '',
      },
    });
    const masked = { masked: true, toolName: 'bash' };
    expect(
      channelListPreviewMessage({ id: 'm', at, body: '', toolApprovalRequest: masked })
        .toolApprovalRequest,
    ).toBe(masked);
    const decision = { requestMessageId: 'r', outcome: 'rejected' };
    expect(
      channelListPreviewMessage({
        id: 'd',
        at,
        body: 'No',
        replyTo: 'r',
        toolApprovalDecision: decision,
      }),
    ).toMatchObject({ replyTo: 'r', toolApprovalDecision: decision });
    expect(channelListPreviewMessage({ id: 'q', at, body: 'Re', replyTo: 'r' })).not.toHaveProperty(
      'replyTo',
    );
  });

  it('leaves the unpaged answer to older clients and refuses bad cursors', () => {
    expect(readChannelListPage({})).toBeUndefined();
    expect(readChannelListPage({ limit: 0 })).toMatch(/limit/);
    expect(readChannelListPage({ cursor: 'not-a-cursor' })).toMatch(/cursor/);
  });
});

describe('Bot profile Assignment pages', () => {
  it('answers one page of active Assignments for a Bot with thousands of records', () => {
    const answer = assignmentFixture('5000').answer('assignments', {
      slug: 'probe',
      limit: 25,
    }) as {
      ok: true;
      value: { assignments: { archivedAt?: string }[]; nextCursor?: string };
    };
    expect(answer.value.assignments).toHaveLength(25);
    expect(answer.value.assignments.every((row) => row.archivedAt === undefined)).toBe(true);
    expect(answer.value.nextCursor).toBeDefined();
    expect(bytes(answer.value)).toBeLessThanOrEqual(64 * 1024);
  });

  it('leaves archived Assignments out of the unfiltered answer a 1.8.0 phone asks for', () => {
    const answer = assignmentFixture('5000').answer('assignments', { slug: 'probe' }) as {
      ok: true;
      value: { assignments: { archivedAt?: string }[]; nextCursor?: string };
    };
    expect(answer.value.assignments).toHaveLength(40);
    expect(answer.value.assignments.every((row) => row.archivedAt === undefined)).toBe(true);
    expect(answer.value.nextCursor).toBeUndefined();
    expect(bytes(answer.value)).toBeLessThanOrEqual(128 * 1024);
  });
});
