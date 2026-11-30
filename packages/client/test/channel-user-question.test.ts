// @vitest-environment jsdom
import { resourceEvents } from './resource-events-fixture.js';
import { type Root } from 'react-dom/client';
import { type ChannelMessage } from '../src/client/store.js';
import { MessageHostContext, type MessageHost } from '../src/client/message-host.js';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),

  MarkdownText: () => null,
  StateDot: () => null,
}));

import type { BridgeActions } from '../src/client/actions.js';
import { BridgeCallError, loadChannels, loadTimelinePage } from '../src/client/bridge.js';
import { bridgeCall, setup } from './bridge-helpers.js';
import { ChannelMessageBody, MessageDeveloperMode } from '../src/client/channel-message-body.js';
import { zhTranslate } from '../src/client/locale.js';
import { store } from '../src/client/store.js';

const channel = {
  id: 'dm-ada',
  type: 'dm' as const,
  name: 'Ada',
  members: ['ada'],
  botSlug: 'ada',
  createdAt: '2026-09-25T00:00:00.000Z',
  updatedAt: '2026-09-25T00:00:00.000Z',
};

function channelWithMessages(...entries: unknown[]) {
  return bridgeCall({
    channels: () => ({ channels: [{ ...channel, latestMessage: entries.at(-1) }] }),
    channelTimeline: () => ({
      revision: entries.length,
      page: { entries, olderCursor: null, newerCursor: null, hasOlder: false, hasNewer: false },
    }),
  });
}

const message: ChannelMessage = {
  id: 'question-1',
  at: '2026-09-25T00:00:00.000Z',
  author: { kind: 'bot', slug: 'ada' },
  body: 'Which branch?',
  userQuestionRequest: {
    sessionId: 'orchestrator-1',
    questions: [
      {
        id: 'memory-branch',
        question: 'Which Memory branch should I switch to?',
        options: [{ label: 'main' }, { label: 'history-qa' }],
      },
    ],
  },
};

let container: HTMLDivElement;
let root: Root;
let previous: ReturnType<typeof store.getSnapshot>['conversation'];

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  previous = store.getSnapshot().conversation;
  store.setConversation({ status: 'ready', channel, messages: [message], revision: 1 });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  store.setConversation(previous);
});

function render(
  actions: BridgeActions,
  resolution?: 'answered' | 'cancelled',
  card: ChannelMessage = message,
  developerMode = false,
) {
  root.render(
    createElement(
      MessageDeveloperMode.Provider,
      { value: developerMode },
      createElement(ChannelMessageBody, {
        message: card,
        actions,
        t: zhTranslate,
        userQuestionResolution: resolution,
      }),
    ),
  );
}

function button(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((entry) =>
    entry.textContent?.includes(text),
  );
}

describe('private input card', () => {
  const card = {
    id: 'private-request',
    at: message.at,
    author: message.author,
    body: 'Authenticate the controlled service',
    privateInputRequest: {
      sessionId: 'orchestrator-1',
      account: 'controlled',
      purpose: 'Authenticate the controlled service',
      fields: [
        { id: 'key', label: 'API key', required: true },
        { id: 'secret', label: 'API secret', required: true },
      ],
    },
  } satisfies ChannelMessage;

  it('loads and renders the private input card projected by the Host', async () => {
    const projected = {
      ...card,
      privateInputRequest: {
        ...card.privateInputRequest,
        expiresAt: '2026-09-25T00:15:00.000Z',
        opaque: false,
      },
      approval: {
        kind: 'private-input',
        masked: false,
        opaque: false,
        botSlug: 'ada',
        state: 'pending',
        requestedAt: card.at,
      },
    };
    const call = channelWithMessages(projected);
    const { actions } = setup({ privateInputStatus: () => ({ status: 'pending' }) });

    const channels = await loadChannels(call);
    expect(channels).toHaveLength(1);
    expect(channels[0]?.latestMessage?.privateInputRequest).toMatchObject({ opaque: false });
    const { page } = await loadTimelinePage(call, channel.id);
    expect(page.entries).toEqual([channels[0]?.latestMessage]);
    await act(async () => render(actions, undefined, page.entries[0]));
    expect(container.textContent).toContain('controlled');
    expect(container.querySelectorAll('input[type="password"]')).toHaveLength(2);
  });

  it('shows an unavailable message in place of a malformed private input card and logs it once', async () => {
    const malformed = {
      ...card,
      id: 'malformed-private-request',
      channelRevision: 2,
      privateInputRequest: { ...card.privateInputRequest, fields: [] },
    };
    const call = channelWithMessages(message, malformed);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const channels = await loadChannels(call);
      expect(channels.map((entry) => entry.id)).toEqual([channel.id]);
      const { page } = await loadTimelinePage(call, channel.id);
      expect(page.entries[0]).toEqual(message);
      const unavailable = page.entries[1];
      expect(unavailable).toMatchObject({ id: malformed.id, channelRevision: 2 });
      expect(channels[0]?.latestMessage).toEqual(unavailable);
      const { actions } = setup();
      await act(async () => render(actions, undefined, unavailable));
      expect(container.textContent).toContain('消息不可用');
      expect(container.textContent).not.toContain(malformed.body);
      expect(container.querySelector('input')).toBeNull();
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        'botharness: showing an unreadable Channel message as unavailable',
        { messageId: malformed.id },
      );
    } finally {
      warn.mockRestore();
    }
  });

  it.each([false, true])(
    'uses the owning client encryption capability for private input (encrypted=%s)',
    async (encrypted) => {
      const actions = {
        privateInputStatus: vi.fn().mockResolvedValue('pending'),
        privateInputSubmit: vi.fn(),
        privateInputCancel: vi.fn().mockResolvedValue(undefined),
      } as unknown as BridgeActions;
      const remote = {
        current: () => true,
        client: {
          secretInputAllowed: () => encrypted,
          resource: () => ({
            uri: 'https://qa.deepseekbot.dev/botharness-device',
            headers: {},
          }),
        } as unknown as MessageHost['client'],
      } satisfies MessageHost;
      await act(async () =>
        root.render(
          createElement(
            MessageHostContext.Provider,
            { value: remote },
            createElement(ChannelMessageBody, { message: card, actions, t: zhTranslate }),
          ),
        ),
      );
      if (encrypted) {
        expect(container.textContent).not.toContain('Connect 尚未端到端加密');
        expect(container.querySelectorAll('input')).toHaveLength(2);
        expect(button('提交')?.disabled).toBe(false);
      } else {
        expect(container.textContent).toContain('Connect 尚未端到端加密');
        expect(container.querySelector('input')).toBeNull();
        expect(button('提交')?.disabled).toBe(true);
      }
      await act(async () => button('取消')?.click());
      expect(actions.privateInputCancel).toHaveBeenCalledOnce();
      expect(actions.privateInputSubmit).not.toHaveBeenCalled();
    },
  );

  it('offers replacement and revocation without restoring inputs and ignores a stale configured read after revocation', async () => {
    vi.useFakeTimers();
    const live = resourceEvents();
    try {
      let stale!: (value: { status: 'configured'; references: Record<string, string> }) => void;
      const actions = {
        privateInputStatus: vi.fn().mockResolvedValue('configured'),
        privateAccountStatus: vi
          .fn()
          .mockResolvedValueOnce({ status: 'configured', references: {} })
          .mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                stale = resolve;
              }),
          )
          .mockResolvedValue({ status: 'revoked', references: {} }),
        privateInputReplace: vi.fn().mockResolvedValue(undefined),
        privateAccountRevoke: vi
          .fn()
          .mockResolvedValue({ accepted: true, stopped: 1, completed: 0, uncertain: 0 }),
      } as unknown as BridgeActions;
      await act(async () => render(actions, undefined, card));
      expect(container.querySelector('input')).toBeNull();
      expect(button('替换')?.textContent).toBe('替换');
      await act(async () => {
        live.emit('private-inputs');
        await vi.advanceTimersByTimeAsync(25);
      });
      await act(async () => button('撤销')?.click());
      await act(async () => stale({ status: 'configured', references: {} }));
      expect(button('替换')).toBeUndefined();
      expect(container.textContent).toContain('本地访问已撤销');
      expect(container.textContent).toContain('已停止 1');
    } finally {
      live.dispose();
      vi.useRealTimers();
    }
  });

  it('converges a duplicate-tab revocation refusal to the canonical terminal state', async () => {
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValue('configured'),
      privateAccountStatus: vi
        .fn()
        .mockResolvedValueOnce({ status: 'configured', references: {} })
        .mockResolvedValue({ status: 'revoked', references: {} }),
      privateAccountRevoke: vi.fn().mockRejectedValue(new Error('already changed')),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    await act(async () => button('撤销')?.click());
    expect(container.textContent).toContain('本地访问已撤销');
    expect(container.querySelector('[role=alert]')).toBeNull();
    expect(button('撤销')).toBeUndefined();
  });

  it('opens a blank replacement with the concise action without revoking the configured account', async () => {
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValue('configured'),
      privateAccountStatus: vi.fn().mockResolvedValue({ status: 'configured', references: {} }),
      privateInputReplace: vi.fn().mockResolvedValue(undefined),
      privateAccountRevoke: vi.fn(),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    expect(button('替换')?.textContent).toBe('替换');
    expect(button('撤销')?.textContent).toBe('撤销');
    await act(async () => button('替换')?.click());
    expect(actions.privateInputReplace).toHaveBeenCalledWith(channel.id, card.id);
    expect(actions.privateAccountRevoke).not.toHaveBeenCalled();
    expect(container.querySelector('input')).toBeNull();
  });

  it('keeps the account and state visible while supplementary details belong to an accessible help control', async () => {
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValue('configured'),
      privateInputSubmit: vi.fn(),
    } as unknown as BridgeActions;
    await act(async () =>
      render(actions, undefined, {
        ...card,
        privateInputRequest: {
          ...card.privateInputRequest!,
          expiresAt: '2026-10-11T08:30:00.000Z',
          replacesMessageId: 'previous-private-request',
        },
      }),
    );
    expect(container.textContent).toContain('controlled');
    expect(container.textContent).toContain('已提交');
    expect(container.textContent).not.toContain('仅 Host 保存原值');
    expect(container.textContent).not.toContain('旧值不会被取回');
    const help = container.querySelector<HTMLButtonElement>('button[aria-label="私密信息的说明"]');
    expect(help).not.toBeNull();
    expect(help?.getAttribute('type')).toBe('button');
    await act(async () => help?.focus());
    const details = document.getElementById(
      help?.getAttribute('aria-describedby') ?? '',
    )?.textContent;
    expect(details).toContain('仅 Host 保存原值');
    expect(details).toContain('旧值不会被取回');
    expect(details).toContain('有效期至');
    await act(async () => help?.click());
    expect(actions.privateInputSubmit).not.toHaveBeenCalled();
    expect(container.textContent).toContain('已提交');
  });

  it('clears multiple private fields before awaiting the direct submission', async () => {
    let finish!: () => void;
    let submitted: Record<string, string> | undefined;
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValueOnce('pending').mockResolvedValue('configured'),
      privateInputSubmit: vi.fn((_channel, _message, values: Record<string, string>) => {
        submitted = { ...values };
        expect([...container.querySelectorAll('input')].every((input) => input.value === '')).toBe(
          true,
        );
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      }),
      answerUserQuestion: vi.fn(),
      send: vi.fn(),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    const fields = [...container.querySelectorAll('input')];
    expect(fields.map((input) => input.type)).toEqual(['password', 'password']);
    fields[0]!.value = 'synthetic key';
    fields[1]!.value = '  synthetic secret  ';
    await act(async () => button('私密提交')?.click());
    expect(submitted).toEqual({ key: 'synthetic key', secret: '  synthetic secret  ' });
    expect(actions.answerUserQuestion).not.toHaveBeenCalled();
    expect(actions.send).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toContain('已提交');
    expect(container.textContent).not.toContain('synthetic secret');
  });

  it('discards fields after a refused submit without displaying the remote error', async () => {
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValue('pending'),
      privateInputSubmit: vi
        .fn()
        .mockRejectedValue(new Error('synthetic secret from unsafe upstream')),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    for (const input of container.querySelectorAll('input')) input.value = 'synthetic secret';
    await act(async () => button('私密提交')?.click());
    expect(actions.privateInputSubmit).toHaveBeenCalledTimes(1);
    expect([...container.querySelectorAll('input')].every((input) => input.value === '')).toBe(
      true,
    );
    expect(container.textContent).toContain('未能完成请求');
    expect(container.textContent).not.toContain('synthetic secret');
  });

  it('shows the reason code when the Host did not receive a submission', async () => {
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValue('pending'),
      privateInputSubmit: vi.fn().mockRejectedValue(
        new BridgeCallError('private-input-not-accepted', 'Private input was not accepted', {
          reason: 'store-unavailable',
        }),
      ),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    for (const input of container.querySelectorAll('input')) input.value = 'synthetic secret';
    await act(async () => button('私密提交')?.click());
    expect(container.textContent).toContain('原因代码 store-unavailable');
    expect(container.textContent).toContain('Host 的凭据存储不可用');
    expect(container.textContent).not.toContain('未能完成请求');
    expect(container.textContent).not.toContain('synthetic secret');
  });

  it('converges a duplicate-tab refusal to configured without retaining an error', async () => {
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValueOnce('pending').mockResolvedValue('configured'),
      privateInputSubmit: vi.fn().mockRejectedValue(new Error('Already settled')),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    for (const input of container.querySelectorAll('input')) input.value = 'synthetic secret';
    await act(async () => button('私密提交')?.click());
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toContain('已提交');
    expect(container.textContent).not.toContain('未能完成请求');
    expect(container.textContent).not.toContain('synthetic secret');
  });

  it('refreshes a pending private input after a failed read and reconnect', async () => {
    vi.useFakeTimers();
    const live = resourceEvents();
    const read = vi
      .fn()
      .mockResolvedValueOnce('pending')
      .mockRejectedValueOnce(new Error('read timed out'))
      .mockResolvedValue('configured');
    const actions = { privateInputStatus: read } as unknown as BridgeActions;
    try {
      await act(async () => render(actions, undefined, card));
      expect(container.querySelector('input')).not.toBeNull();
      await act(async () => {
        live.emit('private-inputs');
        await vi.advanceTimersByTimeAsync(25);
      });
      expect(container.querySelector('input')).not.toBeNull();
      await act(async () => {
        live.reconnect();
        await vi.advanceTimersByTimeAsync(25);
      });
      expect(container.querySelector('input')).toBeNull();
      expect(container.textContent).toContain('已提交');
      expect(read).toHaveBeenCalledTimes(3);
    } finally {
      live.dispose();
      vi.useRealTimers();
    }
  });

  it('keeps a committed terminal status when an older pending read arrives later', async () => {
    vi.useFakeTimers();
    const live = resourceEvents();
    try {
      let stale!: (status: 'pending') => void;
      const actions = {
        privateInputStatus: vi
          .fn()
          .mockResolvedValueOnce('pending')
          .mockImplementationOnce(
            () =>
              new Promise<'pending'>((resolve) => {
                stale = resolve;
              }),
          )
          .mockResolvedValue('configured'),
        privateInputSubmit: vi.fn().mockResolvedValue(undefined),
      } as unknown as BridgeActions;
      await act(async () => render(actions, undefined, card));
      await act(async () => {
        live.emit('private-inputs');
        await vi.advanceTimersByTimeAsync(25);
      });
      for (const input of container.querySelectorAll('input')) input.value = 'synthetic secret';
      await act(async () => button('私密提交')?.click());
      expect(container.textContent).toContain('已提交');
      await act(async () => stale('pending'));
      expect(container.querySelector('input')).toBeNull();
      expect(container.textContent).toContain('已提交');
      expect(container.textContent).not.toContain('synthetic secret');
    } finally {
      live.dispose();
      vi.useRealTimers();
    }
  });

  it('ignores an old pending read rejection after configured settlement', async () => {
    vi.useFakeTimers();
    const live = resourceEvents();
    try {
      let reject!: (error: Error) => void;
      const actions = {
        privateInputStatus: vi
          .fn()
          .mockResolvedValueOnce('pending')
          .mockImplementationOnce(
            () =>
              new Promise((_resolve, failure) => {
                reject = failure;
              }),
          )
          .mockResolvedValue('configured'),
        privateInputSubmit: vi.fn().mockResolvedValue(undefined),
      } as unknown as BridgeActions;
      await act(async () => render(actions, undefined, card));
      await act(async () => {
        live.emit('private-inputs');
        await vi.advanceTimersByTimeAsync(25);
      });
      for (const input of container.querySelectorAll('input')) input.value = 'synthetic secret';
      await act(async () => button('私密提交')?.click());
      await act(async () => reject(new Error('Stale status failure')));
      expect(container.textContent).toContain('已提交');
      expect(container.textContent).not.toContain('未能完成请求');
      expect(container.querySelector('input')).toBeNull();
    } finally {
      live.dispose();
      vi.useRealTimers();
    }
  });

  it('keeps a replacement form editable and does not let an old submit clear its fields', async () => {
    let finish!: () => void;
    const original = {
      privateInputStatus: vi.fn().mockResolvedValue('pending'),
      privateInputSubmit: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    } as unknown as BridgeActions;
    await act(async () => render(original, undefined, card));
    for (const input of container.querySelectorAll('input')) input.value = 'synthetic old secret';
    await act(async () => button('私密提交')?.click());
    const replacement = {
      privateInputStatus: vi.fn().mockResolvedValueOnce('pending').mockResolvedValue('configured'),
      privateInputSubmit: vi.fn().mockResolvedValue(undefined),
    } as unknown as BridgeActions;
    await act(async () => render(replacement, undefined, { ...card, id: 'replacement-card' }));
    expect(button('私密提交')?.disabled).toBe(false);
    const fields = [...container.querySelectorAll('input')];
    for (const input of fields) input.value = 'synthetic replacement secret';
    await act(async () => finish());
    expect(fields.every((input) => input.value === 'synthetic replacement secret')).toBe(true);
    await act(async () => button('私密提交')?.click());
    expect(replacement.privateInputSubmit).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('已提交');
    expect(fields.every((input) => input.value === '')).toBe(true);
  });

  it('clears cancelled fields and reloads an expired card as metadata only', async () => {
    const actions = {
      privateInputStatus: vi.fn().mockResolvedValueOnce('pending').mockResolvedValue('cancelled'),
      privateInputCancel: vi.fn().mockResolvedValue(undefined),
      privateInputSubmit: vi.fn(),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    const inputs = [...container.querySelectorAll('input')];
    for (const input of inputs) input.value = 'synthetic secret';
    await act(async () => button('取消')?.click());
    expect(actions.privateInputCancel).toHaveBeenCalledTimes(1);
    expect(inputs.every((input) => input.value === '')).toBe(true);
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toContain('已取消');
    const expired = {
      privateInputStatus: vi.fn().mockResolvedValue('expired'),
    } as unknown as BridgeActions;
    await act(async () => render(expired, undefined, { ...card, id: 'lost-card' }));
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toContain('已过期');
    expect(container.textContent).not.toContain('synthetic secret');
  });
});

describe('native question card interaction', () => {
  it('keeps a late answer submitted until the native Session admits it', async () => {
    vi.useFakeTimers();
    const live = resourceEvents();
    try {
      const actions = {
        userQuestionStatus: vi
          .fn()
          .mockResolvedValueOnce('pending')
          .mockResolvedValueOnce('submitted')
          .mockResolvedValue('answered'),
        answerUserQuestion: vi.fn().mockResolvedValue(undefined),
      } as unknown as BridgeActions;
      const card: ChannelMessage = {
        ...message,
        userQuestionRequest: { ...message.userQuestionRequest!, callId: 'original' },
      };
      await act(async () => render(actions, undefined, card));
      await act(async () => button('main')?.click());
      const done = container.querySelector('.bh-request-done');
      expect(done?.textContent).toBe('Which Memory branch should I switch to? · 已提交');
      expect(done?.getAttribute('title')).toBe('已提交，等待会话接收');
      expect(container.textContent).not.toContain('已回答');
      expect(button('main')).toBeUndefined();
      await act(async () => {
        live.emit({ resource: 'user-question', channelId: 'dm-ada', messageId: card.id });
        await vi.advanceTimersByTimeAsync(25);
      });
      expect(container.textContent).toContain('已回答');
      expect(actions.answerUserQuestion).toHaveBeenCalledTimes(1);
    } finally {
      live.dispose();
      vi.useRealTimers();
    }
  });
  it('submits the chosen branch and shows a durable answered state', async () => {
    const actions = {
      userQuestionStatus: vi.fn().mockResolvedValue('pending'),
      answerUserQuestion: vi.fn().mockResolvedValue(undefined),
    } as unknown as BridgeActions;
    await act(async () => render(actions));
    expect(actions.userQuestionStatus).toHaveBeenCalledWith('dm-ada', 'question-1');
    expect(container.querySelector('input[type=checkbox]')).toBeNull();
    expect(container.querySelector('.bh-request-category')?.textContent).toBe('提问');
    expect(container.querySelector('.bh-request-pill')?.textContent).toBe('需要你回答');
    expect(container.textContent).not.toContain('需要你的回答');
    expect(container.querySelector('ul[aria-label]')).not.toBeNull();
    expect(container.querySelector('details')).toBeNull();
    expect(
      container.querySelector<HTMLInputElement>('input[aria-label="其他回答"]')?.placeholder,
    ).toBe('其他回答（可选）');
    expect(button('回答并继续')).toBeUndefined();
    await act(async () => button('history-qa')?.click());
    expect(actions.answerUserQuestion).toHaveBeenCalledWith('dm-ada', 'question-1', [
      { id: 'memory-branch', selected: ['history-qa'] },
    ]);
    expect(container.textContent).toContain('已回答');
    await act(async () => render(actions, 'answered'));
    expect(button('回答并继续')).toBeUndefined();
    expect(button('history-qa')).toBeUndefined();
    expect(container.querySelector('.bh-request-done')?.textContent).toBe(
      'Which Memory branch should I switch to? · 已回答',
    );
  });

  it('toggles multiple choices from the full label and submits only the checked answers', async () => {
    const actions = {
      userQuestionStatus: vi.fn().mockResolvedValue('pending'),
      answerUserQuestion: vi.fn().mockResolvedValue(undefined),
    } as unknown as BridgeActions;
    const card: ChannelMessage = {
      ...message,
      userQuestionRequest: {
        sessionId: 'orchestrator-1',
        questions: [
          {
            id: 'topics',
            header: 'Digest',
            question: 'Which topics?',
            detail: 'Choose the topics you want to follow.',
            multiSelect: true,
            options: [
              { label: 'Science', description: 'Research and technology' },
              { label: 'Business', description: 'Companies and markets' },
              { label: 'Life' },
            ],
          },
        ],
      },
    };
    await act(async () => render(actions, undefined, card));
    const choices = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[type=checkbox]'),
    );
    const labels = Array.from(
      container.querySelectorAll<HTMLLabelElement>('label:has(input[type=checkbox])'),
    );
    expect(choices).toHaveLength(3);
    expect(container.querySelector('button input')).toBeNull();
    await act(async () => labels[0]?.click());
    await act(async () => labels[1]?.click());
    expect(choices.map((choice) => choice.checked)).toEqual([true, true, false]);
    await act(async () => labels[0]?.click());
    expect(choices.map((choice) => choice.checked)).toEqual([false, true, false]);
    const customInput = container.querySelector<HTMLInputElement>('input:not([type=checkbox])');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        customInput,
        'Design',
      );
      customInput?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.querySelector('.bh-question-source')).toBeNull();
    expect(container.querySelector('.bh-request-category')?.textContent).toBe('Digest');
    expect(container.textContent).toContain('Choose the topics you want to follow.');
    expect(container.querySelector('.bh-question-custom')).toBeNull();
    expect(customInput?.getAttribute('aria-label')).toBe('其他回答');
    expect(customInput?.placeholder).toBe('其他回答（可选）');
    await act(async () => render(actions, undefined, card, true));
    expect(container.querySelector('.bh-question-source code')?.textContent).toBe('orchestrator-1');
    await act(async () => render(actions, undefined, card, false));
    expect(container.querySelector('.bh-question-source')).toBeNull();
    expect(container.querySelector('.bh-request-category')?.textContent).toBe('Digest');
    expect(customInput?.value).toBe('Design');
    expect(actions.userQuestionStatus).toHaveBeenCalledTimes(1);
    expect(choices[1]?.checked).toBe(true);
    await act(async () => button('回答并继续')?.click());
    expect(actions.answerUserQuestion).toHaveBeenCalledWith('dm-ada', 'question-1', [
      { id: 'topics', selected: ['Business'], custom: 'Design' },
    ]);
    expect(container.querySelector('input[type=checkbox]')).toBeNull();
  });

  it('retries a failed status read without expiring a pending question', async () => {
    const actions = {
      userQuestionStatus: vi
        .fn()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue('pending'),
      answerUserQuestion: vi.fn(),
    } as unknown as BridgeActions;
    await act(async () => render(actions));
    expect(container.textContent).toContain('暂时无法确认提问状态');
    expect(button('main')?.disabled).toBe(true);
    await act(async () => button('重试检查')?.click());
    expect(actions.userQuestionStatus).toHaveBeenCalledTimes(2);
    expect(button('main')?.disabled).toBe(false);
  });

  it('accepts a custom branch answer and disables an expired question', async () => {
    const actions = {
      userQuestionStatus: vi.fn().mockResolvedValue('pending'),
      answerUserQuestion: vi.fn().mockResolvedValue(undefined),
    } as unknown as BridgeActions;
    await act(async () => render(actions));
    expect(button('回答并继续')).toBeUndefined();
    const input = container.querySelector<HTMLInputElement>('input');
    expect(input).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, 'new-branch');
      input?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('回答并继续')?.click());
    expect(actions.answerUserQuestion).toHaveBeenCalledWith('dm-ada', 'question-1', [
      { id: 'memory-branch', selected: [], custom: 'new-branch' },
    ]);

    const expiredActions = {
      userQuestionStatus: vi.fn().mockResolvedValue('expired'),
      answerUserQuestion: vi.fn(),
    } as unknown as BridgeActions;
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => render(expiredActions));
    expect(container.querySelector('.bh-request-done')?.textContent).toContain('已过期');
    expect(container.querySelector('.bh-request-done')?.getAttribute('title')).toContain(
      '此提问已失效',
    );
    expect(button('回答并继续')).toBeUndefined();
    expect(button('main')).toBeUndefined();
  });

  it('shows a timed question as expired when the Host refuses a stale click and when reopening it', async () => {
    const card = {
      ...message,
      userQuestionRequest: { ...message.userQuestionRequest!, callId: 'timed-call' },
    };
    const actions = {
      userQuestionStatus: vi.fn().mockResolvedValue('pending'),
      answerUserQuestion: vi
        .fn()
        .mockRejectedValue(new BridgeCallError('question-expired', 'This question has expired.')),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    expect(button('main')).toBeDefined();
    await act(async () => button('main')?.click());
    expect(container.querySelector('[data-settled=expired]')?.textContent).toContain('已过期');
    expect(container.querySelector('.bh-question-card [role=alert]')).toBeNull();
    expect(button('main')).toBeUndefined();

    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => render(actions, 'cancelled', card));
    expect(container.querySelector('[data-settled=expired]')?.textContent).toContain('已过期');
    expect(button('main')).toBeUndefined();
  });

  it('keeps a timed question expired after an in-flight refresh returns pending', async () => {
    vi.useFakeTimers();
    const live = resourceEvents();
    try {
      const card = {
        ...message,
        userQuestionRequest: { ...message.userQuestionRequest!, callId: 'timed-call' },
      };
      let resolveRefresh!: (status: 'pending') => void;
      const refresh = new Promise<'pending'>((resolve) => {
        resolveRefresh = resolve;
      });
      const actions = {
        userQuestionStatus: vi.fn().mockResolvedValueOnce('pending').mockReturnValue(refresh),
        answerUserQuestion: vi
          .fn()
          .mockRejectedValue(new BridgeCallError('question-expired', 'This question has expired.')),
      } as unknown as BridgeActions;
      await act(async () => render(actions, undefined, card));
      await act(async () => {
        live.emit({ resource: 'user-question', channelId: 'dm-ada', messageId: card.id });
        await vi.advanceTimersByTimeAsync(25);
      });
      expect(actions.userQuestionStatus).toHaveBeenCalledTimes(2);
      await act(async () => button('main')?.click());
      expect(container.querySelector('[data-settled=expired]')).toBeTruthy();

      await act(async () => resolveRefresh('pending'));
      expect(container.querySelector('[data-settled=expired]')).toBeTruthy();
      expect(button('main')).toBeUndefined();
    } finally {
      live.dispose();
      vi.useRealTimers();
    }
  });

  it('shows a retryable delivery error and accepts another click on the same card', async () => {
    const card = {
      ...message,
      userQuestionRequest: { ...message.userQuestionRequest!, callId: 'timed-call' },
    };
    const actions = {
      userQuestionStatus: vi
        .fn()
        .mockResolvedValueOnce('pending')
        .mockResolvedValueOnce('pending')
        .mockResolvedValue('submitted'),
      answerUserQuestion: vi
        .fn()
        .mockRejectedValueOnce(new BridgeCallError('question-delivery-retry', 'Try again.'))
        .mockResolvedValue(undefined),
    } as unknown as BridgeActions;
    await act(async () => render(actions, undefined, card));
    await act(async () => button('main')?.click());
    expect(container.querySelector('.bh-question-card [role=alert]')?.textContent).toContain(
      '回答发送失败，再试一次。',
    );
    expect(button('main')?.disabled).toBe(false);
    await act(async () => button('main')?.click());
    expect(actions.answerUserQuestion).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[data-settled=submitted]')).toBeTruthy();
  });
});
