// @vitest-environment jsdom
import { act, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Scroll = { onScroll(event: unknown): void };

type Navigation = {
  getParent(): Navigation | undefined;
  getState(): { routes: { name: string }[] } | undefined;
  isFocused(): boolean;
  addListener(type: 'focus', callback: () => void): () => void;
};

const state = vi.hoisted(() => ({
  focus: undefined as (() => void | (() => void)) | undefined,
  effects: [] as (() => void | (() => void))[],
  handler: undefined as Scroll | undefined,
  navigation: undefined as unknown,
}));

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('../src/ui/primitives/use-system-reduced-motion', () => ({
  useSystemReducedMotion: () => true,
}));
vi.mock('react-native-reanimated', async () => {
  const shim = await import('./reanimated-shim');
  return {
    ...shim,
    useSharedValue: <T,>(initial: T) => useRef({ value: initial }).current,
    useAnimatedScrollHandler: (handlers: Scroll) => {
      state.handler = handlers;
      return handlers;
    },
  };
});
vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const slot = useRef<number | undefined>(undefined);
    slot.current ??= state.effects.length;
    state.effects[slot.current] = effect;
    state.focus = effect;
  },
  useNavigation: () => state.navigation,
}));

const { HideChromeWhile, TabChromeContext, useHideChromeOnScroll } =
  await import('../src/ui/shell/tab-chrome');
const { interfacePreferences } = await import('../src/ui/interface-preferences');

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const at = (y: number) => ({
  contentOffset: { y },
  contentInset: { top: 0, bottom: 0 },
  contentSize: { height: 4000 },
  layoutMeasurement: { height: 800 },
});

function stacks() {
  const listeners = new Set<() => void>();
  const nav = { tabsFocused: true, screenFocused: true };
  const tabs: Navigation = {
    getParent: () => undefined,
    getState: () => ({ routes: [{ name: '(tabs)' }, { name: 'bot/[slug]' }] }),
    isFocused: () => nav.tabsFocused,
    addListener: (_type, callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
  };
  const home: Navigation = {
    getParent: () => tabs,
    getState: () => ({ routes: [{ name: '(home)' }, { name: '(settings)' }] }),
    isFocused: () => nav.tabsFocused,
    addListener: () => () => undefined,
  };
  const screen: Navigation = {
    getParent: () => home,
    getState: () => ({ routes: [{ name: 'index' }, { name: 'dm/[slug]' }] }),
    isFocused: () => nav.tabsFocused && nav.screenFocused,
    addListener: () => () => undefined,
  };
  state.navigation = screen;
  const push = () => {
    nav.tabsFocused = false;
  };
  const pop = () => {
    nav.tabsFocused = true;
    for (const listener of [...listeners]) listener();
  };
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  return { nav, push, pop, frame, listeners };
}

function timeline(initial: number) {
  const frames: number[] = [];
  let current = initial;
  const hidden = {
    get value() {
      return current;
    },
    set value(next: number) {
      current = next;
      frames.push(next);
    },
  };
  return { hidden, frames };
}

function Probe({ enabled, offset }: { enabled: boolean; offset?: { value: number } }) {
  useHideChromeOnScroll(enabled, offset as never);
  return null;
}

function focusScreen() {
  const cleanups = state.effects.map((effect) => effect());
  return () => {
    for (const cleanup of cleanups) if (typeof cleanup === 'function') cleanup();
  };
}

beforeEach(() => {
  state.effects = [];
});

describe('hiding the chrome on scroll', () => {
  beforeEach(() => {
    stacks();
  });

  const mount = async (enabled: boolean, optedIn = true) => {
    interfacePreferences.setHideBarsOnScroll(optedIn);
    const hidden = { value: 0 };
    const root = createRoot(document.createElement('div'));
    await act(async () =>
      root.render(
        <TabChromeContext value={{ hidden: hidden as never, islandTop: 100 }}>
          <Probe enabled={enabled} />
        </TabChromeContext>,
      ),
    );
    return { hidden, root };
  };

  it('hides while Chats is focused and scrolls down', async () => {
    const { hidden, root } = await mount(true);
    const blur = state.focus!();
    state.handler!.onScroll(at(100));
    state.handler!.onScroll(at(300));
    expect(hidden.value).toBe(1);
    if (typeof blur === 'function') blur();
    expect(hidden.value).toBe(0);
    await act(async () => root.unmount());
  });

  it('ignores a scroll event that arrives after Chats lost focus', async () => {
    const { hidden, root } = await mount(true);
    const blur = state.focus!();
    state.handler!.onScroll(at(100));
    if (typeof blur === 'function') blur();
    state.handler!.onScroll(at(300));
    state.handler!.onScroll(at(600));
    expect(hidden.value).toBe(0);
    await act(async () => root.unmount());
  });

  it('keeps the bars on screen by default', async () => {
    const { hidden, root } = await mount(true, false);
    state.focus!();
    state.handler!.onScroll(at(100));
    state.handler!.onScroll(at(600));
    expect(hidden.value).toBe(0);
    await act(async () => root.unmount());
  });

  it('never hides while browsing is off, such as during search', async () => {
    const { hidden, root } = await mount(false);
    state.focus!();
    state.handler!.onScroll(at(100));
    state.handler!.onScroll(at(600));
    expect(hidden.value).toBe(0);
    await act(async () => root.unmount());
  });

  it('reports the list offset for the top fade even while the bars never hide', async () => {
    interfacePreferences.setHideBarsOnScroll(false);
    const offset = { value: -1 };
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<Probe enabled={false} offset={offset} />));
    state.focus!();
    state.handler!.onScroll(at(0));
    expect(offset.value).toBe(0);
    state.handler!.onScroll(at(37));
    expect(offset.value).toBe(37);
    await act(async () => root.unmount());
  });
});

describe('the island across a page pushed over the tabs', () => {
  const mount = async (node: ReactNode, hidden: { value: number }) => {
    const root = createRoot(document.createElement('div'));
    await act(async () =>
      root.render(
        <TabChromeContext value={{ hidden: hidden as never, islandTop: 100 }}>
          {node}
        </TabChromeContext>,
      ),
    );
    return root;
  };

  it('never shows the island while an approval page slides over the inline Bot profile', async () => {
    const { push, pop } = stacks();
    const { hidden, frames } = timeline(0);
    const root = await mount(<HideChromeWhile hidden />, hidden);
    const blur = state.focus!();
    expect(frames).toEqual([1]);
    frames.length = 0;
    push();
    if (typeof blur === 'function') blur();
    pop();
    state.focus!();
    expect(frames.every((frame) => frame === 1)).toBe(true);
    expect(hidden.value).toBe(1);
    await act(async () => root.unmount());
  });

  it('keeps the island hidden on the Profile page through repeated pushes and pops', async () => {
    const { push, pop } = stacks();
    const { hidden, frames } = timeline(0);
    const root = await mount(<HideChromeWhile hidden />, hidden);
    let blur = state.focus!();
    frames.length = 0;
    for (let round = 0; round < 4; round += 1) {
      push();
      if (typeof blur === 'function') blur();
      pop();
      blur = state.focus!();
      expect(hidden.value).toBe(1);
    }
    expect(frames.every((frame) => frame === 1)).toBe(true);
    await act(async () => root.unmount());
  });

  it('shows the island when the profile closes or another tab takes focus', async () => {
    stacks();
    const { hidden } = timeline(0);
    const root = await mount(<HideChromeWhile hidden />, hidden);
    const blur = state.focus!();
    expect(hidden.value).toBe(1);
    if (typeof blur === 'function') blur();
    expect(hidden.value).toBe(0);
    await act(async () => root.unmount());
  });

  it('shows the island once the tabs return without the hiding screen', async () => {
    const { nav, push, pop, frame, listeners } = stacks();
    const { hidden, frames } = timeline(0);
    const root = await mount(<HideChromeWhile hidden />, hidden);
    const blur = state.focus!();
    push();
    if (typeof blur === 'function') blur();
    expect(hidden.value).toBe(1);
    nav.screenFocused = false;
    pop();
    await frame();
    expect(frames.at(-1)).toBe(0);
    expect(listeners.size).toBe(0);
    await act(async () => root.unmount());
  });

  it('keeps a scrolled-away island hidden while a settings page slides over the list', async () => {
    interfacePreferences.setHideBarsOnScroll(true);
    const { push, pop } = stacks();
    const { hidden, frames } = timeline(0);
    const root = await mount(<Probe enabled />, hidden);
    const blur = state.focus!();
    state.handler!.onScroll(at(100));
    state.handler!.onScroll(at(300));
    expect(hidden.value).toBe(1);
    frames.length = 0;
    push();
    if (typeof blur === 'function') blur();
    pop();
    state.focus!();
    expect(frames.every((frame) => frame === 1)).toBe(true);
    await act(async () => root.unmount());
  });

  for (const order of ['list first', 'profile first'] as const) {
    it(`keeps the island hidden on the Profile through every push and pop (${order})`, async () => {
      interfacePreferences.setHideBarsOnScroll(false);
      const { push, pop, frame } = stacks();
      const { hidden, frames } = timeline(0);
      const owners =
        order === 'list first' ? (
          <>
            <Probe enabled />
            <HideChromeWhile hidden />
          </>
        ) : (
          <>
            <HideChromeWhile hidden />
            <Probe enabled />
          </>
        );
      const root = await mount(owners, hidden);
      let blur = focusScreen();
      expect(hidden.value).toBe(1);
      frames.length = 0;
      for (let page = 0; page < 4; page += 1) {
        push();
        blur();
        expect(hidden.value).toBe(1);
        pop();
        blur = focusScreen();
        await frame();
        expect(hidden.value).toBe(1);
      }
      expect(frames.every((value) => value === 1)).toBe(true);
      frames.length = 0;
      blur();
      expect(frames).toEqual([0]);
      await act(async () => root.unmount());
    });
  }

  it('shows the island once when the DM closes while a page covers the Profile', async () => {
    interfacePreferences.setHideBarsOnScroll(false);
    const { nav, push, pop, frame, listeners } = stacks();
    const { hidden, frames } = timeline(0);
    const root = await mount(
      <>
        <Probe enabled />
        <HideChromeWhile hidden />
      </>,
      hidden,
    );
    const blur = focusScreen();
    frames.length = 0;
    push();
    blur();
    nav.screenFocused = false;
    await act(async () => root.unmount());
    pop();
    await frame();
    expect(frames).toEqual([0]);
    expect(listeners.size).toBe(0);
  });
});
