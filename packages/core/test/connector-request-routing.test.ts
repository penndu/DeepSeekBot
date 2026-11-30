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
import { afterEach, expect, it, vi } from 'vitest';
import { createBridgeMethods } from '../src/bridge/methods.js';
import { runConnectorCommand } from '../src/cli/cli-connectors.js';
import { createConnectorStore } from '../src/connectors/store.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { apply, type BotHarnessCore } from '../src/plugin.js';
import { ChannelToolApproval } from '../src/workspaces/tool-approval.js';
import { createTempRoot } from './helpers.js';
import { connectLarkApprovalFixture } from './lark-approval-fixtures.js';

const contexts: Context[] = [];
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

it.each(['Lark', 'Group'] as const)(
  'only shows the Owner card when a second Lark conversation steers a %s turn',
  async (first) => {
    const state = await fixture();
    const { bridge, core, model } = state;
    const lark = await connectLarkApprovalFixture(core, {
      ordinaryRole: true,
      recordReplies: true,
    });
    lark.allowConversation('oc_second', 'ou_bob');
    const entered = Promise.withResolvers<void>();
    const proceed = Promise.withResolvers<void>();
    model.beforeCall = () => {
      entered.resolve();
      return proceed.promise;
    };
    const group =
      first === 'Group'
        ? core.channels.createGroup(owner, { name: 'Group', members: ['ada'] })
        : undefined;
    try {
      if (group) {
        await core.channels.appendMessage(owner, group.id, {
          id: 'group-source',
          at: new Date().toISOString(),
          author: { kind: 'human' },
          body: '@Ada check the inbox',
          mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
        });
        core.runtime.admitGroupMessage(group.id, 'group-source');
      } else {
        await lark.text('First conversation');
      }
      await entered.promise;
      const sessionId = core.runtime.currentOrchestratorSessionId('ada');
      if (!sessionId) throw new Error('Missing live Session');
      const earlier = core.runtime.turnSourceEventIds('ada', sessionId) ?? [];
      await lark.text('Second conversation', undefined, 'ou_bob', 'oc_second');
      await vi.waitFor(() =>
        expect(core.runtime.turnSourceEventIds('ada', sessionId)?.length).toBeGreaterThan(
          earlier.length,
        ),
      );
      proceed.resolve();

      const card = await ownerCard(core);
      expect(card.sessionId).toBe(sessionId);
      const { channelId, messageId } = card;
      expect(
        await bridge(owner).connectorRequestDecide({ channelId, messageId, choice: 'deny' }),
      ).toEqual({
        ok: true,
        value: { accepted: true },
      });
      await core.runtime.whenIdle();
      expectGrant(state, sessionId, 'deny');
      expect(lark.replies).not.toHaveBeenCalled();
      if (group)
        expect(core.channels.readMessages(group.id).map((message) => message.id)).toEqual([
          'group-source',
        ]);
    } finally {
      proceed.resolve();
      await core.runtime.stopBot?.('ada');
    }
  },
);

async function fixture() {
  const home = createTempRoot('connector-request-routing-');
  vi.stubEnv('DSH_HOME', home);
  const ctx = new Context().extend({ invocation: { peer: { principal: { kind: 'owner' } } } });
  contexts.push(ctx);
  const model = new RequestModel();
  const selection = { provider: 'fixture', model: 'fixture' };
  await ctx.plugin(LlmRuntime).await();
  ctx.get('llm')!.registerAdapter([selection.provider], model);
  await ctx.plugin(SessionStore).await();
  ctx.provide('agentDefaultModel', { currentSelection: () => selection } as never);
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

type Fixture = Awaited<ReturnType<typeof fixture>>;
type Choice = 'once' | 'persistent' | 'deny';

async function ownerCard(core: Fixture['core']) {
  return vi.waitFor(() => {
    for (const dm of core.channels.list()) {
      if (dm.type !== 'dm' || dm.botSlug !== 'ada' || dm.dmHumanId !== undefined) continue;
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
  });
}

function expectGrant(state: Fixture, sessionId: string, choice: Choice) {
  const result = state.toolResult(sessionId);
  if (choice === 'deny') {
    expect(result).toMatchObject({ isError: true });
  } else {
    const first = result.content[0];
    if (first?.type !== 'text') throw new Error('Missing App connection result');
    expect(JSON.parse(first.text)).toMatchObject(
      choice === 'once' ? { granted: true, duration: 'once' } : { granted: true },
    );
  }
  expect(state.core.connectors?.forBot('ada')).toEqual(
    choice === 'persistent'
      ? [expect.objectContaining({ accountId: state.account.accountId, access: 'read' })]
      : [],
  );
}

it.each<Choice>(['once', 'persistent', 'deny'])(
  'routes a Group request to the Owner DM and resumes the same Session after %s',
  async (choice) => {
    const state = await fixture();
    const { account, bridge, core, model } = state;
    const member = humanContext('member');
    const database = attachOperationalModule(core.operationalDatabase, 'team');
    database.transaction((db) => {
      db.prepare('UPDATE team_settings SET enabled = 1').run();
      db.prepare("INSERT INTO humans VALUES ('member', 'Member', 'active', 'now')").run();
      db.prepare("INSERT INTO human_roles VALUES ('member', 'member')").run();
    });
    core.team.bots.setVisibility(owner, 'ada', { kind: 'public', audience: { kind: 'everyone' } });
    const group = core.channels.createGroup(owner, { name: 'Group', members: ['ada'] });
    core.team.channelAccess.addMember(owner, group.id, member.humanId);
    model.calls.push((options) => {
      const result = options.messages.find(
        (message) => message.role === 'tool' && message.toolCallId === 'request',
      );
      const statusHandled = result?.content.some(
        (part) => part.type === 'text' && part.text.includes('Do not repeat that status.'),
      );
      if (statusHandled && choice === 'deny') return undefined;
      return {
        id: 'reply',
        name: 'bot_send_message',
        args: {
          channel_id: group.id,
          body: statusHandled
            ? 'Continuing in the Group.'
            : choice === 'deny'
              ? 'The Owner declined. I can’t access the account.'
              : 'I sent the access request to the Owner.',
        },
      };
    });
    await core.channels.appendMessage(member, group.id, {
      id: 'group-source',
      at: new Date().toISOString(),
      author: { kind: 'human' },
      body: '@Ada check the inbox',
      mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
    });
    core.runtime.admitGroupMessage(group.id, 'group-source');
    try {
      const card = await ownerCard(core);
      const messages = await vi.waitFor(() => {
        const messages = core.channels.readMessages(group.id);
        expect(messages).toContainEqual(
          expect.objectContaining({
            body: 'I sent the access request to the Owner.',
            replyTo: 'group-source',
          }),
        );
        return messages;
      });
      expect(messages.some((message) => message.toolApprovalRequest)).toBe(false);
      expect(JSON.stringify(messages)).not.toContain(account.accountId);
      expect(JSON.stringify(messages)).not.toContain('private@example.test');

      const { channelId, messageId } = card;
      if (choice === 'once') {
        const memberBridge = bridge(member);
        expect(
          await memberBridge.toolApprovalDecide({ channelId, messageId, outcome: 'allowed-once' }),
        ).toMatchObject({ ok: false });
        const { connectorGrantSet } = memberBridge;
        expect(
          await memberBridge.connectorRequestDecide({ channelId, messageId, choice }),
        ).toMatchObject({ ok: false, error: { code: 'permission-required' } });
        await expect(
          runConnectorCommand(
            'connector-grant',
            ['ada', account.accountId],
            { access: 'read' },
            { readStdin: async () => '' },
            async () => async (_method, payload) => {
              const result = connectorGrantSet(payload);
              if (!result.ok) throw new Error(result.error.code);
              return result.value;
            },
          ),
        ).rejects.toThrow('permission-required');
      }

      expect(await bridge(owner).connectorRequestDecide({ channelId, messageId, choice })).toEqual({
        ok: true,
        value: { accepted: true },
      });
      await core.runtime.whenIdle();
      expectGrant(state, card.sessionId, choice);
      const finished = core.channels.readMessages(group.id);
      expect(
        finished.filter((message) => message.body === 'I sent the access request to the Owner.'),
      ).toHaveLength(1);
      expect(
        finished.filter(
          (message) => message.body === 'The Owner declined. I can’t access the account.',
        ),
      ).toHaveLength(choice === 'deny' ? 1 : 0);
      expect(finished).toContainEqual(
        expect.objectContaining({
          body:
            choice === 'deny'
              ? 'The Owner declined. I can’t access the account.'
              : 'Continuing in the Group.',
        }),
      );
    } finally {
      await core.runtime.stopBot?.('ada');
    }
  },
);

it.each<Choice>(['once', 'persistent', 'deny'])(
  'sends status in Lark and resumes the original Session after the Owner chooses %s',
  async (choice) => {
    const state = await fixture();
    const { account, bridge, core, model } = state;
    const lark = await connectLarkApprovalFixture(core, {
      ordinaryRole: true,
      recordReplies: true,
    });
    if (choice !== 'deny')
      model.calls.push(() => {
        const source = core.attention
          .list({ botSlug: 'ada' })
          .items.find((item) => item.sourceKind === 'bridge-message');
        if (!source) throw new Error('Missing Lark Source Event');
        return {
          id: 'reply',
          name: 'bot_send_message',
          args: { source_event_id: source.id, body: 'Continuing in Lark.' },
        };
      });
    await lark.text('Check the inbox');
    try {
      const card = await ownerCard(core);
      const expectedRoute = {
        conversationId: 'oc_private',
        actorId: 'ou_alice',
        messageId: 'om_text_in_1',
      };
      await vi.waitFor(() =>
        expect(lark.replies.mock.calls.map(([, route, body]) => ({ route, body }))).toEqual([
          {
            route: expect.objectContaining(expectedRoute),
            body: 'I sent the access request to the Owner.',
          },
        ]),
      );
      expect(core.externalMessaging.approvals.snapshot('ada').deliveries).toEqual([]);
      expect(lark.cards).not.toHaveBeenCalled();
      if (choice === 'once')
        expect(await lark.action(card.messageId)).toMatchObject({ status: 'refused' });
      expect(core.connectors?.forBot('ada')).toEqual([]);

      const { channelId, messageId } = card;
      expect(await bridge(owner).connectorRequestDecide({ channelId, messageId, choice })).toEqual({
        ok: true,
        value: { accepted: true },
      });
      await core.runtime.whenIdle();
      expectGrant(state, card.sessionId, choice);
      expect(lark.replies.mock.calls.at(-1)).toMatchObject([
        'lark-qa',
        expectedRoute,
        choice === 'deny'
          ? 'The Owner declined. I can’t access the account.'
          : 'Continuing in Lark.',
        expect.anything(),
      ]);
      expect(JSON.stringify(lark.replies.mock.calls)).not.toContain(account.accountId);
      expect(JSON.stringify(lark.replies.mock.calls)).not.toContain('private@example.test');
    } finally {
      await core.runtime.stopBot?.('ada');
    }
  },
);
