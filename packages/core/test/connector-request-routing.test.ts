import { LlmError, ToolCallId } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import { expect, it, vi } from 'vitest';
import { runConnectorCommand } from '../src/cli/cli-connectors.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { MessagingProviderError } from '../src/messaging/provider.js';
import { commitOwnerTransfer } from '../src/team/member-lifecycle.js';
import { deferred } from './deferred.js';
import { connectLarkApprovalFixture } from './lark-approval-fixtures.js';
import { fixture, ownerCard, primary, type Fixture } from './connector-request-fixture.js';

it.each(['Lark', 'Group', 'same Lark', 'Lark thread'] as const)(
  'routes status after a second Lark message steers a %s turn',
  async (first) => {
    const state = await fixture();
    const { bridge, core, model } = state;
    const lark = await connectLarkApprovalFixture(core, {
      ordinaryRole: true,
      recordReplies: true,
    });
    lark.allowConversation('oc_second', 'ou_bob');
    const entered = deferred<void>();
    const proceed = deferred<void>();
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
        await lark.text('First message');
      }
      await entered.promise;
      const sessionId = core.runtime.currentOrchestratorSessionId?.('ada');
      if (!sessionId) throw new Error('Missing live Session');
      const earlier = core.runtime.turnSourceEventIds?.('ada', sessionId) ?? [];
      if (first === 'same Lark') await lark.text('Second message');
      else if (first === 'Lark thread')
        await lark.text('Second thread', undefined, 'ou_alice', 'oc_private', 'omt_second');
      else await lark.text('Second conversation', undefined, 'ou_bob', 'oc_second');
      await vi.waitFor(() =>
        expect(core.runtime.turnSourceEventIds?.('ada', sessionId)?.length).toBeGreaterThan(
          earlier.length,
        ),
      );
      proceed.resolve();

      const card = await ownerCard(core);
      expect(card.sessionId).toBe(sessionId);
      const { channelId, messageId } = card;
      expect(
        core.channels.message(channelId, messageId)?.toolApprovalRequest?.connectorRequestOrigin,
      ).toMatchObject(
        first === 'same Lark'
          ? { kind: 'external', sender: { kind: 'outside' } }
          : { kind: 'ambiguous' },
      );
      expect(
        await bridge(owner).connectorRequestDecide({ channelId, messageId, choice: 'deny' }),
      ).toEqual({
        ok: true,
        value: { accepted: true },
      });
      await core.runtime.whenIdle();
      expectGrant(state, sessionId, 'deny');
      if (first === 'same Lark')
        await vi.waitFor(() =>
          expect(lark.replies.mock.calls.map(([, , body]) => body)).toEqual([
            'I sent the access request to the Owner.',
            'The Owner declined. I can’t access the account.',
          ]),
        );
      else expect(lark.replies).not.toHaveBeenCalled();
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

type Choice = 'once' | 'persistent' | 'deny';

it('presents a steered Group request with an ambiguous origin and still refuses ordinary approval routing', async () => {
  const { core, bridge, model } = await fixture();
  const entered = deferred<void>();
  const proceed = deferred<void>();
  model.beforeCall = () => {
    entered.resolve();
    return proceed.promise;
  };
  const a = core.channels.createGroup(owner, { name: 'Group A', members: ['ada'] });
  const b = core.channels.createGroup(owner, { name: 'Group B', members: ['ada'] });
  const mention = async (channelId: string, id: string) => {
    await core.channels.appendMessage(owner, channelId, {
      id,
      at: new Date().toISOString(),
      author: { kind: 'human' },
      body: '@Ada check the inbox',
      mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
    });
    core.runtime.admitGroupMessage(channelId, id);
  };
  try {
    await mention(a.id, 'first-mention');
    await entered.promise;
    const sessionId = core.runtime.currentOrchestratorSessionId?.('ada');
    if (!sessionId) throw new Error('Missing live Session');
    await mention(b.id, 'steered-mention');
    await vi.waitFor(() =>
      expect(core.runtime.turnSourceEventIds?.('ada', sessionId)).toHaveLength(2),
    );
    expect(
      core.runtime.toolApprovalOrigin?.({
        sessionId: SessionId(sessionId),
        callId: ToolCallId('other'),
      }),
    ).toBeUndefined();
    proceed.resolve();
    const { channelId, messageId } = await ownerCard(core);
    expect(
      core.channels.message(channelId, messageId)?.toolApprovalRequest?.connectorRequestOrigin,
    ).toEqual({ kind: 'ambiguous' });
    expect(
      await bridge(owner).connectorRequestDecide({ channelId, messageId, choice: 'deny' }),
    ).toMatchObject({ ok: true });
    await core.runtime.whenIdle();
    expect(core.channels.readMessages(a.id).map((message) => message.id)).toEqual([
      'first-mention',
    ]);
    expect(core.channels.readMessages(b.id).map((message) => message.id)).toEqual([
      'steered-mention',
    ]);
  } finally {
    proceed.resolve();
    await core.runtime.stopBot?.('ada');
  }
});

it('drops the closing status if another external conversation steers while the card is open', async () => {
  const { core, bridge } = await fixture();
  const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true, recordReplies: true });
  lark.allowConversation('oc_second', 'ou_bob');
  try {
    await lark.text('Check the inbox');
    const { channelId, messageId, sessionId } = await ownerCard(core);
    await vi.waitFor(() => expect(lark.replies).toHaveBeenCalledOnce());
    await lark.text('Another request', undefined, 'ou_bob', 'oc_second');
    await vi.waitFor(() =>
      expect(core.runtime.turnSourceEventIds?.('ada', sessionId)).toHaveLength(2),
    );
    expect(
      await bridge(owner).connectorRequestDecide({ channelId, messageId, choice: 'deny' }),
    ).toMatchObject({ ok: true });
    await core.runtime.whenIdle();
    expect(lark.replies).toHaveBeenCalledOnce();
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it('shows the Owner card without status for a Human mention and a Bot mention in different Groups', async () => {
  const { core, bridge } = await fixture();
  expect(core.registry.create({ slug: 'bea', displayName: 'Bea' }).ok).toBe(true);
  const a = core.channels.createGroup(owner, { name: 'Group A', members: ['ada'] });
  const b = core.channels.createGroup(owner, { name: 'Group B', members: ['ada', 'bea'] });
  const at = new Date().toISOString();
  const mentions = [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }];
  await core.channels.appendMessage(owner, a.id, {
    id: 'human-mention',
    at,
    author: { kind: 'human' },
    body: '@Ada look here',
    mentions,
  });
  await core.channels.appendMessage(owner, b.id, {
    id: 'bot-mention',
    at,
    author: { kind: 'bot', slug: 'bea' },
    body: '@Ada check the inbox',
    mentions,
    botCausation: {
      rootSourceEventId: 'fixture-root',
      parentSourceEventId: 'fixture-root',
      hop: 1,
    },
  });
  try {
    core.runtime.admitGroupMessage(a.id, 'human-mention');
    core.runtime.admitGroupMessage(b.id, 'bot-mention');
    const { channelId, messageId, sessionId } = await ownerCard(core);
    expect(core.runtime.turnSourceEventIds?.('ada', sessionId)).toHaveLength(2);
    expect(
      core.channels.message(channelId, messageId)?.toolApprovalRequest?.connectorRequestOrigin,
    ).toEqual({ kind: 'ambiguous', sender: { kind: 'several' } });
    expect(
      await bridge(owner).connectorRequestDecide({ channelId, messageId, choice: 'deny' }),
    ).toMatchObject({ ok: true });
    await core.runtime.whenIdle();
    expect(core.channels.readMessages(a.id).map((message) => message.id)).toEqual([
      'human-mention',
    ]);
    expect(core.channels.readMessages(b.id).map((message) => message.id)).toEqual(['bot-mention']);
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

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
    core.channels.setGroupWakePolicy(group.id, 'ada', {
      mode: 'digest',
      count: 20,
      intervalSeconds: 30,
    });
    for (let index = 0; index < (choice === 'once' ? 1 : 8); index++) {
      const id = `earlier-${index}`;
      await core.channels.appendMessage(owner, group.id, {
        id,
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body: 'Hello everyone',
      });
      core.runtime.admitGroupMessage(group.id, id);
    }
    model.calls.push((options) => {
      const result = options.messages.find(
        (message) => message.role === 'tool' && message.toolCallId === 'request',
      );
      const statusHandled = result?.content.some(
        (part) =>
          part.type === 'text' &&
          part.text.includes(
            choice === 'deny'
              ? 'If the conversation was not told, you can tell it.'
              : 'Do not repeat that status.',
          ),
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
      expect(
        core.channels.message(channelId, messageId)?.toolApprovalRequest?.connectorRequestOrigin,
      ).toEqual({ kind: 'group', name: 'Group', sender: { kind: 'several' } });
      const origin =
        choice === 'once'
          ? core.runtime.toolApprovalOrigin?.({
              sessionId: SessionId(card.sessionId),
              callId: ToolCallId('request'),
              connectorOwner: owner,
            })
          : undefined;
      if (choice === 'once') {
        expect(origin?.replyToOrigin).toBeTypeOf('function');
        expect(
          await bridge(owner).toolApprovalDecide({
            channelId,
            messageId,
            outcome: 'allowed-always-exact',
          }),
        ).toMatchObject({ ok: false });
        expect(core.toolRules.list('ada')).toEqual([]);
        const memberBridge = bridge(member);
        expect(JSON.stringify(await memberBridge.channelMessages({ channelId }))).not.toContain(
          'connectorRequestOrigin',
        );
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
      await origin?.replyToOrigin?.('stale-origin', 'Status from the finished turn');
      const finished = core.channels.readMessages(group.id);
      expect(finished.map((message) => message.id)).not.toContain('stale-origin');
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
      await vi.waitFor(() =>
        expect(lark.replies.mock.calls.at(-1)).toMatchObject([
          'lark-qa',
          expectedRoute,
          choice === 'deny'
            ? 'The Owner declined. I can’t access the account.'
            : 'Continuing in Lark.',
          expect.anything(),
        ]),
      );
      expect(JSON.stringify(lark.replies.mock.calls)).not.toContain(account.accountId);
      expect(JSON.stringify(lark.replies.mock.calls)).not.toContain('private@example.test');
    } finally {
      await core.runtime.stopBot?.('ada');
    }
  },
);

it('routes requests to the current Host Owner after an ownership transfer', async () => {
  const state = await fixture();
  const { bridge, core } = state;
  const nextOwner = humanContext('current-owner');
  const database = attachOperationalModule(core.operationalDatabase, 'team');
  const at = new Date().toISOString();
  database.transaction((db) => {
    db.prepare("INSERT INTO humans VALUES (?, 'Current Owner', 'active', 'now')").run(
      nextOwner.humanId,
    );
    db.prepare('UPDATE team_settings SET enabled = 1').run();
  });
  core.team.bots.setVisibility(owner, 'ada', { kind: 'public', audience: { kind: 'everyone' } });
  commitOwnerTransfer(database, owner.humanId, nextOwner.humanId, at);
  expect(core.team.ownerContext()).toEqual(nextOwner);
  const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true });
  try {
    await lark.text('Check the inbox');
    const { channelId, messageId, sessionId } = await ownerCard(core, nextOwner);
    expect(core.channels.get(channelId)?.dmHumanId).toBe(nextOwner.humanId);
    const decision = { channelId, messageId, choice: 'deny' };
    expect(await bridge(owner).connectorRequestDecide(decision)).toMatchObject({
      ok: false,
      error: { code: 'permission-required' },
    });
    expect(await bridge(nextOwner).connectorRequestDecide(decision)).toEqual({
      ok: true,
      value: { accepted: true },
    });
    await core.runtime.whenIdle();
    expectGrant(state, sessionId, 'deny');
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it('cancels an undecided connector request when Host ownership transfers', async () => {
  const state = await fixture();
  const { core, bridge } = state;
  await core.team.setOwnerPassword(owner, 'fixture-owner-password');
  await core.team.setMode(owner, true);
  const created = await core.team.createMember(owner, 'new-owner', 'New Owner');
  const next = humanContext(created.member.humanId);
  await core.team.changePassword(next, created.initialPassword, 'fixture-new-owner-password');
  const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true, recordReplies: true });
  try {
    await lark.text('Check the inbox');
    const { channelId, messageId, sessionId } = await ownerCard(core);
    await core.team.transferOwner(owner, next.humanId, 'fixture-owner-password');
    await core.runtime.whenIdle();
    expect(state.toolResult(sessionId).content).toContainEqual(
      expect.objectContaining({ type: 'text', text: expect.stringContaining('cancelled') }),
    );
    expect(
      await bridge(next).connectorRequestDecide({
        channelId,
        messageId,
        choice: 'persistent',
      }),
    ).toMatchObject({ ok: false });
    expect(core.connectors?.forBot('ada')).toEqual([]);
    expect(lark.replies.mock.calls.map(([, , body]) => body)).not.toContain(
      'The Owner declined. I can’t access the account.',
    );
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it('delivers the real Lark answer after an access status and Routing Group fallback', async () => {
  const state = await fixture();
  const { bridge, core, model } = state;
  const fallback = { provider: primary.provider, model: 'next' };
  const group = core.routingGroups.create({
    name: 'Fallback',
    members: [
      { kind: 'model', ...primary },
      { kind: 'model', ...fallback },
      { kind: 'engine', engine: 'codex' },
    ],
  });
  expect(core.registry.customizeModelPlan('ada', primary, 0, group.id).ok).toBe(true);
  const lark = await connectLarkApprovalFixture(core, {
    ordinaryRole: true,
    recordReplies: true,
  });
  model.calls.push(
    ({ model: modelId }) => {
      expect(modelId).toBe(primary.model);
      throw new LlmError('Fixture quota', 'QUOTA_EXCEEDED');
    },
    ({ model: modelId }) => {
      expect(modelId).toBe(fallback.model);
      const source = core.attention
        .list({ botSlug: 'ada' })
        .items.find((item) => item.sourceKind === 'bridge-message');
      if (!source) throw new Error('Missing Lark Source Event');
      return {
        id: 'fallback-reply',
        name: 'bot_send_message',
        args: { source_event_id: source.id, body: 'Real answer after fallback.' },
      };
    },
  );
  try {
    await lark.text('Check the inbox');
    const { channelId, messageId } = await ownerCard(core);
    const replies = () => lark.replies.mock.calls.map(([, , body]) => body);
    await vi.waitFor(() => expect(replies()).toEqual(['I sent the access request to the Owner.']));
    expect(
      await bridge(owner).connectorRequestDecide({ channelId, messageId, choice: 'once' }),
    ).toEqual({
      ok: true,
      value: { accepted: true },
    });
    await vi.waitFor(
      () =>
        expect(replies()).toEqual([
          'I sent the access request to the Owner.',
          'Real answer after fallback.',
        ]),
      { timeout: 4_000 },
    );
    await core.runtime.whenIdle();
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it.each([
  { choice: 'persistent', keepTurn: false },
  { choice: 'deny', keepTurn: true },
  { choice: 'deny', keepTurn: false },
] as const)(
  'settles $choice with a stalled Lark status (turn kept live: $keepTurn)',
  async ({ choice, keepTurn }) => {
    const state = await fixture();
    const { bridge, core, model } = state;
    const lark = await connectLarkApprovalFixture(core, {
      ordinaryRole: true,
      recordReplies: true,
    });
    const provider = deferred<void>();
    const resumeModel = deferred<void>();
    const notices = vi.spyOn(core.externalMessaging, 'replyNotice');
    lark.replies.mockImplementationOnce(async () => {
      await provider.promise;
      throw new MessagingProviderError('Fixture send failed', 'not-started');
    });
    const replies = () => lark.replies.mock.calls.map(([, , body]) => body);
    const sent = 'I sent the access request to the Owner.';
    try {
      await lark.text('Check the inbox');
      const { channelId, messageId, sessionId } = await ownerCard(core);
      await vi.waitFor(() => expect(replies()).toEqual([sent]));
      if (keepTurn) model.beforeCall = () => resumeModel.promise;
      expect(await bridge(owner).connectorRequestDecide({ channelId, messageId, choice })).toEqual({
        ok: true,
        value: { accepted: true },
      });
      await vi.waitFor(() => expectGrant(state, sessionId, choice));
      expect(replies()).toEqual([sent]);
      if (!keepTurn) await core.runtime.whenIdle();
      provider.resolve();
      await vi.waitFor(() => expect(notices.mock.settledResults[0]?.type).toBe('rejected'));
      if (keepTurn)
        await vi.waitFor(() =>
          expect(replies()).toEqual([sent, 'The Owner declined. I can’t access the account.']),
        );
      else expect(replies()).toEqual([sent]);
      resumeModel.resolve();
      await core.runtime.whenIdle();
      expectGrant(state, sessionId, choice);
    } finally {
      provider.resolve();
      resumeModel.resolve();
      await core.runtime.stopBot?.('ada');
    }
  },
);

it('counts a conversation the Bot only read during the turn', async () => {
  const { core, model } = await fixture();
  const a = core.channels.createGroup(owner, { name: 'Group A', members: ['ada'] });
  const b = core.channels.createGroup(owner, { name: 'Group B', members: ['ada'] });
  core.channels.setGroupWakePolicy(b.id, 'ada', {
    mode: 'digest',
    count: 20,
    intervalSeconds: 30,
  });
  const entered = deferred<void>();
  const proceed = deferred<void>();
  model.beforeCall = () => {
    entered.resolve();
    return proceed.promise;
  };
  model.calls.unshift(() => ({ id: 'read', name: 'channel_read', args: { channel_id: b.id } }));
  const post = async (channelId: string, id: string, mention: boolean) => {
    await core.channels.appendMessage(owner, channelId, {
      id,
      at: new Date().toISOString(),
      author: { kind: 'human' },
      body: '@Ada check the inbox',
      ...(mention && { mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }] }),
    });
    core.runtime.admitGroupMessage(channelId, id);
  };
  try {
    await post(a.id, 'asked', true);
    await entered.promise;
    await post(b.id, 'only-read', false);
    proceed.resolve();
    const { channelId, messageId, sessionId } = await ownerCard(core);
    expect(core.runtime.turnSourceEventIds?.('ada', sessionId)).toHaveLength(1);
    expect(
      core.channels.message(channelId, messageId)?.toolApprovalRequest?.connectorRequestOrigin,
    ).toEqual({ kind: 'ambiguous' });
    expect(core.channels.readMessages(a.id).map((message) => message.id)).toEqual(['asked']);
  } finally {
    proceed.resolve();
    await core.runtime.stopBot?.('ada');
  }
});

it('does not place a Group status after its Source Event loses effects', async () => {
  const { core } = await fixture();
  const group = core.channels.createGroup(owner, { name: 'Group', members: ['ada'] });
  await core.channels.appendMessage(owner, group.id, {
    id: 'asked',
    at: new Date().toISOString(),
    author: { kind: 'human' },
    body: '@Ada check the inbox',
    mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
  });
  core.runtime.admitGroupMessage(group.id, 'asked');
  try {
    const { sessionId } = await ownerCard(core);
    const origin = core.runtime.toolApprovalOrigin?.({
      sessionId: SessionId(sessionId),
      callId: ToolCallId('request'),
      connectorOwner: owner,
    });
    expect(origin?.replyToOrigin).toBeTypeOf('function');
    attachOperationalModule(core.operationalDatabase, 'bot-inbox').transaction((db) =>
      db.prepare("UPDATE inbox_admissions SET last_error = 'channel-ended'").run(),
    );
    await expect(origin?.replyToOrigin?.('late', 'Late status')).rejects.toMatchObject({
      cause: expect.objectContaining({ message: 'Source Channel has ended' }),
    });
    expect(core.channels.readMessages(group.id).map((message) => message.id)).not.toContain('late');
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});
