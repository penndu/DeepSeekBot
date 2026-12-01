import { afterEach, expect, it, vi } from 'vitest';
import type { ConfinementStatus } from '../src/execution/linux-confinement.js';
import { MemberConfinement } from '../src/execution/member-confinement.js';
import { createTeamBridge } from '../src/features/team/bridge.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { deferred } from './deferred.js';
import { memberConfinementFixture } from './fixtures/member-confinement.js';
import { cleanup, enabledFixture } from './team-mode-fixtures.js';

afterEach(async () => {
  vi.useRealTimers();
  await cleanup();
});

const full: ConfinementStatus = {
  enforcement: 'full',
  filesystem: true,
  network: true,
  missing: [],
};

async function disabledFixture(probe: () => Promise<ConfinementStatus>) {
  const { team, root, human } = await enabledFixture();
  await team.setMode(owner, false);
  const { core, dsh } = memberConfinementFixture(root, false);
  const confinement = new MemberConfinement(core, dsh, probe);
  team.bindConfinement(
    () => confinement.status(),
    () => confinement.waitForStatus(),
  );
  return {
    team,
    ownerRead: () => createTeamBridge(owner, team).teamMode({}),
    memberRead: () => createTeamBridge(human, team).teamMode({}),
  };
}

it('waits for one shared probe on overlapping Owner reads with Team mode off', async () => {
  const pending = deferred<ConfinementStatus>();
  const probe = vi.fn(() => pending.promise);
  const { team, ownerRead, memberRead } = await disabledFixture(probe);
  await expect(memberRead()).resolves.toMatchObject({ ok: true, value: { enabled: false } });
  expect(team.mode(owner).confinement).toBeUndefined();
  expect(probe).not.toHaveBeenCalled();

  const first = ownerRead();
  const second = ownerRead();
  await vi.waitFor(() => expect(probe).toHaveBeenCalledOnce());
  pending.resolve(full);
  for (const read of [first, second, ownerRead()]) {
    await expect(read).resolves.toMatchObject({
      ok: true,
      value: { enabled: false, isolation: 'enforced', confinement: full },
    });
  }
  expect(probe).toHaveBeenCalledOnce();
});

it('answers an Owner status read after ten seconds when the probe is still pending', async () => {
  const pending = deferred<ConfinementStatus>();
  const probe = vi.fn(() => pending.promise);
  const { ownerRead } = await disabledFixture(probe);
  vi.useFakeTimers();
  let answered = false;
  const read = ownerRead().then((value) => {
    answered = true;
    return value;
  });
  await vi.advanceTimersByTimeAsync(9_999);
  expect(probe).toHaveBeenCalledOnce();
  expect(answered).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await expect(read).resolves.toMatchObject({
    ok: true,
    value: { enabled: false, isolation: 'trial' },
  });
  pending.resolve(full);
  await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(0);
});
