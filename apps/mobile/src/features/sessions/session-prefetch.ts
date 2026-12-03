import type { HostClient } from '@botharness/host-client/client';
import { prefetchSessionTranscript } from '../../ui/chat/use-session-transcript';

export const SESSION_HOLD_MS = 400;

export function prepareSession(
  client: HostClient | undefined,
  sessionId: string,
  slug: string | null,
): Promise<void> {
  if (client === undefined) return Promise.resolve();
  const loaded = prefetchSessionTranscript(
    client,
    slug,
    sessionId,
    new AbortController().signal,
  ).catch(() => undefined);
  const held = new Promise<void>((resolve) => setTimeout(resolve, SESSION_HOLD_MS));
  return Promise.race([loaded, held]);
}
