import { afterEach, expect, it } from 'vitest';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import type { HumanContext } from '../src/humans/context.js';
import { actors, cleanup } from './team-mode-fixtures.js';

afterEach(cleanup);

async function follow(f: Awaited<ReturnType<typeof actors>>, human: HumanContext) {
  const abort = new AbortController();
  const frames: unknown[] = [];
  const roster = f.live.followRoster(human, abort.signal)[Symbol.asyncIterator]();
  await roster.next();
  let ended = false;
  const done = (async () => {
    for (let next = await roster.next(); !next.done; next = await roster.next())
      frames.push(next.value);
    ended = true;
  })();
  return {
    signals: () =>
      frames.filter(
        (frame) =>
          typeof frame === 'object' &&
          frame !== null &&
          'change' in frame &&
          JSON.stringify(frame.change).includes('viewer-access'),
      ).length,
    ended: () => ended,
    close: async () => {
      abort.abort();
      await roster.return?.();
      await done;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it('tells only the member whose access changed, for a role grant, a permission edit and a removal', async () => {
  const f = await actors({ hostLive: true });
  const alice = humanContext(f.alice.member.humanId);
  const bob = f.human;
  const role = f.team.roles.create(owner, 'Reviewers', ['im.bind']).role;
  for (const human of [owner, alice, bob]) f.team.mode(human);
  const streams = {
    owner: await follow(f, owner),
    alice: await follow(f, alice),
    bob: await follow(f, bob),
  };
  const counts = () => ({
    owner: streams.owner.signals(),
    alice: streams.alice.signals(),
    bob: streams.bob.signals(),
  });
  try {
    f.team.roles.set(owner, alice.humanId, ['member', role.roleId]);
    await settle();
    expect(counts()).toEqual({ owner: 0, alice: 1, bob: 0 });
    expect(f.team.mode(alice).viewer.permissions).toContain('im.bind');

    f.team.roles.update(owner, role.roleId, { permissions: ['im.bind', 'models.configure'] });
    await settle();
    expect(counts()).toEqual({ owner: 0, alice: 2, bob: 0 });

    f.team.roles.update(owner, role.roleId, { name: 'Reviewers renamed' });
    f.team.roles.set(owner, bob.humanId, ['member']);
    await settle();
    expect(counts()).toEqual({ owner: 0, alice: 2, bob: 0 });

    f.team.mode(alice);
    const seen: string[][] = [];
    const stop = f.team.viewerAccess.on((ids) => seen.push([...ids]));
    f.team.roles.set(owner, alice.humanId, ['member']);
    stop();
    await settle();
    expect(seen).toEqual([[alice.humanId]]);
    expect(streams.alice.ended()).toBe(true);
    expect(f.team.mode(alice).viewer.permissions).not.toContain('im.bind');
  } finally {
    for (const stream of Object.values(streams)) await stream.close();
  }
});

it('tells a member about deactivation and the Host Owner transfer to both sides', async () => {
  const f = await actors();
  const alice = humanContext(f.alice.member.humanId);
  const created = await f.team.createMember(owner, 'next-owner', 'Next');
  const bob = humanContext(created.member.humanId);
  await f.team.changePassword(bob, created.initialPassword, 'next-password-1', false);
  for (const human of [owner, alice, bob]) f.team.mode(human);
  const seen: string[][] = [];
  const stop = f.team.viewerAccess.on((ids) => seen.push([...ids].sort()));
  try {
    await f.team.deactivate(owner, alice.humanId);
    expect(seen).toEqual([[alice.humanId]]);
    await f.team.transferOwner(owner, bob.humanId, 'owner-password-1');
    expect(seen.at(-1)).toEqual([owner.humanId, bob.humanId].sort());
  } finally {
    stop();
  }
});
