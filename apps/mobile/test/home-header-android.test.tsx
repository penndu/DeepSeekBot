// @vitest-environment jsdom
import { createElement, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ fontScale: 1, scheme: 'light' }));
const platform = vi.hoisted(() => ({ OS: 'android' }));
vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: platform,
  useColorScheme: () => device.scheme,
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: device.fontScale }),
  Dimensions: {
    get: () => ({ width: 390, height: 844, scale: 3, fontScale: device.fontScale }),
    addEventListener: (_event: string, _changed: () => void) => ({ remove() {} }),
  },
  View: ({
    children,
    style,
    testID,
  }: {
    children?: ReactNode;
    style?: CSSProperties;
    testID?: string;
  }) => createElement('div', { style, 'data-testid': testID }, children),
}));
const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => navigation,
  Stack: { Screen: () => null },
}));
vi.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (callback: () => void) => callback() }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('../src/ui/primitives/text', () => ({
  Text: ({ children, numberOfLines }: { children: ReactNode; numberOfLines?: number }) =>
    createElement('span', { 'data-lines': numberOfLines }, children),
}));
vi.mock('../src/ui/shell/icons', async () => ({
  ...(await import('./shell-icons-shim')),
  ChatsIcon: () => null,
  CloudIcon: () => null,
  ChevronDownIcon: () => null,
  ActivityFilterIcon: () => null,
  ActivitySearchIcon: () => null,
  SettingsIcon: () => null,
}));
vi.mock('../src/ui/shell/host-tile', () => ({ HostGlyph: () => null }));
vi.mock('../src/ui/shell/list-edge-fades', () => ({ ListEdgeFades: () => null }));
vi.mock('../src/ui/primitives/system-symbol', () => ({
  SystemSymbol: ({
    name,
    size,
    color,
  }: {
    name: { android: string };
    size: number;
    color: string;
  }) =>
    createElement('i', {
      'data-symbol': name.android,
      style: { width: size, height: size, color },
    }),
}));
vi.mock('@expo/ui/jetpack-compose', () => ({
  Host: ({
    style,
    children,
  }: {
    style: CSSProperties;
    children: ReactElement<{ modifiers?: { testID: string }[] }>;
  }) =>
    createElement('div', { style, 'data-testid': children.props.modifiers?.[0]?.testID }, children),
}));
vi.mock('@expo/ui/jetpack-compose/modifiers', () => ({ testID: (testID: string) => ({ testID }) }));
vi.mock('expo', () => ({ requireNativeView: () => () => createElement('input') }));
vi.mock(
  '../src/ui/primitives/search-field',
  () => import('../src/ui/primitives/search-field.android'),
);

import { HomeHeader } from '../src/ui/shell/home-header';
import { HeaderGlyph } from '../src/ui/shell/header-glyph.android';
import { HeaderSearch } from '../src/ui/shell/header-search.android';
import { ActivityToolbar } from '../src/ui/shell/activity-toolbar-base';
import { ChatsSearchBar } from '../src/ui/shell/chats-search-bar.android';

function header(searching: boolean) {
  const view = document.createElement('div');
  view.innerHTML = renderToStaticMarkup(
    <HomeHeader
      scrollOffset={{ value: 0 } as never}
      environment={{ kind: 'all', key: 'all', title: 'All environments' }}
      actions={
        <>
          <HeaderGlyph icon="search" active={false} />
          <HeaderGlyph icon="settings" active={false} />
        </>
      }
      search={
        searching ? (
          <HeaderSearch
            value=""
            placeholder="Search"
            onChangeText={() => {}}
            onFocusChange={() => {}}
            onClose={() => {}}
          />
        ) : undefined
      }
    >
      <div>Conversations</div>
    </HomeHeader>,
  );
  return view;
}

describe('Android Chats header', () => {
  it.each([1, 2])('opens search from the Search half at font scale %s', (scale) => {
    device.fontScale = scale;
    const view = document.createElement('div');
    view.innerHTML = renderToStaticMarkup(
      <ChatsSearchBar
        open={false}
        placeholder="Search All environments"
        busy={false}
        results={[]}
        onQuery={() => {}}
        onExpanded={() => {}}
        onPick={() => {}}
      />,
    );
    const anchor = view.querySelector<HTMLElement>('[data-testid="chats-search-bar"]')!;
    expect(anchor.style.position).toBe('absolute');
    expect(Number.parseFloat(anchor.style.width)).toBe(56);
    expect(Number.parseFloat(anchor.style.height)).toBe(56 + 24 * (scale - 1));
    device.fontScale = 1;
  });

  it('keeps the environment and actions on one row at large text sizes', () => {
    const readDirection = () =>
      header(false).querySelector<HTMLElement>('[data-testid="home-header"]')?.style.flexDirection;
    device.fontScale = 1;
    expect(readDirection()).toBe('row');
    device.fontScale = 2;
    expect(readDirection()).toBe('row');
    expect(header(false).querySelectorAll('[data-symbol]')).toHaveLength(2);
    device.fontScale = 1;
  });

  it.each([1, 1.5, 2])(
    'reserves the native search height before opening at font scale %s',
    (fontScale) => {
      device.fontScale = fontScale;
      const resting = header(false).querySelector<HTMLElement>('[data-testid="home-header"]')!;
      const searching = header(true).querySelector<HTMLElement>('[data-testid="home-header"]')!;
      const input = searching.querySelector<HTMLElement>('[data-testid="search-input"]')!;
      expect(resting.style.minHeight).toBe(searching.style.minHeight);
      expect(Number.parseFloat(resting.style.minHeight)).toBe(
        Number.parseFloat(input.style.height) +
          Number.parseFloat(resting.style.paddingTop) +
          Number.parseFloat(resting.style.paddingBottom),
      );
      expect(header(false).querySelector('[data-testid="search-input"]')).toBeNull();
      const activity = document.createElement('div');
      activity.innerHTML = renderToStaticMarkup(
        <ActivityToolbar
          search=""
          filtered={false}
          options={{
            bots: [],
            channels: [],
            filter: { section: 'all', bot: undefined },
            sort: 'default',
            onFilter: () => {},
            onSort: () => {},
          }}
          onSearch={() => {}}
          onSearchFocus={() => {}}
          onFilter={() => {}}
          onHeight={() => {}}
        />,
      );
      expect(
        activity.querySelector<HTMLElement>('[data-testid="activity-header"]')!.style.minHeight,
      ).toBe(input.style.height);
    },
  );

  it.each(['light', 'dark'])(
    'uses matching Material glyph size and colour in %s mode',
    (scheme) => {
      device.scheme = scheme;
      const icons = [...header(false).querySelectorAll<HTMLElement>('[data-symbol]')];
      expect(icons.map((icon) => icon.dataset.symbol)).toEqual(['search', 'settings']);
      expect(icons.map((icon) => icon.style.width)).toEqual(['24px', '24px']);
      expect(icons.map((icon) => icon.style.height)).toEqual(['24px', '24px']);
      expect(icons[0]!.style.color).toBe(icons[1]!.style.color);
    },
  );
});

describe('Chats header Host name', () => {
  it.each(['ios', 'android'])(
    'keeps the Host name on one truncating line at accessibility text sizes on %s',
    (os) => {
      platform.OS = os;
      device.fontScale = 3.12;
      try {
        const view = document.createElement('div');
        view.innerHTML = renderToStaticMarkup(
          <HomeHeader
            scrollOffset={{ value: 0 } as never}
            environment={{ kind: 'computer', key: 'h1', title: 'DoodleBeardeMacBook-Air' }}
          >
            <div>Conversations</div>
          </HomeHeader>,
        );
        const name = [...view.querySelectorAll<HTMLElement>('span')].find(
          (node) => node.textContent === 'DoodleBeardeMacBook-Air',
        )!;
        expect(name.dataset.lines).toBe('1');
      } finally {
        platform.OS = 'android';
        device.fontScale = 1;
      }
    },
  );
});
