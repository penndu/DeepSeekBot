import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store';

import {
  BOT_MODE_ICON_FIELD,
  BOT_MODE_ASSIGNMENT_LIMIT_FIELD,
  DEFAULT_ASSIGNMENT_CONCURRENCY_LIMIT,
  isAssignmentConcurrencyLimit,
  isBotHopLimit,
  BOT_MODE_HOP_LIMIT_FIELD,
  DEFAULT_BOT_HOP_LIMIT,
  BOT_MODE_DEVELOPER_FIELD,
  BOT_MODE_GROUP_AUTO_ACCEPT_FIELD,
  DEFAULT_BOT_MODE_GROUP_AUTO_ACCEPT,
  BOT_MODE_MOTION_FIELD,
  BOT_MODE_SEND_KEY_FIELD,
  BOT_MODE_AUTO_COLLAPSE_MESSAGES_FIELD,
  BOT_MODE_SHOW_DELIVERY_RECEIPTS_FIELD,
  BOT_MODE_SHOW_DM_AVATAR_FIELD,
  BOT_MODE_SHOW_OWN_AVATAR_FIELD,
  BOT_MODE_STREAM_REPLIES_FIELD,
  BOT_MODE_SESSION_COLLAPSE_FIELD,
  BOT_MODE_SESSION_DETAIL_LEVEL_FIELD,
  BOT_MODE_SESSION_FOLDED_REPLIES_FIELD,
  DEFAULT_SESSION_COLLAPSE,
  DEFAULT_SESSION_DETAIL_LEVEL,
  DEFAULT_SESSION_FOLDED_REPLIES,
  isSessionCollapseMode,
  isSessionDetailLevel,
  isSessionFoldedReplies,
  type SessionCollapseMode,
  type SessionDetailLevel,
  type SessionFoldedReplies,
  BOT_MODE_SORT_FIELD,
  BOT_MODE_SORT_MODES_FIELD,
  BOT_MODE_SETTINGS_PINS_FIELD,
  DEFAULT_SETTINGS_PINS,
  BOT_MODE_SHOW_APPROVAL_REVIEW_SESSIONS_FIELD,
  BOT_MODE_SHOW_BOT_SESSIONS_FIELD,
  DEFAULT_BOT_MODE_ICON,
  DEFAULT_BOT_MODE_DEVELOPER,
  DEFAULT_BOT_MODE_MOTION,
  DEFAULT_BOT_MODE_SEND_KEY,
  DEFAULT_BOT_MODE_SORT,
  DEFAULT_BOT_MODE_SHOW_APPROVAL_REVIEW_SESSIONS,
  DEFAULT_BOT_MODE_SHOW_BOT_SESSIONS,
  isBotModeIcon,
  isBotModeMotionPreference,
  isBotModeSendKey,
  type BotModeIcon,
  type BotModeSettings,
  type BotModeMotionPreference,
  type BotModeSendKey,
  type BotModeSortMode,
} from '@botharness/host-client/shared/bot-mode-settings';
import {
  resolveEffectiveMotion,
  type EffectiveMotion,
  type SystemMotionSource,
} from './motion-preference.js';
import {
  clearLegacySortPreference,
  readLegacySortPreference,
  type ConfigStorage,
  type LegacySortPreference,
} from './roster-config.js';
import { reportFailure } from './diagnostic-log.js';
import {
  DEVICE_PREFERENCES_KEY,
  DevicePreferences,
  type DevicePreferenceField,
  type DevicePreferenceValues,
} from './device-preferences.js';

export type BotModePathOp =
  | { op: 'set'; path: string[]; value: string }
  | { op: 'unset'; path: string[] };

export interface BotModeScopeSnapshot {
  status: 'loading' | 'ready' | 'unavailable';
  value: BotModeSettings | undefined;
  user: unknown;
  writable: boolean;
  mode: 'host' | 'memory';
}

export interface BotModeScope {
  getSnapshot(): BotModeScopeSnapshot;
  subscribe(listener: () => void): () => void;
  set(field: string, value: unknown): Promise<boolean | void>;
  mutate(ops: readonly BotModePathOp[], expectedRevision?: number): Promise<boolean | void>;
}

export interface BotModePrefsSnapshot {
  assignmentConcurrencyLimit: number;
  botHopLimit: number;
  autoAcceptGroupInvites: boolean;
  developerMode: boolean;
  showBotSessions: boolean;
  showApprovalReviewSessions: boolean;
  motionPreference: BotModeMotionPreference;
  botIcon: BotModeIcon;
  sendKey: BotModeSendKey;
  autoCollapseMessages: boolean;
  showDeliveryReceipts: boolean;
  showDmAvatar: boolean;
  showOwnAvatar: boolean;
  streamReplies: boolean;
  sessionDetailLevel: SessionDetailLevel;
  sessionCollapse: SessionCollapseMode;
  sessionFoldedReplies: SessionFoldedReplies;
  effectiveMotion: EffectiveMotion;
  sortMode: BotModeSortMode;
  sortModes: Record<string, BotModeSortMode>;
  settingsPins?: readonly string[];
  mode: 'host' | 'memory';
  status: 'loading' | 'ready' | 'unavailable';
}

export type SectionSortMode = 'inherit' | BotModeSortMode;

export function sectionSortMode(
  snapshot: BotModePrefsSnapshot,
  sectionId: string,
): SectionSortMode {
  return snapshot.sortModes[sectionId] ?? 'inherit';
}

export interface BotModePrefsFace {
  setAssignmentConcurrencyLimit: (limit: number) => Promise<boolean>;
  setBotHopLimit: (limit: number) => Promise<boolean>;
  hooks: {
    botModePrefs: SnapshotStore<BotModePrefsSnapshot>;
  };
  setMotionPreference: (preference: BotModeMotionPreference) => void;
  setBotIcon: (icon: BotModeIcon) => void;
  setSendKey: (sendKey: BotModeSendKey) => void;
  setAutoCollapseMessages: (enabled: boolean) => void;
  setShowDeliveryReceipts: (enabled: boolean) => void;
  setShowDmAvatar: (enabled: boolean) => void;
  setShowOwnAvatar: (enabled: boolean) => void;
  setStreamReplies: (enabled: boolean) => void;
  setSessionDetailLevel: (level: SessionDetailLevel) => void;
  setSessionCollapse: (mode: SessionCollapseMode) => void;
  setSessionFoldedReplies: (mode: SessionFoldedReplies) => void;
  setDeveloperMode: (enabled: boolean) => void;
  setShowBotSessions: (enabled: boolean) => void;
  setShowApprovalReviewSessions: (enabled: boolean) => void;
  setAutoAcceptGroupInvites: (enabled: boolean) => void;
  setSortMode: (mode: BotModeSortMode) => void;
  setSectionSortMode: (sectionId: string, mode: BotModeSortMode | undefined) => void;
  setSettingsPins: (pins: readonly string[]) => void;
}

export type DevicePreferencesFace = Pick<
  BotModePrefsFace,
  | 'hooks'
  | 'setMotionPreference'
  | 'setBotIcon'
  | 'setSendKey'
  | 'setAutoCollapseMessages'
  | 'setShowDeliveryReceipts'
  | 'setShowDmAvatar'
  | 'setShowOwnAvatar'
  | 'setStreamReplies'
  | 'setSessionDetailLevel'
  | 'setSessionCollapse'
  | 'setSessionFoldedReplies'
>;

export function devicePreferencesFace(prefs: BotModePrefs): DevicePreferencesFace {
  return {
    hooks: { botModePrefs: prefs.source },
    setMotionPreference: (preference) => prefs.setMotionPreference(preference),
    setBotIcon: (icon) => prefs.setBotIcon(icon),
    setSendKey: (sendKey) => prefs.setSendKey(sendKey),
    setAutoCollapseMessages: (enabled) => prefs.setAutoCollapseMessages(enabled),
    setShowDeliveryReceipts: (enabled) => prefs.setShowDeliveryReceipts(enabled),
    setShowDmAvatar: (enabled) => prefs.setShowDmAvatar(enabled),
    setShowOwnAvatar: (enabled) => prefs.setShowOwnAvatar(enabled),
    setStreamReplies: (enabled) => prefs.setStreamReplies(enabled),
    setSessionDetailLevel: (level) => prefs.setSessionDetailLevel(level),
    setSessionCollapse: (mode) => prefs.setSessionCollapse(mode),
    setSessionFoldedReplies: (mode) => prefs.setSessionFoldedReplies(mode),
  };
}

export function botModePrefsFace(prefs: BotModePrefs): BotModePrefsFace {
  return {
    setAssignmentConcurrencyLimit: (limit) => prefs.setAssignmentConcurrencyLimit(limit),
    setBotHopLimit: (limit) => prefs.setBotHopLimit(limit),
    setSettingsPins: (pins) => {
      prefs.setSettingsPins(pins);
    },
    hooks: { botModePrefs: prefs.source },
    setAutoAcceptGroupInvites: (enabled) => prefs.setAutoAcceptGroupInvites(enabled),
    setMotionPreference: (preference) => {
      prefs.setMotionPreference(preference);
    },
    setBotIcon: (icon) => {
      prefs.setBotIcon(icon);
    },
    setSendKey: (sendKey) => {
      prefs.setSendKey(sendKey);
    },
    setAutoCollapseMessages: (enabled) => prefs.setAutoCollapseMessages(enabled),
    setShowDeliveryReceipts: (enabled) => prefs.setShowDeliveryReceipts(enabled),
    setShowDmAvatar: (enabled) => prefs.setShowDmAvatar(enabled),
    setShowOwnAvatar: (enabled) => prefs.setShowOwnAvatar(enabled),
    setStreamReplies: (enabled) => prefs.setStreamReplies(enabled),
    setSessionDetailLevel: (level) => prefs.setSessionDetailLevel(level),
    setSessionCollapse: (mode) => prefs.setSessionCollapse(mode),
    setSessionFoldedReplies: (mode) => prefs.setSessionFoldedReplies(mode),
    setDeveloperMode: (enabled) => {
      prefs.setDeveloperMode(enabled);
    },
    setShowBotSessions: (enabled) => {
      prefs.setShowBotSessions(enabled);
    },
    setShowApprovalReviewSessions: (enabled) => {
      prefs.setShowApprovalReviewSessions(enabled);
    },
    setSortMode: (mode) => {
      prefs.setSortMode(mode);
    },
    setSectionSortMode: (sectionId, mode) => {
      prefs.setSectionSortMode(sectionId, mode);
    },
  };
}

function userField(user: unknown, key: string): Record<string, unknown> | undefined {
  if (typeof user !== 'object' || user === null || Array.isArray(user)) return undefined;
  const field = (user as Record<string, unknown>)[key];
  if (typeof field !== 'object' || field === null || Array.isArray(field)) return undefined;
  return field as Record<string, unknown>;
}

function hasOwn(value: unknown, key: string): boolean {
  return typeof value === 'object' && value !== null && key in value;
}

function legacyMigrationOps(legacy: LegacySortPreference, user: unknown): BotModePathOp[] {
  const ops: BotModePathOp[] = [];
  if (legacy.global !== undefined && !hasOwn(user, BOT_MODE_SORT_FIELD)) {
    ops.push({ op: 'set', path: [BOT_MODE_SORT_FIELD], value: legacy.global });
  }
  const userModes = userField(user, BOT_MODE_SORT_MODES_FIELD) ?? {};
  for (const [id, mode] of Object.entries(legacy.sections)) {
    if (!(id in userModes)) {
      ops.push({ op: 'set', path: [BOT_MODE_SORT_MODES_FIELD, id], value: mode });
    }
  }
  return ops;
}

function legacyApplied(legacy: LegacySortPreference, user: unknown): boolean {
  if (legacy.global !== undefined && !hasOwn(user, BOT_MODE_SORT_FIELD)) return false;
  const userModes = userField(user, BOT_MODE_SORT_MODES_FIELD) ?? {};
  return Object.keys(legacy.sections).every((id) => id in userModes);
}

export class BotModePrefs {
  readonly source: SnapshotStore<BotModePrefsSnapshot>;

  private readonly storage: ConfigStorage | undefined;
  private readonly stored: DevicePreferences;
  readonly pins = {
    getSnapshot: (): readonly string[] =>
      this.source.getSnapshot().settingsPins ?? DEFAULT_SETTINGS_PINS,
    subscribe: (listener: () => void): (() => void) => this.source.subscribe(listener),
    set: (pins: readonly string[]): void => this.setSettingsPins(pins),
  };
  readonly device = {
    read: (): DevicePreferenceValues => this.stored.read(this.host?.getSnapshot().value),
    write: (patch: Partial<DevicePreferenceValues>): void => {
      this.stored.write(patch);
      this.publishDevice();
    },
  };
  private host: BotModeScope | undefined;
  private detachHost: (() => void) | undefined;
  private detachSystemMotion: (() => void) | undefined;
  private systemReduced = false;
  private migration: 'pending' | 'attempted' | 'done' = 'pending';

  constructor(storage?: ConfigStorage | undefined) {
    this.storage = storage;
    this.stored = new DevicePreferences(storage);
    const device = this.stored.read();
    this.source = createSnapshotStore<BotModePrefsSnapshot>({
      ...device,
      effectiveMotion: resolveEffectiveMotion(device.motionPreference, this.systemReduced),
      assignmentConcurrencyLimit: DEFAULT_ASSIGNMENT_CONCURRENCY_LIMIT,
      botHopLimit: DEFAULT_BOT_HOP_LIMIT,
      autoAcceptGroupInvites: DEFAULT_BOT_MODE_GROUP_AUTO_ACCEPT,
      developerMode: DEFAULT_BOT_MODE_DEVELOPER,
      showBotSessions: DEFAULT_BOT_MODE_SHOW_BOT_SESSIONS,
      showApprovalReviewSessions: DEFAULT_BOT_MODE_SHOW_APPROVAL_REVIEW_SESSIONS,
      sortMode: DEFAULT_BOT_MODE_SORT,
      sortModes: {},
      mode: 'memory',
      status: 'loading',
    });
  }

  attachSystemMotion(source: SystemMotionSource | undefined): () => void {
    this.detachSystemMotion?.();
    this.detachSystemMotion = undefined;
    this.publishSystemMotion(source?.reduced ?? false);
    if (source === undefined) return () => {};
    const unsubscribe = source.subscribe((reduced) => {
      this.publishSystemMotion(reduced);
    });
    let active = true;
    const detach = (): void => {
      if (!active) return;
      active = false;
      unsubscribe();
      if (this.detachSystemMotion === detach) this.detachSystemMotion = undefined;
    };
    this.detachSystemMotion = detach;
    return detach;
  }

  attach(host: BotModeScope): void {
    if (this.host === host) return;
    this.detach();
    this.host = host;
    this.migration = 'pending';
    this.detachHost = host.subscribe(() => {
      this.sync();
    });
    this.sync();
  }

  detach(): void {
    this.detachHost?.();
    this.detachHost = undefined;
    this.host = undefined;
  }

  dispose(): void {
    this.detach();
    this.detachSystemMotion?.();
    this.detachSystemMotion = undefined;
  }

  setMotionPreference(value: BotModeMotionPreference): void {
    this.setDevice('motionPreference', value);
  }

  setBotIcon(value: BotModeIcon): void {
    this.setDevice('botIcon', value);
  }

  setSendKey(value: BotModeSendKey): void {
    this.setDevice('sendKey', value);
  }

  setAutoCollapseMessages(value: boolean): void {
    this.setDevice('autoCollapseMessages', value);
  }

  setShowDeliveryReceipts(value: boolean): void {
    this.setDevice('showDeliveryReceipts', value);
  }

  setShowDmAvatar(value: boolean): void {
    this.setDevice('showDmAvatar', value);
  }

  setShowOwnAvatar(value: boolean): void {
    this.setDevice('showOwnAvatar', value);
  }

  setStreamReplies(value: boolean): void {
    this.setDevice('streamReplies', value);
  }

  setSessionDetailLevel(value: SessionDetailLevel): void {
    this.setDevice('sessionDetailLevel', value);
  }

  setSessionCollapse(value: SessionCollapseMode): void {
    this.setDevice('sessionCollapse', value);
  }

  setSessionFoldedReplies(value: SessionFoldedReplies): void {
    this.setDevice('sessionFoldedReplies', value);
  }

  watchDevice(target: Pick<Window, 'addEventListener' | 'removeEventListener'>): () => void {
    const changed = (event: StorageEvent): void => {
      if (event.key !== null && event.key !== DEVICE_PREFERENCES_KEY) return;
      this.stored.reload();
      this.publishDevice();
    };
    target.addEventListener('storage', changed);
    return () => target.removeEventListener('storage', changed);
  }

  private setDevice<Field extends DevicePreferenceField>(
    field: Field,
    value: DevicePreferenceValues[Field],
  ): void {
    if (this.source.getSnapshot()[field] === value) return;
    this.device.write({ [field]: value });
  }

  private publishDevice(): void {
    const values = this.device.read();
    this.source.update((draft) => {
      Object.assign(draft, values, {
        settingsPins: [...values.settingsPins],
        effectiveMotion: resolveEffectiveMotion(values.motionPreference, this.systemReduced),
      });
    });
  }

  async setAssignmentConcurrencyLimit(limit: number): Promise<boolean> {
    if (!isAssignmentConcurrencyLimit(limit)) return false;
    const host = this.host;
    const scope = host?.getSnapshot();
    if (host === undefined || scope?.status !== 'ready' || scope.mode !== 'host' || !scope.writable)
      return false;
    const accepted = await host.set(BOT_MODE_ASSIGNMENT_LIMIT_FIELD, limit);
    this.sync();
    return accepted !== false;
  }

  async setBotHopLimit(limit: number): Promise<boolean> {
    if (!isBotHopLimit(limit)) return false;
    const host = this.host;
    const scope = host?.getSnapshot();
    if (host === undefined || scope?.status !== 'ready' || scope.mode !== 'host' || !scope.writable)
      return false;
    const accepted = await host.set(BOT_MODE_HOP_LIMIT_FIELD, limit);
    this.sync();
    return accepted !== false;
  }

  setAutoAcceptGroupInvites(enabled: boolean): void {
    const host = this.host;
    const scope = host?.getSnapshot();
    if (host === undefined || scope?.status !== 'ready' || !scope.writable) return;
    if (this.source.getSnapshot().autoAcceptGroupInvites === enabled) return;
    this.source.update((draft) => {
      draft.autoAcceptGroupInvites = enabled;
    });
    void host
      .set(BOT_MODE_GROUP_AUTO_ACCEPT_FIELD, enabled)
      .then((accepted) => {
        if (accepted === false) this.sync();
      })
      .catch((error: unknown) => {
        this.sync();
        reportFailure(
          'failed-to-persist-group-invitation-policy',
          'failed to persist Group invitation policy',
          error,
        );
      });
  }

  setDeveloperMode(enabled: boolean): void {
    if (this.source.getSnapshot().developerMode === enabled) return;
    this.source.update((draft) => {
      draft.developerMode = enabled;
    });
    if (this.host !== undefined) this.persist(this.host.set(BOT_MODE_DEVELOPER_FIELD, enabled));
  }

  setShowBotSessions(enabled: boolean): void {
    if (this.source.getSnapshot().showBotSessions === enabled) return;
    this.source.update((draft) => {
      draft.showBotSessions = enabled;
    });
    if (this.host !== undefined)
      this.persist(this.host.set(BOT_MODE_SHOW_BOT_SESSIONS_FIELD, enabled));
  }

  setShowApprovalReviewSessions(enabled: boolean): void {
    if (this.source.getSnapshot().showApprovalReviewSessions === enabled) return;
    this.source.update((draft) => {
      draft.showApprovalReviewSessions = enabled;
    });
    if (this.host !== undefined)
      this.persist(this.host.set(BOT_MODE_SHOW_APPROVAL_REVIEW_SESSIONS_FIELD, enabled));
  }

  setSortMode(mode: BotModeSortMode): void {
    if (this.source.getSnapshot().sortMode === mode) return;
    this.source.update((draft) => {
      draft.sortMode = mode;
    });
    if (this.host !== undefined) this.persist(this.host.set(BOT_MODE_SORT_FIELD, mode));
  }

  setSectionSortMode(sectionId: string, mode: BotModeSortMode | undefined): void {
    if (this.source.getSnapshot().sortModes[sectionId] === mode) return;
    this.source.update((draft) => {
      if (mode === undefined) delete draft.sortModes[sectionId];
      else draft.sortModes[sectionId] = mode;
    });
    if (this.host === undefined) return;
    const op: BotModePathOp =
      mode === undefined
        ? { op: 'unset', path: [BOT_MODE_SORT_MODES_FIELD, sectionId] }
        : { op: 'set', path: [BOT_MODE_SORT_MODES_FIELD, sectionId], value: mode };
    this.persist(this.host.mutate([op]));
  }

  setSettingsPins(pins: readonly string[]): void {
    const next = [...new Set(pins)];
    if (samePins(this.source.getSnapshot().settingsPins ?? DEFAULT_SETTINGS_PINS, next)) return;
    this.device.write({ settingsPins: next });
  }

  async remapSectionSortModes(mapping: ReadonlyMap<string, string>): Promise<boolean> {
    const host = this.host;
    const snapshot = this.source.getSnapshot();
    const legacy = readLegacySortPreference(this.storage)?.sections ?? {};
    const modes = new Map<string, BotModeSortMode>(Object.entries(legacy));
    for (const [id, mode] of Object.entries(snapshot.sortModes)) modes.set(id, mode);
    const ops: BotModePathOp[] = [];
    const next = { ...snapshot.sortModes };
    let pending = false;
    for (const [legacyId, hostId] of mapping) {
      const mode = modes.get(legacyId);
      if (mode === undefined) continue;
      if (host === undefined) {
        pending = true;
        continue;
      }
      delete next[legacyId];
      next[hostId] = mode;
      ops.push({ op: 'unset', path: [BOT_MODE_SORT_MODES_FIELD, legacyId] });
      ops.push({ op: 'set', path: [BOT_MODE_SORT_MODES_FIELD, hostId], value: mode });
    }
    if (pending || host === undefined) return false;
    if (ops.length === 0) return true;
    this.source.update((draft) => {
      draft.sortModes = next;
    });
    try {
      await host.mutate(ops);
      return true;
    } catch (error) {
      this.source.update((draft) => {
        draft.sortModes = snapshot.sortModes;
      });
      reportFailure(
        'failed-to-remap-the-bot-mode-sort-modes',
        'failed to remap the BOT-mode sort modes',
        error,
      );
      return false;
    }
  }

  private sync(): void {
    const host = this.host;
    if (host === undefined) return;
    const scope = host.getSnapshot();
    const section = scope.value;
    if (scope.status === 'ready' && section !== undefined) this.stored.adopt(section);
    this.source.update((draft) => {
      draft.status = scope.status;
      draft.mode = scope.mode;
      if (section !== undefined) {
        draft.sortMode = section.sortMode;
        draft.sortModes = { ...section.sortModes };
        draft.assignmentConcurrencyLimit = isAssignmentConcurrencyLimit(
          section.assignmentConcurrencyLimit,
        )
          ? section.assignmentConcurrencyLimit
          : DEFAULT_ASSIGNMENT_CONCURRENCY_LIMIT;
        draft.botHopLimit = isBotHopLimit(section.botHopLimit)
          ? section.botHopLimit
          : DEFAULT_BOT_HOP_LIMIT;
        draft.developerMode = section.developerMode === true;
        draft.showBotSessions = section.showBotSessions !== false;
        draft.showApprovalReviewSessions = section.showApprovalReviewSessions === true;
        draft.autoAcceptGroupInvites = section.autoAcceptGroupInvites !== false;
      }
    });
    this.publishDevice();
    this.migrate(scope);
  }

  private publishSystemMotion(reduced: boolean): void {
    this.systemReduced = reduced;
    this.source.update((draft) => {
      draft.effectiveMotion = resolveEffectiveMotion(draft.motionPreference, reduced);
    });
  }

  private migrate(scope: BotModeScopeSnapshot): void {
    if (this.migration === 'done' || scope.status !== 'ready' || !scope.writable) return;
    const legacy = readLegacySortPreference(this.storage);
    if (legacy === undefined) {
      this.migration = 'done';
      return;
    }
    if (this.migration === 'attempted') {
      if (legacyApplied(legacy, scope.user)) {
        clearLegacySortPreference(this.storage);
        this.migration = 'done';
      }
      return;
    }
    const ops = legacyMigrationOps(legacy, scope.user);
    if (ops.length === 0) {
      clearLegacySortPreference(this.storage);
      this.migration = 'done';
      return;
    }
    this.migration = 'attempted';
    if (this.host !== undefined) this.persist(this.host.mutate(ops));
  }

  private persist(operation: Promise<boolean | void>): void {
    operation.then(
      (saved) => {
        if (saved === false) this.sync();
      },
      (error: unknown) => {
        reportFailure(
          'failed-to-persist-the-bot-mode-preference',
          'failed to persist the BOT-mode preference',
          error,
        );
        this.sync();
      },
    );
  }
}

function samePins(current: readonly string[], next: readonly string[]): boolean {
  return next.length === current.length && next.every((id, index) => current[index] === id);
}
