// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ os: 'android', shown: [] as (() => void)[] }));

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return {
    ...shim,
    Platform: {
      ...shim.Platform,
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
    TextInput: (props: Record<string, unknown>) =>
      createElement('textarea', {
        ref: props['ref'],
        'aria-label': props['accessibilityLabel'],
        'data-autofocus': String(props['autoFocus'] === true),
        value: props['value'],
        onChange: () => undefined,
      }),
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { DraftEditor } from '../src/ui/chat/draft-editor';
import { t } from '../src/ui/strings';

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  device.shown.length = 0;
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

async function showModal(): Promise<void> {
  await act(async () => {
    for (const shown of device.shown) shown();
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

describe('draft editor focus', () => {
  it('asks for the Android keyboard once its window is shown, not while it mounts', async () => {
    const field = await open('android');
    expect(field.dataset['autofocus']).toBe('false');
    expect(document.activeElement).not.toBe(field);
    await showModal();
    expect(document.activeElement).toBe(field);
  });

  it('keeps the iOS keyboard rising with the sheet', async () => {
    const field = await open('ios');
    expect(field.dataset['autofocus']).toBe('true');
    await showModal();
    expect(document.activeElement).toBe(field);
  });
});
