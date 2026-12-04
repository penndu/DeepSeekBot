// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null, Circle: () => null }));
vi.mock('../src/ui/primitives/system-list-sheet', () => ({
  SystemListSheet: () => {
    throw new Error('the Session filter sheet renders the shared Activity filter content');
  },
}));
vi.mock('../src/ui/chat/sheet', () => ({
  SHEET_GROUP: 'raised',
  Sheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? <section data-testid="sheet">{children}</section> : null,
}));

const { t } = await import('../src/ui/strings');
const { ActivityFilterContent } = await import('../src/ui/shell/activity-filters');
const { HostSessionOptionsSheet } = await import('../src/ui/shell/host-session-options');
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function mount(node: ReactNode) {
  const view = document.createElement('div');
  document.body.append(view);
  const root = createRoot(view);
  act(() => root.render(node));
  return { view, unmount: () => act(() => root.unmount()) };
}

const headers = (view: HTMLElement) =>
  [...view.querySelectorAll('[role="header"]')].map((el) => el.textContent);
const radios = (view: HTMLElement) => [...view.querySelectorAll<HTMLElement>('[role="radio"]')];
const reset = (view: HTMLElement) =>
  [...view.querySelectorAll<HTMLElement>('[role="button"]')].find(
    (el) => el.getAttribute('aria-label') === t.activityReset,
  );

it('renders Session filters with the shared Activity filter content', () => {
  const pick = vi.fn();
  const onReset = vi.fn();
  const session = mount(
    <HostSessionOptionsSheet
      open
      onReset={onReset}
      onClose={() => {}}
      groups={[
        {
          id: 'sort',
          label: t.hostSessions.sortLabel,
          selected: 'created',
          choices: [
            { id: 'last-human-turn', label: 'Last human turn', select: () => {} },
            { id: 'created', label: 'Creation time', select: pick },
          ],
        },
        {
          id: 'bots',
          label: t.hostSessions.botSessionsLabel,
          selected: 'show',
          choices: [
            { id: 'show', label: 'Show', select: () => {} },
            { id: 'hide', label: 'Hide', select: () => {} },
          ],
        },
      ]}
    />,
  );
  const activity = mount(
    <ActivityFilterContent
      bots={[]}
      channels={[]}
      filter={{ section: 'all', bot: undefined }}
      sort="default"
      onFilter={() => {}}
      onSort={() => {}}
      onClose={() => {}}
    />,
  );
  try {
    expect(session.view.querySelector('[data-testid="filter-options"]')).not.toBeNull();
    expect(activity.view.querySelector('[data-testid="filter-options"]')).not.toBeNull();
    expect(headers(session.view)).toEqual([
      t.hostSessions.options,
      t.hostSessions.sortLabel,
      t.hostSessions.botSessionsLabel,
    ]);
    expect(
      radios(session.view).map((el) => [el.dataset['testid'], el.getAttribute('aria-checked')]),
    ).toEqual([
      ['host-sessions-sort-last-human-turn', 'false'],
      ['host-sessions-sort-created', 'true'],
      ['host-sessions-bots-show', 'true'],
      ['host-sessions-bots-hide', 'false'],
    ]);
    expect(radios(session.view)[0]?.getAttribute('style')).toBe(
      radios(activity.view)[0]?.getAttribute('style'),
    );
    act(() => radios(session.view)[1]?.click());
    expect(pick).toHaveBeenCalledOnce();
    expect(reset(activity.view)).toBeDefined();
    act(() => reset(session.view)?.click());
    expect(onReset).toHaveBeenCalledOnce();
  } finally {
    session.unmount();
    activity.unmount();
  }
});
