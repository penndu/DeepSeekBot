import { describe, expect, it } from 'vitest';

import { createHostClient } from '@botharness/host-client/client';
import { activityOf } from '@botharness/host-client/channel-activity';
import { approvalContent } from '@botharness/host-client/requests';
import { FakeHost } from '../../../packages/host-client/test/fake-host.js';
import { loadApprovalRules } from '../src/host/approval-records';
import { alwaysNote } from '../src/ui/approval-note';
import { ruleDetail, ruleTitle } from '../src/ui/chat/approval-records-text';
import { t } from '../src/ui/strings';

const gmail = { app: 'Gmail', action: 'Send email', verb: 'send-email', account: 'Work' };
const raw = (connectorRule?: unknown) => ({
  toolName: 'google_gmail_send',
  role: 'orchestrator',
  cwd: '/qa',
  input: '{}',
  allowAlways: false,
  connectorAction: {
    omitted: 0,
    actions: [{ service: 'gmail', app: 'Gmail', action: 'Send email', fields: [], other: 0 }],
  },
  ...(connectorRule === undefined ? {} : { connectorRule }),
});
const request = (connectorRule?: unknown) => approvalContent(raw(connectorRule))!;

describe('connector rules on the phone', () => {
  it('offers Always allow only with a readable list and shows it before the tap', () => {
    const offered = request({ actions: [gmail] });
    expect(offered.allowAlways).toBe(true);
    expect(alwaysNote(offered)).toContain(`Gmail · ${t.action.verb['send-email']} · Work`);
    for (const rule of [undefined, { actions: [] }, { actions: [{ app: 'Gmail' }] }, 'all']) {
      expect(request(rule).allowAlways).toBe(false);
      expect(alwaysNote(request(rule))).toBe(t.alwaysUnavailable);
    }
  });

  it('names why Always allow is off', () => {
    for (const reason of ['authority', 'once', 'too-long', 'unclear', 'policy', 'delegated']) {
      const content = approvalContent({ ...raw(), connectorRuleOff: reason })!;
      expect(content.allowAlways).toBe(false);
      expect(alwaysNote(content)).toBe(Reflect.get(t.alwaysOff, reason));
    }
    expect(alwaysNote(approvalContent({ ...raw(), connectorRuleOff: 'later' })!)).toBe(
      t.alwaysUnavailable,
    );
  });

  it('lists a rule by app, action and account', async () => {
    const fake = new FakeHost();
    const row = {
      id: 'rule',
      botSlug: 'ada',
      role: 'orchestrator',
      scopeKey: '[]',
      kind: 'exact',
      toolName: 'connector:GMAIL_SEND_EMAIL',
      input: '{}',
      createdAt: '2026-12-01T00:00:00Z',
      autoApprovedCount: 0,
    };
    fake.methods.set('toolApprovalRules', () => ({
      rules: [{ ...row, connector: { ...gmail, provider: 'google', identity: 'w@example.com' } }],
    }));
    const host = createHostClient({
      routes: ['https://studio.tailnet-example.ts.net'],
      credential: fake.credential,
      carrier: fake.carrier,
    });
    const [rule] = await loadApprovalRules(host, 'ada');
    expect(ruleTitle(rule!)).toBe(`Gmail · ${t.action.verb['send-email']}`);
    expect(ruleDetail(rule!).split('\n')[0]).toBe('Work (w@example.com) · Google');
  });

  it('reads the Auto-approved record’s names and drops a malformed one', () => {
    const message = (connector: unknown) =>
      activityOf({
        id: 'record',
        at: '2026-12-01T00:00:00Z',
        author: { kind: 'system' },
        body: '',
        toolAutoApproval: {
          botSlug: 'ada',
          sessionId: 's',
          callId: 'c',
          toolName: 'google_gmail_send',
          input: '',
          template: 'office',
          outcome: 'allowed',
          reason: 'Fine.',
          connector,
        },
      } as never);
    expect(message([gmail])).toMatchObject({ record: { connector: [gmail] } });
    expect(message(['Gmail'])).toBeUndefined();
  });
});
