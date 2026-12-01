import {
  DEFAULT_BOT_MODE_ICON,
  DEFAULT_BOT_MODE_MOTION,
  DEFAULT_BOT_MODE_SEND_KEY,
  DEFAULT_SESSION_COLLAPSE,
  DEFAULT_SESSION_DETAIL_LEVEL,
  DEFAULT_SESSION_FOLDED_REPLIES,
  DEFAULT_SETTINGS_PINS,
  isBotModeIcon,
  isBotModeMotionPreference,
  isBotModeSendKey,
  isSessionCollapseMode,
  isSessionDetailLevel,
  isSessionFoldedReplies,
  type BotModeIcon,
  type BotModeMotionPreference,
  type BotModeSendKey,
  type SessionCollapseMode,
  type SessionDetailLevel,
  type SessionFoldedReplies,
} from '@botharness/host-client/shared/bot-mode-settings';
import type { ConfigStorage } from './roster-config.js';

export const DEVICE_PREFERENCES_KEY = 'botharness/device-preferences';

export interface DevicePreferenceValues {
  sendKey: BotModeSendKey;
  autoCollapseMessages: boolean;
  showDeliveryReceipts: boolean;
  showDmAvatar: boolean;
  showOwnAvatar: boolean;
  streamReplies: boolean;
  sessionDetailLevel: SessionDetailLevel;
  sessionCollapse: SessionCollapseMode;
  sessionFoldedReplies: SessionFoldedReplies;
  motionPreference: BotModeMotionPreference;
  botIcon: BotModeIcon;
  settingsPins: readonly string[];
}

export type DevicePreferenceField = keyof DevicePreferenceValues;

const flag = (value: unknown): value is boolean => typeof value === 'boolean';
const pins = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string');

const VALID: {
  readonly [Field in DevicePreferenceField]: (
    value: unknown,
  ) => value is DevicePreferenceValues[Field];
} = {
  sendKey: isBotModeSendKey,
  autoCollapseMessages: flag,
  showDeliveryReceipts: flag,
  showDmAvatar: flag,
  showOwnAvatar: flag,
  streamReplies: flag,
  sessionDetailLevel: isSessionDetailLevel,
  sessionCollapse: isSessionCollapseMode,
  sessionFoldedReplies: isSessionFoldedReplies,
  motionPreference: isBotModeMotionPreference,
  botIcon: isBotModeIcon,
  settingsPins: pins,
};

export const DEFAULT_DEVICE_PREFERENCES: DevicePreferenceValues = {
  sendKey: DEFAULT_BOT_MODE_SEND_KEY,
  autoCollapseMessages: false,
  showDeliveryReceipts: false,
  showDmAvatar: false,
  showOwnAvatar: false,
  streamReplies: false,
  sessionDetailLevel: DEFAULT_SESSION_DETAIL_LEVEL,
  sessionCollapse: DEFAULT_SESSION_COLLAPSE,
  sessionFoldedReplies: DEFAULT_SESSION_FOLDED_REPLIES,
  motionPreference: DEFAULT_BOT_MODE_MOTION,
  botIcon: DEFAULT_BOT_MODE_ICON,
  settingsPins: DEFAULT_SETTINGS_PINS,
};

export const DEVICE_PREFERENCE_FIELDS = Object.keys(VALID) as readonly DevicePreferenceField[];

export function isDevicePreferenceField(key: string): key is DevicePreferenceField {
  return Object.hasOwn(VALID, key);
}

export function devicePreferenceValid(field: DevicePreferenceField, value: unknown): boolean {
  return VALID[field](value);
}

type Stored = Partial<DevicePreferenceValues>;

interface DeviceRecord {
  readonly copied: boolean;
  readonly values: Stored;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function validValues(value: unknown): Stored {
  const source = record(value);
  return Object.fromEntries(
    DEVICE_PREFERENCE_FIELDS.filter(
      (field) => Object.hasOwn(source, field) && devicePreferenceValid(field, source[field]),
    ).map((field) => [field, source[field]]),
  ) as Stored;
}

function chosenOnHost(value: unknown): Stored {
  return Object.fromEntries(
    Object.entries(validValues(value)).filter(
      ([field, entry]) =>
        JSON.stringify(entry) !==
        JSON.stringify(DEFAULT_DEVICE_PREFERENCES[field as DevicePreferenceField]),
    ),
  ) as Stored;
}

export class DevicePreferences {
  #memory: DeviceRecord = { copied: false, values: {} };

  constructor(private readonly storage?: ConfigStorage | undefined) {
    this.reload();
  }

  reload(): void {
    try {
      const raw = this.storage?.getItem(DEVICE_PREFERENCES_KEY);
      if (raw === undefined || raw === null) return;
      const saved = record(JSON.parse(raw));
      this.#memory = { copied: saved['copied'] === true, values: validValues(saved['values']) };
    } catch {}
  }

  read(host?: unknown): DevicePreferenceValues {
    return {
      ...DEFAULT_DEVICE_PREFERENCES,
      ...(this.#memory.copied ? {} : validValues(host)),
      ...this.#memory.values,
    };
  }

  adopt(host: unknown): void {
    this.reload();
    if (this.#memory.copied) return;
    this.#save({ copied: true, values: { ...chosenOnHost(host), ...this.#memory.values } });
  }

  write(patch: Partial<DevicePreferenceValues>): void {
    this.reload();
    this.#save({ ...this.#memory, values: { ...this.#memory.values, ...patch } });
  }

  #save(next: DeviceRecord): void {
    this.#memory = next;
    try {
      this.storage?.setItem(DEVICE_PREFERENCES_KEY, JSON.stringify(next));
    } catch {}
  }
}
