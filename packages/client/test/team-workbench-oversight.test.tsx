// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import { BridgeCallError, type BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import { TeamWorkbench } from '../src/client/team-workbench.js';
import { TeamOwnerPasswordDialog } from '../src/client/team-settings.js';
import {
  resolveSection,
  visibleSections,
  type TeamSectionId,
} from '../src/client/team-workbench/sections.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

function viewOf(permissions: readonly string[], owner = false) {
  return {
    ...fakeTeamMode({
      kind: owner ? 'owner' : 'member',
      humanId: owner ? 'owner' : 'ann',
      permissions: [...permissions],
    }),
    enabled: true,
    ownerPasswordSet: true,
  };
}

function ids(permissions: readonly string[], focused?: TeamSectionId): readonly string[] {
  return visibleSections({
    view: viewOf(permissions),
    roles: [],
    members: [],
    ...(focused === undefined ? {} : { focused }),
  }).map((section) => section.id);
}

it.each([
  ['usage.view', 'usage'],
  ['audit.view', 'audit'],
  ['privateContent.view', 'privateContent'],
])('shows a member with %s only that oversight page', (permission, id) => {
  const oversight = ids([permission]).filter((item) =>
    ['usage', 'audit', 'privateContent'].includes(item),
  );
  expect(oversight).toEqual([id]);
});

it('hides oversight while Team mode is off and shows the Owner all of it when on', () => {
  const on = viewOf([], true);
  const list = (enabled: boolean) =>
    visibleSections({ view: { ...on, enabled }, roles: [], members: [] }).map((item) => item.id);
  expect(list(true)).toEqual(
    expect.arrayContaining(['spaces', 'usage', 'audit', 'privateContent']),
  );
  for (const id of ['spaces', 'usage', 'audit', 'privateContent'])
    expect(list(false)).not.toContain(id);
});

it('shows Bots and Channels only to people who can manage something there', () => {
  expect(ids(['dm.humans'])).toEqual(['spaces']);
  for (const permission of [
    'bots.manageAll',
    'bots.manageGrants',
    'bots.createPrivate',
    'bots.createPublic',
    'im.bind',
    'members.manage',
    'roles.manage',
    'privateContent.view',
  ])
    expect(ids([permission]), permission).toContain('bots');
  for (const permission of [
    'channels.manageAll',
    'channels.create',
    'members.manage',
    'roles.manage',
    'privateContent.view',
  ])
    expect(ids([permission]), permission).toContain('channels');
  expect(ids(['channels.manageAll'])).not.toContain('bots');
  expect(ids(['im.bind'])).not.toContain('channels');
});

it('keeps a Bot or Channel reachable when something links straight to it', () => {
  expect(ids(['dm.humans'], 'channels')).toContain('channels');
  expect(
    resolveSection({ view: viewOf([]), roles: [], members: [], focused: 'bots' }, 'bots')?.id,
  ).toBe('bots');
});

const role = (roleId: string, builtin: string | null) => ({
  roleId,
  name: roleId,
  builtin,
  permissions: [],
  denied: [],
  models: { kind: 'all' },
  memberCount: 1,
  policy: [],
  policyRevision: 1,
  revision: 1,
});
const roles = [role('member', 'member'), role('leads', null)];
const owner = {
  humanId: 'owner',
  username: 'owner',
  displayName: 'Owner',
  status: 'active',
  owner: true,
  roleIds: [],
};
const bob = {
  humanId: 'bob',
  username: 'bob',
  displayName: 'Bob',
  status: 'active',
  owner: false,
  roleIds: ['member'],
};

function teamHost(enabled = true) {
  let view = {
    ...viewOf([], true),
    enabled,
    memberUrls: ['https://a.test/team/', 'https://b.test/team/'],
  };
  const answers: Record<string, (args: Record<string, unknown>) => unknown> = {
    teamMode: () => view,
    roles: () => roles,
    permissionCatalog: () => [{ id: 'usage.view', group: 'oversight' }],
    members: () => [owner, bob],
    pairingRequests: () => ({ requests: [], count: 0 }),
    memberPermissions: () => ({ humanId: 'bob', owner: false, active: true, permissions: [] }),
    memberDevices: () => [],
    memberRolesSet: () => null,
    usageMembers: () => ({ members: [], legacy: false }),
    auditLog: () => ({ records: [] }),
    privateObjects: () => [],
    spaces: () => [],
    spaceAudience: () => ({ roles: [], members: [] }),
    roleBotScope: () => ({ kind: 'all', bots: [] }),
    roleChannels: (args) => ({ roleId: args['roleId'], channels: [] }),
    modelCatalog: () => ({ models: [] }),
    roleCreate: () => ({ role: role('new', null) }),
    teamOwnerPasswordSet: () => view,
    teamModeSet: (args) => (view = { ...view, enabled: args['enabled'] === true }),
  };
  return vi.fn<BridgeCall>(async (method, args) => {
    const answer = answers[method];
    if (answer === undefined)
      return { ok: false, error: { code: 'unexpected', message: method, details: {} } };
    return { ok: true, value: answer(args as Record<string, unknown>) };
  });
}

const query = <T extends HTMLElement = HTMLButtonElement>(selector: string): T => {
  const node = document.querySelector<T>(selector);
  if (node === null) throw new Error(`Missing ${selector}`);
  return node;
};
const click = (selector: string) => act(async () => query(selector).click());

async function open(id: string, enabled = true) {
  const call = teamHost(enabled);
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await click(`[data-team-nav="${id}"]`);
  return call;
}

it.each([
  ['spaces', '[data-team-row="shared-spaces"]'],
  ['usage', '[data-team-row="usage-period"]'],
  ['audit', '[data-team-row="audit-verify"]'],
  ['privateContent', '[data-team-row="private-content"]'],
])('opens %s in the workbench', async (id, row) => {
  await open(id);
  expect(query<HTMLElement>(`[data-team-page="${id}"] ${row}`)).not.toBeNull();
});

it('manages a member from their detail page', async () => {
  const call = await open('members');
  await click('[data-team-member="bob"]');
  await click('[data-team-member-manage="bob"]');
  expect(query<HTMLElement>('[data-member-actions="bob"]')).not.toBeNull();
  expect(call.mock.calls.map(([method]) => method)).toContain('memberDevices');
});

it('still lists members to manage while Team mode is off', async () => {
  await open('members', false);
  expect(query<HTMLElement>('[data-team-row="mode"]')).not.toBeNull();
  expect(document.querySelector('[data-team-invite-member]')).toBeNull();
  await click('[data-team-member="bob"]');
  await click('[data-team-member-manage="bob"]');
  expect(query<HTMLElement>('[data-member-actions="bob"]')).not.toBeNull();
});

it('creates and edits internal roles', async () => {
  await open('roles');
  await click('[data-team-role-new]');
  expect(document.body.textContent).toContain(zhTranslate('team.roles.newTitle'));
  await act(async () =>
    [...document.querySelectorAll('button')]
      .find((node) => node.textContent === zhTranslate('common.cancel'))!
      .click(),
  );
  await click('[data-team-role="leads"]');
  await click('[data-team-role-edit="leads"]');
  expect(document.body.textContent).toContain(
    zhTranslate('team.roles.editTitle', { name: 'leads' }),
  );
});

it('lets the Owner change the Owner password from member settings', async () => {
  await open('members');
  await click('[data-team-member-settings-open]');
  await click('[data-team-owner-password]');
  expect(document.querySelectorAll('input[type="password"]').length).toBeGreaterThan(0);
});

async function submitOwnerPassword(error: Error): Promise<void> {
  await act(async () => {
    root.render(
      <TeamOwnerPasswordDialog
        t={zhTranslate}
        hasPassword={false}
        thenEnable
        onCancel={vi.fn()}
        onSubmit={vi.fn().mockRejectedValue(error)}
      />,
    );
  });
  for (const input of document.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
        input,
        '482319760584',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  await click('button[type="submit"]');
}

const diagnoseButton = () =>
  [...document.querySelectorAll('button')].find(
    (button) => button.textContent === zhTranslate('team.password.diagnose'),
  );

it('offers diagnostics instead of a bare retry when the Owner password save fails unexpectedly', async () => {
  await submitOwnerPassword(new BridgeCallError('internal', 'private host error'));
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    zhTranslate('team.password.saveFailed'),
  );
  expect(document.body.textContent).not.toContain(zhTranslate('team.error.generic'));
  await act(async () => diagnoseButton()?.click());
  expect(document.body.textContent).toContain(zhTranslate('team.password.diagnoseTitle'));
  expect(document.body.textContent).toContain(
    zhTranslate('team.password.possibleCause', { code: 'internal' }),
  );
  for (const key of [
    'feedback.download',
    'connectionDiagnostic.logs',
    'connectionDiagnostic.prompt',
    'connectionDiagnostic.report',
  ] as const)
    expect(document.body.textContent).toContain(zhTranslate(key));
  expect(document.body.textContent).not.toContain('private host error');
});

it('names the reason when the Host refuses the Owner password', async () => {
  await submitOwnerPassword(new BridgeCallError('password-weak', 'weak'));
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    zhTranslate('team.error.passwordWeak'),
  );
  expect(diagnoseButton()).toBeUndefined();
});

it('lists every address members can sign in at', async () => {
  await open('members');
  await click('[data-team-member-settings-open]');
  const address = query<HTMLElement>('[data-team-row="address"]');
  expect(address.textContent).toContain('https://a.test/team/');
  expect(address.textContent).toContain('https://b.test/team/');
});

it('creates and edits internal roles while Team mode is off, without live resources', async () => {
  const call = await open('roles', false);
  await click('[data-team-role-new]');
  expect(document.body.textContent).toContain(zhTranslate('team.roles.newTitle'));
  await act(async () =>
    [...document.querySelectorAll('button')]
      .find((node) => node.textContent === zhTranslate('common.cancel'))!
      .click(),
  );
  await click('[data-team-role="leads"]');
  expect(document.querySelector('[data-team-role-edit="leads"]')).not.toBeNull();
  const called = call.mock.calls.map(([method]) => method);
  expect(called).not.toContain('roleChannels');
  expect(called).not.toContain('roleBotScope');
});

it.each([true, false])(
  'shows internal roles to the people Settings showed them to, Team mode on: %s',
  (enabled) => {
    const seen = (permissions: readonly string[]) =>
      visibleSections({
        view: { ...viewOf(permissions), enabled },
        roles: roles as never,
        members: [],
      }).some((section) => section.id === 'roles');
    expect(seen(['roles.manage'])).toBe(true);
    expect(seen(['members.manage'])).toBe(true);
    expect(seen(['bots.manageAll'])).toBe(false);
  },
);

it('keeps roles read-only for someone who manages members but not roles', async () => {
  const call = teamHost(true);
  const base = call.getMockImplementation()!;
  call.mockImplementation(async (method, args, signal) =>
    method === 'teamMode'
      ? { ok: true, value: viewOf(['members.manage']) }
      : base(method, args, signal),
  );
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await click('[data-team-nav="roles"]');
  await click('[data-team-role="leads"]');
  expect(document.querySelector('[data-team-role-new]')).toBeNull();
  expect(document.querySelector('[data-team-role-edit]')).toBeNull();
  const choices = document.querySelectorAll<HTMLButtonElement>(
    '[data-team-capability] [role="tab"]',
  );
  expect(choices.length).toBeGreaterThan(0);
  expect([...choices].every((choice) => choice.disabled)).toBe(true);
});
