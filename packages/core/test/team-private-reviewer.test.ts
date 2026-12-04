import { afterEach, expect, it, vi } from 'vitest';
import { createCore } from '../src/plugin.js';
import { createBridgeMethodsForHumans } from '../src/bridge/methods.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { TeamService } from '../src/team/service.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { createTempRoot } from './helpers.js';
import { createTestRosterStore } from './roster-fixture.js';

const alice = humanContext('alice');
const bob = humanContext('bob');
const closes: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of closes.splice(0).reverse()) await close();
});

function fixture() {
  const core = createCore({
    dshHome: createTempRoot('team-private-reviewer-'),
    agents: {
      async runOrchestrator() {},
      async runAssignment() {},
      requestAssignment() {
        throw new Error('unexpected-assignment');
      },
      async close() {},
    },
  });
  closes.push(async () => {
    await core.runtime.close();
    core.operationalDatabase.close();
  });
  const database = attachOperationalModule(core.operationalDatabase, 'team');
  database.transaction((db) => {
    for (const human of [alice, bob]) {
      db.prepare("INSERT INTO humans VALUES (?, ?, 'active', ?)").run(
        human.humanId,
        human.humanId,
        new Date().toISOString(),
      );
      db.prepare("INSERT INTO human_roles VALUES (?, 'member')").run(human.humanId);
    }
    db.prepare('UPDATE team_settings SET enabled = 1').run();
  });
  const team = new TeamService(database, core.channels, {
    ensureTob: (human) => core.tob.ensure(human),
  });
  const roster = createTestRosterStore({ database: core.operationalDatabase });
  for (const human of [alice, bob]) {
    core.team.spaces.ensureAccount(human.humanId);
    const slug = human.humanId + '-bot';
    expect(core.registry.create({ slug, displayName: slug, ownerHumanId: human.humanId }).ok).toBe(
      true,
    );
  }
  return { core, team, roster };
}

it.each(['botApprovalReviewerModel', 'botApprovalReviewerModelSet'] as const)(
  'refuses %s by permission before existence and by Bot once the permission is granted',
  async (method) => {
    const f = fixture();
    const approvalReviewer = {
      model: vi.fn(() => ({ kind: 'bot' as const })),
      setModel: vi.fn(),
      override: vi.fn(() => null),
      setOverride: vi.fn(),
    };
    const methods = createBridgeMethodsForHumans({
      ...f.core,
      team: f.team,
      roster: f.roster,
      approvalReviewer,
    });
    const call = (slug: string) => methods(bob)[method]({ slug, model: 'bot' });
    const untouched = () => {
      for (const access of Object.values(approvalReviewer)) expect(access).not.toHaveBeenCalled();
      expect(f.core.registry.retainedRecordBody('alice-bot')).toBe(before);
    };
    const before = f.core.registry.retainedRecordBody('alice-bot');
    const foreign = await call('alice-bot');
    expect(foreign).toEqual({
      ok: false,
      error: {
        code: 'permission-required',
        message: 'permission-required',
        details: { permission: 'approvals.reviewer' },
      },
    });
    expect(JSON.stringify(await call('missing-bot'))).toBe(JSON.stringify(foreign));
    untouched();

    const { role } = f.team.roles.create(owner, 'Reviewers', ['approvals.reviewer']);
    f.team.roles.set(owner, bob.humanId, ['member', role.roleId]);
    const granted = await call('alice-bot');
    expect(granted).toEqual({
      ok: false,
      error: { code: 'bot-not-found', message: 'bot-not-found' },
    });
    expect(JSON.stringify(await call('missing-bot'))).toBe(JSON.stringify(granted));
    untouched();
    expect(await call('bob-bot')).toMatchObject({ ok: true });
  },
);
