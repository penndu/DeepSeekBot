// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  ExternalContact,
  ExternalContactBot,
} from '@botharness/host-protocol/external-contacts';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import { BotContactsTab } from '../src/client/team-workbench/bot-contacts-tab.js';
import { ExternalContactsSection } from '../src/client/team-workbench/external-contacts-section.js';
import { reachText } from '../src/client/team-workbench/external-contact-model.js';
import { canManageBotContacts, visibleSections } from '../src/client/team-workbench/sections.js';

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
});

const LARK = 'a'.repeat(64);
const SLACK = 'b'.repeat(64);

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

function contact(overrides: Partial<ExternalContact> = {}): ExternalContact {
  return {
    id: LARK,
    platform: 'feishu',
    workspaceId: null,
    actorId: 'ou_ann',
    name: 'Ann',
    bots: [bot('support'), bot('sales')],
    accessibleBotSlugs: ['sales', 'support'],
    ...overrides,
  };
}

const bots = [
  { slug: 'support', displayName: '客服助手' },
  { slug: 'sales', displayName: '销售助手' },
];

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) await act(async () => Promise.resolve());
}

function find(selector: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node;
}

function fakeHost(blocks: Map<string, boolean>, legacy = new Set<string>()) {
  const queries: unknown[] = [];
  const changes: unknown[] = [];
  const call = vi.fn<BridgeCall>(async (method, args) => {
    if (method === 'list') return { ok: true, value: { bots } };
    if (method === 'externalRoles')
      return {
        ok: true,
        value: {
          roles: [
            {
              id: 'regulars',
              name: '老客户',
              botScope: { kind: 'all' },
              behavior: '',
              policy: [],
              capabilities: [],
              deniedCapabilities: [],
              revision: 1,
            },
          ],
        },
      };
    if (method === 'externalContacts') {
      const query = args['query'] as { botSlugs?: string[]; status?: string };
      queries.push(query);
      const all = [
        contact({
          bots: ['support', 'sales'].map((slug) => {
            const person = blocks.get(`${LARK}:${slug}`) === true;
            const old = legacy.has(`${LARK}:${slug}`);
            return bot(slug, {
              personBlocked: person,
              hasLegacyBlock: old,
              status: person || old ? 'blocked' : 'paired',
              canSpeak: !person && !old,
            });
          }),
        }),
        contact({
          id: SLACK,
          platform: 'slack',
          workspaceId: 'T1',
          actorId: 'U1',
          name: 'Ann (Slack)',
          bots: [bot('support', { status: 'requested', roleIds: [], canSpeak: false })],
          accessibleBotSlugs: [],
        }),
      ];
      const selected = query.botSlugs?.length ? query.botSlugs : ['support', 'sales'];
      const contacts = all
        .map((item) => ({ ...item, bots: item.bots.filter((b) => selected.includes(b.slug)) }))
        .filter((item) => item.bots.length > 0)
        .filter(
          (item) =>
            !query.status ||
            query.status === 'all' ||
            item.bots.some((b) => b.status === query.status),
        );
      return { ok: true, value: { contacts } };
    }
    if (method === 'externalContactBlock') {
      const input = args['input'] as { slug: string; contactId: string; blocked: boolean };
      changes.push(input);
      blocks.set(`${input.contactId}:${input.slug}`, input.blocked);
      return { ok: true, value: { blocked: input.blocked } };
    }
    return { ok: false, error: { code: 'unexpected', message: method, details: {} } };
  });
  return { call, queries, changes };
}

it('shows external contacts to the Owner, bots.manageAll and im.bind holders only', () => {
  const ids = (view: never) =>
    visibleSections({ view, roles: [], members: [] }).map((section) => section.id);
  const member = (permissions: string[]) =>
    ({
      ...fakeTeamMode({ kind: 'member', humanId: 'ann', permissions }),
      enabled: true,
    }) as never;
  expect(ids({ ...fakeTeamMode(), enabled: true } as never)).toContain('externalContacts');
  expect(ids(member(['bots.manageAll']))).toContain('externalContacts');
  expect(ids(member(['im.bind']))).toContain('externalContacts');
  expect(ids(member([]))).not.toContain('externalContacts');
  const viewer = (permissions: string[]) =>
    fakeTeamMode({ kind: 'member', humanId: 'ann', permissions }).viewer as never;
  expect(canManageBotContacts(viewer(['im.bind']), 'ann')).toBe(true);
  expect(canManageBotContacts(viewer(['im.bind']), 'bob')).toBe(false);
  expect(canManageBotContacts(viewer(['bots.manageAll']), 'bob')).toBe(true);
});

it('says honestly where a block reaches for each platform', () => {
  expect(reachText(zhTranslate, contact({ platform: 'discord' }))).toContain('所有 Discord App');
  expect(reachText(zhTranslate, contact({ platform: 'slack', workspaceId: 'T1' }))).toContain(
    '所有 Slack App',
  );
  for (const platform of ['feishu', 'weixin', 'qq'])
    expect(reachText(zhTranslate, contact({ platform }))).toContain('只作用于这个联系人用过的 App');
});

it('lists one row per contact and filters by status and by Bots on the Host', async () => {
  const { call, queries } = fakeHost(new Map());
  await act(async () => root.render(<ExternalContactsSection call={call} t={zhTranslate} />));
  await settle();

  expect(document.querySelectorAll('[data-external-contact]')).toHaveLength(2);
  expect(find(`[data-external-contact="${LARK}"]`).textContent).toContain('客服助手');
  expect(find(`[data-external-contact="${LARK}"]`).textContent).toContain('销售助手');
  expect(find('[data-external-contact-detail]').textContent).toContain('老客户');
  expect(queries.at(-1)).toEqual({ botSlugs: [], status: 'all', limit: 100 });

  const requested = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
    (node) => node.textContent === '申请中',
  );
  await act(async () => requested?.click());
  await settle();
  expect(queries.at(-1)).toEqual({ botSlugs: [], status: 'requested', limit: 100 });
  expect(document.querySelectorAll('[data-external-contact]')).toHaveLength(1);

  const all = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
    (node) => node.textContent === '全部',
  );
  await act(async () => all?.click());
  await settle();

  const input = find('[data-external-contacts-bots] input') as HTMLInputElement;
  await act(async () => input.focus());
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  await act(async () => {
    setter?.call(input, '销售');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
  );
  await settle();
  expect(queries.at(-1)).toEqual({ botSlugs: ['sales'], status: 'all', limit: 100 });
  expect(find('[data-multi-combobox-chip="sales"]').textContent).toContain('销售助手');
  expect(document.querySelectorAll('[data-external-contact]')).toHaveLength(1);

  await act(async () =>
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })),
  );
  await settle();
  expect(queries.at(-1)).toEqual({ botSlugs: [], status: 'all', limit: 100 });
  expect(document.querySelector('[data-multi-combobox-chip]')).toBeNull();
});

it('blocks only after confirmation and shows the Bot page the same record', async () => {
  const blocks = new Map<string, boolean>();
  const { call, changes } = fakeHost(blocks);
  await act(async () => root.render(<ExternalContactsSection call={call} t={zhTranslate} />));
  await settle();

  await act(async () => find('[data-external-contact-block="support"]').click());
  await settle();
  expect(changes).toEqual([]);
  const dialog = find('[role="dialog"]');
  expect(dialog.textContent).toContain('只作用于对方用过的 App');
  await act(async () => find('[role="dialog"] button[type="submit"]').click());
  await settle();
  expect(changes).toEqual([{ slug: 'support', contactId: LARK, blocked: true }]);
  expect(
    find('[data-external-contact-bot="support"] [data-external-contact-status]').dataset[
      'externalContactStatus'
    ],
  ).toBe('blocked');
  expect(document.querySelector('[data-external-contact-unblock="support"]')).not.toBeNull();

  await act(async () => root.render(<div />));
  await act(async () =>
    root.render(<BotContactsTab call={call} t={zhTranslate} slug="support" botName="客服助手" />),
  );
  await settle();
  expect(
    find(`[data-external-contact="${LARK}"] [data-external-contact-status]`).dataset[
      'externalContactStatus'
    ],
  ).toBe('blocked');
  await act(async () => find('[data-external-contact-unblock="support"]').click());
  await settle();
  expect(changes.at(-1)).toEqual({ slug: 'support', contactId: LARK, blocked: false });
  expect(blocks.get(`${LARK}:support`)).toBe(false);
  expect(document.querySelector(`[data-external-contact-block="support"]`)).not.toBeNull();
});

it('keeps a legacy App block visible after the person block is cleared', async () => {
  const blocks = new Map([[`${LARK}:support`, true]]);
  const { call } = fakeHost(blocks, new Set([`${LARK}:support`]));
  await act(async () => root.render(<ExternalContactsSection call={call} t={zhTranslate} />));
  await settle();

  expect(find('[data-external-contact-bot="support"] [data-external-contact-legacy]')).toBeTruthy();
  await act(async () => find('[data-external-contact-unblock="support"]').click());
  await settle();
  const row = find('[data-external-contact-bot="support"]');
  expect(row.querySelector('[data-external-contact-legacy]')).not.toBeNull();
  expect(
    row.querySelector<HTMLElement>('[data-external-contact-status]')?.dataset[
      'externalContactStatus'
    ],
  ).toBe('blocked');
  expect(find('[data-external-contact-detail]').textContent).toContain(
    '还需要去 Bot 的「IM 角色与配对」→「已屏蔽」解除',
  );
});

it('explains a refused block inside the dialog', async () => {
  const call = vi.fn<BridgeCall>(async (method) => {
    if (method === 'list') return { ok: true, value: { bots } };
    if (method === 'externalRoles') return { ok: true, value: { roles: [] } };
    if (method === 'externalContacts')
      return { ok: true, value: { contacts: [contact({ bots: [bot('support')] })] } };
    return {
      ok: false,
      error: { code: 'sender-block-owner', message: 'sender-block-owner', details: {} },
    };
  });
  await act(async () =>
    root.render(<BotContactsTab call={call} t={zhTranslate} slug="support" botName="客服助手" />),
  );
  await settle();
  await act(async () => find('[data-external-contact-block="support"]').click());
  await act(async () => find('[role="dialog"] button[type="submit"]').click());
  await settle();
  expect(find('[role="dialog"]').textContent).toContain('Owner 不能被屏蔽');
});
