// @vitest-environment jsdom
import { act } from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RemoteHost } from '../src/client/remote-hosts.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

const fixture = vi.hoisted(() => ({
  hosts: [] as RemoteHost[],
  remove: vi.fn(),
}));
vi.mock('../src/client/remote-hosts.js', async (original) => ({
  ...(await original<typeof import('../src/client/remote-hosts.js')>()),
  remoteHosts: () => ({
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    remove: fixture.remove,
  }),
}));

import { EnvironmentPanel } from '../src/client/environment-panel.js';
import {
  mountHostSettingsOpener,
  requestedConnectionHost,
} from '../src/client/environment-settings-source.js';
import { zhTranslate as t } from '../src/client/locale.js';

const SOURCE = resolve(import.meta.dirname, '../src/client');
const REMOTE_PAGE = 'settings-environment.tsx';
const hosts: RemoteHost[] = [
  {
    host: {
      hostId: 'paired',
      hostName: 'Studio',
      routes: ['http://127.0.0.1:47001'],
      deviceId: 'browser',
      credential: 'synthetic',
    },
    snapshot: { connection: { status: 'stopped', route: '' } },
    inbox: { status: 'idle' },
  },
  {
    host: {
      hostId: 'team',
      hostName: 'Team Host',
      routes: ['https://team.example'],
      deviceId: 'browser',
      credential: 'synthetic',
      member: {
        humanId: 'm',
        username: 'sam',
        displayName: 'Sam',
        fingerprint: '',
        mustChangePassword: false,
      },
    },
    snapshot: { connection: { status: 'stopped', route: '' } },
    inbox: { status: 'idle' },
  },
];
const snapshot = { hosts, avatars: new Map(), tab: 'all' };

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let opened: string[];
let release: () => void;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  opened = [];
  release = mountHostSettingsOpener({
    openHost: () => {},
    open: (section) => opened.push(section),
  });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  release();
  fixture.remove.mockClear();
});

it.each([
  ['paired', 'Studio', t('environment.removeMenu')],
  ['team', 'Team Host', t('environment.signOutMenu')],
])(
  'opens the %s Host row from the Environments menu and removes nothing',
  async (id, name, label) => {
    await act(async () => root.render(<EnvironmentPanel t={t} />));
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>(`[aria-label="${t('environment.moreNamed', { name })}"]`)!
        .click(),
    );
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (node) => node.textContent?.trim() === label,
    );
    expect(item).toBeDefined();
    await act(async () => item!.click());
    expect(opened).toEqual(['devices']);
    expect(requestedConnectionHost()).toEqual({ hostId: id });
    expect(fixture.remove).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"], [role="dialog"]')).toBeNull();
  },
);

it('renders Host details and removes a Host in Connections & devices only', () => {
  const uses = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => ({ file, text: readFileSync(resolve(SOURCE, file), 'utf8') }));
  const details = uses.flatMap(({ file, text }) =>
    [...text.matchAll(/<HostDetails\b/g)].map(() => file),
  );
  expect(details.filter((file) => file !== REMOTE_PAGE)).toEqual(['connection-hosts.tsx']);
  const removal =
    /\b(?:remoteHosts\(\)\s*\.(?:remove|forgetLocal)|source\.remove\(remote\.host|\.forgetLocal)\(?/;
  expect(uses.filter(({ text }) => removal.test(text)).map(({ file }) => file)).toEqual([
    'connection-hosts.tsx',
  ]);
});
