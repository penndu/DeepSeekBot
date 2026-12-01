import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';

import type { ConnectorActionSummary } from '@botharness/host-protocol/connector-action';
import type { ChannelMessage } from '../src/channels/channel.js';
import { googleActionSummary } from '../src/connectors/action-summary.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { activityListPushSource } from '../src/push/source.js';
import { createFakeRosterDomain } from './roster-fixture.js';
import { alice, bob, cleanup, fixture, masked } from './team-approvals-fixtures.js';

afterEach(cleanup);

const args = {
  account: 'PRIVATE_ACCOUNT',
  to: 'private-recipient@example.com',
  subject: 'PRIVATE_SUBJECT',
  body: 'PRIVATE_BODY',
};
const hidden = [
  ...Object.values(args),
  'private-identity@example.com',
  'Send email',
  'connectorAction',
];
const summary = googleActionSummary('google_gmail_send', args, {
  label: args.account,
  identity: 'private-identity@example.com',
})!;

async function request(
  f: ReturnType<typeof fixture>,
  connectorAction: ConnectorActionSummary = summary,
) {
  const message: ChannelMessage = {
    id: randomUUID(),
    at: new Date().toISOString(),
    author: { kind: 'bot', slug: 'alice-bot' },
    body: '请求批准执行 google_gmail_send',
    toolApprovalRequest: {
      sessionId: 'session',
      callId: 'call',
      toolName: 'google_gmail_send',
      role: 'orchestrator',
      cwd: '/',
      input: JSON.stringify(args),
      externalDecision: 'each-use',
      connectorAction,
    },
  };
  await f.channels.appendMessage(owner, f.group.id, message);
  f.active.push(message.id);
  return message;
}

describe('connector action visibility', () => {
  it('keeps every action detail from a member who sees the masked card', async () => {
    const f = fixture();
    await f.roster.attach(createFakeRosterDomain().facility);
    const message = await request(f);
    const channelId = f.group.id;
    const reads: unknown[] = [
      await f.invoke(bob, 'channelMessages', { channelId }),
      await f.invoke(bob, 'channelTimeline', { channelId }),
      await f.invoke(bob, 'channelJournalPage', {
        channelId,
        through: f.channels.revision(channelId),
      }),
      await f.invoke(bob, 'channels', {}),
      f.attention.list(bob, { category: 'action' }),
      activityListPushSource(
        f.attention,
        () => 'Alice Bot',
        (channel, id) => f.channels.message(channel, id)?.toolApprovalRequest,
      ).pending(bob),
    ];
    for (const read of reads) {
      const wire = JSON.stringify(read);
      for (const value of hidden) expect(wire).not.toContain(value);
    }
    masked(reads[0], message.id);
    masked(reads[4], message.id);
    for (const text of [args.to, args.subject, args.body, 'Send email']) {
      expect(await f.invoke(bob, 'messageSearch', { text })).toMatchObject({ hits: [] });
      expect(await f.invoke(bob, 'channelSearch', { channelId, text })).toMatchObject({
        messages: [],
      });
    }
    expect(await f.invoke(owner, 'channelMessages', { channelId })).toMatchObject({
      messages: [{ toolApprovalRequest: { connectorAction: summary } }],
    });
  });

  it('keeps details and quick decisions out of notifications for people who can decide', async () => {
    const f = fixture();
    await request(f);
    for (const human of [owner, alice]) {
      const { items } = activityListPushSource(
        f.attention,
        () => 'Alice Bot',
        (channel, id) => f.channels.message(channel, id)?.toolApprovalRequest,
      ).pending(human);
      const wire = JSON.stringify(items);
      for (const value of hidden) expect(wire).not.toContain(value);
    }
    const [item] = activityListPushSource(
      f.attention,
      () => 'Alice Bot',
      (channel, id) => f.channels.message(channel, id)?.toolApprovalRequest,
    ).pending(owner).items;
    expect(item).toMatchObject({ preview: 'Gmail' });
    expect(item).not.toHaveProperty('categoryId');
  });

  it('keeps the restricted notification when the summary is unavailable', async () => {
    const f = fixture();
    const message = await request(f, { actions: [], omitted: 0, unavailable: true });
    const [item] = activityListPushSource(
      f.attention,
      () => 'Alice Bot',
      (channel, id) => f.channels.message(channel, id)?.toolApprovalRequest,
    ).pending(owner).items;
    expect(item).toMatchObject({ kind: 'approval', messageId: message.id });
    expect(item).not.toHaveProperty('categoryId');
    expect(item).not.toHaveProperty('preview');
    for (const value of Object.values(args)) expect(JSON.stringify(item)).not.toContain(value);
  });

  it('gives no quick decision for an approval it cannot read', async () => {
    const f = fixture();
    await request(f);
    const lookups = [undefined, () => undefined];
    for (const lookup of lookups)
      for (const human of [owner, alice])
        for (const item of activityListPushSource(f.attention, () => 'Alice Bot', lookup).pending(
          human,
        ).items) {
          expect(item).not.toHaveProperty('categoryId');
          expect(item).not.toHaveProperty('preview');
        }
  });

  it.each([
    [true, 'tool-approval'],
    [false, 'tool-approval-once'],
    [undefined, 'tool-approval-once'],
  ] as const)(
    'keeps the buttons of an ordinary approval stored by the Host (always %s)',
    async (allowAlways, categoryId) => {
      const f = fixture();
      const message: ChannelMessage = {
        id: randomUUID(),
        at: new Date().toISOString(),
        author: { kind: 'bot', slug: 'owner-bot' },
        body: '请求批准执行 bash',
        toolApprovalRequest: {
          sessionId: 'session',
          callId: 'call',
          toolName: 'bash',
          role: 'orchestrator',
          cwd: '/',
          input: '{"command":"date"}',
          ...(allowAlways === undefined ? {} : { allowAlways }),
        },
      };
      await f.channels.appendMessage(owner, f.group.id, message);
      f.active.push(message.id);
      const { items } = activityListPushSource(
        f.attention,
        () => 'Owner Bot',
        (channel, id) => f.channels.message(channel, id)?.toolApprovalRequest,
      ).pending(owner);
      expect(items.map((item) => [item.categoryId, item.preview])).toEqual([
        [categoryId, 'bash · date'],
      ]);
    },
  );
});
