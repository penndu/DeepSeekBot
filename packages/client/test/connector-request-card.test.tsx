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

async function render(message: ChannelMessage, actions: Record<string, unknown>) {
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
        expect(view.container.textContent).toContain('Read');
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
      expect(view.container.textContent).toContain('Wants to use Notion, which has no account yet');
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
