import { Context } from '@deepseek-ai/cordis';
import { AgentRegistry } from '@deepseek-ai/dsh-agent';
import { AgentLoop } from '@deepseek-ai/dsh-agent-loop';
import {
  LlmAdapter,
  LlmRuntime,
  ToolCallId,
  type GenerateOptions,
  type StreamChunk,
} from '@deepseek-ai/dsh-llm';
import { SandboxPolicyService } from '@deepseek-ai/dsh-sandbox-policy';
import { SessionId, SessionStore } from '@deepseek-ai/dsh-session';
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection';
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt';
import { ToolRuntime } from '@deepseek-ai/dsh-tools';
import { ApprovalService } from '@deepseek-ai/dsh-user-approval';
import { afterEach, expect, vi } from 'vitest';
import { createBridgeMethods } from '../src/bridge/methods.js';
import { createConnectorStore } from '../src/connectors/store.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { apply, type BotHarnessCore } from '../src/plugin.js';
import { ChannelToolApproval } from '../src/workspaces/tool-approval.js';
import { createTempRoot } from './helpers.js';

const contexts: Context[] = [];
export const primary = { provider: 'fixture', model: 'fixture' };
afterEach(async () => {
  for (const ctx of contexts.splice(0).reverse()) await ctx.fiber.dispose();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

class RequestModel extends LlmAdapter {
  calls: Array<
    (options: GenerateOptions) => { id: string; name: string; args: unknown } | undefined
  > = [];
  beforeCall?: () => Promise<void>;

  override async listModels(provider: string) {
    return [primary.model, 'next'].map((id) => ({ provider, id, name: id }));
  }

  override async resolveModel(provider: string, id: string) {
    return { provider, id, name: id, context: { contextWindow: 200_000 } };
  }

  override async *stream(options: GenerateOptions): AsyncGenerator<StreamChunk> {
    await this.beforeCall?.();
    const call = this.calls.shift()?.(options);
    const block = call
      ? {
          type: 'tool-call' as const,
          id: ToolCallId(call.id),
          name: call.name,
          arguments: JSON.stringify(call.args),
        }
      : { type: 'text' as const, text: 'Done' };
    yield { type: 'block-start', index: 0, blockType: block.type };
    yield { type: 'block-end', index: 0, block };
    yield { type: 'finish', reason: { kind: call ? 'tool-calls' : 'stop' } };
  }
}

export async function fixture() {
  const home = createTempRoot('connector-request-routing-');
  vi.stubEnv('DSH_HOME', home);
  const ctx = new Context().extend({ invocation: { peer: { principal: { kind: 'owner' } } } });
  contexts.push(ctx);
  const model = new RequestModel();
  await ctx.plugin(LlmRuntime).await();
  ctx.get('llm')!.registerAdapter([primary.provider], model);
  await ctx.plugin(SessionStore).await();
  ctx.provide('agentDefaultModel', { currentSelection: () => primary } as never);
  await ctx.plugin(SystemPrompt, {}).await();
  ctx.provide('fs', {} as never);
  ctx.provide('shell', {} as never);
  new SessionProjectionRegistry(ctx);
  await ctx.plugin(AgentRegistry).await();
  await ctx.plugin(SandboxPolicyService, { mode: 'workspace-write', workspaceRoot: home }).await();
  await ctx.plugin(ApprovalService, { policy: 'ask' }).await();
  await ctx.plugin(ToolRuntime, {}).await();
  await ctx.plugin(AgentLoop, {}).await();

  const requests = vi.spyOn(ChannelToolApproval.prototype, 'ask');
  apply(ctx, { enabled: true });
  const core: BotHarnessCore | undefined = ctx.get('botharness');
  if (!core?.connectors) throw new Error('Missing connectors');
  expect(core.registry.create({ slug: 'ada', displayName: 'Ada' }).ok).toBe(true);
  const store = createConnectorStore(
    attachOperationalModule(core.operationalDatabase, 'connectors'),
  );
  const account = store.createAccount({
    service: 'gmail',
    label: 'Private inbox',
    externalId: 'qa',
  });
  store.updateAccount(account.accountId, { status: 'active', identity: 'private@example.test' });
  model.calls.push(() => ({
    id: 'request',
    name: 'connector_request',
    args: { account_id: account.accountId, access: 'read', reason: 'Check the private inbox' },
  }));
  const bridge = (human: typeof owner) => {
    const toolApproval = requests.mock.contexts.at(-1);
    if (!(toolApproval instanceof ChannelToolApproval)) throw new Error('Missing approval broker');
    return createBridgeMethods(human, { ...core, toolApproval });
  };
  const toolResult = (sessionId: string) => {
    const session = ctx.get('agents')?.get(SessionId(sessionId))?.session;
    const event = session
      ?.snapshotEvents()
      .find((item) => item.type === 'tool/result' && item.data.message.toolCallId === 'request');
    if (event?.type !== 'tool/result') throw new Error('Missing connector request result');
    return event.data.message;
  };
  return { account, bridge, core, model, toolResult };
}

export type Fixture = Awaited<ReturnType<typeof fixture>>;

export async function ownerCard(core: Fixture['core'], human = owner) {
  const find = () => {
    for (const dm of core.channels.list()) {
      if (
        dm.type !== 'dm' ||
        dm.botSlug !== 'ada' ||
        (dm.dmHumanId ?? owner.humanId) !== human.humanId
      )
        continue;
      for (const message of core.channels.readMessages(dm.id)) {
        if (message.toolApprovalRequest?.toolName === 'connector_request')
          return {
            channelId: dm.id,
            messageId: message.id,
            sessionId: message.toolApprovalRequest.sessionId,
          };
      }
    }
    throw new Error('Missing connector request in the Owner DM');
  };
  return vi.waitFor(find, { timeout: 10_000 });
}

export function requestedOrigin(
  core: BotHarnessCore,
  { channelId, messageId }: { channelId: string; messageId: string },
) {
  return core.channels.message(channelId, messageId)?.toolApprovalRequest?.connectorRequestOrigin;
}
