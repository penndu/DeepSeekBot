import { expect, it, vi } from 'vitest';
import type { SavedHost } from '@botharness/host-client/hosts';
import { parsePushData } from '@botharness/host-client/push';

import { FakeHost } from '../../../packages/host-client/test/fake-host.js';
import { answerInPlace } from '../src/host/push-answer';
import { decideFromPush } from '../src/host/push-actions';

const remote = vi.hoisted(() => ({ host: undefined as FakeHost | undefined }));
vi.mock('../src/host/native-carrier', () => ({ nativeCarrier: () => remote.host!.carrier }));
import { decideOverRoute } from '../src/host/native-push-decide';

const write = {
  toolName: 'google_gmail_send',
  connectorAction: {
    actions: [{ service: 'gmail', app: 'Gmail', action: 'Send email', other: 0, fields: [] }],
    omitted: 0,
  },
};
const data = {
  v: 1,
  hostId: 'studio',
  itemId: 'item-1',
  kind: 'tool-approval',
  botSlug: 'helper',
  channelId: 'dm:helper',
  messageId: 'm1',
};

function setup(card: Record<string, unknown>, decided = false) {
  const fake = new FakeHost();
  remote.host = fake;
  const entry = { at: '2026-11-30T00:00:00Z', author: { kind: 'bot', slug: 'helper' } };
  fake.answers.set('channelTimeline', () => ({
    ok: true,
    value: {
      revision: 1,
      page: {
        entries: [
          {
            ...entry,
            id: 'm1',
            body: 'request',
            toolApprovalRequest: { role: 'orchestrator', cwd: '/qa', input: '{}', ...card },
          },
          ...(decided
            ? [
                {
                  ...entry,
                  id: 'm2',
                  body: 'decision',
                  toolApprovalDecision: { requestMessageId: 'm1', outcome: 'allowed-once' },
                },
              ]
            : []),
        ],
        olderCursor: null,
        newerCursor: null,
        hasOlder: false,
        hasNewer: false,
      },
    },
  }));
  fake.answers.set('toolApprovalStatus', () => ({
    ok: true,
    value: { status: decided ? 'expired' : 'pending' },
  }));
  fake.answers.set('toolApprovalDecide', () => ({ ok: true, value: { accepted: true } }));
  const saved: SavedHost = {
    hostId: 'studio',
    hostName: 'Studio',
    deviceId: 'device-1',
    credential: fake.credential,
    routes: ['https://first.tailnet-example.ts.net', 'https://second.tailnet-example.ts.net'],
  };
  const requests = (method: string) => fake.requests.filter((request) => request.includes(method));
  return { saved, requests };
}

async function tap(action: string, saved: SavedHost) {
  const opened: unknown[] = [];
  const result = await answerInPlace(
    { id: 'n1', action, title: 'Helper', data },
    {
      claim: () => true,
      hosts: async () => [saved],
      decide: decideOverRoute,
      dismiss: async () => {},
      retry: async (_title, target) => void opened.push(target),
    },
  );
  return { result, opened };
}

it.each(['approve', 'always'])(
  'never sends %s for a connector write, opens its request and tries no other route',
  async (action) => {
    const { saved, requests } = setup(write);
    const { result, opened } = await tap(action, saved);
    expect(requests('toolApprovalDecide')).toEqual([]);
    expect(result).toBe('review');
    expect(opened).toMatchObject([
      { kind: 'tool-approval', channelId: 'dm:helper', messageId: 'm1' },
    ]);
    expect(requests('toolApprovalStatus')).toHaveLength(1);
    expect(requests('second.')).toEqual([]);
  },
);

it('treats a connector write someone already decided as answered', async () => {
  const { saved, requests } = setup(write, true);
  expect(await tap('approve', saved)).toEqual({ result: 'decided', opened: [] });
  expect(requests('toolApprovalDecide')).toEqual([]);
});

it('approves an ordinary request over the first route', async () => {
  const { saved, requests } = setup({ toolName: 'bash' });
  expect(await decideFromPush([saved], parsePushData(data)!, 'approve', decideOverRoute)).toBe(
    'accepted',
  );
  expect(requests('toolApprovalDecide')).toHaveLength(1);
  expect(requests('second.')).toEqual([]);
});
