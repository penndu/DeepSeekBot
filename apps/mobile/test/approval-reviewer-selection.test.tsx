// @vitest-environment jsdom
import { act, createElement, type PropsWithChildren } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BotReviewer, BotReviewerOverride } from '@botharness/host-client/approval-reviewer';
import { botSettings } from '@botharness/host-client/bot-settings';
import { createHostClient } from '@botharness/host-client/client';
import { WorkspaceSheet } from '../src/ui/chat/workspace-sheet';
import { FakeHost } from '../../../packages/host-client/test/fake-host.js';
import { reviewerError } from '../src/ui/chat/reviewer-rows';
import { t } from '../src/ui/strings';

vi.mock('react-native', async () => await import('./react-native-shim'));
vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('../src/ui/primitives/settings-row', () => ({
  SettingsGroupItem: ({ children }: PropsWithChildren) => children,
  SettingsRow: ({
    title,
    detail,
    selected,
    onPress,
    testID,
  }: {
    title: string;
    detail?: string;
    selected?: boolean;
    onPress?(): void;
    testID?: string;
  }) =>
    createElement(
      'button',
      { onClick: onPress, 'aria-pressed': selected === true, 'data-testid': testID },
      title,
      detail ? ', ' + detail : '',
    ),
}));
vi.mock('../src/ui/chat/sheet', () => {
  const pass = ({ children }: PropsWithChildren) => createElement('section', null, children);
  return {
    Sheet: pass,
    SheetActions: pass,
    SheetCallout: pass,
    SheetFailed: pass,
    SheetFooter: pass,
    SheetHeading: pass,
    SheetLoading: pass,
    SheetNote: pass,
    SHEET_GROUP: 'canvas',
  };
});
vi.mock('../src/ui/primitives/app-dialog', () => ({ confirmDestructive: vi.fn() }));
vi.mock('../src/ui/shell/icons', () => ({
  CloseIcon: () => null,
  FolderIcon: () => null,
  PlusIcon: () => null,
}));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const swift = { provider: 'alpha', model: 'swift' };
const models = [{ ...swift, providerName: 'Alpha', modelName: 'swift' }];
const following: BotReviewer = {
  host: { follows: 'model', model: swift, available: true },
  bot: {
    override: null,
    effective: { follows: 'model', model: swift, available: true, source: 'host' },
  },
  models,
};

function row(choice: string): HTMLButtonElement | null {
  return host.querySelector<HTMLButtonElement>(`[data-testid="approval-reviewer-${choice}"]`);
}

async function show(
  reviewer: Parameters<typeof WorkspaceSheet>[0]['reviewer'],
  onReviewer: (override: BotReviewerOverride) => Promise<void> = async () => {},
  onPickReviewer = () => {},
  onRetryReviewer = () => {},
) {
  const fake = new FakeHost();
  const settings = botSettings(
    createHostClient({
      routes: ['https://studio.tailnet-example.ts.net'],
      credential: fake.credential,
      carrier: fake.carrier,
    }),
    'ada',
  );
  await act(async () =>
    root.render(
      <WorkspaceSheet
        visible
        botName="Ada"
        settings={settings}
        grants={{ status: 'ready', value: [] }}
        access={{ status: 'ready', value: { mode: 'workspace-write', scope: 'chat', revision: 1 } }}
        templates={{ status: 'ready', value: { templates: [], selected: null } }}
        reviewer={reviewer}
        onRetryReviewer={onRetryReviewer}
        onReviewer={onReviewer}
        onPickReviewer={onPickReviewer}
        onRetryGrants={() => {}}
        onGrantsChanged={() => {}}
        onAccess={() => {}}
        onTemplates={() => {}}
        onClose={() => {}}
      />,
    ),
  );
}

it.each([
  undefined,
  { status: 'loading' as const },
  { status: 'ready' as const, value: undefined },
])('leaves the section out until the Host confirms the viewer may change it', async (reviewer) => {
  await show(reviewer);
  expect(row('host')).toBeNull();
  expect(host.textContent).not.toContain(t.reviewerModel.title);
});

it('names the Host value and where the current model comes from', async () => {
  await show({ status: 'ready', value: following });
  expect(row('host')?.textContent).toBe(t.reviewerModel.follow('swift'));
  expect(row('host')?.getAttribute('aria-pressed')).toBe('true');
  expect(host.textContent).toContain(t.reviewerModel.source.host('swift'));
});

it('writes the own-model choice and opens the picker for a named model', async () => {
  const onReviewer = vi.fn(async () => {});
  const onPick = vi.fn();
  await show({ status: 'ready', value: following }, onReviewer, onPick);
  await act(async () => row('bot')?.click());
  expect(onReviewer).toHaveBeenCalledWith('bot');
  await act(async () => row('host')?.click());
  expect(onReviewer).toHaveBeenCalledTimes(1);
  await act(async () => row('model')?.click());
  expect(onPick).toHaveBeenCalledTimes(1);
});

it('resets a named model to the Host with null', async () => {
  const onReviewer = vi.fn(async () => {});
  await show(
    {
      status: 'ready',
      value: {
        ...following,
        bot: {
          override: swift,
          effective: { follows: 'model', model: swift, available: true, source: 'bot' },
        },
      },
    },
    onReviewer,
  );
  expect(row('model')?.textContent).toContain('swift');
  expect(host.textContent).toContain(t.reviewerModel.source.picked('swift'));
  await act(async () => row('host')?.click());
  expect(onReviewer).toHaveBeenCalledWith(null);
});

it('says an unavailable choice falls back to the Host', async () => {
  await show({
    status: 'ready',
    value: {
      ...following,
      bot: { ...following.bot, override: { provider: 'alpha', model: 'gone' } },
    },
  });
  expect(row('model')?.textContent).toContain(t.reviewerModel.missing('gone'));
  expect(host.textContent).toContain(t.reviewerModel.source.fallback('swift'));
});

it('shows a failed read with a retry and a refusal in words', async () => {
  const onRetry = vi.fn();
  await show({ status: 'failed', error: 'offline' }, undefined, undefined, onRetry);
  expect(row('host')).toBeNull();
  await show({ status: 'ready', value: following }, async () => {
    throw reviewerError(t.reviewerModel, { code: 'permission-required' });
  });
  await act(async () => row('bot')?.click());
  expect(host.textContent).toContain(t.reviewerModel.refused.permission);
});
