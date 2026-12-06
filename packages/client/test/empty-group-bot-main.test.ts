// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { dialogPrimitives, shellPrimitives } = await import('./primitive-mocks.js');
  const stub = () => null;
  return {
    ...shellPrimitives(),
    ...dialogPrimitives(),
    IconCloseFill14: stub,
    FileTypeIcon: stub,
    fileSizeText: (size: number) => `${size} B`,
    ImageLightbox: stub,
    MarkdownText: stub,
    StateDot: stub,
    relativeTime: () => ({ unit: 'now', n: 0 }),
  };
});

import type { BridgeActions } from '../src/client/actions.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { BotMain } from '../src/client/bot-main.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { store } from '../src/client/store.js';
import { sidebarRegistry } from './bot-main-helpers.js';
import { inertSubmissionActions } from './inert-submissions.js';
import { dialog } from './primitive-mocks.js';

const AT = '2026-12-06T00:00:00.000Z';
const EMPTY_GROUP = {
  id: 'group-empty-qa',
  type: 'group' as const,
  name: 'Empty QA',
  members: [],
  humanMembers: [{ humanId: 'local-human', displayName: 'Human' }],
  createdAt: AT,
  updatedAt: AT,
};
const previous = store.getSnapshot();
let node: HTMLDivElement;
let root: Root;

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
const named = (label: string) =>
  node.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('PointerEvent', class extends MouseEvent {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    onchange: null,
    addListener() {},
    removeListener() {},
    dispatchEvent: () => true,
  }));
  store.setRoster([], [EMPTY_GROUP]);
  store.select({ kind: 'channel', channelId: EMPTY_GROUP.id });
  store.setConversation({ status: 'ready', channel: EMPTY_GROUP, messages: [] });
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
  store.setRoster(previous.bots, previous.channels);
  store.select(previous.selection);
  store.setConversation(previous.conversation);
});

it('lets the Human add the first Bot to a Group created without members', async () => {
  const add = vi.fn(async (_input: unknown) => ({
    ok: true as const,
    value: { results: [{ kind: 'bot', id: 'tob', status: 'joined' }] },
  }));
  const call: BridgeCall = async (method, input) =>
    method === 'channelGroupMembersAdd'
      ? add(input)
      : {
          ok: true as const,
          value: {
            canAddPeople: false,
            canAddBots: true,
            people: [],
            bots: [{ id: 'tob', displayName: 'Tob' }],
          },
        };
  await act(async () =>
    root.render(
      createElement(BotMain, {
        actions: {
          ...inertSubmissionActions,
          teamCall: call,
          openChannel: vi.fn(async () => undefined),
          skillCatalog: async () => [],
          allBotPreview: async () => undefined,
        } as unknown as BridgeActions,
        channelSidebar: sidebarRegistry(),
      }),
    ),
  );
  await settle();
  await act(async () => named(t('dock.panels'))!.click());
  const members = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent === t('entry.members'),
  )!;
  await act(async () => members.click());
  await settle();

  await act(async () => named(t('groupMembers.add'))!.click());
  const tob = [...dialog().querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(
    (row) => row.getAttribute('aria-label')?.startsWith('Tob · '),
  )!;
  await act(async () => tob.click());
  await act(async () => dialog().querySelector('form')!.requestSubmit());

  expect(add).toHaveBeenCalledWith({
    channelId: EMPTY_GROUP.id,
    targets: [{ kind: 'bot', id: 'tob', operationKey: expect.any(String) }],
  });
  expect(dialog().textContent).toContain(t('groupMembers.joined'));
});
