// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HostClient } from '@botharness/host-client/client';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));
const fixture = vi.hoisted(() => ({
  hosts: [] as unknown[],
  clients: new Map<string, unknown>(),
  listeners: new Set<() => void>(),
  snapshot: undefined as unknown,
}));
vi.mock('../src/client/remote-hosts.js', async (original) => ({
  ...(await original<typeof import('../src/client/remote-hosts.js')>()),
  remoteHosts: () => ({
    getSnapshot: () => fixture.snapshot,
    subscribe: (listener: () => void) => {
      fixture.listeners.add(listener);
      return () => fixture.listeners.delete(listener);
    },
    client: (hostId: string) => fixture.clients.get(hostId),
  }),
}));

import type { BridgeActions } from '../src/client/actions.js';
import type { BridgeCall } from '../src/client/bridge.js';
import {
  chooseEnvironment,
  currentEnvironment,
  subscribeCurrentEnvironment,
} from '../src/client/current-environment.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { remoteHostSettings } from '../src/client/remote-host-actions.js';
import { selfHumanId, setSelfHumanId } from '../src/client/self-human.js';
import { TeamWorkbenchPanel } from '../src/client/team-workbench-environment.js';
import { openTeamWorkbenchSection } from '../src/client/team-workbench/section-request.js';
import { currentTeamMode, refreshTeamMode } from '../src/client/team-state.js';

type Viewer = { humanId: string; kind: 'owner' | 'member'; owner: boolean; permissions: string[] };

function answers(viewer: Viewer, extra: Record<string, unknown> = {}) {
  const calls: [string, unknown][] = [];
  const answer = async (method: string, payload?: unknown): Promise<unknown> => {
    calls.push([method, payload]);
    if (method in extra) return extra[method];
    if (method === 'teamMode') return { ...fakeTeamMode(viewer as never), enabled: true };
    if (method === 'roles') return { roles: [] };
    if (method === 'permissionCatalog') return { permissions: [] };
    if (method === 'members') return { members: [] };
    if (method === 'list') return { bots: [] };
    throw new Error(`unanswered ${method}`);
  };
  return { calls, answer };
}

function remoteClient(viewer: Viewer, extra: Record<string, unknown> = {}) {
  const { calls, answer } = answers(viewer, extra);
  const client = {
    call: answer,
    getSnapshot: () => ({ connection: { status: 'connected', route: 'x' }, roster: undefined }),
    subscribe: () => () => {},
    retryNow: vi.fn(),
  } as unknown as HostClient;
  return { calls, client };
}

const publish = (status = 'connected') => {
  fixture.snapshot = {
    hosts: fixture.hosts.map((host) => ({
      host,
      snapshot: { connection: { status, route: 'x' }, roster: undefined },
      inbox: { status: 'idle' },
    })),
    avatars: new Map(),
    tab: 'all',
  };
  for (const listener of [...fixture.listeners]) listener();
};

const owner: Viewer = { humanId: 'here', kind: 'owner', owner: true, permissions: [] };
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let local: ReturnType<typeof answers>;
let localCall: BridgeCall;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  chooseEnvironment(undefined);
  fixture.hosts = [
    { hostId: 'studio', hostName: 'Studio', routes: [], deviceId: 'd', credential: 'x' },
  ];
  fixture.clients.clear();
  publish();
  local = answers(owner);
  localCall = (async (method, payload) => ({
    ok: true,
    value: await local.answer(method, payload),
  })) as BridgeCall;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
const render = () =>
  act(async () =>
    root.render(<TeamWorkbenchPanel call={localCall} t={t} actions={{} as BridgeActions} />),
  );
const nav = () =>
  [...host.querySelectorAll<HTMLElement>('[data-team-nav]')].map((node) => node.dataset.teamNav);

it('manages the chosen Host through its own call and drops the other Host state', async () => {
  const studio = remoteClient({ ...owner, humanId: 'there' });
  fixture.clients.set('studio', studio.client);
  await render();
  expect(local.calls.some(([method]) => method === 'teamMode')).toBe(true);
  expect(studio.calls).toEqual([]);
  const before = local.calls.length;
  await act(async () => chooseEnvironment({ hostId: 'studio', hostName: 'Studio' }));
  expect(studio.calls.some(([method]) => method === 'teamMode')).toBe(true);
  expect(local.calls).toHaveLength(before);
  await act(async () => chooseEnvironment(undefined));
  expect(local.calls.length).toBeGreaterThan(before);
});

it('keeps the local identity and viewer apart from the remote one', async () => {
  setSelfHumanId('here');
  await refreshTeamMode(localCall);
  const studio = remoteClient({ ...owner, humanId: 'there', kind: 'member', owner: false });
  fixture.clients.set('studio', studio.client);
  await render();
  await act(async () => chooseEnvironment({ hostId: 'studio', hostName: 'Studio' }));
  await act(async () => refreshTeamMode(remoteHostSettings(studio.client).call));
  expect(selfHumanId()).toBe('here');
  expect(currentTeamMode(localCall)?.viewer.humanId).toBe('here');
  expect(currentTeamMode(remoteHostSettings(studio.client).call)?.viewer.humanId).toBe('there');
});

it('shows a remote member only their sections', async () => {
  const studio = remoteClient({
    humanId: 'there',
    kind: 'member',
    owner: false,
    permissions: ['usage.view'],
  });
  fixture.clients.set('studio', studio.client);
  await render();
  await act(async () => chooseEnvironment({ hostId: 'studio', hostName: 'Studio' }));
  expect(nav()).toEqual(['spaces', 'usage']);
  expect(studio.calls.map(([method]) => method)).not.toContain('members');
});

it('returns to this Host when a local link opens a section', async () => {
  const studio = remoteClient(owner);
  fixture.clients.set('studio', studio.client);
  await render();
  await act(async () => chooseEnvironment({ hostId: 'studio', hostName: 'Studio' }));
  const panels = { available: () => true, open: vi.fn(), subscribe: () => () => {} };
  await act(async () => openTeamWorkbenchSection(panels as never, () => {}, 'members'));
  expect(currentEnvironment()).toBeUndefined();
  expect(host.querySelector('[data-team-nav="members"][aria-current]')).not.toBeNull();
});

it('names an offline Host with no stale or local content and falls back once it is removed', async () => {
  fixture.clients.set('studio', remoteClient(owner).client);
  await render();
  publish('unreachable');
  await act(async () => chooseEnvironment({ hostId: 'studio', hostName: 'Studio' }));
  expect(host.textContent).toContain(t('remoteHosts.offline', { name: 'Studio' }));
  expect(nav()).toEqual([]);
  fixture.hosts = [];
  await act(async () => publish());
  expect(nav().length).toBeGreaterThan(0);
  expect(host.querySelector('[data-team-environment]')).toBeNull();
});

it('tells listeners once per real environment change', () => {
  const heard = vi.fn();
  const stop = subscribeCurrentEnvironment(heard);
  chooseEnvironment({ hostId: 'studio', hostName: 'Studio' });
  chooseEnvironment({ hostId: 'studio', hostName: 'Renamed' });
  chooseEnvironment(undefined);
  stop();
  expect(heard).toHaveBeenCalledTimes(2);
});

it('reads and writes the engine policy and private folders on the chosen Host only', async () => {
  const policy = (allowed: boolean) => ({ allowed, applies: true, blocked: !allowed });
  const studio = remoteClient(owner, {
    teamMode: {
      ...fakeTeamMode(owner as never),
      enabled: true,
      memberEnginePolicy: policy(true),
      confinement: { enforcement: 'unavailable', filesystem: false, network: false, missing: [] },
    },
    memberEnginePolicySet: policy(false),
    privateFoldersList: {
      folders: [{ path: '/srv/studio-private', realPath: '/srv/studio-private' }],
      isolation: 'not-isolated',
    },
  });
  fixture.clients.set('studio', studio.client);
  await render();
  await act(async () => chooseEnvironment({ hostId: 'studio', hostName: 'Studio' }));
  const before = local.calls.length;
  await act(async () => host.querySelector<HTMLElement>('[data-team-nav="members"]')!.click());
  await act(async () =>
    host.querySelector<HTMLElement>('[data-team-member-settings-open]')!.click(),
  );
  const engines = host.querySelector<HTMLElement>(
    '[data-team-row="member-engines"] [role="switch"]',
  );
  expect(engines?.getAttribute('aria-checked')).toBe('true');
  expect(host.textContent).toContain('/srv/studio-private');
  await act(async () => engines!.click());
  expect(studio.calls.filter(([method]) => /engine/iu.test(method))).toHaveLength(1);
  expect(local.calls).toHaveLength(before);
});
