import { describe, expect, it } from 'vitest';
import type { HumanAttentionItem } from '@botharness/host-protocol/wire';

import { createDeviceAlerts, type AlertSnapshot } from '../src/host/device-alerts';
import { createQuickApprovals } from '../src/host/quick-approvals';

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

const apps = (names: string) => `Needs your approval: ${names}`;
const input = {
  hostId: 'studio',
  connected: true,
  foreground: false,
  approvalsEnabled: true,
  botName: () => 'Helper',
  approvalText: 'Needs your approval',
  approvalAppsText: apps,
};

async function alertsFor(
  items: HumanAttentionItem[],
  quickApproval?: (
    item: HumanAttentionItem,
  ) => { allowed: boolean; connectorApps?: string[] } | undefined,
): Promise<AlertSnapshot['alerts']> {
  let sent: AlertSnapshot['alerts'] = [];
  const alerts = createDeviceAlerts({
    reconcile: async (snapshot) => {
      sent = snapshot.alerts;
    },
    forget: async () => {},
  });
  await alerts.update({ ...input, items, ...(quickApproval ? { quickApproval } : {}) });
  return sent;
}

describe('quick approval on a local alert', () => {
  it('offers the buttons only when the request says it may be approved', async () => {
    const facts = new Map([
      ['ordinary', { allowed: true }],
      ['read-only', { allowed: false }],
      ['write', { allowed: false, connectorApps: ['Gmail', 'Slack'] }],
      ['unreadable', { allowed: false, connectorApps: [] }],
      ['question', { allowed: true }],
    ]);
    const sent = await alertsFor(
      [
        ...['ordinary', 'read-only', 'write', 'unreadable', 'unknown'].map((id) => item(id)),
        item('question', 'user-question'),
      ],
      ({ id }) => facts.get(id),
    );
    expect(sent.map(({ data, categoryId }) => [data.itemId, categoryId])).toEqual([
      ['ordinary', 'tool-approval-once'],
      ['read-only', undefined],
      ['write', undefined],
      ['unreadable', undefined],
      ['unknown', undefined],
      ['question', undefined],
    ]);
  });

  it('names only the apps of a connector write and keeps the tap target', async () => {
    const [alert] = await alertsFor([item('write')], () => ({
      allowed: false,
      connectorApps: ['Gmail', 'Slack'],
    }));
    expect(alert).toMatchObject({
      body: 'Needs your approval: Gmail, Slack',
      data: {
        kind: 'tool-approval',
        itemId: 'write',
        channelId: 'dm:helper',
        messageId: 'm-write',
        text: 'Needs your approval: Gmail, Slack',
      },
    });
    const [long] = await alertsFor([item('write')], () => ({
      allowed: false,
      connectorApps: ['x'.repeat(300)],
    }));
    expect(long?.body.length).toBe(apps('').length + 140);
    expect(JSON.stringify([alert, long])).not.toContain('PRIVATE_DO_NOT_SHOW');
  });

  it.each([
    ['unknown', undefined],
    ['without an app name', { allowed: false, connectorApps: [] }],
    ['for an ordinary tool', { allowed: true }],
  ])('keeps the plain text %s', async (_name, fact) => {
    const [alert] = await alertsFor([item('one')], () => fact);
    expect(alert?.body).toBe('Needs your approval');
  });

  it('offers no buttons when no reader is connected', async () => {
    const [alert] = await alertsFor([item('one')]);
    expect(alert?.categoryId).toBeUndefined();
  });

  it('reads the requests before it reads the state it alerts on', async () => {
    const order: string[] = [];
    let done: () => void = () => {};
    const finished = new Promise<void>((resolve) => {
      done = resolve;
    });
    const alerts = createDeviceAlerts(
      {
        reconcile: async () => {
          order.push('reconcile');
          done();
        },
        forget: async () => {},
      },
      {
        ready: Promise.resolve(),
        prepare: async () => {
          await Promise.resolve();
          order.push('prepare');
        },
        read: () => {
          order.push('read');
          return { approvalsEnabled: true, hosts: [{ ...input, items: [item('one')] }] };
        },
        failed: () => order.push('failed'),
      },
    );
    alerts.setHostEnabled('studio', true);
    alerts.refresh();
    await finished;
    expect(order).toEqual(['prepare', 'read', 'reconcile']);
  });
});

describe('reading requests for local alerts', () => {
  const source = (items: HumanAttentionItem[] | undefined) => [
    { hostId: 'studio', client: 'client', items },
  ];

  it('reads each tool approval once and forgets it when it leaves', async () => {
    const read: string[] = [];
    const quick = createQuickApprovals(async (_client: string, ref) => {
      read.push(ref.messageId);
      return { allowed: true };
    });
    let items = [item('a'), item('q', 'user-question')];
    await quick.prepare(() => source(items));
    await quick.prepare(() => source(items));
    expect(read).toEqual(['m-a']);
    expect(quick.get('studio', items[0]!)).toEqual({ allowed: true });
    expect(quick.get('laptop', items[0]!)).toBeUndefined();
    expect(quick.get('studio', items[1]!)).toBeUndefined();
    items = [];
    await quick.prepare(() => source(items));
    expect(quick.get('studio', item('a'))).toBeUndefined();
  });

  it('reads a request that arrives while it is reading another', async () => {
    let items = [item('a')];
    const quick = createQuickApprovals(async (_client: string, ref) => {
      if (ref.messageId === 'm-a') items = [item('a'), item('b')];
      return { allowed: true };
    });
    await quick.prepare(() => source(items));
    expect(quick.get('studio', item('b'))).toEqual({ allowed: true });
  });

  it('leaves a failed, stalled or untargeted request unknown without asking again', async () => {
    const read: string[] = [];
    const quick = createQuickApprovals(async (_client: string, ref) => {
      read.push(ref.messageId);
      if (ref.messageId === 'm-failed') throw new Error('masked');
      return new Promise<never>(() => {});
    }, 5);
    const { messageId: _messageId, ...untargeted } = item('untargeted');
    const items = [item('failed'), item('stalled'), untargeted];
    await quick.prepare(() => source(items));
    await quick.prepare(() => source(items));
    expect(items.map((entry) => quick.get('studio', entry))).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(read.sort()).toEqual(['m-failed', 'm-stalled']);
  });
});
