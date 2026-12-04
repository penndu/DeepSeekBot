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
    TrailingIcon: node('TrailingIcon'),
    TrailingContent: node('TrailingContent'),
  });
  return {
    Box: node('Box'),
    Column: node('Column'),
    DropdownMenuPopup: ({
      children,
      expanded,
      anchorPosition,
    }: {
      children?: ReactNode;
      expanded: boolean;
      anchorPosition?: string;
    }) =>
      createElement(
        'div',
        { 'data-node': 'Popup', 'data-open': String(expanded), 'data-anchor': anchorPosition },
        children,
      ),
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
        'width',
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

it('opens a submenu beside its parent item, closed at first and titled like the parent', () => {
  const view = document.createElement('div');
  view.innerHTML = renderToStaticMarkup(
    <MaterialMenuGroup
      items={[
        {
          key: 'section',
          label: 'Move to section',
          onPress() {},
          submenu: [{ key: 'work', label: 'Work', selected: true, onPress() {} }],
        },
      ]}
    />,
  );
  const popup = view.querySelector<HTMLElement>('[data-node="Popup"]')!;
  expect(popup.dataset).toMatchObject({ open: 'false', anchor: 'end' });
  expect(popup.querySelector('[data-test-id="material-menu-header"]')?.textContent).toBe(
    'Move to section',
  );
  expect(popup.textContent).toContain('Work');
});

it('draws a checkbox item as a selectable one on a client without the module', () => {
  const view = document.createElement('div');
  view.innerHTML = renderToStaticMarkup(
    <MaterialMenuGroup
      items={[{ key: 'unread', label: 'Unread only', checked: true, onPress() {} }]}
    />,
  );
  expect(view.querySelector('[data-node="TrailingContent"]')).not.toBeNull();
});
