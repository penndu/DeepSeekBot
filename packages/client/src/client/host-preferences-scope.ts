import {
  BOT_MODE_NAMESPACE,
  DEFAULT_BOT_MODE_DEVELOPER,
  DEFAULT_BOT_MODE_ICON,
  DEFAULT_BOT_MODE_MOTION,
  DEFAULT_BOT_MODE_SORT,
  type BotModeSettings,
} from '@botharness/host-client/shared/bot-mode-settings';
import { hostSettingsScope } from '@botharness/host-client/host-settings-scope';

import type { BotModeScope, BotModeScopeSnapshot } from './bot-mode-prefs.js';
import {
  asRecord,
  BridgeCallError,
  bridgeHost,
  unwrap,
  type BridgeCall,
} from './bridge-transport.js';

export interface HostPreferencesScope extends BotModeScope {
  refresh(): Promise<void>;
}

function settingsOf(fields: Record<string, unknown>): BotModeSettings {
  return {
    developerMode: DEFAULT_BOT_MODE_DEVELOPER,
    motionPreference: DEFAULT_BOT_MODE_MOTION,
    botIcon: DEFAULT_BOT_MODE_ICON,
    ...fields,
    sortMode: DEFAULT_BOT_MODE_SORT,
    sortModes: {},
  };
}

export function hostPreferencesScope(call: BridgeCall): HostPreferencesScope {
  const older = hostSettingsScope(bridgeHost(call), BOT_MODE_NAMESPACE);
  const listeners = new Set<() => void>();
  let onOlderHost = false;
  let revision: unknown;
  let snapshot: BotModeScopeSnapshot = {
    status: 'loading',
    value: undefined,
    user: undefined,
    writable: false,
    mode: 'host',
  };
  const publish = (next: Partial<BotModeScopeSnapshot>): void => {
    snapshot = { ...snapshot, ...next };
    for (const listener of [...listeners]) listener();
  };
  const ready = (fields: Record<string, unknown>): void =>
    publish({ status: 'ready', value: settingsOf(fields), writable: true });
  const unavailable = (): void => publish({ status: 'unavailable', writable: false });
  const adopt = (answer: unknown): void => {
    const view = asRecord(answer);
    const values = asRecord(view?.['values']);
    if (values === undefined) return unavailable();
    revision = view?.['revision'];
    ready(values);
  };
  const projectOlder = (): void => {
    const current = older.getSnapshot();
    if (current.status === 'ready') ready(current.value);
    else unavailable();
  };
  const refresh = async (): Promise<void> => {
    if (!onOlderHost) {
      try {
        return adopt(await unwrap(call, 'hostPreferences', {}));
      } catch (error) {
        if (!(error instanceof BridgeCallError && error.code === 'gateway/method-not-found'))
          return unavailable();
        onOlderHost = true;
      }
    }
    await older.refresh();
    projectOlder();
  };
  const write = async (field: string, value: unknown): Promise<boolean> => {
    const patch = { [field]: value };
    if (onOlderHost) {
      const saved = await older.write('settings/update', { patch });
      projectOlder();
      return saved;
    }
    try {
      adopt(
        await unwrap(call, 'hostPreferencesSet', { input: { expectedRevision: revision, patch } }),
      );
      return true;
    } catch {
      await refresh();
      return false;
    }
  };
  let last: Promise<unknown> = Promise.resolve();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh,
    set(field, value) {
      const next = last.then(() => write(field, value));
      last = next;
      return next;
    },
    mutate: async () => false,
  };
}
