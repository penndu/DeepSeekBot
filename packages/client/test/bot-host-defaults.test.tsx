// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));
const fixture = vi.hoisted(() => ({
  hosts: [] as { host: { hostId: string; hostName: string; member?: object } }[],
}));
vi.mock('../src/client/remote-hosts.js', async (original) => ({
  ...(await original<typeof import('../src/client/remote-hosts.js')>()),
  remoteHosts: () => ({
    getSnapshot: () => ({ hosts: fixture.hosts, avatars: new Map(), tab: 'all' }),
    subscribe: () => () => {},
  }),
}));

import type { BridgeActions } from '../src/client/actions.js';
import { BotDefaultRow, type BotDefaultSection } from '../src/client/bot-default-row.js';
import { BotOverridesSection, loadBotOverrides } from '../src/client/bot-overrides.js';
import { BotOwningHost } from '../src/client/bot-settings-host.js';
import { BotSettings } from '../src/client/bot-settings.js';
import type { BridgeCall } from '../src/client/bridge-transport.js';
import { mountHostSettingsOpener } from '../src/client/environment-settings-source.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { refreshTeamMode } from '../src/client/team-state.js';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import { MessageHostContext, type MessageHost } from '../src/client/message-host.js';

const remote = { hostId: 'studio', hostName: 'Studio' };
const messageHost = { hostId: 'studio', client: {}, current: () => true } as unknown as MessageHost;
const actions: Pick<BridgeActions, 'teamCall'> = {};

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let settings: BotSettings;
let release: () => void;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  fixture.hosts = [{ host: remote }];
  settings = new BotSettings();
  release = mountHostSettingsOpener(settings);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  release();
});
const render = (node: ReactElement, on?: MessageHost) =>
  act(async () =>
    root.render(<MessageHostContext.Provider value={on}>{node}</MessageHostContext.Provider>),
  );
const row = (section: BotDefaultSection) => (
  <BotDefaultRow section={section} value="谨慎" actions={actions} t={t} />
);
const change = () =>
  [...host.querySelectorAll('button')].find((node) => node.textContent === t('botDefault.change'));

it.each([
  ['auto-approval', 'environment-approvals'],
  ['prompts', 'environment-prompts'],
  ['voice', 'environment-voice'],
  ['models', 'environment-bot-run'],
] as const)('opens %s on the Host that owns the Bot', async (section, remoteSection) => {
  await render(row(section), messageHost);
  expect(host.textContent).toContain(t('botDefault.title', { value: '谨慎' }));
  await act(async () => change()!.click());
  expect(settings.getSnapshot()).toMatchObject({
    open: true,
    sectionId: remoteSection,
    host: { remote },
  });
  settings.close();
  await render(row(section));
  await act(async () => change()!.click());
  expect(settings.getSnapshot()).toMatchObject({ open: true, sectionId: section });
  expect(settings.getSnapshot().host?.remote).toBeUndefined();
});

it('never falls back to the local page when the owning Host has none or is gone', async () => {
  await render(row('connectors'), messageHost);
  expect(host.textContent).toContain(t('botDefault.title', { value: '谨慎' }));
  expect(change()).toBeUndefined();
  fixture.hosts = [];
  await render(row('prompts'), { ...messageHost });
  expect(change()).toBeUndefined();
  expect(settings.getSnapshot().open).toBe(false);
});

it('hides the link from a Team member who cannot open that Host page', async () => {
  fixture.hosts = [{ host: { ...remote, member: { humanId: 'm' } } }];
  await render(row('prompts'), messageHost);
  expect(change()).toBeUndefined();
});

it('hides the template default link from a member who can only change the reviewer model', async () => {
  const teamCall: BridgeCall = vi.fn(async () => ({
    ok: true as const,
    value: fakeTeamMode({ kind: 'member', permissions: ['approvals.reviewer'] }),
  }));
  await refreshTeamMode(teamCall);
  await render(<BotDefaultRow section="auto-approval" value="谨慎" actions={{ teamCall }} t={t} />);
  expect(host.textContent).toContain(t('botDefault.title', { value: '谨慎' }));
  expect(change()).toBeUndefined();
});

it('names the Host that owns the Bot', async () => {
  await render(<BotOwningHost t={t} />, messageHost);
  expect(host.textContent).toBe('Studio');
});

it('lists the Bots that set their own value and hides the row when the Host cannot answer', async () => {
  const call: BridgeCall = vi.fn(async () => ({
    ok: true,
    value: { section: 'voice', bots: [{ slug: 'ada', displayName: 'Ada' }] },
  })) as never;
  expect(await loadBotOverrides(call, 'voice')).toEqual([{ slug: 'ada', displayName: 'Ada' }]);
  await render(
    <BotOverridesSection section="voice" actions={{ teamCall: call } as BridgeActions} t={t} />,
  );
  expect(host.textContent).toContain(t('botOverrides.title', { count: 1 }));
  expect(host.querySelector('[data-overriding-bot]')).toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>('button')!.click());
  expect(host.querySelector('[data-overriding-bot="ada"]')?.textContent).toBe('Ada');
  const older: BridgeCall = vi.fn(async () => {
    throw new Error('unknown-method');
  }) as never;
  await render(
    <BotOverridesSection section="voice" actions={{ teamCall: older } as BridgeActions} t={t} />,
  );
  expect(host.querySelector('[data-bot-overrides]')).toBeNull();
});
