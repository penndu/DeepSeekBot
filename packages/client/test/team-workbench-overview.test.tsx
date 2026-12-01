// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ExternalContact } from '@botharness/host-protocol/external-contacts';
import type { MessagingConnection } from '@botharness/host-protocol/messaging-connections';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import { TeamWorkbench } from '../src/client/team-workbench.js';
import {
  HostAcknowledgements,
  installHostAcknowledgements,
} from '../src/client/host-acknowledgements.js';
import {
  blockedContacts,
  openSteps,
  overviewSteps,
  type OverviewState,
} from '../src/client/team-workbench/overview-model.js';
import { OverviewSection } from '../src/client/team-workbench/overview-section.js';
import { resolveSection, visibleSections } from '../src/client/team-workbench/sections.js';
import { stubRosterWire, type RosterWire } from './roster-wire.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let wire: RosterWire;
let uninstall: (() => void) | undefined;

beforeEach(() => {
  wire = stubRosterWire();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  uninstall?.();
  uninstall = undefined;
  vi.unstubAllGlobals();
});

function connection(overrides: Partial<MessagingConnection> = {}): MessagingConnection {
  return {
    id: 'support-lark',
    botSlug: 'support',
    botName: '客服助手',
    canOpenSettings: true,
    providerId: 'lark',
    platform: 'feishu',
    accountRef: 'cli_support',
    name: '客服飞书',
    enabled: true,
    availability: 'available',
    reception: 'receiving',
    ...overrides,
  };
}

function contact(
  status: ExternalContact['bots'][number]['status'],
  roleIds: string[] = [],
): ExternalContact {
  return {
    id: `contact-${status}`,
    platform: 'slack',
    workspaceId: 'T1',
    actorId: `U-${status}`,
    name: null,
    accessibleBotSlugs: ['support'],
    bots: [
      {
        slug: 'support',
        status,
        roleIds,
        canSpeak: status === 'paired',
        personBlocked: status === 'blocked',
        hasLegacyBlock: false,
      },
    ],
  };
}

const fresh: OverviewState = {
  connections: [],
  policies: [],
  unread: [],
  contacts: [],
  teamMode: false,
};

function done(state: OverviewState): Record<string, boolean> {
  return Object.fromEntries(overviewSteps(state).map((step) => [step.id, step.state === 'done']));
}

it('ticks each onboarding step from the Host state it reads', () => {
  expect(done(fresh)).toEqual({
    connectIm: false,
    pairing: false,
    contactRoles: false,
    teamMode: false,
  });
  const connected = { ...fresh, connections: [connection()] };
  expect(done(connected)).toMatchObject({ connectIm: true, pairing: false });
  const decided = {
    ...connected,
    policies: [{ botSlug: 'support', restricted: false, revision: 1 }],
  };
  expect(done(decided)).toMatchObject({ pairing: true, contactRoles: false });
  expect(
    done({
      ...decided,
      policies: [{ botSlug: 'support', restricted: true, revision: 2, defaultRoleId: 'guest' }],
    }),
  ).toMatchObject({ contactRoles: true });
  expect(done({ ...decided, contacts: [contact('paired', ['guest'])] })).toMatchObject({
    contactRoles: true,
  });
  expect(
    done({
      ...connected,
      policies: [{ botSlug: 'other', restricted: true, revision: 3, defaultRoleId: 'guest' }],
    }),
  ).toMatchObject({ pairing: false, contactRoles: false });
  expect(done({ ...fresh, teamMode: true })).toMatchObject({ teamMode: true });
});

it('leaves only required steps open and counts blocked people', () => {
  expect(openSteps(fresh).map((step) => step.id)).toEqual(['connectIm', 'pairing', 'contactRoles']);
  expect(
    openSteps({
      ...fresh,
      connections: [connection()],
      policies: [{ botSlug: 'support', restricted: true, revision: 1, defaultRoleId: 'guest' }],
    }),
  ).toEqual([]);
  expect(blockedContacts([contact('blocked'), contact('paired'), contact('blocked')])).toBe(2);
});

it('puts the overview first for the Host Owner only', () => {
  const owner = { view: fakeTeamMode() as never, roles: [], members: [] };
  expect(visibleSections(owner)[0]?.id).toBe('overview');
  expect(resolveSection(owner, undefined)?.id).toBe('overview');
  const admin = {
    view: {
      ...fakeTeamMode({ kind: 'member', humanId: 'ann', permissions: ['members.manage'] }),
      enabled: true,
    } as never,
    roles: [],
    members: [],
  };
  expect(visibleSections(admin).map((section) => section.id)).not.toContain('overview');
  expect(resolveSection(admin, undefined)?.id).toBe('members');
});

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) await act(async () => Promise.resolve());
}

function step(id: string): HTMLElement | null {
  return host.querySelector<HTMLElement>(`[data-team-overview-step="${id}"]`);
}

function current(): string | undefined {
  return host.querySelector<HTMLElement>('[data-team-nav][aria-current="page"]')?.dataset[
    'teamNav'
  ];
}

interface Fixture {
  bindings: MessagingConnection[];
  contacts: ExternalContact[];
  requests: number;
  audit: unknown[];
  policy?: { restricted: boolean; revision: number; defaultRoleId?: string };
  acks?: Record<string, string>;
  failing?: Set<string>;
}

function fakeHost(fixture: Fixture): BridgeCall {
  return vi.fn<BridgeCall>(async (method, args) => {
    if (method === 'teamMode') return { ok: true, value: fakeTeamMode() };
    if (fixture.failing?.has(method) !== true && method === 'messagingConnections')
      return { ok: true, value: { checks: 'complete', bindings: fixture.bindings } };
    if (fixture.failing?.has(method) === true || fixture.failing?.has(`${method}:${args['slug']}`))
      return { ok: false, error: { code: 'internal', message: method, details: {} } };
    if (method === 'acknowledgements') return { ok: true, value: { items: { ...fixture.acks } } };
    if (method === 'acknowledge') {
      const key = String(args['key']);
      fixture.acks = { ...fixture.acks, [key]: '1' };
      return { ok: true, value: { key, value: '1' } };
    }
    if (method === 'messagingSnapshot')
      return {
        ok: true,
        value: {
          accounts: [],
          grants: [],
          intents: [],
          senderPolicy: fixture.policy ?? { restricted: false, revision: 0 },
        },
      };
    if (method === 'externalContacts') return { ok: true, value: { contacts: fixture.contacts } };
    if (method === 'pairingRequests') {
      const requests = Array.from({ length: fixture.requests }, (_, index) => ({
        id: `request-${index}`,
        reference: `R${index}`,
        status: 'pending',
        botSlug: 'support',
        bindingId: 'support-lark',
        accountName: '客服飞书',
        actorId: `ou_${index}`,
        conversationId: `oc_${index}`,
        createdAt: '2026-11-20T10:00:00.000Z',
        expiresAt: '2026-11-20T10:10:00.000Z',
        platform: 'feishu',
        crossApp: false,
        revision: 1,
      }));
      return { ok: true, value: { requests, count: requests.length } };
    }
    if (method === 'auditLog') return { ok: true, value: { records: fixture.audit } };
    return { ok: true, value: [] };
  });
}

async function openOverview(call: BridgeCall): Promise<void> {
  await act(async () =>
    root.render(<TeamWorkbench call={call} t={zhTranslate} actions={{} as never} />),
  );
  await settle();
}

async function reload(fixture: Fixture): Promise<void> {
  await act(async () => root.unmount());
  uninstall?.();
  root = createRoot(host);
  const call = fakeHost(fixture);
  const acks = new HostAcknowledgements(call, undefined);
  uninstall = installHostAcknowledgements(acks);
  await acks.load();
  await openOverview(call);
}

const banner = (): HTMLElement | null => host.querySelector('[data-team-overview-banner]');
const summary = (): HTMLElement | null => host.querySelector('[data-team-overview-summary]');
const click = async (selector: string): Promise<void> => {
  const node = host.querySelector<HTMLButtonElement>(selector);
  if (node === null) throw new Error(`Missing ${selector}`);
  await act(async () => node.click());
  await settle();
};
const figure = (id: string): HTMLElement | null =>
  host.querySelector<HTMLElement>(`[data-team-overview-figure="${id}"]`);

it('shows a new Host its summary with a setup banner that ticks and jumps', async () => {
  const fixture: Fixture = { bindings: [], contacts: [], requests: 0, audit: [] };
  await openOverview(fakeHost(fixture));

  expect(current()).toBe('overview');
  expect(summary()).not.toBeNull();
  expect(figure('connections')?.textContent).toContain(zhTranslate('team.overview.none'));
  expect(figure('contacts')?.textContent).toContain(zhTranslate('team.overview.contacts.empty'));
  expect(host.querySelector('[data-team-overview-recent]')?.textContent).toContain(
    zhTranslate('team.overview.recentEmpty'),
  );
  expect(banner()?.compareDocumentPosition(summary()!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(banner()?.textContent).toContain(
    zhTranslate('team.overview.progress', { done: 0, total: 3 }),
  );
  expect(step('connectIm')?.dataset['done']).toBe('false');
  expect(step('teamMode')?.textContent).toContain(zhTranslate('team.overview.optional'));

  fixture.bindings = [connection()];
  await wire.changed();

  expect(step('connectIm')?.dataset['done']).toBe('true');
  expect(step('pairing')?.dataset['done']).toBe('false');
  expect(banner()?.textContent).toContain(
    zhTranslate('team.overview.progress', { done: 1, total: 3 }),
  );
  expect(figure('connections')?.dataset['value']).toBe('1');

  await click('[data-team-overview-go="contactRoles"]');
  expect(current()).toBe('externalRoles');
});

it('keeps the summary as the page whatever else the Host is doing', async () => {
  const fixture: Fixture = {
    bindings: [connection()],
    contacts: [contact('unpaired')],
    requests: 1,
    audit: [],
  };
  const call = fakeHost(fixture);
  await openOverview(call);
  expect(summary()).not.toBeNull();
  expect(banner()).not.toBeNull();

  fixture.requests = 0;
  await act(async () => root.unmount());
  root = createRoot(host);
  await openOverview(call);
  expect(summary()).not.toBeNull();
  expect(banner()).not.toBeNull();
});

it('shows a Host in use its figures and recent changes under the banner', async () => {
  await openOverview(
    fakeHost({
      bindings: [connection()],
      contacts: [contact('blocked'), contact('paired', ['guest'])],
      requests: 3,
      audit: [
        {
          auditId: 'a1',
          at: '2026-11-20T10:00:00.000Z',
          viewerName: 'Owner',
          kind: 'bot',
          objectName: 'Diary',
          action: 'pause',
        },
      ],
    }),
  );
  expect(figure('requests')?.dataset['value']).toBe('3');
  expect(figure('blocked')?.dataset['value']).toBe('1');
  expect(host.querySelector('[data-team-overview-change="a1"]')?.textContent).toContain(
    zhTranslate('team.audit.action.paused', { viewer: 'Owner', object: 'Diary' }),
  );
  expect(step('pairing')?.dataset['done']).toBe('false');
  expect(step('contactRoles')?.dataset['done']).toBe('true');

  await click('[data-team-overview-open="requests"]');
  expect(current()).toBe('requests');
});

it('closes the banner for good and reopens it quietly', async () => {
  const fixture: Fixture = { bindings: [], contacts: [], requests: 0, audit: [] };
  await reload(fixture);
  expect(banner()).not.toBeNull();
  expect(host.querySelector('[data-team-overview-reopen]')).toBeNull();

  await click('[data-team-overview-close]');
  expect(banner()).toBeNull();
  expect(summary()).not.toBeNull();
  expect(fixture.acks).toEqual({ 'team-setup-checklist': '1' });

  await reload(fixture);
  expect(banner()).toBeNull();
  await click('[data-team-overview-reopen]');
  expect(step('connectIm')).not.toBeNull();
  await click('[data-team-overview-close]');
  expect(banner()).toBeNull();

  await click('[data-team-overview-reopen]');
  await reload(fixture);
  expect(banner()).toBeNull();
});

it('does not flash a dismissed banner before the Host answers', async () => {
  const fixture: Fixture = {
    bindings: [],
    contacts: [],
    requests: 0,
    audit: [],
    acks: { 'team-setup-checklist': '1' },
  };
  const call = fakeHost(fixture);
  let answer: () => void = () => undefined;
  const slow: BridgeCall = async (method, args, signal) => {
    if (method === 'acknowledgements')
      await new Promise<void>((resolve) => {
        answer = resolve;
      });
    return call(method, args, signal);
  };
  const acks = new HostAcknowledgements(slow, undefined);
  uninstall = installHostAcknowledgements(acks);
  const loading = acks.load();
  await openOverview(slow);
  expect(summary()).not.toBeNull();
  expect(banner()).toBeNull();
  answer();
  await act(async () => loading);
  await settle();
  expect(banner()).toBeNull();
  expect(host.querySelector('[data-team-overview-reopen]')).not.toBeNull();
});

it('drops the banner by itself once the required steps are done', async () => {
  const fixture: Fixture = {
    bindings: [connection()],
    contacts: [],
    requests: 0,
    audit: [],
  };
  await openOverview(fakeHost(fixture));
  expect(banner()).not.toBeNull();
  fixture.policy = { restricted: true, revision: 1, defaultRoleId: 'guest' };
  await wire.attention();
  expect(banner()).toBeNull();
  expect(host.querySelector('[data-team-overview-reopen]')).toBeNull();
  expect(summary()).not.toBeNull();
});

it('keeps the summary and says pairing is unread when one Bot cannot be read', async () => {
  const fixture: Fixture = {
    bindings: [connection(), connection({ id: 'sales-lark', botSlug: 'sales' })],
    contacts: [contact('paired', ['guest'])],
    requests: 0,
    audit: [],
    policy: { restricted: true, revision: 1 },
    failing: new Set(['messagingSnapshot:sales']),
  };
  await openOverview(fakeHost(fixture));
  expect(figure('connections')?.dataset['value']).toBe('2');
  expect(step('pairing')?.dataset['done']).toBe('unknown');
  expect(step('pairing')?.textContent).toContain(zhTranslate('team.overview.unread'));

  fixture.failing = new Set();
  await click('[data-team-overview-retry]');
  expect(banner()).toBeNull();

  fixture.failing = new Set(['messagingSnapshot:sales']);
  await wire.changed();
  expect(banner()).toBeNull();
});

it('shows requests as loading, not failed, until the count arrives', async () => {
  const call = fakeHost({ bindings: [], contacts: [], requests: 0, audit: [] });
  const show = async (requests: number | undefined): Promise<void> => {
    await act(async () =>
      root.render(
        <OverviewSection
          call={call}
          t={zhTranslate}
          teamMode={false}
          requests={requests}
          onOpen={() => undefined}
        />,
      ),
    );
    await settle();
  };
  await show(undefined);
  expect(figure('requests')?.textContent).not.toContain(zhTranslate('team.overview.unread'));
  expect(figure('requests')?.textContent).toContain(zhTranslate('team.workbench.loading'));
  await show(2);
  expect(figure('requests')?.dataset['value']).toBe('2');
});

it('does not report zero requests when the Host did not answer', async () => {
  await openOverview(
    fakeHost({
      bindings: [],
      contacts: [],
      requests: 2,
      audit: [],
      failing: new Set(['pairingRequests']),
    }),
  );
  expect(figure('requests')?.dataset['value']).toBe('');
  expect(figure('requests')?.textContent).toContain(zhTranslate('team.overview.unread'));
});

it('offers a next step from an empty list that opens the right section', async () => {
  const fixture: Fixture = { bindings: [], contacts: [], requests: 0, audit: [] };
  await act(async () =>
    root.render(<TeamWorkbench call={fakeHost(fixture)} t={zhTranslate} actions={{} as never} />),
  );
  await settle();
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-team-nav="externalContacts"]')!.click(),
  );
  await settle();

  const next = host.querySelector<HTMLButtonElement>('[data-team-next-step="imConnections"]');
  expect(next?.textContent).toBe(
    zhTranslate('team.overview.nextStep', {
      step: zhTranslate('team.overview.next.connectIm'),
    }),
  );
  await act(async () => next!.click());
  await settle();
  expect(current()).toBe('imConnections');
  expect(host.querySelector('[data-team-next-step="here"]')).not.toBeNull();
});

it('says there are no requests yet, without a button, once pairing is required', async () => {
  const open = async (fixture: Fixture): Promise<void> => {
    await act(async () =>
      root.render(<TeamWorkbench call={fakeHost(fixture)} t={zhTranslate} actions={{} as never} />),
    );
    await settle();
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-team-nav="requests"]')!.click(),
    );
    await settle();
  };
  await open({
    bindings: [connection()],
    contacts: [],
    requests: 0,
    audit: [],
    policy: { restricted: true, revision: 1 },
  });
  expect(host.textContent).toContain(zhTranslate('team.requests.waiting'));
  expect(host.querySelector('[data-team-next-step]')).toBeNull();

  await act(async () => root.render(<></>));
  await open({ bindings: [connection()], contacts: [], requests: 0, audit: [] });
  expect(host.textContent).toContain(zhTranslate('team.requests.empty'));
  expect(host.querySelector('[data-team-next-step="imConnections"]')?.textContent).toBe(
    zhTranslate('team.overview.nextStep', { step: zhTranslate('team.overview.next.pairing') }),
  );
});

async function openRequests(fixture: Fixture): Promise<void> {
  await openOverview(fakeHost(fixture));
  await click('[data-team-nav="requests"]');
}

const pairingStep = (): HTMLElement | null =>
  host.querySelector('[data-team-next-step="imConnections"]');

it('follows pairing turned on elsewhere while the empty requests page is open', async () => {
  const fixture: Fixture = { bindings: [connection()], contacts: [], requests: 0, audit: [] };
  await openRequests(fixture);
  expect(pairingStep()).not.toBeNull();

  fixture.policy = { restricted: true, revision: 1 };
  await wire.attention();
  expect(host.textContent).toContain(zhTranslate('team.requests.waiting'));
  expect(pairingStep()).toBeNull();

  fixture.policy = { restricted: false, revision: 2 };
  await wire.attention();
  expect(pairingStep()).not.toBeNull();
});

it('keeps the next step and says so when one Bot’s pairing state cannot be read', async () => {
  const fixture: Fixture = {
    bindings: [connection(), connection({ id: 'sales-lark', botSlug: 'sales' })],
    contacts: [],
    requests: 0,
    audit: [],
    failing: new Set(['messagingSnapshot:sales']),
  };
  await openRequests(fixture);
  expect(pairingStep()).not.toBeNull();
  expect(host.textContent).toContain(zhTranslate('team.requests.pairingUnread'));

  fixture.failing = new Set();
  await click('[data-pairing-policy-retry]');
  expect(host.textContent).not.toContain(zhTranslate('team.requests.pairingUnread'));
  expect(pairingStep()).not.toBeNull();
});

it('offers a retry instead of nothing when no pairing state can be read', async () => {
  const fixture: Fixture = {
    bindings: [connection()],
    contacts: [],
    requests: 0,
    audit: [],
    failing: new Set(['messagingSnapshot:support']),
  };
  await openRequests(fixture);
  expect(pairingStep()).toBeNull();
  expect(host.querySelector('[data-pairing-policy-retry]')).not.toBeNull();

  fixture.failing = new Set(['messagingConnections']);
  await click('[data-pairing-policy-retry]');
  expect(host.querySelector('[data-pairing-policy-retry]')).not.toBeNull();

  fixture.failing = new Set();
  fixture.policy = { restricted: true, revision: 1 };
  await click('[data-pairing-policy-retry]');
  expect(host.textContent).toContain(zhTranslate('team.requests.waiting'));

  fixture.failing = new Set(['messagingSnapshot:support']);
  await wire.changed();
  expect(host.textContent).toContain(zhTranslate('team.requests.waiting'));
});

it('offers 新建 Bot only to members the Host lets create one', async () => {
  const open = async (permissions: string[]): Promise<void> => {
    const call = vi.fn<BridgeCall>(async (method) => {
      if (method === 'teamMode')
        return {
          ok: true,
          value: {
            ...fakeTeamMode({ kind: 'member', humanId: 'ann', permissions }),
            enabled: true,
          },
        };
      return { ok: true, value: [] };
    });
    await act(async () => root.unmount());
    root = createRoot(host);
    await openOverview(call);
    await click('[data-team-nav="bots"]');
  };
  await open(['bots.createPublic']);
  expect(host.textContent).toContain(zhTranslate('team.workbench.bots.empty'));
  expect(host.querySelector('[data-team-next-step="here"]')).toBeNull();
  await open(['bots.createPrivate']);
  expect(host.querySelector('[data-team-next-step="here"]')).not.toBeNull();
});

it('offers Bot creation from an empty Bot list instead of looping back to the overview', async () => {
  const call = vi.fn<BridgeCall>(async (method) => {
    if (method === 'teamMode') return { ok: true, value: { ...fakeTeamMode(), enabled: true } };
    if (method === 'botAccessDirectory') return { ok: true, value: [] };
    return { ok: true, value: [] };
  });
  await act(async () =>
    root.render(<TeamWorkbench call={call} t={zhTranslate} actions={{} as never} />),
  );
  await settle();
  await act(async () => host.querySelector<HTMLButtonElement>('[data-team-nav="bots"]')!.click());
  await settle();

  const next = host.querySelector<HTMLButtonElement>('[data-team-next-step="here"]');
  expect(next?.textContent).toBe(
    zhTranslate('team.overview.nextStep', { step: zhTranslate('team.overview.next.createBot') }),
  );
  expect(host.querySelector('[data-team-next-step="overview"]')).toBeNull();
  await act(async () => next!.click());
  expect(document.body.textContent).toContain(zhTranslate('bot.create.title'));
});
