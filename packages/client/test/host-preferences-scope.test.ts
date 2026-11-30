import { expect, it } from 'vitest';

import { BotModePrefs } from '../src/client/bot-mode-prefs.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { hostPreferencesScope } from '../src/client/host-preferences-scope.js';

const refused = (code: string) => ({
  ok: false as const,
  error: { code, message: code, details: {} },
});

function fakeHost({ older = false, connect = false } = {}) {
  let values: Record<string, unknown> = { autoAcceptGroupInvites: true, botHopLimit: 128 };
  let revision = 3;
  const calls: { endpoint: string; payload: Record<string, unknown> }[] = [];
  const save = (expected: unknown, patch: unknown) => {
    if (expected !== revision) return false;
    values = { ...values, ...(patch as Record<string, unknown>) };
    revision += 1;
    return true;
  };
  const native = () => ({ ns: 'botharness-client', revision, value: values });
  const call: BridgeCall = async (endpoint, payload) => {
    calls.push({ endpoint, payload });
    if (connect && endpoint.startsWith('settings/update')) return refused('secret-route-refused');
    if (endpoint === 'settings/describe') return { ok: true, value: { namespaces: [native()] } };
    if (endpoint === 'settings/update')
      return save(payload['expectedRevision'], payload['patch'])
        ? { ok: true, value: native() }
        : refused('SETTINGS_CONFLICT');
    if (older) return refused('gateway/method-not-found');
    if (endpoint === 'hostPreferencesSet') {
      const input = payload['input'] as Record<string, unknown>;
      if (!save(input['expectedRevision'], input['patch'])) return refused('stale-revision');
    }
    return { ok: true, value: { revision, values } };
  };
  return {
    call,
    calls,
    values: () => values,
    changeElsewhere: () => save(revision, { botHopLimit: 50 }),
  };
}

async function attach(host: ReturnType<typeof fakeHost>) {
  const scope = hostPreferencesScope(host.call);
  const prefs = new BotModePrefs();
  prefs.attach(scope);
  await scope.refresh();
  return prefs;
}

it('reads and writes through Connect, which refuses native settings writes', async () => {
  const host = fakeHost({ connect: true });
  const prefs = await attach(host);
  expect(prefs.source.getSnapshot()).toMatchObject({
    status: 'ready',
    mode: 'host',
    autoAcceptGroupInvites: true,
    botHopLimit: 128,
  });
  await expect(prefs.setBotHopLimit(12)).resolves.toBe(true);
  expect(host.calls).toEqual([
    { endpoint: 'hostPreferences', payload: {} },
    {
      endpoint: 'hostPreferencesSet',
      payload: { input: { expectedRevision: 3, patch: { botHopLimit: 12 } } },
    },
  ]);
  expect(prefs.source.getSnapshot().botHopLimit).toBe(12);
});

it('saves two quick changes, each on the revision the other left', async () => {
  const host = fakeHost();
  const prefs = await attach(host);
  prefs.setAutoAcceptGroupInvites(false);
  await expect(prefs.setBotHopLimit(12)).resolves.toBe(true);
  expect(host.values()).toEqual({ autoAcceptGroupInvites: false, botHopLimit: 12 });
  expect(prefs.source.getSnapshot()).toMatchObject({
    autoAcceptGroupInvites: false,
    botHopLimit: 12,
  });
});

it('shows the newer Host value when another page changed it first', async () => {
  const host = fakeHost();
  const prefs = await attach(host);
  host.changeElsewhere();
  await expect(prefs.setBotHopLimit(12)).resolves.toBe(false);
  expect(prefs.source.getSnapshot().botHopLimit).toBe(50);
  await expect(prefs.setBotHopLimit(12)).resolves.toBe(true);
});

it('keeps using native settings on a Host without the method', async () => {
  const host = fakeHost({ older: true });
  const prefs = await attach(host);
  expect(prefs.source.getSnapshot()).toMatchObject({ status: 'ready', botHopLimit: 128 });
  await expect(prefs.setBotHopLimit(12)).resolves.toBe(true);
  expect(host.values()).toMatchObject({ botHopLimit: 12 });
});

it('is unavailable, not writable, when the Host refuses the read', async () => {
  const prefs = await attach({
    ...fakeHost(),
    call: async () => refused('permission-required'),
  });
  expect(prefs.source.getSnapshot().status).toBe('unavailable');
  await expect(prefs.setBotHopLimit(12)).resolves.toBe(false);
});
