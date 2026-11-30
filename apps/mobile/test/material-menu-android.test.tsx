// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: { OS: 'android', select: (options: { android?: unknown }) => options.android },
}));
vi.mock('../src/ui/primitives/system-symbol', () => ({ SystemSymbol: () => null }));
vi.mock('@expo/ui/jetpack-compose', () => {
  const node =
    (name: string) =>
    ({
      children,
      modifiers = [],
      containerColor,
    }: {
      children?: ReactNode;
      modifiers?: { name: string; args: unknown[] }[];
      containerColor?: string;
    }) =>
      createElement(
        'div',
        {
          'data-node': name,
          'data-surface': containerColor,
          'data-test-id': modifiers.find((modifier) => modifier.name === 'testID')?.args[0],
        },
        children,
      );
  const item = Object.assign(node('Item'), {
    Text: node('ItemText'),
    LeadingIcon: node('LeadingIcon'),
    TrailingContent: node('TrailingContent'),
  });
  return {
    DropdownMenuGroup: node('Group'),
    DropdownMenuItem: item,
    SelectableDropdownMenuItem: item,
    Text: node('Text'),
    RNHostView: ({ children }: { children?: ReactNode }) => children ?? null,
  };
});
vi.mock('@expo/ui/jetpack-compose/modifiers', () => {
  const modifier =
    (name: string) =>
    (...args: unknown[]) => ({ name, args });
  return {
    Shapes: { RoundedCorner: (radius: unknown) => ({ radius }) },
    ...Object.fromEntries(
      [
        'background',
        'clickable',
        'clip',
        'defaultMinSize',
        'fillMaxWidth',
        'graphicsLayer',
        'padding',
        'paddingAll',
        'semantics',
        'selectable',
        'testID',
        'weight',
      ].map((name) => [name, modifier(name)]),
    ),
  };
});

import { MaterialMenuGroup } from '../src/ui/primitives/material-menu.android';
import { resolveTheme } from '../src/ui/design/resolve-theme';

it('draws the menu header inside the menu surface, above the items', () => {
  const view = document.createElement('div');
  view.innerHTML = renderToStaticMarkup(
    <MaterialMenuGroup
      header="Investigate the flaky release build on the staging computer"
      items={[{ key: 'model', label: 'Model choice', icon: <span />, onPress() {} }]}
    />,
  );
  const surface = view.querySelector<HTMLElement>('[data-node="Group"][data-surface]')!;
  expect(surface.dataset['surface']).toBe(resolveTheme('light', {}, 'android').color.elevated);
  const first = surface.firstElementChild as HTMLElement;
  expect(first.dataset['testId']).toBe('material-menu-header');
  expect(first.textContent).toBe('Investigate the flaky release build on the staging computer');
  expect(surface.textContent).toContain('Model choice');
});
