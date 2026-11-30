import type { HostClient } from '@botharness/host-client/client';
import {
  SKILL_CATALOG_CHANGED_EVENT,
  type SkillCatalogChange,
} from '../../../core/src/skills/events.js';
import { parseSkillCatalogChange } from './bridge.js';
import type { PurgedPlacement } from '../../../core/src/purge/contracts.js';
import { parseContentRedactions } from './content-redactions.js';
import {
  RESOURCE_CHANGED_EVENT,
  parseResourceChange,
  type LiveResource,
  type ResourceChange,
} from '../../../core/src/channels/resource-events.js';
import { visibleInterval } from './visible-interval.js';
import { reportFailure } from './diagnostic-log.js';

const skillListeners = new Map<() => void, string>();
const skillsChanged = (change?: SkillCatalogChange): void => {
  for (const [listener, channelId] of [...skillListeners])
    if (change === undefined || change.channelIds.includes(channelId)) listener();
};

const listeners = new Set<() => void>();
const attentionListeners = new Map<() => void, (healthy: boolean) => void>();
let rosterHealthy = false;
const resourceListeners = new Map<(change?: ResourceChange) => void, (healthy: boolean) => void>();
const rosterListeners = (): number =>
  listeners.size + attentionListeners.size + skillListeners.size + resourceListeners.size;
const attentionHealth = (healthy: boolean): void => {
  rosterHealthy = healthy;
  for (const health of attentionListeners.values()) health(healthy);
  for (const health of resourceListeners.values()) health(healthy);
};
const attentionChanged = (): void => {
  for (const changed of attentionListeners.keys()) changed();
};
const resourcesChanged = (change?: ResourceChange): void => {
  for (const changed of [...resourceListeners.keys()]) changed(change);
};
const purgeListeners = new Set<(placements: PurgedPlacement[]) => void>();
const latestListeners = new Set<(value: unknown) => void>();
const redactions = new Map<string, PurgedPlacement>();
export type LiveSource = Pick<EventTarget, 'addEventListener'> & {
  readonly readyState: number;
  close(): void;
};
export interface TypedLive {
  roster(handlers: {
    baseline(placements: PurgedPlacement[]): void;
    changed(): void;
    attention?(): void;
    skills?(change: unknown): void;
    resource?(change: unknown): void;
    latest(value: unknown): void;
    purged(placements: PurgedPlacement[]): void;
    interrupted(): void;
  }): () => void;
  activity(handlers: { snapshot(data: string): void; interrupted(): void }): () => void;
}
let startupPending = false;
export function deferLiveFallback(): (open?: boolean) => void {
  startupPending = true;
  return (open = true) => {
    startupPending = false;
    if (open && (rosterListeners() || consumers.size)) ensureSource();
  };
}

let typed: TypedLive | undefined;
let stopRoster: (() => void) | undefined;
let stopActivity: (() => void) | undefined;
let rosterFallback = false;
let activityFallback = false;
let source: LiveSource | undefined;
let sourceUrl: string | undefined;
let activityBaseline: string | undefined;
const consumers = new Set<SharedSource>();
let channelConsumer: SharedSource | undefined;
export type ActivityEventSource = Pick<EventTarget, 'addEventListener'> & {
  readonly readyState: number;
  close(): void;
};
export type ChannelEventSource = ActivityEventSource & {
  onerror: ((event: Event) => void) | null;
};

function publishActivity(type: string, data?: string, errorState?: number): void {
  for (const consumer of [...consumers])
    if (consumer.channelUrl === undefined) consumer.publish(type, data, errorState);
}

function recordPurged(placements: PurgedPlacement[]): void {
  for (const placement of placements)
    redactions.set(JSON.stringify([placement.channelId, placement.messageId]), placement);
  for (let offset = 0; offset < placements.length; offset += 100)
    for (const callback of [...purgeListeners]) callback(placements.slice(offset, offset + 100));
}

function publishLatest(value: unknown): void {
  for (const callback of [...latestListeners]) callback(value);
}

function followWithFallback(
  start: (ready: () => void) => () => void,
  change: (open: boolean) => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
    timer = undefined;
    change(true);
  }, 10_000);
  const ready = () => {
    clearTimeout(timer);
    timer = undefined;
    change(false);
  };
  const stop = start(ready);
  return () => {
    clearTimeout(timer);
    stop();
  };
}

function syncTyped(): void {
  const current = typed;
  if (current === undefined) return;
  if (rosterListeners() && stopRoster === undefined)
    stopRoster = followWithFallback(
      (ready) =>
        current.roster({
          baseline(placements) {
            ready();
            redactions.clear();
            recordPurged(placements);
            notify();
            skillsChanged();
            attentionHealth(true);
            attentionChanged();
            resourcesChanged();
          },
          changed: () => {
            notify();
            attentionChanged();
          },
          attention: attentionChanged,
          resource: (value) => {
            const change = parseResourceChange(value);
            if (change !== undefined) resourcesChanged(change);
          },
          skills: (value) => {
            const change = parseSkillCatalogChange(value);
            if (change !== undefined) skillsChanged(change);
          },
          latest: publishLatest,
          purged: recordPurged,
          interrupted: () => {
            attentionHealth(false);
            if (rosterFallback) return;
            rosterFallback = true;
            ensureSource();
          },
        }),
      (open) => {
        if (rosterFallback === open) return;
        rosterFallback = open;
        ensureSource();
      },
    );
  else if (!rosterListeners() && stopRoster !== undefined) {
    stopRoster();
    stopRoster = undefined;
    rosterFallback = false;
    rosterHealthy = false;
    redactions.clear();
  }
  const wanted = [...consumers].some((consumer) => consumer.channelUrl === undefined);
  if (wanted && stopActivity === undefined)
    stopActivity = followWithFallback(
      (ready) =>
        current.activity({
          snapshot(data) {
            ready();
            activityBaseline = data;
            publishActivity('activity/snapshot', data);
          },
          interrupted() {
            activityBaseline = undefined;
            publishActivity('error', undefined, 0);
            if (activityFallback) return;
            activityFallback = true;
            ensureSource();
          },
        }),
      (open) => {
        if (activityFallback === open) return;
        activityFallback = open;
        ensureSource();
      },
    );
  else if (!wanted && stopActivity !== undefined) {
    stopActivity();
    stopActivity = undefined;
    activityFallback = false;
    activityBaseline = undefined;
  }
}

function releaseUnusedSource(): void {
  syncTyped();
  if (typed === undefined ? rosterListeners() || consumers.size : channelConsumer !== undefined)
    return;
  source?.close();
  source = undefined;
  sourceUrl = undefined;
  if (typed !== undefined) return;
  activityBaseline = undefined;
  rosterHealthy = false;
  redactions.clear();
}

class SharedSource extends EventTarget implements ActivityEventSource {
  private closed = false;
  private errorState: number | undefined;
  onerror: ((event: Event) => void) | null = null;
  constructor(readonly channelUrl?: string) {
    super();
  }
  get readyState(): number {
    if (this.closed) return 2;
    if (this.errorState !== undefined) return this.errorState;
    if (typed !== undefined && this.channelUrl === undefined)
      return activityBaseline === undefined ? 0 : 1;
    return source?.readyState ?? 2;
  }
  publish(type: string, data?: string, errorState?: number): void {
    if (this.closed) return;
    this.errorState = errorState;
    try {
      const event = data === undefined ? new Event(type) : new MessageEvent(type, { data });
      this.dispatchEvent(event);
      if (type === 'error') this.onerror?.(event);
    } finally {
      this.errorState = undefined;
    }
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    consumers.delete(this);
    if (channelConsumer === this) channelConsumer = undefined;
    releaseUnusedSource();
    if (rosterListeners() || consumers.size) {
      try {
        ensureSource();
      } catch {
        reportFailure('live-transport-replacement-refused', 'live transport replacement refused');
      }
    }
  }
}

function ensureSource(): void {
  if (typed !== undefined) {
    syncTyped();
    if (channelConsumer === undefined && !rosterFallback && !activityFallback) {
      releaseUnusedSource();
      return;
    }
  }
  if (startupPending || typeof EventSource === 'undefined') return;
  const roster = typed === undefined || rosterFallback;
  const activity = typed === undefined || activityFallback;
  const shared = (roster || activity ? '&roster=1' : '') + (activity ? '&activity=1' : '');
  const url =
    channelConsumer?.channelUrl === undefined
      ? './api/botharness/stream?scope=' +
        (roster ? 'roster' : 'activity') +
        (roster && activity ? '&activity=1' : '')
      : channelConsumer.channelUrl + shared;
  if (source && sourceUrl === url) return;
  const next: LiveSource = new EventSource(url);
  source?.close();
  source = undefined;
  sourceUrl = undefined;
  if (activity) activityBaseline = undefined;
  source = next;
  sourceUrl = url;
  if (roster) attentionHealth(false);
  next.addEventListener('roster/changed', () => {
    if (source === next && roster) notify();
  });
  next.addEventListener(SKILL_CATALOG_CHANGED_EVENT, (event) => {
    if (source !== next || !roster || !(event instanceof MessageEvent)) return;
    const change = parseSkillCatalogChange(event.data);
    if (change !== undefined) skillsChanged(change);
  });
  next.addEventListener('open', () => {
    if (source === next && roster) {
      notify();
      skillsChanged();
      attentionHealth(true);
      attentionChanged();
      resourcesChanged();
    }
  });
  next.addEventListener(RESOURCE_CHANGED_EVENT, (event) => {
    if (source !== next || !roster || !(event instanceof MessageEvent)) return;
    const change = parseResourceChange(event.data);
    if (change !== undefined) resourcesChanged(change);
  });
  next.addEventListener('human-attention/changed', () => {
    if (source === next && roster) attentionChanged();
  });
  next.addEventListener('roster/latest', (event) => {
    if (
      source !== next ||
      !roster ||
      !(event instanceof MessageEvent) ||
      typeof event.data !== 'string'
    )
      return;
    try {
      publishLatest(JSON.parse(event.data));
    } catch {}
  });
  next.addEventListener('content/purged', (event) => {
    if (source !== next || !roster) return;
    const placements = parseContentRedactions(event);
    for (const placement of placements)
      redactions.set(JSON.stringify([placement.channelId, placement.messageId]), placement);
    for (const callback of [...purgeListeners]) callback(placements);
  });
  next.addEventListener('activity/snapshot', (event) => {
    if (
      source !== next ||
      !activity ||
      !(event instanceof MessageEvent) ||
      typeof event.data !== 'string'
    )
      return;
    activityBaseline = event.data;
    for (const consumer of [...consumers])
      if (consumer.channelUrl === undefined) consumer.publish('activity/snapshot', event.data);
  });
  for (const type of [
    'channel/message',
    'channel/admission',
    'channel/human-read',
    'channel/reaction',
    'channel/voice',
    'channel/attachments',
    'channel/draft-baseline',
    'channel/draft',
    'channel/draft-settled',
    'channel/draft-abandoned',
  ]) {
    next.addEventListener(type, (event) => {
      if (source !== next || !(event instanceof MessageEvent) || typeof event.data !== 'string')
        return;
      channelConsumer?.publish(type, event.data);
    });
  }
  next.addEventListener('error', () => {
    if (source !== next) return;
    if (roster) attentionHealth(false);
    if (activity) activityBaseline = undefined;
    if (next.readyState === 2) {
      source = undefined;
      sourceUrl = undefined;
    }
    for (const consumer of [...consumers])
      if (activity || consumer.channelUrl !== undefined)
        consumer.publish('error', undefined, next.readyState);
  });
  queueMicrotask(() => {
    if (source !== next || !activity || activityBaseline !== undefined) return;
    for (const consumer of [...consumers])
      if (consumer.channelUrl === undefined) consumer.publish('error', undefined, 0);
  });
}

export function installTypedLive(next: TypedLive): () => void {
  const swap = (value: TypedLive | undefined): void => {
    stopRoster?.();
    stopRoster = undefined;
    stopActivity?.();
    stopActivity = undefined;
    rosterFallback = false;
    activityFallback = false;
    typed = value;
    attentionHealth(false);
    activityBaseline = undefined;
    sourceUrl = undefined;
    if (rosterListeners() || consumers.size) ensureSource();
    else releaseUnusedSource();
    for (const consumer of [...consumers]) consumer.publish('error', undefined, 0);
  };
  swap(next);
  return () => {
    if (typed === next) swap(undefined);
  };
}

export function openSharedChannel(url: string): ChannelEventSource {
  if (channelConsumer !== undefined) throw new Error('A document already owns a live Channel');
  const query = new URL(url, 'http://localhost').searchParams;
  const consumer = new SharedSource('./api/botharness/stream?' + query.toString());
  consumers.add(consumer);
  channelConsumer = consumer;
  try {
    ensureSource();
  } catch (error) {
    consumers.delete(consumer);
    channelConsumer = undefined;
    releaseUnusedSource();
    throw error;
  }
  return consumer;
}

export function openRosterActivity(): ActivityEventSource | undefined {
  if (typed === undefined && typeof EventSource === 'undefined') return undefined;
  const consumer = new SharedSource();
  consumers.add(consumer);
  try {
    ensureSource();
  } catch (error) {
    consumers.delete(consumer);
    releaseUnusedSource();
    throw error;
  }
  queueMicrotask(() => {
    if (typed !== undefined) {
      if (activityBaseline !== undefined) consumer.publish('activity/snapshot', activityBaseline);
    } else if (source?.readyState !== 1) consumer.publish('error');
    else if (activityBaseline !== undefined)
      consumer.publish('activity/snapshot', activityBaseline);
  });
  return consumer;
}
const notify = () => {
  for (const listener of [...listeners]) listener();
};
export function subscribeMessagingDefaults(
  listener: () => void,
  onPurge?: (placements: PurgedPlacement[]) => void,
  onLatest?: (value: unknown) => void,
): () => void {
  listeners.add(listener);
  if (onLatest) latestListeners.add(onLatest);
  if (onPurge) {
    purgeListeners.add(onPurge);
    queueMicrotask(() => {
      if (!purgeListeners.has(onPurge)) return;
      const values = [...redactions.values()];
      for (let offset = 0; offset < values.length; offset += 100)
        onPurge(values.slice(offset, offset + 100));
    });
  }
  ensureSource();
  return () => {
    listeners.delete(listener);
    if (onPurge) purgeListeners.delete(onPurge);
    if (onLatest) latestListeners.delete(onLatest);
    releaseUnusedSource();
  };
}

export function subscribeHumanAttention(
  changed: () => void,
  health: (healthy: boolean) => void,
): () => void {
  attentionListeners.set(changed, health);
  health(rosterHealthy);
  try {
    ensureSource();
  } catch {
    health(false);
  }
  return () => {
    attentionListeners.delete(changed);
    releaseUnusedSource();
  };
}

export function observeHumanAttention(refresh: () => void): () => void {
  let disposed = false;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let recovery: ReturnType<typeof setInterval> | undefined;
  let lastHealth: boolean | undefined;
  const invalidate = (): void => {
    if (disposed || pending !== undefined) return;
    pending = setTimeout(() => {
      pending = undefined;
      if (!disposed) refresh();
    }, 25);
  };
  const stop = subscribeHumanAttention(invalidate, (healthy) => {
    if (lastHealth === healthy) return;
    lastHealth = healthy;
    clearInterval(recovery);
    recovery = healthy ? undefined : setInterval(invalidate, 10_000);
  });
  return () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(pending);
    clearInterval(recovery);
    stop();
  };
}

type ResourceSelector = LiveResource | ((change: ResourceChange) => boolean);

export function observeResource(
  resource: ResourceSelector,
  refresh: () => void | Promise<void>,
  recoveryMs = 10_000,
  safetyMs = 60_000,
  readOnMount = false,
  host?: HostClient,
  subscribeInvalidation?: (invalidate: () => void) => () => void,
): () => void {
  let disposed = false;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let reading = false;
  let refreshAgain = false;
  let stopFallback: (() => void) | undefined;
  let lastHealth: boolean | undefined;
  const read = async (): Promise<void> => {
    pending = undefined;
    if (disposed) return;
    reading = true;
    try {
      await refresh();
    } catch {
      reportFailure('live-resource-refresh-failed', 'live resource refresh failed');
    } finally {
      reading = false;
      if (refreshAgain) {
        refreshAgain = false;
        invalidate();
      }
    }
  };
  const invalidate = (): void => {
    if (disposed || pending !== undefined) return;
    if (reading) {
      refreshAgain = true;
      return;
    }
    pending = setTimeout(() => void read(), 25);
  };
  const changed = (change?: ResourceChange): void => {
    if (
      change === undefined ||
      (typeof resource === 'string' ? change.resource === resource : resource(change))
    )
      invalidate();
  };
  const health = (healthy: boolean): void => {
    if (lastHealth === healthy) return;
    lastHealth = healthy;
    stopFallback?.();
    stopFallback = visibleInterval(invalidate, healthy ? safetyMs : recoveryMs);
  };
  let stopSource: () => void;
  if (host) {
    const connectionHealth = () =>
      health(host.onResource !== undefined && host.getSnapshot().connection.status === 'connected');
    const offHealth = host.onResource === undefined ? undefined : host.subscribe(connectionHealth);
    const offResource = host.onResource?.((name, value) => {
      if (name === undefined) changed();
      else {
        const change = parseResourceChange(value ?? { resource: name, revision: 0 });
        if (change !== undefined) changed(change);
      }
    });
    connectionHealth();
    stopSource = () => {
      offResource?.();
      offHealth?.();
    };
  } else {
    resourceListeners.set(changed, health);
    health(rosterHealthy);
    try {
      ensureSource();
    } catch {
      health(false);
    }
    stopSource = () => {
      resourceListeners.delete(changed);
      releaseUnusedSource();
    };
  }
  const stopInvalidation = subscribeInvalidation?.(invalidate);
  if (readOnMount) {
    clearTimeout(pending);
    void read();
  }
  return () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(pending);
    stopFallback?.();
    stopInvalidation?.();
    stopSource();
  };
}

export function observeHostResource(
  resource: ResourceSelector,
  refresh: () => void | Promise<void>,
  host?: HostClient,
  subscribeInvalidation?: (invalidate: () => void) => () => void,
): () => void {
  return observeResource(
    resource,
    refresh,
    undefined,
    undefined,
    true,
    host,
    subscribeInvalidation,
  );
}

export function subscribeSkillCatalog(channelId: string, listener: () => void): () => void {
  skillListeners.set(listener, channelId);
  try {
    ensureSource();
  } catch (error) {
    skillListeners.delete(listener);
    releaseUnusedSource();
    throw error;
  }
  return () => {
    skillListeners.delete(listener);
    releaseUnusedSource();
  };
}
