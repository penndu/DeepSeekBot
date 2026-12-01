// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { createRequire, Module } = await import('node:module');
  const local = createRequire(import.meta.url);
  for (const name of ['mic', 'mic-off', 'videocam', 'videocam-off', 'call-end']) {
    const path = local.resolve(`../assets/call/${name}.xml`);
    const asset = new Module(path);
    asset.exports = name;
    local.cache[path] = asset;
  }
});

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: { OS: 'android', select: (options: { android?: unknown }) => options.android },
}));
vi.mock('@expo/ui/jetpack-compose', () => ({
  Host: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock('../src/ui/primitives/material-icon-button.android', () => ({
  MaterialIconButton: ({
    style,
    source,
    label,
    size,
    width,
    disabled,
    onPress,
  }: {
    style: string;
    source: string;
    label: string;
    size: number;
    width: number;
    disabled: boolean;
    onPress(): void;
  }) =>
    createElement(
      'button',
      {
        disabled,
        onClick: onPress,
        'data-style': style,
        'data-icon': source,
        'data-wide': String(width > size),
      },
      label,
    ),
}));

import { CallControl } from '../src/ui/chat/call-control.android';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function mount(props: Omit<Parameters<typeof CallControl>[0], 'size' | 'onPress'>) {
  const onPress = vi.fn();
  const view = document.createElement('div');
  root = createRoot(view);
  act(() => root?.render(createElement(CallControl, { ...props, size: 72, onPress })));
  const button = view.querySelector('button')!;
  return { button, data: { ...button.dataset }, onPress };
}

it('keeps hanging up the only wide, red control', () => {
  expect(mount({ kind: 'hang-up', label: 'Hang up' }).data).toEqual({
    style: 'danger',
    icon: 'call-end',
    wide: 'true',
  });
  act(() => root?.unmount());
  expect(mount({ kind: 'mute', label: 'Mute' }).data).toEqual({
    style: 'field',
    icon: 'mic',
    wide: 'false',
  });
});

it('fills an active control and says that the camera is on', () => {
  const muted = mount({ kind: 'mute', label: 'Unmute', active: true });
  expect(muted.data).toMatchObject({ style: 'filled', icon: 'mic-off' });
  act(() => root?.unmount());
  const camera = mount({ kind: 'camera', label: 'Camera', active: true });
  expect(camera.data).toMatchObject({ style: 'filled', icon: 'videocam' });
  expect(camera.button.textContent).toBe(`Camera, ${t.selectedChoice}`);
});

it('does nothing while disabled', () => {
  const { button, onPress } = mount({ kind: 'mute', label: 'Mute', disabled: true });
  act(() => button.click());
  expect(onPress).not.toHaveBeenCalled();
});
