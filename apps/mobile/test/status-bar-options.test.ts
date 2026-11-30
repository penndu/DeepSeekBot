import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

const platform = vi.hoisted(() => ({ OS: 'ios', Version: '18.7.12' as string | number }));
vi.mock('react-native', () => ({ Platform: platform }));

const { statusBarOptions } = await import('../src/ui/shell/status-bar-options');

it('follows the app appearance below iOS 26 and leaves later iOS and Android alone', () => {
  expect(statusBarOptions('light')).toEqual({ statusBarStyle: 'dark' });
  expect(statusBarOptions('dark')).toEqual({ statusBarStyle: 'light' });
  platform.Version = '27.2';
  expect(statusBarOptions('light')).toEqual({});
  platform.OS = 'android';
  platform.Version = 36;
  expect(statusBarOptions('light')).toEqual({});
});

it('gives every root screen the app status bar and keeps it light over the computer video', () => {
  const root = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
  expect(root).toMatch(/screenOptions=\{\{\s*\.\.\.statusBarOptions\(design\.scheme\)/u);
  const video = readFileSync(
    new URL('../src/ui/chat/local-computer-screen.ios.tsx', import.meta.url),
    'utf8',
  );
  expect(video).toContain("...statusBarOptions('dark')");
});
