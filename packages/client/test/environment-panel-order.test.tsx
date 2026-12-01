// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ConnectionState } from '@botharness/host-client/client-contract';
import type { RemoteHost } from '../src/client/remote-hosts.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  Textarea: () => null,
}));

const fixture = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let snapshot = {
    hosts: [] as RemoteHost[],
    avatars: new Map<string, string>(),
    tab: 'all',
  };
  return {
    listeners,
    get: () => snapshot,
    set(hosts: RemoteHost[]) {
      snapshot = { ...snapshot, hosts };
      for (const listener of listeners) listener();
    },
  };
});
vi.mock('../src/client/remote-hosts.js', async (original) => ({
  ...(await original<typeof import('../src/client/remote-hosts.js')>()),
  remoteHosts: () => ({
    getSnapshot: fixture.get,
    subscribe: (listener: () => void) => {
      fixture.listeners.add(listener);
      return () => fixture.listeners.delete(listener);
    },
    client: () => undefined,
  }),
}));

import { EnvironmentPanel } from '../src/client/environment-panel.js';
import { zhTranslate } from '../src/client/locale.js';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Status = 'connected' | 'connecting' | 'unreachable';

function connection(status: Status): ConnectionState {
  return status === 'unreachable'
    ? { status, route: '', attempt: 1, reason: 'offline' }
    : { status, route: '' };
}

const hosts = (states: Record<string, Status>): RemoteHost[] =>
  Object.entries(states).map(([name, status]) => ({
    host: { hostId: name, hostName: name, routes: [], deviceId: 'browser', credential: 'test' },
    snapshot: { connection: connection(status) },
    inbox: { status: 'idle' },
  })) as unknown as RemoteHost[];

let root: Root;
let view: HTMLDivElement;
beforeEach(async () => {
  view = document.createElement('div');
  document.body.append(view);
  root = createRoot(view);
  fixture.set(hosts({ Alpha: 'unreachable', Beta: 'connected', Gamma: 'connecting' }));
  await act(async () => root.render(createElement(EnvironmentPanel, { t: zhTranslate })));
});
afterEach(() => {
  act(() => root.unmount());
  view.remove();
});

const order = () =>
  ['Alpha', 'Beta', 'Gamma', '离线']
    .map((name) => {
      const heading = [...view.querySelectorAll('[data-group-heading]')].find((item) =>
        item.textContent?.startsWith(name),
      );
      const row = [...view.querySelectorAll('button')].find((item) =>
        item.textContent?.startsWith(name),
      );
      return { name, item: heading ?? row };
    })
    .filter((entry) => entry.item !== undefined)
    .sort((left, right) =>
      left.item!.compareDocumentPosition(right.item!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .map((entry) => entry.name);

const pointer = async (type: 'pointerover' | 'pointerout') =>
  act(async () => {
    view
      .querySelector('[data-environment-panel] > div')!
      .dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: document.body }));
  });

it('lists offline computers below online and connecting ones', () => {
  expect(order()).toEqual(['Beta', 'Gamma', '离线', 'Alpha']);
});

it('shows no headings while every computer is reachable', async () => {
  await act(async () =>
    fixture.set(hosts({ Alpha: 'connected', Beta: 'connected', Gamma: 'connecting' })),
  );
  expect(view.querySelector('[data-group-heading]')).toBeNull();
  expect(order()).toEqual(['Alpha', 'Beta', 'Gamma']);
});

it('keeps rows still under the pointer and sorts them once it leaves', async () => {
  await pointer('pointerover');
  await act(async () =>
    fixture.set(hosts({ Alpha: 'connected', Beta: 'unreachable', Gamma: 'connecting' })),
  );
  expect(order()).toEqual(['Beta', 'Gamma', '离线', 'Alpha']);
  await pointer('pointerout');
  expect(order()).toEqual(['Alpha', 'Gamma', '离线', 'Beta']);
});
