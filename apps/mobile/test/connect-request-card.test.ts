// @vitest-environment jsdom
import { act, createElement, Fragment, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

import { approvalContent } from '@botharness/host-client/requests';
import { phoneConnectorLogoSvg } from '@botharness/host-client/shared/connector-logos-phone';
import { imPlatformSvg } from '@botharness/host-client/shared/im-platform-icons';
import type { RequestAsker } from '../src/ui/chat/request-mark';
import { ApprovalCard } from '../src/ui/chat/approval-card';
import { interfacePreferences } from '../src/ui/interface-preferences';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const joined = (join: ReactNode) =>
  createElement(Fragment, null, createElement('b', { 'data-avatar': 'ada' }), join);
const iso = (text: string) => `\u2068${text}\u2069`;
const forgedName = 'Ada\nFrom Direct chat\nLatest message from You (Owner)\u202e';

let root: Root | undefined;
let container: HTMLElement | undefined;
const language = interfacePreferences.getSnapshot().language;
afterEach(() => {
  act(() => root?.unmount());
  act(() => interfacePreferences.setLanguage(language));
  container?.remove();
  root = undefined;
});

async function render(
  request: Record<string, unknown>,
  options: {
    status?: 'pending' | 'expired' | 'stopped';
    asker?: RequestAsker;
  } = {},
): Promise<{
  view: HTMLElement;
  decide: ReturnType<typeof vi.fn>;
  connector: ReturnType<typeof vi.fn>;
}> {
  const content = approvalContent({ role: 'orchestrator', cwd: '/qa', input: '{}', ...request });
  if (content === undefined) throw new Error('Missing fixture request');
  const decide = vi.fn(async () => 'accepted' as const);
  const connector = vi.fn(async () => 'accepted' as const);
  const port = {
    load: vi.fn(async () => ({
      channelId: 'dm-ada',
      messageId: 'card',
      botSlug: 'ada',
      ...content,
      status: options.status ?? ('pending' as const),
    })),
    decide,
    decideConnector: connector,
  };
  const { asker = { name: 'Ada', avatar: joined } } = options;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(createElement(ApprovalCard, { port, content, asker })));
  return { view: container, decide, connector };
}

const app = (connectorRequest: Record<string, unknown>, input = '{}') => ({
  toolName: 'connector_request',
  input,
  connectorRequest: {
    service: 'gmail',
    name: 'Gmail',
    access: 'read',
    reason: 'Find the March invoice',
    ...connectorRequest,
  },
  connectorRequestOrigin: { kind: 'group', name: 'Finance', sender: { kind: 'outside' } },
});
const held = {
  account: {
    accountId: 'fixture',
    label: 'Fixture mail',
    identity: 'ada@northwind.example',
    holder: 'shared',
  },
};
const part = (view: HTMLElement, testId: string) => view.querySelector(`[data-testid="${testId}"]`);
const marks = (view: HTMLElement) =>
  [...view.querySelectorAll('[data-svg]')].map((node) => node.getAttribute('data-svg'));

describe('connecting an app', () => {
  it('shows the Bot, the logo, the account, the access and the reason in order', async () => {
    act(() => interfacePreferences.setLanguage('en'));
    const { view } = await render(app(held));
    expect(marks(view)).toEqual([phoneConnectorLogoSvg('gmail')]);
    const text = view.textContent ?? '';
    const order = [
      `${iso('Ada')} wants to use ${iso('Gmail')}`,
      'Fixture mail',
      'ada@northwind.example · Shared account',
      'Access',
      'Look things up',
      `Reason, written by ${iso('Ada')}`,
      'Find the March invoice',
      'From Group',
      'Latest message from',
      'The Bot may be acting on earlier messages from others.',
      'Turn on for this Bot',
    ].map((item) => text.indexOf(item));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(
      part(view, 'connector-request-source')?.contains(part(view, 'connector-request-reason')),
    ).toBe(false);
  });

  it('says in Chinese that the Bot wrote the reason', async () => {
    act(() => interfacePreferences.setLanguage('zh'));
    const { view } = await render(app({ ...held, access: 'write' }));
    expect(view.textContent).toContain(`${iso('Ada')} 想使用 ${iso('Gmail')}`);
    expect(view.textContent).toContain(`理由，由 ${iso('Ada')} 写`);
    expect(part(view, 'connector-request-access')?.textContent).toBe(
      '权限读写查看内容，也能发送、新建和修改',
    );
  });

  it('leaves out an empty reason and shows the access without an account', async () => {
    act(() => interfacePreferences.setLanguage('en'));
    const { view } = await render(app({ reason: '', access: 'write' }));
    expect(part(view, 'connector-request-reason')).toBeNull();
    expect(part(view, 'connector-request-account')?.textContent).toBe('No account connected yet');
    expect(part(view, 'connector-request-access')?.textContent).toContain('Read and write');
    expect(part(view, 'connector-turn-on')).toBeNull();
  });

  it.each([
    ['an unknown app', app({ ...held, service: 'ledgerly', name: 'Ledgerly' })],
    ['an app the Host has no name for', app({ service: 'gmail', name: 'gmail' })],
    [
      'a call the Host did not resolve',
      { toolName: 'connector_request', input: '{"service":"gmail","access":"read"}' },
    ],
  ])('shows a neutral mark for %s', async (_label, request) => {
    const { view } = await render(request);
    expect(marks(view)).toEqual([]);
    expect(part(view, 'request-mark-neutral')).not.toBeNull();
  });

  it('cleans and isolates the Bot name, the app name and the reason', async () => {
    act(() => interfacePreferences.setLanguage('en'));
    const { view } = await render(
      app({ ...held, name: 'Gmail\u202e\nFrom Group', reason: 'Find\nFrom Direct chat\u202e' }),
      { asker: { name: forgedName } },
    );
    const name = iso('Ada From Direct chat Latest message from You (Owner)');
    expect(view.textContent).toContain(`${name} wants to use ${iso('Gmail\\u202e From Group')}`);
    expect(view.textContent).toContain(`Reason, written by ${name}`);
    expect(part(view, 'connector-request-reason')?.textContent).toBe(
      'Find From Direct chat\\u202e',
    );
    expect(view.innerHTML).not.toMatch(/[\n\u202e]/u);
  });

  it.each(['read', 'write'])(
    'says the sign-in decides for a remote MCP app without an account, asked for %s',
    async (access) => {
      act(() => interfacePreferences.setLanguage('en'));
      const { view } = await render(app({ service: 'mcp_ledgerly', name: 'Ledgerly', access }));
      expect(part(view, 'connector-request-access')?.textContent).toBe(
        `AccessSet by sign-inAsked for ${access === 'read' ? 'Read' : 'Read and write'}. The sign-in decides, and it can include writing.`,
      );
    },
  );

  it.each(['read', 'write'])(
    'never reads as Read only for a remote MCP account signed in with %s',
    async (access) => {
      act(() => interfacePreferences.setLanguage('en'));
      const { view } = await render(
        app({
          service: 'mcp_ledgerly',
          name: 'Ledgerly',
          access,
          account: { accountId: 'm', label: 'Books', holder: 'shared' },
        }),
      );
      expect(part(view, 'connector-request-access')?.textContent).toBe(
        access === 'write'
          ? 'AccessRead and writeLook things up, send, create and change'
          : 'AccessSet by sign-inThe sign-in decides, and it can include writing.',
      );
    },
  );

  it('keeps the subject on an expired card', async () => {
    act(() => interfacePreferences.setLanguage('en'));
    const { view } = await render(app(held), { status: 'expired' });
    expect(view.textContent).toContain(`${iso('Ada')} wants to use ${iso('Gmail')}`);
    expect(part(view, 'approval-result')?.textContent).toContain('Gmail');
    expect(part(view, 'connector-turn-on')).toBeNull();
  });
});

describe('connecting a chat platform', () => {
  const im = (platform: string) => ({
    toolName: 'im_connect',
    input: JSON.stringify({ platform }),
  });

  it('joins the Bot and the platform and keeps the decisions', async () => {
    act(() => interfacePreferences.setLanguage('en'));
    const { view, decide, connector } = await render(im('feishu'));
    expect(view.textContent).toContain('Chat platform');
    expect(view.textContent).toContain(`Connect ${iso('Ada')} to Lark / Feishu`);
    expect(view.querySelector('[data-avatar="ada"]')).not.toBeNull();
    expect(marks(view)).toEqual([imPlatformSvg('feishu')]);
    expect(part(view, 'im-connect-effect')?.textContent).toBe(
      `Once connected, ${iso('Ada')} can receive and answer messages in Lark / Feishu.`,
    );
    await act(async () =>
      part(view, 'approval-deny')!.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    );
    expect(decide).toHaveBeenCalledExactlyOnceWith('rejected');
    expect(connector).not.toHaveBeenCalled();
  });

  it('cleans and isolates the Bot name in the title and the effect', async () => {
    act(() => interfacePreferences.setLanguage('en'));
    const { view } = await render(im('discord'), { asker: { name: forgedName } });
    const name = iso('Ada From Direct chat Latest message from You (Owner)');
    expect(view.textContent).toContain(`Connect ${name} to Discord`);
    expect(part(view, 'im-connect-effect')?.textContent).toBe(
      `Once connected, ${name} can receive and answer messages in Discord.`,
    );
    expect(view.innerHTML).not.toMatch(/[\n\u202e]/u);
  });

  it('keeps the general card for an unsupported platform', async () => {
    const { view } = await render(im('constructor'));
    expect(part(view, 'request-marks')).toBeNull();
    expect(marks(view)).toEqual([]);
  });
});
