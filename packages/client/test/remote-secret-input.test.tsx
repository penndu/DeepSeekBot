// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MethodRefused } from '@botharness/host-client/client';
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).comboboxPrimitives(),
);
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import { BridgeCallError, type BridgeCall } from '../src/client/bridge.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { ModelProvidersSettings } from '../src/client/model-providers-settings.js';
import { secretInputBlocked, secretRouteRefused } from '../src/client/secret-input.js';
import { typeInto } from './primitive-mocks.js';

const SECRET = 'synthetic-secret-value';
const REASON = 'Enter secrets on this Host or over Tailscale.';

const resource = (uri: string) => () => ({ uri, headers: {} });

it.each([
  [
    'allowed',
    { secretInputAllowed: () => true, resource: resource('connect-resource:h:/') },
    false,
  ],
  ['refused', { secretInputAllowed: () => false, resource: resource('http://127.0.0.1/') }, true],
  ['unknown on a Connect URI', { resource: resource('https://host.deepseekbot.dev/') }, true],
  ['unknown on a local URI', { resource: resource('http://127.0.0.1:3000/') }, false],
])('secret input %s', (_name, client, blocked) => {
  expect(secretInputBlocked(client)).toBe(blocked);
});

it('recognizes the Host refusal from both error types only by its code', () => {
  expect(secretRouteRefused(new BridgeCallError('secret-route-refused', REASON))).toBe(true);
  expect(secretRouteRefused(new MethodRefused('secret-route-refused', REASON))).toBe(true);
  expect(secretRouteRefused(new BridgeCallError('permission-required', REASON))).toBe(false);
  expect(secretRouteRefused(new Error('secret-route-refused'))).toBe(false);
});

let host: HTMLDivElement;
let root: Root;
const printed: unknown[] = [];

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  printed.length = 0;
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, level).mockImplementation((...args) => void printed.push(...args));
  vi.spyOn(window, 'open').mockReturnValue(null);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const provider = {
  id: 'opencode-go-2',
  name: 'Backup Go',
  keyStored: true,
  modelCount: 1,
  availability: 'available',
  canRename: true,
  canReplaceKey: true,
  canRemove: true,
  revision: 2,
};
const refuse = new Set<string>();
const call = vi.fn<BridgeCall>(async (method) => {
  if (refuse.has(method))
    return { ok: false, error: { code: 'secret-route-refused', message: REASON, details: {} } };
  switch (method) {
    case 'teamMode':
      return { ok: true, value: fakeTeamMode() };
    case 'modelProviders':
      return { ok: true, value: { revision: 2, providers: [provider] } };
    case 'engineAccounts':
      return {
        ok: true,
        value: {
          revision: 1,
          engines: [
            {
              engine: 'claude',
              accountId: 'a',
              accountName: 'Work',
              installed: true,
              available: false,
              reason: 'signed-out',
            },
          ],
          selections: [],
        },
      };
    case 'engineAccountLogin':
      return { ok: true, value: { url: 'https://claude.ai/fixture' } };
    default:
      return { ok: true, value: {} };
  }
});

async function render(secretsBlocked = false) {
  await act(async () =>
    root.render(<ModelProvidersSettings call={call} secretsBlocked={secretsBlocked} t={t} />),
  );
  await act(async () => undefined);
}
const name = (entry: Element) => entry.getAttribute('aria-label') ?? entry.textContent ?? '';
const buttons = () => [...document.querySelectorAll('button')];
const button = (label: string) => buttons().findLast((entry) => name(entry) === label);
async function click(label: string) {
  const target = button(label);
  if (target === undefined) throw new Error(`No button ${label}: ${buttons().map(name).join()}`);
  await act(async () => target.click());
}
const secretField = () => document.querySelector<HTMLInputElement>('input[type="password"]');
const calls = (method: string) => call.mock.calls.filter(([sent]) => sent === method).length;
function expectNoSecret() {
  expect(document.body.innerHTML).not.toContain(SECRET);
  for (const input of document.querySelectorAll('input')) expect(input.value).not.toContain(SECRET);
  expect(
    JSON.stringify(printed, (_key, value) => (value instanceof Error ? value.stack : value)),
  ).not.toContain(SECRET);
}
const editTitle = t('modelProviders.editTitle', { name: 'Backup Go' });

beforeEach(() => {
  refuse.clear();
  call.mockClear();
});

it('offers keys and sign-in when the connection may carry secrets', async () => {
  await render();
  expect(button(t('modelProviders.add'))).toBeDefined();
  expect(button(editTitle)).toBeDefined();
  expect(buttons().some((entry) => name(entry).startsWith('登录'))).toBe(true);
  expect(host.textContent).not.toContain(t('modelProviders.secretsBlocked'));
});

it('hides keys and sign-in with a reason when it may not, and still removes', async () => {
  await render(true);
  expect(button(t('modelProviders.add'))).toBeUndefined();
  expect(button(editTitle)).toBeUndefined();
  expect(buttons().some((entry) => name(entry).startsWith('登录'))).toBe(false);
  expect(host.textContent).toContain(t('modelProviders.secretsBlocked'));
  expect(button(t('modelProviders.addAccount'))).toBeDefined();
  expect(button(t('modelProviders.removeTitle', { name: 'Backup Go' }))).toBeDefined();
});

it.each([
  [t('modelProviders.add'), 'modelProviderAdd'],
  [editTitle, 'modelProviderEdit'],
])('drops the key when the Host refuses it after the form opened: %s', async (open, method) => {
  refuse.add(method);
  await render();
  await click(open);
  await act(async () => typeInto(secretField()!, SECRET));
  await click(t('modelProviders.save'));
  expect(calls(method)).toBe(1);
  expect(document.body.textContent).toContain(REASON);
  expect(secretField()?.value).toBe('');
  expect(secretField()?.disabled).toBe(true);
  expect(button(t('modelProviders.save'))?.disabled).toBe(true);
  await act(async () =>
    document
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  );
  expect(calls(method)).toBe(1);
  expectNoSecret();
});

it.each([t('modelProviders.add'), editTitle])(
  'drops a typed key when the connection changes under the open form: %s',
  async (open) => {
    await render();
    await click(open);
    await act(async () => typeInto(secretField()!, SECRET));
    await render(true);
    expect(secretField()?.value ?? '').toBe('');
    expect(secretField()?.disabled ?? true).toBe(true);
    expect(document.body.textContent).toContain(t('modelProviders.secretsBlocked'));
    expectNoSecret();
    await render(false);
    expect(secretField()?.value ?? '').toBe('');
  },
);

it('drops a sign-in code the Host refuses, and the code form when the connection changes', async () => {
  refuse.add('engineAccountSubmitCode');
  await render();
  await click(t('engine.signInLabel', { engine: 'Claude Code · Work' }));
  const field = () =>
    document.querySelector<HTMLInputElement>(
      `input[aria-label="${t('modelProviders.authorizationCode')}"]`,
    );
  await act(async () => typeInto(field()!, SECRET));
  await click(t('modelProviders.submitCode'));
  expect(calls('engineAccountSubmitCode')).toBe(1);
  expect(document.body.textContent).toContain(REASON);
  expect(field()?.value).toBe('');
  expect(field()?.disabled).toBe(true);
  expectNoSecret();
  await render(true);
  expect(field()).toBeNull();
});
