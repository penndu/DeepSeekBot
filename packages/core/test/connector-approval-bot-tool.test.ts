import { Context } from '@deepseek-ai/cordis';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import { ToolRuntime } from '@deepseek-ai/dsh-tools';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { createDshBotAgentAdapter } from '../src/agent-adapter.js';
import { createSqliteChannelStore } from '../src/channels/sqlite-store.js';
import { ConnectorService } from '../src/connectors/service.js';
import { createConnectorStore } from '../src/connectors/store.js';
import { createBotRuntime } from '../src/core.js';
import { attachOperationalModule, mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { createConnectorsContribution } from '../src/features/connectors/contribution.js';
import { mountGoogleTools } from '../src/features/connectors/google-tools.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { executeNativeTool, installNativeTools } from '../src/runtime/native-agent-compat.js';
import { createSessionOwnership } from '../src/sessions/ownership.js';
import type { ApprovalReview } from '../src/workspaces/approval-reviewer.js';
import { ChannelToolApproval } from '../src/workspaces/tool-approval.js';
import { createToolApprovalRuleStore } from '../src/workspaces/tool-approval-rules.js';
import { FakeAgentHost } from './dsh-agent-host-fixture.js';
import { createTempRoot, FIXED_NOW, trackTestOwner } from './helpers.js';
import { createTestRegistry } from './registry-fixture.js';
import { createTestWorkspaceGrants } from './workspace-grant-fixture.js';

const mail = { to: 'ann@example.com', subject: 'Renewal', body: 'Hi' };

function fixture() {
  const home = createTempRoot('botharness-bot-tool-');
  const registry = createTestRegistry({ rootDir: join(home, 'bots'), now: FIXED_NOW });
  registry.create({ slug: 'ada', displayName: 'Ada' });
  const owner = trackTestOwner(
    mountOperationalDatabase({ dshHome: home, schemaPlan: BOT_HARNESS_SCHEMA_PLAN }),
  );
  const channels = createSqliteChannelStore({
    database: attachOperationalModule(owner, 'channel'),
    rootDir: join(home, 'channels'),
  });
  channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, 'ada', 'Ada');
  const ownership = createSessionOwnership(attachOperationalModule(owner, 'session-ownership'));
  const store = createConnectorStore(attachOperationalModule(owner, 'connectors'));
  const service = new ConnectorService({ store, credentials: () => undefined });
  const account = store.createAccount({
    provider: 'google',
    service: 'google_workspace',
    label: 'Work',
    externalId: 'sub',
  }).accountId;
  store.updateAccount(account, { status: 'active', identity: 'w@example.com', access: 'write' });
  service.grant('ada', account, 'write');
  const sent = vi.fn();
  vi.spyOn(service.google, 'call').mockImplementation(async (input) => {
    input.authorize();
    sent();
    return {};
  });
  const rules = createToolApprovalRuleStore(attachOperationalModule(owner, 'tool-approval-rules'));
  const review = vi.fn(async (): Promise<ApprovalReview> => ({ outcome: 'allow', reason: 'ok' }));
  const agents = createDshBotAgentAdapter({
    agents: new FakeAgentHost({ kind: 'completed' }),
    featureContributions: [createConnectorsContribution()],
    onAgentSetup: (ctx, agent) => {
      mountGoogleTools({
        agentCtx: ctx,
        service,
        botSlug: 'ada',
        scope: { sessionId: agent.session.id },
        live: () => true,
        approval: () => broker,
      });
      Object.assign(ctx.tools, {
        execute: async (input: {
          name: string;
          arguments: unknown;
          callId: string;
          signal: AbortSignal;
        }) => {
          const tool = ctx.tools.get(input.name);
          if (!tool) throw new Error('Missing fixture tool');
          const native = new Context();
          const providers = native.plugin({
            name: 'bot-tool-services',
            apply(c: Context) {
              c.provide('systemPrompt', {
                tools: () => () => undefined,
                section: () => () => undefined,
                getSectionOrder: () => 1,
              });
            },
          });
          const runtime = native.plugin(ToolRuntime, {});
          try {
            await providers.await();
            await runtime.await();
            native.tools.register(tool);
            await native.inject(['tools'], (c) => installNativeTools(c)).await();
            return await executeNativeTool(native, {
              ...input,
              agent,
              callId: ToolCallId(input.callId),
            });
          } finally {
            await runtime.dispose();
            await providers.dispose();
          }
        },
      });
    },
    defaultModel: { currentSelection: () => ({ provider: 'test', model: 'test' }) },
    orchestratorCwd: () => join(home, 'memory'),
    ensureWorkspace: () => undefined,
  });
  const runtime = createBotRuntime({
    database: owner,
    ownership,
    grants: createTestWorkspaceGrants(owner, home),
    registry,
    channels,
    agents,
    now: FIXED_NOW,
  });
  const broker: ChannelToolApproval = new ChannelToolApproval(
    channels,
    ownership,
    rules,
    undefined,
    undefined,
    undefined,
    (query) => runtime.toolApprovalOrigin?.(query),
    {
      template: () => ({ name: 'office', text: 'Mail is fine.' }),
      review,
      log: () => undefined,
    },
    () => true,
    undefined,
    (query) => runtime.hasDirectToolInvocation?.(query) === true,
  );
  attachOperationalModule(owner, 'tool-approval-rules').transaction((db) =>
    rules.insertConnectors(db, [
      {
        botSlug: 'ada',
        role: 'orchestrator',
        scopeKey: JSON.stringify([
          JSON.stringify(['orchestrator', join(home, 'memory')]),
          'connector-action',
          'google',
          'google_gmail_send',
          account,
          service.ruleAuthority('ada', account),
          'local',
        ]),
        toolName: 'connector:google_gmail_send',
        input: JSON.stringify({ app: 'Gmail', action: 'Send email', account: 'Work' }),
      },
    ]),
  );
  return { runtime, broker, review, sent, rules };
}

describe('connector calls through bot-tool', () => {
  it('asks even when the target Bot has a rule, a Template and Full Access', async () => {
    const f = fixture();
    const run = f.runtime.runDirectBotTool!(
      'ada',
      'google_gmail_send',
      mail,
      new AbortController().signal,
      undefined,
      undefined,
      OWNER_HUMAN_CONTEXT,
    ).catch((error: unknown) => error);
    await Promise.race([
      run.then((value) => {
        throw new Error(
          `bot-tool answered without a card: ${JSON.stringify(value)} ${String(value)}`,
        );
      }),
      vi.waitFor(() => expect(f.broker.requests('ada')).toHaveLength(1)),
    ]);
    expect(f.sent).not.toHaveBeenCalled();
    expect(f.review).not.toHaveBeenCalled();
    const [card] = f.broker.requests('ada');
    expect(card).toMatchObject({ connectorRuleOff: 'delegated' });
    expect(card).not.toHaveProperty('connectorRule');
    expect(
      await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', card!.messageId, 'allowed-always-tool'),
    ).toBe(false);
    expect(await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', card!.messageId, 'allowed-once')).toBe(
      true,
    );
    await run;
    expect(f.sent).toHaveBeenCalledOnce();
    expect(f.rules.list('ada')[0]?.autoApprovedCount).toBe(0);
  });
});
