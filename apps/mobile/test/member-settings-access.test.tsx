// @vitest-environment jsdom
import { act, useLayoutEffect, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { push, session, team } = vi.hoisted(() => ({
  push: vi.fn(),
  session: { current: {} as { saved?: unknown; client?: unknown } },
  team: { permissions: [] as string[], owner: false },
}));

vi.mock('expo-symbols', () => ({ SymbolView: () => null }));
vi.mock('../src/ui/primitives/row-icon', () => ({ RowIcon: () => null }));
vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-gesture-handler', () => import('./gesture-handler-shim'));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('react-native-worklets', () => ({
  scheduleOnRN: <A extends unknown[]>(callback: (...args: A) => void, ...args: A) =>
    callback(...args),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back() {} }),
  useNavigation: () => ({ setOptions() {}, addListener: () => () => {} }),
  useFocusEffect: (work: () => void) => useLayoutEffect(work, [work]),
}));
vi.mock('../src/ui/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../src/account/native-account-profile', () => ({
  accountProfile: { getSnapshot: () => ({ status: 'signed-out' }), refresh: vi.fn() },
  useAccountProfile: () => ({ status: 'signed-out' }),
}));
vi.mock('../src/host/host-session', () => ({ useHostSession: () => session.current }));
vi.mock('../src/host/human-profile', () => ({
  loadHumanIdentity: vi.fn(async () => undefined),
  useHumanIdentity: () => ({ identity: undefined, avatar: undefined, mount: undefined }),
}));
vi.mock('@botharness/host-client/people', () => ({
  readTeamMode: vi.fn(async () => ({
    enabled: true,
    viewer: { permissions: [...team.permissions], owner: team.owner },
  })),
}));
vi.mock('../src/ui/native-app-build', () => ({ currentAppBuild: () => ({}) }));
vi.mock('../src/ui/chat/message-menu', () => ({ copyMessage: vi.fn() }));
vi.mock('../src/ui/shell/usage-card', () => ({ UsageCard: () => null }));
vi.mock('../src/ui/shell/statistics-settings', () => ({ StatisticsSettings: () => null }));
vi.mock('../src/ui/shell/message-display-settings', () => ({ MessageDisplaySetting: () => null }));
vi.mock('../src/ui/shell/activity-count-settings', () => ({ ActivityCountLink: () => null }));
vi.mock('../src/ui/shell/haptic-feedback-setting', () => ({ HapticFeedbackSetting: () => null }));
vi.mock('../src/ui/shell/delivery-receipt-setting', () => ({ DeliveryReceiptSetting: () => null }));
vi.mock('../src/ui/shell/send-jump-setting', () => ({ SendJumpSetting: () => null }));
vi.mock('../src/features/pinned-tab/tab-bar-settings', () => ({ TabBarLink: () => null }));
vi.mock('../src/features/sessions/session-requests-setting', () => ({
  SessionRequestsSetting: () => null,
}));
vi.mock('../src/ui/shell/account-profile-row', () => ({ AccountProfileRow: () => null }));
vi.mock('../src/ui/shell/settings-tab-page', () => ({
  SettingsTabPage: ({ children }: { children: ReactElement }) => children,
}));
vi.mock('../src/ui/shell/environment-settings-row', () => ({
  EnvironmentSettingsRow: () => null,
  useEnvironmentFooter: () => undefined,
}));
vi.mock('../src/ui/chat/model-settings-screen', () => ({
  useModels: () => ({
    value: {
      presets: [
        { id: 'default', name: 'Default', orchestrator: null, sub: { choices: [], default: null } },
        { id: 'fast', name: 'Fast' },
      ],
      groups: [],
      models: [],
    },
    error: undefined,
    busy: false,
    refresh: vi.fn(),
  }),
}));
vi.mock('@botharness/host-client/model-plans', async (original) => ({
  ...(await original<typeof import('@botharness/host-client/model-plans')>()),
  createModelPreset: vi.fn(),
}));
vi.mock('../src/ui/voice/voice-settings-screen', () => ({
  VoiceSettings: () => <span>voice-page</span>,
}));
vi.mock('../src/ui/prompt-preset-settings', () => ({
  PromptPresetSettings: () => <span>prompts-page</span>,
}));
vi.mock('../src/ui/chat/model-route-text', () => ({
  presetDetail: () => 'detail',
  presetFront: () => undefined,
}));
vi.mock('../src/ui/chat/model-route-label', () => ({ RouteIcon: () => null }));
vi.mock('../src/ui/chat/routing-group-links', () => ({
  RoutingGroupLink: ({ item }: { item: { kind: string } }) => <span>{`group-${item.kind}`}</span>,
}));
vi.mock('../src/ui/primitives/sheet-page', () => ({
  SheetPage: ({ children }: { children: ReactElement }) => children,
}));

import { MethodRefused } from '@botharness/host-client/client';
import SettingsScreen from '../app/(tabs)/(settings)/settings';
import { ModelConfigurationScreen } from '../src/ui/chat/model-configuration-screen';
import { ModelPresetNewScreen } from '../src/ui/chat/model-preset-new-screen';
import { modelErrorText } from '../src/ui/chat/member-engine-text';
import { createModelPreset } from '@botharness/host-client/model-plans';
import VoiceRoute from '../app/settings/voice';
import PromptsRoute from '../app/settings/prompts';
import { readTeamMode } from '@botharness/host-client/people';
import {
  MEMBER_ACCESS_FOLLOW_MS,
  markMemberClient,
  refreshMemberPermissions,
  settingsViewerOf,
  watchViewerAccess,
} from '../src/host/member-permissions';
import { settingsAccess } from '../src/host/settings-access';
import { ImAppsScreen } from '../src/ui/messaging/im-apps';
import { LoadFailed, errorText } from '../src/ui/request-parts';
import { StorageSettings, type StorageSettingsPort } from '../src/ui/storage-settings';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  push.mockReset();
});

async function render(element: ReactElement): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(element));
  await act(async () => undefined);
  return host;
}

const button = (view: HTMLElement, label: string) =>
  view.querySelector<HTMLElement>(`[aria-label="${label}"]`);

const rows = {
  providers: `${t.modelProviders.title}, ${t.modelProviders.hint}`,
  voice: `${t.voiceSettings.title}, ${t.voiceSettings.rowHint}`,
  models: `${t.modelConfig.title}, ${t.modelConfig.rowHint}`,
  imApps: `${t.imApps.title}, ${t.imApps.rowHint}`,
  prompts: `${t.prompts.title}, ${t.prompts.hint}`,
  hostStorage: `${t.storage.title}, ${t.storage.hint}`,
  phoneStorage: `${t.storage.title}, ${t.storage.phoneHint}`,
};

function fakeClient() {
  const listeners = new Set<(resource: string | undefined) => void>();
  return {
    client: {
      onResource: (listener: (resource: string | undefined) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    push: (resource: string | undefined) => listeners.forEach((listener) => listener(resource)),
  };
}

async function signIn(kind: 'owner' | 'member', permissions: string[] = []) {
  team.owner = kind === 'owner';
  team.permissions = permissions;
  const fake = fakeClient();
  session.current = {
    client: fake.client,
    saved: {
      hostId: `${kind}-host`,
      ...(kind === 'member' ? { member: { humanId: 'human-ada', role: 'member' } } : {}),
    },
  };
  if (kind === 'member') markMemberClient(fake.client as never);
  watchViewerAccess(fake.client as never);
  await refreshMemberPermissions(fake.client as never);
  return fake;
}

describe('member Settings follow the Host access data', () => {
  beforeEach(() => {
    team.permissions = [];
    team.owner = false;
  });

  it('hides computer pages the member cannot read and keeps this phone’s Storage one tap away', async () => {
    await signIn('member');
    const view = await render(<SettingsScreen />);
    for (const label of [rows.providers, rows.voice, rows.imApps, rows.prompts, rows.hostStorage])
      expect(button(view, label)).toBeNull();
    expect(button(view, rows.models)).not.toBeNull();
    await act(async () => button(view, rows.phoneStorage)!.click());
    expect(push).toHaveBeenCalledWith('/settings/storage');
  });

  it('shows a page as soon as the Owner grants it, without reopening Settings', async () => {
    const fake = await signIn('member');
    const view = await render(<SettingsScreen />);
    expect(button(view, rows.providers)).toBeNull();
    team.permissions = ['modelSources.manage', 'im.bind'];
    await act(async () => fake.push('viewer-access'));
    await act(async () => undefined);
    expect(button(view, rows.providers)).not.toBeNull();
    expect(button(view, rows.imApps)).not.toBeNull();
    team.permissions = [];
    await act(async () => fake.push('viewer-access'));
    await act(async () => undefined);
    expect(button(view, rows.providers)).toBeNull();
  });

  it('catches up when the live stream restarts after a missed access push', async () => {
    const fake = await signIn('member');
    const view = await render(<SettingsScreen />);
    expect(button(view, rows.imApps)).toBeNull();
    team.permissions = ['im.bind'];
    await act(async () => fake.push(undefined));
    await act(async () => undefined);
    expect(button(view, rows.imApps)).not.toBeNull();
  });

  it('reads access again when Settings gains focus', async () => {
    await signIn('member');
    team.permissions = ['im.bind'];
    const view = await render(<SettingsScreen />);
    expect(button(view, rows.imApps)).not.toBeNull();
  });

  it('picks up added access on an open Settings screen without a push', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await signIn('member');
      const view = await render(<SettingsScreen />);
      expect(button(view, rows.imApps)).toBeNull();
      team.permissions = ['im.bind'];
      await act(async () => vi.advanceTimersByTimeAsync(MEMBER_ACCESS_FOLLOW_MS));
      expect(button(view, rows.imApps)).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the newest access read when an older one answers last', async () => {
    const fake = await signIn('member');
    let answerOld: () => void = () => undefined;
    vi.mocked(readTeamMode).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerOld = () =>
            resolve({ enabled: true, viewer: { permissions: [], owner: false } } as never);
        }),
    );
    const old = refreshMemberPermissions(fake.client as never);
    team.permissions = ['im.bind'];
    await refreshMemberPermissions(fake.client as never);
    answerOld();
    await old;
    expect(settingsViewerOf(fake.client as never)?.team?.permissions).toContain('im.bind');
  });

  it('does not keep re-reading access for the Owner', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await signIn('owner');
      await render(<SettingsScreen />);
      const reads = vi.mocked(readTeamMode).mock.calls.length;
      await act(async () => vi.advanceTimersByTimeAsync(MEMBER_ACCESS_FOLLOW_MS * 3));
      expect(vi.mocked(readTeamMode).mock.calls.length).toBe(reads);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps every row for the Owner', async () => {
    await signIn('owner');
    const view = await render(<SettingsScreen />);
    for (const label of [
      rows.providers,
      rows.voice,
      rows.models,
      rows.imApps,
      rows.prompts,
      rows.hostStorage,
    ])
      expect(button(view, label)).not.toBeNull();
  });

  it('shows Model configuration read-only with who can change it', async () => {
    await signIn('member');
    const view = await render(<ModelConfigurationScreen />);
    expect(view.textContent).toContain(t.ownerOnly.change);
    expect(view.textContent).toContain('Fast');
    expect(view.textContent).not.toContain(t.modelConfig.newPreset);
    expect(view.textContent).not.toContain('group-add');
  });

  it('keeps Model configuration editable for the Owner', async () => {
    await signIn('owner');
    const view = await render(<ModelConfigurationScreen />);
    expect(view.textContent).not.toContain(t.ownerOnly.change);
    expect(view.textContent).toContain(t.modelConfig.newPreset);
    expect(view.textContent).toContain('group-add');
  });

  it('reads model presets as read-only unless the member may configure models', () => {
    const member = { member: true, team: { permissions: [] } };
    expect(settingsAccess('environment-models', member)).toBe('read');
    expect(settingsAccess('environment-model-providers', member)).toBe('hidden');
    expect(
      settingsAccess('environment-models', {
        member: true,
        team: { permissions: ['models.configure'] },
      }),
    ).toBe('write');
    expect(settingsAccess('environment-storage', { member: false, team: undefined })).toBe('write');
  });
});

describe('member pages opened directly', () => {
  beforeEach(() => {
    team.permissions = [];
    team.owner = false;
  });

  async function typeName(view: HTMLElement, name: string) {
    const field = view.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
    await act(async () => {
      const prototype =
        field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, name);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  it('says only the Owner can change it when a new preset is refused', async () => {
    await signIn('member', ['models.configure']);
    vi.mocked(createModelPreset).mockRejectedValueOnce(
      new MethodRefused('permission-required', 'permission-required'),
    );
    const view = await render(<ModelPresetNewScreen />);
    await typeName(view, 'Night');
    await act(async () => button(view, t.modelConfig.create)!.click());
    await act(async () => undefined);
    expect(view.textContent).toContain(t.ownerOnly.change);
    expect(view.textContent).not.toContain('permission-required');
  });

  it('turns New preset read-only when the Owner revokes model configuration while it is open', async () => {
    const fake = await signIn('member', ['models.configure']);
    const view = await render(<ModelPresetNewScreen />);
    expect(button(view, t.modelConfig.create)).not.toBeNull();
    team.permissions = [];
    await act(async () => fake.push('viewer-access'));
    await act(async () => undefined);
    expect(button(view, t.modelConfig.create)).toBeNull();
    expect(view.querySelector('input, textarea')).toBeNull();
    expect(view.textContent).toContain(t.ownerOnly.change);
  });

  it.each([
    ['Voice', VoiceRoute, 'voice-page'],
    ['Prompt presets', PromptsRoute, 'prompts-page'],
  ] as const)('shows %s to a member only as the Owner sentence', async (_name, Route, body) => {
    await signIn('member');
    const view = await render(<Route />);
    expect(view.textContent).toContain(t.ownerOnly.view);
    expect(view.textContent).not.toContain(body);
    expect(button(view, t.tryAgain)).toBeNull();
  });

  it.each([
    ['Voice', VoiceRoute, 'voice-page'],
    ['Prompt presets', PromptsRoute, 'prompts-page'],
  ] as const)('keeps %s for the Owner', async (_name, Route, body) => {
    await signIn('owner');
    const view = await render(<Route />);
    expect(view.textContent).toContain(body);
    expect(view.textContent).not.toContain(t.ownerOnly.view);
  });

  it('maps a refused model settings save to the Owner sentence', () => {
    expect(modelErrorText(new MethodRefused('permission-required', 'x'), 'allowed')).toBe(
      t.ownerOnly.change,
    );
  });
});

describe('Host refusals for a member', () => {
  it('says only the Owner can change it instead of the raw code', () => {
    for (const code of ['permission-required', 'owner-required', 'forbidden'])
      expect(errorText(new MethodRefused(code, code))).toBe(t.ownerOnly.change);
    expect(errorText(new MethodRefused('invalid-input', 'Name is too long'))).toBe(
      'Name is too long',
    );
  });

  it('treats the member allow-list refusal as Owner-only, but not other access denials', () => {
    const noAllow = 'remote access: botharness/messagingApps: access denied (no-allow)';
    expect(
      errorText(
        new MethodRefused('remote-access/denied', noAllow, {
          action: 'botharness/messagingApps',
          reason: 'no-allow',
        }),
      ),
    ).toBe(t.ownerOnly.change);
    expect(errorText(new MethodRefused('remote-access/denied', noAllow))).toBe(t.ownerOnly.change);
    const hidden = 'remote access: botharness/channelGet: access denied (channel-hidden)';
    expect(errorText(new MethodRefused('remote-access/denied', hidden))).toBe(hidden);
  });

  it('opens IM apps by direct link without im.bind with the Owner sentence and no Retry', async () => {
    const call = vi.fn(async () => {
      throw new MethodRefused(
        'remote-access/denied',
        'remote access: botharness/messagingApps: access denied (no-allow)',
        { action: 'botharness/messagingApps', reason: 'no-allow' },
      );
    });
    const view = await render(<ImAppsScreen host={{ call } as never} bots={[]} />);
    await act(async () => undefined);
    expect(view.textContent).toContain(t.ownerOnly.view);
    expect(view.textContent).not.toContain('no-allow');
    expect(button(view, t.tryAgain)).toBeNull();
  });

  it('offers no Retry for a page the member cannot open', async () => {
    const view = await render(
      <LoadFailed error={new MethodRefused('permission-required', 'x')} onRetry={vi.fn()} />,
    );
    expect(view.textContent).toContain(t.ownerOnly.view);
    expect(view.textContent).not.toContain('permission-required');
    expect(button(view, t.tryAgain)).toBeNull();
  });

  it('still offers Retry for a failed read', async () => {
    const view = await render(<LoadFailed error={new Error('offline')} onRetry={vi.fn()} />);
    expect(button(view, t.tryAgain)).not.toBeNull();
  });

  it('opens Storage for a member with this phone’s storage only', async () => {
    const usage = vi.fn(async () => {
      throw new MethodRefused('permission-required', 'x');
    });
    const port = {
      usage,
      preview: vi.fn(),
      confirm: vi.fn(),
      previewMessages: vi.fn(),
      confirmMessages: vi.fn(),
      clearImageCache: vi.fn(async () => undefined),
    } as unknown as StorageSettingsPort;
    const view = await render(<StorageSettings port={port} host={false} />);
    expect(usage).not.toHaveBeenCalled();
    expect(view.textContent).toContain(t.storage.phone);
    expect(button(view, t.tryAgain)).toBeNull();
  });
});
