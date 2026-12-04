import { Image } from 'expo-image';
import { useMemo } from 'react';

import { useHostSession } from '../../src/host/host-session';
import { useSettingsAccess } from '../../src/host/settings-access';
import {
  autoCleanupEnabled,
  clearHostMedia,
  evictMedia,
  mediaUsage,
  previewMediaEviction,
  setAutoCleanup,
} from '@botharness/host-client/media-cache';
import { hostStoreAvailable, hostStoreSize } from '../../src/host/host-store';
import { clearHostConversations } from '../../src/host/native-conversations';
import { forgetSharedCopies } from '../../src/host/share-attachment';
import {
  confirmStorageCleanup,
  confirmStorageMessages,
  loadStorageUsage,
  previewStorageCleanup,
  previewStorageMessages,
} from '@botharness/host-client/storage';
import { StorageSettings, type StorageSettingsPort } from '../../src/ui/storage-settings';
import { useStrings } from '../../src/ui/strings';

export default function StorageScreen() {
  const t = useStrings();
  const { saved, client } = useHostSession();
  const access = useSettingsAccess();
  const hostId = saved?.hostId;
  const port = useMemo<StorageSettingsPort | undefined>(
    () =>
      client === undefined
        ? undefined
        : {
            ...(hostId === undefined
              ? {}
              : {
                  phone: {
                    usage: () => mediaUsage(hostId),
                    previewOlder: (days: number) =>
                      previewMediaEviction({
                        hostId,
                        olderThan: Date.now() - days * 24 * 60 * 60 * 1000,
                      }),
                    clearOlder: (days: number) => {
                      const before = mediaUsage(hostId);
                      const files = evictMedia({
                        hostId,
                        olderThan: Date.now() - days * 24 * 60 * 60 * 1000,
                      });
                      return { files, bytes: Math.max(0, before - mediaUsage(hostId)) };
                    },
                    autoCleanup: autoCleanupEnabled,
                    setAutoCleanup,
                    ...(hostStoreAvailable()
                      ? {
                          chats: {
                            usage: () => hostStoreSize(hostId),
                            clear: () => clearHostConversations(hostId),
                          },
                        }
                      : {}),
                  },
                }),
            usage: () => loadStorageUsage(client),
            preview: (scope) => previewStorageCleanup(client, scope),
            confirm: (preview) => confirmStorageCleanup(client, preview),
            previewMessages: (scope) => previewStorageMessages(client, scope),
            confirmMessages: (preview) => confirmStorageMessages(client, preview),
            clearImageCache: async () => {
              if (hostId !== undefined) {
                clearHostMedia(hostId);
                forgetSharedCopies([`${hostId}/`]);
              }
              const cleared = await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]);
              if (cleared.includes(false)) throw new Error(t.storage.imageCacheFailed);
            },
          },
    [t, client, hostId],
  );
  if (port === undefined) return null;
  return (
    <StorageSettings
      key={saved?.hostId}
      port={port}
      host={access('environment-storage') !== 'hidden'}
    />
  );
}
