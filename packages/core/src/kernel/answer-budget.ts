export const LIST_PAGE_BYTES = 256 * 1024;

export function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value) ?? '');
}

export function takeWithinBytes<T>(
  rows: Iterable<T>,
  limit: number,
  maxBytes = LIST_PAGE_BYTES,
): { rows: T[]; more: boolean } {
  const taken: T[] = [];
  let bytes = 0;
  for (const row of rows) {
    if (taken.length >= limit) return { rows: taken, more: true };
    const size = jsonBytes(row) + 1;
    if (taken.length > 0 && bytes + size > maxBytes) return { rows: taken, more: true };
    taken.push(row);
    bytes += size;
  }
  return { rows: taken, more: false };
}

export function encodePageCursor(parts: readonly string[]): string {
  return Buffer.from(JSON.stringify(parts)).toString('base64url');
}

export function decodePageCursor(cursor: string, length: number): string[] | undefined {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    return Array.isArray(value) &&
      value.length === length &&
      value.every((part) => typeof part === 'string')
      ? (value as string[])
      : undefined;
  } catch {
    return undefined;
  }
}
