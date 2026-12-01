import { afterEach, expect, it, vi } from 'vitest';
import { secure, remotes } from './host-session-fixture';
import { FakeHost } from '../../../packages/host-client/test/fake-host.js';
import type { AlertSnapshot } from '../src/host/device-alerts';

const native = vi.hoisted(() => ({
  running: true,
  lifecycle: [] as Array<(state: string) => void>,
  app: {
    currentState: 'active',
    addEventListener: (_event: string, listener: (state: string) => void) => {
      native.lifecycle.push(listener);
      return { remove() {} };
    },
  },
  snapshots: [] as AlertSnapshot[],
}));
vi.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
vi.mock('react-native', () => ({
  AppState: native.app,
  Platform: { OS: 'android', select: (options: Record<string, unknown>) => options['android'] },
}));
vi.mock('../src/host/native-connection-mode', () => ({
  connectionMode: {
    supported: true,
    recoverySession: 'process-1',
    updateSummary() {},
    getSnapshot: () => ({ enabled: true, running: native.running, error: null }),
    subscribe: () => () => {},
    onApproval: () => () => {},
    resume: async () => {},
    syncHosts: async () => {},
    reconcile: async (snapshot: AlertSnapshot) => void native.snapshots.push(snapshot),
    forget: async () => {},
    reportAlertFailure() {},
  },
}));
let session: typeof import('../src/host/host-session').hostSession;
afterEach(async () => {
  for (const host of session?.getState().hosts ?? []) await session.unpair(host.hostId);
});

const approval = (id: string) => ({
  id,
  category: 'action',
  kind: 'tool-approval',
  botSlug: 'ada',
  channelId: 'dm:ada',
  channelName: 'Ada',
  summary: 'request',
  messageId: `m-${id}`,
  createdAt: '2026-11-10T00:00:00.000Z',
});
const action = { service: 'gmail', app: 'Gmail', action: 'Send email', other: 0, fields: [] };

it('reads a new request over the connected Host and stops reading with the service', async () => {
  const host = new FakeHost('a');
  let items: unknown[] = [];
  const read: unknown[] = [];
  host.methods.set('humanAttention', (args) =>
    args['notifications'] === true
      ? { notificationVersion: 1, items }
      : { queryVersion: 1, items: args['category'] === 'action' ? items : [] },
  );
  host.answers.set('toolApprovalStatus', () => ({ ok: true, value: { status: 'pending' } }));
  host.answers.set('channelTimeline', (args) => {
    read.push(args['around']);
    return {
      ok: true,
      value: {
        revision: 1,
        page: {
          entries: [
            {
              id: args['around'],
              at: '2026-11-10T00:00:00.000Z',
              author: { kind: 'bot', slug: 'ada' },
              body: 'request',
              toolApprovalRequest: {
                toolName: 'bash',
                role: 'orchestrator',
                cwd: '/qa',
                input: '{}',
                ...(args['around'] === 'm-write'
                  ? { connectorAction: { actions: [action], omitted: 0 } }
                  : {}),
              },
            },
          ],
          olderCursor: null,
          newerCursor: null,
          hasOlder: false,
          hasNewer: false,
        },
      },
    };
  });
  remotes.set('a.tailnet.ts.net', host);
  secure.set(
    'deepseekbot.hosts.v3',
    JSON.stringify({
      hosts: [
        {
          hostId: 'a',
          hostName: 'Mac',
          routes: ['https://a.tailnet.ts.net'],
          deviceId: 'device-1',
          credential: host.credential,
        },
      ],
      current: 'a',
    }),
  );
  const module = await import('../src/host/host-session');
  session = module.hostSession;
  await vi.waitFor(() =>
    expect(session.getHost('a')?.snapshot.connection.status).toBe('connected'),
  );
  module.setHostNotificationsEnabled('a', true);
  native.app.currentState = 'background';
  for (const listener of native.lifecycle) listener('background');
  await vi.waitFor(() =>
    expect(native.snapshots.at(-1)).toMatchObject({ pending: [], recovery: { ready: true } }),
  );
  const call = vi.spyOn(session.getHost('a')!.client, 'call');
  items = [approval('shell'), approval('write')];
  await session.getHost('a')!.inbox.refresh();
  await vi.waitFor(() => expect(native.snapshots.at(-1)?.alerts).toHaveLength(2));
  expect(
    native.snapshots
      .at(-1)!
      .alerts.map(({ data, body, categoryId }) => [
        data.itemId,
        categoryId,
        body.endsWith('Gmail'),
      ]),
  ).toEqual([
    ['shell', 'tool-approval-once', false],
    ['write', undefined, true],
  ]);
  expect(
    call.mock.calls
      .filter(([method]) => method === 'channelTimeline' || method === 'toolApprovalStatus')
      .map(([, , options]) => options?.signal instanceof AbortSignal),
  ).toEqual([true, true, true, true]);
  expect(read.toSorted()).toEqual(['m-shell', 'm-write']);
  native.running = false;
  items = [...items, approval('idle')];
  await session.getHost('a')!.inbox.refresh();
  await vi.waitFor(() => expect(native.snapshots.at(-1)?.alerts).toHaveLength(3));
  expect(native.snapshots.at(-1)!.alerts[2]).not.toHaveProperty('categoryId');
  expect(read).toHaveLength(2);
});
