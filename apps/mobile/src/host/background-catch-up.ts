import { loadChannelChangeCursor } from '@botharness/host-client/channel-messages';
import type { CatchUpHost } from './catch-up';

export const CATCH_UP_TASK = 'botharness-catch-up';
export const BACKGROUND_PAGES = 2;
export const BACKGROUND_INTERVAL_MINUTES = 15;
const DEADLINE_MS = 25_000;

type Call = CatchUpHost['call'];

export const BACKGROUND_NATIVE_MODULES = ['ExpoTaskManager', 'ExpoBackgroundTask'] as const;

export function loadWithNativeModules<T>(
  available: (name: string) => boolean,
  names: readonly string[],
  load: () => T,
): T | undefined {
  return names.every(available) ? load() : undefined;
}

export type BackgroundCatchUpResult = 'synced' | 'skipped' | 'failed';

export interface BackgroundCatchUpOptions<Saved extends { hostId: string; routes: string[] }> {
  hosts(): Promise<readonly Saved[]>;
  open(saved: Saved, route: string, signal: AbortSignal): { call: Call; close(): void };
  refused(error: unknown): boolean;
  liveKeys(hostId: string): readonly string[];
  sync(host: CatchUpHost): Promise<void>;
  constrained(): Promise<boolean>;
  deadlineMs?: number;
  signal?: AbortSignal;
}

export async function runBackgroundCatchUp<Saved extends { hostId: string; routes: string[] }>(
  options: BackgroundCatchUpOptions<Saved>,
): Promise<BackgroundCatchUpResult> {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const expire = () => lifetime.abort();
  const timer = setTimeout(expire, options.deadlineMs ?? DEADLINE_MS);
  options.signal?.addEventListener('abort', expire, { once: true });
  if (options.signal?.aborted) expire();
  const clients = new Set<{ close(): void }>();
  const release = (client: { close(): void }) => {
    if (clients.delete(client)) client.close();
  };
  const work = async (): Promise<BackgroundCatchUpResult> => {
    if (signal.aborted) return 'failed';
    if (await options.constrained().catch(() => false)) return 'skipped';
    if (signal.aborted) return 'failed';
    const hosts = await options.hosts();
    await Promise.all(
      hosts.map(async (saved) => {
        for (const route of saved.routes) {
          if (signal.aborted) return;
          let client: ReturnType<typeof options.open> | undefined;
          try {
            client = options.open(saved, route, signal);
            clients.add(client);
            await loadChannelChangeCursor(client);
          } catch (error) {
            if (client) release(client);
            if (options.refused(error)) return;
            continue;
          }
          try {
            if (!signal.aborted)
              await options.sync({
                hostId: saved.hostId,
                call: client.call,
                liveKeys: () => options.liveKeys(saved.hostId),
              });
          } catch {
          } finally {
            release(client);
          }
          return;
        }
      }),
    );
    return 'synced';
  };
  const expired = new Promise<BackgroundCatchUpResult>((resolve) => {
    const fail = () => resolve('failed');
    signal.addEventListener('abort', fail, { once: true });
    if (signal.aborted) fail();
  });
  try {
    return await Promise.race([work().catch((): BackgroundCatchUpResult => 'failed'), expired]);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', expire);
    expire();
    for (const client of clients) release(client);
  }
}
