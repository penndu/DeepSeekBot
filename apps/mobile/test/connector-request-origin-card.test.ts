// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('expo-router', () => ({ router: { push: () => undefined } }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { approvalContent } from '@botharness/host-client/requests';
import { ApprovalCard } from '../src/ui/chat/approval-card';
import { interfacePreferences } from '../src/ui/interface-preferences';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let container: HTMLElement | undefined;
const language = interfacePreferences.getSnapshot().language;
afterEach(() => {
  act(() => root?.unmount());
  act(() => interfacePreferences.setLanguage(language));
  container?.remove();
  root = undefined;
});

async function render(connectorRequestOrigin: unknown): Promise<HTMLElement> {
  const content = approvalContent({
    toolName: 'connector_request',
    role: 'orchestrator',
    cwd: '/qa',
    input: '{}',
    connectorRequest: {
      service: 'gmail',
      name: 'Gmail',
      access: 'read',
      reason: 'Find the March invoice',
      account: { accountId: 'fixture', label: 'Fixture mail', holder: 'shared' },
    },
    connectorRequestOrigin,
  });
  if (content === undefined) throw new Error('Missing fixture request');
  const port = {
    load: vi.fn(async () => ({
      channelId: 'dm-ada',
      messageId: 'card',
      botSlug: 'ada',
      ...content,
      status: 'pending' as const,
    })),
    decide: vi.fn(),
    decideConnector: vi.fn(),
  };
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(createElement(ApprovalCard, { port, content })));
  return container;
}

const part = (view: HTMLElement, testId: string) =>
  view.querySelector(`[data-testid="${testId}"]`)?.textContent;

it.each([
  [{ kind: 'dm', name: 'Ada', sender: { kind: 'owner' } }, 'Latest message from: You (Owner)'],
  [
    { kind: 'group', name: 'Finance', sender: { kind: 'member', name: 'Lin', username: 'lin' } },
    'Latest message from: Member @lin · \u2068Lin\u2069',
  ],
  [
    { kind: 'group', name: 'Finance', sender: { kind: 'member', name: 'You (Owner)' } },
    'Latest message from: Member · \u2068You (Owner)\u2069',
  ],
  [
    { kind: 'external', name: 'Project', sender: { kind: 'outside' } },
    'Latest message from: Outside sender',
  ],
  [
    { kind: 'group', name: 'Finance', sender: { kind: 'several' } },
    'Messages from: Several people',
  ],
  [{ kind: 'group', name: 'Finance' }, undefined],
  [{ kind: 'ambiguous', sender: { kind: 'several' } }, 'Messages from: Several people'],
  [{ kind: 'ambiguous' }, undefined],
])('shows the Host sender class for %o', async (origin, expected) => {
  act(() => interfacePreferences.setLanguage('en'));
  const view = await render(origin);
  expect(part(view, 'connector-sender')).toBe(expected);
  expect(part(view, 'connector-request-origin')).toMatch(/^From /u);
  expect(part(view, 'connector-others')).toBe(
    origin.kind === 'group' ? 'Others in this conversation may have asked.' : undefined,
  );
  expect(part(view, 'connector-request-reason')).toBe('Find the March invoice');
});

it('shows the sender class in Chinese', async () => {
  act(() => interfacePreferences.setLanguage('zh'));
  const view = await render({ kind: 'dm', name: 'Ada', sender: { kind: 'owner' } });
  expect(part(view, 'connector-sender')).toBe('最新消息来自：你（Owner）');
  expect(part(view, 'connector-request-origin')).toBe('来自私聊 · \u2068Ada\u2069');
});

it('tells the Owner in Chinese that others in a Lark group may have asked', async () => {
  act(() => interfacePreferences.setLanguage('zh'));
  const view = await render({
    kind: 'external',
    name: 'Project',
    shared: true,
    sender: { kind: 'several' },
  });
  expect(part(view, 'connector-sender')).toBe('消息来自：多人');
  expect(part(view, 'connector-others')).toBe('这个会话中的其他人也可能提出了请求。');
});
