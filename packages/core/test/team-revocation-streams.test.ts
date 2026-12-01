import { request } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { TEAM_PATH } from '../src/features/team/http.js';
import { cleanup, memberHttp } from './team-mode-fixtures.js';
import { CARRIERS, pause, revocationFixture } from './team-revocation-fixtures.js';

afterEach(cleanup);

const REVOCATIONS = [
  'lowered',
  'role-deleted',
  'deactivated',
  'suspended',
  'team-off',
  'signed-out',
] as const;

describe('member streams open across a revocation', { timeout: 60_000 }, () => {
  describe.each(CARRIERS)('%s', (carrier) => {
    describe.each(['followRoster', 'followChannel'] as const)('%s', (method) => {
      it.each(REVOCATIONS)('carries nothing after %s and everything to others', async (kind) => {
        const f = await revocationFixture();
        const args = method === 'followChannel' ? { channelId: f.group.id, limit: 5 } : {};
        const [bob, alice] = await Promise.all([f.open('bob', carrier), f.open('alice', carrier)]);
        const lost = await bob.follow(method, args);
        const kept = await alice.follow(method, args);
        await vi.waitFor(
          () => {
            expect(lost.text()).not.toBe('');
            expect(kept.text()).not.toBe('');
          },
          { timeout: 10_000 },
        );
        await pause(300);
        await f.post('m-shared', 'shared-before');
        await vi.waitFor(
          () => {
            expect(lost.text()).toContain('shared-before');
            expect(kept.text()).toContain('shared-before');
          },
          { timeout: 10_000 },
        );
        const before = lost.text().length;
        await f.revocations[kind]();
        const bodies: string[] = [];
        for (let index = 0; index < 4; index += 1) {
          bodies.push(`lost-body-${String(index)}`);
          await f.post(`m-lost-${String(index)}`, `lost-body-${String(index)}`);
        }
        f.channels.rename(owner, f.group.id, 'Renamed afterwards');
        if (kind === 'team-off' || carrier === 'encrypted') await pause(1500);
        else if (method === 'followRoster' && kind !== 'lowered' && kind !== 'role-deleted')
          await pause(400);
        else await pause(400);
        const after = lost.text().slice(before);
        for (const text of [...bodies, 'm-lost-', 'Renamed afterwards', 'shared-before'])
          expect(after).not.toContain(text);
        if (kind === 'deactivated' || kind === 'suspended' || kind === 'signed-out') {
          const history = kept.text();
          if (method === 'followRoster') expect(history).toContain(bodies.at(-1));
          else {
            const positions = bodies.map((body) => history.indexOf(body));
            expect(positions.every((position) => position >= 0)).toBe(true);
            expect(positions).toEqual([...positions].sort((a, b) => a - b));
          }
        }
        if (kind === 'lowered' || kind === 'role-deleted') {
          const again = await alice.follow(method, args);
          await vi.waitFor(() => expect(again.text()).not.toBe(''), { timeout: 10_000 });
          await pause(300);
          await f.post('m-kept', 'kept-body');
          await vi.waitFor(() => expect(again.text()).toContain('kept-body'), { timeout: 10_000 });
        }
      });
    });

    it('drops messages and reads committed on either side of the revocation', async () => {
      const f = await revocationFixture();
      const bob = await f.open('bob', carrier);
      const alice = await f.open('alice', carrier);
      const roster = await bob.follow('followRoster', {});
      const channel = await bob.follow('followChannel', { channelId: f.group.id, limit: 5 });
      const kept = await alice.follow('followChannel', { channelId: f.group.id, limit: 5 });
      await vi.waitFor(
        () => {
          for (const stream of [roster, channel, kept]) expect(stream.text()).not.toBe('');
        },
        { timeout: 10_000 },
      );
      await pause(300);
      const commits = [f.post('edge-1', 'edge-before-1'), f.post('edge-2', 'edge-before-2')];
      await Promise.all(commits);
      f.team.roles.set(owner, f.human.humanId, ['member']);
      const committedAt = { roster: roster.text().length, channel: channel.text().length };
      await Promise.all([f.post('edge-3', 'edge-after-1'), f.post('edge-4', 'edge-after-2')]);
      await f.team.accessSettled();
      await pause(600);
      for (const text of ['edge-after-1', 'edge-after-2', 'edge-3', 'edge-4']) {
        expect(roster.text().slice(committedAt.roster)).not.toContain(text);
        expect(channel.text().slice(committedAt.channel)).not.toContain(text);
      }
      const fresh = await alice.follow('followChannel', { channelId: f.group.id, limit: 20 });
      await vi.waitFor(() => expect(fresh.text()).toContain('edge-after-2'), { timeout: 10_000 });
      expect(fresh.text()).toContain('edge-before-1');
    });

    it('leaves no title, sender, unread count or notification in later reads', async () => {
      const f = await revocationFixture();
      const bob = await f.open('bob', carrier);
      const alice = await f.open('alice', carrier);
      const reads = [
        ['channels', {}],
        ['channelUnreadCounts', {}],
        ['humanAttention', { category: 'unread' }],
        ['humanAttention', { category: 'replies' }],
        ['humanAttentionStatus', { messageCounts: true }],
        ['messageSearch', { text: 'private-plan' }],
      ] as const;
      await f.revocations.lowered();
      await vi.waitFor(
        async () => expect((await bob.call('channelUnreadCounts', {})).status).toBe(200),
        { timeout: 10_000 },
      );
      const baseline = new Map<number, string>();
      for (const [index, [method, args]] of reads.entries())
        baseline.set(index, (await bob.call(method, args)).body);
      await f.post('n-1', 'private-plan one');
      await f.post('n-2', 'private-plan two');
      for (const [index, [method, args]] of reads.entries())
        expect((await bob.call(method, args)).body, method).toBe(baseline.get(index));
      expect((await alice.call('messageSearch', { text: 'private-plan' })).body).toContain(
        'private-plan two',
      );
      expect((await alice.call('channelUnreadCounts', {})).body).toContain(f.group.id);
    });

    it('ends Activity for a Bot that was transferred away', async () => {
      const f = await revocationFixture();
      const bob = await f.open('bob', carrier);
      const activity = await bob.follow('followActivity', {});
      await vi.waitFor(() => expect(activity.text()).toContain('bobbot'), { timeout: 10_000 });
      await pause(300);
      const before = activity.text().length;
      await f.revocations.transferred();
      for (const count of [1, 2, 3]) {
        f.states.setQuestionCount('bobbot', count);
        await pause(20);
      }
      await pause(500);
      expect(activity.text().slice(before)).not.toContain('bobbot');
    });
  });

  it.each([undefined, 'lowered', 'role-deleted', 'deactivated', 'suspended', 'team-off'] as const)(
    'drops an event resolved between polls when access is %s',
    async (kind) => {
      const f = await revocationFixture();
      const http = await memberHttp(f);
      const login = await f.team.signIn('bob', 'member-password-1', 'ip');
      const cookie = `botharness-member=${login.token}`;
      const wire = async (command: unknown) => (await http.wire(cookie, command)).json();
      const next = { op: 'stream-next', id: 1 };
      await wire({
        op: 'stream-open',
        id: 1,
        endpoint: 'botharness/followRoster',
        payload: { args: {} },
      });
      const real = globalThis.setTimeout;
      const timers = vi
        .spyOn(globalThis, 'setTimeout')
        .mockImplementation(((run: () => void, ms?: number, ...rest: []) =>
          real(run, ms === 20_000 ? 300 : ms, ...rest)) as typeof setTimeout);
      for (;;) if ((await wire(next)).pending) break;
      timers.mockRestore();
      await f.post('parked', 'parked-body');
      await pause(50);
      const body = JSON.stringify(next);
      const answer = await new Promise<string>((resolve, reject) => {
        const pending = request(
          `${http.origin}${TEAM_PATH}/__share/rpc`,
          {
            method: 'POST',
            headers: {
              cookie,
              'content-type': 'application/json',
              'content-length': body.length,
            },
          },
          (response) => {
            let text = String(response.statusCode);
            response.on('data', (data) => (text += String(data)));
            response.on('end', () => resolve(text));
          },
        );
        pending.on('error', reject);
        pending.write(body.slice(0, 5));
        setTimeout(() => {
          void (async () => {
            if (kind) await f.revocations[kind]();
            await pause(50);
            pending.end(body.slice(5));
          })().catch(reject);
        }, 100);
      });
      if (!kind) expect(answer).toContain('parked-body');
      else {
        for (const text of ['parked', f.group.id, 'ownerbot', 'Sender Marker'])
          expect(answer).not.toContain(text);
        const fresh = await http.wire(cookie, next);
        expect(answer).toBe(String(fresh.status) + (await fresh.text()));
      }
    },
  );

  it('drops a resolved event from a deleted Channel and continues with the next one', async () => {
    const f = await revocationFixture();
    const http = await memberHttp(f);
    const login = await f.team.signIn('bob', 'member-password-1', 'ip');
    const cookie = `botharness-member=${login.token}`;
    const wire = async (command: unknown) => (await http.wire(cookie, command)).json();
    const other = f.channels.createGroup(owner, { name: 'Open room', members: ['ownerbot'] });
    f.team.channelAccess.visibilitySet(owner, other.id, { kind: 'public' });
    const open = await wire({
      op: 'stream-open',
      id: 1,
      endpoint: 'botharness/followRoster',
      payload: { args: {} },
    });
    expect(open).toEqual({});
    const real = globalThis.setTimeout;
    const timers = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation(((run: () => void, ms?: number, ...rest: []) =>
        real(run, ms === 20_000 ? 300 : ms, ...rest)) as typeof setTimeout);
    for (;;) if ((await wire({ op: 'stream-next', id: 1 })).pending) break;
    timers.mockRestore();
    await f.post('gone', 'gone-body');
    await pause(50);
    f.database.transaction(
      (db) =>
        db
          .prepare(
            "UPDATE channel_records SET record_json = json_set(record_json, '$.deletedAt', 'now') WHERE channel_id = ?",
          )
          .run(f.group.id),
      ['channel'],
    );
    const pending = wire({ op: 'stream-next', id: 1 });
    await pause(50);
    await f.post('stays', 'stays-body', other.id);
    let text = JSON.stringify(await pending);
    for (let polls = 0; polls < 5 && !text.includes('stays-body'); polls += 1)
      text += JSON.stringify(await wire({ op: 'stream-next', id: 1 }));
    expect(text).toContain('stays-body');
    expect(text).not.toContain('gone');
  });

  it('keeps a named Human in a private Channel until the member loses access', async () => {
    const f = await revocationFixture();
    const closed = f.channels.createGroup(owner, { name: 'Named room', members: ['ownerbot'] });
    for (const { humanId } of [f.human, f.keeper])
      f.team.channelAccess.addMember(owner, closed.id, humanId);
    f.team.roles.set(owner, f.human.humanId, ['member']);
    await f.team.accessSettled();
    expect(f.team.channelAccess.canRead(f.human, closed.id, true)).toBe(true);
    const bob = await f.open('bob', 'browser');
    const alice = await f.open('alice', 'browser');
    const args = { channelId: closed.id, limit: 5 };
    const lost = await bob.follow('followChannel', args);
    const kept = await alice.follow('followChannel', args);
    await pause(400);
    await f.revocations.deactivated();
    await f.post('named', 'named-body', closed.id);
    await vi.waitFor(() => expect(kept.text()).toContain('named-body'));
    expect(lost.text()).not.toContain('named-body');
    expect(humanContext(f.human.humanId)).toEqual(f.human);
  });
});
