import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolExecution } from '@deepseek-ai/dsh-tools';

import type { ChannelMessage, ChannelRecord } from '../src/channels/channel.js';
import type { ChannelStore } from '../src/channels/store.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { activityListPushSource } from '../src/push/source.js';
import type { SessionOwnership } from '../src/sessions/ownership.js';
import { ChannelToolApproval } from '../src/workspaces/tool-approval.js';
import { createFakeRosterDomain } from './roster-fixture.js';
import { bob, cleanup, fixture, masked } from './team-approvals-fixtures.js';

afterEach(cleanup);

const url = 'https://login.bank.example/transfer';
const browserAccess = { target: 'local', profile: 'private-profile' };

describe('browser approval card', () => {
  it('keeps the address and browser of the call the approval binds', async () => {
    const messages: ChannelMessage[] = [];
    const channel = { id: 'dm-ada', type: 'dm', botSlug: 'ada' } as ChannelRecord;
    const channels = {
      get: () => channel,
      appendMessage: vi.fn(async (_human: unknown, _id: string, message: ChannelMessage) => {
        messages.push(message);
        return message;
      }),
    } as unknown as ChannelStore;
    const ownership = {
      resolve: () => ({ sessionId: 's', botSlug: 'ada', rootRole: 'orchestrator' }),
    } as unknown as SessionOwnership;
    const agent = { session: { id: 's', header: { cwd: '/tmp' } } } as Agent;
    const broker = new ChannelToolApproval(channels, ownership);
    for (const [callId, access] of [
      ['one', browserAccess],
      ['two', undefined],
    ] as const) {
      broker.track(
        { agent, name: 'browser_open', callId, arguments: { url } } as unknown as ToolExecution,
        'operation',
        false,
        'browser',
        undefined,
        { authorizationScope: () => 'scope', browserAccess: access },
      );
      void broker.ask({ agent, toolName: 'browser_open', callId });
      await vi.waitFor(() => expect(messages.at(-1)?.toolApprovalRequest?.callId).toBe(callId));
    }
    expect(messages[0]?.toolApprovalRequest?.browserApproval).toEqual({
      ...browserAccess,
      address: {
        scheme: 'https',
        host: 'login.bank.example',
        registrable: 'bank.example',
        rest: '/transfer',
      },
    });
    expect(messages[1]?.toolApprovalRequest).not.toHaveProperty('browserApproval');
    broker.close();
  });

  it('keeps the address and profile from a member who sees the masked card', async () => {
    const f = fixture();
    await f.roster.attach(createFakeRosterDomain().facility);
    const message: ChannelMessage = {
      id: randomUUID(),
      at: new Date().toISOString(),
      author: { kind: 'bot', slug: 'alice-bot' },
      body: '请求批准执行 browser_open',
      toolApprovalRequest: {
        sessionId: 'session',
        callId: 'call',
        toolName: 'browser_open',
        role: 'orchestrator',
        cwd: '/',
        input: JSON.stringify({ url }),
        browserApproval: {
          target: 'local',
          profile: 'private-profile',
          address: { scheme: 'https', host: 'login.bank.example', rest: '/transfer' },
        },
      },
    };
    await f.channels.appendMessage(owner, f.group.id, message);
    f.active.push(message.id);
    const page = await f.invoke(bob, 'channelMessages', { channelId: f.group.id });
    masked(page, message.id);
    for (const read of [
      page,
      await f.invoke(bob, 'channelTimeline', { channelId: f.group.id }),
      f.attention.list(bob, { category: 'action' }),
      activityListPushSource(
        f.attention,
        () => 'Alice Bot',
        (channel, id) => f.channels.message(channel, id)?.toolApprovalRequest,
      ).pending(bob),
    ])
      for (const value of ['bank.example', 'private-profile', 'browserApproval'])
        expect(JSON.stringify(read)).not.toContain(value);
  });
});
