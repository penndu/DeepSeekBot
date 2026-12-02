import { parsePairingLink, redeemPairing } from '@botharness/host-client/pairing';
import { createHostClient } from '@botharness/host-client/client';
import { readTeamMode } from '@botharness/host-client/people';
import { afterEach, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { cleanup, closes, enabledFixture, memberDeviceHost } from './team-mode-fixtures.js';

afterEach(cleanup);

const until = async (done: () => boolean, ms = 5_000) => {
  const end = Date.now() + ms;
  while (!done()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

it('pushes viewer-access to a paired member phone when the Owner only adds access', async () => {
  const f = await enabledFixture({ hostLive: true });
  await f.team.changePassword(f.human, f.initialPassword, 'member-password-1');
  const { carrier } = await memberDeviceHost(f);
  const offer = parsePairingLink((await f.team.pairingOffer(f.human)).link);
  if (!offer.ok) throw new Error(offer.code);
  const paired = await redeemPairing({
    payload: offer.payload,
    deviceName: 'Phone',
    carrier,
    confirmFingerprint: async (fingerprint) => fingerprint === f.encryption.fingerprint,
  });
  if (!paired.ok) throw new Error(paired.code);
  const client = createHostClient({
    ...paired.host,
    routes: ['https://habcdefghijkl.deepseekbot.dev'],
    carrier,
  });
  closes.push(async () => client.stop());
  const resources: (string | undefined)[] = [];
  const onPush: Promise<string[]>[] = [];
  client.onResource?.((resource) => {
    resources.push(resource);
    if (resource === 'viewer-access')
      onPush.push(readTeamMode(client).then((mode) => mode.viewer.permissions));
  });
  client.start();
  await until(() => resources.includes(undefined));
  const before = (await readTeamMode(client)).viewer;
  expect(before.permissions).not.toContain('im.bind');

  const role = f.team.roles.create(owner, 'IM binders', ['im.bind']).role;
  const current = before.roleIds;
  f.team.roles.set(owner, f.human.humanId, [...current, role.roleId]);

  await until(() => resources.includes('viewer-access'));
  expect(await onPush[0]).toContain('im.bind');
});

it('pushes viewer-access to a password-signed-in member phone on its HTTPS route', async () => {
  const f = await enabledFixture({ hostLive: true });
  const host = await memberDeviceHost(f);
  const signed = (await (await host.signIn({ password: f.initialPassword })).json()) as {
    credential: string;
  };
  await host.post(
    '/team/device-password',
    { current: f.initialPassword, next: 'member-password-1' },
    signed.credential,
  );
  const client = createHostClient({
    hostId: f.pairing.host().id,
    routes: ['https://phone-route.tail0000.ts.net'],
    credential: signed.credential,
    carrier: host.carrier,
    direct: true,
  });
  closes.push(async () => client.stop());
  const resources: (string | undefined)[] = [];
  const onPush: Promise<string[]>[] = [];
  client.onResource?.((resource) => {
    resources.push(resource);
    if (resource === 'viewer-access')
      onPush.push(readTeamMode(client).then((mode) => mode.viewer.permissions));
  });
  client.start();
  await until(() => resources.includes(undefined));
  const before = (await readTeamMode(client)).viewer;
  expect(before.permissions).not.toContain('im.bind');

  const role = f.team.roles.create(owner, 'IM binders', ['im.bind']).role;
  const current = before.roleIds;
  f.team.roles.set(owner, f.human.humanId, [...current, role.roleId]);

  await until(() => resources.includes('viewer-access'));
  expect(await onPush[0]).toContain('im.bind');
});
