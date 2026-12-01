import type { Agent } from '@deepseek-ai/dsh-agent';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountGoogleTools } from '../src/features/connectors/google-tools.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { connectorFixture } from './connector-approval-fixtures.js';

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

const mail = { to: 'ann@example.com', subject: 'Renewal', body: 'Hi' };

function fixture() {
  const f = connectorFixture({ fullAccess: () => true });
  const addGoogle = (label: string, access: 'read' | 'write' = 'write') => {
    const account = f.store.createAccount({
      provider: 'google',
      service: 'google_workspace',
      label,
      externalId: `sub-${label}`,
    });
    f.store.updateAccount(account.accountId, {
      status: 'active',
      identity: `${label}@example.com`,
      access,
    });
    return account.accountId;
  };
  const sent = vi.fn<(accountId: string) => void>();
  const hook: { beforeSend?: () => void } = {};
  vi.spyOn(f.service.google, 'call').mockImplementation(async (input) => {
    input.authorize();
    hook.beforeSend?.();
    input.authorize();
    const finish = input.claim?.();
    sent(input.accountId);
    finish?.();
    return {};
  });
  const tools = new Map<string, ToolDefinition>();
  const agent = {
    id: 'main',
    session: { id: 'main', header: { cwd: '/project' }, snapshotEvents: () => [] },
  } as unknown as Agent;
  const stop = mountGoogleTools({
    agentCtx: {
      tools: {
        register(tool) {
          tools.set(tool.name, tool);
          return () => {
            if (tools.get(tool.name) === tool) tools.delete(tool.name);
          };
        },
      },
    },
    botSlug: 'ada',
    scope: { sessionId: 'main' },
    live: () => true,
    service: f.service,
    approval: () => f.broker,
  });
  cleanup.push(stop, f.close);
  let calls = 0;
  const call = async (name: string, args: Record<string, unknown> = mail) => {
    const tool = tools.get(name);
    if (tool === undefined) throw new Error(`Tool unavailable: ${name}`);
    const callId = ToolCallId(`google-${(calls += 1)}`);
    return tool
      .execute(args, {
        callId,
        rootCallId: callId,
        token: Symbol('call') as ToolRunContext['token'],
        name,
        arguments: args,
        agent,
        signal: new AbortController().signal,
        deferContext() {},
        concludeTurn() {},
      })
      .then(
        () => 'ran',
        (error: unknown) => error as Error,
      );
  };
  return { ...f, addGoogle, sent, hook, call };
}

async function asks(f: ReturnType<typeof fixture>, result: Promise<unknown>) {
  const before = f.sent.mock.calls.length;
  const request = await f.card();
  await f.decide('rejected');
  expect(await result).toBeInstanceOf(Error);
  expect(f.sent).toHaveBeenCalledTimes(before);
  return request;
}

describe('Always allow for own-client Google tools', () => {
  it('covers one tool with one account under its own rule, despite Full Access', async () => {
    const f = fixture();
    const work = f.addGoogle('Work');
    f.service.grant('ada', work, 'write');
    const first = f.call('google_gmail_send');
    const request = await f.card();
    expect(request).toMatchObject({
      allowAlways: false,
      connectorRule: {
        actions: [
          {
            app: 'Gmail',
            action: 'Send email',
            verb: 'send-email',
            account: 'Work',
            provider: 'google',
            identity: 'Work@example.com',
          },
        ],
      },
    });
    expect(await f.decide('allowed-always-tool')).toBe(true);
    expect(await first).toBe('ran');
    expect(f.live()).toMatchObject([{ toolName: 'connector:google_gmail_send' }]);
    expect(await f.call('google_gmail_send', { ...mail, body: 'Other' })).toBe('ran');
    await asks(f, f.call('google_gmail_draft'));
    await asks(
      f,
      f.call('google_calendar_create_event', {
        summary: 'Plan',
        start: '2026-12-01T09:00:00Z',
        end: '2026-12-01T10:00:00Z',
      }),
    );
    const home = f.addGoogle('Home');
    f.service.grant('ada', home, 'write');
    await asks(f, f.call('google_gmail_send', { ...mail, account: 'Home' }));
    expect(await f.call('google_gmail_send', { ...mail, account: 'Work' })).toBe('ran');
    expect(f.sent.mock.calls).toEqual([[work], [work], [work]]);
  });

  it('never shares a rule with the Composio action of the same name', async () => {
    const f = fixture();
    const work = f.addGoogle('Work');
    f.service.grant('ada', work, 'write');
    const first = f.call('google_gmail_send');
    await f.decide('allowed-always-tool');
    await first;
    const composio = f.add('Work', 'gmail');
    f.service.grant('ada', composio, 'write');
    const result = f.invoke({ tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: mail }] });
    await f.card();
    await f.decide('rejected');
    expect(await result).toBeInstanceOf(Error);
  });

  it.each([
    [
      'the grant is lowered and raised',
      (f: ReturnType<typeof fixture>, id: string) => {
        f.service.grant('ada', id, 'read');
        f.service.grant('ada', id, 'write');
      },
    ],
    [
      'Google consent is lowered and raised',
      (f: ReturnType<typeof fixture>, id: string) => {
        f.store.updateAccount(id, { status: 'active', access: 'read' });
        f.store.updateAccount(id, { status: 'active', access: 'write' });
      },
    ],
    [
      'the sign-in expires and recovers',
      (f: ReturnType<typeof fixture>, id: string) => {
        f.store.updateAccount(id, { status: 'expired' });
        f.store.updateAccount(id, { status: 'active' });
      },
    ],
  ])('stops when %s', async (_name, change) => {
    const f = fixture();
    const work = f.addGoogle('Work');
    f.service.grant('ada', work, 'write');
    const first = f.call('google_gmail_send');
    await f.decide('allowed-always-tool');
    await first;
    change(f, work);
    expect(f.live()).toEqual([]);
    await asks(f, f.call('google_gmail_send'));
  });

  it.each([
    [
      'the rule is revoked',
      (f: ReturnType<typeof fixture>) => {
        for (const rule of f.live()) f.core.toolRules.revoke('ada', rule.id);
      },
    ],
    [
      'access is lowered',
      (f: ReturnType<typeof fixture>, id: string) => {
        f.service.grant('ada', id, 'read');
      },
    ],
  ])('does not send when %s after the answer', async (_name, change) => {
    const f = fixture();
    const work = f.addGoogle('Work');
    f.service.grant('ada', work, 'write');
    const first = f.call('google_gmail_send');
    await f.decide('allowed-always-tool');
    await first;
    f.service.grantOnce('ada', 'main', work, 'write');
    f.hook.beforeSend = () => change(f, work);
    expect(await f.call('google_gmail_send')).toBeInstanceOf(Error);
    expect(f.sent).toHaveBeenCalledOnce();
  });

  it('never offers a lasting rule for a one-time grant and uses it up', async () => {
    const f = fixture();
    const work = f.addGoogle('Work');
    f.service.grantOnce('ada', 'main', work, 'write');
    const result = f.call('google_gmail_send');
    const request = await f.card();
    expect(request).not.toHaveProperty('connectorRule');
    expect(
      await f.broker.decide(OWNER_HUMAN_CONTEXT, 'ada', request.messageId, 'allowed-always-tool'),
    ).toBe(false);
    await f.decide('allowed-once');
    expect(await result).toBe('ran');
    expect(f.service.onceGrants('ada')).toEqual([]);
    expect(f.rules()).toEqual([]);
  });
});
