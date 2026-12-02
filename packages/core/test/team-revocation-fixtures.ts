import { createHostClient } from '@botharness/host-client/client';
import { parsePairingLink, redeemPairing } from '@botharness/host-client/pairing';
import { WebSocket } from 'ws';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import {
  closes,
  enabledFixture,
  memberDeviceHost,
  memberHttp,
  type teamFixture,
} from './team-mode-fixtures.js';

export const CARRIERS = ['browser', 'device', 'encrypted'] as const;
export type Carrier = (typeof CARRIERS)[number];
export interface Answer {
  status: number;
  body: string;
}
export interface Session {
  call(method: string, args: Record<string, unknown>): Promise<Answer>;
  follow(method: string, args: Record<string, unknown>): Promise<{ text(): string }>;
}

const PASSWORD = 'member-password-1';

export const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function revocationFixture(
  options: Parameters<typeof teamFixture>[0] & { named?: boolean } = {},
) {
  const f = await enabledFixture({ hostLive: true, ...options });
  await f.team.changePassword(f.human, f.initialPassword, PASSWORD);
  const second = await f.team.createMember(owner, 'alice', 'Alice');
  const keeper = humanContext(second.member.humanId);
  await f.team.changePassword(keeper, second.initialPassword, PASSWORD);
  const role = f.team.roles.create(owner, 'Circle', ['dm.humans']).role;
  for (const { humanId } of [f.human, keeper])
    f.team.roles.set(owner, humanId, [role.roleId, 'member']);
  f.registry.create({ slug: 'ownerbot', displayName: 'Sender Marker' });
  const group = f.channels.createGroup(owner, { name: 'Circle plans', members: ['ownerbot'] });
  if (options.named)
    for (const { humanId } of [f.human, keeper])
      f.team.channelAccess.addMember(owner, group.id, humanId);
  else
    f.team.channelAccess.visibilitySet(owner, group.id, {
      kind: 'roles',
      roleIds: [role.roleId],
    });
  f.registry.create({ slug: 'bobbot', displayName: 'Bob Bot', ownerHumanId: f.human.humanId });
  f.registry.create({ slug: 'alicebot', displayName: 'Alice Bot', ownerHumanId: keeper.humanId });
  for (const [sessionId, botSlug] of [
    ['s-bob', 'bobbot'],
    ['s-alice', 'alicebot'],
  ] as const)
    f.ownership.claim({
      sessionId,
      botSlug,
      rootRole: 'orchestrator',
      at: '2026-11-14T00:00:00.000Z',
    });
  let browser: Awaited<ReturnType<typeof memberHttp>> | undefined;
  let host: Awaited<ReturnType<typeof memberDeviceHost>> | undefined;
  let streamId = 0;

  const open = async (username: 'bob' | 'alice', carrier: Carrier): Promise<Session> => {
    if (carrier === 'browser') {
      browser ??= await memberHttp(f);
      const http = browser;
      const cookie = (await http.signIn(username, PASSWORD)).headers
        .get('set-cookie')
        ?.split(';')[0];
      if (!cookie) throw new Error('missing member cookie');
      const answer = async (response: Response): Promise<Answer> => ({
        status: response.status,
        body: await response.text(),
      });
      const wire = async (command: unknown) => answer(await http.wire(cookie, command));
      return {
        call: (method, args) =>
          wire({
            op: 'call',
            path: `/api/botharness/${method}`,
            body: {
              type: 'client-request',
              rpcId: 'revocation',
              method: `botharness/${method}`,
              payload: { args },
            },
          }),
        async follow(method, args) {
          const id = ++streamId;
          let text = (
            await wire({
              op: 'stream-open',
              id,
              endpoint: `botharness/${method}`,
              payload: { args },
            })
          ).body;
          void (async () => {
            for (let polls = 0; polls < 200; polls += 1) {
              const { status, body } = await wire({ op: 'stream-next', id });
              text += body;
              if (status !== 200 || body.includes('"end"') || body.includes('"failure"')) return;
            }
          })().catch(() => {});
          return { text: () => text };
        },
      };
    }
    host ??= await memberDeviceHost(f);
    const device = host;
    if (carrier === 'device') {
      const signed = await (
        await device.signIn({ username, password: PASSWORD, deviceName: 'Direct' })
      ).json();
      return {
        async call(method, args) {
          const response = await device.post(
            `/api/botharness/${method}`,
            {
              type: 'client-request',
              rpcId: 'revocation',
              method: `botharness/${method}`,
              payload: { args },
            },
            signed.credential,
          );
          return { status: response.status, body: await response.text() };
        },
        async follow(method, args) {
          const socket = new WebSocket(
            `${device.origin.replace('http:', 'ws:')}/botharness-device/api/remote.mux`,
            { headers: { authorization: `Device ${signed.credential}` }, origin: device.origin },
          );
          closes.push(async () => socket.terminate());
          let text = '';
          socket.on('message', (raw) => (text += String(raw)));
          socket.on('error', () => {});
          await new Promise<void>((resolve, reject) => {
            socket.once('open', resolve);
            socket.once('error', reject);
          });
          socket.send(
            JSON.stringify({
              type: 'open',
              streamId: 'stream',
              endpoint: `botharness/${method}`,
              payload: { args },
            }),
          );
          return { text: () => text };
        },
      };
    }
    const human = username === 'bob' ? f.human : keeper;
    const offer = parsePairingLink((await f.team.pairingOffer(human)).link);
    if (!offer.ok) throw new Error(offer.code);
    const paired = await redeemPairing({
      payload: offer.payload,
      deviceName: 'Phone',
      carrier: device.carrier,
      confirmFingerprint: async () => true,
    });
    if (!paired.ok) throw new Error(paired.code);
    const client = createHostClient({
      ...paired.host,
      routes: ['https://habcdefghijkl.deepseekbot.dev'],
      carrier: device.carrier,
    });
    client.start();
    closes.push(async () => client.stop());
    return {
      async call(method, args) {
        try {
          return { status: 200, body: JSON.stringify(await client.call(method, args)) };
        } catch (error) {
          return { status: 0, body: String(error) };
        }
      },
      async follow(method, args) {
        let text = '';
        client.follow(`botharness/${method}`, args, {
          item: (value) => (text += JSON.stringify(value)),
          interrupted: () => {},
          refused: (error) => (text += JSON.stringify(error)),
        });
        return { text: () => text };
      },
    };
  };

  const revocations = {
    async lowered() {
      f.team.roles.set(owner, f.human.humanId, ['member']);
      await f.team.accessSettled();
    },
    async 'role-deleted'() {
      const spare = f.team.roles.create(owner, 'Spare', []).role;
      f.team.roles.set(owner, keeper.humanId, [spare.roleId]);
      f.team.channelAccess.addMember(owner, group.id, keeper.humanId);
      f.team.roles.delete(owner, role.roleId);
      await f.team.accessSettled();
    },
    async removed() {
      f.team.channelAccess.removeMember(owner, group.id, f.human.humanId);
      await f.team.accessSettled();
    },
    async deactivated() {
      await f.team.deactivate(owner, f.human.humanId);
    },
    async suspended() {
      await f.team.suspend(owner, f.human.humanId);
    },
    async 'team-off'() {
      await f.team.setMode(owner, false);
    },
    async 'signed-out'() {
      await Promise.all(
        f.team
          .memberDevices(owner, f.human.humanId)
          .map(({ grantId }) => f.team.memberDeviceRevoke(owner, f.human.humanId, grantId)),
      );
    },
    async transferred() {
      await f.team.transfer(owner, f.human.humanId, keeper.humanId);
    },
  };
  const post = (id: string, body: string, channelId = group.id) =>
    f.channels.appendMessage(owner, channelId, {
      id,
      at: '2026-11-14T00:00:00Z',
      author: { kind: 'bot', slug: 'ownerbot' },
      body,
    });
  const speak = (sessionId: string, text: string) => {
    const chunk = (index: number, value: unknown): void =>
      f.sessionLive.accept(sessionId, {
        type: 'chunk',
        attemptId: 'attempt',
        revision: 1,
        index,
        time: 1,
        chunk: value,
      } as Parameters<typeof f.sessionLive.accept>[1]);
    chunk(0, { type: 'block-start', index: 0, blockType: 'text' });
    chunk(1, { type: 'text-delta', index: 0, text });
  };
  return { ...f, keeper, role, group, open, revocations, post, speak };
}
