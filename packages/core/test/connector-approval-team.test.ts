import { afterEach, describe, expect, it, vi } from 'vitest';

import { attachOperationalModule } from '../src/database/owner.js';
import { humanContext, OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { commitOwnerTransfer } from '../src/team/member-lifecycle.js';
import { asks, BATCH, connectorFixture, runs, sendMail } from './connector-approval-fixtures.js';

const open: Array<{ close(): Promise<void> }> = [];
function fixture() {
  const f = connectorFixture();
  open.push(f);
  return f;
}
afterEach(async () => {
  for (const f of open.splice(0)) await f.close();
});

const one = () => ({ tools: [sendMail()] });

describe('Team authority', () => {
  async function team() {
    const f = fixture();
    await f.core.team.setOwnerPassword(OWNER_HUMAN_CONTEXT, 'owner-password-1');
    await f.core.team.setMode(OWNER_HUMAN_CONTEXT, true);
    const member = async (name: string) => {
      const created = await f.core.team.createMember(OWNER_HUMAN_CONTEXT, name, name);
      const human = humanContext(created.member.humanId);
      await f.core.team.changePassword(human, created.initialPassword, `${name}-password-1`);
      return human;
    };
    const alice = await member('alice');
    f.core.registry.create({ slug: 'team-bot', displayName: 'Team', ownerHumanId: alice.humanId });
    f.core.channels.getOrCreateDm(alice, 'team-bot', 'Team');
    const work = f.add('Work');
    f.service.grant('ada', work, 'write');
    return { ...f, work, alice, member };
  }

  it('drops the Host Owner’s rules when the Host changes hands, also after it comes back', async () => {
    const f = await team();
    await f.always(one());
    expect(f.live()).toHaveLength(1);
    await f.core.team.transferOwner(OWNER_HUMAN_CONTEXT, f.alice.humanId, 'owner-password-1');
    expect(f.live()).toEqual([]);
    commitOwnerTransfer(
      attachOperationalModule(f.core.operationalDatabase, 'team'),
      f.alice.humanId,
      OWNER_HUMAN_CONTEXT.humanId,
      '2026-12-01T09:00:00Z',
    );
    expect(f.core.team.approvals.connectorRuleScope('ada')).toBe(
      JSON.stringify([OWNER_HUMAN_CONTEXT.humanId, OWNER_HUMAN_CONTEXT.humanId]),
    );
    expect(f.live()).toEqual([]);
  });

  it('drops a rule when the Bot is transferred', async () => {
    const f = await team();
    const bob = await f.member('bob');
    const other = f.add('Team');
    f.service.grant('team-bot', other, 'write');
    const rules = f.core.toolRules;
    const scope = (owner: string) =>
      JSON.stringify([
        'base',
        'connector-action',
        'composio',
        'GMAIL_SEND_EMAIL',
        other,
        f.service.ruleAuthority('team-bot', other),
        JSON.stringify([owner, OWNER_HUMAN_CONTEXT.humanId]),
      ]);
    expect(f.core.team.approvals.connectorRuleScope('team-bot')).toBe(
      JSON.stringify([f.alice.humanId, OWNER_HUMAN_CONTEXT.humanId]),
    );
    attachOperationalModule(f.core.operationalDatabase, 'tool-approval-rules').transaction((db) =>
      rules.insertConnectors(db, [
        {
          botSlug: 'team-bot',
          role: 'orchestrator',
          scopeKey: scope(f.alice.humanId),
          toolName: 'connector:GMAIL_SEND_EMAIL',
          input: JSON.stringify({
            app: 'Gmail',
            action: 'Send email',
            account: 'Team',
            tool: 'google_gmail_send',
            savedBy: OWNER_HUMAN_CONTEXT.humanId,
          }),
        },
      ]),
    );
    expect(f.live('team-bot')).toHaveLength(1);
    await f.core.team.transfer(OWNER_HUMAN_CONTEXT, f.alice.humanId, bob.humanId);
    expect(f.live('team-bot')).toEqual([]);
  });

  it.each([
    'suspended',
    'deactivated and reactivated',
    'stripped of the role',
    'stripped of the role, before any revocation',
  ])('drops a rule when the member who saved it is %s', async (kind) => {
    const f = await team();
    const bob = await f.member('bob');
    const { role } = f.core.team.roles.create(OWNER_HUMAN_CONTEXT, 'Approver', [
      'approvals.opaqueTools',
    ]);
    f.core.team.roles.set(OWNER_HUMAN_CONTEXT, bob.humanId, [role.roleId]);
    expect(f.core.team.approvals.maySaveConnectorRule(bob, 'ada', BATCH)).toBe(true);
    attachOperationalModule(f.core.operationalDatabase, 'tool-approval-rules').transaction((db) =>
      f.core.toolRules.insertConnectors(db, [
        {
          botSlug: 'ada',
          role: 'orchestrator',
          scopeKey: JSON.stringify([
            JSON.stringify(['orchestrator', '/project', '/project']),
            'connector-action',
            'composio',
            'GMAIL_SEND_EMAIL',
            f.work,
            f.service.ruleAuthority('ada', f.work),
            f.core.team.approvals.connectorRuleScope('ada'),
          ]),
          toolName: 'connector:GMAIL_SEND_EMAIL',
          input: JSON.stringify({
            app: 'Gmail',
            action: 'Send email',
            account: 'Work',
            tool: BATCH,
            savedBy: bob.humanId,
          }),
        },
      ]),
    );
    await runs(f, one());
    if (kind === 'stripped of the role, before any revocation') {
      const reconcile = vi
        .spyOn(f.core.toolRules, 'reconcileConnectors')
        .mockImplementation(() => undefined);
      f.core.team.roles.set(OWNER_HUMAN_CONTEXT, bob.humanId, ['member']);
      await asks(f, one());
      reconcile.mockRestore();
    } else if (kind === 'suspended') await f.core.team.suspend(OWNER_HUMAN_CONTEXT, bob.humanId);
    else if (kind.startsWith('deactivated')) {
      await f.core.team.deactivate(OWNER_HUMAN_CONTEXT, bob.humanId);
      await f.core.team.reactivate(OWNER_HUMAN_CONTEXT, bob.humanId);
      f.core.team.roles.set(OWNER_HUMAN_CONTEXT, bob.humanId, [role.roleId]);
    } else f.core.team.roles.set(OWNER_HUMAN_CONTEXT, bob.humanId, ['member']);
    expect(f.live()).toEqual([]);
    await asks(f, one());
  });

  it('hides Always allow from a member who may not save it and refuses the answer', async () => {
    const f = await team();
    const result = f.invoke(one());
    const request = await f.card();
    const message = f.core.channels.message(request.channelId, request.messageId)!;
    const seen = f.core.team.approvals.project(OWNER_HUMAN_CONTEXT, message, request.channelId);
    expect(seen.toolApprovalRequest).toHaveProperty('connectorRule');
    expect(f.core.team.approvals.maySaveConnectorRule(f.alice, 'ada', BATCH)).toBe(false);
    expect(
      f.core.team.approvals.maySaveConnectorRule(
        { humanId: OWNER_HUMAN_CONTEXT.humanId, caller: 'bot' },
        'ada',
        BATCH,
      ),
    ).toBe(false);
    const may = vi.spyOn(f.core.team.approvals, 'maySaveConnectorRule').mockReturnValue(false);
    const hidden = f.core.team.approvals.project(OWNER_HUMAN_CONTEXT, message, request.channelId);
    expect(hidden.toolApprovalRequest).toHaveProperty('connectorAction');
    expect(hidden.toolApprovalRequest).not.toHaveProperty('connectorRule');
    expect(hidden.toolApprovalRequest).toMatchObject({ connectorRuleOff: 'authority' });
    const notice = f.core.team.approvals.offeredTo(OWNER_HUMAN_CONTEXT, request);
    expect(notice).not.toHaveProperty('connectorRule');
    expect(notice).toMatchObject({ connectorRuleOff: 'authority', input: request.input });
    may.mockRestore();
    expect(f.core.team.approvals.offeredTo(OWNER_HUMAN_CONTEXT, request)).toBe(request);
    vi.spyOn(f.core.team.approvals, 'requireRequest').mockImplementation(() => undefined);
    expect(await f.broker.decide(f.alice, 'ada', request.messageId, 'allowed-always-tool')).toBe(
      false,
    );
    expect(
      await f.broker.decide(
        { humanId: OWNER_HUMAN_CONTEXT.humanId, caller: 'bot' },
        'ada',
        request.messageId,
        'allowed-always-tool',
      ),
    ).toBe(false);
    expect(f.rules()).toEqual([]);
    await f.decide('rejected');
    await result;
  });
});
