import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { MethodRefused, type HostClient } from '@botharness/host-client/client';
import {
  mergeLive,
  SESSION_TRANSCRIPT_PAGE_BYTES,
  sessionLive,
  sessionTranscript,
  type SessionLiveSnapshot,
  type SessionTranscript,
  type SessionTranscriptItem,
} from '@botharness/host-client/session-detail';
import type { HostSessionPendingInput } from '@botharness/host-protocol/host-sessions';
import { sessionReadHost } from '../../host/session-detail';
import { pendingInputKey } from '../../features/sessions/native-session-input';

const LIVE_RETRY_MS = 10_000;
const TRANSCRIPT_REFRESH_MS = 15_000;
const TRANSCRIPT_CACHE_LIMIT = 20;

const transcripts = new WeakMap<HostClient, Map<string, SessionTranscript>>();
const firstInputs = new WeakMap<HostClient, Map<string, SessionTranscriptItem>>();

export function seedCreatedSession(
  client: HostClient,
  id: string,
  first: { text: string; cwd: string; at?: string },
): void {
  const input: SessionTranscriptItem = {
    kind: 'input',
    text: first.text,
    at: first.at ?? new Date().toISOString(),
    turn: 1,
    source: 'user',
  };
  let seeds = firstInputs.get(client);
  if (seeds === undefined) {
    seeds = new Map();
    firstInputs.set(client, seeds);
  }
  seeds.set(`:${id}`, input);
  rememberTranscript(client, null, id, {
    role: 'native',
    cwd: first.cwd,
    items: [input],
    omitted: 0,
    running: true,
    seq: -1,
  });
}

function withFirstInput(
  client: HostClient,
  slug: string | null,
  id: string,
  transcript: SessionTranscript,
): SessionTranscript {
  const key = `${slug ?? ''}:${id}`;
  const seed = firstInputs.get(client)?.get(key);
  if (seed === undefined) return transcript;
  if (transcript.items.some((item) => item.kind === 'input' && item.source === 'user')) {
    firstInputs.get(client)?.delete(key);
    return transcript;
  }
  return { ...transcript, items: [seed, ...transcript.items], running: true };
}

export function cachedSessionTranscript(
  client: HostClient,
  slug: string | null,
  id: string,
): SessionTranscript | undefined {
  return transcripts.get(client)?.get(`${slug ?? ''}:${id}`);
}

export async function prefetchSessionTranscript(
  client: HostClient,
  slug: string | null,
  id: string,
  signal: AbortSignal,
): Promise<void> {
  if (cachedSessionTranscript(client, slug, id) !== undefined) return;
  const value = await sessionTranscript(sessionReadHost(client, signal), slug, id, {
    maxBytes: SESSION_TRANSCRIPT_PAGE_BYTES,
  });
  if (signal.aborted || cachedSessionTranscript(client, slug, id) !== undefined) return;
  rememberTranscript(client, slug, id, withFirstInput(client, slug, id, value));
}

function rememberTranscript(
  client: HostClient,
  slug: string | null,
  id: string,
  transcript: SessionTranscript,
): void {
  let cache = transcripts.get(client);
  if (cache === undefined) {
    cache = new Map();
    transcripts.set(client, cache);
  }
  const key = `${slug ?? ''}:${id}`;
  cache.delete(key);
  cache.set(key, transcript);
  while (cache.size > TRANSCRIPT_CACHE_LIMIT) cache.delete(cache.keys().next().value!);
}

export function withEarlier(
  tail: SessionTranscript,
  previous: SessionTranscript | undefined,
): SessionTranscript {
  const tailStart = tail.start;
  const shownStart = previous?.start;
  if (tailStart === undefined || shownStart === undefined || shownStart >= tailStart) return tail;
  const kept = previous!.items.slice(0, tailStart - shownStart);
  if (kept.length < tailStart - shownStart) return tail;
  return { ...tail, items: [...kept, ...tail.items], start: shownStart, omitted: shownStart };
}

export function prependEarlier(
  shown: SessionTranscript,
  page: SessionTranscript,
): SessionTranscript {
  if (shown.start === undefined || page.start === undefined) return shown;
  const end = page.start + page.items.length;
  if (end !== shown.start) return shown;
  return {
    ...shown,
    items: [...page.items, ...shown.items],
    start: page.start,
    omitted: page.start,
  };
}

type View = {
  transcript?: SessionTranscript;
  live?: SessionLiveSnapshot | undefined;
  pendingInput?: HostSessionPendingInput[] | undefined;
  error?: 'unavailable' | 'load';
};

function withoutDropping(
  shown: HostSessionPendingInput[] | undefined,
  reported: HostSessionPendingInput[],
): HostSessionPendingInput[] {
  const kept = shown ?? [];
  const known = new Set(kept.map((item) => item.requestId));
  return [...kept, ...reported.filter((item) => !known.has(item.requestId))];
}

export function useSessionTranscript(
  client: HostClient,
  slug: string | null,
  id: string,
  online: boolean,
) {
  const [view, setView] = useState<View>(() => {
    const transcript = cachedSessionTranscript(client, slug, id);
    return transcript === undefined ? {} : { transcript };
  });
  const [attempt, setAttempt] = useState(0);
  const [earlierPending, setEarlierPending] = useState(false);
  const reload = useRef<() => void>(undefined);
  const earlier = useRef<() => void>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!online) return;
      const abort = new AbortController();
      const host = sessionReadHost(client, abort.signal);
      let latest: SessionLiveSnapshot | undefined;
      let durable: SessionTranscript | undefined;
      let pending: HostSessionPendingInput[] | undefined;
      let liveObservations = 0;
      let transcriptAdoptions = 0;
      let loading = false;
      let again = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let retry: ReturnType<typeof setTimeout> | undefined;

      function publish() {
        if (durable === undefined) return;
        const live = latest !== undefined && latest.seq <= durable.seq ? latest : undefined;
        setView({ transcript: durable, live, pendingInput: pending });
      }

      function publishPending() {
        if (durable === undefined) return;
        const shown = pending;
        setView((current) =>
          current.transcript === undefined ? current : { ...current, pendingInput: shown },
        );
      }

      function fail(error: unknown) {
        if (abort.signal.aborted) return;
        if (error instanceof MethodRefused) {
          setView({ error: 'unavailable' });
          abort.abort();
        } else if (durable === undefined) {
          setView((current) => (current.transcript === undefined ? { error: 'load' } : current));
        }
      }

      function load() {
        if (abort.signal.aborted) return;
        if (loading) {
          again = true;
          return;
        }
        clearTimeout(timer);
        loading = true;
        const observed = liveObservations;
        void sessionTranscript(host, slug, id, { maxBytes: SESSION_TRANSCRIPT_PAGE_BYTES })
          .then((value) => {
            if (abort.signal.aborted) return;
            durable = withEarlier(withFirstInput(client, slug, id, value), durable);
            if (value.pendingInput !== undefined && observed === liveObservations) {
              pending = value.pendingInput;
              transcriptAdoptions += 1;
            }
            rememberTranscript(client, slug, id, durable);
            publish();
          }, fail)
          .finally(() => {
            loading = false;
            if (abort.signal.aborted) return;
            if (again) {
              again = false;
              load();
            } else {
              timer = setTimeout(load, TRANSCRIPT_REFRESH_MS);
            }
          });
      }

      async function follow(after?: number) {
        if (abort.signal.aborted) return;
        try {
          const adoptedBefore = transcriptAdoptions;
          const next = await sessionLive(host, slug, id, after);
          if (abort.signal.aborted) return;
          const previous = latest;
          latest = next;
          const reported =
            next.pendingInput === undefined
              ? undefined
              : adoptedBefore === transcriptAdoptions
                ? next.pendingInput
                : withoutDropping(pending, next.pendingInput);
          const asked =
            reported !== undefined && pendingInputKey(reported) !== pendingInputKey(pending);
          if (reported !== undefined) {
            pending = reported;
            liveObservations += 1;
          }
          if (durable !== undefined && next.seq > durable.seq) {
            if (asked) publishPending();
            if (previous?.seq !== next.seq) load();
          } else if (asked || previous?.revision !== next.revision) {
            publish();
          }
          void follow(next.revision);
        } catch (error) {
          fail(error);
          if (!abort.signal.aborted) retry = setTimeout(() => void follow(), LIVE_RETRY_MS);
        }
      }

      let fetchingEarlier = false;
      function loadEarlier() {
        const shown = durable;
        if (
          abort.signal.aborted ||
          fetchingEarlier ||
          shown?.start === undefined ||
          shown.start === 0
        )
          return;
        fetchingEarlier = true;
        setEarlierPending(true);
        void sessionTranscript(host, slug, id, {
          before: shown.start,
          maxBytes: SESSION_TRANSCRIPT_PAGE_BYTES,
        })
          .then((page) => {
            if (abort.signal.aborted || durable === undefined) return;
            durable = prependEarlier(durable, page);
            rememberTranscript(client, slug, id, durable);
            publish();
          }, fail)
          .finally(() => {
            fetchingEarlier = false;
            if (!abort.signal.aborted) setEarlierPending(false);
          });
      }

      reload.current = load;
      earlier.current = loadEarlier;
      load();
      void follow();
      return () => {
        abort.abort();
        reload.current = undefined;
        earlier.current = undefined;
        clearTimeout(timer);
        clearTimeout(retry);
      };
    }, [client, slug, id, online, attempt]),
  );

  const refresh = useCallback(() => reload.current?.(), []);
  const loadEarlier = useCallback(() => earlier.current?.(), []);
  const live = view.live?.items;
  const transcript = view.transcript;
  const items = useMemo(() => {
    if (transcript === undefined) return [];
    if (live === undefined || live.length === 0) return transcript.items;
    return mergeLive(
      transcript.items,
      live.map((item) => (item.kind === 'tool' ? { ...item, status: 'running' } : item)),
    );
  }, [transcript, live]);

  return {
    ...view,
    items,
    running:
      transcript?.running === true ||
      transcript?.engine?.state === 'running' ||
      (live?.length ?? 0) > 0,
    refresh,
    canLoadEarlier: transcript?.start !== undefined && transcript.start > 0,
    earlierPending,
    loadEarlier,
    retry: () => {
      setView({});
      setAttempt((value) => value + 1);
    },
  };
}
