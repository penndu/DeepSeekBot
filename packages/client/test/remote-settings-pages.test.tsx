// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).comboboxPrimitives(),
}));
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { HostClient } from '@botharness/host-client/client';
import {
  mountHostSettingsOpener,
  requestedConnectionHost,
} from '../src/client/environment-settings-source.js';
import { currentTeamMode, refreshTeamMode } from '../src/client/team-state.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { REMOTE_SETTINGS_SECTIONS } from '../src/client/remote-settings-rows.js';
import { RemoteEnvironmentSection } from '../src/client/settings-environment.js';

afterEach(() => document.body.replaceChildren());

const answers: Record<string, unknown> = {
  teamMode: { ...fakeTeamMode(), ownerPasswordSet: true },
  modelProviders: { revision: 1, providers: [] },
  engineAccounts: { revision: 1, engines: [], selections: [] },
  humanIdentity: { humanId: 'owner', defaultDisplayName: 'Ada' },
  hostPreferences: {
    revision: 1,
    values: { assignmentConcurrencyLimit: 5, showBotSessions: true, developerMode: false },
  },
  messagingApps: { apps: [], setups: [] },
  messagingDefaults: {},
  list: { bots: [] },
  gitStatus: { available: true, source: 'system', version: '2.50.0' },
};

async function open(section: string, blocked: boolean) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const called: string[] = [];
  const snapshot = {
    connection: { status: 'connected', route: 'https://studio.example.ts.net' },
  };
  const client = {
    call: async (method: string) => {
      called.push(method);
      if (!(method in answers)) throw new Error(`unexpected ${method}`);
      return answers[method];
    },
    getSnapshot: () => snapshot,
    subscribe: () => () => undefined,
    secretInputAllowed: () => !blocked,
    resource: () => ({ uri: 'connect-resource:studio:/', headers: {} }),
  };
  const environments = {
    getSnapshot: () => ({ hosts: [{ host: { hostId: 'studio', hostName: 'Studio' }, snapshot }] }),
    subscribe: () => () => undefined,
    client: () => client as unknown as HostClient,
  };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <RemoteEnvironmentSection
        environments={environments as never}
        hostId="studio"
        name="Studio"
        section={section as never}
        t={t}
      />,
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  return { text: host.textContent ?? '', called, close: () => act(() => root.unmount()) };
}

it.each([
  [REMOTE_SETTINGS_SECTIONS.hostBotRun, t('models.section.run'), 'hostPreferences'],
  [REMOTE_SETTINGS_SECTIONS.hostTeam, t('team.mode.title'), 'teamMode'],
  [REMOTE_SETTINGS_SECTIONS.hostAccount, t('profile.section.chat'), 'humanIdentity'],
  [REMOTE_SETTINGS_SECTIONS.hostImApps, t('imApps.allApps'), 'messagingApps'],
  [REMOTE_SETTINGS_SECTIONS.hostImDefaults, t('defaults.title'), 'messagingDefaults'],
  [REMOTE_SETTINGS_SECTIONS.hostImCollaboration, t('botHopLimit.title'), 'hostPreferences'],
  [REMOTE_SETTINGS_SECTIONS.hostAdvanced, t('developer.row.title'), 'gitStatus'],
  [REMOTE_SETTINGS_SECTIONS.hostModelProviders, t('modelProviders.apiKey'), 'modelProviders'],
])('%s reads the chosen Host', async (section, title, method) => {
  const page = await open(section, false);
  expect(page.text).toContain(title);
  expect(page.called).toContain(method);
  expect(page.text).not.toContain(t('modelProviders.secretsBlocked'));
  page.close();
});

it('passes a connection that may not carry secrets to the providers page', async () => {
  const page = await open(REMOTE_SETTINGS_SECTIONS.hostModelProviders, true);
  expect(page.text).toContain(t('modelProviders.secretsBlocked'));
  expect(page.text).not.toContain(t('modelProviders.add'));
  page.close();
});

it('sends the connection row to its one home instead of drawing Host details', async () => {
  const opened: string[] = [];
  const release = mountHostSettingsOpener({
    openHost: () => undefined,
    open: (section) => opened.push(section),
  });
  const page = await open(REMOTE_SETTINGS_SECTIONS.hostConnections, false);
  expect(page.text).toContain('Studio');
  expect(page.text).toContain(t('team.ownerPassword.title'));
  expect(page.text).toContain(t('environment.settings.connectionHere', { name: 'Studio' }));
  await act(async () =>
    [...document.querySelectorAll('button')]
      .find((entry) => entry.textContent === t('privateTunnel.panel.manage'))
      ?.click(),
  );
  expect(opened).toEqual(['devices']);
  expect(requestedConnectionHost()).toEqual({ hostId: 'studio' });
  page.close();
  release();
});

it('follows the viewer on the chosen Host, offers no local app setup, and leaves this Host alone', async () => {
  const owner = answers['teamMode'];
  const page = async () => {
    const shown = await open(REMOTE_SETTINGS_SECTIONS.hostImApps, false);
    const labels = [...document.querySelectorAll('button')].map((entry) => entry.textContent);
    expect(labels).not.toContain(t('imApps.manage'));
    expect(labels).not.toContain(t('imApps.create'));
    expect(shown.text).not.toContain(t('team.imConnections.title'));
    shown.close();
    document.body.replaceChildren();
    return shown.text;
  };
  const ownerText = await page();
  expect(ownerText).toContain(t('imApps.description'));
  expect(ownerText).toContain(t('imApps.remoteEmptyHint'));
  expect(ownerText).not.toContain(t('imApps.emptyHint'));
  answers['teamMode'] = fakeTeamMode({ kind: 'member' });
  const local = vi.fn(async () => ({ ok: true as const, value: owner }));
  await refreshTeamMode(local);
  const text = await page();
  answers['teamMode'] = owner;
  expect(text).toContain(t('imApps.memberDescription'));
  expect(currentTeamMode(local)?.viewer.kind).toBe('owner');
});
