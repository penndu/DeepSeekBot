import { once } from 'node:events';
import { fetch } from 'undici';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { TEAM_PATH } from '../src/features/team/http.js';
import { deferred } from './deferred.js';
import { cleanup, memberHttp } from './team-mode-fixtures.js';
import { CARRIERS, pause, revocationFixture } from './team-revocation-fixtures.js';

afterEach(cleanup);

const ENDED = ['deactivated', 'suspended', 'team-off', 'signed-out', 'transferred'] as const;
const MARKER = 'assembled-after-revocation';

function heldLog() {
  const entered = deferred<void>();
  const release = deferred<void>();
  return {
    entered: entered.promise,
    release: () => release.resolve(),
    bridge: {
      readUsageSessionLog: async () => {
        entered.resolve();
        await release.promise;
        return {
          events: [
            {
              type: 'tool/call',
              seq: 1,
              time: 1,
              data: {
                turn: 1,
                callId: 'c1',
                name: 'bash',
                arguments: JSON.stringify({ command: MARKER }),
              },
            },
            {
              type: 'tool/result',
              seq: 2,
              time: 2,
              data: { message: { toolCallId: 'c1', content: [{ type: 'text', text: MARKER }] } },
            },
          ],
        } as never;
      },
    },
  };
}

describe('member calls pending across a revocation', { timeout: 60_000 }, () => {
  describe.each(CARRIERS)('%s', (carrier) => {
    it.each(ENDED)('refuses a waiting Session read once access is %s', async (kind) => {
      const f = await revocationFixture();
      const args = {
        slug: 'bobbot',
        sessionId: 's-bob',
        after: f.sessionLive.snapshot('s-bob').revision,
      };
      const bob = await f.open('bob', carrier);
      const pending = bob.call('sessionLive', args);
      await pause(150);
      await f.revocations[kind]();
      f.speak('s-bob', MARKER);
      const answer = await pending;
      expect(answer.body).not.toContain(MARKER);
      expect(answer.body).not.toContain('"items"');
      if (carrier !== 'encrypted') expect(answer).toEqual(await bob.call('sessionLive', args));
    });

    it('delivers a waiting Session read to a member who keeps access and after a lowered role', async () => {
      const f = await revocationFixture();
      const args = (slug: string, sessionId: string) => ({
        slug,
        sessionId,
        after: f.sessionLive.snapshot(sessionId).revision,
      });
      const alice = await f.open('alice', carrier);
      const kept = alice.call('sessionLive', args('alicebot', 's-alice'));
      await pause(150);
      await f.revocations.deactivated();
      f.speak('s-alice', MARKER);
      expect((await kept).body).toContain(MARKER);
    });

    if (carrier !== 'encrypted')
      it('keeps the Session of an owned Bot readable when a role is lowered', async () => {
        const f = await revocationFixture();
        const bob = await f.open('bob', carrier);
        const read = () =>
          bob.call('sessionLive', {
            slug: 'bobbot',
            sessionId: 's-bob',
            after: f.sessionLive.snapshot('s-bob').revision,
          });
        const pending = read();
        await pause(150);
        await f.revocations.lowered();
        const woken = await pending;
        expect(woken).toMatchObject({ status: 200 });
        expect(woken.body).toContain('"ok":true');
        const next = read();
        await pause(150);
        f.speak('s-bob', MARKER);
        expect((await next).body).toContain(MARKER);
      });

    it.each([
      ['sessionTranscript', { slug: 'bobbot', sessionId: 's-bob' }],
      ['sessionToolDetail', { slug: 'bobbot', sessionId: 's-bob', callId: 'c1' }],
      ['botToolTrace', { slug: 'bobbot', sessionId: 's-bob' }],
    ] as const)('refuses %s read while a revocation commits', async (method, args) => {
      for (const kind of [undefined, 'transferred', 'deactivated', 'team-off'] as const) {
        const log = heldLog();
        const f = await revocationFixture({ bridge: log.bridge });
        const bob = await f.open('bob', carrier);
        const pending = bob.call(method, args);
        await log.entered;
        if (kind) await f.revocations[kind]();
        log.release();
        const answer = await pending;
        if (!kind) expect(answer.body).toContain(MARKER);
        else {
          expect(answer.body).not.toContain(MARKER);
          if (carrier !== 'encrypted') expect(answer).toEqual(await bob.call(method, args));
        }
        await cleanup();
      }
    });

    it('refuses Channel media resolved while a revocation commits', async () => {
      for (const kind of [undefined, 'lowered', 'role-deleted', 'deactivated'] as const) {
        const entered = deferred<void>();
        const release = deferred<void>();
        const f = await revocationFixture({
          bridge: {
            externalMessaging: {
              async readChannelMedia() {
                entered.resolve();
                await release.promise;
                return { body: new ReadableStream(), ref: { fileId: 'file-1' } };
              },
            } as never,
            attachments: {
              fileTarget: () => ({ path: MARKER, relativePath: MARKER, kind: 'file' }),
            } as never,
          },
        });
        const bob = await f.open('bob', carrier);
        const args = { channelId: f.group.id, sourceEventId: 'source', attachmentId: 'item' };
        const pending = bob.call('channelMediaTarget', args);
        await entered.promise;
        if (kind) await f.revocations[kind]();
        release.resolve();
        const answer = await pending;
        if (!kind) expect(answer.body).toContain(MARKER);
        else {
          expect(answer.body).not.toContain(MARKER);
          if (carrier !== 'encrypted')
            expect(answer).toEqual(await bob.call('channelMediaTarget', args));
        }
        await cleanup();
      }
    });

    it.each([
      ['channelMessages', 'channel'],
      ['channelTimeline', 'channel'],
      ['channelGet', 'channel'],
      ['channelJournalPage', 'journal'],
      ['channelReadPosition', 'channel'],
      ['messageAttachmentTarget', 'attachment'],
    ] as const)('drops an assembled %s result from a lost Channel', async (method, shape) => {
      for (const kind of [
        undefined,
        'lowered',
        'role-deleted',
        'deactivated',
        'team-off',
      ] as const) {
        const f = await revocationFixture();
        await f.post('before', 'channel-content');
        const invoke = f.gateway.invoke.bind(f.gateway);
        const bob = await f.open('bob', carrier);
        const entered = deferred<void>();
        const release = deferred<void>();
        vi.spyOn(f.gateway, 'invoke').mockImplementation(async (request) => {
          const [outcome] = await Promise.allSettled([invoke(request)]);
          if (request.method === method) {
            entered.resolve();
            await release.promise;
          }
          if (outcome.status === 'rejected') throw outcome.reason;
          return outcome.value;
        });
        const args = {
          channelId: f.group.id,
          ...(shape === 'journal' ? { through: f.channels.revision(f.group.id) } : {}),
          ...(shape === 'attachment' ? { messageId: 'before', fileId: 'missing' } : {}),
        };
        const pending = bob.call(method, args);
        await entered.promise;
        if (kind) await f.revocations[kind]();
        release.resolve();
        const answer = await pending;
        if (!kind) {
          if (method === 'channelMessages') expect(answer.body).toContain('channel-content');
          if (method === 'channelGet') expect(answer.body).toContain('Circle plans');
        } else {
          for (const text of ['channel-content', 'Circle plans', 'ownerbot', 'revision'])
            expect(answer.body).not.toContain(text);
          if (carrier !== 'encrypted') expect(answer).toEqual(await bob.call(method, args));
        }
        await cleanup();
      }
    });
  });

  it('keeps private content closed when its permission is removed before the reply', async () => {
    for (const revoke of [false, true]) {
      const f = await revocationFixture();
      const { role } = f.team.roles.create(owner, 'Viewer', ['privateContent.view']);
      f.team.roles.set(owner, f.human.humanId, [role.roleId, 'member']);
      const invoke = f.gateway.invoke.bind(f.gateway);
      const bob = await f.open('bob', 'browser');
      const entered = deferred<void>();
      const release = deferred<void>();
      vi.spyOn(f.gateway, 'invoke').mockImplementation(async (request) => {
        const [outcome] = await Promise.allSettled([invoke(request)]);
        entered.resolve();
        await release.promise;
        if (outcome.status === 'rejected') throw outcome.reason;
        return outcome.value;
      });
      const hidden = f.channels.createGroup(f.keeper, { name: 'Hidden plans', members: [] });
      await f.channels.appendMessage(f.keeper, hidden.id, {
        id: 'hidden',
        at: '2026-11-14T00:00:00Z',
        author: { kind: 'human' },
        body: 'hidden-content',
      });
      f.team.privateAccess.bind({ registry: f.registry } as never);
      const args = { kind: 'channel', objectId: hidden.id };
      const pending = bob.call('privateContentOpen', args);
      await entered.promise;
      if (revoke) f.team.roles.update(owner, role.roleId, { permissions: [] });
      release.resolve();
      const { body } = await pending;
      if (revoke) {
        expect(body).not.toContain('hidden-content');
        expect(body).toContain('permission-required');
      } else expect(body).toContain('hidden-content');
      await cleanup();
    }
  });

  it('still answers the change that ends the caller’s own access', async () => {
    const f = await revocationFixture();
    const http = await memberHttp(f);
    const { role } = f.team.roles.create(owner, 'Manager', ['roles.manage', 'members.manage']);
    f.team.roles.set(owner, f.human.humanId, [role.roleId, f.role.roleId, 'admin']);
    const bob = await f.open('bob', 'browser');
    const lowered = await bob.call('roleUpdate', {
      roleId: role.roleId,
      permissions: [],
      expectedRevision: role.revision,
    });
    expect(lowered.status).toBe(200);
    expect(lowered.body).toContain('"ok":true');
    const own = f.channels.createGroup(f.human, { name: 'Bob room', members: [] });
    const narrowed = await bob.call('channelVisibilitySet', {
      channelId: own.id,
      visibility: { kind: 'private' },
    });
    expect(narrowed.body).toContain('"ok":');
    const removed = await bob.call('deletionConfirm', { slug: 'bobbot' });
    expect(removed.status).toBe(200);
    const off = await bob.call('teamModeSet', { enabled: false });
    expect(off.status).toBe(200);
    expect(off.body).toContain('"ok":true');
    expect((await bob.call('teamMode', {})).status).toBe(401);
    expect(http.origin).toBeTruthy();
  });

  it('answers a member who revokes their own device', async () => {
    const f = await revocationFixture();
    const bob = await f.open('bob', 'device');
    const [device] = f.team.memberDevices(owner, f.human.humanId);
    if (!device) throw new Error('missing device');
    const answer = await bob.call('memberDeviceRevoke', {
      humanId: f.human.humanId,
      grantId: device.grantId,
    });
    expect(answer.body).toContain('"ok":true');
  });

  it('refuses Memory image bytes read across a Bot transfer', async () => {
    for (const kind of [undefined, 'transferred', 'deactivated'] as const) {
      const f = await revocationFixture();
      const http = await memberHttp(f);
      const login = await f.team.signIn('bob', 'member-password-1', 'ip');
      const entered = deferred<void>();
      const release = deferred<void>();
      vi.spyOn(f.gateway, 'invoke').mockImplementation(async (request) => {
        f.methods(humanContext(f.human.humanId)).get({ slug: 'bobbot' });
        expect(request.method).toBe('memoryImage');
        entered.resolve();
        await release.promise;
        return { mime: 'image/png', dataBase64: Buffer.from(MARKER).toString('base64') };
      });
      const pending = fetch(
        `${http.origin}${TEAM_PATH}/api/botharness/memory/image?slug=bobbot&path=a.png`,
        { headers: { cookie: `botharness-member=${login.token}` } },
      );
      await entered.promise;
      if (kind) await f.revocations[kind]();
      release.resolve();
      const body = await (await pending).text();
      if (kind) expect(body).not.toContain(MARKER);
      else expect(body).toBe(MARKER);
      await cleanup();
    }
  });

  it('serves no attachment or media bytes on a member carrier', async () => {
    const f = await revocationFixture();
    const http = await memberHttp(f);
    const login = await f.team.signIn('bob', 'member-password-1', 'ip');
    for (const path of ['attachment', 'attachments', 'channel-attachment', 'local-media']) {
      const response = await fetch(`${http.origin}${TEAM_PATH}/api/botharness/${path}?id=1`, {
        headers: { cookie: `botharness-member=${login.token}` },
      });
      expect([response.status, await response.json()]).toEqual([
        403,
        { code: 'remote-access/denied' },
      ]);
    }
  });

  it('refuses push and Live Activity registration on a member device', async () => {
    const f = await revocationFixture();
    const { memberDeviceHost } = await import('./team-mode-fixtures.js');
    const host = await memberDeviceHost(f);
    const signed = await (await host.signIn({ password: 'member-password-1' })).json();
    for (const path of ['/push/register', '/push/test', '/activity/register'])
      expect(await (await host.post(path, { token: 'x' }, signed.credential)).json()).toEqual({
        code: 'remote-access/denied',
      });
  });

  it('wakes a waiting Session read when its caller disconnects', async () => {
    const f = await revocationFixture();
    const abort = new AbortController();
    const waiting = f.sessionLive.wait(
      's-bob',
      f.sessionLive.snapshot('s-bob').revision,
      60_000,
      abort.signal,
    );
    const aborted = once(abort.signal, 'abort');
    abort.abort();
    await aborted;
    await waiting;
  });
});
