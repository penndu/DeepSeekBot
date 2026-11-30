import { expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).comboboxPrimitives(),
);

import { BridgeCallError } from '../src/client/bridge.js';
import { zhTranslate as t } from '../src/client/locale.js';
import {
  isolationTexts,
  memberEngineChoice,
  memberEngineItems,
  modelErrorText,
} from '../src/client/member-engine-policy.js';
import { parseAuditRecord } from '../src/client/team-audit-bridge.js';
import { auditLabel } from '../src/client/team-audit.js';
import { parseTeamMode } from '../src/client/team-bridge.js';

const policy = (allowed: boolean, applies = true) => ({
  allowed,
  applies,
  blocked: applies && !allowed,
});
const team = (kind: 'owner' | 'member', memberEnginePolicy?: ReturnType<typeof policy>) =>
  parseTeamMode({
    enabled: true,
    isolation: 'enforced',
    ...(memberEnginePolicy === undefined ? {} : { memberEnginePolicy }),
    viewer: {
      kind,
      humanId: 'h',
      displayName: 'Viewer',
      owner: kind === 'owner',
      permissions: [],
      roleIds: [],
    },
  });

it('states the subscription limit for every isolation state and older Hosts', () => {
  const first = (isolation: 'trial' | 'enforced', value?: ReturnType<typeof policy>) =>
    isolationTexts({ isolation, memberEnginePolicy: value }, t)[0];
  expect(first('enforced', policy(false))).toContain('不能使用订阅账号');
  expect(first('enforced', policy(true))).toContain('除外');
  expect(first('enforced')).toContain('除外');
  expect(first('trial', policy(false, false))).toContain('还能改动');
  expect(first('trial')).toContain('还能改动');
  expect(first('trial', policy(false))).toContain('但不能使用订阅账号');
});

it('disables engine choices only for a member on a blocked Host', () => {
  const items = [
    { value: 'api', label: 'API', name: 'API', brand: undefined, model: 'api' },
    {
      value: 'engine',
      label: 'Engine',
      name: 'Engine',
      brand: undefined,
      engine: 'codex' as const,
      model: 'm',
    },
  ];
  const apply = (view: ReturnType<typeof team>) =>
    memberEngineItems(items, memberEngineChoice(view, t), t);
  expect(apply(team('owner', policy(false)))).toEqual(items);
  const blocked = apply(team('member', policy(false)));
  expect(blocked[0]).toEqual(items[0]);
  expect(blocked[1]).toMatchObject({ disabled: true, hint: '这台 Host 不允许成员的 Bot 使用' });
  expect(blocked[1]?.engineNote).toContain('找 Owner 开启');
  const open = apply(team('member', policy(true)))[1];
  expect(open?.disabled).toBeUndefined();
  expect(open?.engineNote).toContain('不受隔离');
});

it('maps the Host refusal by code and viewer', () => {
  const refusal = new BridgeCallError('engine-member-unisolated', 'raw');
  expect(modelErrorText(t, refusal, false)).toContain('找 Owner 开启');
  expect(modelErrorText(t, refusal, true)).toContain('Team 工作台');
  expect(modelErrorText(t, new Error('other'), false)).toBe('other');
});

it('lists Owner changes to the switch in the view log', () => {
  const row = (allowed: boolean) =>
    parseAuditRecord({
      auditId: 'a',
      at: 'now',
      viewerName: 'Owner',
      kind: 'host-setting',
      objectId: 'allow-unisolated-member-engines',
      objectName: 'Setting',
      reason: JSON.stringify({ previous: !allowed, allowed }),
    })!;
  expect(row(true).reason).toBeUndefined();
  expect(auditLabel(t, row(true))).toBe('Owner 允许了成员的 Bot 使用订阅账号');
  expect(auditLabel(t, row(false))).toBe('Owner 停止了成员的 Bot 使用订阅账号');
});
