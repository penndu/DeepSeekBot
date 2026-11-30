// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const names = await vi.hoisted(async () => {
  const { createRequire, Module } = await import('node:module');
  const local = createRequire(import.meta.url);
  const paths = [
    'header/add',
    'header/close',
    'composer/arrow-upward',
    'composer/expand-less',
    'composer/expand-more',
    'composer/mic',
    'composer/stop',
  ];
  for (const name of paths) {
    const path = local.resolve(`../assets/${name}.xml`);
    const asset = new Module(path);
    asset.exports = name;
    local.cache[path] = asset;
  }
  return paths;
});
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('expo', () => ({ requireOptionalNativeModule: () => null, requireNativeView: () => null }));
vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return { ...shim, Platform: { ...shim.Platform, OS: 'android' } };
});
vi.mock('../src/ui/design/theme', async (load) => {
  const { resolveTheme } = await import('../src/ui/design/resolve-theme');
  return {
    ...(await load<typeof import('../src/ui/design/theme')>()),
    useDesignTheme: () => ({ ...resolveTheme('light', {}, 'android'), touch: 48, fontScale: 1 }),
  };
});
vi.mock('@expo/ui/jetpack-compose/modifiers', () => ({
  size: (...args: number[]) => ({ size: args.join('x') }),
  testID: (id: string) => ({ id }),
  semantics: ({ contentDescription }: { contentDescription: string }) => ({ contentDescription }),
}));
vi.mock('@expo/ui/jetpack-compose', () => {
  type Modifier = { size?: string; id?: string; contentDescription?: string };
  const button =
    (kind: string) =>
    ({
      children,
      enabled,
      colors,
      modifiers,
    }: {
      children?: ReactNode;
      enabled?: boolean;
      colors?: { containerColor?: string };
      modifiers?: Modifier[];
    }) =>
      createElement(
        'button',
        {
          'data-kind': kind,
          'data-fill': colors?.containerColor,
          'data-size': modifiers?.find((entry) => entry.size)?.size,
          'data-testid': modifiers?.find((entry) => entry.id)?.id,
          'aria-label': modifiers?.find((entry) => entry.contentDescription)?.contentDescription,
          disabled: enabled === false,
        },
        children,
      );
  return {
    FilledIconButton: button('filled'),
    FilledTonalIconButton: button('tonal'),
    IconButton: button('standard'),
    Host: ({ children }: { children?: ReactNode }) => children,
    Icon: ({ source }: { source: string }) => createElement('i', { 'data-icon': source }),
  };
});

import { ComposerActionButton } from '../src/ui/chat/composer-action.android';
import { resolveTheme } from '../src/ui/design/resolve-theme';

const theme = resolveTheme('light', {}, 'android');

function render(props: Partial<Parameters<typeof ComposerActionButton>[0]> = {}) {
  const view = document.createElement('div');
  view.innerHTML = renderToStaticMarkup(
    <ComposerActionButton
      label="Send"
      symbol="arrow.up"
      testID="composer-send"
      filled
      onPress={() => {}}
      {...props}
    >
      {null}
    </ComposerActionButton>,
  );
  return view.querySelector('button')!;
}

describe('the Android composer buttons', () => {
  it('draws Send as a 48dp filled Material button on the action tone', () => {
    const button = render();
    expect(button.dataset).toMatchObject({
      kind: 'filled',
      fill: theme.tone.action.fill,
      size: '48x48',
      testid: 'composer-send',
    });
    expect(button.getAttribute('aria-label')).toBe('Send');
    expect(button.querySelector('i')?.dataset['icon']).toBe('composer/arrow-upward');
  });

  it('draws a quiet control without a container and keeps disabled Send native', () => {
    expect(render({ filled: false, symbol: 'chevron.up' }).dataset['kind']).toBe('standard');
    expect(render({ disabled: true }).disabled).toBe(true);
  });

  it.each(names)('%s draws with an opaque fill, never a stroke', (name) => {
    const xml = readFileSync(
      createRequire(import.meta.url).resolve('../assets/' + name + '.xml'),
      'utf8',
    );
    expect(xml).toContain('fillColor');
    expect(xml).not.toContain('strokeColor');
  });
});
