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
  blockedContacts,
  hasTeamData,
  overviewSteps,
  type OverviewState,
} from '../src/client/team-workbench/overview-model.js';
import { resolveSection, visibleSections } from '../src/client/team-workbench/sections.js';

const roster = vi.hoisted(() => new Set<() => void>());

vi.mock('../src/client/messaging-defaults-live.js', () => ({
  subscribeMessagingDefaults: (listener: () => void) => {
    roster.add(listener);
    return () => roster.delete(listener);
  },
  observeHumanAttention: () => () => undefined,
}));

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
  host.remove();
  roster.clear();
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
  contacts: [],
  requests: 0,
  teamMode: false,
  members: 0,
};

function done(state: OverviewState): Record<string, boolean> {
  return Object.fromEntries(overviewSteps(state).map((step) => [step.id, step.done]));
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

it('treats a Host as in use once it has requests, a second member or finished setup', () => {
  expect(hasTeamData(fresh)).toBe(false);
  expect(hasTeamData({ ...fresh, connections: [connection()] })).toBe(false);
  expect(hasTeamData({ ...fresh, teamMode: true, members: 1 })).toBe(false);
  expect(hasTeamData({ ...fresh, contacts: [contact('unpaired')] })).toBe(false);
  expect(hasTeamData({ ...fresh, requests: 1 })).toBe(true);
  expect(hasTeamData({ ...fresh, teamMode: true, members: 2 })).toBe(true);
  expect(
    hasTeamData({
      ...fresh,
      connections: [connection()],
      policies: [{ botSlug: 'support', restricted: true, revision: 1, defaultRoleId: 'guest' }],
    }),
  ).toBe(true);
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
  policy?: { restricted: boolean; revision: number };
}

function fakeHost(fixture: Fixture): BridgeCall {
  return vi.fn<BridgeCall>(async (method) => {
    if (method === 'teamMode') return { ok: true, value: fakeTeamMode() };
    if (method === 'messagingConnections')
      return { ok: true, value: { checks: 'complete', bindings: fixture.bindings } };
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

it('walks a new Host through setup and ticks connecting IM as soon as it lands', async () => {
  const fixture: Fixture = { bindings: [], contacts: [], requests: 0, audit: [] };
  await act(async () =>
    root.render(<TeamWorkbench call={fakeHost(fixture)} t={zhTranslate} actions={{} as never} />),
  );
  await settle();

  expect(current()).toBe('overview');
  expect(host.querySelector('[data-team-overview]')?.getAttribute('data-team-overview')).toBe(
    'onboarding',
  );
  expect(host.querySelector('[data-team-overview-summary]')).toBeNull();
  expect(step('connectIm')?.dataset['done']).toBe('false');
  expect(step('teamMode')?.textContent).toContain(zhTranslate('team.overview.optional'));

  fixture.bindings = [connection()];
  await act(async () => {
    for (const listener of roster) listener();
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
  await settle();

  expect(step('connectIm')?.dataset['done']).toBe('true');
  expect(step('pairing')?.dataset['done']).toBe('false');

  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-team-overview-go="contactRoles"]')!.click(),
  );
  await settle();
  expect(current()).toBe('externalRoles');
});

it('shows a Host already in use its summary and recent changes instead of setup', async () => {
  const fixture: Fixture = {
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
  };
  await act(async () =>
    root.render(<TeamWorkbench call={fakeHost(fixture)} t={zhTranslate} actions={{} as never} />),
  );
  await settle();

  expect(host.querySelector('[data-team-overview]')?.getAttribute('data-team-overview')).toBe(
    'summary',
  );
  expect(host.querySelector('[data-team-overview-steps]')).toBeNull();
  const figure = (id: string): string | undefined =>
    host.querySelector<HTMLElement>(`[data-team-overview-figure="${id}"]`)?.dataset['value'];
  expect(figure('requests')).toBe('3');
  expect(figure('blocked')).toBe('1');
  expect(host.querySelector('[data-team-overview-change="a1"]')?.textContent).toContain(
    zhTranslate('team.audit.action.paused', { viewer: 'Owner', object: 'Diary' }),
  );

  expect(
    [
      ...host.querySelectorAll<HTMLElement>(
        '[data-team-overview-unfinished] [data-team-overview-step]',
      ),
    ].map((node) => node.dataset['teamOverviewStep']),
  ).toEqual(['pairing']);

  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-team-overview-open="requests"]')!.click(),
  );
  await settle();
  expect(current()).toBe('requests');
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

it('keeps the checklist when a stranger writes in before setup is done', async () => {
  const fixture: Fixture = {
    bindings: [connection()],
    contacts: [contact('unpaired')],
    requests: 0,
    audit: [],
  };
  await act(async () =>
    root.render(<TeamWorkbench call={fakeHost(fixture)} t={zhTranslate} actions={{} as never} />),
  );
  await settle();
  expect(host.querySelector('[data-team-overview]')?.getAttribute('data-team-overview')).toBe(
    'onboarding',
  );
  expect(step('connectIm')?.dataset['done']).toBe('true');
  expect(step('pairing')?.dataset['done']).toBe('false');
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
