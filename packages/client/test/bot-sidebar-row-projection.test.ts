// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { channelListPreviewMessage } from '../../core/src/channels/channel-notice.js';
import { parseChannelMessage } from '../src/client/bridge.js';
import { store } from '../src/client/store.js';
import {
  AT,
  BOT,
  DM_CHANNEL,
  captured,
  environmentProbe,
  registerSidebarHooks,
  renderSidebar,
} from './bot-sidebar-helpers.js';

registerSidebarHooks();

vi.mock('../src/client/host-tabs.js', async (original) => ({
  ...(await original<typeof import('../src/client/host-tabs.js')>()),
  useRemoteHosts: () => environmentProbe.snapshot,
}));

vi.mock('../src/client/channel-dock.js', async (original) => ({
  ...(await original<typeof import('../src/client/channel-dock.js')>()),
  useChannelDockActive: () => environmentProbe.dock ?? environmentProbe.snapshot.hosts.length > 0,
}));

vi.mock('../src/client/bot-mode-sidebar-viewport.js', () => ({
  botModeSidebarViewport: () => captured.dock,
  subscribeBotModeSidebarViewport: () => () => {},
}));

vi.mock('../src/client/market-upload.js', () => ({ MarketUploadDialog: () => null }));

vi.mock('../src/client/ds/pointer-menu.js', () => ({ PointerMenu: () => null }));

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const icon = (name: string) => (props: { className?: string }) =>
    createElement('span', { 'data-icon': name, className: props.className });
  return {
    ...(await import('./primitive-mocks.js')).shellPrimitives(),
    MarkdownText: ({ text }: { text: string }) => createElement('span', null, text),
    IconCloseFill14: icon('IconCloseFill14'),
    IconTriangleRightFill14: icon('IconTriangleRightFill14'),
    ShortcutKeys: (props: { keys: readonly string[] }) =>
      createElement('kbd', null, props.keys.join(' ')),
    StateDot: () => null,
    relativeTime: () => ({ unit: 'now', n: 0 }),
  };
});

const bot = { kind: 'bot', slug: 'atlas' } as const;
const human = { kind: 'human', humanId: 'owner', displayName: 'Owner' } as const;
const FILE_1 = 'file:11111111-1111-4111-8111-111111111111';
const FILE_2 = 'file:22222222-2222-4222-8222-222222222222';
const bigInput = JSON.stringify({ command: 'cat', content: 'x'.repeat(20_000) });

const MESSAGES: Record<string, Record<string, unknown>> = {
  reply: {
    id: 'm-reply',
    at: AT,
    author: bot,
    body: `Done. See [plan.md](attachment:${encodeURIComponent(FILE_1)}) for details.`,
    attachments: [{ name: 'plan.md', mime: 'text/markdown', size: 120, fileId: FILE_1 }],
    perf: { firstTokenMs: 900, totalMs: 4000 },
    deliveries: [{ botSlug: 'atlas', state: 'observed', at: AT }],
  },
  attachmentOnly: {
    id: 'm-file',
    at: AT,
    author: human,
    body: '',
    attachments: [{ name: 'photo.png', mime: 'image/png', size: 2048, fileId: FILE_2 }],
  },
  bashApproval: {
    id: 'm-approval',
    at: AT,
    author: bot,
    body: 'Approve bash',
    toolApprovalRequest: {
      sessionId: 's-1',
      callId: 'call-1',
      role: 'assignment',
      toolName: 'bash',
      cwd: '/qa',
      input: bigInput,
    },
  },
  botCreateApproval: {
    id: 'm-create',
    at: AT,
    author: bot,
    body: 'Create a Bot',
    toolApprovalRequest: {
      sessionId: 's-1',
      callId: 'call-2',
      role: 'orchestrator',
      toolName: 'bot_create',
      cwd: '/qa',
      input: JSON.stringify({ command: 'create', patch: { displayName: 'Mira' } }),
      botCreatePreview: {
        memoryFolder: '/bots/mira',
        defaultLocation: true,
        avatar: `data:image/png;base64,${'A'.repeat(30_000)}`,
      },
    },
  },
  decision: {
    id: 'm-decision',
    at: AT,
    author: human,
    body: 'Allowed once',
    replyTo: 'm-approval',
    toolApprovalDecision: { requestMessageId: 'm-approval', outcome: 'allowed-once' },
  },
  turnStop: {
    id: 'm-stop',
    at: AT,
    author: { kind: 'system' },
    body: 'Owner stopped Atlas.',
    turnStop: { botSlug: 'atlas', botName: 'Atlas', humanName: 'Owner', sessionId: 's-1' },
  },
  departure: {
    id: 'm-left',
    at: AT,
    author: { kind: 'system' },
    body: 'Atlas left the Channel.',
    memberDeparture: {
      memberKind: 'bot',
      memberId: 'atlas',
      displayName: 'Atlas',
      departureType: 'left',
    },
  },
  voiceCall: {
    id: 'm-call',
    at: AT,
    author: { kind: 'system' },
    body: 'Voice call started.',
    voiceCallRecord: {
      callId: 'call-0123456789abcdef',
      botSlug: 'atlas',
      state: 'started',
      startedAt: AT,
    },
  },
  purged: {
    id: 'm-purged',
    at: AT,
    author: human,
    body: '',
    contentPurge: { actor: 'local-human', reason: 'human-request', at: AT },
  },
};

function rowPreview(wire: Record<string, unknown>): string {
  const latestMessage = parseChannelMessage(wire);
  expect(latestMessage, String(wire['id'])).toBeDefined();
  store.setRoster([BOT], [{ ...DM_CHANNEL, latestMessage: latestMessage! }]);
  const view = document.createElement('div');
  view.innerHTML = renderSidebar();
  return view.querySelector('.bh-msg')?.textContent ?? '';
}

describe('chat list row projection', () => {
  it.each(Object.keys(MESSAGES))('renders the %s row the same as the full message', (name) => {
    const full = MESSAGES[name]!;
    const projected = channelListPreviewMessage(full as { id: string; at: string; body: string });
    const expected = rowPreview(full);
    expect(expected).not.toBe('');
    expect(rowPreview(projected)).toBe(expected);
  });

  it('drops the large fields the row does not read', () => {
    for (const name of ['bashApproval', 'botCreateApproval']) {
      const full = MESSAGES[name]!;
      const projected = channelListPreviewMessage(full as { id: string; at: string; body: string });
      expect(JSON.stringify(projected).length).toBeLessThan(1024);
    }
    expect(channelListPreviewMessage(MESSAGES['reply'] as never)).not.toHaveProperty('perf');
  });

  it('cuts a long reply to a one-line preview the row starts with', () => {
    const body = `${'Checking the module dependencies first. '.repeat(40)}\n\nThen we split it.`;
    const full = { id: 'm-long', at: AT, author: bot, body };
    const projected = channelListPreviewMessage(full);
    expect(projected.body.length).toBeLessThanOrEqual(140);
    expect(rowPreview(full).startsWith(rowPreview(projected).replace(/…$/u, ''))).toBe(true);
  });
});
