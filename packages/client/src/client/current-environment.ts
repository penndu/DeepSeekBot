export interface CurrentEnvironment {
  readonly hostId: string;
  readonly hostName: string;
}

let current: CurrentEnvironment | undefined;
const listeners = new Set<() => void>();

export function currentEnvironment(): CurrentEnvironment | undefined {
  return current;
}

export function subscribeCurrentEnvironment(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function chooseEnvironment(next: CurrentEnvironment | undefined): void {
  if (next?.hostId === current?.hostId) return;
  current = next && { hostId: next.hostId, hostName: next.hostName };
  for (const listener of [...listeners]) listener();
}
