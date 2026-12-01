import {
  ClientSettingsError,
  settingsRevision,
  type ClientSettingsDomain,
} from './client-settings-control.js';
import { readHiddenDmActions, setDmActionVisible } from './dm-actions.js';
import type { WindowCompanions } from './window-companions.js';

export function companionSettingsDomain(owner: WindowCompanions): ClientSettingsDomain {
  const read = () => {
    const { ready, capacity, speechSound } = owner.getSnapshot();
    if (!ready) throw new ClientSettingsError('client-settings-unavailable');
    const view = { speechSound, retention: capacity.retention };
    return { revision: settingsRevision(view), ...view };
  };
  return {
    read,
    write(patch, { expectedRevision, assertLive }) {
      if (typeof patch !== 'object' || patch === null || Array.isArray(patch))
        throw new ClientSettingsError('client-settings-invalid-input');
      const speechSound = 'speechSound' in patch ? patch.speechSound : undefined;
      const retention = 'retention' in patch ? patch.retention : undefined;
      const keys = Object.keys(patch);
      if (
        keys.length === 0 ||
        keys.some((key) => key !== 'speechSound' && key !== 'retention') ||
        (speechSound !== undefined && typeof speechSound !== 'boolean') ||
        (retention !== undefined &&
          (typeof retention !== 'number' ||
            !Number.isInteger(retention) ||
            retention < 1 ||
            retention > 100))
      )
        throw new ClientSettingsError('client-settings-invalid-input');
      if (read().revision !== expectedRevision)
        throw new ClientSettingsError('client-settings-revision-conflict');
      assertLive();
      try {
        owner.setPreferences({
          ...(speechSound === undefined ? {} : { speechSound }),
          ...(retention === undefined ? {} : { retention }),
        });
      } catch {
        throw new ClientSettingsError('client-settings-storage-unavailable');
      }
      return read();
    },
  };
}

export function dmActionsSettingsDomain(): ClientSettingsDomain {
  const read = () => {
    try {
      const hiddenByBot = readHiddenDmActions();
      return { revision: settingsRevision(hiddenByBot), hiddenByBot };
    } catch {
      throw new ClientSettingsError('client-settings-storage-unavailable');
    }
  };
  return {
    read,
    write(patch, { expectedRevision, assertLive }) {
      if (
        typeof patch !== 'object' ||
        patch === null ||
        Array.isArray(patch) ||
        Object.keys(patch).length !== 3 ||
        !('botSlug' in patch) ||
        typeof patch.botSlug !== 'string' ||
        patch.botSlug.trim() !== patch.botSlug ||
        patch.botSlug.length === 0 ||
        !('kind' in patch) ||
        (patch.kind !== 'posts' && patch.kind !== 'memory') ||
        !('visible' in patch) ||
        typeof patch.visible !== 'boolean'
      )
        throw new ClientSettingsError('client-settings-invalid-input');
      if (read().revision !== expectedRevision)
        throw new ClientSettingsError('client-settings-revision-conflict');
      assertLive();
      try {
        setDmActionVisible(patch.botSlug, patch.kind, patch.visible);
      } catch {
        throw new ClientSettingsError('client-settings-storage-unavailable');
      }
      return read();
    },
  };
}
