import { it, expect } from 'vitest';
import { createAlertBanners } from '../src/host/alert-banners';
import { createAttentionFocus } from '../src/host/attention-focus';
import { parsePushData, pushHref } from '@botharness/host-client/push';
import type { LocalApprovalAlert } from '../src/host/device-alerts';

const summary: LocalApprovalAlert = {
  title: 'Studio',
  body: 'Needs you 1 · New replies 2',
  members: ['a', 'b', 'c'],
  data: {
    v: 1,
    hostId: 'studio',
    itemId: 'recovery:batch',
    kind: 'recovery-summary',
    botSlug: '',
    channelId: '',
    messageId: '',
    sender: 'Studio',
    text: 'Needs you 1 · New replies 2',
  },
};

it('opens recovery into the original Host Activity rather than a synthetic Inbox item', () => {
  const target = parsePushData(summary.data);
  expect(target).toMatchObject({ hostId: 'studio', kind: 'recovery-summary' });
  expect(pushHref(target!, () => undefined)).toEqual({ pathname: '/activity' });
});

it('updates an existing summary in place, retains pending members and respects dismissal', () => {
  const banners = createAlertBanners();
  banners.reconcile('studio', ['a', 'b', 'c'], [summary]);
  expect(banners.getSnapshot()).toEqual(summary);
  const updated = { ...summary, members: ['b'], body: 'Needs you 1' };
  banners.reconcile('studio', ['b'], [updated]);
  expect(banners.getSnapshot()).toEqual(updated);
  banners.dismiss();
  banners.reconcile('studio', ['b'], [updated]);
  expect(banners.getSnapshot()).toBeUndefined();
});

it('removes a summary only when all its members disappear and keeps Hosts separate', () => {
  const banners = createAlertBanners();
  const laptop = { ...summary, data: { ...summary.data, hostId: 'laptop' } };
  banners.reconcile('studio', ['a'], [summary]);
  banners.reconcile('laptop', ['a'], [laptop]);
  banners.reconcile('studio', [], []);
  expect(banners.getSnapshot()).toEqual(laptop);
});

it('does not show a relaunch summary whose requests were all shown before the relaunch', () => {
  const before = createAlertBanners();
  const stored: string[][] = [];
  before.remember({ read: () => [], write: (keys) => void stored.push([...keys]) });
  before.reconcile('studio', ['a', 'b', 'c'], [summary]);
  expect(before.getSnapshot()).toEqual(summary);
  const after = createAlertBanners();
  after.remember({ read: () => stored.at(-1), write: () => undefined });
  const relaunch = { ...summary, data: { ...summary.data, itemId: 'recovery:next' } };
  after.reconcile('studio', ['a', 'b', 'c'], [relaunch]);
  expect(after.getSnapshot()).toBeUndefined();
  const fresh = { ...relaunch, members: ['a', 'd'] };
  after.reconcile('studio', ['a', 'd'], [fresh]);
  expect(after.getSnapshot()).toEqual(fresh);
});

it('keeps a summary off the screen while Activity or the chats holding its requests are open', () => {
  const focus = createAttentionFocus();
  const banners = createAlertBanners(
    (alert) => focus.shows(alert.data) || focus.showsAll(alert.data.hostId, alert.members),
  );
  focus.place('studio', [
    { id: 'a', channelId: 'dm-ada' },
    { id: 'b', channelId: 'dm-ada' },
    { id: 'c', channelId: 'team' },
  ]);
  const release = focus.holdRequests();
  banners.reconcile('studio', ['a', 'b', 'c'], [summary]);
  expect(banners.getSnapshot()).toBeUndefined();
  release();
  const chat = focus.hold({ hostId: 'studio', channelId: 'dm-ada' });
  const inChat = { ...summary, members: ['a', 'b'], data: { ...summary.data, itemId: 'r:2' } };
  banners.reconcile('studio', ['a', 'b'], [inChat]);
  expect(banners.getSnapshot()).toBeUndefined();
  const elsewhere = { ...summary, data: { ...summary.data, itemId: 'r:3' } };
  banners.reconcile('studio', ['a', 'b', 'c'], [elsewhere]);
  expect(banners.getSnapshot()).toEqual(elsewhere);
  chat();
});
