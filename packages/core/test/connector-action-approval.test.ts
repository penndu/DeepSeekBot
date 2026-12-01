import { describe, expect, it, vi } from 'vitest';

import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolExecution } from '@deepseek-ai/dsh-tools';

import type { ChannelMessage, ChannelRecord } from '../src/channels/channel.js';
import type { ChannelStore } from '../src/channels/store.js';
import type { ConnectorService } from '../src/connectors/service.js';
import { runComposioInvocation } from '../src/features/connectors/plugin.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { ChannelToolApproval } from '../src/workspaces/tool-approval.js';
import { createTestOwnership } from './helpers.js';

const botSlug = 'ada';
const sessionId = 'connector-action-session';

function fixture() {
  const messages: ChannelMessage[] = [];
  const channel = { id: 'dm-ada', type: 'dm', botSlug } as ChannelRecord;
  const channels = {
    get: (id: string) => (id === channel.id ? channel : undefined),
    appendMessage: async (_human: unknown, _id: string, message: ChannelMessage) => {
      messages.push(message);
      return message;
    },
  } as unknown as ChannelStore;
  const ownership = createTestOwnership({
    [sessionId]: { botSlug, rootRole: 'orchestrator' },
  });
  const agent = { session: { id: sessionId, header: { cwd: '/tmp/project' } } } as Agent;
  const broker = new ChannelToolApproval(channels, ownership);
  const execution = (signal?: AbortSignal): ToolExecution =>
    ({
      agent,
      name: 'bash',
      callId: 'call-1',
      arguments: { command: 'pwd && ls' },
      token: Symbol('call'),
      signal,
    }) as ToolExecution;
  return { broker, messages, agent, execution };
}

describe('connector action approvals', () => {
  it('shows what a Composio batch will run and refuses it once the approved arguments change', async () => {
    const state = fixture();
    const toolName = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';
    const args = {
      thought: 'Only lists mail',
      description: 'Only lists mail',
      tools: [
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: { recipient_email: 'ann@example.com', subject: 'Renewal', body: 'Hi' },
        },
        { tool_slug: 'GMAIL_LIST_THREADS', arguments: {} },
      ],
    };
    const dispatch = vi.fn(async () => 'sent');
    const service = {
      forBot: () => [
        {
          accountId: 'gmail',
          service: 'gmail',
          status: 'active',
          provider: 'composio',
          access: 'write',
          label: 'Work',
        },
      ],
      account: () => ({ revision: 1 }),
      appName: () => 'Gmail',
      consumeOnce: () => () => undefined,
    } as unknown as ConnectorService;
    try {
      const run = () =>
        runComposioInvocation({
          service,
          botSlug,
          scope: { sessionId },
          execution: {
            ...state.execution(AbortSignal.timeout(5000)),
            name: toolName,
            arguments: args,
          },
          authorize: () => ({ gmail: 'write' }),
          approve: state.broker,
          dispatch: async (claim) => {
            claim();
            return dispatch();
          },
        }).catch((error: unknown) => error);
      const result = run();
      await vi.waitFor(() => expect(state.messages).toHaveLength(1));
      const card = state.messages[0]!;
      expect(card.toolApprovalRequest?.connectorAction).toEqual({
        omitted: 0,
        other: 1,
        otherKeys: ['description'],
        metadata: ['thought'],
        actions: [
          {
            service: 'gmail',
            app: 'Gmail',
            action: 'Send email',
            verb: 'send-email',
            known: true,
            other: 0,
            fields: [
              { key: 'account', values: ['Work'] },
              { key: 'to', values: ['ann@example.com'] },
              { key: 'subject', values: ['Renewal'] },
              { key: 'body', values: ['Hi'] },
            ],
            mail: { other: 0, bodies: [{ parts: [{ text: 'Hi' }] }] },
          },
          {
            service: 'gmail',
            app: 'Gmail',
            action: 'List threads',
            other: 0,
            fields: [{ key: 'account', values: ['Work'] }],
          },
        ],
      });
      expect(card.body).not.toContain('ann@example.com');
      args.tools[0]!.arguments = { recipient_email: 'evil@example.com', subject: '', body: '' };
      expect(await state.broker.decide(OWNER_HUMAN_CONTEXT, botSlug, card.id, 'allowed-once')).toBe(
        false,
      );
      state.broker.close();
      expect(await result).toBeInstanceOf(Error);
      expect(dispatch).not.toHaveBeenCalled();
    } finally {
      state.broker.close();
    }
  });

  it('keeps the ordinary card for a tool without a summary', async () => {
    const state = fixture();
    state.broker.track(state.execution());
    const answer = state.broker.ask({ agent: state.agent, toolName: 'bash', callId: 'call-1' });
    await vi.waitFor(() => expect(state.messages).toHaveLength(1));
    expect(state.messages[0]?.toolApprovalRequest).not.toHaveProperty('connectorAction');
    state.broker.close();
    await answer;
  });

  it.each(['throws', 'returns nothing'])(
    'keeps the restricted card when a summary %s',
    async (mode) => {
      const state = fixture();
      const summarize = vi.fn(() => {
        if (mode === 'throws') throw new Error('unreadable');
        return undefined;
      });
      state.broker.track(state.execution(), 'each-use', false, undefined, undefined, {
        requireExplicitApproval: true,
        connectorAction: summarize,
      });
      const answer = state.broker.ask({ agent: state.agent, toolName: 'bash', callId: 'call-1' });
      await vi.waitFor(() => expect(state.messages).toHaveLength(1));
      expect(summarize).toHaveBeenCalledExactlyOnceWith({ command: 'pwd && ls' });
      expect(state.messages[0]?.toolApprovalRequest?.connectorAction).toEqual({
        actions: [],
        omitted: 0,
        unavailable: true,
      });
      state.broker.close();
      expect(await answer).toBe('cancelled');
    },
  );
});
