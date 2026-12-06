import type { ProfileModelUsageRow } from '@botharness/host-protocol/wire';
import type { IdleCompactionRecord } from '../../usage/idle-compaction.js';
import { localDay } from '../../usage/overview.js';

export const DAILY_USAGE_WEEKS = 4;
export const DAILY_USAGE_DAYS = 35;
export const IDLE_COMPACTION_RECORDS = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

function dayNumber(day: string): number {
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
}

function dayKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

export function usageWeekStart(day: string): string {
  const time = dayNumber(day);
  return dayKey(time - ((new Date(time).getUTCDay() + 6) % 7) * DAY_MS);
}

function sum(left: number | null, right: number | null): number | null {
  return left === null || right === null ? null : left + right;
}

export function compactUsageRows(
  rows: readonly ProfileModelUsageRow[],
  weeks: number,
  lastDay: string,
): ProfileModelUsageRow[] {
  if (weeks <= DAILY_USAGE_WEEKS) return [...rows];
  const firstDaily = dayKey(dayNumber(lastDay) - (DAILY_USAGE_DAYS - 1) * DAY_MS);
  const weekly = new Map<string, ProfileModelUsageRow>();
  const daily: ProfileModelUsageRow[] = [];
  for (const row of rows) {
    if (row.day >= firstDaily) {
      daily.push(row);
      continue;
    }
    const key = JSON.stringify([usageWeekStart(row.day), row.purpose, row.provider, row.model]);
    const current = weekly.get(key);
    if (current === undefined) {
      weekly.set(key, { ...row });
      continue;
    }
    const partial =
      current.partial === true ||
      row.partial === true ||
      current.totalTokens === null ||
      row.totalTokens === null;
    weekly.set(key, {
      ...current,
      day: row.day > current.day ? row.day : current.day,
      inputTokens: sum(current.inputTokens, row.inputTokens),
      outputTokens: sum(current.outputTokens, row.outputTokens),
      cacheReadTokens: sum(current.cacheReadTokens, row.cacheReadTokens),
      cacheWriteTokens: sum(current.cacheWriteTokens, row.cacheWriteTokens),
      totalTokens:
        current.totalTokens === null && row.totalTokens === null
          ? null
          : (current.totalTokens ?? 0) + (row.totalTokens ?? 0),
      ...(partial ? { partial: true } : {}),
    });
  }
  return [...weekly.values(), ...daily].sort((left, right) => left.day.localeCompare(right.day));
}

export interface IdleCompactionDay {
  day: string;
  count: number;
  compacted: number;
  failed: number;
  tokensBefore: number;
  tokensAfter: number;
}

export function summarizeIdleCompactions(records: readonly IdleCompactionRecord[]): {
  idleCompactions: IdleCompactionRecord[];
  idleCompactionDays: IdleCompactionDay[];
} {
  const days = new Map<string, IdleCompactionDay>();
  for (const record of records) {
    const day = localDay(record.at);
    if (day === undefined) continue;
    const entry = days.get(day) ?? {
      day,
      count: 0,
      compacted: 0,
      failed: 0,
      tokensBefore: 0,
      tokensAfter: 0,
    };
    entry.count += 1;
    if (record.outcome === 'compacted') entry.compacted += 1;
    if (record.outcome === 'failed') entry.failed += 1;
    entry.tokensBefore += record.tokensBefore;
    entry.tokensAfter += record.tokensAfter ?? record.tokensBefore;
    days.set(day, entry);
  }
  return {
    idleCompactions: records.slice(-IDLE_COMPACTION_RECORDS),
    idleCompactionDays: [...days.values()].sort((left, right) => left.day.localeCompare(right.day)),
  };
}
