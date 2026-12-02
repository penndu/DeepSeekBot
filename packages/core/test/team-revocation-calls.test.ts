import { Peer } from '@deepseek-ai/dsh-client-connection';
import { once } from 'node:events';
import { fetch } from 'undici';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { TEAM_PATH } from '../src/features/team/http.js';
import { createPersonaBotDeletions } from '../src/bots/deletion.js';
import { WorkspaceSpaces } from '../src/workspaces/spaces.js';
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

    it('lists only Sessions of Bots the member still owns when the titles are ready', async () => {
      for (const kind of [undefined, 'transferred', 'lowered'] as const) {
        const entered = deferred<void>();
        const release = deferred<void>();
        const f = await revocationFixture({
          bridge: {
            nativeSessions: {
              list: async () => [
                { sessionId: 's-bob', running: false, lastPromptAt: 1, updatedAt: 1 },
              ],
            } as never,
            readSessionTitles: async () => {
              entered.resolve();
              await release.promise;
              return new Map([['s-bob', MARKER]]);
            },
          },
        });
        const bob = await f.open('bob', carrier);
        const pending = bob.call('sessionList', { queryVersion: 1 });
        await entered.promise;
        if (kind) await f.revocations[kind]();
        release.resolve();
        const { body } = await pending;
        if (kind === 'transferred') {
          for (const text of [MARKER, 's-bob', 'bobbot', 'Bob Bot'])
            expect(body).not.toContain(text);
        } else if (carrier !== 'encrypted' || kind === undefined) expect(body).toContain(MARKER);
        await cleanup();
      }
    });

    it('refuses Channel media resolved while a revocation commits', async () => {
      for (const kind of [
        undefined,
        'removed',
        'lowered',
        'role-deleted',
        'deactivated',
      ] as const) {
        const entered = deferred<void>();
        const release = deferred<void>();
        const f = await revocationFixture({
          named: kind === 'removed',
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
        'removed',
        'lowered',
        'role-deleted',
        'deactivated',
        'team-off',
      ] as const) {
        const f = await revocationFixture({ named: kind === 'removed' });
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

  it.each([
    ['approvalReviewerModel', {}],
    ['botApprovalReviewerModel', { slug: 'bobbot' }],
  ] as const)(
    'refuses %s when the reviewer grant is lost before the reply',
    async (method, args) => {
      for (const revoke of [false, true]) {
        const f = await revocationFixture();
        const { role } = f.team.roles.create(owner, 'Reviewer', ['approvals.reviewer']);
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
        const pending = bob.call(method, args);
        await entered.promise;
        if (revoke) f.team.roles.update(owner, role.roleId, { permissions: [] });
        release.resolve();
        const { body } = await pending;
        if (revoke) expect(body).toContain('permission-required');
        else expect(body).not.toContain('permission-required');
        await cleanup();
      }
    },
  );

  it('still answers the change that ends the caller’s own access', async () => {
    const f = await revocationFixture();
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
    const off = await bob.call('teamModeSet', { enabled: false });
    expect(off.status).toBe(200);
    expect(off.body).toContain('"ok":true');
    expect((await bob.call('teamMode', {})).status).toBe(401);
  });

  const accepted = (answer: { status: number; body: string }) => {
    expect(answer.status).toBe(200);
    expect(answer.body).toContain('"ok":true');
  };

  describe.each(['browser', 'device'] as const)('own changes over %s', (carrier) => {
    it('answers a member who removes their own access to a Channel', async () => {
      const f = await revocationFixture();
      const { role } = f.team.roles.create(owner, 'Channel manager', ['channels.manageAll']);
      f.team.roles.set(owner, f.human.humanId, [role.roleId, 'member']);
      const room = f.channels.createGroup(owner, { name: 'Open room', members: [] });
      f.team.channelAccess.visibilitySet(owner, room.id, { kind: 'public' });
      const bob = await f.open('bob', carrier);
      expect(f.team.channelAccess.canRead(f.human, room.id, true)).toBe(true);
      accepted(
        await bob.call('channelVisibilitySet', {
          channelId: room.id,
          visibility: { kind: 'private' },
        }),
      );
      expect(f.team.channelAccess.canRead(f.human, room.id)).toBe(false);
    });

    it('answers a member who deletes their own Bot and offers no Group deletion', async () => {
      let deletions: ReturnType<typeof createPersonaBotDeletions> | undefined;
      const f = await revocationFixture({
        bridge: {
          deletions: {
            confirm: (slug: string, token: string, eraseMemory: boolean) =>
              deletions!.confirm(slug, token, eraseMemory),
          } as never,
        },
      });
      deletions = createPersonaBotDeletions({
        database: f.db,
        registry: f.registry,
        dependencies: () => ({
          sessions: [],
          workspaces: [],
          grants: [],
          identities: [],
          channels: [],
        }),
        allWorkspacePaths: () => [],
        stop: async () => {},
      });
      const bob = await f.open('bob', carrier);
      accepted(
        await bob.call('deletionConfirm', {
          slug: 'bobbot',
          token: deletions.preview('bobbot').token,
          eraseMemory: false,
        }),
      );
      expect(f.registry.get('bobbot')).toBeUndefined();
      const group = await bob.call('channelGroupDelete', { channelId: f.group.id });
      expect(group.body).toContain('remote-access/denied');
    });

    it('answers model, subscription account, shared folder and Channel Bot changes', async () => {
      const removed: string[] = [];
      const f = await revocationFixture({
        bridge: {
          modelPresets: {
            delete(id: string) {
              removed.push(id);
              return true;
            },
          } as never,
          routingGroups: {
            delete(id: string) {
              removed.push(id);
              return { id };
            },
          } as never,
          engineAccounts: {
            async removeAccount(id: string) {
              removed.push(id);
              return null;
            },
          } as never,
        },
      });
      const { role } = f.team.roles.create(owner, 'Source manager', [
        'models.configure',
        'modelSources.manage',
        'workspaces.manageShared',
      ]);
      f.team.roles.set(owner, f.human.humanId, [role.roleId, f.role.roleId, 'member']);
      const spaces = new WorkspaceSpaces(f.database, f.root, f.team.roles);
      vi.spyOn(f.team, 'spaces', 'get').mockReturnValue(spaces);
      const space = spaces.create(f.human, 'Shared files', { kind: 'everyone' });
      const room = f.channels.createGroup(f.human, { name: 'Bob room', members: ['bobbot'] });
      f.team.channelAccess.addMember(f.human, room.id, f.keeper.humanId);
      const bob = await f.open('bob', carrier);

      accepted(
        await bob.call('modelPresetDelete', { id: 'preset', expectedRevision: 1, confirmed: true }),
      );
      accepted(await bob.call('modelGroupDelete', { id: 'group', expectedRevision: 1 }));
      accepted(
        await bob.call('engineAccountRemove', {
          id: 'account',
          expectedRevision: 1,
          confirm: true,
        }),
      );
      expect(removed).toEqual(['preset', 'group', 'account']);
      accepted(
        await bob.call('spaceUpdate', {
          spaceId: space.spaceId,
          audience: { kind: 'members', humanIds: [f.keeper.humanId] },
        }),
      );
      expect(spaces.list(owner).find(({ spaceId }) => spaceId === space.spaceId)).toMatchObject({
        audience: { kind: 'members', humanIds: [f.keeper.humanId] },
      });
      accepted(
        await bob.call('channelBotSettings', {
          channelId: room.id,
          botSlug: 'bobbot',
          change: { kind: 'block', humanId: f.keeper.humanId, blocked: true },
        }),
      );
      expect(f.team.channelBots.view(f.human, room.id).bots[0]?.blockedHumanIds).toEqual([
        f.keeper.humanId,
      ]);
    });

    it('answers role, visibility, archive, Grant and shared folder changes', async () => {
      const archived: boolean[] = [];
      const revoked: string[] = [];
      const f = await revocationFixture({
        bridge: {
          runtime: {
            getAssignment: () => ({ sessionId: 's-bob' }),
            async setAssignmentArchived(_slug: string, _id: string, value: boolean) {
              archived.push(value);
              return { outcome: 'archived' };
            },
          } as never,
          grants: {
            revoke(_slug: string, id: string) {
              revoked.push(id);
              return { id };
            },
          } as never,
        },
      });
      const { role } = f.team.roles.create(owner, 'Manager', [
        'members.manage',
        'roles.manage',
        'workspaces.manageShared',
        'bots.createPublic',
        'dm.humans',
      ]);
      f.team.roles.set(owner, f.human.humanId, [role.roleId, f.role.roleId, 'member']);
      const spaces = new WorkspaceSpaces(f.database, f.root, f.team.roles);
      vi.spyOn(f.team, 'spaces', 'get').mockReturnValue(spaces);
      const space = spaces.create(f.human, 'Shared files', { kind: 'everyone' });
      const bob = await f.open('bob', carrier);

      const self = await bob.call('memberRolesSet', {
        humanId: f.human.humanId,
        roleIds: ['member'],
      });
      expect(self.body).toContain('permission-required');
      expect(f.team.member(f.human.humanId)?.roleIds).toContain(role.roleId);
      accepted(
        await bob.call('memberRolesSet', { humanId: f.keeper.humanId, roleIds: ['member'] }),
      );
      expect(f.team.member(f.keeper.humanId)?.roleIds).toEqual(['member']);
      accepted(
        await bob.call('botVisibilitySet', {
          slug: 'bobbot',
          visibility: { kind: 'public', audience: { kind: 'everyone' } },
          confirm: true,
        }),
      );
      accepted(
        await bob.call('botVisibilitySet', {
          slug: 'bobbot',
          visibility: { kind: 'private' },
          confirm: true,
        }),
      );
      expect(f.team.bots.view(f.human, 'bobbot').visibility).toEqual({ kind: 'private' });
      accepted(
        await bob.call('sessionArchiveSet', {
          slug: 'bobbot',
          sessionId: 's-bob',
          archived: true,
        }),
      );
      expect(archived).toEqual([true]);
      accepted(await bob.call('grantRevoke', { slug: 'bobbot', grantId: 'grant-1' }));
      expect(revoked).toEqual(['grant-1']);
      accepted(await bob.call('spaceDelete', { spaceId: space.spaceId, confirm: true }));
      expect(spaces.list(owner).some(({ spaceId }) => spaceId === space.spaceId)).toBe(false);
    });
  });

  it.each(['browser', 'device'] as const)(
    'keeps one message when a send over %s is repeated with its message id',
    async (carrier) => {
      const admitted: string[] = [];
      const f = await revocationFixture({
        bridge: {
          runtime: {
            admitGroupMessage: (_channelId: string, messageId: string) => admitted.push(messageId),
          } as never,
        },
      });
      const bob = await f.open('bob', carrier);
      const invoke = f.gateway.invoke.bind(f.gateway);
      const entered = deferred<void>();
      const release = deferred<void>();
      const held = vi.spyOn(f.gateway, 'invoke').mockImplementation(async (request) => {
        const value = await invoke(request);
        entered.resolve();
        await release.promise;
        return value;
      });
      const messageId = 'human-00000000-0000-4000-8000-000000000001';
      const args = { channelId: f.group.id, body: 'saved once', messageId };
      const pending = bob.call('channelSend', args);
      await entered.promise;
      f.team.roles.set(owner, f.human.humanId, ['member']);
      await f.team.accessSettled();
      release.resolve();
      expect((await pending).body).toContain('remote-access/denied');
      held.mockRestore();
      expect((await bob.call('channelSend', args)).body).toContain('remote-access/denied');
      f.team.roles.set(owner, f.human.humanId, [f.role.roleId, 'member']);
      const repeated = await bob.call('channelSend', args);
      accepted(repeated);
      expect(repeated.body).toContain(messageId);
      expect((await bob.call('channelSend', { ...args, body: 'something else' })).body).toContain(
        'invalid-input',
      );
      const saved = f.channels.readMessages(f.group.id);
      expect(saved.map(({ id, body }) => [id, body])).toEqual([[messageId, 'saved once']]);
      expect(admitted).toEqual([messageId]);
    },
  );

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

describe('a Host Owner Session read pending while its Peer ends', () => {
  it.each([false, true])('answers only a live Peer, ended=%s', async (ended) => {
    const f = await revocationFixture();
    f.ownership.claim({
      sessionId: 's-owner',
      botSlug: 'ownerbot',
      rootRole: 'orchestrator',
      at: '2026-11-14T00:00:00.000Z',
    });
    const peer = new Peer(f.ctx, { principal: { kind: 'owner' } });
    const other = new Peer(f.ctx, { principal: { kind: 'owner' } });
    const read = (from: Peer) =>
      f.gateway
        .invoke({
          namespace: 'botharness',
          method: 'sessionLive',
          args: {
            slug: 'ownerbot',
            sessionId: 's-owner',
            after: f.sessionLive.snapshot('s-owner').revision,
          },
          peer: from,
          signal: new AbortController().signal,
        })
        .then(
          (value) => JSON.stringify(value),
          (error: unknown) => JSON.stringify(f.gateway.wireStream.failure(error)),
        );
    const started = Date.now();
    const pending = read(peer);
    const kept = read(other);
    await pause(100);
    if (ended) {
      await peer.dispose();
      f.speak('s-owner', MARKER);
      const answer = await pending;
      expect(answer).not.toContain(MARKER);
      expect(Date.now() - started).toBeLessThan(5_000);
      expect(answer).toBe(await read(peer));
      expect(answer).toContain('gateway/peer-disposed');
      expect(answer).not.toContain('items');
    } else {
      f.speak('s-owner', MARKER);
      expect(await pending).toContain(MARKER);
    }
    expect(await kept).toContain(MARKER);
  });
});
