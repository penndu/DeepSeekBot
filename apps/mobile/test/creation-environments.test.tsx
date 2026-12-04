// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

import type { HostAvailability } from '../src/host/host-availability';

const hosts = [
  { hostId: 'A', hostName: 'Laptop', deviceId: 'phone-a' },
  { hostId: 'B', hostName: 'Desktop', deviceId: 'phone-b' },
  { hostId: 'C', hostName: 'Studio', deviceId: 'phone-c' },
];
vi.mock('../src/host/host-session', () => ({ useHostSession: () => ({ hosts }) }));
vi.mock('../src/host/native-host-look', () => ({ hostLooks: { look: () => ({}) } }));
vi.mock('../src/ui/primitives/environment-list', () => ({
  EnvironmentList: ({
    title,
    options,
  }: {
    title: string;
    options: { value: string; label: string; detail: string; disabled: boolean }[];
  }) =>
    createElement(
      'section',
      { 'data-title': title },
      options.map((option) =>
        createElement(
          'button',
          { key: option.value, disabled: option.disabled },
          `${option.label} · ${option.detail}`,
        ),
      ),
    ),
}));

const { CreationEnvironments } = await import('../src/ui/shell/creation-environments');
const { t } = await import('../src/ui/strings');
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const container = document.createElement('div');
const root = createRoot(container);
afterEach(() => act(() => root.render(null)));

function render(choices: HostAvailability[]) {
  act(() =>
    root.render(
      <CreationEnvironments
        title="Where should it live?"
        choices={choices}
        value=""
        disabled={false}
        onChange={() => {}}
      />,
    ),
  );
  return [...container.querySelectorAll('section')].map((section) => [
    section.dataset['title'],
    [...section.querySelectorAll('button')].map((option) => option.textContent),
  ]);
}

it('orders environments like the environment switcher: online first, then offline', () => {
  expect(
    render([
      { hostId: 'A', status: 'offline' },
      { hostId: 'B', status: 'online' },
      { hostId: 'C', status: 'online' },
    ]),
  ).toEqual([
    [t.hostOnline, [`Desktop · ${t.hostOnline}`, `Studio · ${t.hostOnline}`]],
    [t.hostOffline, [`Laptop · ${t.hostOffline}`]],
  ]);
});

it('keeps one list under the step title while no environment is offline', () => {
  expect(
    render([
      { hostId: 'A', status: 'online' },
      { hostId: 'B', status: 'checking' },
      { hostId: 'C', status: 'online' },
    ]),
  ).toEqual([
    [
      'Where should it live?',
      [`Laptop · ${t.hostOnline}`, `Desktop · ${t.hostChecking}`, `Studio · ${t.hostOnline}`],
    ],
  ]);
});
