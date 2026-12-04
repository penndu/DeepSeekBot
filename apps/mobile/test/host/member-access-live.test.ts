import { createHostClient } from '@botharness/host-client/client';
import { readTeamMode } from '@botharness/host-client/people';
import { afterEach, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner } from '../../../../packages/core/src/humans/context.js';
import {
  cleanup,
  closes,
  enabledFixture,
  memberDeviceHost,
} from '../../../../packages/core/test/team-mode-fixtures.js';
import {
  followMemberAccess,
  markMemberClient,
  refreshMemberPermissions,
  settingsViewerOf,
  watchViewerAccess,
} from '../../src/host/member-permissions';
import {
  SETTINGS_SECTIONS,
  settingsAccessAllowed,
} from '@botharness/host-client/shared/settings-catalog';

afterEach(cleanup);

const until = async (done: () => boolean, ms = 5_000) => {
  const end = Date.now() + ms;
  while (!done()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

async function memberPhone(dropPush = false) {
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
    carrier: {
      ...host.carrier,
      openSocket: (url, events, headers) =>
        host.carrier.openSocket(
          url,
          {
            ...events,
            message: (text) => {
              if (dropPush && text.includes('viewer-access')) return;
              events.message(text);
            },
          },
          headers,
        ),
    },
    direct: true,
  });
  closes.push(async () => client.stop());
  markMemberClient(client);
  const baselines: unknown[] = [];
  client.onResource?.((resource) => {
    if (resource === undefined) baselines.push(resource);
  });
  watchViewerAccess(client);
  client.start();
  await until(() => baselines.length > 0);
  await refreshMemberPermissions(client);
  const imApps = () => {
    const viewer = settingsViewerOf(client);
    const section = SETTINGS_SECTIONS.find((item) => item.id === 'environment-im-apps');
    return viewer === undefined || section === undefined
      ? undefined
      : settingsAccessAllowed(section.read, viewer);
  };
  const grant = async () => {
    const { roleIds } = (await readTeamMode(client)).viewer;
    const role = f.team.roles.create(owner, 'IM binders', ['im.bind']).role;
    f.team.roles.set(owner, f.human.humanId, [...roleIds, role.roleId]);
  };
  return { client, imApps, grant };
}

it('shows IM apps in place from the viewer-access push over the member device route', async () => {
  const phone = await memberPhone();
  expect(phone.imApps()).toBe(false);
  await phone.grant();
  await until(() => phone.imApps() === true);
});

it('still shows added access within seconds while Settings follows, when the push is lost', async () => {
  const phone = await memberPhone(true);
  expect(phone.imApps()).toBe(false);
  const stop = followMemberAccess(phone.client, 50);
  closes.push(async () => stop());
  await phone.grant();
  await until(() => phone.imApps() === true, 2_000);
});

it('follows nothing for an Owner client', () => {
  const owner = createHostClient({
    hostId: 'owner-host',
    routes: ['https://owner.example'],
    credential: 'owner',
    carrier: { request: async () => ({ status: 500, text: async () => '' }) } as never,
  });
  const stop = followMemberAccess(owner, 10);
  stop();
  expect(settingsViewerOf(owner)).toBeUndefined();
});
