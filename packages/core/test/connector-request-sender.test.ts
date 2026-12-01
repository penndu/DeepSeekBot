import { ToolCallId, type GenerateOptions } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import { expect, it, vi } from 'vitest';
import { attachOperationalModule } from '../src/database/owner.js';
import { createConnectorSources } from '../src/features/approvals/connector-request-source.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import type { ExternalSource } from '../src/messaging/inbound.js';
import { createCore, type BotHarnessCore } from '../src/plugin.js';
import { turnShown } from '../src/runtime/turn-sources.js';
import { commitOwnerTransfer } from '../src/team/member-lifecycle.js';
import { fixture, ownerCard, requestedOrigin, type Fixture } from './connector-request-fixture.js';
import { deferred } from './deferred.js';
import { createTempRoot } from './helpers.js';
import { connectLarkApprovalFixture, fingerprint } from './lark-approval-fixtures.js';

const ownerName = 'Host Owner';
const humans = {
  owner,
  member: humanContext('member'),
  namesake: humanContext('namesake'),
  guest: humanContext('guest'),
};
type Author = keyof typeof humans | 'bea';

function team(core: BotHarnessCore) {
  expect(core.registry.create({ slug: 'bea', displayName: 'Bea' }).ok).toBe(true);
  attachOperationalModule(core.operationalDatabase, 'team').transaction((db) => {
    db.prepare('UPDATE humans SET display_name = ? WHERE human_id = ?').run(
      ownerName,
      owner.humanId,
    );
    db.prepare('UPDATE team_settings SET enabled = 1').run();
    for (const [id, name, username] of [
      ['member', 'Member', 'lin'],
      ['namesake', ownerName, 'namesake'],
      ['guest', 'Guest', undefined],
    ] as const) {
      db.prepare("INSERT INTO humans VALUES (?, ?, 'active', 'now')").run(id, name);
      db.prepare("INSERT INTO human_roles VALUES (?, 'member')").run(id);
      if (username !== undefined)
        db.prepare("INSERT INTO member_credentials VALUES (?, ?, '{}', '[]', 0)").run(id, username);
    }
  });
  expect(core.channels.humanIdentity(owner).displayName).toBe(ownerName);
  for (const slug of ['ada', 'bea'])
    core.team.bots.setVisibility(owner, slug, { kind: 'public', audience: { kind: 'everyone' } });
  const group = core.channels.createGroup(owner, { name: 'Group', members: ['ada', 'bea'] });
  for (const id of ['member', 'namesake', 'guest'])
    core.team.channelAccess.addMember(owner, group.id, id);
  core.channels.setGroupWakePolicy(group.id, 'ada', {
    mode: 'digest',
    count: 20,
    intervalSeconds: 30,
  });
  const post = async (
    author: Author,
    id: string,
    { mention = true, quote }: { mention?: boolean; quote?: string } = {},
  ) => {
    const human = author === 'bea' ? undefined : humans[author];
    await core.channels.appendMessage(human ?? owner, group.id, {
      id,
      at: new Date().toISOString(),
      author: human ? { kind: 'human' } : { kind: 'bot', slug: 'bea' },
      body: mention ? '@Ada hello' : 'Ada, ask for access to the inbox',
      ...(mention && { mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }] }),
      ...(quote && { quotes: [{ messageId: quote }] }),
      ...(!human && {
        botCausation: {
          rootSourceEventId: 'fixture-root',
          parentSourceEventId: 'fixture-root',
          hop: 1,
        },
      }),
    });
  };
  return {
    group,
    post,
    say: async (...args: Parameters<typeof post>) => {
      await post(...args);
      core.runtime.admitGroupMessage(group.id, args[1]);
    },
  };
}

function ownerDm(core: BotHarnessCore, messageId: string, human = owner) {
  const dm = core.channels.getOrCreateDm(human, 'ada', 'Ada');
  if (!dm) throw new Error('Missing Owner DM');
  expect(
    core.runtime.admitDmMessage(human, {
      channelId: dm.id,
      messageId,
      body: 'Check the inbox',
    }).admitted,
  ).toBe(true);
}

function requestWhen(model: Fixture['model'], marker: string) {
  const request = model.calls.shift();
  if (!request) throw new Error('Missing fixture request');
  const wait = (options: GenerateOptions) => {
    if (JSON.stringify(options.messages).includes(marker)) return request(options);
    model.calls.unshift(wait);
    return undefined;
  };
  model.calls.unshift(wait);
}

function admissions(core: BotHarnessCore, change: string) {
  attachOperationalModule(core.operationalDatabase, 'bot-inbox').transaction((db) =>
    db.prepare(`UPDATE inbox_admissions SET ${change}`).run(),
  );
}

const settled = "attempt_state = 'handled', opened_at = 'now', resolved_at = 'now'";

const query = (sessionId: string) => ({
  sessionId: SessionId(sessionId),
  callId: ToolCallId('request'),
  connectorOwner: owner,
});

it.each([
  { posts: ['@member'], sender: { kind: 'member', name: 'Member', username: 'lin' } },
  { posts: ['@namesake'], sender: { kind: 'member', name: ownerName, username: 'namesake' } },
  { posts: ['@guest'], sender: { kind: 'member', name: 'Guest' } },
  { posts: ['@owner'], sender: { kind: 'owner' } },
  { posts: ['owner', 'owner', '@owner'], sender: { kind: 'owner' } },
  { posts: ['member', '@owner'], sender: { kind: 'several' } },
  { posts: ['@member', '@namesake'], sender: { kind: 'several' } },
  { posts: ['member', 'bea', '@owner'], sender: { kind: 'several' } },
  { posts: ['bea', '@member'], sender: { kind: 'mixed' } },
  { posts: ['@owner', '@bea'], sender: { kind: 'mixed' } },
  { posts: ['@bea'], sender: { kind: 'bot' } },
] as const)('classes the messages of a Group turn with $posts', async ({ posts, sender }) => {
  const { core } = await fixture();
  const { group, post } = team(core);
  for (const [index, entry] of posts.entries())
    await post(entry.replace('@', '') as Author, `post-${index}`, {
      mention: entry.startsWith('@'),
    });
  try {
    for (const index of posts.keys()) core.runtime.admitGroupMessage(group.id, `post-${index}`);
    const card = await ownerCard(core);
    expect(core.runtime.turnSourceEventIds?.('ada', card.sessionId)).toHaveLength(posts.length);
    expect(requestedOrigin(core, card)).toEqual({ kind: 'group', name: 'Group', sender });
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it('marks a request in the Owner own DM without using a display name', async () => {
  const { core } = await fixture();
  try {
    ownerDm(core, 'asked');
    const card = await ownerCard(core);
    expect(requestedOrigin(core, card)).toEqual({
      kind: 'dm',
      name: 'Ada',
      sender: { kind: 'owner' },
    });
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it.each([
  { asker: 'next', sender: { kind: 'owner' } },
  { asker: 'previous', sender: { kind: 'member', name: ownerName } },
] as const)('compares the $asker Owner with the current Host Owner', async ({ asker, sender }) => {
  const { core } = await fixture();
  const { group, post } = team(core);
  commitOwnerTransfer(
    attachOperationalModule(core.operationalDatabase, 'team'),
    owner.humanId,
    humans.member.humanId,
    new Date().toISOString(),
  );
  try {
    await post(asker === 'next' ? 'member' : 'owner', 'asked');
    core.runtime.admitGroupMessage(group.id, 'asked');
    const card = await ownerCard(core, humans.member);
    expect(requestedOrigin(core, card)).toEqual({ kind: 'group', name: 'Group', sender });
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it('counts a handled mention that the Open Inbox summary carries into the Owner DM', async () => {
  const { core, model } = await fixture();
  const { group, say } = team(core);
  requestWhen(model, 'Check the inbox');
  try {
    await say('member', 'handled');
    await core.runtime.whenIdle();
    ownerDm(core, 'asked');
    const card = await ownerCard(core);
    expect(core.runtime.turnSourceEventIds?.('ada', card.sessionId)).toHaveLength(1);
    expect(requestedOrigin(core, card)).toEqual({ kind: 'ambiguous', sender: { kind: 'several' } });
    expect(core.channels.readMessages(group.id).map((message) => message.id)).toEqual(['handled']);
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it.each(['list', 'message', 'quote', 'inbox_history', 'inbox_list'] as const)(
  'counts a message the Bot sees again through %s',
  async (route) => {
    const { core, model } = await fixture();
    const { group, post, say } = team(core);
    requestWhen(model, 'second-turn');
    await post('member', 'earlier', { mention: false });
    admissions(core, settled);
    if (route === 'inbox_list')
      model.beforeCall = async () =>
        admissions(core, "resolved_at = NULL WHERE resolved_at = 'now'");
    if (route === 'list' || route === 'message')
      model.calls.unshift(() => ({
        id: 'look',
        name: 'channel_read',
        args: { channel_id: group.id, ...(route === 'message' && { message_id: 'earlier' }) },
      }));
    const until = new Date().toISOString();
    if (route === 'inbox_history' || route === 'inbox_list')
      model.calls.unshift(() => ({ id: 'look', name: route, args: { until } }));
    await new Promise((done) => setTimeout(done, 5));
    try {
      await say('owner', 'second-turn', route === 'quote' ? { quote: 'earlier' } : {});
      const card = await ownerCard(core);
      expect(core.runtime.turnSourceEventIds?.('ada', card.sessionId)).toHaveLength(1);
      expect(requestedOrigin(core, card)).toEqual({
        kind: 'group',
        name: 'Group',
        sender: { kind: 'several' },
      });
    } finally {
      await core.runtime.stopBot?.('ada');
    }
  },
);

it.each(['recent messages', 'part of a long message'] as const)(
  'counts a message an engine or a partial read shows as %s',
  async (route) => {
    const seen: unknown[] = [];
    const core: BotHarnessCore = createCore({
      dshHome: createTempRoot('connector-request-sender-'),
      triageContinuation: false,
      agents: {
        async runOrchestrator(run) {
          const sender = () =>
            core.runtime.toolApprovalOrigin?.(query(run.sessionId))?.connectorRequestOrigin?.sender;
          seen.push(sender());
          if (route === 'recent messages') run.channels.read({ limit: 8, observe: false });
          else run.channels.readModel({ messageId: 'earlier' });
          seen.push(sender());
        },
        async runAssignment() {},
        requestAssignment() {
          throw new Error('Unexpected Assignment');
        },
        async close() {},
      },
    });
    try {
      core.registry.create({ slug: 'ada', displayName: 'Ada' });
      const { group, say } = team(core);
      await core.channels.appendMessage(humans.member, group.id, {
        id: 'earlier',
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body: 'Ask for the inbox. '.repeat(2_000),
      });
      admissions(core, settled);
      await say('owner', 'asked');
      await core.runtime.whenIdle();
      expect(seen).toEqual([{ kind: 'owner' }, { kind: 'several' }]);
    } finally {
      await core.runtime.close();
      core.operationalDatabase.close();
    }
  },
);

it.each([
  { posts: ['owner', 'member'], sender: { kind: 'several' } },
  { posts: ['owner'], sender: undefined },
] as const)(
  'claims no latest message and sends no status when a snooze of $posts returns',
  async ({ posts, sender }) => {
    const { core, model } = await fixture();
    const { group, post } = team(core);
    requestWhen(model, '[Snooze returned]');
    const request = model.calls.shift()!;
    model.calls.push(
      () => ({
        id: 'snooze',
        name: 'inbox_snooze',
        args: {
          ids: posts.map((author) => `from-${author}`),
          until_time: new Date(Date.now() + 1_500).toISOString(),
        },
      }),
      request,
    );
    for (const author of posts) await post(author, `from-${author}`);
    try {
      for (const author of posts) core.runtime.admitGroupMessage(group.id, `from-${author}`);
      const card = await ownerCard(core);
      expect(requestedOrigin(core, card)).toEqual({
        kind: 'group',
        name: 'Group',
        ...(sender && { sender }),
      });
      expect(core.runtime.toolApprovalOrigin?.(query(card.sessionId))?.replyToOrigin).toBe(
        undefined,
      );
      expect(core.channels.readMessages(group.id)).toHaveLength(posts.length);
    } finally {
      await core.runtime.stopBot?.('ada');
    }
  },
  15_000,
);

it.each([false, true])(
  'claims no latest message and sends no status in a triage turn (two Groups: %s)',
  async (two) => {
    const { core, model } = await fixture();
    const { group, post } = team(core);
    requestWhen(model, 'still open after your last turn. ');
    await post('owner', 'asked');
    const other = core.channels.createGroup(owner, { name: 'Other', members: ['ada'] });
    core.team.channelAccess.addMember(owner, other.id, 'member');
    if (two)
      await core.channels.appendMessage(humans.member, other.id, {
        id: 'elsewhere',
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body: '@Ada hello',
        mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
      });
    try {
      core.runtime.admitGroupMessage(group.id, 'asked');
      if (two) core.runtime.admitGroupMessage(other.id, 'elsewhere');
      const card = await ownerCard(core);
      expect(requestedOrigin(core, card)).toEqual(
        two ? { kind: 'ambiguous', sender: { kind: 'several' } } : { kind: 'group', name: 'Group' },
      );
      expect(core.runtime.toolApprovalOrigin?.(query(card.sessionId))?.replyToOrigin).toBe(
        undefined,
      );
      expect(core.channels.readMessages(group.id)).toHaveLength(1);
    } finally {
      await core.runtime.stopBot?.('ada');
    }
  },
);

it('counts a person who answered a question during the turn', async () => {
  const { core } = await fixture();
  try {
    ownerDm(core, 'asked');
    const card = await ownerCard(core);
    const sender = () =>
      core.runtime.toolApprovalOrigin?.(query(card.sessionId))?.connectorRequestOrigin?.sender;
    core.runtime.noteAnswer?.(card.sessionId, { human: owner });
    core.runtime.noteAnswer?.('another-session', { human: humanContext('member') });
    expect(sender()).toEqual({ kind: 'owner' });
    core.runtime.noteAnswer?.(card.sessionId, {
      human: owner,
      actor: {
        platform: 'feishu',
        bindingId: 'binding',
        fingerprint,
        actorId: 'ou_bob',
        pairingId: 'pairing',
        pairingRevision: 1,
        conversationId: 'oc_private',
        messageId: 'om_card',
      },
    });
    expect(sender()).toEqual({ kind: 'several' });
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it('does not count the Bot own message as another writer', async () => {
  const { core, model } = await fixture();
  const { group, say } = team(core);
  await core.channels.appendMessage(owner, group.id, {
    id: 'own',
    at: new Date().toISOString(),
    author: { kind: 'bot', slug: 'ada' },
    body: 'Earlier answer',
    botCausation: {
      rootSourceEventId: 'fixture-root',
      parentSourceEventId: 'fixture-root',
      hop: 1,
    },
  });
  model.calls.unshift(() => ({
    id: 'look',
    name: 'channel_read',
    args: { channel_id: group.id, message_id: 'own' },
  }));
  try {
    await say('owner', 'asked');
    expect(requestedOrigin(core, await ownerCard(core))).toEqual({
      kind: 'group',
      name: 'Group',
      sender: { kind: 'owner' },
    });
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it.each([false, true])('reads a turn steered to another Channel: %s', async (steered) => {
  const { core } = await fixture();
  const { group, post } = team(core);
  await post('owner', 'asked');
  const database = attachOperationalModule(core.operationalDatabase, 'channels');
  const source = database.read((db) =>
    db.prepare("SELECT source_event_id AS id FROM source_events WHERE message_id = 'asked'").get(),
  );
  const asked = String(source?.['id']);
  const read = createConnectorSources({
    channels: core.channels,
    database,
    externalMessaging: undefined,
    team: core.team,
  })(
    'ada',
    {
      sessionId: 'session',
      eventIds: new Set([asked]),
      acceptedEventIds: new Set([asked]),
      readAdmissions: new Set(),
      shown: turnShown(),
      revisited: false,
      inboundChannelId: group.id,
      steeredChannelIds: new Set(steered ? ['elsewhere'] : []),
      memoryObservation: 'source-event',
    },
    owner,
  );
  expect(read.display).toEqual(
    steered ? { kind: 'ambiguous' } : { kind: 'group', name: 'Group', sender: { kind: 'owner' } },
  );
  expect(read.reply?.sourceEventId).toBe(steered ? undefined : asked);
});

type SourceEvent = ExternalSource['event'];
it.each([
  { second: {}, origin: { kind: 'external', sender: { kind: 'outside' } } },
  {
    second: { actor: { kind: 'user', id: 'ou_bob' } },
    origin: { kind: 'external', sender: { kind: 'several' } },
  },
  {
    second: { actor: { kind: 'bot', id: 'cli_bot' } },
    origin: { kind: 'external', sender: { kind: 'mixed' } },
  },
  {
    second: { fingerprint: 'b'.repeat(64) },
    origin: { kind: 'ambiguous', sender: { kind: 'several' } },
  },
  {
    second: { conversation: { kind: 'group', id: 'oc_private' } },
    origin: { kind: 'external', sender: { kind: 'outside' } },
  },
] satisfies Array<{ second: Partial<SourceEvent>; origin: unknown }>)(
  'classes a second Lark message with $second',
  async ({ second, origin }) => {
    const { core, model } = await fixture();
    const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true });
    const entered = deferred<void>();
    const proceed = deferred<void>();
    model.beforeCall = () => {
      entered.resolve();
      return proceed.promise;
    };
    try {
      await lark.text('First message');
      await entered.promise;
      const sessionId = core.runtime.currentOrchestratorSessionId?.('ada');
      if (!sessionId) throw new Error('Missing live Session');
      const earlier = core.runtime.turnSourceEventIds?.('ada', sessionId) ?? [];
      await lark.text('Second message');
      await vi.waitFor(
        () =>
          expect(core.runtime.turnSourceEventIds?.('ada', sessionId)?.length).toBeGreaterThan(
            earlier.length,
          ),
        { timeout: 5_000 },
      );
      const { inbound } = core.externalMessaging;
      const read = inbound.readShared.bind(inbound);
      vi.spyOn(inbound, 'readShared').mockImplementation((botSlug, id) => {
        const source = read(botSlug, id);
        return earlier.includes(id)
          ? source
          : { ...source, event: { ...source.event, ...(second as Partial<SourceEvent>) } };
      });
      proceed.resolve();
      expect(requestedOrigin(core, await ownerCard(core))).toMatchObject(origin);
    } finally {
      proceed.resolve();
      await core.runtime.stopBot?.('ada');
    }
  },
);

it('claims neither conversation nor sender when one Lark message is unreadable', async () => {
  const { core, model } = await fixture();
  const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true, recordReplies: true });
  const entered = deferred<void>();
  const proceed = deferred<void>();
  model.beforeCall = () => {
    entered.resolve();
    return proceed.promise;
  };
  try {
    await lark.text('First message');
    await entered.promise;
    const sessionId = core.runtime.currentOrchestratorSessionId?.('ada');
    if (!sessionId) throw new Error('Missing live Session');
    const earlier = core.runtime.turnSourceEventIds?.('ada', sessionId) ?? [];
    await lark.text('Second message');
    await vi.waitFor(
      () =>
        expect(core.runtime.turnSourceEventIds?.('ada', sessionId)?.length).toBeGreaterThan(
          earlier.length,
        ),
      { timeout: 5_000 },
    );
    const { inbound } = core.externalMessaging;
    const read = inbound.readShared.bind(inbound);
    vi.spyOn(inbound, 'readShared').mockImplementation((botSlug, id) => {
      if (!earlier.includes(id)) throw new Error('Fixture source is unavailable');
      return read(botSlug, id);
    });
    proceed.resolve();
    const card = await ownerCard(core);
    expect(requestedOrigin(core, card)).toEqual({ kind: 'unknown' });
    expect(core.runtime.toolApprovalOrigin?.(query(card.sessionId))?.replyToOrigin).toBe(undefined);
    expect(lark.replies).not.toHaveBeenCalled();
  } finally {
    proceed.resolve();
    await core.runtime.stopBot?.('ada');
  }
});

it('marks a Lark group as a conversation that others share', async () => {
  const { core } = await fixture();
  const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true });
  const { inbound } = core.externalMessaging;
  const read = inbound.readShared.bind(inbound);
  vi.spyOn(inbound, 'readShared').mockImplementation((botSlug, id) => {
    const source = read(botSlug, id);
    return {
      ...source,
      event: {
        ...source.event,
        conversation: { kind: 'group', id: 'oc_private', name: 'Project' },
      },
    };
  });
  try {
    await lark.text('Check the inbox');
    expect(requestedOrigin(core, await ownerCard(core))).toEqual({
      kind: 'external',
      name: 'Project',
      shared: true,
      sender: { kind: 'outside' },
    });
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it.each(['bridge_read', 'bridge_context'] as const)(
  'counts an earlier Lark sender the Bot reads again with %s',
  async (tool) => {
    const { core, model } = await fixture();
    const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true });
    requestWhen(model, 'Second message');
    await lark.text('First message');
    await core.runtime.whenIdle();
    const first = core.attention
      .list({ botSlug: 'ada' })
      .items.find((item) => item.sourceKind === 'bridge-message');
    if (!first) throw new Error('Missing Lark Source Event');
    admissions(core, settled);
    const { inbound } = core.externalMessaging;
    const read = inbound.readShared.bind(inbound);
    vi.spyOn(inbound, 'readShared').mockImplementation((botSlug, id) => {
      const source = read(botSlug, id);
      return id === first.id
        ? { ...source, event: { ...source.event, actor: { kind: 'user', id: 'ou_bob' } } }
        : source;
    });
    const context = vi.spyOn(inbound, 'context').mockResolvedValue({
      scope: 'retained',
      messages: [
        {
          sourceEventId: first.id,
          messageId: 'om_first',
          senderId: 'ou_bob',
          at: new Date().toISOString(),
          text: 'First message',
        },
      ],
      omitted: 0,
      incomplete: false,
      coverage: 'retained-local-sources',
    });
    const request = model.calls.shift()!;
    model.calls.push(
      () => ({
        id: 'look',
        name: tool,
        args: {
          source_event_id: first.id,
          ...(tool === 'bridge_context' && { scope: 'retained' }),
        },
      }),
      request,
    );
    try {
      await lark.text('Second message');
      const card = await ownerCard(core);
      if (tool === 'bridge_context') expect(context).toHaveBeenCalled();
      expect(requestedOrigin(core, card)).toMatchObject({
        kind: 'external',
        sender: { kind: 'several' },
      });
    } finally {
      await core.runtime.stopBot?.('ada');
    }
  },
);
