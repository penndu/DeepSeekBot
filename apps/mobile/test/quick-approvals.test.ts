import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HumanAttentionItem } from '@botharness/host-protocol/wire';
import type { QuickApproval } from '@botharness/host-client/requests';

import {
  createDeviceAlerts,
  type AlertSnapshot,
  type DeviceAlertInput,
} from '../src/host/device-alerts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const item = (id: string, kind = 'tool-approval'): HumanAttentionItem => ({
  id,
  kind,
  category: 'action',
  createdAt: '2026-11-30T00:00:00Z',
  botSlug: 'helper',
  channelId: 'dm:helper',
  messageId: `m-${id}`,
  summary: 'PRIVATE_DO_NOT_SHOW',
});
const preferences = { approval: true, question: true, 'private-input': true, reply: true };
const apps = (names: string) => `Needs your approval: ${names}`;
const stalled = () => new Promise<never>(() => {});
const allowed = async (): Promise<QuickApproval> => ({ allowed: true });

function setup(
  readApproval: DeviceAlertInput['readApproval'],
  hostIds: readonly string[] = ['studio'],
) {
  const begun = Date.now();
  const sent: Array<AlertSnapshot & { at: number }> = [];
  const policies: Array<{ at: number; kinds: unknown }> = [];
  const reads: string[] = [];
  const signals: AbortSignal[] = [];
  let kinds = preferences;
  const hosts = Object.fromEntries(
    hostIds.map((hostId): [string, DeviceAlertInput] => [
      hostId,
      {
        hostId,
        connected: true,
        foreground: false,
        approvalsEnabled: true,
        items: [],
        botName: () => 'Helper',
        approvalText: 'Needs your approval',
        approvalAppsText: apps,
        ...(readApproval === undefined
          ? {}
          : {
              readApproval: (ref, signal) => {
                reads.push(ref.messageId);
                signals.push(signal);
                return readApproval(ref, signal);
              },
            }),
      },
    ]),
  );
  const alerts = createDeviceAlerts(
    {
      recoverySession: 'process-1',
      reconcile: async (snapshot) => void sent.push({ ...snapshot, at: Date.now() - begun }),
      syncHosts: async (_hosts, _enabled, _preferences, next) =>
        void policies.push({ at: Date.now() - begun, kinds: next }),
      forget: async () => {},
    },
    {
      ready: Promise.resolve(),
      read: () => ({
        approvalsEnabled: true,
        preferences: kinds,
        hosts: Object.values(hosts).map((host) => ({ ...host, preferences: kinds })),
      }),
      failed: () => {
        throw new Error('unexpected refresh failure');
      },
    },
  );
  for (const hostId of hostIds) alerts.setHostEnabled(hostId, true);
  const apply = async (hostId: string, change: Partial<DeviceAlertInput>) => {
    hosts[hostId] = { ...hosts[hostId]!, ...change };
    alerts.refresh();
    await vi.advanceTimersByTimeAsync(0);
  };
  return {
    alerts,
    sent,
    policies,
    reads,
    signals,
    apply,
    mute: async (next: Partial<typeof preferences>) => {
      kinds = { ...kinds, ...next };
      alerts.refresh();
      await vi.advanceTimersByTimeAsync(0);
    },
    start: async () => {
      alerts.refresh();
      await vi.advanceTimersByTimeAsync(0);
    },
    last: (hostId = 'studio') => sent.findLast((snapshot) => snapshot.hostId === hostId)!,
  };
}
const alertIds = (snapshot: AlertSnapshot) => snapshot.alerts.map(({ data }) => data.itemId);

describe('quick approval on a local alert', () => {
  it('offers the buttons only when the request says it may be approved', async () => {
    const facts: Record<string, QuickApproval | Error> = {
      'm-ordinary': { allowed: true },
      'm-read-only': { allowed: false },
      'm-write': { allowed: false, connectorApps: ['Gmail', 'Slack'] },
      'm-masked': new Error('masked'),
    };
    const run = setup(async ({ messageId }) => {
      const fact = facts[messageId]!;
      if (fact instanceof Error) throw fact;
      return fact;
    });
    await run.start();
    const { messageId: _messageId, ...untargeted } = item('untargeted');
    await run.apply('studio', {
      items: [
        ...['ordinary', 'read-only', 'write', 'masked'].map((id) => item(id)),
        untargeted,
        item('question', 'user-question'),
      ],
    });
    expect(
      Object.fromEntries(
        run.last().alerts.map(({ data, categoryId }) => [data.itemId, categoryId]),
      ),
    ).toEqual({
      ordinary: 'tool-approval-once',
      'read-only': undefined,
      write: undefined,
      masked: undefined,
      untargeted: undefined,
      question: undefined,
    });
    expect(run.reads.toSorted()).toEqual(['m-masked', 'm-ordinary', 'm-read-only', 'm-write']);
  });

  it('names only the apps of a connector write and keeps the tap target', async () => {
    const run = setup(async () => ({ allowed: false, connectorApps: ['Gmail', 'Slack'] }));
    await run.start();
    await run.apply('studio', { items: [item('write')] });
    expect(run.last().alerts).toMatchObject([
      {
        body: 'Needs your approval: Gmail, Slack',
        data: {
          kind: 'tool-approval',
          itemId: 'write',
          channelId: 'dm:helper',
          messageId: 'm-write',
          text: 'Needs your approval: Gmail, Slack',
        },
      },
    ]);
    expect(JSON.stringify(run.sent)).not.toContain('PRIVATE_DO_NOT_SHOW');
  });

  it('caps the whole body and never splits a character', async () => {
    const run = setup(async () => ({ allowed: false, connectorApps: ['😀'.repeat(200)] }));
    await run.start();
    await run.apply('studio', { items: [item('write')] });
    const { body } = run.last().alerts[0]!;
    expect(body.length).toBeLessThanOrEqual(140);
    expect(body).toMatch(/^Needs your approval: (?:😀)+…$/u);
  });

  it('keeps the plain text when no app has a name', async () => {
    const run = setup(async () => ({ allowed: false, connectorApps: [] }));
    await run.start();
    await run.apply('studio', { items: [item('write')] });
    expect(run.last().alerts[0]?.body).toBe('Needs your approval');
  });
});

describe('waiting for the request', () => {
  it('holds only that approval and posts it without buttons after one second', async () => {
    const run = setup(stalled);
    await run.start();
    await run.apply('studio', { items: [item('slow'), item('question', 'user-question')] });
    expect(run.last()).toMatchObject({ at: 0, pending: ['slow', 'question'] });
    expect(alertIds(run.last())).toEqual(['question']);
    await vi.advanceTimersByTimeAsync(999);
    expect(alertIds(run.last())).toEqual(['question']);
    await vi.advanceTimersByTimeAsync(1);
    expect(run.last().at).toBe(1_000);
    expect(run.last().alerts).toMatchObject([
      { data: { itemId: 'slow' }, body: 'Needs your approval' },
      { data: { itemId: 'question' } },
    ]);
    expect(run.last().alerts[0]?.categoryId).toBeUndefined();
  });

  it('delays nothing else however many approvals arrive while a Host is stalled', async () => {
    const run = setup(stalled, ['a', 'b']);
    await run.start();
    for (let next = 1; next <= 5; next++) {
      await run.apply('a', {
        items: Array.from({ length: next }, (_, index) => item(`a${index}`)),
      });
      if (next === 2) {
        await run.apply('b', { items: [item('q', 'user-question')] });
        expect(alertIds(run.last('b'))).toEqual(['q']);
        expect(run.last('b').at).toBe(150);
        await run.mute({ reply: false });
        expect(run.policies.at(-1)).toMatchObject({ at: 150, kinds: { reply: false } });
        await run.apply('b', { items: [] });
        expect(run.last('b')).toMatchObject({ at: 150, pending: [] });
      }
      await vi.advanceTimersByTimeAsync(150);
    }
    const shown = (id: string) =>
      run.sent.find((snapshot) => snapshot.hostId === 'a' && alertIds(snapshot).includes(id))?.at;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(Array.from({ length: 5 }, (_, index) => shown(`a${index}`))).toEqual([
      1_000, 1_150, 1_300, 1_450, 1_600,
    ]);
  });

  it('reports a request resolved while it waits and never posts it', async () => {
    const run = setup(stalled);
    await run.start();
    await run.apply('studio', { items: [item('slow')] });
    await run.apply('studio', { items: [] });
    expect(run.last()).toMatchObject({ at: 0, pending: [], alerts: [] });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(run.sent.flatMap(alertIds)).toEqual([]);
  });

  it('reports a disconnect inside the wait and hands the held approval to recovery', async () => {
    const run = setup(stalled);
    await run.start();
    await run.apply('studio', { items: [item('held')] });
    await run.apply('studio', { connected: false });
    await run.apply('studio', { connected: true });
    expect(run.sent.map(({ at, recovery }) => [at, recovery?.ready])).toEqual([
      [0, true],
      [0, true],
      [0, false],
      [0, true],
    ]);
    expect(alertIds(run.sent[1]!)).toEqual([]);
    expect(alertIds(run.sent[3]!)).toEqual(['held']);
  });

  it.each([
    ['the first complete scan', async () => {}],
    [
      'a restarted connection service',
      async (run: ReturnType<typeof setup>) => {
        await run.start();
        run.alerts.invalidate();
      },
    ],
    [
      'alerts turned back on',
      async (run: ReturnType<typeof setup>) => {
        await run.start();
        run.alerts.setHostEnabled('studio', false);
        await run.start();
        run.alerts.setHostEnabled('studio', true);
      },
    ],
  ])('hands every approval over at once and reads none after %s', async (_name, before) => {
    const run = setup(allowed);
    await before(run);
    await run.apply('studio', { items: [item('old')] });
    expect(run.last().at).toBe(0);
    expect(alertIds(run.last())).toEqual(['old']);
    expect(run.reads).toEqual([]);
  });
});

describe('the request budget', () => {
  it('reads a request once, and not again after a reconnect or an alert', async () => {
    const run = setup(allowed);
    await run.start();
    await run.apply('studio', { items: [item('a')] });
    await run.apply('studio', { connected: false });
    await run.apply('studio', { connected: true });
    await run.apply('studio', { items: [item('a'), item('b')] });
    expect(run.reads).toEqual(['m-a', 'm-b']);
    expect(run.last().alerts.map(({ categoryId }) => categoryId)).toEqual([
      'tool-approval-once',
      'tool-approval-once',
    ]);
  });

  it('does not read a grouped approval again when it stays pending', async () => {
    const run = setup(allowed);
    await run.apply('studio', { items: [item('grouped')] });
    await run.apply('studio', { items: [item('grouped'), item('q', 'user-question')] });
    expect(run.reads).toEqual([]);
  });

  it('reads nothing in the foreground or without the connection service', async () => {
    const front = setup(allowed);
    await front.start();
    await front.apply('studio', { foreground: true, items: [item('a')] });
    await front.apply('studio', { foreground: false });
    expect(front.reads).toEqual([]);
    expect(alertIds(front.last())).toEqual(['a']);
    const idle = setup(undefined);
    await idle.start();
    await idle.apply('studio', { items: [item('a')] });
    expect(idle.last().alerts.map(({ categoryId }) => categoryId)).toEqual([undefined]);
  });

  it('shows a held approval at once when the app opens', async () => {
    const run = setup(stalled);
    await run.start();
    await run.apply('studio', { items: [item('a')] });
    await run.apply('studio', { foreground: true });
    expect(run.last().at).toBe(0);
    expect(alertIds(run.last())).toEqual(['a']);
  });

  it('runs four reads at a time and aborts them at the deadline', async () => {
    const run = setup(stalled);
    await run.start();
    await run.apply('studio', { items: Array.from({ length: 6 }, (_, index) => item(`${index}`)) });
    expect(run.reads).toHaveLength(4);
    expect(run.signals.some(({ aborted }) => aborted)).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(run.signals.every(({ aborted }) => aborted)).toBe(true);
    expect(run.reads).toHaveLength(4);
    expect(alertIds(run.last())).toHaveLength(6);
    await run.apply('studio', { items: [item('later')] });
    expect(run.reads).toHaveLength(5);
  });

  it('starts the next read when one finishes', async () => {
    const run = setup(allowed);
    await run.start();
    await run.apply('studio', { items: Array.from({ length: 6 }, (_, index) => item(`${index}`)) });
    expect(run.reads).toHaveLength(6);
    expect(run.last()).toMatchObject({ at: 0 });
    expect(run.last().alerts.every(({ categoryId }) => categoryId !== undefined)).toBe(true);
  });

  it('keeps a waiting read of another Host when an expired one leaves the queue', async () => {
    const run = setup((ref) => (ref.messageId === 'm-b' ? allowed() : stalled()), ['a', 'b']);
    await run.start();
    await run.apply('a', { items: Array.from({ length: 5 }, (_, index) => item(`${index}`)) });
    await vi.advanceTimersByTimeAsync(500);
    await run.apply('b', { items: [item('b')] });
    await vi.advanceTimersByTimeAsync(500);
    expect(run.reads).toContain('m-b');
    expect(run.last('b')).toMatchObject({ at: 1_000 });
    expect(run.last('b').alerts.map(({ categoryId }) => categoryId)).toEqual([
      'tool-approval-once',
    ]);
  });
});
