// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { zhTranslate } from '../src/client/locale.js';
import { ProviderAppSetup } from '../src/client/provider-app-setup.js';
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

it('finishes the pending Lark request when Connect is clicked after reopening an already bound setup', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  const live = resourceEvents();
  const providerCall = vi.fn();
  const actions = {
    appSetup: new ProviderAppSetup({ call: providerCall }),
    toolApprovalStatus: vi.fn(async () => 'pending' as const),
    decideToolApproval: vi.fn(async () => undefined),
    messagingIdentity: vi.fn(),
    messagingApps: vi.fn(async () => ({
      apps: [
        {
          providerId: 'dsh-im/feishu',
          ref: 'lark-qa',
          platform: 'feishu',
          name: 'Lark QA',
          fingerprint: 'a'.repeat(64),
          connected: true,
          boundBotSlug: 'ada',
        },
      ],
      setups: [
        {
          version: 1 as const,
          platform: 'feishu' as const,
          kind: 'credentials' as const,
          endpoint: 'dsh-im/app-setup' as const,
          providerId: 'dsh-im/feishu',
        },
      ],
    })),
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
  const connect = () =>
    [...container.querySelectorAll('button')].find(
      (button) => button.textContent === '连接 Lark/飞书',
    );
  try {
    await act(async () => {
      root.render(
        createElement(ToolApprovalCard, { message, actions, hostScoped: true, t: zhTranslate }),
      );
    });
    expect(actions.decideToolApproval).not.toHaveBeenCalled();
    expect(connect()?.disabled).toBe(false);
    await act(async () => connect()?.click());
    expect(actions.messagingApps).toHaveBeenCalledTimes(1);
    expect(actions.decideToolApproval).toHaveBeenCalledExactlyOnceWith(
      'dm-ada',
      message.id,
      'allowed-once',
    );
    expect(actions.messagingIdentity).not.toHaveBeenCalled();
    expect(providerCall).not.toHaveBeenCalled();
    expect(connect()).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    live.dispose();
  }
});
