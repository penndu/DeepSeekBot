import fc from 'fast-check';
import { afterEach, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner, humanContext } from '../src/humans/context.js';
import { TeamError } from '../src/team-policy/error.js';
import { cleanup } from './team-mode-fixtures.js';
import { revocationFixture } from './team-revocation-fixtures.js';

afterEach(cleanup);

const who = fc.integer({ min: 0, max: 3 });
const step = fc.oneof(
  fc.record({ kind: fc.constant('remove' as const), actor: who, target: who }),
  fc.record({ kind: fc.constant('add' as const), actor: who, target: who }),
  fc.record({
    kind: fc.constant('visibility' as const),
    value: fc.constantFrom('private' as const, 'public' as const, 'roles' as const),
  }),
  fc.record({ kind: fc.constant('role' as const), target: who, held: fc.boolean() }),
  fc.record({ kind: fc.constant('active' as const), target: who, on: fc.boolean() }),
  fc.record({ kind: fc.constant('admin' as const), target: who }),
);

it(
  'keeps a removed Human out until a manager adds them, and never removes the Channel owner',
  { timeout: 120_000 },
  async () => {
    const f = await revocationFixture();
    const carol = humanContext((await f.team.createMember(owner, 'carol', 'Carol')).member.humanId);
    const people = [f.keeper, f.human, carol, owner];
    const access = f.team.channelAccess;
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 16 }), async (steps) => {
        for (const human of people.slice(0, 3)) {
          if (f.team.member(human.humanId)?.status !== 'active')
            await f.team.reactivate(owner, human.humanId);
          f.team.roles.set(owner, human.humanId, ['member']);
        }
        const { id } = f.channels.createGroup(f.keeper, { name: 'Room', members: [] });
        const out = new Set<string>();
        const attempt = (run: () => unknown): boolean => {
          try {
            run();
            return true;
          } catch (error) {
            if (error instanceof TeamError) return false;
            throw error;
          }
        };
        for (const next of steps) {
          if (next.kind === 'remove') {
            const target = people[next.target]!.humanId;
            if (attempt(() => access.removeMember(people[next.actor]!, id, target)))
              out.add(target);
          } else if (next.kind === 'add') {
            const actor = people[next.actor]!;
            const target = people[next.target]!.humanId;
            const manages = attempt(() => access.requireManage(actor, id));
            const selfJoin = actor.humanId === owner.humanId && target === owner.humanId;
            const wasOut = out.has(target);
            if (attempt(() => access.addMember(actor, id, target))) {
              if (wasOut) expect(manages || selfJoin).toBe(true);
              out.delete(target);
            }
          } else if (next.kind === 'visibility')
            attempt(() =>
              access.visibilitySet(
                f.keeper,
                id,
                next.value === 'roles'
                  ? { kind: 'roles', roleIds: [f.role.roleId] }
                  : { kind: next.value },
              ),
            );
          else if (next.kind === 'role') {
            const target = people[next.target]!.humanId;
            if (target !== owner.humanId)
              f.team.roles.set(owner, target, next.held ? ['member', f.role.roleId] : ['member']);
          } else if (next.kind === 'active') {
            const target = people[next.target]!.humanId;
            if (target !== owner.humanId && target !== f.keeper.humanId)
              await (next.on ? f.team.reactivate(owner, target) : f.team.deactivate(owner, target));
          } else attempt(() => access.adminsSet(f.keeper, id, [people[next.target]!.humanId]));
          for (const humanId of out) {
            expect(access.canRead(humanContext(humanId), id)).toBe(false);
            expect(access.canRead(humanContext(humanId), id, true)).toBe(false);
          }
          expect(out.has(f.keeper.humanId)).toBe(false);
          expect(attempt(() => access.requireManage(f.keeper, id))).toBe(true);
        }
      }),
      { numRuns: 30 },
    );
  },
);
