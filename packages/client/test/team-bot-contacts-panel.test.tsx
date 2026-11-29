// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  ExternalContact,
  ExternalContactBot,
} from '@botharness/host-protocol/external-contacts';
import type { HostExternalRole } from '@botharness/host-protocol/external-roles';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import {
  BotContactsPanel,
  OpenInTeamButton,
  createBotContactsPanel,
  registerBotContactsPanel,
} from '../src/client/team-workbench/bot-contacts-panel.js';
import { contactPairings } from '../src/client/team-workbench/bot-contacts-model.js';
import { ExternalContactsSection } from '../src/client/team-workbench/external-contacts-section.js';
import {
  consumeTeamSectionRequests,
  openTeamWorkbenchSection,
} from '../src/client/team-workbench/section-request.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

const attention = vi.hoisted(() => ({
  listeners: new Set<() => void>(),
  roster: new Set<() => void>(),
}));
vi.mock('../src/client/messaging-defaults-live.js', async (load) => ({
  ...(await load<typeof import('../src/client/messaging-defaults-live.js')>()),
  observeHumanAttention: (refresh: () => void) => {
    attention.listeners.add(refresh);
    return () => attention.listeners.delete(refresh);
  },
  subscribeMessagingDefaults: (changed: () => void) => {
    attention.roster.add(changed);
    return () => attention.roster.delete(changed);
  },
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
  host.remove();
  attention.listeners.clear();
  attention.roster.clear();
});

const LARK = 'a'.repeat(64);
const PAIRING = '00000000-0000-4000-8000-0000000000a1';
const REQUEST = '00000000-0000-4000-8000-000000000001';
const BINDING = '00000000-0000-4000-8000-0000000000b1';

const bots = [
  { slug: 'support', displayName: '客服助手' },
  { slug: 'sales', displayName: '销售助手' },
];

function role(overrides: Partial<HostExternalRole> = {}): HostExternalRole {
  return {
    id: 'regulars',
    name: '老客户',
    botScope: { kind: 'all' },
    behavior: '',
    policy: [],
    capabilities: [],
    deniedCapabilities: [],
    revision: 1,
    ...overrides,
  };
}

function bot(slug: string, overrides: Partial<ExternalContactBot> = {}): ExternalContactBot {
  return {
    slug,
    status: 'paired',
    roleIds: ['regulars'],
    canSpeak: true,
    personBlocked: false,
    hasLegacyBlock: false,
    ...overrides,
  };
}

function contact(blocked: ReadonlyMap<string, boolean>): ExternalContact {
  return {
    id: LARK,
    platform: 'feishu',
    workspaceId: null,
    actorId: 'ou_ann',
    name: 'Ann',
    bots: ['support', 'sales'].map((slug) => {
      const person = blocked.get(`${LARK}:${slug}`) === true;
      return bot(slug, {
        personBlocked: person,
        status: person ? 'blocked' : 'paired',
        canSpeak: !person,
      });
    }),
    accessibleBotSlugs: ['sales', 'support'],
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await act(async () => Promise.resolve());
}

function find(selector: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
}

function status(selector: string): string | undefined {
  return find(`${selector} [data-external-contact-status]`).dataset['externalContactStatus'];
}

function fakeHost({
  viewer: initialViewer = {},
  ownerHumanId = 'owner',
  enabled = true,
  refuseExceptions = false,
}: {
  viewer?: Parameters<typeof fakeTeamMode>[0];
  ownerHumanId?: string;
  enabled?: boolean;
  refuseExceptions?: boolean;
} = {}) {
  let viewer: NonNullable<Parameters<typeof fakeTeamMode>[0]> = initialViewer;
  let refusing = refuseExceptions;
  const blocks = new Map<string, boolean>();
  const writes: { method: string; args: unknown }[] = [];
  const queries: unknown[] = [];
  let pending = [
    {
      id: REQUEST,
      reference: 'K7Q2',
      botSlug: 'support',
      bindingId: BINDING,
      accountName: '客服飞书',
      actorId: 'ou_bob',
      actorName: 'Bob',
      conversationId: 'oc_1',
      conversationKind: 'dm',
      createdAt: '2026-11-29T01:00:00.000Z',
      expiresAt: '2026-11-30T01:00:00.000Z',
      revision: 1,
      status: 'pending',
      platform: 'feishu',
      crossApp: false,
    },
  ];
  let pairingRevision = 2;
  const call = vi.fn<BridgeCall>(async (method, args) => {
    if (method === 'teamMode') return { ok: true, value: { ...fakeTeamMode(viewer), enabled } };
    if (method === 'botAccessRoles')
      return {
        ok: true,
        value: {
          slug: args['slug'],
          displayName: '客服助手',
          audience: 'private',
          ownerHumanId,
          availableToMembers: false,
          roles: [],
          invitedMembers: [],
        },
      };
    if (method === 'list') return { ok: true, value: { bots } };
    if (method === 'externalRoles')
      return { ok: true, value: { roles: [role(), role({ id: 'vip', name: '贵宾' })] } };
    if (method === 'externalContacts') {
      const query = args['query'] as { botSlugs?: string[]; status?: string };
      queries.push(query);
      const selected = query.botSlugs?.length ? query.botSlugs : ['support', 'sales'];
      const item = contact(blocks);
      const shown = { ...item, bots: item.bots.filter((b) => selected.includes(b.slug)) };
      const keep =
        !query.status ||
        query.status === 'all' ||
        shown.bots.some((b) => b.status === query.status);
      return { ok: true, value: { contacts: keep ? [shown] : [] } };
    }
    if (method === 'externalContactBlock') {
      const input = args['input'] as { slug: string; contactId: string; blocked: boolean };
      writes.push({ method, args: input });
      blocks.set(`${input.contactId}:${input.slug}`, input.blocked);
      return { ok: true, value: { blocked: input.blocked } };
    }
    if (method === 'pairingRequests') {
      queries.push({ requests: args['botSlugs'] });
      return { ok: true, value: { requests: pending, count: pending.length } };
    }
    if (method === 'messagingSnapshot')
      return {
        ok: true,
        value: {
          accounts: [],
          grants: [],
          intents: [],
          identities: [{ id: BINDING, platform: 'feishu', botSlug: 'support' }],
          pairings: [
            {
              id: PAIRING,
              botSlug: 'support',
              bindingId: BINDING,
              accountName: '客服飞书',
              actorId: 'ou_ann',
              status: 'approved',
              purpose: 'conversation',
              roleId: 'regulars',
              capabilities: [],
              permissionExceptions: { allow: ['reject'], deny: [] },
              revision: pairingRevision,
            },
          ],
        },
      };
    if (method === 'pairingReview') {
      writes.push({ method, args });
      const input = args['input'] as { id: string; kind: string };
      if (input.kind === 'approve' || input.kind === 'reject')
        pending = pending.filter((item) => item.id !== input.id);
      pairingRevision += 1;
      return {
        ok: true,
        value: {
          pairing: {
            id: input.id,
            botSlug: args['slug'],
            capabilities: [],
            revision: pairingRevision,
          },
          otherBotSlugs: [],
        },
      };
    }
    if (method === 'senderAccess') {
      if (refusing)
        return { ok: false, error: { code: 'pairing-stale', message: 'stale', details: {} } };
      writes.push({ method, args });
      pairingRevision += 1;
      return { ok: true, value: {} };
    }
    if (method === 'botInternalMembers')
      return {
        ok: true,
        value: {
          slug: args['slug'],
          displayName: '客服助手',
          dmMembers: [{ humanId: 'bob', displayName: 'Bob Member' }],
          recentInteractions: [],
          channels: [{ channelId: 'c1', name: '销售群', type: 'group' }],
        },
      };
    return { ok: false, error: { code: 'unexpected', message: method, details: {} } };
  });
  return {
    call,
    writes,
    queries,
    blocks,
    setViewer: (next: NonNullable<Parameters<typeof fakeTeamMode>[0]>) => {
      viewer = next;
    },
    acceptExceptions: () => {
      refusing = false;
    },
  };
}

async function renderPanel(call: BridgeCall, openTeam = vi.fn()): Promise<void> {
  await act(async () =>
    root.render(
      <BotContactsPanel call={call} t={zhTranslate} slug="support" openTeam={openTeam} />,
    ),
  );
  await settle();
}

async function chooseMenu(trigger: string, name: string): Promise<void> {
  await act(async () => find(`${trigger} button[aria-haspopup="menu"]`).click());
  await settle();
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((node) =>
    node.textContent?.includes(name),
  );
  if (!item) throw new Error(`Missing ${name}`);
  await act(async () => item.click());
  await settle();
}

it('registers a current-Bot panel on the right that waits for a Bot DM', async () => {
  const { call } = fakeHost();
  const panel = createBotContactsPanel(call, zhTranslate, vi.fn());
  expect(panel).toMatchObject({
    scope: 'channel',
    binding: 'current-bot',
    defaultPosition: { zone: 'right' },
    title: '联系人',
  });
  const Body = panel.component;
  await act(async () =>
    root.render(<Body channel={{ id: 'g1', type: 'group', botSlug: undefined }} />),
  );
  expect(host.textContent).toContain('打开一个 Bot 的私聊后');
});

it('shows the panel only to people who can manage that Bot', async () => {
  const stranger = fakeHost({ viewer: { kind: 'member', humanId: 'ann', permissions: [] } });
  await renderPanel(stranger.call);
  expect(document.querySelector('[data-bot-contacts-denied]')).not.toBeNull();
  expect(stranger.call.mock.calls.map(([method]) => method)).not.toContain('externalContacts');

  const otherOwner = fakeHost({
    viewer: { kind: 'member', humanId: 'ann', permissions: ['im.bind'] },
    ownerHumanId: 'bob',
  });
  await renderPanel(otherOwner.call);
  expect(document.querySelector('[data-bot-contacts-denied]')).not.toBeNull();

  const binder = fakeHost({
    viewer: { kind: 'member', humanId: 'ann', permissions: ['im.bind'] },
    ownerHumanId: 'ann',
  });
  await renderPanel(binder.call);
  expect(document.querySelector('[data-bot-contacts-denied]')).toBeNull();
  expect(find('[data-bot-contacts-owner-only]').textContent).toContain('只有 Host 所有者');
  expect(document.querySelector(`[data-bot-contact-role-open]`)).toBeNull();
  expect(binder.call.mock.calls.map(([method]) => method)).not.toContain('pairingRequests');
  expect(status(`[data-external-contact="${LARK}"]`)).toBe('paired');

  await act(async () => root.render(<div />));
  await act(async () =>
    root.render(
      <OpenInTeamButton call={stranger.call} t={zhTranslate} slug="support" openTeam={vi.fn()} />,
    ),
  );
  await settle();
  expect(document.querySelector('[data-bot-contacts-open-team]')).toBeNull();
});

it('writes the same block record as the Team contacts page, both ways', async () => {
  const { call, writes, blocks } = fakeHost();
  await renderPanel(call);

  await act(async () => find('[data-external-contact-block="support"]').click());
  await act(async () => find('[role="dialog"] button[type="submit"]').click());
  await settle();
  expect(writes).toEqual([
    {
      method: 'externalContactBlock',
      args: { slug: 'support', contactId: LARK, blocked: true },
    },
  ]);
  expect(status(`[data-bot-contacts] [data-external-contact="${LARK}"]`)).toBe('blocked');

  await act(async () => root.render(<div />));
  await act(async () => root.render(<ExternalContactsSection call={call} t={zhTranslate} />));
  await settle();
  expect(status('[data-external-contact-bot="support"]')).toBe('blocked');
  expect(status('[data-external-contact-bot="sales"]')).toBe('paired');
  await act(async () => find('[data-external-contact-unblock="support"]').click());
  await settle();
  expect(writes.at(-1)).toEqual({
    method: 'externalContactBlock',
    args: { slug: 'support', contactId: LARK, blocked: false },
  });
  expect(blocks.get(`${LARK}:support`)).toBe(false);

  await act(async () => root.render(<div />));
  await renderPanel(call);
  expect(status(`[data-bot-contacts] [data-external-contact="${LARK}"]`)).toBe('paired');
  expect(document.querySelector('[data-external-contact-block="support"]')).not.toBeNull();
});

it('filters this Bot’s contacts by status', async () => {
  const { call, queries } = fakeHost();
  await renderPanel(call);
  expect(queries).toContainEqual({ botSlugs: ['support'], status: 'all' });
  const blocked = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
    (node) => node.textContent === '已屏蔽',
  );
  await act(async () => blocked?.click());
  await settle();
  expect(queries.at(-1)).toEqual({ botSlugs: ['support'], status: 'blocked' });
  expect(document.querySelector('[data-external-contact]')).toBeNull();
  expect(find('[data-team-bot-contacts]').textContent).toContain('没有匹配');
});

it('changes the role and personal exceptions on this Bot only', async () => {
  const { call, writes } = fakeHost();
  await renderPanel(call);

  expect(find(`[data-bot-contact-role-row="${LARK}"]`).textContent).toContain('角色：老客户');
  await act(async () => find(`[data-bot-contact-role-open="${LARK}"]`).click());
  await settle();
  const dialog = find('[role="dialog"]');
  expect(dialog.textContent).toContain('「Ann」在「客服助手」上的角色');
  expect(dialog.textContent).toContain('客服飞书');
  await chooseMenu('[data-bot-contact-role]', '贵宾');
  const deny = [
    ...find('[data-bot-contact-exception="approve"]').querySelectorAll<HTMLElement>('[role="tab"]'),
  ].find((node) => node.textContent === '拒绝');
  await act(async () => deny?.click());
  await act(async () => find('[data-bot-contact-role-submit]').click());
  await settle();

  expect(writes).toEqual([
    {
      method: 'pairingReview',
      args: {
        slug: 'support',
        input: {
          kind: 'reapprove',
          id: PAIRING,
          expectedRevision: 2,
          roleId: 'vip',
          expectedRoleRevision: 1,
        },
      },
    },
    {
      method: 'senderAccess',
      args: {
        slug: 'support',
        input: {
          kind: 'person-permissions',
          id: PAIRING,
          expectedRevision: 3,
          allow: ['reject'],
          deny: ['approve'],
        },
      },
    },
  ]);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  const methods = new Set(call.mock.calls.map(([method]) => method));
  for (const global of ['externalRoleChange', 'updateRole', 'teamRoleUpdate', 'channelPolicy'])
    expect(methods.has(global)).toBe(false);
});

it('reviews this Bot’s pending requests in place', async () => {
  const { call, writes, queries } = fakeHost();
  await renderPanel(call);
  expect(queries).toContainEqual({ requests: ['support'] });
  expect(find(`[data-bot-contacts-request="${REQUEST}"]`).textContent).toContain('Bob');

  await act(async () => find(`[data-bot-contacts-review="${REQUEST}"]`).click());
  await settle();
  await chooseMenu('[role="dialog"] [data-pairing-request-role]', '老客户');
  await act(async () => find('[data-pairing-request-approve-submit]').click());
  await settle();
  expect(writes).toEqual([
    {
      method: 'pairingReview',
      args: {
        slug: 'support',
        input: {
          kind: 'approve',
          id: REQUEST,
          expectedRevision: 1,
          roleId: 'regulars',
          expectedRoleRevision: 1,
        },
      },
    },
  ]);
  expect(document.querySelector('[data-bot-contacts-request]')).toBeNull();
  expect(find('[data-bot-contacts-external]').textContent).toContain('这个 Bot 没有待审核的申请');
});

it('opens the Bot page in Team and shows internal members on the other tab', async () => {
  const { call } = fakeHost();
  const openTeam = vi.fn();
  await renderPanel(call, openTeam);
  const internal = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (node) => node.textContent === '内部',
  );
  await act(async () => internal?.click());
  await settle();
  expect(find('[data-team-bot-members="support"]').textContent).toContain('Bob Member');
  await act(async () => find('[data-team-bot-channel-open="c1"]').click());
  expect(openTeam).toHaveBeenLastCalledWith('channels', {
    channel: { channelId: 'c1', tab: 'bots' },
  });

  await act(async () => root.render(<div />));
  await act(async () =>
    root.render(
      <OpenInTeamButton call={call} t={zhTranslate} slug="support" openTeam={openTeam} />,
    ),
  );
  await settle();
  const button = find('[data-bot-contacts-open-team="support"]');
  expect(button.getAttribute('aria-label')).toBe('在 Team 里打开「客服助手」');
  await act(async () => button.click());
  expect(openTeam).toHaveBeenLastCalledWith('bots', { botSlug: 'support' });
});

it('delivers a Bot focus with the Team section request', () => {
  const delivered: unknown[] = [];
  const stop = consumeTeamSectionRequests((section, focus) => delivered.push({ section, focus }));
  const open = vi.fn();
  openTeamWorkbenchSection(
    { available: () => true, open, subscribe: () => () => undefined },
    () => undefined,
    'bots',
    { botSlug: 'support' },
  );
  stop();
  expect(open).toHaveBeenCalledWith('team-workbench');
  expect(delivered).toEqual([{ section: 'bots', focus: { botSlug: 'support' } }]);
});

it('matches a contact to its approved pairings on the same platform only', () => {
  const pairings = contactPairings(
    {
      identities: [
        { id: 'lark-app', platform: 'feishu' },
        { id: 'slack-app', platform: 'slack', contactWorkspaceId: 'T1' },
      ] as never,
      pairings: [
        {
          id: 'a',
          bindingId: 'lark-app',
          actorId: 'ou_ann',
          status: 'approved',
          purpose: 'conversation',
        },
        {
          id: 'b',
          bindingId: 'slack-app',
          actorId: 'ou_ann',
          status: 'approved',
          purpose: 'conversation',
        },
        {
          id: 'c',
          bindingId: 'lark-app',
          actorId: 'ou_ann',
          status: 'pending',
          purpose: 'conversation',
        },
        {
          id: 'd',
          bindingId: 'lark-app',
          actorId: 'ou_ann',
          status: 'approved',
          purpose: 'management',
        },
      ] as never,
    },
    { platform: 'feishu', workspaceId: null, actorId: 'ou_ann' },
  );
  expect(pairings.map((item) => item.id)).toEqual(['a']);
});

it('rejects a request from the review dialog after confirmation', async () => {
  const { call, writes } = fakeHost();
  await renderPanel(call);
  await act(async () => find(`[data-bot-contacts-review="${REQUEST}"]`).click());
  await settle();
  const reject = [...find('[role="dialog"]').querySelectorAll<HTMLElement>('button')].find(
    (node) => node.textContent === '拒绝',
  );
  await act(async () => reject?.click());
  await settle();
  expect(writes).toEqual([]);
  await act(async () => find('[role="dialog"] button[type="submit"]').click());
  await settle();
  expect(writes).toEqual([
    {
      method: 'pairingReview',
      args: { slug: 'support', input: { kind: 'reject', id: REQUEST, expectedRevision: 1 } },
    },
  ]);
  expect(document.querySelector('[data-bot-contacts-request]')).toBeNull();
});

it('opens external roles when the Host has no Team Bot page', async () => {
  const { call } = fakeHost({ enabled: false });
  const openTeam = vi.fn();
  await act(async () =>
    root.render(
      <OpenInTeamButton call={call} t={zhTranslate} slug="support" openTeam={openTeam} />,
    ),
  );
  await settle();
  const button = find('[data-bot-contacts-open-team="support"]');
  expect(button.getAttribute('aria-label')).toBe('在 Team 里打开外部角色');
  await act(async () => button.click());
  expect(openTeam).toHaveBeenLastCalledWith('externalRoles');
});

async function rosterChanged(): Promise<void> {
  await act(async () => {
    for (const listener of [...attention.roster]) listener();
    await new Promise((done) => setTimeout(done, 40));
  });
  await settle();
}

it('keeps a saved role and says the exceptions failed when only the second write fails', async () => {
  const { call, writes, acceptExceptions } = fakeHost({ refuseExceptions: true });
  await renderPanel(call);
  await act(async () => find(`[data-bot-contact-role-open="${LARK}"]`).click());
  await settle();
  await chooseMenu('[data-bot-contact-role]', '贵宾');
  const deny = () =>
    [
      ...find('[data-bot-contact-exception="approve"]').querySelectorAll<HTMLElement>(
        '[role="tab"]',
      ),
    ].find((node) => node.textContent === '拒绝');
  await act(async () => deny()?.click());
  await act(async () => find('[data-bot-contact-role-submit]').click());
  await settle();

  expect(writes.map(({ method }) => method)).toEqual(['pairingReview']);
  const dialog = find('[role="dialog"]');
  expect(dialog.textContent).toContain('角色已保存，个人例外没有保存');
  expect(find('[data-bot-contact-exception="approve"] [aria-selected="true"]').textContent).toBe(
    '拒绝',
  );

  acceptExceptions();
  await act(async () => find('[data-bot-contact-role-submit]').click());
  await settle();
  expect(writes.at(-1)).toEqual({
    method: 'senderAccess',
    args: {
      slug: 'support',
      input: {
        kind: 'person-permissions',
        id: PAIRING,
        expectedRevision: 3,
        allow: ['reject'],
        deny: ['approve'],
      },
    },
  });
  expect(document.querySelector('[data-bot-contact-role-submit]')).toBeNull();
});

it('shares one permission read between the header button and the body', async () => {
  const { call } = fakeHost();
  await act(async () =>
    root.render(
      <>
        <OpenInTeamButton call={call} t={zhTranslate} slug="support" openTeam={vi.fn()} />
        <BotContactsPanel call={call} t={zhTranslate} slug="support" openTeam={vi.fn()} />
      </>,
    ),
  );
  await settle();
  expect(document.querySelector('[data-bot-contacts-open-team="support"]')).not.toBeNull();
  expect(document.querySelector('[data-team-bot-contacts]')).not.toBeNull();
  const count = (name: string) => call.mock.calls.filter(([method]) => method === name).length;
  expect(count('teamMode')).toBe(1);
  expect(count('botAccessRoles')).toBe(1);
});

it('shows and hides the panel as the viewer gains or loses contact permissions', async () => {
  const { call, setViewer } = fakeHost({
    viewer: { kind: 'member', humanId: 'ann', permissions: [] },
  });
  const registered: string[] = [];
  const panels = {
    register: vi.fn((panel: { id: string }) => {
      registered.push(panel.id);
      return () => {
        registered.splice(registered.indexOf(panel.id), 1);
      };
    }),
  };
  const stop = registerBotContactsPanel(
    call,
    zhTranslate,
    panels as never,
    { subscribe: () => () => undefined },
    () => undefined,
  );
  await settle();
  expect(registered).toEqual([]);

  setViewer({ kind: 'member', humanId: 'ann', permissions: ['im.bind'] });
  await rosterChanged();
  expect(registered).toEqual(['botharness-bot-contacts']);

  setViewer({ kind: 'member', humanId: 'ann', permissions: [] });
  await rosterChanged();
  expect(registered).toEqual([]);
  stop();
});

it('re-reads this Bot’s access when the roster changes', async () => {
  const { call, setViewer } = fakeHost({
    viewer: { kind: 'member', humanId: 'ann', permissions: [] },
    ownerHumanId: 'ann',
  });
  await renderPanel(call);
  expect(document.querySelector('[data-bot-contacts-denied]')).not.toBeNull();
  setViewer({ kind: 'member', humanId: 'ann', permissions: ['im.bind'] });
  await rosterChanged();
  expect(document.querySelector('[data-bot-contacts-denied]')).toBeNull();
  expect(document.querySelector('[data-team-bot-contacts]')).not.toBeNull();
});
