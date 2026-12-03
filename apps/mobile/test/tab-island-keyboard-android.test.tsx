// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

type Style = { bottom?: number; transform?: { translateY: number }[] };

const seen = vi.hoisted(() => ({
  composer: undefined as Style | undefined,
  scroll: undefined as { offset: number; blankSpace: number } | undefined,
  keyboard: { height: 0, progress: 0 },
}));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: () => undefined }));
vi.mock('react-native-reanimated', () => ({
  default: {
    View: ({ children, style }: { children?: ReactNode; style: [unknown, Style] }) => {
      seen.composer = style[1];
      return children;
    },
  },
  useDerivedValue: (compute: () => number) => ({ value: compute() }),
  useAnimatedStyle: (compute: () => unknown) => compute(),
}));
vi.mock('react-native-keyboard-controller', () => ({
  KeyboardProvider: ({ children }: { children: ReactNode }) => children,
  KeyboardChatScrollView: (props: { offset: number; blankSpace: { value: number } }) => {
    seen.scroll = { offset: props.offset, blankSpace: props.blankSpace.value };
    return null;
  },
  useKeyboardHandler: () => undefined,
  useReanimatedKeyboardAnimation: () => ({
    height: { value: -seen.keyboard.height },
    progress: { value: seen.keyboard.progress },
  }),
}));

import { ChatIslandInset } from '../src/ui/primitives/chat-keyboard';
import { KeyboardChatFrame } from '../src/ui/primitives/keyboard-frame.android';
import {
  useChatOverlayStyle,
  useChatScrollAdapter,
} from '../src/ui/primitives/chat-scroll.android';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const keyboard = { onStart: () => {}, onEnd: () => {}, onInsetChange: () => {} };

function Timeline({ overlay }: { overlay: (style: Style) => void }) {
  const render = useChatScrollAdapter(keyboard, false);
  overlay(useChatOverlayStyle() as unknown as Style);
  return <>{render({})}</>;
}

function frame(island: number, height: number, target: number) {
  seen.keyboard = { height, progress: target === 0 ? 0 : height / target };
  let overlay: Style = {};
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <ChatIslandInset value={island}>
        <KeyboardChatFrame
          composer={<span />}
          backgroundColor="white"
          onMount={() => {}}
          onComposerLayout={() => {}}
        >
          <Timeline overlay={(style) => (overlay = style)} />
        </KeyboardChatFrame>
      </ChatIslandInset>,
    ),
  );
  act(() => root.unmount());
  const { offset } = seen.scroll!;
  return {
    composer: -seen.composer!.transform![0]!.translateY,
    overlay: -overlay.transform![0]!.translateY,
    overlayBottom: overlay.bottom,
    list: island + (target === 0 ? 0 : (height * Math.max(0, target - offset)) / target),
  };
}

describe('Android chat over the tab island', () => {
  it('moves the Composer, its overlays and the newest message together on every keyboard frame', () => {
    const island = 104;
    const target = 320;
    for (const height of [0, 20, 80, 104, 160, 240, 300, 320, 240, 104, 40, 0]) {
      const lifts = frame(island, height, target);
      expect(lifts.overlay).toBeCloseTo(lifts.composer, 6);
      expect(lifts.overlayBottom).toBeUndefined();
      expect(lifts.list).toBeCloseTo(lifts.composer, 6);
    }
  });

  it('rests on the island when closed and on the keyboard when open', () => {
    expect(frame(104, 0, 320).composer).toBe(104);
    expect(frame(104, 320, 320).composer).toBe(320);
    expect(seen.scroll).toEqual({ offset: 104, blankSpace: 104 });
  });

  it('follows the keyboard alone without an island', () => {
    expect(frame(0, 150, 300)).toMatchObject({ composer: 150, overlay: 150, list: 150 });
    expect(seen.scroll).toEqual({ offset: 0, blankSpace: 0 });
  });
});
