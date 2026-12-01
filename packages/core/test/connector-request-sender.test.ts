import { DatabaseSync } from 'node:sqlite';
import { ToolCallId, type GenerateOptions } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import { expect, it, vi } from 'vitest';
import type { NativeDelivery } from '../src/channels/user-questions.js';
import { attachOperationalModule } from '../src/database/owner.js';
import {
  CONNECTOR_TURN_SOURCES_SQL,
  createConnectorSources,
} from '../src/features/approvals/connector-request-source.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import type { ExternalSource } from '../src/messaging/inbound.js';
import { createCore, type BotHarnessCore } from '../src/plugin.js';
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
  { posts: ['bea', '@member'], sender: { kind: 'several' } },
  { posts: ['@owner', '@bea'], sender: { kind: 'several' } },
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

it.each([[['owner', 'member']], [['owner']]] as const)(
  'claims no latest message and sends no status when a snooze of %j returns',
  async (posts) => {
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
      expect(requestedOrigin(core, card)).toEqual({ kind: 'group', name: 'Group' });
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

it('claims no latest message and sends no status in a triage turn', async () => {
  const { core, model } = await fixture();
  const { group, say } = team(core);
  requestWhen(model, 'still open after your last turn. ');
  try {
    await say('owner', 'asked');
    const card = await ownerCard(core);
    expect(requestedOrigin(core, card)).toEqual({ kind: 'group', name: 'Group' });
    expect(core.runtime.toolApprovalOrigin?.(query(card.sessionId))?.replyToOrigin).toBe(undefined);
    expect(core.channels.readMessages(group.id)).toHaveLength(1);
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});

it('claims no latest message and sends no status in a late-answer turn', async () => {
  const origins: ReturnType<NonNullable<BotHarnessCore['runtime']['toolApprovalOrigin']>>[] = [];
  let deliver: NativeDelivery | undefined;
  let channelId = '';
  const core: BotHarnessCore = createCore({
    dshHome: createTempRoot('connector-request-sender-'),
    triageContinuation: false,
    agents: {
      async runOrchestrator(run) {
        if (run.acceptNativeInput === undefined)
          deliver = core.runtime.bindNativeQuestionInput?.(run.sessionId, channelId);
        else expect(run.acceptNativeInput()).toBe(true);
        origins.push(core.runtime.toolApprovalOrigin?.(query(run.sessionId)));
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
    channelId = group.id;
    await say('owner', 'asked');
    await core.runtime.whenIdle();
    expect(await deliver?.(() => 'accepted')).toBe('accepted');
    await core.runtime.whenIdle();
    const [asked, answered] = origins;
    expect(origins).toHaveLength(2);
    expect(asked?.connectorRequestOrigin).toMatchObject({ sender: { kind: 'owner' } });
    expect(asked?.replyToOrigin).toBeTypeOf('function');
    expect(answered?.connectorRequestOrigin).toEqual({ kind: 'group', name: 'Group' });
    expect(answered?.replyToOrigin).toBe(undefined);
  } finally {
    await core.runtime.close();
    core.operationalDatabase.close();
  }
});

it('counts a pending message the Bot reads in the same Group', async () => {
  const { core, model } = await fixture();
  const { group, say } = team(core);
  const entered = deferred<void>();
  const proceed = deferred<void>();
  model.beforeCall = () => {
    entered.resolve();
    return proceed.promise;
  };
  model.calls.unshift(() => ({ id: 'look', name: 'channel_read', args: { channel_id: group.id } }));
  try {
    await say('owner', 'asked');
    await entered.promise;
    await say('member', 'only-read', { mention: false });
    proceed.resolve();
    const card = await ownerCard(core);
    expect(core.runtime.turnSourceEventIds?.('ada', card.sessionId)).toHaveLength(1);
    expect(requestedOrigin(core, card)).toEqual({
      kind: 'group',
      name: 'Group',
      sender: { kind: 'several' },
    });
  } finally {
    proceed.resolve();
    await core.runtime.stopBot?.('ada');
  }
});

function turnReader(core: BotHarnessCore) {
  const database = attachOperationalModule(core.operationalDatabase, 'channels');
  const source = createConnectorSources({
    channels: core.channels,
    database,
    externalMessaging: undefined,
    team: core.team,
  });
  return (ids: string[], steered: string[] = []) =>
    source(
      'ada',
      {
        sessionId: 'session',
        eventIds: new Set(ids),
        acceptedEventIds: new Set(ids),
        readAdmissions: new Set(),
        revisited: false,
        inboundChannelId: undefined,
        steeredChannelIds: new Set(steered),
        memoryObservation: 'source-event',
      },
      owner,
    );
}

function eventOf(core: BotHarnessCore, messageId: string) {
  const row = attachOperationalModule(core.operationalDatabase, 'channels').read((db) =>
    db
      .prepare('SELECT source_event_id AS id FROM source_events WHERE message_id = ?')
      .get(messageId),
  );
  return String(row?.['id']);
}

it.each([false, true])('reads a turn steered to another Channel: %s', async (steered) => {
  const { core } = await fixture();
  const { post } = team(core);
  await post('owner', 'asked');
  const asked = eventOf(core, 'asked');
  const read = turnReader(core)([asked], steered ? ['elsewhere'] : []);
  expect(read.display).toEqual(
    steered ? { kind: 'ambiguous' } : { kind: 'group', name: 'Group', sender: { kind: 'owner' } },
  );
  expect(read.reply?.sourceEventId).toBe(steered ? undefined : asked);
});

it.each(['assignment-report', 'schedule', 'missing'])(
  'claims neither conversation nor sender for a turn with a %s row',
  async (kind) => {
    const { core } = await fixture();
    const { post } = team(core);
    await post('owner', 'asked');
    if (kind !== 'missing')
      attachOperationalModule(core.operationalDatabase, 'channels').transaction((db) =>
        db
          .prepare(
            `INSERT INTO source_events (source_event_id, source_kind, bot_slug, body, created_at, human_id)
             VALUES ('row', ?, 'ada', 'Report', 'now', 'local-human')`,
          )
          .run(kind),
      );
    const read = turnReader(core)([eventOf(core, 'asked'), 'row']);
    expect(read).toEqual({ display: { kind: 'unknown' } });
  },
);

it('does not count the Bot own message as another writer', async () => {
  const { core } = await fixture();
  const { group, post } = team(core);
  await post('owner', 'asked');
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
  const ids = ['asked', 'own'].map((id) => eventOf(core, id));
  expect(turnReader(core)(ids).display).toMatchObject({ sender: { kind: 'owner' } });
});

it('offers no status target for a direct chat', async () => {
  const { core } = await fixture();
  team(core);
  const dm = core.channels.getOrCreateDm(humans.member, 'ada', 'Ada');
  if (!dm) throw new Error('Missing member DM');
  await core.channels.appendMessage(humans.member, dm.id, {
    id: 'private',
    at: new Date().toISOString(),
    author: { kind: 'human' },
    body: 'Check the inbox',
  });
  expect(turnReader(core)([eventOf(core, 'private')])).toEqual({
    display: {
      kind: 'dm',
      name: 'Ada',
      sender: { kind: 'member', name: 'Member', username: 'lin' },
    },
  });
});

const actor = {
  platform: 'feishu' as const,
  bindingId: 'binding',
  fingerprint,
  actorId: 'ou_bob',
  pairingId: 'pairing',
  pairingRevision: 1,
  conversationId: 'oc_private',
  messageId: 'om_card',
};
it.each([
  { name: 'an outside answer', asked: false, kind: 'outside', external: true },
  { name: 'an Owner answer', asked: false, kind: 'owner', external: false },
  { name: 'an outside answer after the Owner', asked: true, kind: 'several', external: true },
])('classes $name in a Group as $kind', async ({ asked, kind, external }) => {
  const { core } = await fixture();
  const { group, post } = team(core);
  if (asked) await post('owner', 'asked');
  await core.channels.appendMessage(owner, group.id, {
    id: 'answer',
    at: new Date().toISOString(),
    author: { kind: 'human' },
    body: 'Use the inbox',
    userQuestionResolution: {
      requestMessageId: 'question',
      state: 'answered',
      answers: [],
      decidedBy: { humanId: owner.humanId },
      ...(external && { actor }),
    },
  });
  const ids = [...(asked ? ['asked'] : []), 'answer'].map((id) => eventOf(core, id));
  expect(turnReader(core)(ids).display).toMatchObject({ kind: 'group', sender: { kind } });
});

it.each([
  { by: 'owner', asked: false, kind: 'unknown' },
  { by: 'owner', asked: true, kind: 'unknown' },
  { by: 'member', asked: false, kind: 'member' },
] as const)(
  'classes a later answer stored for the $by as $kind (after a member: $asked)',
  async ({ by, asked, kind }) => {
    const { core } = await fixture();
    const { group, post } = team(core);
    if (asked) await post('member', 'asked');
    await core.channels.appendMessage(humans[by], group.id, {
      id: 'question:accepted-answer',
      at: new Date().toISOString(),
      author: { kind: 'human' },
      body: 'Use the inbox',
    });
    const ids = [...(asked ? ['asked'] : []), 'question:accepted-answer'].map((id) =>
      eventOf(core, id),
    );
    expect(turnReader(core)(ids).display).toMatchObject({ sender: { kind } });
  },
);

it('reads live rows by primary key', async () => {
  const { core } = await fixture();
  const plan = attachOperationalModule(core.operationalDatabase, 'channels').read((db) =>
    db.prepare(`EXPLAIN QUERY PLAN ${CONNECTOR_TURN_SOURCES_SQL}`).all('[]'),
  );
  const steps = plan.map((step) => String(step['detail']));
  expect(steps.filter((step) => step.startsWith('SCAN'))).toEqual([
    expect.stringMatching(/^SCAN live VIRTUAL TABLE/u),
  ]);
  expect(steps).toContainEqual(
    expect.stringMatching(/^SEARCH e USING INDEX sqlite_autoindex_source_events_1 /u),
  );
});

it('reads the live rows once per request and again only when the turn grows', async () => {
  const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare');
  const reads = () =>
    prepare.mock.calls.filter(([sql]) => sql === CONNECTOR_TURN_SOURCES_SQL).length;
  const { bridge, core } = await fixture();
  const { group, say } = team(core);
  try {
    await say('member', 'asked');
    const { channelId, messageId, sessionId } = await ownerCard(core);
    await vi.waitFor(() => expect(core.channels.readMessages(group.id)).toHaveLength(2), {
      timeout: 5_000,
    });
    expect(reads()).toBe(1);
    await say('namesake', 'steered');
    await vi.waitFor(
      () => expect(core.runtime.turnSourceEventIds?.('ada', sessionId)).toHaveLength(2),
      { timeout: 5_000 },
    );
    expect(
      await bridge(owner).connectorRequestDecide({ channelId, messageId, choice: 'deny' }),
    ).toMatchObject({ ok: true });
    await core.runtime.whenIdle();
    expect(reads()).toBe(2);
  } finally {
    await core.runtime.stopBot?.('ada');
  }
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
    origin: { kind: 'external', sender: { kind: 'several' } },
  },
  {
    second: { fingerprint: 'b'.repeat(64) },
    origin: { kind: 'ambiguous', sender: { kind: 'several' } },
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

it('classes a lone external Bot as a Bot', async () => {
  const { core } = await fixture();
  const lark = await connectLarkApprovalFixture(core, { ordinaryRole: true });
  const { inbound } = core.externalMessaging;
  const read = inbound.readShared.bind(inbound);
  vi.spyOn(inbound, 'readShared').mockImplementation((botSlug, id) => {
    const source = read(botSlug, id);
    return { ...source, event: { ...source.event, actor: { kind: 'bot', id: 'cli_bot' } } };
  });
  try {
    await lark.text('Check the inbox');
    expect(requestedOrigin(core, await ownerCard(core))).toMatchObject({
      kind: 'external',
      sender: { kind: 'bot' },
    });
  } finally {
    await core.runtime.stopBot?.('ada');
  }
});
