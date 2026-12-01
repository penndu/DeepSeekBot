import { useCallback, useSyncExternalStore } from 'react';

import { readBotAccessRoles } from '@botharness/host-client/team-roles';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { loadTeamMode } from '../team-bridge.js';
import { refusalCode } from './external-role-model.js';
import { botContactsAccess, type BotContactsAccess } from './bot-contacts-model.js';
import { followRosterRead } from './roster-read.js';

export interface BotContactsSubject {
  readonly name: string;
  readonly access: BotContactsAccess;
  readonly botPage: boolean;
}

export type BotContactsSubjectState = BotContactsSubject | 'denied' | 'failed' | undefined;

interface Entry {
  state: BotContactsSubjectState;
  readonly listeners: Set<() => void>;
  stop: (() => void) | undefined;
}

const DENIALS: ReadonlySet<string | undefined> = new Set([
  'bot-not-found',
  'permission-required',
  'member-suspended',
]);

const entries = new WeakMap<BridgeCall, Map<string, Entry>>();

function entryFor(call: BridgeCall, slug: string): Entry {
  let bySlug = entries.get(call);
  if (bySlug === undefined) {
    bySlug = new Map();
    entries.set(call, bySlug);
  }
  let entry = bySlug.get(slug);
  if (entry === undefined) {
    entry = { state: undefined, listeners: new Set(), stop: undefined };
    bySlug.set(slug, entry);
  }
  return entry;
}

async function readSubject(
  call: BridgeCall,
  slug: string,
  signal: AbortSignal,
): Promise<BotContactsSubject | 'denied'> {
  const [view, bot] = await Promise.all([
    loadTeamMode(call, signal),
    readBotAccessRoles(bridgeHost(call, signal), slug),
  ]);
  const access = botContactsAccess(view, bot.ownerHumanId);
  return access.manage ? { name: bot.displayName, access, botPage: view.enabled } : 'denied';
}

function publish(entry: Entry, state: BotContactsSubjectState): void {
  entry.state = state;
  for (const listener of [...entry.listeners]) listener();
}

function subscribe(call: BridgeCall, slug: string, listener: () => void): () => void {
  const entry = entryFor(call, slug);
  entry.listeners.add(listener);
  entry.stop ??= followRosterRead(call, (signal) => {
    readSubject(call, slug, signal).then(
      (next) => {
        if (!signal.aborted) publish(entry, next);
      },
      (error: unknown) => {
        if (signal.aborted) return;
        if (DENIALS.has(refusalCode(error))) publish(entry, 'denied');
        else if (entry.state === undefined) publish(entry, 'failed');
      },
    );
  });
  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size > 0) return;
    entry.stop?.();
    entry.stop = undefined;
    entry.state = undefined;
  };
}

export function useBotContactsSubject(call: BridgeCall, slug: string): BotContactsSubjectState {
  const follow = useCallback(
    (listener: () => void) => subscribe(call, slug, listener),
    [call, slug],
  );
  const read = useCallback(() => entryFor(call, slug).state, [call, slug]);
  return useSyncExternalStore(follow, read, read);
}
