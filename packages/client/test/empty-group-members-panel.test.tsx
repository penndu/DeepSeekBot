// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { dialogPrimitives, shellPrimitives } = await import('./primitive-mocks.js');
  return {
    ...shellPrimitives(),
    ...dialogPrimitives(),
    MarkdownText: ({ text }: { text: string }) => createElement('span', null, text),
  };
});

import type { BridgeActions } from '../src/client/actions.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { ChannelDock } from '../src/client/channel-dock.js';
import { CHANNEL_BODY_PANEL } from '../src/client/channel-dock-layout.js';
import type {
  ChannelSidebarEntry,
  ChannelSidebarEntryProps,
} from '../src/client/channel-sidebar.js';
import { createDockPanelRegistry } from '../src/client/dock-panels.js';
import { showsDockEntry } from '../src/client/features/channels/dock-entry-visibility.js';
import { MembersEntry, MembersHeaderAction } from '../src/client/group-member-controls.js';
import { LAYOUT_MODE_STORAGE_KEY } from '../src/client/layout-mode.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { PinnedPanelCards } from '../src/client/pinned-panel-cards.js';
import { store, type ChannelSummary } from '../src/client/store.js';
import { WORKSPACE_CHANNELS, WorkspaceContext } from '../src/client/workspace-context.js';
import { railModeControls } from '../src/client/workspace-layout.js';
import { buttonNamed, dialog } from './primitive-mocks.js';

const AT = '2026-12-06T00:00:00Z';
const EMPTY_GROUP: ChannelSummary = {
  id: 'group-empty-qa',
  type: 'group',
  name: 'Empty QA',
  members: [],
  humanMembers: [{ humanId: 'local-human', displayName: 'Human' }],
  createdAt: AT,
  updatedAt: AT,
};
const MEMBERS: ChannelSidebarEntry = {
  id: 'members',
  label: 'Members',
  scope: 'channel',
  component: MembersEntry,
  headerAction: MembersHeaderAction,
};
const ok = (value: unknown) => ({ ok: true as const, value });

let root: Root;
let host: HTMLDivElement;
let values: Map<string, string>;
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, value),
  removeItem: (key: string) => void values.delete(key),
};

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('PointerEvent', class extends MouseEvent {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  values = new Map([
    [
      LAYOUT_MODE_STORAGE_KEY,
      JSON.stringify({
        mode: 'simple',
        sideColumn: WORKSPACE_CHANNELS,
        column: {
          open: true,
          width: 0.34,
          expanded: ['members'],
          hidden: [],
          heights: {},
          order: [],
        },
      }),
    ],
  ]);
  store.setConversation({ channel: EMPTY_GROUP });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  store.setConversation({ channel: undefined });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function renderEmptyGroup(call: BridgeCall, teamMode = false): Promise<void> {
  const registry = createDockPanelRegistry();
  registry.register({
    id: CHANNEL_BODY_PANEL,
    title: 'Messages',
    order: 0,
    scope: 'global',
    component: () => createElement('div', { 'data-content': CHANNEL_BODY_PANEL }),
  });
  registry.registerEntry(MEMBERS);
  const actions = {
    teamCall: call,
    openChannel: vi.fn(async () => undefined),
  } as unknown as BridgeActions;
  const entryProps: ChannelSidebarEntryProps = {
    scope: 'channel',
    channelId: EMPTY_GROUP.id,
    botSlug: undefined,
    actions,
    t,
  };
  const state = store.getSnapshot();
  act(() =>
    root.render(
      createElement(
        WorkspaceContext.Provider,
        {
          value: {
            rail: (_api, _gap, _setGap, _reset, order, _setOrder, _hidden, _visible, mode) =>
              createElement(PinnedPanelCards, {
                registry,
                collapsed: true,
                order: railModeControls(mode.mode, order).order,
                hiddenIds: railModeControls(mode.mode, order).hidden,
                t,
              }),
          },
        },
        createElement(ChannelDock, {
          body: createElement('section', null, 'channel body'),
          panels: registry.panels(),
          registry,
          channel: { id: EMPTY_GROUP.id, type: 'group', botSlug: undefined },
          entryProps,
          shows: (entry) =>
            showsDockEntry(entry, { channel: EMPTY_GROUP, teamMode, scope: 'channel', state }),
          t,
          storage,
        }),
      ),
    ),
  );
  await settle();
  await settle();
}

const addMembers = () =>
  host.querySelector<HTMLButtonElement>(`button[aria-label="${t('groupMembers.add')}"]`);

describe('Members panel of a Group created without Bots', () => {
  it('offers Add members outside Team mode and adds the first Bot', async () => {
    const add = vi.fn(async (_input: unknown) =>
      ok({ results: [{ kind: 'bot', id: 'tob', status: 'joined' }] }),
    );
    const call: BridgeCall = async (method, input) =>
      method === 'channelGroupMembersAdd'
        ? add(input)
        : ok({
            canAddPeople: false,
            canAddBots: true,
            people: [],
            bots: [{ id: 'tob', displayName: 'Tob' }],
          });
    await renderEmptyGroup(call);

    expect(
      host.querySelector('[data-subpanel-entry="members"] [data-human-id="local-human"]'),
    ).not.toBeNull();
    await act(async () => addMembers()!.click());
    const tob = [...dialog().querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find(
      (row) => row.getAttribute('aria-label')?.startsWith('Tob · '),
    )!;
    await act(async () => tob.click());
    await act(async () => dialog().querySelector('form')!.requestSubmit());

    expect(add).toHaveBeenCalledWith({
      channelId: EMPTY_GROUP.id,
      targets: [{ kind: 'bot', id: 'tob', operationKey: expect.any(String) }],
    });
    expect(buttonNamed(t('common.close'), dialog())).toBeTruthy();
  });

  it('keeps Bot-only panels hidden and Members out of a Bot-less DM', () => {
    const state = store.getSnapshot();
    const options = { channel: EMPTY_GROUP, teamMode: false, scope: 'channel' as const, state };
    expect(showsDockEntry(MEMBERS, options)).toBe(true);
    expect(showsDockEntry({ ...MEMBERS, id: 'sessions' }, options)).toBe(false);
    expect(showsDockEntry({ ...MEMBERS, id: 'schedules', scope: 'personabot' }, options)).toBe(
      false,
    );
    const humanDm: ChannelSummary = { ...EMPTY_GROUP, id: 'dm-people', type: 'dm' };
    expect(showsDockEntry(MEMBERS, { ...options, channel: humanDm })).toBe(false);
    expect(showsDockEntry(MEMBERS, { ...options, channel: humanDm, teamMode: true })).toBe(true);
  });
});
