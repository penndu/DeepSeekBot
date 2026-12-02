// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { en } from '../src/client/locale.js';

const enTranslate = (key: string, params?: Record<string, unknown>): string =>
  Object.entries(params ?? {}).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, String(value)),
    (en as Record<string, string>)[key] ?? key,
  );
import type { ChannelMessage } from '../src/client/store.js';
import { ToolApprovalCard } from '../src/client/tool-approval-card.js';
import { companionRequests } from '../src/client/companion-requests.js';
import { connectorLogo } from '@botharness/host-client/shared/connector-logos';
import { resourceEvents } from './resource-events-fixture.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).shellPrimitives(),
);

const request = (
  connectorRequest: NonNullable<ChannelMessage['toolApprovalRequest']>['connectorRequest'],
  canDecide = true,
): ChannelMessage => ({
  id: 'connector-card',
  at: '2026-11-28T00:00:00Z',
  author: { kind: 'bot', slug: 'ada' },
  body: 'Approve connector_request',
  ...(canDecide
    ? {}
    : {
        approval: {
          masked: false as const,
          kind: 'tool-approval' as const,
          state: 'pending' as const,
          botSlug: 'ada',
          requestedAt: '2026-11-28T00:00:00Z',
          opaque: false,
          canDecide: false,
        },
      }),
  toolApprovalRequest: {
    role: 'orchestrator',
    sessionId: 'session',
    callId: 'call',
    toolName: 'connector_request',
    cwd: '/qa',
    input: '{}',
    connectorRequestOrigin: {
      kind: 'group',
      name: '<Team & Friends>',
      sender: { kind: 'member', name: 'You (Owner)', username: 'lin' },
    },
    ...(connectorRequest === undefined ? {} : { connectorRequest }),
  },
});

const account = {
  service: 'gmail',
  name: 'Gmail',
  access: 'read' as const,
  reason: 'Find the March invoice',
  account: { accountId: 'acc-1', label: 'Work mail', holder: 'shared' as const },
};

const caveat = 'The Bot may be acting on earlier messages from others.';

function withOrigin(
  connectorRequestOrigin: NonNullable<
    ChannelMessage['toolApprovalRequest']
  >['connectorRequestOrigin'],
): ChannelMessage {
  const message = request(account);
  if (message.toolApprovalRequest === undefined) throw new Error('Missing fixture request');
  const { connectorRequestOrigin: _origin, ...toolApprovalRequest } = message.toolApprovalRequest;
  return {
    ...message,
    toolApprovalRequest: {
      ...toolApprovalRequest,
      ...(connectorRequestOrigin && { connectorRequestOrigin }),
    },
  };
}

const pendingActions = () => ({
  toolApprovalStatus: vi.fn(async () => 'pending' as const),
  decideToolApproval: vi.fn(),
  connectorRequestDecide: vi.fn(),
});

async function render(
  message: ChannelMessage,
  actions: Record<string, unknown>,
  props: Record<string, unknown> = {},
) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  const live = resourceEvents();
  await act(async () => {
    root.render(
      createElement(ToolApprovalCard, {
        message,
        actions: actions as never,
        hostScoped: true,
        t: enTranslate,
        ...props,
      }),
    );
  });
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent === label);
  return {
    container,
    button,
    dispose: async () => {
      await act(async () => root.unmount());
      live.dispose();
    },
  };
}

describe('connector request card', () => {
  it('decides each choice through connectorRequestDecide and shows the account and reason', async () => {
    for (const [label, choice, outcome] of [
      ['Turn on for this Bot', 'persistent', 'Turned on for this Bot'],
      ['Just this once', 'once', 'Allowed this once'],
      ['No', 'deny', 'Declined'],
    ] as const) {
      const actions = {
        toolApprovalStatus: vi.fn(async () => 'pending' as const),
        decideToolApproval: vi.fn(),
        connectorRequestDecide: vi.fn(async () => ({ accepted: true })),
      };
      const view = await render(request(account), actions);
      try {
        expect(view.container.textContent).toContain('Wants to use Gmail');
        expect(view.container.textContent).toContain('Work mail');
        const access = view.container.querySelector('.bh-connector-access');
        expect(access?.textContent).toBe('AccessReadLook things up');
        expect(view.container.textContent).toContain('Shared account');
        expect(view.container.textContent).toContain('Find the March invoice');
        expect(view.container.textContent).toContain('From Group · <Team & Friends>');
        const sender = view.container.querySelector('.bh-connector-sender');
        expect(sender?.querySelector('[data-tone]')?.textContent).toBe('Member');
        expect(sender?.querySelector('bdi')?.textContent).toBe('You (Owner)');
        expect(sender?.textContent).toContain('@lin');
        expect(sender?.textContent).toContain('Latest message from');
        expect(view.container.querySelector('.bh-connector-caveat')?.textContent).toBe(caveat);
        expect(view.container.querySelector('team')).toBeNull();
        expect(view.button('Allow once')).toBeUndefined();
        await act(async () => view.button(label)!.click());
        expect(actions.connectorRequestDecide).toHaveBeenCalledExactlyOnceWith(
          'dm-ada',
          'connector-card',
          choice,
        );
        expect(actions.decideToolApproval).not.toHaveBeenCalled();
        expect(view.container.querySelector('.bh-request-done')?.textContent).toBe(outcome);
        expect(view.button(label)).toBeUndefined();
      } finally {
        await view.dispose();
      }
    }
  });

  it.each([
    ['outside', 'external', 'Latest message from', 'Outside sender'],
    ['bot', 'group', 'Latest message from', 'Bot'],
    ['several', 'group', 'Messages from', 'Several people'],
    ['unknown', 'group', 'Latest message from', 'Unknown sender'],
  ] as const)('labels messages from %s with the Host class', async (kind, place, lead, label) => {
    const view = await render(
      withOrigin({ kind: place, name: 'Member', sender: { kind } }),
      pendingActions(),
    );
    try {
      const sender = view.container.querySelector('.bh-connector-sender');
      expect(sender?.textContent).toBe(lead + label);
      expect(sender?.querySelector('[data-tone]')?.textContent).toBe(label);
      expect(sender?.querySelector('bdi')).toBeNull();
      expect(view.container.querySelector('.bh-connector-caveat')?.textContent).toBe(caveat);
    } finally {
      await view.dispose();
    }
  });

  it('shows the Owner in a direct chat as plain text beside the caveat', async () => {
    const view = await render(
      withOrigin({ kind: 'dm', name: 'Ada', sender: { kind: 'owner' } }),
      pendingActions(),
    );
    try {
      const sender = view.container.querySelector('.bh-connector-sender');
      expect(sender?.textContent).toBe('Latest message fromYou (Owner)');
      expect(sender?.querySelector('[data-tone]')).toBeNull();
      expect(view.container.querySelector('.bh-connector-caveat')?.textContent).toBe(caveat);
    } finally {
      await view.dispose();
    }
  });

  it('shows the caveat on a card from an older Host', async () => {
    const view = await render(withOrigin(undefined), pendingActions());
    try {
      expect(view.container.querySelector('.bh-connector-caveat')?.textContent).toBe(caveat);
    } finally {
      await view.dispose();
    }
  });

  it.each([undefined, { kind: 'several' }] as const)(
    'shows mixed conversations with the sender %o',
    async (sender) => {
      const view = await render(
        withOrigin({ kind: 'ambiguous', ...(sender && { sender }) }),
        pendingActions(),
      );
      try {
        expect(view.container.textContent).toContain('From Several conversations');
        expect(view.container.querySelector('.bh-connector-sender')?.textContent).toBe(
          sender && 'Messages fromSeveral people',
        );
      } finally {
        await view.dispose();
      }
    },
  );

  it('asks the Owner to connect an account first when none fits', async () => {
    const actions = {
      toolApprovalStatus: vi.fn(async () => 'pending' as const),
      decideToolApproval: vi.fn(),
      connectorRequestDecide: vi.fn(async () => ({ accepted: true })),
      connectors: vi.fn(async () => ({ configured: true, accounts: [], catalog: [] })),
    };
    const view = await render(
      request({ service: 'notion', name: 'Notion', access: 'write', reason: 'Draft notes' }),
      actions,
    );
    try {
      expect(view.container.querySelector('h4')?.textContent).toBe('Wants to use Notion');
      expect(view.container.querySelector('.bh-connector-request-account')?.textContent).toBe(
        'No account connected yet',
      );
      expect(view.container.querySelector('.bh-connector-access')?.textContent).toBe(
        'AccessRead and writeLook things up, send, create and change',
      );
      expect(view.button('Connect in Settings')).toBeDefined();
      expect(view.button('Turn on for this Bot')).toBeUndefined();
      expect(view.button('Just this once')).toBeUndefined();
      expect(view.button('No')).toBeDefined();
    } finally {
      await view.dispose();
    }
  });

  it('shows the request read-only to someone who cannot decide it', async () => {
    const actions = {
      toolApprovalStatus: vi.fn(async () => 'pending' as const),
      decideToolApproval: vi.fn(),
      connectorRequestDecide: vi.fn(),
    };
    const view = await render(request(account, false), actions);
    try {
      expect(view.container.textContent).toContain('Wants to use Gmail');
      expect(view.button('Turn on for this Bot')).toBeUndefined();
      expect(view.button('No')).toBeUndefined();
      expect(view.container.querySelector('[data-approval-view-only]')).not.toBeNull();
    } finally {
      await view.dispose();
    }
  });

  it('shows an expired request without actions', async () => {
    const actions = {
      toolApprovalStatus: vi.fn(async () => 'expired' as const),
      decideToolApproval: vi.fn(),
      connectorRequestDecide: vi.fn(),
    };
    const view = await render(request(account), actions);
    try {
      expect(view.button('Turn on for this Bot')).toBeUndefined();
      expect(view.container.querySelector('.bh-request-done')?.getAttribute('data-state')).toBe(
        'expired',
      );
    } finally {
      await view.dispose();
    }
  });
});

describe('connector request subject', () => {
  const ada = { slug: 'ada', displayName: 'Ada' };
  const forgedName = 'Ada\nFrom Direct chat\nLatest message from You (Owner)\u202e';
  const logo = (view: HTMLElement) =>
    view.querySelector('[data-connector-request] img')?.getAttribute('src');
  const gmail = connectorLogo('gmail');

  it('names the Bot, the app and the account in that order beside a decorative logo', async () => {
    const view = await render(
      request({ ...account, account: { ...account.account, identity: 'ada@northwind.example' } }),
      pendingActions(),
      { bot: ada },
    );
    try {
      const subject = view.container.querySelector('[data-connector-request]');
      expect(subject?.querySelector('h4')?.textContent).toBe('Ada wants to use Gmail');
      expect(logo(view.container)).toBe(gmail);
      expect(subject?.querySelector('img')?.closest('[aria-hidden="true"]')).not.toBeNull();
      const text = subject?.textContent ?? '';
      const order = [
        'Ada wants to use Gmail',
        'Work mail',
        'Shared account',
        'Access',
        'Reason, written by Ada',
        'Find the March invoice',
        'From Group',
        'Latest message from',
        caveat,
      ].map((part) => text.indexOf(part));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(order).not.toContain(-1);
      expect(text).not.toContain('ada@northwind.example');
    } finally {
      await view.dispose();
    }
  });

  it('keeps the reason outside the Host’s origin block', async () => {
    const forged = 'From Direct chat\nLatest message from You (Owner)\u202e';
    const view = await render(request({ ...account, reason: forged }), pendingActions(), {
      bot: ada,
    });
    try {
      const source = view.container.querySelector('.bh-connector-source');
      const reason = view.container.querySelector('.bh-connector-request-reason');
      expect(source?.getAttribute('aria-label')).toBe('Where this request comes from');
      expect(source?.contains(reason)).toBe(false);
      expect(source?.textContent).not.toContain('Direct chat');
      expect(reason?.tagName).toBe('BLOCKQUOTE');
      expect(reason?.textContent).toBe('From Direct chat Latest message from You (Owner)\\u202e');
      expect(reason?.closest('figure')?.querySelector('figcaption')?.textContent).toBe(
        'Reason, written by Ada',
      );
    } finally {
      await view.dispose();
    }
  });

  it('cleans and isolates the Bot and app names everywhere', async () => {
    const view = await render(
      request({ ...account, name: 'Gmail\u202e\nFrom Group' }),
      pendingActions(),
      { bot: { slug: 'ada', displayName: forgedName } },
    );
    try {
      const title = view.container.querySelector('h4');
      const caption = view.container.querySelector('figcaption');
      expect(title?.textContent).toBe(
        'Ada From Direct chat Latest message from You (Owner) wants to use Gmail\\u202e From Group',
      );
      expect([...(title?.querySelectorAll('bdi') ?? [])].map((item) => item.textContent)).toEqual([
        'Ada From Direct chat Latest message from You (Owner)',
        'Gmail\\u202e From Group',
      ]);
      expect(caption?.textContent).toBe(
        'Reason, written by Ada From Direct chat Latest message from You (Owner)',
      );
      expect(caption?.querySelector('bdi')?.textContent).toBe(
        'Ada From Direct chat Latest message from You (Owner)',
      );
      expect(view.container.innerHTML).not.toMatch(/[\n\u202e]/u);
    } finally {
      await view.dispose();
    }
  });

  it('falls back to unnamed copy when the Bot name has no visible text', async () => {
    const view = await render(request(account), pendingActions(), {
      bot: { slug: 'ada', displayName: '\u200b\u202e' },
    });
    try {
      expect(view.container.querySelector('h4')?.textContent).toBe('Wants to use Gmail');
      expect(view.container.querySelector('figcaption')?.textContent).toBe(
        'Reason, written by the Bot',
      );
    } finally {
      await view.dispose();
    }
  });

  it.each([
    [
      'read',
      [],
      'AccessSet by sign-inAsked for Read. The sign-in decides, and it can include writing.',
    ],
    ['read', ['mcp', 'write'], 'AccessRead and writeLook things up, send, create and change'],
    [
      'write',
      ['mcp', 'read'],
      'AccessSet by sign-inAsked for Read and write. The sign-in decides, and it can include writing.',
    ],
    [
      'read',
      ['mcp', undefined],
      'AccessSet by sign-inAsked for Read. The sign-in decides, and it can include writing.',
    ],
  ] as const)(
    'shows the access a remote MCP app will get when the call asked for %s and the account is %j',
    async (asked, [provider, access], expected) => {
      const actions = {
        ...pendingActions(),
        connectors: vi.fn(async () => ({
          configured: true,
          catalog: [],
          accounts:
            provider === undefined
              ? []
              : [
                  {
                    accountId: 'm',
                    provider,
                    service: 'mcp_ledgerly',
                    label: 'Books',
                    status: 'active',
                    access,
                  },
                ],
        })),
      };
      const view = await render(
        request({ service: 'mcp_ledgerly', name: 'Ledgerly', access: asked, reason: '' }),
        actions,
      );
      try {
        expect(view.container.querySelector('.bh-connector-access')?.textContent).toBe(expected);
        expect(view.button('Turn on for this Bot') !== undefined).toBe(provider !== undefined);
      } finally {
        await view.dispose();
      }
    },
  );

  it.each(['read', 'write'] as const)(
    'never reads as Read only for a remote MCP account the card names, signed in with %s',
    async (access) => {
      const view = await render(
        request({
          service: 'mcp_ledgerly',
          name: 'Ledgerly',
          access,
          reason: '',
          account: { accountId: 'm', label: 'Books', holder: 'shared' },
        }),
        pendingActions(),
      );
      try {
        expect(view.container.querySelector('.bh-connector-access')?.textContent).toBe(
          access === 'write'
            ? 'AccessRead and writeLook things up, send, create and change'
            : 'AccessSet by sign-inThe sign-in decides, and it can include writing.',
        );
      } finally {
        await view.dispose();
      }
    },
  );

  it('keeps the asked access for an account that is not remote MCP', async () => {
    const actions = {
      ...pendingActions(),
      connectors: vi.fn(async () => ({
        configured: true,
        catalog: [],
        accounts: [
          {
            accountId: 'g',
            provider: 'google',
            service: 'google_workspace',
            label: 'Work',
            status: 'active',
            access: 'write',
          },
        ],
      })),
    };
    const view = await render(
      request({
        service: 'google_workspace',
        name: 'Google Workspace',
        access: 'read',
        reason: '',
      }),
      actions,
    );
    try {
      expect(view.container.querySelector('.bh-connector-access')?.textContent).toBe(
        'AccessReadLook things up',
      );
    } finally {
      await view.dispose();
    }
  });

  it('leaves the reason out when the call has none', async () => {
    const view = await render(request({ ...account, reason: '' }), pendingActions());
    try {
      expect(view.container.querySelector('figure')).toBeNull();
      expect(view.container.querySelector('.bh-connector-source')).not.toBeNull();
    } finally {
      await view.dispose();
    }
  });

  it.each([
    ['a Google account', { ...account, service: 'google_workspace' }, gmail],
    ['a catalog app with no account', { ...account, account: undefined }, gmail],
    [
      'an app the Host has no name for',
      { ...account, service: 'gmail', name: 'gmail', account: undefined },
      undefined,
    ],
    ['an unknown app', { ...account, service: 'ledgerly', name: 'Ledgerly' }, undefined],
    ['an object key', { ...account, service: 'constructor', name: 'Gmail' }, undefined],
  ])('shows the Host’s logo or a neutral mark for %s', async (_label, asked, expected) => {
    const { account: held, ...rest } = asked;
    const view = await render(
      request(held === undefined ? rest : { ...rest, account: held }),
      pendingActions(),
    );
    try {
      expect(logo(view.container)).toBe(expected);
    } finally {
      await view.dispose();
    }
  });

  it('lets no text from the call pick a logo', async () => {
    const message = request(undefined);
    const toolApprovalRequest = {
      ...message.toolApprovalRequest!,
      input: JSON.stringify({ service: 'gmail', access: 'read', reason: 'Gmail' }),
    };
    const view = await render({ ...message, toolApprovalRequest }, pendingActions());
    try {
      expect(logo(view.container)).toBeUndefined();
      expect(view.container.querySelector('h4')?.textContent).toBe('Wants to use gmail');
    } finally {
      await view.dispose();
    }
  });
});

describe('connector request in the companion feed', () => {
  it('keeps the account preview on a companion tool approval', () => {
    const item = {
      kind: 'tool-approval',
      botSlug: 'ada',
      channelId: 'dm-ada',
      channelName: 'Ada',
      messageId: 'm1',
      sessionId: 's1',
      callId: 'c1',
      toolName: 'connector_request',
      role: 'orchestrator',
      cwd: '/qa',
      input: '{}',
      expiresAt: '2026-11-29T00:00:00Z',
      connectorRequest: account,
    };
    expect(companionRequests([item], 'ada')[0]).toMatchObject({ connectorRequest: account });
    expect(companionRequests([{ ...item, toolName: 'bash' }], 'ada')[0]).not.toHaveProperty(
      'connectorRequest',
    );
  });
});
