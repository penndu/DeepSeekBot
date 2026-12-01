// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import type { ConnectorRuleName } from '@botharness/host-protocol/connector-rule';
import { AutoApprovalLine } from '../src/client/approval-template-entry.js';
import { companionRequests } from '../src/client/companion-requests.js';
import { parseChannelMessage } from '../src/client/features/channels/message-readers.js';
import { en, zh, type BotHarnessTranslate } from '../src/client/locale.js';
import { ToolApprovalCard } from '../src/client/tool-approval-card.js';
import {
  approvalRuleLabel,
  approvalRulePath,
  approvalRuleScope,
  approvalRuleSubject,
  showsApprovalRuleInput,
} from '../src/client/workspace-approval-rule-labels.js';
import { resourceEvents } from './resource-events-fixture.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).shellPrimitives(),
);
vi.mock('../src/client/avatar', () => ({ PersonaBotAvatar: () => null }));

const translate =
  (table: object): BotHarnessTranslate =>
  (key, params) => {
    const value: unknown = Reflect.get(table, key);
    return Object.entries(params ?? {}).reduce(
      (text, [name, param]) => text.replaceAll(`{${name}}`, String(param)),
      typeof value === 'string' ? value : key,
    );
  };
const enTranslate = translate(en);
const zhTranslate = translate(zh);

const gmail: ConnectorRuleName = {
  app: 'Gmail',
  action: 'Send email',
  verb: 'send-email',
  account: 'Work',
};
const stripe: ConnectorRuleName = { app: 'stripe', action: 'List charges', account: 'Books' };

const raw = (connectorRule?: unknown, extra: Record<string, unknown> = {}) => ({
  id: 'rule-card',
  at: '2026-12-01T00:00:00Z',
  author: { kind: 'bot', slug: 'ada' },
  body: 'request',
  toolApprovalRequest: {
    role: 'orchestrator',
    sessionId: 'session',
    callId: 'call',
    toolName: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
    cwd: '/qa',
    input: '{"tools":[]}',
    externalDecision: 'web-only',
    allowAlways: false,
    connectorAction: {
      omitted: 0,
      actions: [{ service: 'gmail', app: 'Gmail', action: 'Send email', fields: [], other: 0 }],
    },
    ...(connectorRule === undefined ? {} : { connectorRule }),
    ...extra,
  },
});

async function card(connectorRule?: unknown, t: BotHarnessTranslate = enTranslate, extra = {}) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const live = resourceEvents();
  const decide = vi.fn(async () => undefined);
  await act(async () =>
    root.render(
      createElement(ToolApprovalCard, {
        message: parseChannelMessage(raw(connectorRule, extra))!,
        actions: {
          toolApprovalStatus: vi.fn(async () => 'pending' as const),
          toolApprovalExecutionState: vi.fn(async () => undefined),
          decideToolApproval: decide,
        } as never,
        hostScoped: true,
        t,
      }),
    ),
  );
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent === label)!;
  return {
    container,
    decide,
    button,
    key: (key: string) =>
      act(async () => {
        container
          .querySelector('.bh-tool-approval-card')!
          .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      }),
    details: async () => {
      await act(async () =>
        (container.querySelector('.bh-request-summary') as HTMLButtonElement).click(),
      );
      return container.querySelector('.bh-tool-approval-rule')?.textContent ?? undefined;
    },
    dispose: async () => {
      await act(async () => root.unmount());
      container.remove();
      live.dispose();
    },
  };
}

describe('Always allow on a connector card', () => {
  it.each([
    [
      'EN',
      enTranslate,
      'Always allow',
      'Gmail · Send email · Work',
      'stripe · List charges · Books',
    ],
    ['ZH', zhTranslate, '总是允许', 'Gmail · 发送邮件 · Work', 'stripe · List charges · Books'],
  ])(
    'lists exactly what it saves before the click (%s)',
    async (_name, t, label, first, second) => {
      const view = await card({ actions: [gmail, stripe] }, t);
      try {
        expect(view.button(label).disabled).toBe(false);
        const text = await view.details();
        expect(text?.split('\n').slice(1)).toEqual([first, second]);
        expect(text).toContain(t('approval.alwaysConnectorScope'));
        await act(async () => view.button(label).click());
        expect(view.decide).toHaveBeenCalledExactlyOnceWith(
          'dm-ada',
          'rule-card',
          'allowed-always-tool',
        );
      } finally {
        await view.dispose();
      }
    },
  );

  it('answers the A shortcut only when Always allow is offered', async () => {
    const offered = await card({ actions: [gmail] });
    await offered.key('a');
    expect(offered.decide).toHaveBeenCalledExactlyOnceWith(
      'dm-ada',
      'rule-card',
      'allowed-always-tool',
    );
    await offered.dispose();
    const plain = await card();
    await plain.key('a');
    expect(plain.decide).not.toHaveBeenCalled();
    await plain.dispose();
  });

  it.each([
    ['no offer', undefined],
    ['an empty list', { actions: [] }],
    ['an unreadable entry', { actions: [gmail, { app: 'Gmail', action: '', account: 'Work' }] }],
    ['more than a card lists', { actions: Array.from({ length: 21 }, () => gmail) }],
    ['another shape', 'all'],
  ])('keeps Always allow off for %s', async (_name, offer) => {
    const view = await card(offer);
    try {
      expect(view.button('Always allow').disabled).toBe(true);
      expect(await view.details()).toBe(enTranslate('approval.alwaysUnavailable'));
    } finally {
      await view.dispose();
    }
  });

  it('shows all twenty actions in the details', async () => {
    const actions = Array.from({ length: 20 }, (_, index) => ({ ...stripe, account: `A${index}` }));
    const view = await card({ actions });
    try {
      expect((await view.details())?.split('\n')).toHaveLength(21);
    } finally {
      await view.dispose();
    }
  });

  it('never offers it without the action summary', async () => {
    const view = await card({ actions: [gmail] }, enTranslate, { connectorAction: undefined });
    try {
      expect(view.button('Always allow').disabled).toBe(true);
    } finally {
      await view.dispose();
    }
  });

  it.each(['authority', 'once', 'too-long', 'unclear', 'policy', 'delegated'] as const)(
    'names the reason %s in EN and ZH',
    async (reason) => {
      for (const t of [enTranslate, zhTranslate]) {
        const view = await card(undefined, t, { connectorRuleOff: reason });
        const text = t(`approval.alwaysOff.${reason}`);
        expect(text).not.toContain('approval.');
        expect(view.button(t('approval.allowAlways')).disabled).toBe(true);
        expect(await view.details()).toBe(text);
        await view.dispose();
      }
    },
  );

  it('reads the offer for a companion card', () => {
    const request = companionRequests(
      [
        {
          ...raw({ actions: [gmail] }).toolApprovalRequest,
          botSlug: 'ada',
          channelId: 'dm-ada',
          channelName: 'Ada',
          messageId: 'm',
          kind: 'tool-approval',
          expiresAt: '2026-12-02T00:00:00Z',
        },
      ],
      'ada',
    );
    expect(JSON.stringify(request)).toContain('"account":"Work"');
  });
});

describe('connector rules in the list', () => {
  const rule = {
    id: 'rule',
    botSlug: 'ada',
    role: 'orchestrator' as const,
    scopeKey: JSON.stringify([
      JSON.stringify(['orchestrator', '/project', []]),
      'connector-action',
      'composio',
      'GMAIL_SEND_EMAIL',
      'account',
      'digest',
      'team',
    ]),
    kind: 'exact' as const,
    toolName: 'connector:GMAIL_SEND_EMAIL',
    input: '{}',
    createdAt: '2026-12-01T00:00:00.000Z',
    connector: gmail,
  };

  it('tells two rules with the same app, action and label apart', () => {
    const labels = [
      { ...gmail, provider: 'google' as const, identity: 'work@example.com' },
      { ...gmail, provider: 'composio' as const, identity: 'work@example.com' },
      { ...gmail, provider: 'composio' as const, identity: 'other@example.com' },
    ].map((connector) => approvalRuleLabel({ ...rule, connector }, enTranslate));
    expect(labels[0]).toBe('Always allow Gmail · Send email · Work (work@example.com) · Google');
    expect(labels[1]).toBe('Always allow Gmail · Send email · Work (work@example.com) · Composio');
    expect(new Set(labels).size).toBe(3);
  });

  it('names app, action and account and its folder', () => {
    expect(approvalRuleLabel(rule, enTranslate)).toBe('Always allow Gmail · Send email · Work');
    expect(approvalRuleLabel(rule, zhTranslate)).toBe('总是允许 Gmail · 发送邮件 · Work');
    expect(approvalRuleSubject(rule, enTranslate)).toBe('Gmail · Send email · Work');
    expect(approvalRulePath(rule)).toBe('/project');
    expect(approvalRuleScope(rule, enTranslate)).toBe(enTranslate('approval.connectorRuleScope'));
    expect(showsApprovalRuleInput(rule)).toBe(false);
  });
});

describe('Auto-approved record of a connector call', () => {
  it.each([
    [[gmail], 'Gmail · Send email · Work · Mail is fine.'],
    [[gmail, stripe], 'Gmail · Send email · Work · stripe · List charges · Books · Mail is fine.'],
  ])('names app, action and account', async (connector, shown) => {
    const message = parseChannelMessage({
      id: 'record',
      at: '2026-12-01T00:00:00Z',
      author: { kind: 'system' },
      body: 'Auto-approved by office: Gmail',
      toolAutoApproval: {
        botSlug: 'ada',
        sessionId: 'session',
        callId: 'call',
        toolName: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
        input: '{"actions":[]}',
        template: 'office',
        outcome: 'allowed',
        reason: 'Mail is fine.',
        connector,
      },
    })!;
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(AutoApprovalLine, {
          messageId: 'record',
          record: message.toolAutoApproval!,
          bots: [],
          t: enTranslate,
        }),
      ),
    );
    expect(host.querySelector('.bh-memory-commit-subject')?.textContent).toBe(shown);
    await act(async () => host.querySelector('button')!.click());
    expect(host.querySelector('pre')?.textContent?.split('\n')).toHaveLength(connector.length);
    expect(host.textContent).not.toContain('COMPOSIO');
    act(() => root.unmount());
  });
});
