// @vitest-environment jsdom
import { act, createElement, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

type AccessibilityAction = { name: string; label?: string };

const handle = vi.hoisted(() => ({
  label: undefined as string | undefined,
  actions: undefined as AccessibilityAction[] | undefined,
  perform: undefined as ((event: { nativeEvent: { actionName: string } }) => void) | undefined,
}));
vi.mock('expo-router', () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return {
    ...shim,
    Platform: { ...shim.Platform, OS: 'android' },
    View: (props: Record<string, unknown> & { children?: ReactNode }) => {
      if (props['testID'] === 'sheet-screen-handle') {
        handle.label = props['accessibilityLabel'] as string;
        handle.actions = props['accessibilityActions'] as AccessibilityAction[];
        handle.perform = props['onAccessibilityAction'] as typeof handle.perform;
      }
      return createElement(shim.View, props);
    },
  };
});
vi.mock('../src/ui/primitives/drawer-header', () => ({
  DrawerHeader: ({ title, onClose }: { title: string; onClose?: () => void }) =>
    createElement(
      'header',
      null,
      title,
      onClose === undefined
        ? null
        : createElement('button', { 'data-testid': 'sheet-close', onClick: onClose }),
    ),
}));

import { SheetFramed, SheetHeader } from '../src/ui/primitives/sheet-header';
import { SheetScreen } from '../src/ui/primitives/sheet-screen';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
  handle.actions = undefined;
  handle.perform = undefined;
});
async function render(element: ReactElement) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(element));
  return host;
}

describe('Android bottom sheet dismissal', () => {
  it('draws no close button in a form-sheet route; the M3 drag handle closes only through its dismiss action', async () => {
    const close = vi.fn();
    const view = await render(
      <SheetScreen onClose={close}>
        <SheetHeader title={t.environmentSheet.title} onClose={close} />
      </SheetScreen>,
    );
    expect(view.querySelector('[data-testid="sheet-close"]')).toBeNull();
    const grabber = view.querySelector<HTMLElement>('[data-testid="sheet-screen-handle"]')!;
    expect(grabber.tagName).not.toBe('BUTTON');
    act(() => grabber.click());
    expect(close).not.toHaveBeenCalled();
    expect(handle.label).toBe(t.dragHandle);
    expect(handle.actions).toEqual([{ name: 'dismiss', label: t.close }]);
    await act(async () => handle.perform!({ nativeEvent: { actionName: 'dismiss' } }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('draws no close button in a Compose bottom sheet', async () => {
    const view = await render(
      <SheetFramed value>
        <SheetHeader title={t.activityOptions} onClose={vi.fn()} />
      </SheetFramed>,
    );
    expect(view.querySelector('[data-testid="sheet-close"]')).toBeNull();
  });

  it('keeps the close button for a header outside a bottom sheet', async () => {
    const view = await render(<SheetHeader title={t.share.title} onClose={vi.fn()} />);
    expect(view.querySelector('[data-testid="sheet-close"]')).not.toBeNull();
  });
});
