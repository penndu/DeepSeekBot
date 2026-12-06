export const CONNECTION_LOG_LIMIT = 20;

export function readTobsVersion(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || !('tobsVersion' in value)) return;
  const { tobsVersion } = value;
  if (typeof tobsVersion === 'string' && /^[\dA-Za-z.+-]{1,100}$/u.test(tobsVersion))
    return tobsVersion;
}

interface ConnectionLog {
  ts: number;
  source: string;
  category: string;
  level: string;
  code: string;
}

export function connectionAnalysisPrompt({
  failure,
  versions,
  logs,
  computerStep,
  operation,
}: {
  failure: string;
  versions: { dsh?: string | undefined; tobs?: string | undefined; client?: string | undefined };
  logs: readonly ConnectionLog[];
  computerStep?: 'setup' | 'access' | undefined;
  operation?: 'team-owner-password' | undefined;
}): string {
  const subject =
    operation === 'team-owner-password'
      ? 'Team mode Owner password setup'
      : computerStep
        ? `Computer ${computerStep}`
        : undefined;
  const excerpt = logs
    .filter((row) => Math.abs(row.ts) <= 8_640_000_000_000_000 && typeof row.code === 'string')
    .slice(0, CONNECTION_LOG_LIMIT)
    .reverse()
    .map(
      (row) =>
        `${new Date(row.ts).toISOString()} ${row.level} ${row.source}.${row.category} ${row.code}`,
    );
  return [
    subject
      ? `Help diagnose a Tobs ${subject} failure. Rank possible causes using the evidence, explain what is still unknown, and suggest safe checks.`
      : 'Help diagnose a Tobs Client connection failure. Rank possible causes using the evidence, explain what is still unknown, and suggest safe checks. Consider the DSH/Tobs versions, whether the Tobs Plugin loaded, and whether the Host is reachable.',
    '',
    `Observed: ${failure}`,
    `DSH: ${versions.dsh ?? 'unknown'}`,
    `Tobs: ${versions.tobs ?? 'unknown'}`,
    `Client: ${versions.client ?? 'unknown'}`,
    '',
    'Recent diagnostic events (oldest first):',
    ...(excerpt.length > 0 ? excerpt : ['No log events were available. Ask for the Host logs.']),
  ].join('\n');
}
