import { afterEach, describe, expect, it } from 'vitest';

import { createHostClient, type HostClient } from '../src/client';
import { MethodRefused } from '../src/client-errors';
import { decideFromNotification, readQuickApproval } from '../src/requests';
import { FakeHost } from './fake-host';

const ref = { channelId: 'dm:helper', messageId: 'm1', botSlug: 'helper' };
const gmail = {
  service: 'gmail',
  app: 'Gmail',
  action: 'Send email',
  other: 0,
  fields: [{ key: 'to', values: ['ann@example.com'] }],
};
const slack = { service: 'slack', app: 'Slack', action: 'Post message', other: 0, fields: [] };
const composio = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';
const decidable = {
  kind: 'tool-approval',
  botSlug: 'helper',
  state: 'pending',
  requestedAt: '2026-11-30T00:00:00Z',
};

let client: HostClient | undefined;
afterEach(() => client?.stop());

function connect(
  card: Record<string, unknown>,
  approval?: Record<string, unknown>,
  status = 'pending',
) {
  const fake = new FakeHost();
  fake.answers.set('channelTimeline', () => ({
    ok: true,
    value: {
      page: {
        entries: [
          {
            id: 'm1',
            at: '2026-11-30T00:00:00Z',
            author: { kind: 'bot', slug: 'helper' },
            body: 'request',
            channelRevision: 1,
            toolApprovalRequest: card,
          },
        ],
        olderCursor: null,
        newerCursor: null,
        hasOlder: false,
        hasNewer: false,
      },
      revision: 1,
    },
  }));
  fake.answers.set('toolApprovalStatus', () => ({
    ok: true,
    value: { status, ...(approval === undefined ? {} : { approval }) },
  }));
  const decisions: Array<Record<string, unknown>> = [];
  fake.answers.set('toolApprovalDecide', (args) => {
    decisions.push(args);
    return { ok: true, value: { accepted: true } };
  });
  client = createHostClient({
    routes: ['https://studio.tailnet-example.ts.net'],
    credential: fake.credential,
    carrier: fake.carrier,
    timeoutMs: 200,
  });
  return { client, fake, decisions };
}

const card = (toolName: string, extra: Record<string, unknown> = {}) => ({
  sessionId: 's1',
  callId: 'c1',
  toolName,
  role: 'orchestrator',
  cwd: '/qa',
  input: '{}',
  ...extra,
});

describe('which requests a notification may decide', () => {
  it.each([
    ['an ordinary tool', card('bash'), undefined, { allowed: true }],
    ['a connected app request', card('connector_request'), undefined, { allowed: true }],
    [
      'a visible Team card',
      card('bash'),
      { ...decidable, masked: false, opaque: false },
      { allowed: true },
    ],
    [
      'a Team card this Human cannot decide',
      card('bash'),
      { ...decidable, masked: false, opaque: false, canDecide: false },
      { allowed: false },
    ],
    [
      'a connector write, naming each app once',
      card('a_tool_this_build_never_heard_of', {
        connectorAction: { actions: [gmail, gmail, slack], omitted: 0 },
      }),
      undefined,
      { allowed: false, connectorApps: ['Gmail', 'Slack'] },
    ],
    [
      'a connector write it cannot read',
      card('bash', { connectorAction: { shape: 'newer' } }),
      undefined,
      { allowed: false, connectorApps: [] },
    ],
    [
      'a Gmail write from a Host without connector details',
      card('google_gmail_send'),
      undefined,
      { allowed: false, connectorApps: ['Gmail'] },
    ],
    [
      'a Composio write from a Host without connector details',
      card(composio),
      undefined,
      { allowed: false, connectorApps: [] },
    ],
  ])('reads %s', async (_name, request, approval, expected) => {
    expect(await readQuickApproval(connect(request, approval).client, ref)).toEqual(expected);
  });

  it('cannot read a masked card', async () => {
    const masked = { ...decidable, masked: true };
    await expect(readQuickApproval(connect(masked, masked).client, ref)).rejects.toThrow();
  });
});

describe('a button on a notification that is already posted', () => {
  const write = card(composio, { connectorAction: { actions: [gmail], omitted: 0 } });

  it.each(['allowed-once', 'allowed-always-tool'] as const)(
    'never sends %s for a connector write',
    async (outcome) => {
      const { client: target, decisions } = connect(write);
      expect(await decideFromNotification(target, ref, outcome)).toBe('review');
      expect(decisions).toEqual([]);
    },
  );

  it.each(['expired', 'stopped'])('reports a connector write that is %s', async (status) => {
    const { client: target, decisions } = connect(write, undefined, status);
    expect(await decideFromNotification(target, ref, 'allowed-once')).toBe('expired');
    expect(decisions).toEqual([]);
  });

  it('asks for a review when the Host answers without a readable card', async () => {
    const { client: target, decisions } = connect({ masked: true });
    expect(await decideFromNotification(target, ref, 'allowed-once')).toBe('review');
    expect(decisions).toEqual([]);
  });

  it('fails, so another route can be tried, when the Host cannot be reached', async () => {
    const { client: target, fake, decisions } = connect(write);
    fake.up = false;
    await expect(decideFromNotification(target, ref, 'allowed-once')).rejects.toThrow();
    expect(decisions).toEqual([]);
  });

  it('fails, so another route can be tried, when the Host refuses the read', async () => {
    const { client: target, fake, decisions } = connect(write);
    fake.answers.set('toolApprovalStatus', () => ({
      ok: false,
      error: { code: 'method-unsupported', message: 'Refused.' },
    }));
    await expect(decideFromNotification(target, ref, 'allowed-once')).rejects.toThrow(
      MethodRefused,
    );
    expect(decisions).toEqual([]);
  });

  it('still rejects a connector write and still approves an ordinary tool', async () => {
    const rejected = connect(write);
    expect(await decideFromNotification(rejected.client, ref, 'rejected')).toBe('accepted');
    expect(rejected.decisions).toMatchObject([{ messageId: 'm1', outcome: 'rejected' }]);
    rejected.client.stop();
    const ordinary = connect(card('bash'));
    expect(await decideFromNotification(ordinary.client, ref, 'allowed-once')).toBe('accepted');
    expect(ordinary.decisions).toMatchObject([{ outcome: 'allowed-once' }]);
  });
});
