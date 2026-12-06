export type TeamLog = (
  phase: string,
  facts: Record<string, string | number | boolean>,
  options?: { includeInErrors?: true },
) => void;
