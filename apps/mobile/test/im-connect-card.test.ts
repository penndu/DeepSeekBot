// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dialogs = vi.hoisted(() => ({
  menu: vi.fn(),
  confirm: vi.fn(async () => true),
}));

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({
  default: () => createElement('i', { 'data-glyph': '' }),
  Path: () => null,
  SvgXml: ({ xml }: { xml: string }) => createElement('i', { 'data-svg': xml }),
}));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('expo-router', () => ({ router: { push: () => undefined } }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../src/ui/primitives/app-dialog', async (load) => ({
  ...(await load<typeof import('../src/ui/primitives/app-dialog')>()),
  showActionMenu: dialogs.menu,
  confirmAppDialog: dialogs.confirm,
}));

import { approvalContent, type DecisionResult } from '@botharness/host-client/requests';
import type { WireImConnectAccount } from '@botharness/host-protocol/wire';
import { ApprovalCard } from '../src/ui/chat/approval-card';
import type { ImConnectAccounts, ImConnectPort } from '../src/ui/chat/im-connect-actions';
import { interfacePreferences } from '../src/ui/interface-preferences';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let container: HTMLElement | undefined;
const language = interfacePreferences.getSnapshot().language;
beforeEach(() => {
  act(() => interfacePreferences.setLanguage('en'));
  dialogs.menu.mockReset();
  dialogs.confirm.mockReset();
  dialogs.confirm.mockResolvedValue(true);
});
afterEach(() => {
  act(() => root?.unmount());
  act(() => interfacePreferences.setLanguage(language));
  container?.remove();
  root = undefined;
});

type Status = 'pending' | 'decided' | 'expired';

const listing = (choices: WireImConnectAccount[], reuseUnavailable = false): ImConnectAccounts => ({
  kind: 'accounts',
  platform: 'discord',
  choices,
  reuseUnavailable,
});

const account = (id: string, extra: Partial<WireImConnectAccount> = {}) =>
  ({ id, identity: id, name: `QA ${id}`, state: 'available', ...extra }) as WireImConnectAccount;

async function render({
  accounts = vi.fn(async () => listing([])),
  use = vi.fn(async (): Promise<DecisionResult> => 'accepted'),
  reconnect = vi.fn(async () => listing([])),
  status = 'pending' as Status,
}: {
  accounts?: ImConnectPort['accounts'];
  use?: ImConnectPort['use'];
  reconnect?: ImConnectPort['reconnect'];
  status?: Status;
} = {}) {
  const content = approvalContent({
    role: 'orchestrator',
    cwd: '/qa',
    toolName: 'im_connect',
    input: JSON.stringify({ platform: 'discord' }),
    allowAlways: true,
  });
  if (content === undefined) throw new Error('Missing fixture request');
  const decide = vi.fn(async (): Promise<DecisionResult> => 'accepted');
  const imConnect = { accounts, use, reconnect };
  const host = { status };
  const port = {
    load: vi.fn(async () => ({
      channelId: 'dm-qa',
      messageId: 'card',
      botSlug: 'qa',
      ...content,
      status: host.status,
      ...(host.status === 'decided' ? { outcome: 'allowed-once' as const } : {}),
    })),
    decide,
    imConnect,
  };
  const preset = { load: vi.fn(async () => ({ templates: [] })), choose: vi.fn() };
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      createElement(ApprovalCard, {
        port,
        content,
        asker: { name: 'QA Cards' },
        preset: preset as never,
      }),
    ),
  );
  return { view: container, decide, imConnect, preset, port, host };
}

const part = (view: HTMLElement, id: string) => view.querySelector(`[data-testid="${id}"]`);
const press = (view: HTMLElement, id: string) =>
  act(async () => {
    part(view, id)!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const menu = () => {
  const call = dialogs.menu.mock.calls.at(-1) as
    | [string, { text: string; onPress: () => unknown }[]]
    | undefined;
  if (call === undefined) throw new Error('No account menu');
  return { title: call[0], actions: call[1] };
};
const choose = (text: string) =>
  act(async () => {
    await menu()
      .actions.find((action) => action.text === text)!
      .onPress();
  });

describe('chat platform card on the phone', () => {
  it('offers connect and not now instead of the generic approval controls', async () => {
    const { view, preset } = await render();
    expect(part(view, 'approval-allow-once')).toBeNull();
    expect(part(view, 'approval-always-allow')).toBeNull();
    expect(part(view, 'approval-preset')).toBeNull();
    expect(preset.load).not.toHaveBeenCalled();
    expect(part(view, 'im-connect-start')?.textContent).toBe('Connect Discord');
    expect(part(view, 'approval-deny')?.textContent).toBe('Not now');
  });

  it('declines with not now', async () => {
    const { view, decide, imConnect } = await render();
    await press(view, 'approval-deny');
    expect(decide).toHaveBeenCalledExactlyOnceWith('rejected');
    expect(imConnect.use).not.toHaveBeenCalled();
  });

  it('ends with the words of the action, not a generic denial', async () => {
    const { view } = await render();
    await press(view, 'approval-deny');
    expect(part(view, 'approval-result')?.textContent).toBe('Discord · Not connected');
    act(() => interfacePreferences.setLanguage('zh'));
    expect(part(view, 'approval-result')?.textContent).toBe('Discord · 未接入');
  });

  it('ends as connected once an account is used', async () => {
    const { view } = await render({
      accounts: vi.fn(async () => listing([account('a', { state: 'bound-here' })])),
    });
    await press(view, 'im-connect-start');
    expect(part(view, 'approval-result')?.textContent).toBe('Discord · Connected');
  });

  it('ends the card when the Host no longer has the request pending', async () => {
    const accounts = vi.fn(async () => listing([]));
    const { view, host } = await render({ accounts });
    await press(view, 'im-connect-start');
    expect(part(view, 'im-connect-start')?.textContent).toBe('Check again');
    host.status = 'expired';
    accounts.mockRejectedValueOnce(new Error('A pending IM setup request is required'));
    await press(view, 'im-connect-start');
    expect(part(view, 'im-connect-start')).toBeNull();
    expect(part(view, 'approval-deny')).toBeNull();
    expect(view.textContent).not.toContain('Couldn’t read the accounts on this Host.');
    expect(part(view, 'approval-result')?.textContent).toBe('Discord · Expired');
  });

  it('ends the card when the Host refuses an account for a request that is gone', async () => {
    const { view, host } = await render({
      accounts: vi.fn(async () => listing([account('a', { state: 'bound-here' })])),
      use: vi.fn(async (): Promise<DecisionResult> => {
        host.status = 'expired';
        throw new Error('identity-stale');
      }),
    });
    await press(view, 'im-connect-start');
    expect(part(view, 'im-connect-start')).toBeNull();
    expect(part(view, 'approval-result')?.textContent).toBe('Discord · Expired');
  });

  it('uses the only account already bound to the Bot and settles the card', async () => {
    const use = vi.fn(async (): Promise<DecisionResult> => 'accepted');
    const { view, decide } = await render({
      accounts: vi.fn(async () => listing([account('a', { state: 'bound-here' })])),
      use,
    });
    await press(view, 'im-connect-start');
    expect(use).toHaveBeenCalledExactlyOnceWith('a', undefined);
    expect(decide).not.toHaveBeenCalled();
    expect(dialogs.menu).not.toHaveBeenCalled();
    expect(part(view, 'im-connect-start')).toBeNull();
    expect(part(view, 'approval-result')?.textContent).toContain('Discord');
  });

  it('picks an account from the native menu', async () => {
    const use = vi.fn(async (): Promise<DecisionResult> => 'accepted');
    const { view } = await render({
      accounts: vi.fn(async () =>
        listing([
          account('a'),
          account('b', { state: 'bound-elsewhere', botName: 'Tob' }),
          account('c', { state: 'disconnected', accountRef: 'ref-c' }),
        ]),
      ),
      use,
    });
    await press(view, 'im-connect-start');
    expect(menu().title).toBe('Choose a Discord account');
    expect(menu().actions.map((action) => action.text)).toEqual([
      'Use QA a',
      'Move QA b from Tob',
      'Reconnect QA c',
      'Add another account',
    ]);
    await choose('Use QA a');
    expect(use).toHaveBeenCalledExactlyOnceWith('a', undefined);
    expect(part(view, 'im-connect-start')).toBeNull();
  });

  it('confirms before moving an account from another Bot', async () => {
    const use = vi.fn(async (): Promise<DecisionResult> => 'accepted');
    const { view } = await render({
      accounts: vi.fn(async () =>
        listing([account('b', { state: 'bound-elsewhere', botName: 'Tob' })]),
      ),
      use,
    });
    await press(view, 'im-connect-start');
    dialogs.confirm.mockResolvedValueOnce(false);
    await choose('Move QA b from Tob');
    expect(use).not.toHaveBeenCalled();
    await choose('Move QA b from Tob');
    expect(dialogs.confirm).toHaveBeenLastCalledWith(
      'Move QA b?',
      'Tob will stop receiving messages from QA b.',
      'Move',
    );
    expect(use).toHaveBeenCalledExactlyOnceWith('b', true);
  });

  it('reconnects an account and reopens the picker with the fresh list', async () => {
    const reconnect = vi.fn(async () => listing([account('c')]));
    const { view } = await render({
      accounts: vi.fn(async () =>
        listing([account('c', { state: 'disconnected', accountRef: 'ref-c' })]),
      ),
      reconnect,
    });
    await press(view, 'im-connect-start');
    expect(menu().actions.map((action) => action.text)).toEqual(['Reconnect QA c']);
    await choose('Reconnect QA c');
    expect(reconnect).toHaveBeenCalledExactlyOnceWith('c');
    expect(menu().actions.map((action) => action.text)).toEqual([
      'Use QA c',
      'Add another account',
    ]);
  });

  it('guides to add an account when the Host has none', async () => {
    const accounts = vi.fn(async () => listing([]));
    const { view } = await render({ accounts });
    await press(view, 'im-connect-start');
    expect(dialogs.menu).not.toHaveBeenCalled();
    expect(part(view, 'im-connect-guide')?.textContent).toContain('Settings → IM Bots');
    expect(part(view, 'im-connect-start')?.textContent).toBe('Check again');
    await press(view, 'im-connect-start');
    expect(accounts).toHaveBeenCalledTimes(2);
    expect(view.textContent).toContain('No Discord account on this Host yet.');
  });

  it('shows a message when the Host refuses the account', async () => {
    const use = vi.fn(async (): Promise<DecisionResult> => {
      throw new Error('identity-stale');
    });
    const { view } = await render({
      accounts: vi.fn(async () => listing([account('a', { state: 'bound-here' })])),
      use,
    });
    await press(view, 'im-connect-start');
    expect(view.textContent).toContain('Couldn’t use this account. Check the connection again.');
    expect(part(view, 'im-connect-start')).not.toBeNull();
  });

  it('shows a message when the accounts cannot be read', async () => {
    const { view } = await render({
      accounts: vi.fn(async () => {
        throw new Error('offline');
      }),
    });
    await press(view, 'im-connect-start');
    expect(view.textContent).toContain('Couldn’t read the accounts on this Host.');
  });
});
