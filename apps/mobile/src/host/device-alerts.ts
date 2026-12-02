import {
  NATIVE_SESSION_ATTENTION_KIND,
  type HumanAttentionItem,
} from '@botharness/host-protocol/wire';
import type { PushKind, PushPreferences } from '@botharness/host-client/push';
import { requestRef, type QuickApproval, type RequestRef } from '@botharness/host-client/requests';
import { isDmChannel } from './attention-focus';
import { APPROVAL_ONCE_CATEGORY } from './push-actions';
import { createQuickApprovals } from './quick-approvals';

const kinds: Record<string, PushKind> = {
  'tool-approval': 'approval',
  'workspace-grant-request': 'approval',
  'auto-rejection': 'approval',
  'group-join-request': 'approval',
  'user-question': 'question',
  'assignment-waiting-human': 'question',
  'assignment-blocked': 'question',
  'private-input': 'private-input',
  'channel-reply': 'reply',
  'channel-mention': 'reply',
};

function pushKind(item: HumanAttentionItem): PushKind | undefined {
  if (item.kind !== NATIVE_SESSION_ATTENTION_KIND) return kinds[item.kind];
  return item.nativeSession === undefined
    ? undefined
    : item.nativeSession.input === 'question'
      ? 'question'
      : 'approval';
}

export interface LocalApprovalAlert {
  title: string;
  body: string;
  categoryId?: typeof APPROVAL_ONCE_CATEGORY;
  members?: string[];
  data: {
    v: 1;
    hostId: string;
    itemId: string;
    kind: string;
    botSlug: string;
    channelId: string;
    messageId: string;
    sender: string;
    text: string;
    sessionId?: string;
    input?: 'approval' | 'question';
  };
}

export interface AlertSnapshot {
  hostId: string;
  recovery?: {
    session: string;
    batch: string;
    ready: boolean;
    enabled?: boolean | undefined;
    hostName: string;
    language: string;
  };
  items?: { itemId: string; kind: string }[];
  pending: string[];
  alerts: LocalApprovalAlert[];
  foreground?: boolean;
  inApp?: boolean;
  silent?: string[];
  preferences?: PushPreferences;
  quietChannelIds?: readonly string[];
}

function clip(text: string): string {
  const flat = text.replace(/\s+/gu, ' ').trim();
  return flat.length <= 140
    ? flat
    : `${flat
        .slice(0, 139)
        .replace(/\p{Cs}$/u, '')
        .trimEnd()}…`;
}

export interface DeviceAlertPort {
  recoverySession?: string | undefined;
  reconcile(snapshot: AlertSnapshot): Promise<void>;
  forget(hostId: string): Promise<void>;
  syncHosts?(
    hosts: string[],
    approvalsEnabled: boolean,
    hostPreferences: Record<string, boolean>,
    kinds?: PushPreferences,
  ): Promise<void>;
}

export interface DeviceAlertInput {
  hostId: string;
  hostName?: string;
  language?: string;
  connected: boolean;
  items: readonly HumanAttentionItem[] | undefined;
  foreground: boolean;
  approvalsEnabled: boolean;
  policyReady?: boolean;
  botName(slug: string): string | undefined;
  approvalText: string;
  approvalAppsText?(apps: string): string;
  approvalAsk?(summary: string): string | undefined;
  readApproval?(ref: RequestRef, signal: AbortSignal): Promise<QuickApproval>;
  untitledSession?: string;
  preferences?: PushPreferences;
  quietChannelIds?: readonly string[];
  focusedChannelIds?: readonly string[] | undefined;
  inAppOnly?: boolean;
  text?: Record<PushKind, string>;
}

interface DeviceAlertSource {
  ready: Promise<void>;
  read(): { hosts: DeviceAlertInput[]; approvalsEnabled: boolean; preferences?: PushPreferences };
  failed(): void;
}

export function createDeviceAlerts(port: DeviceAlertPort, source?: DeviceAlertSource) {
  const removed = new Set<string>();
  const applied = new Map<string, string>();
  const hostEnabled = new Map<string, boolean>();
  const baselined = new Set<string>();
  const recovering = new Map<string, string>();
  const live = new Set<string>();
  const alerted = new Map<string, Set<string>>();
  let invalidations = 0;
  const quickApprovals = createQuickApprovals(() => owner.refresh());
  let batchSequence = 0;
  const nextBatch = () => `${port.recoverySession ?? 'legacy'}:${++batchSequence}`;
  let policyApplied: string | undefined;
  let pending = false;
  let refreshing = false;
  let mutation: Promise<void> = Promise.resolve();
  const serialize = (work: () => Promise<void>) => {
    const next = mutation.then(work);
    mutation = next.catch(() => {});
    return next;
  };
  const owner = {
    refresh(): void {
      if (!source) return;
      pending = true;
      if (refreshing) return;
      refreshing = true;
      void (async () => {
        try {
          await source.ready;
          while (pending) {
            pending = false;
            const snapshot = source.read();
            const hosts = snapshot.hosts.filter((host) => !removed.has(host.hostId));
            await owner.syncHosts(
              hosts.map((host) => host.hostId),
              snapshot.approvalsEnabled,
              snapshot.preferences,
            );
            const batch = nextBatch();
            for (const host of hosts) {
              const ready =
                host.connected && host.items !== undefined && hostEnabled.has(host.hostId);
              if (!ready && !recovering.has(host.hostId)) recovering.set(host.hostId, batch);
            }
            for (const host of hosts) {
              await owner.update(
                {
                  ...host,
                  approvalsEnabled: host.approvalsEnabled && hostEnabled.get(host.hostId) === true,
                  policyReady: hostEnabled.has(host.hostId),
                },
                recovering.get(host.hostId) ?? batch,
              );
              if (host.connected && host.items !== undefined && hostEnabled.has(host.hostId))
                recovering.delete(host.hostId);
            }
          }
        } finally {
          refreshing = false;
        }
      })().catch(() => source.failed());
    },
    paired(hostId: string): void {
      removed.delete(hostId);
      applied.delete(hostId);
    },
    includes(hostId: string): boolean {
      return !removed.has(hostId);
    },
    setHostEnabled(hostId: string, enabled: boolean): void {
      hostEnabled.set(hostId, enabled);
    },
    hostEnabled(hostId: string): boolean {
      return hostEnabled.get(hostId) === true;
    },
    syncHosts(hosts: string[], approvalsEnabled: boolean, kinds?: PushPreferences): Promise<void> {
      return serialize(async () => {
        const paired = hosts.filter((id) => !removed.has(id));
        const preferences = Object.fromEntries(
          paired.flatMap((id) => {
            const enabled = hostEnabled.get(id);
            return enabled === undefined ? [] : [[id, enabled]];
          }),
        );
        const key = JSON.stringify([paired, approvalsEnabled, preferences, kinds]);
        if (key === policyApplied) return;
        await port.syncHosts?.(paired, approvalsEnabled, preferences, kinds);
        policyApplied = key;
      });
    },
    invalidate(): void {
      applied.clear();
      live.clear();
      invalidations++;
    },
    async update(input: DeviceAlertInput, batch = nextBatch()): Promise<void> {
      const ready = input.connected && input.items !== undefined && input.policyReady !== false;
      if (!ready && port.recoverySession === undefined) return;
      const pending = (ready ? input.items! : []).filter((item) => pushKind(item) !== undefined);
      const extended = input.preferences !== undefined;
      const silent: string[] = [];
      const ids = new Set(pending.map((item) => item.id));
      if (ready) quickApprovals.keep(input.hostId, ids);
      const started = invalidations;
      const snapshot: AlertSnapshot = {
        hostId: input.hostId,
        ...(port.recoverySession === undefined
          ? {}
          : {
              items: pending.map((item) => ({ itemId: item.id, kind: item.kind })),
              recovery: {
                session: port.recoverySession,
                batch,
                ready,
                enabled: input.policyReady === false ? undefined : input.approvalsEnabled,
                hostName: input.hostName ?? input.hostId,
                language: input.language ?? 'en',
              },
            }),
        pending: pending.map((item) => item.id),
        ...(extended
          ? {
              foreground: input.foreground,
              ...(input.inAppOnly ? { inApp: true } : {}),
              preferences: input.preferences,
              quietChannelIds: input.quietChannelIds ?? [],
              silent,
            }
          : {}),
        alerts: pending.flatMap((item): LocalApprovalAlert[] => {
          const kind = pushKind(item)!;
          const native = item.nativeSession;
          if (!input.approvalsEnabled || (!extended && input.foreground)) return [];
          if (input.inAppOnly && !input.foreground) return [];
          if (input.preferences?.[kind] === false) return [];
          if (kind === 'reply' && item.channelId && input.quietChannelIds?.includes(item.channelId))
            return [];
          if (
            kind === 'reply' &&
            ((port.recoverySession === undefined && !baselined.has(input.hostId)) ||
              (item.channelId !== undefined && input.focusedChannelIds?.includes(item.channelId)))
          ) {
            silent.push(item.id);
            return [];
          }
          if (!extended && (!item.channelId || !item.messageId)) return [];
          if (native !== undefined) {
            const title = native.sessionTitle ?? input.untitledSession ?? '';
            const body = input.text?.[kind] ?? input.approvalText;
            return [
              {
                title,
                body,
                data: {
                  v: 1,
                  hostId: input.hostId,
                  itemId: item.id,
                  kind: item.kind,
                  botSlug: '',
                  channelId: '',
                  messageId: '',
                  sender: title,
                  text: body,
                  sessionId: native.sessionId,
                  input: native.input,
                },
              },
            ];
          }
          const sender = input.botName(item.botSlug) ?? item.botSlug;
          const ref = item.kind === 'tool-approval' ? requestRef(item) : undefined;
          const { readApproval } = input;
          const holds =
            ref !== undefined &&
            readApproval !== undefined &&
            live.has(input.hostId) &&
            !input.foreground &&
            alerted.get(input.hostId)?.has(item.id) !== true;
          const known =
            ref === undefined
              ? undefined
              : quickApprovals.get(
                  input.hostId,
                  item.id,
                  holds ? (signal) => readApproval(ref, signal) : undefined,
                );
          if (known === 'reading' && holds) return [];
          const quick = known === 'reading' ? undefined : known;
          const apps = quick?.connectorApps?.join(', ') ?? '';
          const body =
            kind === 'private-input'
              ? (input.text?.[kind] ?? '')
              : kind === 'reply'
                ? clip(item.summary)
                : apps !== '' && input.approvalAppsText !== undefined
                  ? clip(input.approvalAppsText(apps))
                  : ((item.kind === 'tool-approval'
                      ? input.approvalAsk?.(item.summary)
                      : undefined) ??
                    input.text?.[kind] ??
                    input.approvalText);
          return [
            {
              title:
                item.channelName && !isDmChannel(item.channelId) ? `#${item.channelName}` : sender,
              body,
              ...(quick?.allowed === true ? { categoryId: APPROVAL_ONCE_CATEGORY } : {}),
              data: {
                v: 1,
                hostId: input.hostId,
                itemId: item.id,
                kind: item.kind,
                botSlug: item.botSlug,
                channelId: item.channelId ?? '',
                messageId: item.messageId ?? '',
                sender,
                text: body,
              },
            },
          ];
        }),
      };
      await serialize(async () => {
        if (removed.has(input.hostId)) return;
        if (!ready) live.delete(input.hostId);
        const key = JSON.stringify({
          ...snapshot,
          ...(snapshot.recovery ? { recovery: { ...snapshot.recovery, batch: undefined } } : {}),
        });
        if (applied.get(input.hostId) === key) return;
        await port.reconcile(snapshot);
        baselined.add(input.hostId);
        applied.set(input.hostId, key);
        if (!ready) return;
        const before = [...(alerted.get(input.hostId) ?? [])].filter((id) => ids.has(id));
        const sent = snapshot.alerts.map((alert) => alert.data.itemId);
        alerted.set(input.hostId, new Set([...before, ...sent]));
        if (!input.approvalsEnabled) live.delete(input.hostId);
        else if (started === invalidations) live.add(input.hostId);
      });
    },
    forget(hostId: string): Promise<void> {
      removed.add(hostId);
      applied.delete(hostId);
      hostEnabled.delete(hostId);
      baselined.delete(hostId);
      recovering.delete(hostId);
      live.delete(hostId);
      alerted.delete(hostId);
      quickApprovals.forget(hostId);
      policyApplied = undefined;
      return serialize(() => port.forget(hostId));
    },
  };
  return owner;
}
