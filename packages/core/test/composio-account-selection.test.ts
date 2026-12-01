import type { Agent } from '@deepseek-ai/dsh-agent';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { rmSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { composioCallAccounts, connectorToolDenial } from '../src/connectors/policy.js';
import { ConnectorService } from '../src/connectors/service.js';
import { createConnectorStore, type ConnectorAccess } from '../src/connectors/store.js';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { connectorAccessMap, runComposioInvocation } from '../src/features/connectors/plugin.js';
import type { ChannelToolApproval } from '../src/workspaces/tool-approval.js';
import { createTempRoot } from './helpers.js';

const BATCH = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';
const scope = { sessionId: 'requesting-session' };
const accounts = [
  { accountId: 'a', service: 'gmail', label: 'Work', externalId: 'ca_a', access: 'write' as const },
  { accountId: 'b', service: 'gmail', label: 'Home', externalId: 'ca_b', access: 'write' as const },
  {
    accountId: 'c',
    service: 'googlecalendar',
    label: 'Work',
    externalId: 'ca_c',
    access: 'write' as const,
  },
];
const one = (
  entry: Record<string, unknown>,
  batch: Record<string, unknown> = {},
  slug = 'GMAIL_SEND_EMAIL',
) => [
  ...composioCallAccounts(BATCH, { ...batch, tools: [{ tool_slug: slug, ...entry }] }, accounts),
];

describe('Composio account selection', () => {
  it.each([
    ['documented entry selector by id', { account: 'ca_b' }, {}],
    ['documented entry selector by alias', { account: 'Home' }, {}],
    ['argument selector by id', { arguments: { account: 'ca_b' } }, {}],
    ['argument selector by label', { arguments: { account: 'Home' } }, {}],
    ['agreeing id and label', { account: 'ca_b', arguments: { account: 'Home' } }, {}],
    ['connected account id', { connected_account_id: 'ca_b' }, {}],
    ['batch selector', {}, { account: 'Home' }],
  ])('resolves the %s', (_name, entry, batch) => {
    expect(one(entry, batch)).toEqual(['b']);
  });

  it.each([
    ['nothing with two accounts', {}, {}],
    ['conflicting selectors', { account: 'ca_b', arguments: { account: 'ca_a' } }, {}],
    ['a conflicting batch selector', { account: 'ca_b' }, { account: 'ca_a' }],
    ['a conflicting connected account id', { account: 'ca_b', connected_account_id: 'ca_a' }, {}],
    ['an unknown entry selector', { account: 'boss' }, {}],
    ['an unknown second selector', { account: 'ca_b', arguments: { account: 'boss' } }, {}],
    ['another service’s account', { account: 'ca_c' }, {}],
    ['a list', { account: ['ca_b'] }, {}],
    ['an object', { account: { id: 'ca_b' } }, {}],
    ['null', { account: null }, {}],
    ['an empty string', { account: '' }, {}],
    ['a case variant', { account: 'home' }, {}],
    ['a differently spelled key', { Account: 'ca_a', account: 'ca_b' }, {}],
    ['the Host’s own account id', { account: 'b' }, {}],
    ['a padded id', { account: ' ca_b' }, {}],
  ])('refuses %s', (_name, entry, batch) => {
    expect(() => one(entry, batch)).toThrow('Select a single granted App connection account');
  });

  it('refuses an unknown selector even when only one account is granted', () => {
    expect(one({}, {}, 'GOOGLECALENDAR_CREATE_EVENT')).toEqual(['c']);
    for (const entry of [{ account: 'boss' }, { arguments: { account: 'boss' } }])
      expect(() => one(entry, {}, 'GOOGLECALENDAR_CREATE_EVENT')).toThrow('Select');
  });

  it('reads a blank selector as none, so it never picks between two accounts', () => {
    for (const blank of [null, '']) {
      for (const entry of [{ account: blank }, { arguments: { account: blank } }]) {
        expect(one(entry, {}, 'GOOGLECALENDAR_CREATE_EVENT')).toEqual(['c']);
        expect(() => one(entry)).toThrow('Select');
      }
      expect(() => one({ account: blank, arguments: { account: 'Home' } })).toThrow('Select');
      expect(() => one({ account: 'Home', arguments: { account: blank } })).toThrow('Select');
    }
  });

  it('refuses a name shared by two accounts', () => {
    const twins = [accounts[0]!, { ...accounts[1]!, label: 'Work' }];
    const call = (account: string) =>
      composioCallAccounts(BATCH, { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', account }] }, twins);
    expect(() => call('Work')).toThrow('Select');
    expect([...call('ca_b')]).toEqual(['b']);
    expect(() =>
      composioCallAccounts(BATCH, { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', account: 'ca_a' }] }, [
        accounts[0]!,
        { ...accounts[1]!, label: 'ca_a' },
      ]),
    ).toThrow('Select');
  });

  it('resolves every entry of a batch and refuses the whole batch for one unclear entry', () => {
    const batch = (...tools: Record<string, unknown>[]) =>
      composioCallAccounts(BATCH, { tools }, accounts);
    expect([
      ...batch(
        { tool_slug: 'GMAIL_SEND_EMAIL', account: 'Home' },
        { tool_slug: 'GMAIL_LIST_THREADS', arguments: { account: 'ca_a' } },
        { tool_slug: 'GOOGLECALENDAR_CREATE_EVENT' },
      ),
    ]).toEqual(['b', 'a', 'c']);
    expect(() =>
      batch(
        { tool_slug: 'GMAIL_SEND_EMAIL', account: 'Home' },
        { tool_slug: 'GMAIL_LIST_THREADS' },
      ),
    ).toThrow('Select');
  });

  it('refuses a write through any named account that is read-only', () => {
    const mixed = [accounts[0]!, { ...accounts[1]!, access: 'read' as const }];
    const call = (entry: Record<string, unknown>) => () =>
      composioCallAccounts(BATCH, { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', ...entry }] }, mixed);
    expect(call({ account: 'ca_b' })).toThrow('read-only');
    expect(call({ arguments: { account: 'Home' } })).toThrow('read-only');
    expect(call({ account: 'ca_b', arguments: { account: 'ca_a' } })).toThrow('Select');
    expect(call({ account: 'ca_a' })).not.toThrow();
  });
});

function host(gate = true) {
  const home = createTempRoot('botharness-composio-accounts-');
  const owner = mountOperationalDatabase({ dshHome: home, schemaPlan: BOT_HARNESS_SCHEMA_PLAN });
  const store = createConnectorStore(attachOperationalModule(owner, 'connectors'));
  const service = new ConnectorService({ store, credentials: () => undefined });
  const add = (label: string, externalId: string) => {
    const account = store.createAccount({ service: 'gmail', label, externalId });
    store.updateAccount(account.accountId, { status: 'active' });
    return account.accountId;
  };
  const dispatched = vi.fn();
  const track = vi.fn<ChannelToolApproval['track']>(() => () => undefined);
  const invoke = (args: unknown) =>
    runComposioInvocation({
      service,
      botSlug: 'ada',
      scope,
      approve: {
        track,
        ask: vi.fn(async () => 'allowed-once' as const),
        executionGuard: () => () => true,
      },
      execution: {
        name: BATCH,
        arguments: args,
        agent: { session: { id: scope.sessionId } } as Agent,
        callId: ToolCallId('call'),
        rootCallId: ToolCallId('call'),
        token: Symbol('call') as ToolRunContext['token'],
        signal: new AbortController().signal,
      },
      authorize: () => {
        const access = connectorAccessMap(service, 'ada', scope);
        const denial = connectorToolDenial(BATCH, args, access);
        if (gate && denial !== undefined) throw new Error(denial);
        return access;
      },
      dispatch: async (claim) => {
        const finish = claim();
        dispatched();
        finish?.();
      },
    });
  return {
    service,
    add,
    invoke,
    dispatched,
    track,
    close: () => {
      owner.close();
      rmSync(home, { recursive: true, force: true });
    },
  };
}

describe('Composio one-time grants and write access', () => {
  it('consumes the one-time account that a documented selector names', async () => {
    const f = host();
    try {
      const work = f.add('Work', 'ca_work');
      const home = f.add('Home', 'ca_home');
      f.service.grant('ada', work, 'write');
      f.service.grantOnce('ada', scope.sessionId, home, 'write');
      const send = (entry: Record<string, unknown>) =>
        f.invoke({ tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: {}, ...entry }] });

      await expect(send({ account: 'ca_home', arguments: { account: 'ca_work' } })).rejects.toThrow(
        'Select',
      );
      expect(f.dispatched).not.toHaveBeenCalled();
      expect(f.track).not.toHaveBeenCalled();
      expect(f.service.onceGrants('ada')).toHaveLength(1);

      await send({ account: 'ca_work' });
      expect(f.service.onceGrants('ada')).toHaveLength(1);
      await send({ account: 'Home' });
      expect(f.service.onceGrants('ada')).toEqual([]);
      expect(f.dispatched).toHaveBeenCalledTimes(2);

      await expect(send({ account: 'Home' })).rejects.toThrow('Select');
      await send({ account: 'ca_work' });
      expect(f.dispatched).toHaveBeenCalledTimes(3);
    } finally {
      f.close();
    }
  });

  it.each([true, false])(
    'never runs a write on read-only B for a Bot with write on A (service gate %s)',
    async (gate) => {
      const f = host(gate);
      try {
        const a = f.add('A', 'ca_a');
        const b = f.add('B', 'ca_b');
        f.service.grant('ada', a, 'write');
        f.service.grant('ada', b, 'read');
        const call = (slug: string, entry: Record<string, unknown>) =>
          f.invoke({ tools: [{ tool_slug: slug, arguments: {}, ...entry }] });
        for (const entry of [
          { account: 'ca_b', arguments: { account: 'ca_a' } },
          { account: 'ca_a', arguments: { account: 'ca_b' } },
          { account: 'B', arguments: { account: 'A' } },
          { account: 'ca_b' },
          { arguments: { account: 'B' } },
          { connected_account_id: 'ca_b', arguments: { account: 'ca_a' } },
        ])
          await expect(call('GMAIL_SEND_EMAIL', entry)).rejects.toThrow();
        expect(f.dispatched).not.toHaveBeenCalled();
        await call('GMAIL_LIST_THREADS', { account: 'ca_b' });
        await call('GMAIL_LIST_THREADS', { account: 'A' });
        expect(f.dispatched).toHaveBeenCalledTimes(2);
      } finally {
        f.close();
      }
    },
  );

  it.each(['write', 'read'] satisfies ConnectorAccess[])(
    'never writes through a read-only account with a one-time %s account beside it',
    async (once) => {
      const f = host();
      try {
        const work = f.add('Work', 'ca_work');
        const home = f.add('Home', 'ca_home');
        f.service.grantOnce('ada', scope.sessionId, work, once);
        f.service.grant('ada', home, 'read');
        expect(connectorAccessMap(f.service, 'ada', scope)).toEqual({ gmail: 'read' });
        for (const entry of [
          { account: 'ca_home' },
          { arguments: { account: 'ca_home' } },
          { account: 'ca_home', arguments: { account: 'ca_work' } },
          { account: 'ca_work', arguments: { account: 'ca_home' } },
        ])
          await expect(
            f.invoke({ tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: {}, ...entry }] }),
          ).rejects.toThrow();
        expect(f.dispatched).not.toHaveBeenCalled();
        await f.invoke({ tools: [{ tool_slug: 'GMAIL_LIST_THREADS', account: 'ca_home' }] });
        expect(f.dispatched).toHaveBeenCalledOnce();
        expect(f.service.onceGrants('ada')).toHaveLength(1);
      } finally {
        f.close();
      }
    },
  );
});

describe('Composio batch entry keys', () => {
  const access = { gmail: 'write' as const, googlecalendar: 'write' as const };
  const denial = (entry: Record<string, unknown>, granted: Record<string, ConnectorAccess>) =>
    connectorToolDenial(BATCH, { tools: [entry] }, granted);

  it.each([
    'slug',
    'tool',
    'name',
    'tool_name',
    'action',
    'toolSlug',
    'TOOL_SLUG',
    'tool_slug ',
    'Arguments',
    'args',
    'input',
    'params',
    'user_id',
    'userId',
    'entity_id',
    'auth_config_id',
    'account_type',
    'toolkit',
    'version',
    'constructor',
    '',
  ])('refuses an entry with %j beside a read', (key) => {
    const entry = { tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {}, [key]: 'GMAIL_SEND_EMAIL' };
    expect(denial(entry, access)).toContain(JSON.stringify(key));
    expect(denial(entry, { gmail: 'read' })).toContain(JSON.stringify(key));
    expect(() => one({ account: 'ca_a', [key]: 'GMAIL_SEND_EMAIL' })).toThrow(JSON.stringify(key));
  });

  it('refuses a prototype key that JSON carries as its own', () => {
    const entry: Record<string, unknown> = JSON.parse(
      '{"tool_slug":"GMAIL_FETCH_EMAILS","__proto__":{"slug":"GMAIL_SEND_EMAIL"}}',
    );
    expect(denial(entry, access)).toContain('__proto__');
  });

  it('refuses the whole batch for one entry with an unknown key', () => {
    const tools = [
      { tool_slug: 'GOOGLECALENDAR_EVENTS_LIST', arguments: {} },
      { tool_slug: 'GOOGLECALENDAR_EVENTS_LIST', arguments: {}, slug: 'GMAIL_SEND_EMAIL' },
    ];
    expect(connectorToolDenial(BATCH, { tools }, access)).toContain('"slug"');
    expect(() => composioCallAccounts(BATCH, { tools }, accounts)).toThrow('"slug"');
  });

  it('shortens a long key and names the keys that are allowed', () => {
    const refusal = denial({ tool_slug: 'GMAIL_FETCH_EMAILS', ['x'.repeat(5000)]: 1 }, access);
    expect(refusal).toContain('tool_slug, arguments and account');
    expect(refusal!.length).toBeLessThan(300);
  });

  it.each([
    ['the documented entry', { arguments: { max_results: 5 } }],
    ['the documented entry with an account', { arguments: {}, account: 'ca_a' }],
    ['no arguments', { account: 'ca_a' }],
    ['a connected account id', { arguments: {}, connected_account_id: 'ca_a' }],
    ['a camel-case connected account id', { arguments: {}, connectedAccountId: 'ca_a' }],
    ['an account id', { arguments: {}, account_id: 'ca_a' }],
    ['an account alias', { arguments: {}, account_alias: 'Work' }],
  ])('still accepts %s', (_name, entry) => {
    expect(denial({ tool_slug: 'GMAIL_FETCH_EMAILS', ...entry }, access)).toBeUndefined();
    expect([
      ...composioCallAccounts(BATCH, { tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', ...entry }] }, [
        accounts[0]!,
      ]),
    ]).toEqual(['a']);
  });

  it('accepts the documented batch settings beside the tools', () => {
    expect(
      connectorToolDenial(
        BATCH,
        {
          tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {}, account: 'ca_a' }],
          thought: 'Check mail',
          sync_response_to_workbench: false,
          current_step: 'FETCHING_EMAILS',
          current_step_metric: '0/1 emails',
          session_id: 'trs_1',
        },
        access,
      ),
    ).toBeUndefined();
  });

  it('leaves a direct call’s own argument names alone', () => {
    const direct = { slug: 'x', tool: 'y' };
    expect(
      connectorToolDenial('mcp__composio__GMAIL_FETCH_EMAILS', direct, access),
    ).toBeUndefined();
  });
});
