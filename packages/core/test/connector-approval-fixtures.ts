import type { Agent } from '@deepseek-ai/dsh-agent';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import type { ToolExecution, ToolRunContext } from '@deepseek-ai/dsh-tools';
import { expect, vi } from 'vitest';

import { createBridgeMethods } from '../src/bridge/methods.js';
import { ConnectorService, type ConnectorSessionScope } from '../src/connectors/service.js';
import { createConnectorStore } from '../src/connectors/store.js';
import { connectorToolDenial } from '../src/connectors/policy.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { installConnectorRules } from '../src/features/connectors/approval-rules.js';
import { connectorAccessMap, runComposioInvocation } from '../src/features/connectors/plugin.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { createCore } from '../src/plugin.js';
import type { BotAgentAdapter } from '../src/runtime/bot-runtime.js';
import { ChannelToolApproval, type ToolAutoApproval } from '../src/workspaces/tool-approval.js';
import { createTempRoot } from './helpers.js';

export const BATCH = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';
export const sendMail = (extra: Record<string, unknown> = {}, body = 'Hi') => ({
  tool_slug: 'GMAIL_SEND_EMAIL',
  arguments: { recipient_email: 'ann@example.com', subject: 'Renewal', body },
  ...extra,
});

const agents: BotAgentAdapter = {
  async runOrchestrator() {},
  async runAssignment() {},
  async close() {},
  requestAssignment() {
    throw new Error('No Assignment expected');
  },
};

export interface ConnectorFixtureOptions {
  dshHome?: string;
  auto?: ToolAutoApproval;
  fullAccess?: () => boolean;
}

export function connectorFixture(options: ConnectorFixtureOptions = {}) {
  const dshHome = options.dshHome ?? createTempRoot('botharness-connector-rules-');
  const core = createCore({ dshHome, agents });
  const store = createConnectorStore(
    attachOperationalModule(core.operationalDatabase, 'connectors'),
  );
  const records = new Map<unknown, unknown>();
  const listed: unknown[] = [];
  const service = new ConnectorService({
    store,
    credentials: () => ({
      readRecord: async (key) => records.get(key) as never,
      modifyRecord: async (key, change) => {
        const next = await change(records.get(key) as never);
        records.set(key, next);
        return next;
      },
      deleteRecord: async (key) => {
        records.delete(key);
      },
    }),
    client: {
      verify: async () => undefined,
      removeAccount: async () => undefined,
      link: async () => ({
        accountId: `ca_${records.size}_${Math.random()}`,
        url: 'https://x.test',
      }),
      accounts: async () => listed,
    } as never,
  });
  const scopes = { base: '/project' };
  if (core.registry.get('ada') === undefined) {
    core.registry.create({ slug: 'ada', displayName: 'Ada' });
    core.registry.create({ slug: 'grace', displayName: 'Grace' });
  }
  const dm = core.channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, 'ada', 'Ada')!;
  const claim = (
    sessionId: string,
    claimed: {
      botSlug?: string;
      rootRole?: 'orchestrator' | 'assignment';
      parentSessionId?: string;
    } = {},
  ) => {
    if (core.ownership.resolve(sessionId) === undefined)
      core.ownership.claim({
        sessionId,
        botSlug: claimed.botSlug ?? 'ada',
        rootRole: claimed.rootRole ?? 'orchestrator',
        ...(claimed.parentSessionId === undefined
          ? {}
          : { parentSessionId: claimed.parentSessionId, provenance: 'subagent' as const }),
        at: '2026-12-01T08:00:00Z',
      });
  };
  claim('main');
  const broker = new ChannelToolApproval(
    core.channels,
    core.ownership,
    core.toolRules,
    (agent, owner) => JSON.stringify([owner.rootRole, agent.session.header.cwd, scopes.base]),
    undefined,
    undefined,
    undefined,
    options.auto,
    options.fullAccess,
    core.team.approvals,
  );
  const methods = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...core, toolApproval: broker });
  const uninstall = installConnectorRules(core, service);
  const add = (label: string, app = 'gmail', externalId = `ca_${label}`) => {
    const account = store.createAccount({ service: app, label, externalId });
    store.updateAccount(account.accountId, { status: 'active', identity: `${label}@example.com` });
    return account.accountId;
  };
  const dispatched = vi.fn<(args: unknown) => void>();
  let calls = 0;
  const invoke = (
    args: unknown,
    call: {
      sessionId?: string;
      name?: string;
      scope?: ConnectorSessionScope;
      beforeClaim?: () => void | Promise<void>;
      signal?: AbortSignal;
    } = {},
  ) => {
    const sessionId = call.sessionId ?? 'main';
    const scope = call.scope ?? { sessionId };
    const botSlug = core.ownership.resolve(sessionId)!.botSlug;
    const name = call.name ?? BATCH;
    const agent = {
      id: sessionId,
      session: { id: sessionId, header: { cwd: '/project' }, snapshotEvents: () => [] },
    } as unknown as Agent;
    const callId = ToolCallId(`call-${(calls += 1)}`);
    const execution: ToolExecution = {
      name,
      arguments: args,
      agent,
      callId,
      rootCallId: callId,
      token: Symbol('call') as ToolRunContext['token'],
      signal: call.signal ?? new AbortController().signal,
    } as ToolExecution;
    const result = runComposioInvocation({
      service,
      botSlug,
      scope,
      execution,
      approve: broker,
      authorize: () => {
        const access = connectorAccessMap(service, botSlug, scope);
        const denial = connectorToolDenial(name, args, access);
        if (denial !== undefined) throw new Error(denial);
        return access;
      },
      dispatch: async (claimOnce) => {
        await call.beforeClaim?.();
        const finish = claimOnce();
        dispatched(args);
        finish?.();
        return 'ran';
      },
    });
    return result.catch((error: unknown) => error as Error);
  };
  const pending = () => broker.requests('ada');
  const card = async () => {
    await vi.waitFor(() => {
      if (pending().length === 0) throw new Error('No card yet');
    });
    return pending()[0]!;
  };
  const decide = async (outcome: 'allowed-once' | 'allowed-always-tool' | 'rejected') => {
    const request = await card();
    return broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, outcome);
  };
  const rules = (slug = 'ada') => core.toolRules.list(slug);
  const live = (slug = 'ada') => rules(slug).filter((rule) => rule.revokedAt === undefined);
  const always = async (args: unknown) => {
    const result = invoke(args);
    const accepted = await decide('allowed-always-tool');
    return { accepted, result: await result };
  };
  return {
    core,
    service,
    store,
    broker,
    methods,
    dm,
    dshHome,
    scopes,
    listed,
    claim,
    add,
    invoke,
    dispatched,
    pending,
    card,
    decide,
    always,
    rules,
    live,
    async close() {
      uninstall();
      broker.close();
      await core.runtime.close();
      core.externalMessaging.close();
      core.live.close();
      core.operationalDatabase.close();
    },
  };
}

export type ConnectorFixture = ReturnType<typeof connectorFixture>;

export async function asks(f: ConnectorFixture, args: unknown, call = {}) {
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

export async function runs(f: ConnectorFixture, args: unknown, call = {}) {
  expect(await f.invoke(args, call)).toBe('ran');
  expect(f.pending()).toEqual([]);
}
