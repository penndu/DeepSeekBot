// @vitest-environment jsdom
import { act, createElement, useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({
  os: 'android',
  shown: [] as (() => void)[],
  setFocusTo: vi.fn(),
  keyboard: [] as (() => void)[],
}));

vi.mock('react-native-keyboard-controller', async () => ({
  ...(await import('./keyboard-controller-shim')),
  KeyboardController: { setFocusTo: device.setFocusTo },
  KeyboardEvents: {
    addListener: (event: string, listener: () => void) => {
      if (event === 'keyboardWillShow') device.keyboard.push(listener);
      return {
        remove: () => device.keyboard.splice(device.keyboard.indexOf(listener), 1),
      };
    },
  },
}));
vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return {
    ...shim,
    Platform: {
      ...shim.Platform,
      Version: 36,
      get OS() {
        return device.os;
      },
    },
    Modal: (props: { children?: ReactNode; onShow?: () => void; visible?: boolean }) => {
      if (props.onShow !== undefined) device.shown.push(props.onShow);
      return props.visible === true
        ? createElement('div', { role: 'dialog' }, props.children)
        : null;
    },
    TextInput: function TextInput(props: Record<string, unknown> & { ref?: Ref<unknown> }) {
      const area = useRef<HTMLTextAreaElement>(null);
      useImperativeHandle(props.ref, () => ({
        focus: () => area.current?.focus(),
        blur: () => area.current?.blur(),
        isFocused: () => document.activeElement === area.current,
      }));
      return createElement('textarea', {
        ref: area,
        'aria-label': props['accessibilityLabel'],
        'data-autofocus': String(props['autoFocus'] === true),
        value: props['value'],
        onChange: () => undefined,
      });
    },
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { DraftEditor } from '../src/ui/chat/draft-editor';
import { t } from '../src/ui/strings';

let root: Root | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  device.setFocusTo.mockClear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  device.shown.length = 0;
  device.keyboard.length = 0;
  vi.useRealTimers();
});

async function open(os: string): Promise<HTMLTextAreaElement> {
  device.os = os;
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      createElement(DraftEditor, {
        value: '',
        canSend: false,
        onChange: () => undefined,
        onSend: () => undefined,
        onClose: () => undefined,
      }),
    ),
  );
  return container.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${t.editDraft}"]`)!;
}

const showModal = () =>
  act(() => {
    for (const shown of device.shown) shown();
  });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const keyboardRises = () =>
  act(() => {
    for (const listener of [...device.keyboard]) listener();
  });

describe('draft editor keyboard', () => {
  it('waits for the Android window, then focuses the editor', async () => {
    const field = await open('android');
    expect(field.dataset['autofocus']).toBe('false');
    await wait(1000);
    expect(document.activeElement).not.toBe(field);
    await showModal();
    await wait(0);
    expect(document.activeElement).toBe(field);
  });

  it('asks Android for the keyboard again until it starts to rise, for at most half a second', async () => {
    await open('android');
    await showModal();
    await wait(0);
    expect(device.setFocusTo).not.toHaveBeenCalled();
    await wait(100);
    expect(device.setFocusTo).toHaveBeenCalledExactlyOnceWith('current');
    await wait(100);
    expect(device.setFocusTo).toHaveBeenCalledTimes(2);
    await wait(1000);
    expect(device.setFocusTo).toHaveBeenCalledTimes(4);
  });

  it('stops asking once the keyboard rises', async () => {
    await open('android');
    await showModal();
    await wait(100);
    await keyboardRises();
    await wait(1000);
    expect(device.setFocusTo).toHaveBeenCalledOnce();
  });

  it('stops asking when the editor closes', async () => {
    await open('android');
    await showModal();
    await wait(0);
    act(() => root?.unmount());
    root = undefined;
    await wait(1000);
    expect(device.setFocusTo).not.toHaveBeenCalled();
    expect(device.keyboard).toHaveLength(0);
  });

  it('keeps the iOS keyboard rising with the sheet', async () => {
    const field = await open('ios');
    expect(field.dataset['autofocus']).toBe('true');
    await showModal();
    await wait(1000);
    expect(device.setFocusTo).not.toHaveBeenCalled();
    expect(device.keyboard).toHaveLength(0);
  });
});
