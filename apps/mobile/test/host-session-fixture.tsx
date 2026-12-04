import { vi } from 'vitest';
export const notificationTaps = new Set<(data: unknown, action?: string) => void>();
export const secure = new Map<string, string>();
export const refreshNotificationPermission = vi.fn(async () => undefined);
export const preferenceSync = vi.fn(async (_hosts: readonly { hostId: string }[]) => {});
export const preferenceRetry = vi.fn(async (_host?: { hostId: string }) => {});

vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (key: string) => secure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void secure.set(key, value),
  deleteItemAsync: async (key: string) => void secure.delete(key),
}));
vi.mock('expo-quick-actions', () => ({
  setItems: async () => undefined,
}));

vi.mock('../src/host/native-source-drafts', () => import('./native-source-drafts-shim'));
vi.mock('../src/host/native-cache', () => ({
  clearHostConversationCache: () => undefined,
  pruneHostConversationCache: () => undefined,
  removeCachedConversation: () => undefined,
  nativeConversationCache: { read: async () => undefined, write() {} },
}));
vi.mock('../src/host/native-conversation-filter', async () => {
  const { useSyncExternalStore } = await import('react');
  const { createConversationFilter } = await import('../src/host/conversation-filter');
  const conversationFilter = createConversationFilter({ read: async () => undefined, write() {} });
  return {
    conversationFilter,
    useConversationFilter: () => [
      useSyncExternalStore(conversationFilter.subscribe, conversationFilter.getSnapshot),
      conversationFilter.set,
    ],
  };
});
vi.mock('../src/host/native-notifications', () => ({
  nativeNotifications: () => ({}),
  onNotificationTap: (listener: (data: unknown, action?: string) => void) => {
    notificationTaps.add(listener);
    return () => notificationTaps.delete(listener);
  },
}));
vi.mock('../src/host/native-notification-avatars', () => ({
  notificationAvatars: { sync: async () => true },
}));
vi.mock('../src/telemetry/native', () => ({
  mobileTelemetry: { foreground: () => undefined, send: () => undefined },
}));
vi.mock('@botharness/host-client/telemetry/connection', () => ({
  createConnectionTelemetry: () => undefined,
}));
vi.mock('../src/host/push-session', () => ({
  createPushSession: () => ({
    getSnapshot: () => ({ status: 'off' }),
    enable: async () => undefined,
    sync: async () => undefined,
    forget: async () => undefined,
    retryFailed: async () => undefined,
    refreshPermission: refreshNotificationPermission,
    reflect() {},
    reflectAgain() {},
  }),
}));

import { FakeHost } from '../../../packages/host-client/test/fake-host.js';
import type { HostCarrier } from '@botharness/host-protocol/carrier';

export const remotes = new Map<string, FakeHost>();
const carrier: HostCarrier = {
  request: (url, init) => remote(url).carrier.request(url, init),
  openSocket: (url, events, headers) => remote(url).carrier.openSocket(url, events, headers),
};
function remote(url: string): FakeHost {
  const host = remotes.get(new URL(url).hostname);
  if (!host) throw new Error('Unknown test Host');
  return host;
}
vi.mock('../src/host/native-carrier', () => ({ nativeCarrier: () => carrier }));

vi.mock('../src/host/native-notification-preferences', () => ({
  notificationPreferences: {
    ready: Promise.resolve(),
    getSnapshot: () => ({
      preferences: { approval: true, question: true, 'private-input': true, reply: true },
    }),
    subscribe: () => () => {},
    setForeground() {},
    sync: preferenceSync,
    retry: preferenceRetry,
    prepare: async () => ({}),
  },
}));
