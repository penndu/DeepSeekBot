// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ExternalContact } from '@botharness/host-protocol/external-contacts';
import type { HostExternalRole } from '@botharness/host-protocol/external-roles';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import { ExternalContactsSection } from '../src/client/team-workbench/external-contacts-section.js';
import type { PendingPairingRequest } from '../src/client/team-workbench/pairing-request-model.js';
import { PairingRequestsSection } from '../src/client/team-workbench/pairing-requests-section.js';
import { TeamWorkbench } from '../src/client/team-workbench.js';
import { visibleSections } from '../src/client/team-workbench/sections.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

const attention = vi.hoisted(() => ({ listeners: new Set<() => void>() }));
vi.mock('../src/client/messaging-defaults-live.js', async (load) => ({
  ...(await load<typeof import('../src/client/messaging-defaults-live.js')>()),
  observeHumanAttention: (refresh: () => void) => {
    attention.listeners.add(refresh);
    return () => attention.listeners.delete(refresh);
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
});

const REQUEST = '00000000-0000-4000-8000-000000000001';

const bots = [
  { slug: 'support', displayName: '客服助手' },
  { slug: 'sales', displayName: '销售助手' },
  { slug: 'ops', displayName: '运维助手' },
];

function role(overrides: Partial<HostExternalRole> = {}): HostExternalRole {
  return {
    id: 'regulars',
    name: '老客户',
    botScope: { kind: 'only', botSlugs: ['support', 'sales'] },
    behavior: '',
    policy: [],
    capabilities: [],
    deniedCapabilities: [],
    revision: 3,
    ...overrides,
  };
}

function request(overrides: Partial<PendingPairingRequest> = {}): PendingPairingRequest {
  return {
    id: REQUEST,
    reference: 'K7Q2',
    botSlug: 'support',
    bindingId: '00000000-0000-4000-8000-0000000000b1',
    accountName: '客服 Discord',
    actorId: '400000000000000001',
    actorName: 'Ann',
    conversationId: '900000000000000001',
    conversationKind: 'dm',
    createdAt: '2026-11-29T01:00:00.000Z',
    expiresAt: '2026-11-30T01:00:00.000Z',
    revision: 1,
    status: 'pending',
    platform: 'discord',
    crossApp: true,
    ...overrides,
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) await act(async () => Promise.resolve());
}

function find(selector: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
}

async function chooseRole(name: string): Promise<void> {
  await act(async () =>
    find('[role="dialog"] [data-pairing-request-role] button[aria-haspopup="menu"]').click(),
  );
  await settle();
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((node) =>
    node.textContent?.includes(name),
  );
  if (!item) throw new Error(`Missing role ${name}`);
  await act(async () => item.click());
  await settle();
}

function fakeHost({
  roles = [role()],
  pending = [request()],
  refuse,
}: {
  roles?: HostExternalRole[];
  pending?: PendingPairingRequest[];
  refuse?: string;
} = {}) {
  const reviews: unknown[] = [];
  const queries: unknown[] = [];
  let requests = [...pending];
  let refusal = refuse;
  const call = vi.fn<BridgeCall>(async (method, args) => {
    if (method === 'list') return { ok: true, value: { bots } };
    if (method === 'externalRoles') return { ok: true, value: { roles } };
    if (method === 'pairingRequests') {
      const slugs = (args['botSlugs'] as string[] | undefined) ?? [];
      queries.push(slugs);
      const shown = requests.filter((item) => slugs.length === 0 || slugs.includes(item.botSlug));
      return { ok: true, value: { requests: shown, count: shown.length } };
    }
    if (method === 'pairingReview') {
      reviews.push(args);
      if (refusal !== undefined) {
        const code = refusal;
        refusal = undefined;
        requests = requests.map((item) => ({ ...item, revision: item.revision + 1 }));
        return { ok: false, error: { code, message: code, details: {} } };
      }
      const input = args['input'] as { kind: string; id: string; roleId?: string };
      const target = requests.find((item) => item.id === input.id)!;
      requests = requests.filter((item) => item.id !== input.id);
      const approved = input.kind === 'approve';
      return {
        ok: true,
        value: {
          pairing: {
            ...target,
            status: approved ? 'approved' : 'rejected',
            capabilities: [],
            revision: target.revision + 1,
            ...(approved ? { roleId: input.roleId, chatScope: 'role' } : {}),
          },
          otherBotSlugs: approved ? ['sales'] : [],
        },
      };
    }
    return { ok: false, error: { code: 'unexpected', message: method, details: {} } };
  });
  return { call, reviews, queries };
}

function render(
  call: BridgeCall,
  handlers: Partial<Parameters<typeof PairingRequestsSection>[0]> = {},
) {
  const onCount = vi.fn();
  const onOpenContact = vi.fn();
  const onOpenRoles = vi.fn();
  return {
    onCount,
    onOpenContact,
    onOpenRoles,
    mount: () =>
      act(async () =>
        root.render(
          <PairingRequestsSection
            call={call}
            t={zhTranslate}
            onCount={onCount}
            onOpenContact={onOpenContact}
            onOpenRoles={onOpenRoles}
            {...handlers}
          />,
        ),
      ),
  };
}

it('shows 申请 under 人员 to the Owner only, with the pending count', () => {
  const owner = { ...fakeTeamMode(), enabled: true } as never;
  const member = {
    ...fakeTeamMode({ kind: 'member', humanId: 'ann', permissions: ['bots.manageAll'] }),
    enabled: true,
  } as never;
  const requests = (view: never) =>
    visibleSections({ view, roles: [], members: [], requests: 2 }).find(
      (section) => section.id === 'requests',
    );
  expect(requests(owner)?.group).toBe('people');
  expect(requests(owner)?.count({ view: owner, roles: [], members: [], requests: 2 })).toBe(2);
  expect(
    requests(owner)?.count({ view: owner, roles: [], members: [], requests: 0 }),
  ).toBeUndefined();
  expect(requests(member)).toBeUndefined();
});

it('guides to the next step when nothing is pending', async () => {
  const { call } = fakeHost({ pending: [] });
  const view = render(call);
  await view.mount();
  await settle();
  expect(find('[data-pairing-requests]').textContent).toContain('没有待处理的申请');
  expect(view.onCount).toHaveBeenLastCalledWith(0);
});

it('approves with one role and shows the other Bots the role reaches', async () => {
  const { call, reviews } = fakeHost();
  const view = render(call);
  await view.mount();
  await settle();

  expect(view.onCount).toHaveBeenLastCalledWith(1);
  const detail = find('[data-pairing-request-detail]');
  expect(detail.textContent).toContain('客服助手');
  expect(detail.textContent).toContain('客服 Discord');
  expect(detail.textContent).toContain('K7Q2');

  await act(async () => find(`[data-pairing-request-approve="${REQUEST}"]`).click());
  await settle();
  const submit = find('[data-pairing-request-approve-submit]') as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  expect(find('[role="dialog"]').textContent).toContain('选好角色后');

  await chooseRole('老客户');
  expect(
    [...document.querySelectorAll<HTMLElement>('[data-pairing-request-reach]')].map(
      (node) => node.dataset['pairingRequestReach'],
    ),
  ).toEqual(['sales']);
  expect(find('[role="dialog"]').textContent).toContain('被屏蔽');
  expect(submit.disabled).toBe(false);

  await act(async () => submit.click());
  await settle();
  expect(reviews).toEqual([
    {
      slug: 'support',
      input: {
        kind: 'approve',
        id: REQUEST,
        expectedRevision: 1,
        roleId: 'regulars',
        expectedRoleRevision: 3,
      },
    },
  ]);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(find('[data-pairing-request-approved]').textContent).toContain('已批准「Ann」');
  expect(find('[data-pairing-request-approved-bot="sales"]').textContent).toContain('销售助手');
  expect(document.querySelector('[data-pairing-request]')).toBeNull();
  expect(view.onCount).toHaveBeenLastCalledWith(0);

  await act(async () => find('[data-pairing-request-contact]').click());
  expect(view.onOpenContact).toHaveBeenCalledWith({
    actorId: '400000000000000001',
    botSlug: 'support',
  });
});

it('marks an all-Bots role as reaching Bots created later', async () => {
  const { call } = fakeHost({ roles: [role({ botScope: { kind: 'all' } })] });
  await render(call).mount();
  await settle();
  await act(async () => find(`[data-pairing-request-approve="${REQUEST}"]`).click());
  await chooseRole('老客户');
  expect(
    [...document.querySelectorAll<HTMLElement>('[data-pairing-request-reach]')].map(
      (node) => node.dataset['pairingRequestReach'],
    ),
  ).toEqual(['sales', 'ops']);
  expect(document.querySelector('[data-pairing-request-reach-all]')).not.toBeNull();
});

it('offers only roles that cover the requesting Bot and links to external roles otherwise', async () => {
  const { call } = fakeHost({
    roles: [role({ id: 'buyers', name: '买家', botScope: { kind: 'only', botSlugs: ['sales'] } })],
  });
  const view = render(call);
  await view.mount();
  await settle();
  await act(async () => find(`[data-pairing-request-approve="${REQUEST}"]`).click());
  await settle();
  expect(find('[role="dialog"]').textContent).toContain('还没有覆盖「客服助手」的外部角色');
  expect((find('[data-pairing-request-approve-submit]') as HTMLButtonElement).disabled).toBe(true);
  await act(async () => find('[data-pairing-request-open-roles]').click());
  expect(view.onOpenRoles).toHaveBeenCalled();
});

it('explains a stale request and refreshes it before retrying', async () => {
  const { call, reviews } = fakeHost({ refuse: 'pairing-stale' });
  await render(call).mount();
  await settle();
  await act(async () => find(`[data-pairing-request-approve="${REQUEST}"]`).click());
  await chooseRole('老客户');
  await act(async () => find('[data-pairing-request-approve-submit]').click());
  await settle();

  expect(find('[role="dialog"]').textContent).toContain('刚被改过');
  expect((find('[data-pairing-request-approve-submit]') as HTMLButtonElement).disabled).toBe(true);
  await act(async () => find('[data-pairing-request-refresh]').click());
  await settle();
  expect(find('[role="dialog"]').textContent).not.toContain('刚被改过');

  await chooseRole('老客户');
  await act(async () => find('[data-pairing-request-approve-submit]').click());
  await settle();
  expect(reviews.at(-1)).toMatchObject({ input: { kind: 'approve', expectedRevision: 2 } });
  expect(find('[data-pairing-request-approved]')).toBeTruthy();
});

it('rejects only after confirmation', async () => {
  const { call, reviews } = fakeHost();
  await render(call).mount();
  await settle();
  await act(async () => find(`[data-pairing-request-reject="${REQUEST}"]`).click());
  await settle();
  expect(reviews).toEqual([]);
  expect(find('[role="dialog"]').textContent).toContain('拒绝「Ann」的申请');
  await act(async () => find('[role="dialog"] button[type="submit"]').click());
  await settle();
  expect(reviews).toEqual([
    { slug: 'support', input: { kind: 'reject', id: REQUEST, expectedRevision: 1 } },
  ]);
  expect(document.querySelector('[data-pairing-request-approved]')).toBeNull();
  expect(find('[data-pairing-requests]').textContent).toContain('没有待处理的申请');
});

it('filters by Bot and opens the request a contact page points to', async () => {
  const other = request({
    id: '00000000-0000-4000-8000-000000000002',
    botSlug: 'sales',
    actorId: 'ou_bob',
    actorName: 'Bob',
  });
  const { call, queries } = fakeHost({ pending: [request(), other] });
  await render(call, { focus: { actorId: 'ou_bob', botSlug: 'sales' } }).mount();
  await settle();
  expect(queries[0]).toEqual([]);
  expect(find('[data-pairing-request-detail]').dataset['pairingRequestDetail']).toBe(other.id);
});

it('links a contact with a pending request to the 申请 page', async () => {
  const contact: ExternalContact = {
    id: 'a'.repeat(64),
    platform: 'feishu',
    workspaceId: null,
    actorId: 'ou_ann',
    name: 'Ann',
    bots: [
      {
        slug: 'support',
        status: 'requested',
        roleIds: [],
        canSpeak: false,
        personBlocked: false,
        hasLegacyBlock: false,
      },
    ],
    accessibleBotSlugs: [],
  };
  const call = vi.fn<BridgeCall>(async (method) => {
    if (method === 'list') return { ok: true, value: { bots } };
    if (method === 'externalRoles') return { ok: true, value: { roles: [] } };
    if (method === 'externalContacts') return { ok: true, value: { contacts: [contact] } };
    return { ok: false, error: { code: 'unexpected', message: method, details: {} } };
  });
  const onOpenRequest = vi.fn();
  await act(async () =>
    root.render(
      <ExternalContactsSection call={call} t={zhTranslate} onOpenRequest={onOpenRequest} />,
    ),
  );
  await settle();
  await act(async () => find('[data-external-contact-request="support"]').click());
  expect(onOpenRequest).toHaveBeenCalledWith({ actorId: 'ou_ann', botSlug: 'support' });
});

it('says a Lark approval stays within its App and lists no other Bots', async () => {
  const lark = request({
    accountName: '客服 Lark',
    actorId: 'ou_ann',
    conversationId: 'oc_ann',
    platform: 'feishu',
    crossApp: false,
  });
  const { call } = fakeHost({ pending: [lark], roles: [role({ botScope: { kind: 'all' } })] });
  await render(call).mount();
  await settle();
  await act(async () => find(`[data-pairing-request-approve="${REQUEST}"]`).click());
  await chooseRole('老客户');
  const dialog = find('[role="dialog"]');
  expect(dialog.querySelector('[data-pairing-request-reach]')).toBeNull();
  expect(dialog.querySelector('[data-pairing-request-reach-all]')).toBeNull();
  expect(find('[role="dialog"] [data-pairing-request-app-only]').textContent).toContain(
    '只对「客服 Lark」生效',
  );
});

it('keeps the 申请 count current from Host attention changes while another section is open', async () => {
  let count = 1;
  const call = vi.fn<BridgeCall>(async (method) => {
    if (method === 'teamMode') return { ok: true, value: { ...fakeTeamMode(), enabled: true } };
    if (method === 'roles') return { ok: true, value: [] };
    if (method === 'permissionCatalog') return { ok: true, value: [] };
    if (method === 'members') return { ok: true, value: [] };
    if (method === 'pairingRequests') {
      const requests = Array.from({ length: count }, (_, index) =>
        request({ id: `00000000-0000-4000-8000-00000000000${index + 1}` }),
      );
      return { ok: true, value: { requests, count } };
    }
    return { ok: false, error: { code: 'unexpected', message: method, details: {} } };
  });
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await settle();
  expect(find('[data-team-nav="requests"]').textContent).toContain('1');
  count = 3;
  await act(async () => {
    for (const refresh of attention.listeners) refresh();
  });
  await settle();
  expect(find('[data-team-nav="requests"]').textContent).toContain('3');
  count = 0;
  await act(async () => {
    for (const refresh of attention.listeners) refresh();
  });
  await settle();
  expect(find('[data-team-nav="requests"]').textContent).toBe('申请');
});
