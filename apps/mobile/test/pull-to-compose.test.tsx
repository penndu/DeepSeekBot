// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Platform, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));

const { played } = await import('./expo-haptics-shim');
const { pulledPast, usePullToCompose } = await import('../src/ui/chat/pull-to-compose');
const { pullToCompose } = await import('../src/ui/design/tokens');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LAYOUT = 800;
const HAIRLINE = 1;
const os = Platform.OS;

afterEach(() => {
  Object.assign(Platform, { OS: os });
});

beforeEach(() => {
  played.length = 0;
});

type Frame = { offset: number; velocity?: number };
type History = { name: string; content: number };

const histories: History[] = [
  { name: 'empty', content: 0 },
  { name: 'short', content: 300 },
  { name: 'long', content: 3000 },
];

const platforms = [
  {
    os: 'ios',
    inverted: false,
    threshold: pullToCompose.threshold,
    newest: (content: number) => Math.max(0, content - LAYOUT),
    up: (rest: number, by: number): Frame => ({ offset: rest + by, velocity: 1 }),
    content: (history: number) => history,
    down: (rest: number, by: number): Frame => ({ offset: rest - by, velocity: -1 }),
    middle: (content: number) => Math.max(0, content - LAYOUT) / 2,
  },
  {
    os: 'android',
    inverted: true,
    threshold: pullToCompose.stretch,
    newest: () => 0,
    up: (rest: number, by: number): Frame => ({ offset: rest - by, velocity: -1 }),
    content: (history: number) => Math.max(history, LAYOUT + HAIRLINE),
    down: (_rest: number, by: number, content: number): Frame => ({
      offset: Math.min(content - LAYOUT, by),
      velocity: 1,
    }),
    middle: (content: number) => Math.max(0, content - LAYOUT) / 2,
  },
] as const;

function event(frame: Frame, content: number) {
  return {
    nativeEvent: {
      velocity: { x: 0, y: frame.velocity ?? 0 },
      contentOffset: { x: 0, y: frame.offset },
      contentSize: { height: content },
      layoutMeasurement: { height: LAYOUT },
    },
  } as NativeSyntheticEvent<NativeScrollEvent>;
}

function mount(platform: (typeof platforms)[number], enabled = true) {
  Object.assign(Platform, { OS: platform.os });
  const onCompose = vi.fn();
  const probe: { current?: ReturnType<typeof usePullToCompose> } = {};
  function Probe() {
    probe.current = usePullToCompose({ enabled, inverted: platform.inverted, onCompose });
    return null;
  }
  act(() => createRoot(document.createElement('div')).render(<Probe />));
  const pull = () => probe.current!;
  const drag = (content: number, from: Frame, ...path: Frame[]) =>
    act(() => {
      pull().onScrollBeginDrag(event(from, content));
      for (const frame of path) pull().onScroll(event(frame, content));
      pull().onScrollEndDrag(event(path.at(-1) ?? from, content));
    });
  return { onCompose, pull, drag };
}

it('measures only the pull past where the drag began', () => {
  expect(pulledPast(130, 100)).toBe(30);
  expect(pulledPast(70, 100)).toBe(0);
});

describe.each(platforms)('pull to compose on $os', (platform) => {
  const contentOf = (history: History) => platform.content(history.content);
  const rest = (history: History) => platform.newest(contentOf(history));
  const at = (offset: number): Frame => ({ offset });

  it.each(histories)(
    'focuses the composer once an upward overscroll past the $name history end passes the threshold',
    (history) => {
      const { onCompose, pull, drag } = mount(platform);
      const start = rest(history);
      act(() => {
        pull().onScrollBeginDrag(event(at(start), contentOf(history)));
        pull().onScroll(event(platform.up(start, platform.threshold - 1), contentOf(history)));
      });
      expect(played).toEqual([]);
      expect(pull().ready).toBe(false);
      act(() => pull().onScroll(event(platform.up(start, platform.threshold), contentOf(history))));
      expect(pull().ready).toBe(true);
      expect(played).toEqual(['impact:light']);
      act(() =>
        pull().onScrollEndDrag(
          event(platform.up(start, platform.threshold + 4), contentOf(history)),
        ),
      );
      expect(onCompose).toHaveBeenCalledTimes(1);
      expect(played).toEqual(['impact:light']);
      drag(contentOf(history), at(start), platform.up(start, platform.threshold - 1));
      expect(onCompose).toHaveBeenCalledTimes(1);
    },
  );

  it.each(histories)('never focuses the composer when pulling down a $name history', (history) => {
    const { onCompose, drag } = mount(platform);
    const start = rest(history);
    for (const by of [8, platform.threshold, platform.threshold * 3])
      drag(contentOf(history), at(start), platform.down(start, by, contentOf(history)));
    expect(onCompose).not.toHaveBeenCalled();
    expect(played).toEqual([]);
  });

  it('never focuses from the middle of a long history, even when the drag reaches the end', () => {
    const { onCompose, drag } = mount(platform);
    const content = platform.content(3000);
    const middle = platform.middle(content);
    const end = platform.newest(content);
    drag(content, at(middle), at(end), platform.up(end, platform.threshold * 3));
    expect(onCompose).not.toHaveBeenCalled();
    expect(played).toEqual([]);
  });

  it('cancels when the pull eases back below the threshold before release', () => {
    const { onCompose, pull } = mount(platform);
    const content = contentOf(histories[0]!);
    const start = rest(histories[0]!);
    act(() => {
      pull().onScrollBeginDrag(event(at(start), content));
      pull().onScroll(event(platform.up(start, platform.threshold + 10), content));
    });
    expect(pull().ready).toBe(true);
    act(() => {
      pull().onScroll(event(platform.up(start, 10), content));
      pull().onScrollEndDrag(event(platform.up(start, 10), content));
    });
    expect(pull().ready).toBe(false);
    expect(onCompose).not.toHaveBeenCalled();
  });

  it('stays off where there is no composer to open', () => {
    const { onCompose, drag } = mount(platform, false);
    const start = rest(histories[0]!);
    drag(contentOf(histories[0]!), at(start), platform.up(start, platform.threshold * 2));
    expect(onCompose).not.toHaveBeenCalled();
    expect(played).toEqual([]);
  });
});
