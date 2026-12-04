// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { createRequire, Module } = await import('node:module');
  const local = createRequire(import.meta.url);
  const path = local.resolve('../assets/header/arrow-back.xml');
  const asset = new Module(path);
  asset.exports = 'arrow-back';
  local.cache[path] = asset;
});

vi.mock('react-native', async () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-image', () => ({
  Image: ({ testID, contentFit }: { testID: string; contentFit: string }) =>
    createElement('img', { alt: '', 'data-testid': testID, 'data-fit': contentFit }),
}));
vi.mock('@expo/ui/jetpack-compose', () => ({
  Host: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock('../src/ui/primitives/material-icon-button.android', () => ({
  MaterialIconButton: ({
    style,
    source,
    label,
    id,
    onPress,
  }: {
    style: string;
    source: string;
    label: string;
    id: string;
    onPress(): void;
  }) =>
    createElement(
      'button',
      { onClick: onPress, 'data-testid': id, 'data-style': style, 'data-icon': source },
      label,
    ),
}));

import { ProfileBackButton } from '../src/ui/chat/profile-back-button.android';
import { ProfileHero } from '../src/ui/chat/profile-hero';
import { botBanner } from '../src/marketplace/artwork';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function mount(node: ReactNode) {
  const view = document.createElement('div');
  root = createRoot(view);
  act(() => root?.render(node));
  return view;
}

it('draws the Android profile back as a standard icon button without a container', () => {
  const onPress = vi.fn();
  const back = mount(createElement(ProfileBackButton, { onPress })).querySelector(
    '[data-testid="profile-back"]',
  ) as HTMLElement;
  expect({ ...back.dataset, label: back.textContent }).toEqual({
    testid: 'profile-back',
    style: 'standard',
    icon: 'arrow-back',
    label: t.back,
  });
  act(() => back.click());
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('crops the default banner to fill the whole banner region', () => {
  const banner = mount(
    createElement(ProfileHero, {
      banner: { source: botBanner({ displayName: 'Tob' }) },
      avatar: null,
      name: 'Tob',
    }),
  ).querySelector('[data-testid="profile-banner"]') as HTMLElement;
  expect({ ...banner.dataset }).toEqual({ testid: 'profile-banner', fit: 'cover' });
});
