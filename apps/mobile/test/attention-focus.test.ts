import { describe, expect, it } from 'vitest';
import { createAlertBanners } from '../src/host/alert-banners';
import { createAttentionFocus, dmChannel } from '../src/host/attention-focus';
import { createDeviceAlerts, type AlertSnapshot } from '../src/host/device-alerts';

const reply = (channelId: string, kind = 'channel-reply') => ({
  hostId: 'studio',
  channelId,
  kind,
});

describe('attention focus', () => {
  it('covers replies only in held channels on the same Host, until released', () => {
    const focus = createAttentionFocus();
    let changes = 0;
    focus.subscribe(() => changes++);
    expect(focus.covers(reply('dm-helper'))).toBe(false);
    const release = focus.hold({ hostId: 'studio', channelId: dmChannel('helper') });
    expect(focus.covers(reply('dm-helper'))).toBe(true);
    expect(focus.covers(reply('dm-helper', 'channel-mention'))).toBe(true);
    expect(focus.covers({ ...reply('dm-helper'), hostId: 'other' })).toBe(false);
    expect(focus.covers(reply('dm-writer'))).toBe(false);
    release();
    release();
    expect(focus.covers(reply('dm-helper'))).toBe(false);
    expect(changes).toBe(2);
  });

  it('keeps alerting for requests and malformed push data in a held channel', () => {
    const focus = createAttentionFocus();
    focus.hold({ hostId: 'studio', channelId: 'dm-helper' });
    expect(focus.covers(reply('dm-helper', 'tool-approval'))).toBe(false);
    expect(focus.covers(reply('dm-helper', 'user-question'))).toBe(false);
    expect(focus.covers({ hostId: 'studio', kind: 'channel-reply' })).toBe(false);
    expect(focus.covers(undefined)).toBe(false);
    expect(focus.covers(null)).toBe(false);
  });

  it('keeps a channel held while any holder (chat page or call) still holds it', () => {
    const focus = createAttentionFocus();
    const page = focus.hold({ hostId: 'studio', channelId: 'dm-helper' });
    const call = focus.hold({ hostId: 'studio', channelId: 'dm-helper' });
    expect(focus.channels('studio')).toEqual(['dm-helper']);
    page();
    expect(focus.covers(reply('dm-helper'))).toBe(true);
    call();
    expect(focus.channels('studio')).toEqual([]);
  });

  it('silences a live call DM in local alerts even while the app is in the background', async () => {
    const snapshots: AlertSnapshot[] = [];
    const owner = createDeviceAlerts({
      reconcile: async (snapshot) => {
        snapshots.push(snapshot);
      },
      forget: async () => {},
    });
    const base = {
      hostId: 'studio',
      connected: true,
      foreground: false,
      approvalsEnabled: true,
      preferences: { approval: true, question: true, 'private-input': true, reply: true },
      botName: () => 'Helper',
      approvalText: 'Approval',
      items: [],
    };
    const item = (id: string, kind: string, channelId: string) => ({
      id,
      kind,
      category: 'action' as const,
      botSlug: 'helper',
      channelId,
      messageId: `m-${id}`,
      summary: id,
      createdAt: '2026-11-09T00:00:00.000Z',
    });
    await owner.update(base);
    await owner.update({
      ...base,
      focusedChannelIds: ['dm-helper'],
      items: [
        item('call-reply', 'channel-reply', 'dm-helper'),
        item('group-reply', 'channel-reply', 'ops'),
        item('approval', 'tool-approval', 'dm-helper'),
      ],
    });
    expect(snapshots.at(-1)?.silent).toEqual(['call-reply']);
    expect(snapshots.at(-1)?.alerts.map((alert) => alert.data.itemId)).toEqual([
      'group-reply',
      'approval',
    ]);
  });

  it('shows no in-app banner for any request in the chat on screen', () => {
    const focus = createAttentionFocus();
    const banners = createAlertBanners((entry) => focus.shows(entry.data));
    const alert = (itemId: string, channelId: string, kind: string) => ({
      title: 'Helper',
      body: itemId,
      data: {
        v: 1 as const,
        hostId: 'studio',
        itemId,
        kind,
        botSlug: 'helper',
        channelId,
        messageId: itemId,
        sender: 'Helper',
        text: itemId,
      },
    });
    focus.hold({ hostId: 'studio', channelId: 'dm-helper' });
    expect(focus.shows(reply('dm-helper', 'tool-approval'))).toBe(true);
    banners.reconcile('studio', ['a'], [alert('a', 'dm-helper', 'tool-approval')]);
    banners.present(alert('q', 'dm-helper', 'user-question'));
    expect(banners.getSnapshot()).toBeUndefined();
    banners.reconcile('studio', ['a', 'b'], [alert('b', 'ops', 'tool-approval')]);
    expect(banners.getSnapshot()?.data.itemId).toBe('b');
  });

  it('does not show a banner again after relaunch once it was seen or hidden', () => {
    const alert = (itemId: string) => ({
      title: 'Helper',
      body: itemId,
      data: {
        v: 1 as const,
        hostId: 'studio',
        itemId,
        kind: 'tool-approval',
        botSlug: 'helper',
        channelId: 'ops',
        messageId: itemId,
        sender: 'Helper',
        text: itemId,
      },
    });
    let saved: unknown;
    const store = {
      read: () => saved,
      write: (keys: readonly string[]) => {
        saved = [...keys];
      },
    };
    const first = createAlertBanners();
    first.remember(store);
    first.reconcile('studio', ['a', 'b'], [alert('a'), alert('b')]);
    first.dismiss();
    const relaunched = createAlertBanners();
    relaunched.remember(store);
    relaunched.reconcile('studio', ['a', 'b', 'c'], [alert('a'), alert('b'), alert('c')]);
    relaunched.present(alert('a'));
    const shown: string[] = [];
    while (relaunched.getSnapshot()) {
      shown.push(relaunched.getSnapshot()!.data.itemId);
      relaunched.dismiss();
    }
    expect(shown).toEqual(['c']);
  });

  it('titles a DM alert with the Bot, not a #Channel name', async () => {
    const snapshots: AlertSnapshot[] = [];
    const owner = createDeviceAlerts({
      reconcile: async (snapshot) => {
        snapshots.push(snapshot);
      },
      forget: async () => {},
    });
    const base = {
      hostId: 'studio',
      connected: true,
      foreground: true,
      approvalsEnabled: true,
      preferences: { approval: true, question: true, 'private-input': true, reply: true },
      botName: () => 'QA Cards',
      approvalText: 'Approval',
    };
    const item = (id: string, channelId: string, channelName: string) => ({
      id,
      kind: 'tool-approval',
      category: 'action' as const,
      botSlug: 'qa-cards',
      channelId,
      channelName,
      messageId: `m-${id}`,
      summary: id,
      createdAt: '2026-12-02T00:00:00.000Z',
    });
    await owner.update({
      ...base,
      items: [item('dm', dmChannel('qa-cards'), 'QA Cards'), item('group', 'ops', 'Ops')],
    });
    expect(snapshots.at(-1)?.alerts.map((entry) => entry.title)).toEqual(['QA Cards', '#Ops']);
  });

  it('drops queued in-app banners once their chat comes into focus', () => {
    const focus = createAttentionFocus();
    const banners = createAlertBanners();
    const alert = (itemId: string, channelId: string, kind = 'channel-reply') => ({
      title: 'Helper',
      body: itemId,
      data: {
        v: 1 as const,
        hostId: 'studio',
        itemId,
        kind,
        botSlug: 'helper',
        channelId,
        messageId: itemId,
        sender: 'Helper',
        text: itemId,
      },
    });
    banners.reconcile(
      'studio',
      ['a', 'b', 'c'],
      [alert('a', 'dm-helper'), alert('b', 'ops'), alert('c', 'dm-helper', 'user-question')],
    );
    focus.hold({ hostId: 'studio', channelId: 'dm-helper' });
    banners.discard((entry) => focus.covers(entry.data));
    const left: string[] = [];
    while (banners.getSnapshot()) {
      left.push(banners.getSnapshot()!.data.itemId);
      banners.dismiss();
    }
    expect(left).toEqual(['b', 'c']);
  });
});
