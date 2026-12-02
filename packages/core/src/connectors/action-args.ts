export function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;
}

export function normalized(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/gu, '');
}
