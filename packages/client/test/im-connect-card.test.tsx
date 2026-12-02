// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { svgImage } from '@botharness/host-client/shared/connector-logos';
import { imPlatformSvg } from '@botharness/host-client/shared/im-platform-icons';
import { connectorRequestBotName } from '@botharness/host-client/shared/connector-request';
import { PersonaBotAvatar } from '../src/client/avatar.js';
import { en, zh } from '../src/client/locale.js';
import type { ChannelMessage } from '../src/client/store.js';
import { ToolApprovalCard } from '../src/client/tool-approval-card.js';
import { resourceEvents } from './resource-events-fixture.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).shellPrimitives(),
);

const translate =
  (copy: Record<string, string>) =>
  (key: string, params?: Record<string, unknown>): string =>
    Object.entries(params ?? {}).reduce(
      (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
      copy[key] ?? key,
    );

const ada = { slug: 'ada', displayName: 'Ada' };

async function render(
  input: unknown,
  {
    copy = en,
    status = 'pending',
    ...props
  }: Record<string, unknown> & { copy?: Record<string, string>; status?: string } = {},
) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  const root = createRoot(container);
  const live = resourceEvents();
  const message: ChannelMessage = {
    id: 'im-card',
    at: '2026-11-28T00:00:00Z',
    author: { kind: 'bot', slug: 'ada' },
    body: 'Approve im_connect',
    toolApprovalRequest: {
      role: 'orchestrator',
      sessionId: 'session',
      callId: 'call',
      toolName: 'im_connect',
      cwd: '/qa',
      input: JSON.stringify(input),
    },
  };
  const actions = {
    toolApprovalStatus: vi.fn(async () => status),
    decideToolApproval: vi.fn(async () => undefined),
    messagingApps: vi.fn(async () => ({ apps: [], setups: [] })),
    messagingIdentity: vi.fn(),
  };
  await act(async () => {
    root.render(
      createElement(ToolApprovalCard, {
        message,
        actions: actions as never,
        hostScoped: true,
        t: translate(copy),
        ...props,
      }),
    );
  });
  return {
    container,
    actions,
    card: container.querySelector<HTMLElement>('.bh-tool-approval-card')!,
    button: (label: string) =>
      [...container.querySelectorAll('button')].find((item) => item.textContent === label),
    dispose: async () => {
      await act(async () => root.unmount());
      live.dispose();
    },
  };
}

it.each([
  [
    'feishu',
    'Connect Ada to Lark/Feishu',
    'Once connected, Ada can receive and answer messages in Lark/Feishu.',
  ],
  [
    'discord',
    'Connect Ada to Discord',
    'Once connected, Ada can receive and answer messages in Discord.',
  ],
  [
    'slack',
    'Connect Ada to Slack',
    'Once connected, Ada can receive and answer messages in Slack.',
  ],
  [
    'weixin',
    'Connect Ada to WeChat',
    'Once connected, Ada can receive and answer messages in WeChat.',
  ],
  ['qq', 'Connect Ada to QQ', 'Once connected, Ada can receive and answer messages in QQ.'],
])('joins the Bot and %s and says what it opens up', async (platform, title, effect) => {
  const view = await render({ platform }, { bot: ada });
  try {
    const subject = view.container.querySelector('.bh-im-connect-subject');
    expect(subject?.querySelector('h4')?.textContent).toBe(title);
    expect(subject?.querySelector('.bh-im-connect-effect')?.textContent).toBe(effect);
    const logo = [...(subject?.querySelectorAll('img') ?? [])].find(
      (image) => image.getAttribute('src') === svgImage(imPlatformSvg(platform)!),
    );
    expect(logo?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(view.container.querySelector('.bh-request-category')?.textContent).toContain(
      'Chat platform',
    );
    expect(view.button('Reject')).toBeDefined();
    expect(view.button('Allow once')).toBeUndefined();
  } finally {
    await view.dispose();
  }
});

it('says it in Chinese', async () => {
  const view = await render({ platform: 'feishu' }, { bot: ada, copy: zh });
  try {
    expect(view.container.querySelector('h4')?.textContent).toBe('把 Ada 接入 Lark/飞书');
    expect(view.container.querySelector('.bh-im-connect-effect')?.textContent).toBe(
      '接入后，Ada 可以在 Lark/飞书 收消息和回复。',
    );
  } finally {
    await view.dispose();
  }
});

it('cleans and isolates the Bot name in the title and the effect', async () => {
  const view = await render(
    { platform: 'discord' },
    { bot: { slug: 'ada', displayName: 'Ada\nFrom Direct chat\u202e' } },
  );
  try {
    const subject = view.container.querySelector('.bh-im-connect-subject');
    expect(subject?.querySelector('h4')?.textContent).toBe(
      'Connect Ada From Direct chat to Discord',
    );
    expect(subject?.querySelector('h4 bdi')?.textContent).toBe('Ada From Direct chat');
    expect(subject?.querySelector('.bh-im-connect-effect bdi')?.textContent).toBe(
      'Ada From Direct chat',
    );
    expect(subject?.outerHTML).not.toMatch(/[\n\u202e]/u);
  } finally {
    await view.dispose();
  }
});

it('draws the same generated face as the rest of the app for any Bot name', async () => {
  const face = async (displayName: string) => {
    const view = await render({ platform: 'discord' }, { bot: { slug: 'ada', displayName } });
    try {
      const avatar = view.container.querySelector('.bh-im-connect-subject .bh-persona-avatar')!;
      return { html: avatar.innerHTML, label: avatar.getAttribute('aria-label') };
    } finally {
      await view.dispose();
    }
  };
  for (const name of ['Ada · QA', `Ada ${'x'.repeat(80)}`]) {
    const shown = await face(name);
    expect(shown.html).not.toBe((await face(connectorRequestBotName(name)!)).html);
    expect(shown.label).toContain(connectorRequestBotName(name));
    const plain = createElement(PersonaBotAvatar, {
      personaBotId: 'ada',
      name,
      size: 40,
      indicator: false,
      nativeTitle: false,
      still: true,
    });
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(plain));
    expect(shown.html).toBe(container.firstElementChild!.innerHTML);
    await act(async () => root.unmount());
  }
});

it('stays readable without a Bot name', async () => {
  const view = await render({ platform: 'discord' });
  try {
    expect(view.container.querySelector('h4')?.textContent).toBe('Set up a Discord connection');
    expect(view.container.querySelector('.bh-im-connect-effect')?.textContent).toBe(
      'Once connected, this Bot can receive and answer messages in Discord.',
    );
  } finally {
    await view.dispose();
  }
});

it.each([{ platform: 'constructor' }, { platform: 'Feishu' }, { platform: ['feishu'] }, {}])(
  'keeps the general card for %o',
  async (input) => {
    const view = await render(input, { bot: ada });
    try {
      expect(view.container.querySelector('.bh-im-connect-subject')).toBeNull();
      expect(view.container.querySelector('img')).toBeNull();
      expect(view.button('Allow once')).toBeDefined();
    } finally {
      await view.dispose();
    }
  },
);

it('opens the full call from the keyboard and keeps the decision shortcuts', async () => {
  const view = await render({ platform: 'feishu' }, { bot: ada });
  try {
    document.body.append(view.container);
    const toggle = view.container.querySelector<HTMLButtonElement>('h4 .bh-request-summary')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await act(async () => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const details = view.container.querySelector('.bh-tool-approval-details-body');
    expect(details?.id).toBe(toggle.getAttribute('aria-controls'));
    expect(details?.textContent).toContain('feishu');
    const press = (key: string) =>
      act(async () => {
        view.card.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
    await press('y');
    await press('Enter');
    expect(view.actions.decideToolApproval).not.toHaveBeenCalled();
    await press('n');
    expect(view.actions.decideToolApproval).toHaveBeenCalledExactlyOnceWith(
      'dm-ada',
      'im-card',
      'rejected',
    );
    expect(view.container.querySelector('.bh-request-done')?.textContent).toBe(
      'Chat platform · Denied',
    );
    expect(view.button('Reject')).toBeUndefined();
  } finally {
    view.container.remove();
    await view.dispose();
  }
});

it.each(['expired', 'stopped'])('keeps the subject on a card that is %s', async (status) => {
  const view = await render({ platform: 'slack' }, { bot: ada, status });
  try {
    expect(view.container.querySelector('h4')?.textContent).toBe('Connect Ada to Slack');
    expect(view.container.querySelector('.bh-request-done')?.getAttribute('data-state')).toBe(
      status,
    );
    expect(view.button('Reject')).toBeUndefined();
  } finally {
    await view.dispose();
  }
});
