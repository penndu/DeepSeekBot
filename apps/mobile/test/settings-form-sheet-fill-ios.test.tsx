// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '18.7.12' }));

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: platform,
}));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-symbols', () => ({ SymbolView: () => null }));
vi.mock('@expo/ui/swift-ui/modifiers', () =>
  Object.fromEntries(
    [
      'accessibilityAddTraits',
      'accessibilityElement',
      'accessibilityLabel',
      'accessibilityValue',
      'bold',
      'font',
      'foregroundStyle',
      'listRowBackground',
      'tint',
    ].map((kind) => [kind, (value: unknown) => ({ kind, value })]),
  ),
);
vi.mock('@expo/ui/swift-ui', () => {
  const box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Section: ({
      children,
      modifiers,
    }: {
      children?: ReactNode;
      modifiers: { kind: string; value: unknown }[];
    }) => (
      <section
        data-row-fill={JSON.stringify(
          modifiers.find((modifier) => modifier.kind === 'listRowBackground')?.value ?? null,
        )}
      >
        {children}
      </section>
    ),
    VStack: box,
    HStack: box,
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    Spacer: () => null,
  };
});

import { DesignThemeProvider } from '../src/ui/design/theme';
import { resolveTheme } from '../src/ui/design/resolve-theme';
import { FormSection } from '../src/ui/primitives/settings-form-row.ios';
import { SystemSheet } from '../src/ui/primitives/system-sheet';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

async function rowFill(version: string, scheme: 'light' | 'dark') {
  platform.Version = version;
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <DesignThemeProvider appearance={{ scheme }}>
        <SystemSheet value>
          <FormSection title="Connection">
            <span>row</span>
          </FormSection>
        </SystemSheet>
      </DesignThemeProvider>,
    ),
  );
  const fill = JSON.parse(host.querySelector('section')!.getAttribute('data-row-fill')!);
  await act(async () => root.unmount());
  return fill;
}

it.each(['light', 'dark'] as const)(
  'paints the cards of a sheet below iOS 26 like a pushed settings page in %s',
  async (scheme) => {
    expect(await rowFill('18.7.12', scheme)).toBe(
      resolveTheme(scheme, {}, 'ios').layer.raised.fill,
    );
  },
);

it('leaves the cards of a glass sheet to the system from iOS 26', async () => {
  expect(await rowFill('26.0', 'light')).toBeNull();
});
