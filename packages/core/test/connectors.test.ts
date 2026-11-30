import { describe, expect, it, vi } from 'vitest';
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import type { BotAgentSetup } from '../src/plugin-types.js';

import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createConnectorStore } from '../src/connectors/store.js';
import { ConnectorError, ConnectorService, connectorAccess } from '../src/connectors/service.js';
import {
  ComposioError,
  createComposioClient,
  type ComposioClient,
} from '../src/connectors/composio.js';
import { composioRead } from '../src/connectors/composio-reads.js';
import { connectorToolDenial } from '../src/connectors/policy.js';
import {
  connectorAccessMap,
  connectorCatalogFor,
  mountConnectors,
  runComposioInvocation,
} from '../src/features/connectors/plugin.js';
import { connectorCapabilities } from '../src/connectors/catalog.js';
import { createTempRoot } from './helpers.js';

function credentials() {
  const records = new Map<string, { kind: 'grant'; payload: unknown }>();
  return {
    records,
    provider: {
      readRecord: async (key: string) => records.get(key),
      modifyRecord: async (
        key: string,
        change: (current: unknown) => Promise<{ kind: 'grant'; payload: unknown }>,
      ) => {
        records.set(key, await change(records.get(key)));
      },
      deleteRecord: async (key: string) => {
        records.delete(key);
      },
    },
  };
}

function fakeClient(overrides: Partial<ComposioClient> = {}) {
  const calls: Array<[string, ...unknown[]]> = [];
  const client: ComposioClient = {
    verify: async (apiKey) => {
      calls.push(['verify', apiKey]);
    },
    link: async (apiKey, userId, service, alias) => {
      calls.push(['link', apiKey, userId, service, alias]);
      return {
        url: 'https://connect.composio.dev/link/abc',
        accountId: 'ca_' + service,
      };
    },
    accounts: async (apiKey, userId) => {
      calls.push(['accounts', apiKey, userId]);
      return [
        {
          id: 'ca_gmail',
          service: 'gmail',
          status: 'active',
          identity: 'Work inbox',
        },
      ];
    },
    removeAccount: async (apiKey, accountId) => {
      calls.push(['removeAccount', apiKey, accountId]);
    },
    logo: async (service) => {
      calls.push(['logo', service]);
      return service === 'capsule_crm' ? 'data:image/png;base64,AA==' : undefined;
    },
    toolkits: async (apiKey, query, cursor) => {
      calls.push(['toolkits', apiKey, query, cursor]);
      return {
        items: [
          { service: 'gmail', name: 'Gmail', summary: 'Mail', categories: [] },
          { service: 'hubspot', name: 'HubSpot', summary: 'CRM', categories: ['crm'] },
          { service: 'capsule_crm', name: 'Capsule CRM', summary: 'CRM', categories: ['crm'] },
        ],
        next: 'c2',
        total: 2007,
      };
    },
    session: async (apiKey, userId, pinned) => {
      calls.push(['session', apiKey, userId, pinned]);
      return {
        sessionId: 'trs_1',
        url: 'https://backend.composio.dev/tool_router/trs_1/mcp',
      };
    },
    ...overrides,
  };
  return { client, calls };
}

function setup(client: ComposioClient) {
  const home = createTempRoot('botharness-connectors-');
  const owner = mountOperationalDatabase({
    dshHome: home,
    schemaPlan: BOT_HARNESS_SCHEMA_PLAN,
  });
  const store = createConnectorStore(attachOperationalModule(owner, 'connectors'));
  const vault = credentials();
  const changes: string[] = [];
  const service = new ConnectorService({
    store,
    credentials: () => vault.provider as never,
    client,
  });
  service.onChange(() => changes.push('changed'));
  return { owner, store, service, vault, changes };
}

describe('connector accounts and grants', () => {
  it('limits a one-time Account Grant to its Session and consumes it without persisting it', async () => {
    const { client } = fakeClient();
    const { owner, store, service } = setup(client);
    try {
      const account = store.createAccount({
        service: 'gmail',
        label: 'Work',
        externalId: 'ca_work',
      });
      store.updateAccount(account.accountId, { status: 'active' });
      expect(await service.decideRequest('origin', 'call-1', 'once', async () => true)).toBe(true);
      expect(await service.takeRequestDecision('different', 'call-1')).toBeUndefined();
      expect(await service.takeRequestDecision('origin', 'call-1')).toBe('once');
      expect(await service.takeRequestDecision('origin', 'call-1')).toBeUndefined();
      service.grantOnce('ada', 'origin', account.accountId, 'write');
      expect(service.forBot('ada')).toEqual([]);
      expect(service.forBot('another', { sessionId: 'origin' })).toEqual([]);
      expect(service.forBot('ada', { sessionId: 'different' })).toEqual([]);
      const ceiling = [connectorCapabilities(account.accountId).read];
      expect(service.forBot('ada', { sessionId: 'origin', ceiling })).toMatchObject([
        { access: 'read' },
      ]);
      expect(service.forBot('ada', { sessionId: 'origin' })).toMatchObject([{ access: 'write' }]);
      const complete = service.consumeOnce('ada', 'origin', new Set([account.accountId]));
      expect(service.forBot('ada', { sessionId: 'origin' })).toEqual([]);
      complete?.();
      expect(store.grants('ada')).toEqual([]);
      service.grant('ada', account.accountId, 'read');
      expect(
        service.forBot('ada', {
          sessionId: 'origin',
          ceiling: [
            connectorCapabilities(account.accountId).read,
            connectorCapabilities(account.accountId).write,
          ],
        }),
      ).toMatchObject([{ access: 'read' }]);
    } finally {
      owner.close();
    }
  });

  it('writes a permanent Account Grant only after a recorded persistent decision', async () => {
    const { client } = fakeClient();
    const { owner, store, service } = setup(client);
    const effects: Array<() => void> = [];
    try {
      const account = store.createAccount({
        service: 'gmail',
        label: 'Work',
        externalId: 'ca_work',
      });
      store.updateAccount(account.accountId, { status: 'active' });
      const agent = { session: { id: 'requesting-session' } } as Agent;
      const collect = (effect: () => () => void) => {
        effects.push(effect());
      };
      const ctx = {
        effect: collect,
        on: vi.fn(),
        tools: { guard: vi.fn() },
        agents: { get: () => agent },
      } as unknown as Context;
      const setupAgent = vi.fn<(setup: BotAgentSetup) => () => void>(() => () => undefined);
      const register = vi.fn<Context['tools']['register']>(() => () => undefined);
      const agentCtx = { effect: collect, tools: { register } } as unknown as Context;
      mountConnectors(
        ctx,
        { contributeBotAgentSetup: setupAgent, ownership: { resolve: vi.fn() } as never },
        service,
      );
      setupAgent.mock.calls[0]![0](agentCtx, agent, { botSlug: 'ada', rootRole: 'orchestrator' });
      const tool = register.mock.calls
        .map(([definition]) => definition)
        .find(({ name }) => name === 'connector_request');
      if (tool === undefined) throw new Error('Connector request tool unavailable');
      const args = { account_id: account.accountId, access: 'read', reason: 'Read the inbox' };
      const run = async (id: string) => {
        const callId = ToolCallId(id);
        return tool.execute(args, {
          callId,
          rootCallId: callId,
          agent,
          name: tool.name,
          arguments: args,
          token: Symbol(id) as ToolRunContext['token'],
          signal: new AbortController().signal,
          deferContext() {},
          concludeTurn() {},
        });
      };

      expect(JSON.parse(String(await run('missing')))).toMatchObject({ granted: false });
      await expect(
        service.decideRequest(agent.session.id, 'rejected', 'once', async () => {
          throw new Error('decision failed');
        }),
      ).rejects.toThrow('decision failed');
      expect(JSON.parse(String(await run('rejected')))).toMatchObject({ granted: false });
      expect(store.grants('ada')).toEqual([]);

      await service.decideRequest(agent.session.id, 'confirmed', 'persistent', async () => true);
      expect(JSON.parse(String(await run('confirmed')))).toMatchObject({ granted: true });
      expect(store.grants('ada')).toMatchObject([{ accountId: account.accountId, access: 'read' }]);
      expect(JSON.parse(String(await run('confirmed')))).toMatchObject({ granted: false });

      const other = store.createAccount({
        service: 'stripe',
        label: 'Books',
        externalId: 'ca_books',
      });
      store.updateAccount(other.accountId, { status: 'active' });
      args.account_id = other.accountId;
      await service.decideRequest(agent.session.id, 'stripe', 'persistent', async () => true);
      const granted = JSON.parse(String(await run('stripe')));
      expect(granted).toMatchObject({ granted: true, access: 'read' });
      expect(granted.note).toContain('no reviewed reads');
      expect(tool.description).toContain('no reviewed reads');
    } finally {
      for (const dispose of effects.reverse()) dispose();
      owner.close();
    }
  });

  it('clears one-time grants only for the Bot and account that is downgraded', () => {
    const { client } = fakeClient();
    const { owner, store, service } = setup(client);
    try {
      const [work, personal] = ['Work', 'Personal'].map((label) => {
        const account = store.createAccount({ service: 'gmail', label, externalId: label });
        store.updateAccount(account.accountId, { status: 'active' });
        return account.accountId;
      });
      service.grant('ada', work!, 'write');
      service.grantOnce('ada', 'a', work!, 'write');
      service.grantOnce('ada', 'b', work!, 'read');
      service.grantOnce('ada', 'a', personal!, 'read');
      service.grantOnce('bea', 'c', work!, 'write');

      service.grant('ada', work!, 'read');
      expect(service.onceGrants('ada')).toEqual([{ accountId: personal, access: 'read' }]);
      expect(service.onceGrants('bea')).toEqual([{ accountId: work, access: 'write' }]);
      expect(service.forBot('ada', { sessionId: 'a' })).toEqual(
        expect.arrayContaining([expect.objectContaining({ accountId: work, access: 'read' })]),
      );
    } finally {
      owner.close();
    }
  });

  it('consumes a Composio one-time grant for the selected account only', async () => {
    const { client } = fakeClient();
    const { owner, store, service } = setup(client);
    const scope = { sessionId: 'requesting-session' };
    try {
      for (const [label, externalId] of [
        ['Work', 'ca_work'],
        ['Personal', 'ca_personal'],
      ] as const) {
        const account = store.createAccount({ service: 'gmail', label, externalId });
        store.updateAccount(account.accountId, { status: 'active' });
        service.grantOnce('ada', scope.sessionId, account.accountId, 'read');
      }
      const dispatched = vi.fn();
      const invoke = (args: unknown) =>
        runComposioInvocation({
          service,
          botSlug: 'ada',
          scope,
          approve: undefined,
          execution: {
            name: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
            arguments: args,
            callId: ToolCallId('call'),
            rootCallId: ToolCallId('call'),
            token: Symbol('call') as ToolRunContext['token'],
            signal: new AbortController().signal,
          },
          authorize: () => connectorAccessMap(service, 'ada', scope),
          dispatch: async (claim) => {
            const finish = claim();
            dispatched();
            finish?.();
          },
        });
      await expect(
        invoke({ tools: [{ tool_slug: 'GMAIL_LIST_THREADS', arguments: {} }] }),
      ).rejects.toThrow('Select');
      expect(dispatched).not.toHaveBeenCalled();
      await invoke({
        tools: [{ tool_slug: 'GMAIL_LIST_THREADS', arguments: { account: 'ca_personal' } }],
      });
      expect(service.forBot('ada', scope)).toMatchObject([{ label: 'Work' }]);
      await invoke({
        tools: [{ tool_slug: 'GMAIL_LIST_THREADS', arguments: { account: 'Work' } }],
      });
      expect(service.forBot('ada', scope)).toEqual([]);
      expect(dispatched).toHaveBeenCalledTimes(2);
    } finally {
      owner.close();
    }
  });

  it('previews a connector request for the card and lists one-time grants until revoked', () => {
    const { client } = fakeClient();
    const { owner, store, service } = setup(client);
    try {
      const own = store.createAccount({
        service: 'gmail',
        label: 'Ada mail',
        externalId: 'ca_ada',
        holderSlug: 'ada',
      });
      store.updateAccount(own.accountId, { status: 'active', identity: 'ada@example.com' });
      expect(
        service.requestPreview('ada', {
          account_id: own.accountId,
          access: 'read',
          reason: 'Find the invoice',
        }),
      ).toEqual({
        service: 'gmail',
        name: 'Gmail',
        access: 'read',
        reason: 'Find the invoice',
        account: {
          accountId: own.accountId,
          label: 'Ada mail',
          identity: 'ada@example.com',
          holder: 'bot',
        },
      });
      expect(
        service.requestPreview('ada', { service: 'notion', access: 'write', reason: 'Draft' }),
      ).toEqual({ service: 'notion', name: 'Notion', access: 'write', reason: 'Draft' });
      expect(service.requestedAccount({ service: 'gmail' })?.accountId).toBe(own.accountId);
      const second = store.createAccount({
        service: 'gmail',
        label: 'Shared',
        externalId: 'ca_shared',
      });
      store.updateAccount(second.accountId, { status: 'active' });
      expect(service.requestedAccount({ service: 'gmail' })).toBeUndefined();
      expect(
        service.requestPreview('ada', { service: 'gmail', access: 'read', reason: '' }),
      ).toEqual({ service: 'gmail', name: 'Gmail', access: 'read', reason: '' });
      service.grantOnce('ada', 'session-1', second.accountId, 'read');
      expect(service.onceGrants('ada')).toEqual([{ accountId: second.accountId, access: 'read' }]);
      expect(service.onceGrants('grace')).toEqual([]);
      service.grant('ada', second.accountId, undefined);
      expect(service.onceGrants('ada')).toEqual([]);
    } finally {
      owner.close();
    }
  });

  it('refuses the next tool call in a running Session after revoking one of two pinned accounts', async () => {
    const { client } = fakeClient();
    const { owner, store, service } = setup(client);
    const effects: Array<() => void> = [];
    try {
      await service.setKey('ak_test_key_1234');
      const accounts = ['work', 'personal'].map((label) => {
        const entry = store.createAccount({ service: 'gmail', label, externalId: `ca_${label}` });
        store.updateAccount(entry.accountId, { status: 'active' });
        service.grant('ada', entry.accountId, 'write');
        return entry;
      });
      const collect = (effect: () => () => void) => {
        effects.push(effect());
      };
      const guard = vi.fn<Context['tools']['guard']>();
      const ctx = { effect: collect, on: vi.fn(), tools: { guard } } as unknown as Context;
      const setupAgent = vi.fn<(setup: BotAgentSetup) => () => void>(() => () => undefined);
      const agent = { session: { id: 'assignment-ada' } } as Agent;
      const plugin = vi.fn(() => ({ dispose: vi.fn() }));
      const agentCtx = {
        effect: collect,
        plugin,
        tools: { register: vi.fn() },
      } as unknown as Context;
      mountConnectors(
        ctx,
        { contributeBotAgentSetup: setupAgent, ownership: { resolve: vi.fn() } as never },
        service,
      );
      const setup = setupAgent.mock.calls[0]![0];
      const helper = { session: { id: 'helper-ada' } } as Agent;
      setup(agentCtx, helper, { botSlug: 'ada', rootRole: 'assignment' });
      await Promise.resolve();
      await Promise.resolve();
      expect(plugin).not.toHaveBeenCalled();
      setup(agentCtx, agent, {
        botSlug: 'ada',
        rootRole: 'assignment',
        connectorCeiling: accounts.map((account) => connectorCapabilities(account.accountId).read),
      });
      await vi.waitFor(() => expect(plugin).toHaveBeenCalledOnce());
      const input = {
        agent,
        name: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
        arguments: {
          tools: [{ tool_slug: 'GMAIL_LIST_THREADS' }],
        },
      } as Parameters<Parameters<Context['tools']['guard']>[0]>[0];
      const dispatchGuard = guard.mock.calls[1]?.[0];
      expect(dispatchGuard?.({ ...input, agent: helper })).toBeDefined();
      expect(dispatchGuard?.(input)).toBeUndefined();
      service.grant('ada', accounts[1]!.accountId, undefined);
      expect(dispatchGuard?.(input)).toContain('changed');
      expect(plugin).toHaveBeenCalledOnce();
      await vi.waitFor(() => expect(plugin).toHaveBeenCalledTimes(2));
      expect(dispatchGuard?.(input)).toBeUndefined();
    } finally {
      for (const dispose of effects.reverse()) dispose();
      owner.close();
    }
  });

  it('stores the key, links an account, syncs it, grants it and pins the Bot session', async () => {
    const { client, calls } = fakeClient();
    const { owner, service, vault, changes } = setup(client);
    try {
      await expect(service.connect({ service: 'gmail' })).rejects.toMatchObject({
        code: 'not-configured',
      });
      const configured = await service.setKey('ak_test_key_1234');
      expect(configured.configured).toBe(true);
      expect(JSON.stringify([...vault.records.values()])).toContain('ak_test_key_1234');
      expect(JSON.stringify(configured)).not.toContain('ak_test_key_1234');
      const { account, url } = await service.connect({
        service: 'Gmail',
        label: 'Work Gmail',
      });
      expect(url).toBe('https://connect.composio.dev/link/abc');
      expect(account).toMatchObject({
        service: 'gmail',
        label: 'Work Gmail',
        status: 'pending',
      });
      await expect(
        service.connect({ service: 'gmail', label: 'Work Gmail' }),
      ).rejects.toMatchObject({
        code: 'invalid',
      });
      expect(await service.session('ada')).toBeUndefined();
      service.grant('ada', account.accountId, 'read');
      expect(await service.session('ada')).toBeUndefined();
      const refreshed = await service.refresh();
      expect(refreshed.accounts[0]).toMatchObject({
        status: 'active',
        identity: 'Work inbox',
        grants: [{ botSlug: 'ada', access: 'read' }],
      });
      expect(connectorAccessMap(service, 'ada')).toEqual({ gmail: 'read' });
      const session = await service.session('ada');
      expect(session).toMatchObject({
        url: 'https://backend.composio.dev/tool_router/trs_1/mcp',
        headers: { 'x-api-key': 'ak_test_key_1234' },
      });
      await service.session('ada');
      expect(calls.filter(([name]) => name === 'session')).toHaveLength(1);
      expect(calls.find(([name]) => name === 'session')?.[3]).toEqual({
        gmail: ['ca_gmail'],
      });
      service.grant('ada', account.accountId, 'write');
      expect(connectorAccessMap(service, 'ada')).toEqual({ gmail: 'write' });
      const relinked = await service.reconnect(account.accountId);
      expect(relinked.url).toBe('https://connect.composio.dev/link/abc');
      expect(relinked.account).toMatchObject({ accountId: account.accountId, status: 'pending' });
      expect(relinked.account.identity).toBeUndefined();
      expect(calls.slice(-2).map(([name]) => name)).toEqual(['removeAccount', 'link']);
      expect(service.forBot('ada')).toMatchObject([
        { accountId: account.accountId, access: 'write' },
      ]);
      await expect(service.reconnect('missing')).rejects.toMatchObject({ code: 'not-found' });
      await service.refresh();
      expect(service.grant('ada', account.accountId, undefined)).toBe(true);
      expect(service.forBot('ada')).toEqual([]);
      expect(() => service.grant('ada', 'missing', 'read')).toThrow(ConnectorError);
      expect(await service.remove(account.accountId)).toBe(true);
      expect(calls.at(-1)).toEqual(['removeAccount', 'ak_test_key_1234', 'ca_gmail']);
      expect((await service.view()).accounts).toEqual([]);
      expect(changes.length).toBeGreaterThan(3);
      await service.clearKey();
      expect((await service.view()).configured).toBe(false);
      expect(vault.records.size).toBe(0);
    } finally {
      owner.close();
    }
  });

  it('treats an app as read-only when any of its accounts is read-only for the Bot', async () => {
    const { client } = fakeClient({
      link: async (_apiKey, _userId, service, alias) => ({
        url: 'https://connect.composio.dev/link/abc',
        accountId: `ca_${service}_${alias.length}`,
      }),
      accounts: async () => [
        { id: 'ca_gmail_4', service: 'gmail', status: 'active' },
        { id: 'ca_gmail_8', service: 'gmail', status: 'active' },
      ],
    });
    const { owner, service } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      const work = await service.connect({ service: 'gmail', label: 'Work' });
      const personal = await service.connect({ service: 'gmail', label: 'Personal' });
      await service.refresh();
      service.grant('ada', work.account.accountId, 'write');
      service.grant('ada', personal.account.accountId, 'read');
      expect(connectorAccessMap(service, 'ada')).toEqual({ gmail: 'read' });
      expect(
        connectorToolDenial(
          'mcp__composio__GMAIL_SEND_EMAIL',
          {},
          connectorAccessMap(service, 'ada'),
        ),
      ).toContain('read-only');
    } finally {
      owner.close();
    }
  });

  it('names a default account after the app even when the name has punctuation', async () => {
    const { client } = fakeClient();
    const { owner, service } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      const { account } = await service.connect({ service: 'twitter' });
      expect(account.label).toBe('X Twitter');
    } finally {
      owner.close();
    }
  });

  it('keeps the key when the credential store cannot delete it', async () => {
    const { client } = fakeClient();
    const { owner, service, vault } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      vault.provider.deleteRecord = async () => {
        throw new Error('locked');
      };
      await expect(service.clearKey()).rejects.toThrow('locked');
      expect((await service.view()).configured).toBe(true);
    } finally {
      owner.close();
    }
  });

  it('erases a deleted Bot grants and keeps the Host accounts', async () => {
    const { client } = fakeClient();
    const { owner, service } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      const { account } = await service.connect({ service: 'notion' });
      service.grant('ada', account.accountId, 'write');
      service.grant('bob', account.accountId, 'read');
      await service.eraseBot('ada');
      expect(service.forBot('ada')).toEqual([]);
      expect(service.forBot('bob')).toHaveLength(1);
      expect(service.available()).toHaveLength(1);
    } finally {
      owner.close();
    }
  });

  it('reports a rejected key without saving it', async () => {
    const { client } = fakeClient({
      verify: async () => {
        const { ComposioError } = await import('../src/connectors/composio.js');
        throw new ComposioError(401, 'Composio returned HTTP 401');
      },
    });
    const { owner, service, vault } = setup(client);
    try {
      await expect(service.setKey('ak_bad_key_1234')).rejects.toMatchObject({
        code: 'invalid',
      });
      await expect(service.setKey('short')).rejects.toMatchObject({
        code: 'invalid',
      });
      expect(vault.records.size).toBe(0);
    } finally {
      owner.close();
    }
  });

  it('names the missing permission when the key is read-only', async () => {
    const { client } = fakeClient({
      link: async () => {
        const { ComposioError } = await import('../src/connectors/composio.js');
        throw new ComposioError(
          403,
          'Composio returned HTTP 403',
          'APIKey_InsufficientPermissions',
        );
      },
    });
    const { owner, service } = setup(client);
    try {
      await service.setKey('ak_read_only_1234');
      await expect(service.connect({ service: 'gmail' })).rejects.toMatchObject({
        code: 'invalid',
        message: expect.stringContaining('write access to Session management'),
      });
    } finally {
      owner.close();
    }
  });

  it('resolves the strongest access through the grant resolver', () => {
    const grants = [
      {
        botSlug: 'ada',
        accountId: 'a',
        access: 'read' as const,
        grantedAt: '',
      },
      {
        botSlug: 'ada',
        accountId: 'b',
        access: 'write' as const,
        grantedAt: '',
      },
    ];
    expect(connectorAccess(grants, 'a')).toBe('read');
    expect(connectorAccess(grants, 'b')).toBe('write');
    expect(connectorAccess(grants, 'c')).toBeUndefined();
  });
});

describe('Composio sessions after a failed mount', () => {
  it('forgets only the failed session, so the next one is new', async () => {
    let made = 0;
    const { client } = fakeClient({
      session: async () => ({ sessionId: 's', url: `https://backend.composio.dev/${++made}` }),
    });
    const { owner, store, service } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      const account = store.createAccount({
        service: 'gmail',
        label: 'Work',
        externalId: 'ca_work',
      });
      store.updateAccount(account.accountId, { status: 'active' });
      service.grant('ada', account.accountId, 'read');
      service.grant('bea', account.accountId, 'read');
      const ada = await service.session('ada');
      const bea = await service.session('bea');
      await service.forgetSession('https://backend.composio.dev/other');
      expect((await service.session('ada'))?.url).toBe(ada?.url);
      await service.forgetSession(ada!.url);
      await service.forgetSession(ada!.url);
      const next = await service.session('ada');
      expect(next?.url).not.toBe(ada?.url);
      expect(next?.signature).toBe(ada?.signature);
      expect((await service.session('bea'))?.url).toBe(bea?.url);
      await service.forgetSession(ada!.url);
      expect((await service.session('ada'))?.url).toBe(next?.url);
      expect(made).toBe(3);
    } finally {
      owner.close();
    }
  });
});

describe('apps without reviewed reads', () => {
  it('says so in the catalog for an app to connect, to request and already granted', async () => {
    const { client } = fakeClient();
    const { owner, store, service } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      const add = (app: string) => {
        const account = store.createAccount({ service: app, label: app, externalId: `ca_${app}` });
        store.updateAccount(account.accountId, { status: 'active' });
        return account.accountId;
      };
      const apps = [
        { service: 'stripe', name: 'Stripe', summary: 'Payments', featured: false },
        { service: 'gmail', name: 'Gmail', summary: 'Mail', featured: true },
      ];
      const catalog = () => connectorCatalogFor(service, 'ada', true, undefined, apps);
      const summaries = Object.fromEntries(
        catalog().catalog.map((entry) => [entry.service, entry.summary]),
      );
      expect(summaries['stripe']).toContain('Payments Tobs has no reviewed reads for Stripe');
      expect(summaries['gmail']).toBe('Mail');
      for (const summary of Object.entries(summaries))
        expect(summary[1].includes('reviewed reads'), summary[0]).toBe(summary[0] === 'stripe');
      expect(catalog().next).not.toContain('reviewed reads');
      const gmail = add('gmail');
      expect(catalog().next).not.toContain('reviewed reads');
      const stripe = add('stripe');
      expect(catalog().next).toContain('no reviewed reads for');
      service.grant('ada', gmail, 'read');
      service.grant('ada', stripe, 'read');
      expect(catalog().next).toContain('do not request Write access unless the user chooses it');
    } finally {
      owner.close();
    }
  });
});

describe('connector tool policy', () => {
  it('counts a Composio tool as a read only when it is on the reviewed list', () => {
    expect(composioRead('GMAIL_FETCH_EMAILS', {})).toBe(true);
    expect(composioRead('GOOGLECALENDAR_EVENTS_LIST', {})).toBe(true);
    expect(composioRead('GMAIL_SEND_EMAIL', {})).toBe(false);
    expect(composioRead('GMAIL_CREATE_EMAIL_DRAFT', {})).toBe(false);
    expect(composioRead('GITHUB_LIST_AND_DELETE', {})).toBe(false);
    expect(composioRead('NOTION_PAGE', {})).toBe(false);
  });

  it('allows discovery, gates execution by service and access, and refuses sandboxes', () => {
    const access = { gmail: 'read', googlecalendar: 'write' } as const;
    const tool = (raw: string) => 'mcp__composio__' + raw;
    expect(connectorToolDenial('bash', {}, access)).toBeUndefined();
    expect(connectorToolDenial(tool('COMPOSIO_SEARCH_TOOLS'), {}, access)).toBeUndefined();
    expect(
      connectorToolDenial(
        tool('COMPOSIO_MULTI_EXECUTE_TOOL'),
        {
          tools: [
            { tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {} },
            { tool_slug: 'GOOGLECALENDAR_CREATE_EVENT', arguments: {} },
          ],
        },
        access,
      ),
    ).toBeUndefined();
    expect(
      connectorToolDenial(
        tool('COMPOSIO_MULTI_EXECUTE_TOOL'),
        { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: {} }] },
        access,
      ),
    ).toContain('read-only');
    expect(
      connectorToolDenial(
        tool('COMPOSIO_MULTI_EXECUTE_TOOL'),
        { tools: [{ tool_slug: 'SLACK_FETCH_MESSAGES' }] },
        access,
      ),
    ).toContain('not granted');
    expect(
      connectorToolDenial(tool('COMPOSIO_MULTI_EXECUTE_TOOL'), { tools: [] }, access),
    ).toContain('tool_slug');
    expect(connectorToolDenial(tool('COMPOSIO_REMOTE_WORKBENCH'), {}, access)).toContain(
      'not available',
    );
    expect(connectorToolDenial(tool('GMAIL_SEND_EMAIL'), {}, access)).toContain('read-only');
    expect(connectorToolDenial(tool('COMPOSIO_SEARCH_TOOLS'), {}, {})).toContain(
      'No App connection',
    );
  });
});

describe('connector catalog for a Bot', () => {
  it('lists granted and requestable accounts and narrows the catalog by the user words', async () => {
    const { client } = fakeClient();
    const { owner, service } = setup(client);
    try {
      expect(connectorCatalogFor(service, 'ada', false).next).toContain('Composio API key');
      await service.setKey('ak_test_key_1234');
      const { account } = await service.connect({ service: 'gmail' });
      await service.refresh();
      const requestable = connectorCatalogFor(service, 'ada', true, '能不能帮我看一下 email');
      expect(requestable.requestable).toEqual([
        {
          account_id: account.accountId,
          service: 'gmail',
          name: 'Gmail',
          label: 'Gmail',
        },
      ]);
      expect(requestable.catalog).toMatchObject([
        { kind: 'app', service: 'google_workspace', connected: false },
        { kind: 'app', service: 'gmail', connected: true, account_id: account.accountId },
        { kind: 'app', service: 'outlook', connected: false },
      ]);
      expect(requestable.next).toContain('connector_request');
      service.grant('ada', account.accountId, 'read');
      const granted = connectorCatalogFor(service, 'ada', true);
      expect(granted.granted).toMatchObject([
        { service: 'gmail', access: 'read', status: 'active' },
      ]);
      expect(granted.requestable).toEqual([]);
      expect(granted.next).toContain('COMPOSIO_MULTI_EXECUTE_TOOL');
      expect(granted.mcp_servers).toMatchObject([
        { kind: 'mcp', connected: false },
        {},
        {},
        {},
        {},
      ]);
      expect(JSON.stringify(granted)).not.toContain('ak_test_key_1234');
    } finally {
      owner.close();
    }
  });
});

describe('connector app search', () => {
  it('puts featured apps first, adds Composio results and keeps Chinese words local', async () => {
    const { client, calls } = fakeClient();
    const { owner, service } = setup(client);
    try {
      const offline = await service.searchApps('email');
      expect(offline.source).toBe('featured');
      expect(offline.apps.map((app) => app.service)).toEqual(['gmail', 'outlook']);
      await service.setKey('ak_test_key_1234');
      const found = await service.searchApps('帮我看 email');
      expect(found.source).toBe('composio');
      expect(found.apps.map((app) => app.service)).toEqual([
        'gmail',
        'outlook',
        'hubspot',
        'capsule_crm',
      ]);
      expect(found.offline).toBeUndefined();
      expect(found).toMatchObject({ next: 'c2', total: 2007 });
      expect(calls.filter((call) => call[0] === 'toolkits').at(-1)).toEqual([
        'toolkits',
        'ak_test_key_1234',
        'email',
        undefined,
      ]);
      const chinese = await service.searchApps('邮件');
      expect(chinese.source).toBe('featured');
      expect(chinese.apps.map((app) => app.service)).toEqual(['gmail', 'outlook']);
      const next = await service.searchApps('email', 'c2');
      expect(next.apps.map((app) => app.service)).toEqual(['hubspot', 'capsule_crm']);
      const empty = await service.searchApps('email', '');
      expect(empty.apps.map((app) => app.service).slice(0, 2)).toEqual(['gmail', 'outlook']);
      expect(calls.filter((call) => call[0] === 'toolkits').at(-1)?.[3]).toBeUndefined();
      expect(service.appName('capsule_crm')).toBe('Capsule CRM');
      const { account } = await service.connect({ service: 'capsule_crm' });
      expect(account.label).toBe('Capsule CRM');
      expect((await service.view()).accounts).toMatchObject([
        { service: 'capsule_crm', name: 'Capsule CRM' },
      ]);
      expect(JSON.stringify(found)).not.toContain('ak_test_key_1234');
    } finally {
      owner.close();
    }
  });

  it('falls back to the featured apps when Composio fails', async () => {
    const { client } = fakeClient({
      toolkits: async () => {
        throw new ComposioError(503, 'down');
      },
    });
    const { owner, service } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      const found = await service.searchApps('calendar');
      expect(found).toMatchObject({ source: 'featured', offline: true });
      expect(found.apps.map((app) => app.service)).toContain('googlecalendar');
      await expect(service.searchApps('calendar', 'c2')).rejects.toThrow('unavailable');
    } finally {
      owner.close();
    }
  });

  it('falls back to the featured apps when Composio cannot be reached', async () => {
    const { client } = fakeClient({
      toolkits: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const { owner, service } = setup(client);
    try {
      await service.setKey('ak_test_key_1234');
      const found = await service.searchApps('');
      expect(found).toMatchObject({ source: 'featured', offline: true });
      expect(found.apps.length).toBeGreaterThan(0);
      await expect(service.searchApps('', 'c2')).rejects.toThrow('fetch failed');
      const chinese = await service.searchApps('邮件');
      expect(chinese.offline).toBeUndefined();
    } finally {
      owner.close();
    }
  });
});

describe('connector app logos', () => {
  it('fetches each logo once and skips invalid services', async () => {
    const { client, calls } = fakeClient();
    const { owner, service } = setup(client);
    try {
      expect(await service.logos(['capsule_crm', 'nologo', 'Bad Slug', 'capsule_crm'])).toEqual({
        capsule_crm: 'data:image/png;base64,AA==',
      });
      expect(await service.logos(['capsule_crm', 'nologo'])).toEqual({
        capsule_crm: 'data:image/png;base64,AA==',
      });
      expect(calls.filter((call) => call[0] === 'logo')).toEqual([
        ['logo', 'capsule_crm'],
        ['logo', 'nologo'],
      ]);
    } finally {
      owner.close();
    }
  });

  it('retries a logo after a network failure', async () => {
    let attempts = 0;
    const { client } = fakeClient({
      logo: async () => {
        attempts += 1;
        if (attempts === 1) throw new TypeError('fetch failed');
        return 'data:image/png;base64,AA==';
      },
    });
    const { owner, service } = setup(client);
    try {
      expect(await service.logos(['zoho'])).toEqual({});
      expect(await service.logos(['zoho'])).toEqual({ zoho: 'data:image/png;base64,AA==' });
    } finally {
      owner.close();
    }
  });

  it('accepts images and rejects active SVG content', async () => {
    const bodies: Record<string, { type: string; body: string }> = {
      plain: { type: 'image/svg+xml', body: '<svg viewBox="0 0 1 1"><path fill="url(#g)"/></svg>' },
      script: { type: 'image/svg+xml', body: '<svg><script>alert(1)</script></svg>' },
      handler: { type: 'image/svg+xml', body: '<svg onload="x()"></svg>' },
      remote: { type: 'image/svg+xml', body: '<svg><a href="https://x.dev">a</a></svg>' },
      png: { type: 'image/png', body: 'PNG' },
      html: { type: 'text/html', body: '<html></html>' },
      doctype: {
        type: 'image/svg+xml',
        body: '<?xml version="1.0"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd">\n<!-- logo -->\n<svg><path/></svg>',
      },
      entity: {
        type: 'image/svg+xml',
        body: '<!DOCTYPE svg [<!ENTITY a "b">]><svg>&a;</svg>',
      },
      fallback: {
        type: 'image/svg+xml',
        body: '<svg><pattern id="composio-fallback-grid"/></svg>',
      },
    };
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(url);
      const name = url.split('/').pop()!;
      const entry = bodies[name];
      if (entry === undefined) return new Response('', { status: 404 });
      return new Response(entry.body, { status: 200, headers: { 'content-type': entry.type } });
    }) as unknown as typeof fetch;
    const client = createComposioClient({ fetch: fetchImpl });
    expect(await client.logo('plain')).toBe(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg viewBox="0 0 1 1"><path fill="url(#g)"/></svg>')}`,
    );
    expect(await client.logo('png')).toBe('data:image/png;base64,UE5H');
    expect(await client.logo('doctype')).toBe(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg><path/></svg>')}`,
    );
    for (const name of ['script', 'handler', 'remote', 'html', 'entity', 'fallback', 'missing'])
      expect(await client.logo(name)).toBeUndefined();
    expect(urls[0]).toBe('https://logos.composio.dev/api/plain');
  });
});

describe('Composio client', () => {
  it('sends the key header, pins accounts in the session and rejects an untrusted MCP URL', async () => {
    const requests: Array<{ url: string; init: RequestInit }> = [];
    let mcpUrl = 'https://backend.composio.dev/tool_router/trs_9/mcp';
    const fetchImpl = (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return new Response(
        JSON.stringify({
          session_id: 'trs_9',
          mcp: { type: 'http', url: mcpUrl },
        }),
        {
          status: 200,
        },
      );
    }) as unknown as typeof fetch;
    const client = createComposioClient({ fetch: fetchImpl });
    const session = await client.session('ak_1', 'botharness_u', {
      gmail: ['ca_1', 'ca_2'],
      notion: ['ca_3'],
    });
    expect(session.url).toBe(mcpUrl);
    const body = JSON.parse(String(requests[0]!.init.body)) as Record<string, unknown>;
    expect(new Headers(requests[0]!.init.headers).get('x-api-key')).toBe('ak_1');
    expect(body).toMatchObject({
      user_id: 'botharness_u',
      toolkits: { enable: ['gmail', 'notion'] },
      connected_accounts: { gmail: ['ca_1', 'ca_2'], notion: ['ca_3'] },
      manage_connections: { enable: false },
      multi_account: { require_explicit_selection: true },
    });
    mcpUrl = 'https://evil.example/mcp';
    await expect(client.session('ak_1', 'botharness_u', { gmail: ['ca_1'] })).rejects.toThrow(
      'untrusted MCP URL',
    );
  });

  it('maps account pages to statuses and identities', async () => {
    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'ca_1',
              status: 'ACTIVE',
              toolkit: { slug: 'GMAIL' },
              state: { val: { email: 'a@b.c' } },
            },
            { id: 'ca_2', status: 'INITIATED', toolkit: { slug: 'notion' } },
            { id: 'ca_3', status: 'EXPIRED', toolkit: { slug: 'slack' } },
          ],
          next_cursor: null,
        }),
        { status: 200 },
      )) as unknown as typeof fetch;
    const accounts = await createComposioClient({ fetch: fetchImpl }).accounts('ak_1', 'u');
    expect(accounts).toEqual([
      { id: 'ca_1', service: 'gmail', status: 'active', identity: 'a@b.c' },
      { id: 'ca_2', service: 'notion', status: 'pending' },
      { id: 'ca_3', service: 'slack', status: 'expired' },
    ]);
  });
});
