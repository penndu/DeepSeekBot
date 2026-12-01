// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ member: true }));
vi.mock('../src/client/team-state.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTeamMode: () => ({ viewer: { kind: viewer.member ? 'member' : 'owner' } }),
}));
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  ...(await import('./primitive-mocks.js')).dialogPrimitives(),
  closeTopModal: () => undefined,
  useAnchoredPosition: () => ({ top: 0, left: 0 }),
  useDismissOnOutsidePointer: () => undefined,
}));

import type { MessagingApp } from '../../core/src/messaging/outbound.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { createImApps, ImAppsSection, type ImAppsFace } from '../src/client/im-apps-section.js';
import { zhTranslate } from '../src/client/locale.js';
import { createStore } from '../src/client/store.js';
import { dialog, openCombobox } from './primitive-mocks.js';

const call: BridgeCall = async () => ({ ok: true, value: {} });
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  viewer.member = true;
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
});

const free = {
  providerId: 'dsh-im',
  ref: 'free',
  platform: 'discord',
  name: 'Free',
  fingerprint: 'f',
  connected: true,
} as MessagingApp;
const mine = {
  ...free,
  ref: 'mine',
  name: 'Mine',
  boundBotSlug: 'ada',
  bindingId: 'b1',
  bindingRevision: 4,
} as MessagingApp;

async function render(apps: MessagingApp[]): Promise<void> {
  const store = createStore();
  store.setRoster(
    [
      { slug: 'ada', displayName: 'Ada', roles: [] },
      { slug: 'bo', displayName: 'Bo', roles: [], sharedBy: 'Owner' },
    ] as never,
    [],
  );
  const imApps = {
    load: async () => ({ apps, setups: [] }),
    manage: () => undefined,
    takeNotice: () => undefined,
    openConnections: () => undefined,
  } as unknown as ImAppsFace;
  await act(async () =>
    root.render(<ImAppsSection imApps={imApps} store={store} t={zhTranslate} call={call} />),
  );
}

const text = () => document.body.textContent ?? '';
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(
    (node) => node.textContent === label || node.getAttribute('aria-label') === label,
  );

it('gives a member binding without the Owner’s app management', async () => {
  await render([free, mine]);
  expect(button(zhTranslate('imApps.manage'))).toBeUndefined();
  expect(text()).toContain(zhTranslate('imApps.memberDescription'));
  expect(text()).not.toContain(zhTranslate('imApps.description'));
  expect(button(zhTranslate('team.imConnections.openWorkbench'))).toBeUndefined();
  expect(button(zhTranslate('imApps.bindFor', { app: 'Free' }))).toBeDefined();
  expect(button(zhTranslate('imApps.unbindFor', { app: 'Mine' }))).toBeDefined();
});

it('offers a member only their own Bots to bind', async () => {
  await render([free]);
  await act(async () => button(zhTranslate('imApps.bindFor', { app: 'Free' }))!.click());
  await openCombobox('Bot', dialog());
  const options = [...document.querySelectorAll('[role="option"]')].map((node) => node.textContent);
  expect(options).toEqual(['Ada']);
});

it('tells a member with no apps to ask the Owner', async () => {
  await render([]);
  expect(text()).toContain(zhTranslate('imApps.memberEmptyHint'));
  expect(text()).not.toContain(zhTranslate('imApps.emptyHint'));
});

it('keeps app management for the Owner', async () => {
  viewer.member = false;
  await render([free]);
  expect(button(zhTranslate('imApps.manage'))).toBeDefined();
});

it('unbinds with the revision from the list, without the Owner-only snapshot', async () => {
  const messagingIdentity = vi.fn(async () => ({}) as never);
  const messagingSnapshot = vi.fn(async () => {
    throw new Error('permission-required');
  });
  const face = createImApps({
    call,
    botSettings: { open: () => undefined, close: () => undefined },
    actions: { messagingIdentity, messagingSnapshot },
  });
  await face.unbind(mine);
  expect(messagingSnapshot).not.toHaveBeenCalled();
  expect(messagingIdentity).toHaveBeenCalledWith('ada', {
    kind: 'unbind',
    id: 'b1',
    expectedRevision: 4,
  });
});
