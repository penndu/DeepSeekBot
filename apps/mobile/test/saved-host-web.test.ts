import { afterEach, expect, it, vi } from 'vitest';
import { loadSavedHosts, saveHosts } from '../src/host/saved-host.web';
import type { SavedHost } from '@botharness/host-client/hosts';

afterEach(() => vi.unstubAllGlobals());

it('round trips mixed routes and pending removal through the web storage adapter', async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  const origin = 'https://relay.example.com';
  const lan = 'http://192.168.1.2:32451';
  const host = {
    hostId: 'host',
    hostName: 'Studio',
    deviceId: 'device',
    credential: 'secret',
    routes: [lan, origin],
    routePreference: lan,
    encryption: {
      protocol: 'connect-noise-xk-v1',
      hostKey: 'ab'.repeat(32),
      deviceKey: 'cd'.repeat(32),
      privateRelay: { origin, token: 'ef'.repeat(32) },
    },
  } satisfies SavedHost;
  const paired = { hosts: [host], current: host.hostId };
  await saveHosts(paired);
  await expect(loadSavedHosts()).resolves.toEqual(paired);
  const pending = { hosts: [], pendingAccountRemoval: [host] };
  await saveHosts(pending);
  await expect(loadSavedHosts()).resolves.toEqual(pending);
});
