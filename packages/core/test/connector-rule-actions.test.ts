import { describe, expect, it } from 'vitest';

import { composioRuleActions, googleRuleActions } from '../src/connectors/rule-actions.js';
import { ConnectorCallRules } from '../src/workspaces/connector-approval-rules.js';
import { BATCH, connectorFixture } from './connector-approval-fixtures.js';

const accounts = [
  { accountId: 'a', service: 'gmail', label: 'Work', externalId: 'ca_a', access: 'write' as const },
  { accountId: 'b', service: 'gmail', label: 'Home', externalId: 'ca_b', access: 'read' as const },
];
const actions = (...tools: unknown[]) =>
  composioRuleActions(
    { tools },
    {
      services: ['gmail'],
      accounts,
      appName: () => ' Gmail​ ',
      authority: (accountId) => `authority-${accountId}`,
    },
  );
const send = (extra: Record<string, unknown> = {}) => ({
  tool_slug: 'GMAIL_SEND_EMAIL',
  account: 'Work',
  ...extra,
});

describe('the actions one connector rule list names', () => {
  it('holds each action and account that would ask, once', () => {
    expect(
      actions(send(), send({ arguments: {} }), {
        tool_slug: 'GMAIL_LIST_THREADS',
        account: 'Home',
      }),
    ).toEqual([
      {
        provider: 'composio',
        slug: 'GMAIL_SEND_EMAIL',
        accountId: 'a',
        authority: 'authority-a',
        app: 'Gmail�',
        action: 'Send email',
        verb: 'send-email',
        account: 'Work',
      },
    ]);
    expect(actions({ tool_slug: 'GMAIL_LIST_THREADS', account: 'Home' })).toBeUndefined();
  });

  it.each([
    ['arguments as text', [send({ arguments: '{}' })]],
    ['arguments as a list', [send({ arguments: [] })]],
    ['null arguments', [send({ arguments: null })]],
    ['a read-only account', [send({ account: 'Home' })]],
    ['an unclear account beside a clear one', [send(), send({ account: 'boss' })]],
    ['an unclear account on a read', [send(), { tool_slug: 'GMAIL_LIST_THREADS' }]],
    ['another service', [send(), { tool_slug: 'SLACK_SEND_MESSAGE' }]],
    ['no tools', []],
    ['an unreadable entry', [send(), null]],
  ])('is absent for %s', (_name, tools) => {
    expect(actions(...tools)).toBeUndefined();
  });

  it('knows only the own-client Google tools that ask', () => {
    const account = { accountId: 'g', label: 'Work' };
    expect(googleRuleActions('google_gmail_send', account, () => 'x')).toHaveLength(1);
    expect(googleRuleActions('google_gmail_search', account, () => 'x')).toBeUndefined();
    expect(googleRuleActions('toString', account, () => 'x')).toBeUndefined();
    expect(googleRuleActions('google_gmail_send', account, () => undefined)).toBeUndefined();
  });

  it('never lets a Bot caller save, with or without Team authority', () => {
    const bot = { humanId: 'local-human', caller: 'bot' as const };
    const alone = new ConnectorCallRules(undefined, undefined, () => undefined);
    expect(alone.maySave({ humanId: 'local-human' }, 'ada', BATCH)).toBe(true);
    expect(alone.maySave(bot, 'ada', BATCH)).toBe(false);
    const missing = new ConnectorCallRules(
      undefined,
      { requireRequest: () => undefined, decider: () => ({ humanId: 'x' }) },
      () => undefined,
    );
    expect(missing.maySave({ humanId: 'local-human' }, 'ada', BATCH)).toBe(false);
  });

  it('has no account authority without an active account, a lasting write grant and consent', async () => {
    const f = connectorFixture();
    try {
      const work = f.add('Work');
      const authority = () => f.service.ruleAuthority('ada', work);
      expect(authority()).toBeUndefined();
      f.service.grantOnce('ada', 'main', work, 'write');
      expect(authority()).toBeUndefined();
      f.service.grant('ada', work, 'read');
      expect(authority()).toBeUndefined();
      f.service.grant('ada', work, 'write');
      expect(authority()).toMatch(/^[a-f0-9]{64}$/u);
      expect(f.service.ruleAuthority('grace', work)).toBeUndefined();
      for (const status of ['pending', 'expired', 'failed'] as const) {
        f.store.updateAccount(work, { status });
        expect(authority()).toBeUndefined();
      }
      const google = f.store.createAccount({
        provider: 'google',
        service: 'google_workspace',
        label: 'G',
        externalId: '1',
      }).accountId;
      f.store.updateAccount(google, { status: 'active', access: 'read' });
      f.service.grant('ada', google, 'write');
      expect(f.service.ruleAuthority('ada', google)).toBeUndefined();
      f.store.updateAccount(google, { status: 'active', access: 'write' });
      expect(f.service.ruleAuthority('ada', google)).toBeDefined();
    } finally {
      await f.close();
    }
  });
});
