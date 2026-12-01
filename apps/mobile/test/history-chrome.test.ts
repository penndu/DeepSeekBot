import { expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
vi.mock('react-native-reanimated', () => ({
  useSharedValue: (value: number) => ({ value }),
  withTiming: (value: number) => value,
  useAnimatedReaction: () => undefined,
  useAnimatedScrollHandler: () => undefined,
  runOnJS: (fn: unknown) => fn,
}));

const { historyDistance, historyScroll } = await import('../src/ui/chat/history-chrome');
const { chromeScroll, chromeShown } = await import('../src/ui/shell/tab-chrome');

const frame = { contentSize: { height: 3000 }, layoutMeasurement: { height: 800 } };

it('measures the distance from the latest message on the top-down iOS list', () => {
  expect(historyDistance({ ...frame, contentOffset: { y: 2200 } }, false)).toEqual({
    distance: 0,
    end: 2200,
  });
  expect(historyDistance({ ...frame, contentOffset: { y: 1700 } }, false).distance).toBe(500);
  expect(
    historyDistance(
      { ...frame, contentOffset: { y: 2200 }, contentInset: { top: 100, bottom: 60 } },
      false,
    ),
  ).toEqual({ distance: 60, end: 2360 });
});

it('measures the distance from the latest message on the inverted Android list', () => {
  expect(historyDistance({ ...frame, contentOffset: { y: 0 } }, true).distance).toBe(0);
  expect(historyDistance({ ...frame, contentOffset: { y: 640 } }, true).distance).toBe(640);
});

it('clamps rubber-band overscroll at both edges', () => {
  expect(historyDistance({ ...frame, contentOffset: { y: -40 } }, true).distance).toBe(0);
  expect(historyDistance({ ...frame, contentOffset: { y: 2300 } }, false).distance).toBe(0);
  expect(historyDistance({ ...frame, contentOffset: { y: -50 } }, false).distance).toBe(2200);
});

function drive(offsets: number[], inverted: boolean) {
  return offsets.reduce((state, y) => {
    const { distance, end } = historyDistance({ ...frame, contentOffset: { y } }, inverted);
    return chromeScroll(state, distance, end);
  }, chromeShown).hidden;
}

it('hides while reading toward older messages and returns toward the latest on both lists', () => {
  expect(drive([2200, 2190, 2100, 2000], false)).toBe(true);
  expect(drive([2200, 2000, 2010, 2060], false)).toBe(false);
  expect(drive([0, 10, 120, 300], true)).toBe(true);
  expect(drive([0, 300, 290, 240], true)).toBe(false);
});

it('ignores jitter below the threshold and shows again at the latest message', () => {
  expect(drive([2200, 2000, 2005, 1998], false)).toBe(true);
  expect(drive([0, 300, 1], true)).toBe(false);
});

it('does not read the room freed by the Composer as a scroll', () => {
  const hidden = historyScroll(historyScroll(chromeShown, 300, 2200, false), 500, 2200, false);
  expect(hidden.hidden).toBe(true);
  const lowered = historyScroll(hidden, 436, 2136, true);
  expect(lowered.hidden).toBe(true);
  expect(historyScroll(lowered, 430, 2136, false).hidden).toBe(true);
  const shown = historyScroll(lowered, 330, 2136, false);
  expect(shown.hidden).toBe(false);
  expect(historyScroll(shown, 394, 2200, true).hidden).toBe(false);
});

it('shows the chrome when a resize lands on the latest message', () => {
  const hidden = historyScroll(historyScroll(chromeShown, 300, 2200, false), 500, 2200, false);
  expect(historyScroll(hidden, 0, 2136, true).hidden).toBe(false);
});
