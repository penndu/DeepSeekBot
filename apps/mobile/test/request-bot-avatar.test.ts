// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({
  default: () => createElement('i', { 'data-glyph': '' }),
  Path: () => null,
  SvgXml: () => createElement('i', { 'data-platform': '' }),
}));
vi.mock('../src/host/use-focused-snapshot', () => ({
  useFocusedSnapshot: (client: { getSnapshot(): unknown }) => client.getSnapshot(),
}));
vi.mock('../src/ui/bot-avatar', () => ({
  BotPortrait: () => createElement('b', { 'data-avatar': '' }),
}));

import type { HostClient } from '@botharness/host-client/client';
import { requestAsker } from '../src/ui/chat/request-bot-avatar';
import { JoinedMarks } from '../src/ui/chat/request-mark';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it.each([
  [['ada'], 1],
  [['otto'], 0],
  [[], 0],
])('joins the avatar only when the Bot is in the roster %j', async (slugs, shown) => {
  const client = {
    getSnapshot: () => ({ roster: { bots: slugs.map((slug) => ({ slug, displayName: slug })) } }),
  } as unknown as HostClient;
  const { avatar } = requestAsker(client, 'ada', 'Ada');
  const container = document.createElement('div');
  const root = createRoot(container);
  await act(async () => root.render(createElement(JoinedMarks, { platform: 'discord', avatar })));
  expect(container.querySelectorAll('[data-avatar]')).toHaveLength(shown);
  expect(container.querySelectorAll('[data-glyph]')).toHaveLength(shown);
  expect(container.querySelectorAll('[data-platform]')).toHaveLength(1);
  await act(async () => root.unmount());
});
