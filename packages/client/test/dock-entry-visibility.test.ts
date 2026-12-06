import { expect, it } from 'vitest';
import type { ChannelSidebarEntry } from '../src/client/channel-sidebar.js';
import { showsDockEntry } from '../src/client/features/channels/dock-entry-visibility.js';
import { store, type ChannelSummary } from '../src/client/store.js';

const AT = '2026-12-06T00:00:00.000Z';
const entry = (id: string, scope: ChannelSidebarEntry['scope']): ChannelSidebarEntry => ({
  id,
  label: id,
  scope,
  component: () => null,
});
const emptyGroup: ChannelSummary = {
  id: 'group-empty-qa',
  type: 'group',
  name: 'Empty QA',
  members: [],
  createdAt: AT,
  updatedAt: AT,
};
const peopleDm: ChannelSummary = { ...emptyGroup, id: 'dm-people', type: 'dm' };
const options = {
  channel: emptyGroup,
  teamMode: false,
  scope: 'channel' as const,
  state: store.getSnapshot(),
};

it('shows Members for a Group without Bots and keeps Bot-only panels hidden', () => {
  expect(showsDockEntry(entry('members', 'channel'), options)).toBe(true);
  expect(showsDockEntry(entry('sessions', 'channel'), options)).toBe(false);
  expect(showsDockEntry(entry('schedules', 'personabot'), options)).toBe(false);
});

it('shows Members in a Bot-less DM only in Team mode', () => {
  const members = entry('members', 'channel');
  expect(showsDockEntry(members, { ...options, channel: peopleDm })).toBe(false);
  expect(showsDockEntry(members, { ...options, channel: peopleDm, teamMode: true })).toBe(true);
});
