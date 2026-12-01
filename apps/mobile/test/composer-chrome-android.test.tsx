// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return { ...shim, Platform: { ...shim.Platform, OS: 'android' } };
});

const { ComposerFieldMaterial, composerPillShadow } =
  await import('../src/ui/chat/composer-chrome');
const { resolveTheme } = await import('../src/ui/design/resolve-theme');

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('fills the Android Composer with the field tone, with no outline or shadow', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => root.render(<ComposerFieldMaterial cornerRadius={28} />));
  const style = JSON.parse(host.querySelector('[data-style]')!.getAttribute('data-style')!);
  const flat = Object.assign({}, ...style.filter(Boolean));
  const theme = resolveTheme('light', {}, 'android');
  expect(flat).toMatchObject({
    borderRadius: 28,
    backgroundColor: theme.tone.field.fill,
  });
  expect(flat.borderWidth).toBeUndefined();
  expect(flat.boxShadow).toBeUndefined();
  expect(composerPillShadow(theme)).toBeUndefined();
  await act(async () => root.unmount());
});
