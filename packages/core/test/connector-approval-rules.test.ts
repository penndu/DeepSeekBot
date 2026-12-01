import { afterEach, describe, expect, it, vi } from 'vitest';

import { attachOperationalModule } from '../src/database/owner.js';
import { commitOwnerTransfer } from '../src/team/member-lifecycle.js';
import { humanContext, OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import {
  BATCH,
  connectorFixture,
  sendMail,
  type ConnectorFixtureOptions,
} from './connector-approval-fixtures.js';

const open: Array<{ close(): Promise<void> }> = [];
function fixture(options: ConnectorFixtureOptions = {}) {
  const f = connectorFixture(options);
  open.push(f);
  return f;
}
afterEach(async () => {
  for (const f of open.splice(0)) await f.close();
});

function granted() {
  const f = fixture();
  const work = f.add('Work');
  f.service.grant('ada', work, 'write');
  return { ...f, work };
}

const batch = (...tools: unknown[]) => ({ tools });
const one = (extra?: Record<string, unknown>, body?: string) => batch(sendMail(extra, body));
const draft = (extra: Record<string, unknown> = {}) => ({
  tool_slug: 'GMAIL_CREATE_EMAIL_DRAFT',
  arguments: { recipient_email: 'ann@example.com', subject: 'Draft', body: 'Hi' },
  ...extra,
});

async function asks(f: ReturnType<typeof fixture>, args: unknown, call = {}) {
  const before = f.dispatched.mock.calls.length;
  const result = f.invoke(args, call);
  const request = await f.card();
  expect(f.dispatched).toHaveBeenCalledTimes(before);
  await f.broker.decide(
    OWNER_HUMAN_CONTEXT,
    f.core.ownership.resolve(request.sessionId)!.botSlug,
    request.messageId,
    'rejected',
  );
  expect(await result).toBeInstanceOf(Error);
  expect(f.dispatched).toHaveBeenCalledTimes(before);
  return request;
}

async function runs(f: ReturnType<typeof fixture>, args: unknown, call = {}) {
  expect(await f.invoke(args, call)).toBe('ran');
  expect(f.pending()).toEqual([]);
}

describe('Always allow for connector calls', () => {
  it('offers the exact action and account, saves one rule and runs the next call without a card', async () => {
    const f = granted();
    const result = f.invoke(one());
    const request = await f.card();
    expect(request).toMatchObject({
      allowAlways: false,
      externalDecision: 'web-only',
      connectorRule: {
        actions: [
          {
            app: 'Gmail',
            action: 'Send email',
            verb: 'send-email',
            account: 'Work',
            provider: 'composio',
            identity: 'Work@example.com',
          },
        ],
      },
    });
    expect(
      await f.methods.toolApprovalDecide({
        channelId: request.channelId,
        messageId: request.messageId,
        outcome: 'allowed-always-tool',
      }),
    ).toMatchObject({ ok: true });
    expect(await result).toBe('ran');
    expect(f.live()).toMatchObject([
      {
        botSlug: 'ada',
        role: 'orchestrator',
        kind: 'exact',
        toolName: 'connector:GMAIL_SEND_EMAIL',
        autoApprovedCount: 0,
        connector: { app: 'Gmail', action: 'Send email', verb: 'send-email', account: 'Work' },
      },
    ]);
    await runs(f, one({}, 'A different body to the same action'));
    await runs(f, one({ account: 'Work' }));
    expect(f.live()[0]!.autoApprovedCount).toBe(2);
    expect(f.methods.toolApprovalRules({ slug: 'ada' })).toMatchObject({
      ok: true,
      value: { rules: [{ connector: { account: 'Work' } }] },
    });
  });

  it('never covers another action, account, Bot, role or folder scope', async () => {
    const f = granted();
    const home = f.add('Home');
    f.service.grant('ada', home, 'write');
    expect(await f.always(one({ account: 'Work' }))).toEqual({ accepted: true, result: 'ran' });
    await runs(f, one({ account: 'ca_Work' }));

    await asks(f, batch(draft({ account: 'Work' })));
    await asks(f, one({ account: 'Home' }));

    f.claim('assignment', { rootRole: 'assignment' });
    await asks(f, one({ account: 'Work' }), { sessionId: 'assignment' });

    f.service.grant('grace', f.work, 'write');
    f.claim('grace-main', { botSlug: 'grace' });
    const other = f.invoke(one({ account: 'Work' }), { sessionId: 'grace-main' });
    await vi.waitFor(() => expect(f.broker.requests('grace')).toHaveLength(1));
    f.broker.closeSessions(['grace-main']);
    expect(await other).toBeInstanceOf(Error);

    f.scopes.base = '/another-grant';
    await asks(f, one({ account: 'Work' }));
    f.scopes.base = '/project';
    await runs(f, one({ account: 'Work' }));
  });

  it('keeps a rule for another Session of the same root role and scope', async () => {
    const f = granted();
    await f.always(one());
    f.claim('schedule');
    await runs(f, one(), { sessionId: 'schedule' });
  });

  it('treats a directly named Composio tool like the same action in a batch', async () => {
    const f = granted();
    await f.always(one());
    await runs(f, sendMail().arguments, { name: 'mcp__composio__GMAIL_SEND_EMAIL' });
    await asks(f, draft().arguments, { name: 'mcp__composio__GMAIL_CREATE_EMAIL_DRAFT' });
  });

  it('uses Assignment rules only inside the Assignment role', async () => {
    const f = granted();
    f.claim('assignment', { rootRole: 'assignment' });
    const result = f.invoke(one(), { sessionId: 'assignment' });
    const request = await f.card();
    expect(
      await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, 'allowed-always-tool'),
    ).toBe(true);
    expect(await result).toBe('ran');
    await runs(f, one(), { sessionId: 'assignment' });
    await asks(f, one());
  });

  it('keeps an Assignment ceiling: a rule never raises access', async () => {
    const f = granted();
    f.claim('assignment', { rootRole: 'assignment' });
    const write = { sessionId: 'assignment' };
    const result = f.invoke(one(), write);
    const request = await f.card();
    await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, 'allowed-always-tool');
    expect(await result).toBe('ran');
    const read = {
      sessionId: 'assignment',
      scope: { sessionId: 'assignment', ceiling: [`connector.account:${f.work}.read` as never] },
    };
    expect(await f.invoke(one(), read)).toBeInstanceOf(Error);
    expect(f.pending()).toEqual([]);
    expect(f.dispatched).toHaveBeenCalledOnce();
  });
});

describe('connector batches', () => {
  it('lists every action that would ask and saves exactly those', async () => {
    const f = granted();
    const home = f.add('Home');
    f.service.grant('ada', home, 'write');
    const mixed = batch(
      { tool_slug: 'GMAIL_LIST_THREADS', arguments: {}, account: 'Home' },
      sendMail({ account: 'Work' }),
      sendMail({ account: 'Home' }),
      draft({ account: 'Work' }),
      sendMail({ account: 'ca_Work' }),
    );
    const result = f.invoke(mixed);
    const request = await f.card();
    expect(request.connectorRule?.actions).toEqual([
      {
        app: 'Gmail',
        action: 'Send email',
        verb: 'send-email',
        account: 'Work',
        provider: 'composio',
        identity: 'Work@example.com',
      },
      {
        app: 'Gmail',
        action: 'Send email',
        verb: 'send-email',
        account: 'Home',
        provider: 'composio',
        identity: 'Home@example.com',
      },
      {
        app: 'Gmail',
        action: 'Create email draft',
        verb: 'draft-email',
        account: 'Work',
        provider: 'composio',
        identity: 'Work@example.com',
      },
    ]);
    expect(await f.decide('allowed-always-tool')).toBe(true);
    expect(await result).toBe('ran');
    expect(
      f
        .live()
        .map(({ toolName, connector }) => [toolName, connector?.account])
        .sort(),
    ).toEqual([
      ['connector:GMAIL_CREATE_EMAIL_DRAFT', 'Work'],
      ['connector:GMAIL_SEND_EMAIL', 'Home'],
      ['connector:GMAIL_SEND_EMAIL', 'Work'],
    ]);
    await runs(f, mixed);
    await asks(f, batch(draft({ account: 'Home' })));
  });

  it('asks once for the whole batch when one action is not covered', async () => {
    const f = granted();
    await f.always(one());
    const request = await asks(f, batch(sendMail(), draft()));
    expect(request.connectorAction?.actions).toHaveLength(2);
    expect(request.connectorRule?.actions).toHaveLength(2);
    expect(f.live()).toHaveLength(1);
    await runs(f, batch(sendMail(), sendMail({}, 'Second')));
  });

  it('keeps one rule for an action it already covers, so one revoke ends it', async () => {
    const f = granted();
    await f.always(one());
    await f.always(batch(sendMail(), draft()));
    expect(
      f
        .live()
        .map(({ toolName }) => toolName)
        .sort(),
    ).toEqual(['connector:GMAIL_CREATE_EMAIL_DRAFT', 'connector:GMAIL_SEND_EMAIL']);
    const rule = f.live().find(({ toolName }) => toolName === 'connector:GMAIL_SEND_EMAIL')!;
    f.core.toolRules.revoke('ada', rule.id);
    await asks(f, one());
    await f.always(one());
    expect(f.live()).toHaveLength(2);
    await runs(f, batch(sendMail(), draft()));
  });

  it.each([
    ['a lower-case slug', batch({ tool_slug: 'GMAIL_send_email', arguments: {} })],
    ['a trailing newline', batch({ tool_slug: 'GMAIL_SEND_EMAIL\n', arguments: {} })],
    ['a trailing space', batch({ tool_slug: 'GMAIL_SEND_EMAIL ', arguments: {} })],
    ['a hidden character', batch({ tool_slug: 'GMAIL_SEND_EMAIL​', arguments: {} })],
    ['a lookalike letter', batch({ tool_slug: 'GMAIL_SEND_EMАIL', arguments: {} })],
    ['a longer slug', batch({ tool_slug: `GMAIL_${'A'.repeat(200)}`, arguments: {} })],
    ['arguments sent as text', batch({ tool_slug: 'GMAIL_SEND_EMAIL', arguments: '{"a":1}' })],
    ['arguments sent as a list', batch({ tool_slug: 'GMAIL_SEND_EMAIL', arguments: [1] })],
    ['null arguments', batch({ tool_slug: 'GMAIL_SEND_EMAIL', arguments: null })],
    [
      'more distinct actions than a card lists',
      batch(
        ...Array.from({ length: 21 }, (_, index) => ({
          tool_slug: `GMAIL_WRITE_${index}`,
          arguments: {},
        })),
      ),
    ],
    [
      'a batch longer than the summary',
      batch(
        ...Array.from({ length: 51 }, () => ({ tool_slug: 'GMAIL_SEND_EMAIL', arguments: {} })),
      ),
    ],
  ])('never offers or uses a rule for %s', async (_name, args) => {
    const f = granted();
    await f.always(one());
    const request = await asks(f, args);
    expect(request).not.toHaveProperty('connectorRule');
    const result = f.invoke(args);
    const again = await f.card();
    expect(
      await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', again.messageId, 'allowed-always-tool'),
    ).toBe(false);
    expect(
      await f.methods.toolApprovalDecide({
        channelId: again.channelId,
        messageId: again.messageId,
        outcome: 'allowed-always-tool',
      }),
    ).toMatchObject({ ok: false });
    await f.decide('rejected');
    await result;
    expect(f.live()).toHaveLength(1);
  });

  it.each([
    ['an unclear account', { account: 'boss' }],
    ['two selectors that disagree', { account: 'Work', arguments: { account: 'ca_Home' } }],
    ['no selector with two accounts', {}],
    ['a list of accounts', { account: ['ca_Work', 'ca_Home'] }],
  ])('refuses %s before a rule or a card', async (_name, extra) => {
    const f = granted();
    const home = f.add('Home');
    f.service.grant('ada', home, 'write');
    await f.always(one({ account: 'Work' }));
    const match = vi.spyOn(f.core.toolRules, 'matchConnector');
    expect(await f.invoke(one(extra))).toMatchObject({
      message: expect.stringContaining('Select'),
    });
    expect(match).not.toHaveBeenCalled();
    expect(f.pending()).toEqual([]);
    expect(f.dispatched).toHaveBeenCalledOnce();
  });

  it('refuses a whole batch when one entry is unclear, whatever is covered', async () => {
    const f = granted();
    await f.always(one());
    expect(await f.invoke(batch(sendMail(), sendMail({ account: 'boss' })))).toBeInstanceOf(Error);
    expect(f.dispatched).toHaveBeenCalledOnce();
  });

  it('keeps a batch that changed while the card was open from saving anything', async () => {
    const f = granted();
    const args = { tools: [sendMail()] as unknown[] };
    const result = f.invoke(args);
    const request = await f.card();
    args.tools.push(draft());
    expect(
      await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, 'allowed-always-tool'),
    ).toBe(false);
    expect(f.rules()).toEqual([]);
    f.broker.closeSessions(['main']);
    expect(await result).toBeInstanceOf(Error);
    expect(f.dispatched).not.toHaveBeenCalled();
  });

  it('refuses a batch whose arguments change after a rule allowed it', async () => {
    const f = granted();
    await f.always(one());
    const args = { tools: [sendMail()] as unknown[] };
    const result = await f.invoke(args, {
      beforeClaim: () => {
        args.tools.push(draft());
      },
    });
    expect(result).toBeInstanceOf(Error);
    expect(f.dispatched).toHaveBeenCalledOnce();
  });
});

describe('saved rules that never reach a connector call', () => {
  it.each(['all-opaque', 'tool', 'exact'] as const)(
    'ignores an ordinary %s rule in every scope spelling',
    async (kind) => {
      const f = granted();
      const base = JSON.stringify(['orchestrator', '/project', '/project']);
      const account = JSON.stringify([[f.work, 'write', f.service.account(f.work)!.revision]]);
      const scopes = [
        base,
        JSON.stringify([base, 'explicit-approval']),
        JSON.stringify([base, null, account]),
        JSON.stringify([base, 'connector-action']),
      ];
      for (const scopeKey of scopes)
        for (const toolName of [BATCH, '*', 'connector:GMAIL_SEND_EMAIL', 'GMAIL_SEND_EMAIL']) {
          const rule = f.core.toolRules.createPending({
            botSlug: 'ada',
            role: 'orchestrator',
            scopeKey,
            kind,
            toolName,
            input: kind === 'exact' ? JSON.stringify(one(), null, 2) : '',
          });
          f.core.toolRules.activate('ada', rule.id);
        }
      await asks(f, one());
    },
  );

  it('never lets a connector rule answer an ordinary call', async () => {
    const f = granted();
    await f.always(one());
    const [rule] = f.live();
    for (const toolName of [BATCH, 'connector:GMAIL_SEND_EMAIL', 'bash'])
      expect(
        f.core.toolRules.match({
          botSlug: 'ada',
          role: 'orchestrator',
          scopeKey: rule!.scopeKey,
          toolName,
          input: rule!.input,
        }),
      ).toBeUndefined();
  });

  it('matches a connector rule only under its own action name', async () => {
    const f = granted();
    await f.always(one());
    const [rule] = f.live();
    const target = {
      botSlug: 'ada',
      role: 'orchestrator' as const,
      scopeKey: rule!.scopeKey,
      toolName: rule!.toolName,
    };
    expect(f.core.toolRules.matchConnector(target)?.id).toBe(rule!.id);
    for (const toolName of ['connector:GMAIL_CREATE_EMAIL_DRAFT', BATCH, 'GMAIL_SEND_EMAIL'])
      expect(f.core.toolRules.matchConnector({ ...target, toolName })).toBeUndefined();
  });

  it('ignores and revokes a connector rule whose stored text was not written by the Host', async () => {
    const f = granted();
    await f.always(one());
    const [rule] = f.live();
    const module = attachOperationalModule(f.core.operationalDatabase, 'tool-approval-rules');
    const named = JSON.stringify({ tool: BATCH, savedBy: OWNER_HUMAN_CONTEXT.humanId });
    for (const input of [named, '', 'null', '{}', '{"app":"Gmail"}', 'not json']) {
      module.transaction((db) =>
        db
          .prepare('UPDATE tool_approval_rules SET input = ?, revoked_at = NULL WHERE id = ?')
          .run(input, rule!.id),
      );
      await asks(f, one());
      expect(f.live()).toEqual([]);
    }
  });

  it.each(['full access', 'a delegated Subagent', 'an external chat answer'])(
    'asks under %s',
    async (kind) => {
      const f = fixture({ fullAccess: () => true });
      const work = f.add('Work');
      f.service.grant('ada', work, 'write');
      if (kind === 'full access') {
        const request = await asks(f, one());
        expect(request.connectorRule?.actions).toHaveLength(1);
      } else if (kind === 'a delegated Subagent') {
        await f.always(one());
        f.claim('child', { parentSessionId: 'main' });
        const request = await asks(f, one(), { sessionId: 'child' });
        expect(request).not.toHaveProperty('connectorRule');
      } else {
        const result = f.invoke(one());
        const request = await f.card();
        for (const outcome of [
          'allowed-once',
          'allowed-always-tool',
          'allowed-always-exact',
          'allowed-always-all',
        ] as const)
          expect(
            await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, outcome, {
              actor: { kind: 'external' } as never,
              authorized: () => true,
              rule: { kind: 'exact', scopeKey: '', authorized: () => true },
            }),
          ).toBe(false);
        expect(f.broker.ruleScope('ada', request.messageId)).toBeUndefined();
        await f.decide('rejected');
        await result;
        expect(f.rules()).toEqual([]);
      }
    },
  );

  it.each(['allowed-always-exact', 'allowed-always-all'] as const)(
    'refuses %s for a connector call',
    async (outcome) => {
      const f = granted();
      const result = f.invoke(one());
      const request = await f.card();
      expect(await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, outcome)).toBe(
        false,
      );
      expect(
        await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, {
          kind: 'prefix',
          patterns: ['gmail *'],
        }),
      ).toBe(false);
      expect(f.rules()).toEqual([]);
      await f.decide('rejected');
      await result;
    },
  );

  it('does not answer a call whose text names an approval policy change', async () => {
    const f = granted();
    await f.always(one());
    const request = await asks(f, one({}, 'run tobs approval-template-set ada off'));
    expect(request).not.toHaveProperty('connectorRule');
    expect(request.connectorRuleOff).toBe('policy');
  });
});

describe('rules stop applying', () => {
  const changes: Array<[string, (f: ReturnType<typeof granted>) => unknown, boolean?]> = [
    ['the account expires', (f) => f.store.updateAccount(f.work, { status: 'expired' })],
    [
      'the account expires and recovers',
      (f) => {
        f.store.updateAccount(f.work, { status: 'expired' });
        f.store.updateAccount(f.work, { status: 'active' });
      },
    ],
    [
      'the account signs in as someone else under the same label',
      (f) => {
        f.store.updateAccount(f.work, { status: 'pending', identity: null, externalId: 'ca_new' });
        f.store.updateAccount(f.work, { status: 'active', identity: 'mallory@example.com' });
      },
    ],
    [
      'the account signs in again as the same person',
      (f) => {
        f.store.updateAccount(f.work, {
          status: 'pending',
          identity: null,
          externalId: 'ca_again',
        });
        f.store.updateAccount(f.work, { status: 'active', identity: 'Work@example.com' });
      },
    ],
    [
      'the account is removed and another one takes its label',
      async (f) => {
        await f.service.remove(f.work);
        f.service.grant('ada', f.add('Work'), 'write');
      },
    ],
    [
      'access is turned off and on',
      (f) => {
        f.service.grant('ada', f.work, undefined);
        f.service.grant('ada', f.work, 'write');
      },
    ],
    [
      'access is lowered and raised',
      (f) => {
        f.service.grant('ada', f.work, 'read');
        f.service.grant('ada', f.work, 'write');
      },
    ],
    [
      'access moves to a one-time grant',
      (f) => {
        f.service.grant('ada', f.work, undefined);
        f.service.grantOnce('ada', 'main', f.work, 'write');
      },
    ],
    ['the Composio key is replaced', (f) => f.service.setKey('ak_replacement_key')],
    ['the Composio key is cleared', (f) => f.service.clearKey()],
  ];

  it.each(changes)('when %s', async (_name, change) => {
    const f = granted();
    await f.always(one());
    await runs(f, one());
    await change(f);
    expect(f.live()).toEqual([]);
    expect(f.rules()[0]?.revokedAt).toBeDefined();
    const before = f.dispatched.mock.calls.length;
    const signal = new AbortController();
    const result = f.invoke(one(), { signal: signal.signal });
    await Promise.race([result, f.card()]);
    signal.abort();
    expect(await result).toBeInstanceOf(Error);
    expect(f.dispatched).toHaveBeenCalledTimes(before);
  });

  it('when the scope key alone has to decide, without revocation', async () => {
    for (const [name, change] of changes.filter(([name]) => !name.includes('key'))) {
      const f = granted();
      await f.always(one());
      vi.spyOn(f.core.toolRules, 'reconcileConnectors').mockImplementation(() => undefined);
      vi.spyOn(f.core.toolRules, 'revokeConnectors').mockImplementation(() => undefined);
      if (name.includes('turned off') || name.includes('lowered'))
        await new Promise((done) => setTimeout(done, 5));
      await change(f);
      const before = f.dispatched.mock.calls.length;
      const signal = new AbortController();
      const result = f.invoke(one(), { signal: signal.signal });
      await Promise.race([result, f.card()]);
      signal.abort();
      expect(await result, name).toBeInstanceOf(Error);
      expect(f.dispatched, name).toHaveBeenCalledTimes(before);
    }
  });

  it('while the Host was stopped', async () => {
    const f = connectorFixture();
    const work = f.add('Work');
    f.service.grant('ada', work, 'write');
    await f.always(one());
    expect(f.live()).toHaveLength(1);
    await f.close();

    const same = connectorFixture({ dshHome: f.dshHome });
    await runs(same as never, one());
    vi.spyOn(same.core.toolRules, 'reconcileConnectors').mockImplementation(() => undefined);
    same.store.setGrant('ada', work, 'read');
    await same.close();

    const later = fixture({ dshHome: f.dshHome });
    expect(later.live()).toEqual([]);
    later.service.grant('ada', work, 'write');
    await asks(later, one());
  });

  it('when storage changed without a notice, at the next list and at startup', async () => {
    const lower = (f: ReturnType<typeof connectorFixture>, access: string) =>
      attachOperationalModule(f.core.operationalDatabase, 'connectors').transaction((db) =>
        db.prepare('UPDATE connector_grants SET access = ?').run(access),
      );
    const revoked = (f: ReturnType<typeof connectorFixture>) =>
      attachOperationalModule(f.core.operationalDatabase, 'tool-approval-rules').read(
        (db) => db.prepare('SELECT revoked_at FROM tool_approval_rules').get()?.revoked_at,
      );
    const f = granted();
    await f.always(one());
    lower(f, 'read');
    expect(revoked(f)).toBeNull();
    expect(f.live()).toEqual([]);

    const stopped = connectorFixture();
    stopped.service.grant('ada', stopped.add('Work'), 'write');
    await stopped.always(one());
    lower(stopped, 'read');
    expect(revoked(stopped)).toBeNull();
    await stopped.close();
    const started = fixture({ dshHome: stopped.dshHome });
    expect(revoked(started)).not.toBeNull();
    lower(started, 'write');
    await asks(started, one());
  });

  it('keeps working beside a corrupt row, which it ends at startup', async () => {
    const f = connectorFixture();
    const work = f.add('Work');
    f.service.grant('ada', work, 'write');
    await f.always(one());
    const module = attachOperationalModule(f.core.operationalDatabase, 'tool-approval-rules');
    for (const [id, creator, input] of [
      ['broken-creator', '{', '{}'],
      ['wrong-creator', '{"platform":"x"}', '{}'],
      ['broken-input', null, '{{'],
      ['number-input', null, '7'],
    ])
      module.transaction((db) =>
        db
          .prepare(
            `INSERT INTO tool_approval_rules
             (id, bot_slug, role, scope_key, kind, tool_name, input, created_at, active, external_creator)
             SELECT ?, bot_slug, role, scope_key, kind, tool_name, ?, created_at, 1, ?
               FROM tool_approval_rules ORDER BY rowid LIMIT 1`,
          )
          .run(id!, input!, creator!),
      );
    await runs(f as never, one());
    expect(f.live()).toHaveLength(1);
    await f.close();
    const later = fixture({ dshHome: f.dshHome });
    expect(later.live()).toHaveLength(1);
    await runs(later, one());
    later.service.grant('ada', work, undefined);
    expect(later.live()).toEqual([]);
  });

  it('keeps a rule when one refresh misses the account, and ends it when two do', async () => {
    const f = granted();
    await f.service.setKey('ak_fixture_key');
    await f.always(one());
    await f.service.refresh();
    expect(f.service.account(f.work)?.status).toBe('active');
    await runs(f, one());
    await f.service.refresh();
    expect(f.service.account(f.work)?.status).toBe('expired');
    expect(f.live()).toEqual([]);
  });

  it('ends a rule at once when a refresh finds another identity or an expired account', async () => {
    for (const found of [
      { id: 'ca_Work', service: 'gmail', status: 'active', identity: 'mallory@example.com' },
      { id: 'ca_Work', service: 'gmail', status: 'expired' },
    ] as const) {
      const f = granted();
      await f.service.setKey('ak_fixture_key');
      await f.always(one());
      f.listed.push(found);
      await f.service.refresh();
      expect(f.live()).toEqual([]);
    }
  });

  it('keeps a rule when an unrelated account changes', async () => {
    const f = granted();
    const other = f.add('Desk', 'slack');
    f.service.grant('ada', other, 'write');
    await f.always(one());
    f.store.updateAccount(other, { status: 'expired' });
    f.service.grant('ada', other, undefined);
    await runs(f, one());
  });

  it('when the Human revokes it, and shows it as revoked', async () => {
    const f = granted();
    await f.always(one());
    const [rule] = f.live();
    expect(f.methods.toolApprovalRuleRevoke({ slug: 'ada', id: rule!.id })).toMatchObject({
      ok: true,
      value: { rule: { connector: { app: 'Gmail' } } },
    });
    await asks(f, one());
  });

  it('between the answer and the dispatch', async () => {
    const f = granted();
    await f.always(one());
    const revoke = () => {
      for (const rule of f.live()) f.core.toolRules.revoke('ada', rule.id);
    };
    expect(await f.invoke(one(), { beforeClaim: revoke })).toMatchObject({
      message: 'Tool Approval changed before execution.',
    });
    expect(f.dispatched).toHaveBeenCalledOnce();

    const first = f.invoke(one(), { beforeClaim: revoke });
    await f.decide('allowed-always-tool');
    expect(await first).toMatchObject({ message: 'Tool Approval changed before execution.' });
    expect(f.dispatched).toHaveBeenCalledOnce();
  });

  it.each([
    ['access lowered', (f: ReturnType<typeof granted>) => f.service.grant('ada', f.work, 'read')],
    [
      'access removed',
      (f: ReturnType<typeof granted>) => f.service.grant('ada', f.work, undefined),
    ],
    [
      'the account expired',
      (f: ReturnType<typeof granted>) => f.store.updateAccount(f.work, { status: 'expired' }),
    ],
    [
      'access removed and returned',
      (f: ReturnType<typeof granted>) => {
        f.service.grant('ada', f.work, undefined);
        f.service.grant('ada', f.work, 'write');
      },
    ],
  ])('when %s between the answer and the dispatch', async (_name, change) => {
    const f = granted();
    await f.always(one());
    expect(await f.invoke(one(), { beforeClaim: () => void change(f) })).toBeInstanceOf(Error);
    expect(f.dispatched).toHaveBeenCalledOnce();
  });

  it('does not save when the account changes while the card is open', async () => {
    const f = granted();
    const result = f.invoke(one());
    const request = await f.card();
    f.store.updateAccount(f.work, { status: 'expired' });
    f.store.updateAccount(f.work, { status: 'active' });
    expect(
      await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, 'allowed-always-tool'),
    ).toBe(false);
    expect(f.rules()).toEqual([]);
    f.broker.closeSessions(['main']);
    expect(await result).toBeInstanceOf(Error);
  });

  it('does not save a list that reads differently from the card', async () => {
    const f = granted();
    const result = f.invoke(one());
    const request = await f.card();
    expect(request.connectorRule?.actions[0]?.app).toBe('Gmail');
    vi.spyOn(f.service, 'appName').mockReturnValue('Other app');
    expect(
      await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, 'allowed-always-tool'),
    ).toBe(false);
    expect(f.rules()).toEqual([]);
    await f.decide('rejected');
    expect(await result).toBeInstanceOf(Error);
  });

  it('saves once when two answers arrive together', async () => {
    const f = granted();
    const result = f.invoke(one());
    const request = await f.card();
    const decide = () =>
      f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, 'allowed-always-tool');
    expect((await Promise.all([decide(), decide()])).sort()).toEqual([false, true]);
    expect(await result).toBe('ran');
    expect(f.live()).toHaveLength(1);
    expect(await decide()).toBe(false);
    expect(f.live()).toHaveLength(1);
  });
});

describe('Just this once', () => {
  it('is used up at dispatch even when a rule answers the call', async () => {
    const f = granted();
    await f.always(one());
    f.service.grantOnce('ada', 'main', f.work, 'write');
    await runs(f, one());
    expect(f.service.onceGrants('ada')).toEqual([]);
  });

  it('is kept when the rule is revoked before dispatch', async () => {
    const f = granted();
    await f.always(one());
    f.service.grantOnce('ada', 'main', f.work, 'write');
    const result = await f.invoke(one(), {
      beforeClaim: () => {
        for (const rule of f.live()) f.core.toolRules.revoke('ada', rule.id);
      },
    });
    expect(result).toBeInstanceOf(Error);
    expect(f.service.onceGrants('ada')).toHaveLength(1);
  });

  it('never offers a lasting rule, also beside a read grant', async () => {
    const f = fixture();
    const work = f.add('Work');
    f.service.grantOnce('ada', 'main', work, 'write');
    const once = await asks(f, one());
    expect(once).not.toHaveProperty('connectorRule');
    expect(once.connectorRuleOff).toBe('once');
    f.service.grant('ada', work, 'read');
    f.service.grantOnce('ada', 'main', work, 'write');
    expect(await asks(f, one())).not.toHaveProperty('connectorRule');
  });
});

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
