import type { ChannelMessage } from './store.js';

export type DmActionKind = 'posts' | 'memory';

export const DM_ACTION_KINDS: readonly DmActionKind[] = ['posts', 'memory'];

const STORAGE_KEY = 'botharness.dm-actions.hidden.v1';

export function dmActionKind(message: ChannelMessage): DmActionKind | undefined {
  if (message.botChannelPost !== undefined) return 'posts';
  if (message.memoryCommit !== undefined && message.noticeOrigin !== undefined) return 'memory';
  return undefined;
}

export function visibleDmMessages(
  messages: readonly ChannelMessage[],
  hidden: readonly DmActionKind[],
): readonly ChannelMessage[] {
  if (hidden.length === 0) return messages;
  return messages.filter((message) => {
    const kind = dmActionKind(message);
    return kind === undefined || !hidden.includes(kind);
  });
}

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

function readAll(requireStorage = false): Record<string, DmActionKind[]> {
  try {
    const target = storage();
    if (requireStorage && !target) throw new Error('Client storage unavailable');
    const parsed: unknown = JSON.parse(target?.getItem(STORAGE_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([slug, kinds]) =>
        Array.isArray(kinds)
          ? [[slug, DM_ACTION_KINDS.filter((kind) => kinds.includes(kind))]]
          : [],
      ),
    );
  } catch (error) {
    if (requireStorage) throw error;
    return {};
  }
}

const listeners = new Set<() => void>();
const snapshots = new Map<string, readonly DmActionKind[]>();
const NONE: readonly DmActionKind[] = [];

export function subscribeHiddenDmActions(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function hiddenDmActionsSnapshot(botSlug: string | undefined): readonly DmActionKind[] {
  if (botSlug === undefined) return NONE;
  const cached = snapshots.get(botSlug);
  if (cached !== undefined) return cached;
  const all = readAll();
  const loaded = Object.hasOwn(all, botSlug) ? (all[botSlug] ?? NONE) : NONE;
  snapshots.set(botSlug, loaded);
  return loaded;
}

export function readHiddenDmActions(): Record<string, DmActionKind[]> {
  return readAll(true);
}

export function setDmActionVisible(botSlug: string, kind: DmActionKind, visible: boolean): void {
  changeHiddenDmAction(botSlug, kind, !visible, true);
}

export function toggleHiddenDmAction(botSlug: string, kind: DmActionKind): void {
  changeHiddenDmAction(botSlug, kind, !hiddenDmActionsSnapshot(botSlug).includes(kind), false);
}

function changeHiddenDmAction(
  botSlug: string,
  kind: DmActionKind,
  hide: boolean,
  requireStorage: boolean,
): void {
  const all = readAll(requireStorage);
  const current = requireStorage
    ? Object.hasOwn(all, botSlug)
      ? (all[botSlug] ?? NONE)
      : NONE
    : hiddenDmActionsSnapshot(botSlug);
  if (current.includes(kind) === hide) return;
  const hidden = current.includes(kind)
    ? current.filter((entry) => entry !== kind)
    : [...current, kind];
  if (hidden.length === 0) delete all[botSlug];
  const next = hidden.length === 0 ? all : { ...all, [botSlug]: hidden };
  try {
    const target = storage();
    if (requireStorage && !target) throw new Error('Client storage unavailable');
    target?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch (error) {
    if (requireStorage) throw error;
  }
  snapshots.set(botSlug, hidden);
  for (const listener of listeners) listener();
}

export type DmMemoryDisplay = 'compact' | 'detailed';
export const DM_MEMORY_DISPLAYS: readonly DmMemoryDisplay[] = ['compact', 'detailed'];
const MEMORY_DISPLAY_STORAGE_KEY = 'botharness.dm-actions.memory-display.v1';
const memoryDisplays = new Map<string, DmMemoryDisplay>();

function readMemoryDisplays(): Record<string, DmMemoryDisplay> {
  try {
    const parsed: unknown = JSON.parse(storage()?.getItem(MEMORY_DISPLAY_STORAGE_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, value]) => value === 'compact' || value === 'detailed'),
    );
  } catch {
    return {};
  }
}

export function dmMemoryDisplaySnapshot(botSlug: string | undefined): DmMemoryDisplay {
  if (botSlug === undefined) return 'detailed';
  const cached = memoryDisplays.get(botSlug);
  if (cached !== undefined) return cached;
  const display = readMemoryDisplays()[botSlug] ?? 'detailed';
  memoryDisplays.set(botSlug, display);
  return display;
}

export function setDmMemoryDisplay(botSlug: string, display: DmMemoryDisplay): void {
  const all = readMemoryDisplays();
  all[botSlug] = display;
  try {
    storage()?.setItem(MEMORY_DISPLAY_STORAGE_KEY, JSON.stringify(all));
  } catch {}
  memoryDisplays.set(botSlug, display);
  for (const listener of listeners) listener();
}
