// @vitest-environment jsdom
import { act, createElement, Fragment, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const rows = vi.hoisted(
  () => [] as { fullSwipe: boolean | undefined; passRightDrag: boolean | undefined }[],
);

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-gesture-handler', () => import('./gesture-handler-shim'));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('../src/ui/shell/icons', () => import('./shell-icons-shim'));
vi.mock('../src/ui/primitives/swipe-row', async (actual) => ({
  ...(await actual<typeof import('../src/ui/primitives/swipe-row')>()),
  SwipeRow: (props: { fullSwipe?: boolean; passRightDrag?: boolean; children: ReactNode }) => {
    rows.push({ fullSwipe: props.fullSwipe, passRightDrag: props.passRightDrag });
    return createElement(Fragment, null, props.children);
  },
}));

const { RoutineGroupCard } = await import('../src/ui/chat/profile-routines');

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('never runs a routine on a full swipe and leaves a right drag to the tab pager', async () => {
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <RoutineGroupCard
        group="daily"
        first
        routines={[
          {
            id: 'a',
            title: 'Morning digest',
            trigger: { kind: 'daily', time: '09:00', timeZone: 'Asia/Tokyo' },
            enabled: true,
          },
        ]}
        changes={{
          runNow: vi.fn(),
          setEnabled: vi.fn(),
          remove: vi.fn(),
        }}
        onOpen={undefined}
        onChanged={() => undefined}
      />,
    ),
  );
  expect(rows.at(-1)).toEqual({ fullSwipe: false, passRightDrag: true });
  await act(async () => root.unmount());
});
