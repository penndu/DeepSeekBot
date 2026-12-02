// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  BotAccessRolesView,
  BotInternalMembersView,
  RoleChannelsView,
} from '@botharness/host-client/team-roles';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import { TeamWorkbench } from '../src/client/team-workbench.js';
import type { TeamRole } from '../src/client/team-roles-bridge.js';

const roster = vi.hoisted(() => new Set<() => void>());

vi.mock('../src/client/messaging-defaults-live.js', () => ({
  subscribeMessagingDefaults: (listener: () => void) => {
    roster.add(listener);
    return () => roster.delete(listener);
  },
  observeHumanAttention: () => () => undefined,
  observeResource: () => () => undefined,
}));

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  relativeTime: () => ({ unit: 'minutes', n: 5 }),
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

const leads: TeamRole = {
  roleId: 'leads',
  name: 'Leads',
  builtin: null,
  permissions: [],
  denied: [],
  models: { kind: 'all' },
  memberCount: 1,
  policy: [],
  policyRevision: 1,
  revision: 3,
};

const channels = [
  { id: 'lobby', type: 'group', name: 'Lobby', members: ['dispatch'], humanMembers: [] },
  { id: 'ops', type: 'group', name: 'Ops room', members: [], humanMembers: [] },
  { id: 'dm-dispatch', type: 'dm', name: 'Dispatch', members: ['dispatch'], botSlug: 'dispatch' },
];

const dispatch: BotAccessRolesView = {
  slug: 'dispatch',
  displayName: 'Dispatch',
  ownerHumanId: 'owner',
  audience: 'roles',
  availableToMembers: true,
  roles: [{ roleId: 'leads', name: 'Leads', source: 'selected' }],
  invitedMembers: [],
};

function workbench(handlers: Record<string, (args: Record<string, unknown>) => unknown>) {
  return vi.fn<BridgeCall>(async (method, args) => {
    if (method === 'teamMode') return { ok: true, value: { ...fakeTeamMode(), enabled: true } };
    if (method === 'roles') return { ok: true, value: [leads] };
    if (method === 'permissionCatalog') return { ok: true, value: [] };
    if (method === 'members') return { ok: true, value: [] };
    if (method === 'channels') return { ok: true, value: { channels } };
    if (method === 'channelWorkbenchDirectory')
      return {
        ok: true,
        value: channels.flatMap((item) =>
          item.type === 'group' ? [{ id: item.id, name: item.name, visibility: 'public' }] : [],
        ),
      };
    if (method === 'channelGet')
      return {
        ok: true,
        value: {
          channel: channels.find((item) => item.id === args['channelId']),
          role: 'owner',
          visibility: { kind: 'public' },
          policy: { version: 1, everyone: {}, overrides: [] },
          admins: [],
        },
      };
    const handler = handlers[method];
    if (handler) return handler(args) as never;
    throw new Error(method);
  });
}

function links(group: string): string[] {
  return [...host.querySelectorAll<HTMLElement>(`[data-team-role-channel-group="${group}"]`)].map(
    (node) => node.textContent ?? '',
  );
}

async function rosterChanged(): Promise<void> {
  await act(async () => {
    for (const listener of [...roster]) listener();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

function selectedTab(): string | null | undefined {
  return host.querySelector('[data-team-channel-detail] [role="tab"][aria-selected="true"]')
    ?.textContent;
}

it('lists the Channels a role joins and overrides, and follows roster changes', async () => {
  let view: RoleChannelsView = {
    roleId: 'leads',
    autoJoin: [{ channelId: 'lobby', name: 'Lobby', tab: 'permissions' }],
    overrides: [],
    privateChannelsRequireInvitation: true,
  };
  const call = workbench({ roleChannels: () => ({ ok: true, value: view }) });
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await act(async () => host.querySelector<HTMLButtonElement>('[data-team-nav="roles"]')!.click());

  const card = host.querySelector('[data-team-role-channels="leads"]');
  expect(card?.textContent).toContain('私有频道靠邀请，不随角色。');
  expect(links('autoJoin')).toEqual(['Lobby打开权限']);
  expect(card?.textContent).toContain('还没有频道为这个角色单独设置权限。');

  view = {
    ...view,
    autoJoin: [...view.autoJoin, { channelId: 'ops', name: 'Ops room', tab: 'permissions' }],
    overrides: [{ channelId: 'ops', name: 'Ops room', tab: 'permissions' }],
  };
  await rosterChanged();
  expect(links('autoJoin')).toEqual(['Lobby打开权限', 'Ops room打开权限']);
  expect(links('overrides')).toEqual(['Ops room打开权限']);
  expect(call).toHaveBeenCalledWith('roleChannels', { roleId: 'leads' }, expect.anything());

  await act(async () =>
    host
      .querySelector<HTMLButtonElement>(
        '[data-team-role-channel-group="overrides"] [data-team-role-channel-open="ops"]',
      )!
      .click(),
  );
  expect(host.querySelector('[data-team-channel-detail="ops"]')).not.toBeNull();
  expect(selectedTab()).toBe('权限');
});

it('offers a retry when the role Channels cannot load', async () => {
  let reads = 0;
  const call = workbench({
    roleChannels: () => {
      if (++reads === 1) throw new Error('offline');
      return {
        ok: true,
        value: {
          roleId: 'leads',
          autoJoin: [],
          overrides: [],
          privateChannelsRequireInvitation: true,
        },
      };
    },
  });
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await act(async () => host.querySelector<HTMLButtonElement>('[data-team-nav="roles"]')!.click());
  const card = () => host.querySelector('[data-team-role-channels="leads"]');
  expect(card()?.textContent).toContain('没能载入这个角色的频道。');
  const retry = [...card()!.querySelectorAll<HTMLButtonElement>('button')].find((node) =>
    node.textContent?.includes('重试'),
  );
  await act(async () => retry!.click());
  expect(card()?.textContent).toContain('这个角色的人不会自动加入任何频道。');
});

it('shows a Bot’s internal members, recent DMs and group Channels', async () => {
  const at = '2026-11-28T10:00:00.000Z';
  let view: BotInternalMembersView = {
    slug: 'dispatch',
    displayName: 'Dispatch',
    dmMembers: [{ humanId: 'owner', displayName: 'Olivia' }],
    recentInteractions: [{ humanId: 'owner', channelId: 'dm-dispatch', at }],
    channels: [
      { channelId: 'dm-dispatch', name: 'Dispatch', type: 'dm' },
      { channelId: 'lobby', name: 'Lobby', type: 'group' },
    ],
  };
  const call = workbench({
    roleBotScope: () => {
      throw new Error('unused');
    },
    roleChannels: () => {
      throw new Error('unused');
    },
    botAccessDirectory: () => ({
      ok: true,
      value: [{ slug: 'dispatch', displayName: 'Dispatch' }],
    }),
    botAccessRoles: () => ({ ok: true, value: dispatch }),
    botInternalMembers: () => ({ ok: true, value: view }),
  });
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await act(async () => host.querySelector<HTMLButtonElement>('[data-team-nav="bots"]')!.click());
  const membersTab = [
    ...host.querySelectorAll<HTMLButtonElement>('[data-team-bot-detail] [role="tab"]'),
  ].find((node) => node.textContent === '内部成员');
  await act(async () => membersTab!.click());

  const tab = () => host.querySelector('[data-team-bot-members="dispatch"]');
  expect(host.querySelector('[data-team-bot-dm-member="owner"]')?.textContent).toContain('Olivia');
  expect(host.querySelector('[data-team-bot-interaction="owner"]')?.textContent).toContain(
    '5 分钟前',
  );
  expect(
    [...host.querySelectorAll<HTMLElement>('[data-team-bot-channel]')].map(
      (node) => node.dataset['teamBotChannel'],
    ),
  ).toEqual(['lobby']);

  view = { ...view, dmMembers: [...view.dmMembers, { humanId: 'bob', displayName: 'Bob' }] };
  await rosterChanged();
  expect(tab()?.querySelector('[data-team-bot-dm-member="bob"]')).not.toBeNull();

  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-team-bot-channel-open="lobby"]')!.click(),
  );
  expect(host.querySelector('[data-team-channel-detail="lobby"]')).not.toBeNull();
  expect(selectedTab()).toBe('Bot 1');
});

it('says a linked Channel is unavailable instead of opening another one', async () => {
  const call = workbench({
    roleChannels: () => ({
      ok: true,
      value: {
        roleId: 'leads',
        autoJoin: [{ channelId: 'gone', name: 'Gone', tab: 'permissions' }],
        overrides: [],
        privateChannelsRequireInvitation: true,
      },
    }),
  });
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await act(async () => host.querySelector<HTMLButtonElement>('[data-team-nav="roles"]')!.click());
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-team-role-channel-open="gone"]')!.click(),
  );
  expect(host.textContent).toContain('这个频道不存在，或者你看不到它。');
  expect(host.querySelector('[data-team-channel-detail]')).toBeNull();
  await act(async () =>
    host.querySelector<HTMLButtonElement>('[data-team-channel="ops"]')!.click(),
  );
  expect(host.querySelector('[data-team-channel-detail="ops"]')).not.toBeNull();
});

it('tells a viewer without member management that only their own DM access shows', async () => {
  const view: BotInternalMembersView = {
    slug: 'dispatch',
    displayName: 'Dispatch',
    dmMembers: [{ humanId: 'ann', displayName: 'Ann' }],
    recentInteractions: [],
    channels: [],
  };
  const call = vi.fn<BridgeCall>(async (method) => {
    if (method === 'teamMode')
      return {
        ok: true,
        value: {
          ...fakeTeamMode({ kind: 'member', humanId: 'ann', permissions: ['bots.createPrivate'] }),
          enabled: true,
        },
      };
    if (method === 'botAccessDirectory')
      return { ok: true, value: [{ slug: 'dispatch', displayName: 'Dispatch' }] };
    if (method === 'botAccessRoles') return { ok: true, value: dispatch };
    if (method === 'botInternalMembers') return { ok: true, value: view };
    if (method === 'channels') return { ok: true, value: { channels: [] } };
    if (method === 'channelWorkbenchDirectory') return { ok: true, value: [] };
    throw new Error(method);
  });
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await act(async () => host.querySelector<HTMLButtonElement>('[data-team-nav="bots"]')!.click());
  const membersTab = [
    ...host.querySelectorAll<HTMLButtonElement>('[data-team-bot-detail] [role="tab"]'),
  ].find((node) => node.textContent === '内部成员');
  await act(async () => membersTab!.click());
  const tab = host.querySelector('[data-team-bot-members="dispatch"]');
  expect(tab?.textContent).toContain('这里只显示你自己能不能私聊它');
  expect(tab?.textContent).not.toContain('按这个 Bot 的使用范围算出的内部成员');
});
