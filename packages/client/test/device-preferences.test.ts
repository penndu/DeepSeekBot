import fc from 'fast-check';
import { expect, it, vi } from 'vitest';
import {
  BotModePrefs,
  type BotModeScope,
  type BotModeScopeSnapshot,
} from '../src/client/bot-mode-prefs.js';
import {
  DEFAULT_DEVICE_PREFERENCES,
  DEVICE_PREFERENCES_KEY,
  DEVICE_PREFERENCE_FIELDS,
  type DevicePreferenceValues,
} from '../src/client/device-preferences.js';
import type { ConfigStorage } from '../src/client/roster-config.js';

function storage(seed?: string): ConfigStorage {
  const values = new Map<string, string>(
    seed === undefined ? [] : [[DEVICE_PREFERENCES_KEY, seed]],
  );
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
  };
}

const HOST = {
  developerMode: false,
  motionPreference: 'system',
  botIcon: 'mascot',
  sortMode: 'updated',
  sortModes: {},
} as const;

function hostScope(value: object = {}, status: BotModeScopeSnapshot['status'] = 'ready') {
  let snapshot: BotModeScopeSnapshot = {
    status,
    value: status === 'ready' ? ({ ...HOST, ...value } as never) : undefined,
    user: value,
    writable: true,
    mode: 'host',
  };
  const listeners = new Set<() => void>();
  const set = vi.fn(async () => true);
  const mutate = vi.fn(async () => true);
  const scope: BotModeScope = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set,
    mutate,
  };
  return {
    scope,
    written: () => set.mock.calls.length + mutate.mock.calls.length,
    push(next: object) {
      snapshot = { ...snapshot, status: 'ready', value: { ...HOST, ...next } as never };
      for (const listener of listeners) listener();
    },
  };
}

function page(data: ConfigStorage | undefined, host?: ReturnType<typeof hostScope>) {
  const prefs = new BotModePrefs(data);
  if (host !== undefined) prefs.attach(host.scope);
  return prefs;
}

const shown = (prefs: BotModePrefs) => {
  const snapshot = prefs.source.getSnapshot();
  return Object.fromEntries(DEVICE_PREFERENCE_FIELDS.map((field) => [field, snapshot[field]]));
};

const CHOSEN = {
  sendKey: 'mod-enter',
  showOwnAvatar: true,
  sessionDetailLevel: 'verbose',
  motionPreference: 'reduce',
  settingsPins: ['voice'],
} as const;

const values: fc.Arbitrary<Partial<DevicePreferenceValues>> = fc.record(
  {
    sendKey: fc.constantFrom('enter', 'shift-enter', 'mod-enter'),
    autoCollapseMessages: fc.boolean(),
    showDeliveryReceipts: fc.boolean(),
    showDmAvatar: fc.boolean(),
    showOwnAvatar: fc.boolean(),
    streamReplies: fc.boolean(),
    sessionDetailLevel: fc.constantFrom('compact', 'standard', 'detailed', 'verbose'),
    sessionCollapse: fc.constantFrom('completion', 'nextInput'),
    sessionFoldedReplies: fc.constantFrom('all', 'final'),
    motionPreference: fc.constantFrom('system', 'reduce', 'full'),
    botIcon: fc.constantFrom('mascot', 'simple', 'blob', 'bot'),
    settingsPins: fc.uniqueArray(fc.constantFrom('models', 'about', 'voice')),
  },
  { requiredKeys: [] },
);

it('copies the Host choices once, never writes the Host, and then belongs to the device', () => {
  fc.assert(
    fc.property(values, values, values, values, (before, saved, host, later) => {
      const data = storage();
      const early = page(data);
      early.device.write(before);
      const scope = hostScope(host);
      const prefs = page(data, scope);
      const copied = { ...DEFAULT_DEVICE_PREFERENCES, ...host, ...before };
      expect(shown(prefs)).toEqual(copied);
      prefs.device.write(saved);
      scope.push(later);
      const own = { ...copied, ...saved };
      expect(shown(prefs)).toEqual(own);
      expect(shown(page(data, hostScope(later)))).toEqual(own);
      expect(shown(page(storage(), hostScope(later)))).toEqual({
        ...DEFAULT_DEVICE_PREFERENCES,
        ...later,
      });
      expect(scope.written()).toBe(0);
    }),
  );
});

it('keeps two browsers on one Host independent', () => {
  const host = hostScope(CHOSEN);
  const a = page(storage(), host);
  const b = page(storage(), host);
  a.setSendKey('enter');
  expect(a.source.getSnapshot().sendKey).toBe('enter');
  expect(b.source.getSnapshot().sendKey).toBe('mod-enter');
  expect(host.written()).toBe(0);
});

it('waits for the Host to answer before it copies, and works without one', () => {
  const data = storage();
  const host = hostScope({}, 'loading');
  const prefs = page(data, host);
  expect(shown(prefs)).toEqual(DEFAULT_DEVICE_PREFERENCES);
  prefs.setStreamReplies(true);
  host.push(CHOSEN);
  expect(prefs.source.getSnapshot()).toMatchObject({ ...CHOSEN, streamReplies: true });

  const member = page(storage(), hostScope({}, 'unavailable'));
  member.setSendKey('shift-enter');
  expect(member.source.getSnapshot().sendKey).toBe('shift-enter');
});

it('leaves a Host default open to change instead of copying it', () => {
  const data = storage();
  page(data, hostScope({ sendKey: 'enter', showDmAvatar: false }));
  expect(JSON.parse(data.getItem(DEVICE_PREFERENCES_KEY)!)).toEqual({ copied: true, values: {} });
});

it('reads an older Host without the fields and ignores values it cannot use', () => {
  const prefs = page(storage(), hostScope({ sendKey: 'hyper', settingsPins: 'all', botIcon: 7 }));
  expect(shown(prefs)).toEqual(DEFAULT_DEVICE_PREFERENCES);
});

it.each(['not json', '[]', '{"copied":true,"values":{"sendKey":"hyper","extra":1}}', 'null'])(
  'starts on defaults from a damaged record %s',
  (seed) => {
    expect(shown(page(storage(seed)))).toEqual(DEFAULT_DEVICE_PREFERENCES);
  },
);

it('keeps a choice for the page when the browser blocks storage', () => {
  const blocked: ConfigStorage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  const prefs = page(blocked, hostScope(CHOSEN));
  prefs.setSendKey('enter');
  expect(prefs.source.getSnapshot()).toMatchObject({ sendKey: 'enter', showOwnAvatar: true });
});

it('follows another tab of this browser and keeps both tabs’ changes', () => {
  const data = storage();
  const host = hostScope();
  const a = page(data, host);
  const b = page(data, host);
  const target = new EventTarget();
  const stop = b.watchDevice(target as never);
  a.setSendKey('mod-enter');
  b.setShowOwnAvatar(true);
  target.dispatchEvent(Object.assign(new Event('storage'), { key: DEVICE_PREFERENCES_KEY }));
  expect(b.source.getSnapshot()).toMatchObject({ sendKey: 'mod-enter', showOwnAvatar: true });
  expect(shown(page(data))).toMatchObject({ sendKey: 'mod-enter', showOwnAvatar: true });
  stop();
  a.setSendKey('enter');
  target.dispatchEvent(Object.assign(new Event('storage'), { key: DEVICE_PREFERENCES_KEY }));
  expect(b.source.getSnapshot().sendKey).toBe('mod-enter');
});
