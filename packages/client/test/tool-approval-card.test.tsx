// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { zhTranslate } from '../src/client/locale.js';
import { ProviderAppSetup } from '../src/client/provider-app-setup.js';
import type { WireImConnectAccount } from '@botharness/host-protocol/wire';
import type { ChannelMessage } from '../src/client/store.js';
import { ToolApprovalCard } from '../src/client/tool-approval-card.js';
import { resourceEvents } from './resource-events-fixture.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).shellPrimitives(),
);

describe('Tool approval card with separate status and execution reads', () => {
  it('keeps approval actionable after an execution read fails and preserves capacity through a timeout', async () => {
    vi.useFakeTimers();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const container = document.createElement('div');
    const root = createRoot(container);
    const live = resourceEvents();
    const actions = {
      toolApprovalStatus: vi.fn(async () => 'pending' as const),
      toolApprovalExecutionState: vi
        .fn()
        .mockRejectedValueOnce(new Error('invalid execution snapshot'))
        .mockResolvedValueOnce('waiting-capacity')
        .mockRejectedValueOnce(new DOMException('Read timed out', 'TimeoutError'))
        .mockRejectedValueOnce(new Error('invalid execution snapshot')),
      decideToolApproval: vi.fn(),
    };
    const message: ChannelMessage = {
      id: 'approval',
      at: '2026-11-20T00:00:00Z',
      author: { kind: 'bot', slug: 'ada' },
      body: 'Approve bash',
      toolApprovalRequest: {
        role: 'assignment',
        sessionId: 'assignment',
        callId: 'call',
        toolName: 'bash',
        cwd: '/qa',
        input: '{}',
      },
    };
    const invalidate = () =>
      act(async () => {
        live.emit({ resource: 'tool-approval', channelId: 'dm-ada', messageId: message.id });
        await vi.advanceTimersByTimeAsync(25);
      });
    try {
      await act(async () => {
        root.render(createElement(ToolApprovalCard, { message, actions, t: zhTranslate }));
      });
      expect(actions.toolApprovalStatus).toHaveBeenCalledExactlyOnceWith('dm-ada', message.id);
      const allow = [...container.querySelectorAll('button')].find(
        (button) => button.textContent === '允许这次',
      );
      expect(allow?.disabled).toBe(false);

      await invalidate();
      expect(container.textContent).toContain('等待运行名额');
      await invalidate();
      expect(container.textContent).toContain('等待运行名额');
      expect(actions.toolApprovalStatus).toHaveBeenCalledTimes(3);

      await invalidate();
      expect(container.textContent).not.toContain('等待运行名额');
      expect(actions.toolApprovalStatus).toHaveBeenCalledTimes(4);
      expect(allow?.disabled).toBe(false);
    } finally {
      await act(async () => root.unmount());
      live.dispose();
      vi.useRealTimers();
    }
  });
});

it('names the person or conversation a block approval covers', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  const actions = {
    toolApprovalStatus: vi.fn(async () => 'pending' as const),
    toolApprovalExecutionState: vi.fn().mockResolvedValue(undefined),
    decideToolApproval: vi.fn(),
  };
  const card = (input: Record<string, unknown>): ChannelMessage => ({
    id: 'approval',
    at: '2026-11-20T00:00:00Z',
    author: { kind: 'bot', slug: 'ada' },
    body: 'Approve bridge_source_block',
    toolApprovalRequest: {
      role: 'orchestrator',
      sessionId: 'session',
      callId: 'call',
      toolName: 'bridge_source_block',
      cwd: '/qa',
      input: JSON.stringify(input),
    },
  });
  try {
    await act(async () =>
      root.render(
        createElement(ToolApprovalCard, {
          message: card({
            action: 'block',
            scope: 'conversation',
            source_event_id: 'event',
            target_name: '全体',
            app: 'Slack QA',
          }),
          actions,
          t: zhTranslate,
        }),
      ),
    );
    expect(container.textContent).toContain('屏蔽会话「全体」（Slack QA）');
    await act(async () =>
      root.render(
        createElement(ToolApprovalCard, {
          message: card({ action: 'unblock', block_id: 'id', target_name: 'QA B' }),
          actions,
          t: zhTranslate,
        }),
      ),
    );
    expect(container.textContent).toContain('取消屏蔽「QA B」');
  } finally {
    await act(async () => root.unmount());
  }
});

it('shows the content without decision buttons to someone who can see but not decide', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  const live = resourceEvents();
  const actions = {
    toolApprovalStatus: vi.fn(async () => 'pending' as const),
    toolApprovalExecutionState: vi.fn(async () => undefined),
    decideToolApproval: vi.fn(),
  };
  const message: ChannelMessage = {
    id: 'approval-view',
    at: '2026-11-20T00:00:00Z',
    author: { kind: 'bot', slug: 'ada' },
    body: 'Approve bash',
    approval: {
      masked: false,
      kind: 'tool-approval',
      state: 'pending',
      botSlug: 'ada',
      requestedAt: '2026-11-20T00:00:00Z',
      opaque: false,
      canDecide: false,
    },
    toolApprovalRequest: {
      role: 'assignment',
      sessionId: 'assignment',
      callId: 'call',
      toolName: 'bash',
      cwd: '/qa',
      input: '{"command":"ls"}',
    },
  };
  try {
    await act(async () => {
      root.render(createElement(ToolApprovalCard, { message, actions, t: zhTranslate }));
    });
    expect(container.textContent).toContain('ls');
    expect(container.querySelector('[data-approval-view-only]')?.textContent).toBe(
      '你可以查看，但不能在这里审批。',
    );
    expect(
      [...container.querySelectorAll('button')].some((button) => button.textContent === '允许这次'),
    ).toBe(false);
    expect(container.textContent).not.toContain('需要你确认');
  } finally {
    await act(async () => root.unmount());
    live.dispose();
  }
});

it.each(['bound-here', 'available', 'bound-elsewhere', 'disconnected', 'mixed'] as const)(
  'drives the Lark setup card with %s fixture accounts',
  async (state) => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const container = document.createElement('div');
    const root = createRoot(container);
    const live = resourceEvents();
    const providerCall = vi.fn();
    const account = { id: 'choice-id', identity: 'identity-id', name: 'Lark QA' };
    const choices: WireImConnectAccount[] = [
      state === 'bound-elsewhere'
        ? { ...account, state, botName: 'Previous Bot' }
        : state === 'disconnected' || state === 'mixed'
          ? { ...account, state: 'disconnected', accountRef: 'fixture' }
          : { ...account, state },
    ];
    if (state === 'mixed')
      choices.push({ ...account, id: 'other-choice', name: 'Another account', state: 'available' });
    const actions = {
      appSetup: new ProviderAppSetup({ call: providerCall }),
      toolApprovalStatus: vi.fn(async () => 'pending' as const),
      decideToolApproval: vi.fn(async () => undefined),
      messagingIdentity: vi.fn(),
      imConnectAccount: vi.fn(
        async (
          _channel: string,
          _message: string,
          selection?: { id: string; confirmMove?: true },
        ) =>
          selection
            ? { kind: 'accepted' as const }
            : { kind: 'accounts' as const, platform: 'feishu', choices, reuseUnavailable: false },
      ),
      reconnectImConnectAccount: vi.fn(async () => {
        throw new Error('fixture disconnected');
      }),
    };
    const message: ChannelMessage = {
      id: 'lark-setup',
      at: '2026-11-29T00:00:00Z',
      author: { kind: 'bot', slug: 'ada' },
      body: 'Connect Lark',
      toolApprovalRequest: {
        role: 'orchestrator',
        sessionId: 'session',
        callId: 'call',
        toolName: 'im_connect',
        cwd: '/qa',
        input: '{"platform":"feishu"}',
      },
    };
    const button = (label: string) =>
      [...container.querySelectorAll('button')].find((button) => button.textContent === label);
    const connect = () => button('连接 Lark/飞书');
    try {
      await act(async () => {
        root.render(
          createElement(ToolApprovalCard, { message, actions, hostScoped: true, t: zhTranslate }),
        );
      });
      expect(actions.decideToolApproval).not.toHaveBeenCalled();
      expect(connect()?.disabled).toBe(false);
      await act(async () => connect()?.click());
      if (state === 'available') {
        expect(container.textContent).toContain(
          '此 Bot 将通过此账号回复。解绑后，DSH 不会恢复回复。',
        );
        expect(button('连接新账号')).toBeDefined();
        await act(async () => button('使用 Lark QA')?.click());
      }
      if (state === 'bound-elsewhere') {
        await act(async () => button('换绑 Lark QA')?.click());
        expect(container.textContent).toContain('Previous Bot 将不再收到这个账号的消息');
        expect(actions.imConnectAccount).toHaveBeenCalledTimes(1);
        await act(async () => button('确认换绑')?.click());
      }
      if (state === 'mixed') {
        await act(async () => button('重连 Lark QA')?.click());
        expect(button('重新授权')).toBeDefined();
        expect(container.textContent).toContain('没能重连');
        actions.imConnectAccount.mockRejectedValueOnce(new Error('fixture account changed'));
        expect(button('使用 Another account')).toBeDefined();
        await act(async () => button('使用 Another account')?.click());
        expect(container.textContent).toContain('没能使用这个账号。重新检查连接后再试。');
        expect(container.textContent).not.toContain('没能重连');
        await act(async () => connect()?.click());
        expect(button('连接新账号')).toBeDefined();
        expect(button('重新授权')).toBeUndefined();
      } else if (state === 'disconnected') {
        expect(button('重新授权')).toBeUndefined();
        await act(async () => button('重连 Lark QA')?.click());
        expect(actions.reconnectImConnectAccount).toHaveBeenCalledOnce();
        expect(button('重新授权')).toBeDefined();
        expect(actions.imConnectAccount).toHaveBeenCalledTimes(1);
      } else {
        expect(actions.imConnectAccount).toHaveBeenLastCalledWith(
          'dm-ada',
          message.id,
          state === 'bound-elsewhere' ? { id: account.id, confirmMove: true } : { id: account.id },
        );
      }
      expect(actions.decideToolApproval).not.toHaveBeenCalled();
      expect(actions.messagingIdentity).not.toHaveBeenCalled();
      expect(providerCall).not.toHaveBeenCalled();
      expect(connect()).toBeUndefined();
    } finally {
      await act(async () => root.unmount());
      live.dispose();
    }
  },
);
