export type CacheLifetimeSource = 'setting' | 'catalog' | 'observed' | 'default' | 'unknown';

export type IdleCompactionOutcome = 'compacted' | 'nothing' | 'failed';

export interface IdleCompactionRecord {
  botSlug: string;
  at: string;
  provider: string;
  model: string;
  idleGapMs: number;
  cacheLifetimeMs: number;
  cacheLifetimeSource: CacheLifetimeSource;
  tokensBefore: number;
  tokensAfter: number | null;
  outcome: IdleCompactionOutcome;
  error?: string;
  inputTokens: number | null;
  cacheReadTokens: number | null;
  outputTokens: number | null;
}
