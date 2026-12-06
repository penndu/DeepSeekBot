export function failureDetail(error: unknown): string {
  if (!(error instanceof Error)) {
    const text = String(error ?? '').trim();
    return text === '' ? 'Unknown error (no message)' : text;
  }
  const facts = error as Error & { code?: unknown; status?: unknown; reason?: unknown };
  const parts: string[] = [];
  const message = error.message.trim();
  parts.push(message === '' ? `${error.name || 'Error'} (no message)` : message);
  const extra: string[] = [];
  if (typeof facts.code === 'string' && facts.code !== '' && !message.includes(facts.code))
    extra.push(`code ${facts.code}`);
  if (typeof facts.status === 'number') extra.push(`HTTP ${facts.status}`);
  if (typeof facts.reason === 'string' && facts.reason !== '') extra.push(`route ${facts.reason}`);
  const cause = error.cause;
  if (cause instanceof Error && cause.message.trim() !== '' && cause.message !== message)
    extra.push(`cause ${cause.message.trim()}`);
  else if (typeof cause === 'string' && cause.trim() !== '') extra.push(`cause ${cause.trim()}`);
  return extra.length === 0 ? parts[0]! : `${parts[0]} (${extra.join('; ')})`;
}
