import { describe, expect, it } from 'vitest';
import { LIST_PAGE_BYTES, takeWithinBytes } from '../src/kernel/answer-budget.js';
import { channelListPage, readChannelListPage } from '../src/features/channels/list-page.js';
import { channelPreviewMessage } from '../src/channels/channel-notice.js';
import {
  compactUsageRows,
  DAILY_USAGE_DAYS,
  IDLE_COMPACTION_RECORDS,
  summarizeIdleCompactions,
  usageWeekStart,
} from '../src/features/activity/profile-activity-budget.js';
import {
  channelRows,
  humanAvatarFixture,
  humanAvatarIds,
  ownedSessionFixture,
  profileActivityFixture,
  profileActivityRaw,
} from './relay-list-fixtures.js';

const RELAY_CAP = 600 * 1024;
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

describe('takeWithinBytes', () => {
  it('stops at the byte budget but always keeps one row', () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({ index, body: 'x'.repeat(1000) }));
    expect(takeWithinBytes(rows, 10, 3000)).toMatchObject({ more: true });
    expect(takeWithinBytes(rows, 10, 3000).rows).toHaveLength(2);
    expect(takeWithinBytes(rows, 10, 10).rows).toHaveLength(1);
    expect(takeWithinBytes(rows, 3).rows).toHaveLength(3);
    expect(takeWithinBytes(rows.slice(0, 2), 3)).toMatchObject({ more: false });
  });
});

describe('Web chat list pages with full latest messages', () => {
  const rows = channelRows(1000).map(({ message, ...row }) => ({
    ...row,
    latestMessage: channelPreviewMessage(message),
  }));

  it('cuts each full-message page at the byte budget and still lists every chat once', () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const query = readChannelListPage({ limit: 50, ...(cursor === undefined ? {} : { cursor }) });
      if (query === undefined || typeof query === 'string') throw new Error(String(query));
      const page = channelListPage(rows, query);
      expect(bytes(page)).toBeLessThanOrEqual(LIST_PAGE_BYTES + 1024);
      seen.push(...page.channels.map((channel) => channel.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== undefined);
    expect(new Set(seen).size).toBe(rows.length);
    expect(pages).toBeGreaterThan(rows.length / 50);
  });
});

type SessionPage = {
  sessions: { sessionId: string; createdAt: string; assignmentArchived?: true }[];
  nextCursor?: string;
  total?: number;
};

async function sessions(size: string, args: Record<string, unknown>): Promise<SessionPage> {
  const answer = (await ownedSessionFixture(size).answer('sessions', {
    slug: 'probe',
    ...args,
  })) as { ok: true; value: SessionPage };
  expect(answer.ok).toBe(true);
  return answer.value;
}

describe('Per-Bot Session list', () => {
  it('leaves archived Assignment roots out of the unpaged answer older clients ask for', async () => {
    const page = await sessions('5000', { includeTitles: true });
    expect(page.sessions.some((row) => row.assignmentArchived)).toBe(false);
    expect(page.nextCursor).toBeUndefined();
    expect(bytes(page)).toBeLessThanOrEqual(RELAY_CAP / 2);
  });

  it('pages every root once, newest first, under the byte budget', async () => {
    const seen: SessionPage['sessions'] = [];
    let cursor: string | undefined;
    let total: number | undefined;
    do {
      const page = await sessions('2000', {
        includeTitles: true,
        includeArchived: true,
        limit: 200,
        ...(cursor === undefined ? {} : { cursor }),
      });
      expect(bytes(page)).toBeLessThanOrEqual(LIST_PAGE_BYTES);
      seen.push(...page.sessions);
      total = page.total;
      cursor = page.nextCursor;
    } while (cursor !== undefined);
    expect(total).toBe(2000);
    expect(new Set(seen.map((row) => row.sessionId)).size).toBe(2000);
    expect(seen.map((row) => row.createdAt)).toEqual(
      seen.map((row) => row.createdAt).sort((left, right) => right.localeCompare(left)),
    );
  });

  it('reads only the asked Sessions, archived or not', async () => {
    const all = await sessions('300', { includeArchived: true });
    const archived = all.sessions.find((row) => row.assignmentArchived)!;
    const picked = await sessions('300', { sessionIds: [archived.sessionId, 'unknown'] });
    expect(picked.sessions.map((row) => row.sessionId)).toEqual([archived.sessionId]);
  });

  it('refuses bad page arguments', async () => {
    const refused = (await ownedSessionFixture('10').answer('sessions', {
      slug: 'probe',
      limit: 0,
    })) as { ok: boolean };
    expect(refused.ok).toBe(false);
    const cursor = (await ownedSessionFixture('10').answer('sessions', {
      slug: 'probe',
      cursor: 'nope',
    })) as { ok: boolean };
    expect(cursor.ok).toBe(false);
  });
});

describe('Human avatar batches', () => {
  it('answers about 256 KiB and names the rest as pending', () => {
    const ids = humanAvatarIds('64x30');
    const answer = humanAvatarFixture('64x30').answer('humanAvatars', { humanIds: ids }) as {
      ok: true;
      value: { avatars: { humanId: string }[]; pending?: string[] };
    };
    expect(bytes(answer.value)).toBeLessThanOrEqual(LIST_PAGE_BYTES + 1024);
    expect(answer.value.avatars.length).toBeGreaterThan(0);
    expect([
      ...answer.value.avatars.map((avatar) => avatar.humanId),
      ...(answer.value.pending ?? []),
    ]).toEqual(ids);
  });

  it('keeps small batches whole', () => {
    const answer = humanAvatarFixture('8x12').answer('humanAvatars', {
      humanIds: humanAvatarIds('8x12'),
    }) as { ok: true; value: { avatars: unknown[]; pending?: string[] } };
    expect(answer.value.avatars).toHaveLength(8);
    expect(answer.value.pending).toBeUndefined();
  });
});

describe('Bot activity over long windows', () => {
  it('keeps a busy Bot’s 26-week answer far under the relay cap', () => {
    const answer = profileActivityFixture('26w-8-6').answer('profileActivity', {}) as {
      ok: true;
      value: unknown;
    };
    expect(bytes(answer.value)).toBeLessThanOrEqual(192 * 1024);
  });

  it('keeps per-model totals and the newest days exact when rolling weeks up', () => {
    const raw = profileActivityRaw(26, 8, 0);
    const compact = compactUsageRows(raw.usage, 26, raw.today);
    const totals = (rows: typeof raw.usage) => {
      const byModel = new Map<string, number>();
      for (const row of rows)
        byModel.set(row.model, (byModel.get(row.model) ?? 0) + (row.totalTokens ?? 0));
      return byModel;
    };
    expect(totals(compact)).toEqual(totals(raw.usage));
    const firstDaily = raw.usage.at(-1)!.day;
    const recent = (rows: typeof raw.usage) =>
      rows.filter(
        (row) =>
          Date.parse(firstDaily) - Date.parse(row.day) < (DAILY_USAGE_DAYS - 1) * 86_400_000 + 1,
      );
    expect(recent(compact)).toEqual(recent(raw.usage));
    for (const row of compact) {
      expect(row.day >= raw.usage[0]!.day).toBe(true);
      expect(usageWeekStart(row.day) <= row.day).toBe(true);
    }
    expect(compact.length).toBeLessThan(raw.usage.length / 3);
    expect(compactUsageRows(raw.usage, 4, raw.today)).toEqual(raw.usage);
  });

  it('marks a rolled week partial instead of dropping known tokens', () => {
    const rows = [
      { ...profileActivityRaw(6, 1, 0).usage[0]!, totalTokens: 100 },
      { ...profileActivityRaw(6, 1, 0).usage[1]!, totalTokens: null, inputTokens: null },
    ];
    const [week] = compactUsageRows(rows, 6, '2026-12-06');
    expect(week).toMatchObject({ totalTokens: 100, partial: true, inputTokens: null });
  });

  it('summarizes idle compactions per day and keeps the newest records', () => {
    const raw = profileActivityRaw(26, 0, 6);
    const summary = summarizeIdleCompactions(raw.compactions);
    expect(summary.idleCompactions).toEqual(raw.compactions.slice(-IDLE_COMPACTION_RECORDS));
    expect(summary.idleCompactionDays.reduce((sum, day) => sum + day.count, 0)).toBe(
      raw.compactions.length,
    );
  });
});
