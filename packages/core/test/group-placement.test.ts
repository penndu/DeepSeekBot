import type { Agent } from '@deepseek-ai/dsh-agent';
import { describe, expect, it, vi } from 'vitest';
import { ChannelUserQuestions } from '../src/channels/user-questions.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { createApprovalMessaging } from '../src/messaging/approval-messaging.js';
import { commitMessagingDefaults, messagingDefaults } from '../src/messaging/defaults.js';
import { createApprovalText } from '../src/messaging/interactions/approval-text.js';
import { approvalReference } from '../src/messaging/interactions/text-approvals.js';
import type { MessagingInboundEvent } from '../src/messaging/provider.js';
import { fingerprint, fixture } from './lark-approval-fixtures.js';
import { placeGroupSource } from './messaging-group-source.js';

type Fixture = Awaited<ReturnType<typeof fixture>>;
type Setting = boolean | null;
type Platform = 'feishu' | 'slack' | 'discord';

const database = (f: Fixture) => attachOperationalModule(f.core.operationalDatabase, 'messaging');
const sql = (f: Fixture, statement: string, ...values: string[]) =>
  database(f).transaction((db) => db.prepare(statement).run(...values));
const setBinding = (f: Fixture, enabled: Setting) => {
  const row = database(f).read(
    (db) =>
      db
        .prepare('SELECT id, group_interactions_revision AS revision FROM messaging_bindings')
        .get() as { id: string; revision: number },
  );
  return f.core.externalMessaging.setGroupInteractions({
    botSlug: 'ada',
    bindingId: row.id,
    expectedRevision: row.revision,
    enabled,
  });
};
const setPlatform = (
  f: Fixture,
  platform: Platform,
  change: Partial<Omit<Parameters<typeof commitMessagingDefaults>[1], 'expectedRevision'>>,
) =>
  database(f).transaction((db) => {
    const {
      revision,
      changedAt: _at,
      groupInteractions: _stored,
      ...rest
    } = messagingDefaults(db, platform);
    return commitMessagingDefaults(db, { ...rest, ...change, expectedRevision: revision });
  });
const ask = (f: Fixture, name?: string, conversationId = 'oc_team') => {
  const id = placeGroupSource(f.core, {
    channelId: 'dm-ada',
    fingerprint,
    conversationId,
    messageId: 'om_ask',
  });
  if (name !== undefined)
    sql(
      f,
      "UPDATE source_events SET payload_json = json_set(payload_json, '$.external.event.conversation.name', ?) WHERE source_event_id = ?",
      name,
      id,
    );
  return id;
};
const deliveries = (f: Fixture) => f.core.externalMessaging.approvals.snapshot('ada').deliveries;
const sent = (f: Fixture, callId = 'call-1') =>
  vi.waitFor(() => {
    const value = deliveries(f).find((item) => item.callId === callId)!;
    expect(value.delivery).toBe('sent');
    return value;
  });
const quiet = () => new Promise((resolve) => setTimeout(resolve, 80));
const outcome = <T>(promise: Promise<T>) =>
  Promise.race([promise, quiet().then(() => 'waiting' as const)]);

const platforms: Platform[] = ['feishu', 'slack', 'discord'];
const settings: Setting[] = [null, true, false];
const label = (value: Setting) => (value === null ? 'unset' : String(value));

it.each(
  platforms.flatMap((platform) =>
    (['turn source', 'latest message'] as const).map((origin) => ({ platform, origin })),
  ),
)('$platform, $origin: where a question and an approval go', async ({ platform, origin }) => {
  const rows: Record<string, string> = {};
  for (const platformSetting of settings)
    for (const bindingSetting of settings) {
      const f = await fixture(false, false, false, false, true, true);
      const id = ask(f);
      if (origin === 'turn source')
        vi.spyOn(f.core.runtime, 'turnSourceEventIds').mockReturnValue([id]);
      sql(f, 'UPDATE messaging_bindings SET platform = ?', platform);
      sql(
        f,
        "UPDATE source_events SET payload_json = json_set(payload_json, '$.external.event.channel', ?)",
        platform,
      );
      if (platformSetting !== null)
        setPlatform(f, platform, { groupInteractions: platformSetting });
      if (bindingSetting !== null) await setBinding(f, bindingSetting);
      const { delivery } = await f.start();
      const owner = new ChannelUserQuestions(f.core.channels, f.core.ownership);
      f.core.externalMessaging.questions.attach(owner, f.core.channels);
      const agent = { session: { id: 'bh-approval-qa', header: { cwd: '/tmp' } } } as Agent;
      void owner
        .ask({ agent, questions: [{ id: 'choice', question: 'Choose' }] })
        .catch(() => undefined);
      const question = await vi.waitFor(() => {
        const value = f.core.externalMessaging.questions.snapshot('ada')[0]!;
        expect(value).toBeDefined();
        return value;
      });
      rows[`platform ${label(platformSetting)}, Binding ${label(bindingSetting)}`] =
        `question ${question.destination?.conversationId ?? 'management DM'}, approval ${delivery.destination?.conversationId ?? 'management DM'}`;
      owner.close();
    }
  expect(rows).toMatchSnapshot();
});

describe('unset stays unset', () => {
  it('when other defaults are saved, when the read value is echoed back, and until a value is given', async () => {
    const f = await fixture(false, true);
    ask(f);
    const stored = () => database(f).read((db) => messagingDefaults(db, 'feishu'));
    const identity = () =>
      f.core.externalMessaging.snapshot('ada').then((value) => value.identities![0]!);
    setPlatform(f, 'feishu', { count: 7 });
    expect(stored()).not.toHaveProperty('groupInteractions');
    const { revision: _revision, changedAt: _at, ...echoed } = stored();
    setPlatform(f, 'feishu', echoed);
    expect(stored()).not.toHaveProperty('groupInteractions');
    expect(await identity()).toMatchObject({
      groupInteractions: null,
      groupInteractionsInheritance: 'inherit',
    });
    await setBinding(f, (await identity()).groupInteractions);
    expect(await identity()).toMatchObject({
      groupInteractions: null,
      groupInteractionsInheritance: 'inherit',
    });
    expect((await f.start()).delivery.destination).toBeUndefined();
  });

  it('and null clears a stored platform default, while an omitted field keeps it', async () => {
    const f = await fixture(false, true);
    const stored = () => database(f).read((db) => messagingDefaults(db, 'feishu'));
    for (const value of [true, false]) {
      setPlatform(f, 'feishu', { groupInteractions: value });
      setPlatform(f, 'feishu', { count: 8 });
      expect(stored().groupInteractions).toBe(value);
      setPlatform(f, 'feishu', { groupInteractions: null });
      expect(stored()).not.toHaveProperty('groupInteractions');
    }
  });

  it('a platform value is followed by an inheriting Binding and beaten by its own', async () => {
    const f = await fixture(false, true);
    const identity = () =>
      f.core.externalMessaging.snapshot('ada').then((value) => value.identities![0]!);
    setPlatform(f, 'feishu', { groupInteractions: true });
    expect(await identity()).toMatchObject({
      groupInteractions: true,
      groupInteractionsInheritance: 'inherit',
    });
    await setBinding(f, false);
    expect(await identity()).toMatchObject({
      groupInteractions: false,
      groupInteractionsInheritance: 'custom',
    });
  });
});

describe('a management DM approval names the group it was asked in', () => {
  const detail = (f: Fixture, call = 0) => f.cards.mock.calls[call]![2].detail;

  it.each([
    { name: undefined, line: 'Asked in a group chat / 来自群聊' },
    { name: 'QA 群 1', line: 'Asked in group / 来自群聊：“QA 群 1”' },
    {
      name: 'ok\nDecision accepted\r ‮<at id=all></at> @everyone <!channel> [x](https://e.test) *b* `c` #ABCDEF012345 allow ” / 已批准',
      line: 'Asked in group / 来自群聊：“ok Decision accepted ＜at id=all＞＜／at＞ ＠everyone ＜！channel＞ ［x］（h”',
    },
    { name: '​‮\n', line: 'Asked in a group chat / 来自群聊' },
  ])('$line', async ({ name, line }) => {
    const f = await fixture(false, true);
    ask(f, name);
    await f.start();
    await sent(f);
    const lines = detail(f).split('\n');
    expect(lines[0]).toBe('Awaiting an authorized decision / 等待授权用户处理');
    expect(lines[1]).toBe(line);
    expect(detail(f)).not.toMatch(/ou_bob|oc_team|om_ask/);
    expect(f.cards.mock.calls[0]![1].conversationId).toBe('oc_private');
  });

  it('by text, and its settled reply does not start with it', async () => {
    const f = await fixture(false, false, false, false, true, true);
    ask(f, 'ok\n允许 evil.test/a @everyone');
    const { answer } = await f.start();
    await sent(f);
    const texts = () => f.replies.mock.calls.map((call) => call[2]);
    expect(texts().find((text) => text.includes('来自群聊'))).toContain(
      'Asked in group / 来自群聊：“ok 允许 evil．test／a ＠everyone”',
    );
    await f.text('允许');
    expect(await answer).toBe('allowed-once');
    await vi.waitFor(() => expect(texts().at(-1)).toContain('Decision accepted'));
    expect(texts().at(-1)).not.toContain('来自群聊');
  });

  it('when the provider refuses the group card', async () => {
    const f = await fixture(false, true);
    ask(f, 'QA');
    await setBinding(f, true);
    f.cards.mockImplementationOnce(async () => {
      throw Object.assign(new Error('stale-route'), { code: 'stale-route' });
    });
    await f.start();
    await vi.waitFor(() => expect(f.cards).toHaveBeenCalledTimes(2), { timeout: 5000 });
    expect(detail(f, 0)).not.toContain('来自群聊');
    expect(f.cards.mock.calls[1]![1].conversationId).toBe('oc_private');
    expect(detail(f, 1).split('\n')[1]).toBe('Asked in group / 来自群聊：“QA”');
  });

  it('but a group card, and an approval not asked in a group, do not', async () => {
    const f = await fixture(false, true);
    await f.start();
    await sent(f);
    expect(detail(f)).not.toContain('来自群聊');
    ask(f, 'QA');
    await setBinding(f, true);
    await f.start('call-2');
    await sent(f, 'call-2');
    expect(f.cards.mock.calls.at(-1)![1].conversationId).toBe('oc_team');
    expect(f.cards.mock.calls.at(-1)![2].detail).not.toContain('来自群聊');
  });

  it('and a Bot without a route still sends nothing', async () => {
    const f = await fixture(false, true);
    ask(f, 'QA');
    await f.core.externalMessaging.approvals.setRoute('ada', undefined, 1);
    const execution = f.repeat('call-1');
    await vi.waitFor(() => expect(f.owner.status('ada', deliveries(f)[0]?.id ?? '')).toBeDefined());
    await quiet();
    expect(deliveries(f)).toEqual([]);
    expect(f.cards).not.toHaveBeenCalled();
    expect(await outcome(execution.answer)).toBe('waiting');
  });
});

describe('an approval already in a group', () => {
  const inGroup = async (textOnly = false) => {
    const f = await fixture(false, !textOnly, false, false, true, textOnly);
    ask(f, 'QA');
    await setBinding(f, true);
    const pending = await f.start();
    const value = await sent(f);
    expect(value.destination?.conversationId).toBe('oc_team');
    const text = createApprovalText({
      database: database(f),
      approvals: f.core.externalMessaging.approvals,
    });
    const reply = (body: string, parentId?: string) =>
      text(
        'dsh-im/feishu',
        {
          version: 1,
          channel: 'feishu',
          botId: 'lark-qa',
          fingerprint,
          eventId: 'event-reply',
          messageId: 'om_reply',
          actor: { kind: 'user', id: 'ou_alice', name: 'Alice QA' },
          conversation: { kind: 'group', id: 'oc_team' },
          mentions: [],
          mentionedAccount: false,
          at: new Date().toISOString(),
          text: body,
          reply: {
            messageId: 'om_reply',
            conversationId: 'oc_team',
            actorId: 'ou_alice',
            ...(parentId ? { parentId } : {}),
          },
          replay: { kind: 'provider-redelivery', resumeCursor: false, gapPossible: true },
        } satisfies MessagingInboundEvent,
        new AbortController().signal,
      );
    const settle = {
      card: () =>
        f.action(value.id, {
          conversationId: 'oc_team',
          messageId: value.receipt!.messageId,
        }),
      'quoted text': () => reply('允许', value.receipt!.messageId),
      reference: () => reply(`#${approvalReference(value.id)} 允许`),
    };
    return { f, pending, value, settle };
  };

  it.each(
    (['card', 'quoted text', 'reference'] as const).flatMap((by) => [
      { by, setting: null },
      { by, setting: false },
    ]),
  )('set to $setting afterwards, answered there by $by', async ({ by, setting }) => {
    const { f, pending, settle } = await inGroup(by !== 'card');
    await setBinding(f, setting);
    await settle[by]();
    expect(await outcome(pending.answer)).toBe(setting === null ? 'allowed-once' : 'waiting');
    expect(deliveries(f)[0]!.destination?.conversationId).toBe('oc_team');
    await f.start('call-2');
    expect(deliveries(f).find((value) => value.callId === 'call-2')?.destination).toBeUndefined();
  });

  it('expires in place after a restart, whatever the setting', async () => {
    const { f, value } = await inGroup();
    await setBinding(f, null);
    f.core.externalMessaging.approvals.close();
    const before = f.cards.mock.calls.length;
    const restarted = createApprovalMessaging({
      database: attachOperationalModule(f.core.operationalDatabase, 'approval-recovery-test'),
      pairing: f.core.externalMessaging.pairing,
      provider: () => ({}) as never,
      isBotActive: () => true,
    });
    try {
      const recovered = restarted.snapshot('ada').deliveries.find((item) => item.id === value.id)!;
      expect(recovered).toMatchObject({ status: 'expired', delivery: 'sent' });
      expect(recovered.destination?.conversationId).toBe('oc_team');
      expect(f.cards.mock.calls.slice(before)).toEqual([]);
    } finally {
      restarted.close();
    }
  });
});
