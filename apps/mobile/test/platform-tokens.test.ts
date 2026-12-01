import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios', Version: '18.5' },
  PlatformColor: (name: string) => ({ semantic: [name] }),
}));
import { hostTheme, materialType } from '../src/ui/design/material-tokens';
import { resolveTheme } from '../src/ui/design/resolve-theme';
import { systemColors, systemType } from '../src/ui/design/system-tokens';

const mobileRoot = fileURLToPath(new URL('..', import.meta.url));
const colourLiteral =
  /['"`]#[0-9a-f]{3,8}['"`]|\brgba?\(|\b(?:fill|stroke|stopColor)=['"](?!none['"]|currentColor['"]|transparent['"])[a-z]+['"]/i;

function platformFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return platformFiles(path);
    return /\.(android|ios)\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('platform token layers', () => {
  it('give React Native and Compose the same roles for the same seed and scheme', () => {
    for (const scheme of ['light', 'dark'] as const)
      for (const accent of [undefined, 'forest-green', '#8a5a34', '#888888']) {
        const theme = resolveTheme(scheme, accent === undefined ? {} : { accent }, 'android');
        const host = hostTheme(theme);
        expect(host.colorScheme).toBe(scheme);
        expect(host.colorOverrides).toMatchObject({
          primary: theme.color.accent,
          onPrimary: theme.color.onAccent,
          surface: theme.color.base,
          surfaceContainer: theme.tone.chrome.fill,
          surfaceContainerHigh: theme.tone.bubbleBot.fill,
          surfaceContainerHighest: theme.tone.field.fill,
          primaryContainer: theme.tone.bubbleMine.fill,
          secondaryContainer: theme.tone.selected.fill,
          tertiaryContainer: theme.tone.special.fill,
        });
      }
  });

  it('name the Android type roles', () => {
    expect(materialType).toEqual({
      meta: 'bodySmall',
      label: 'labelLarge',
      support: 'bodyMedium',
      body: 'bodyLarge',
      title: 'titleMedium',
      pageTitle: 'titleLarge',
      display: 'headlineSmall',
    });
  });

  it('name iOS semantic system colours and Dynamic Type styles', () => {
    expect(systemColors.label).toEqual({ semantic: ['label'] });
    expect(systemColors.groupedBackground).toEqual({ semantic: ['systemGroupedBackground'] });
    expect(systemType).toEqual({
      meta: 'footnote',
      label: 'body',
      support: 'body',
      body: 'body',
      title: 'headline',
      pageTitle: 'title2',
      display: 'title1',
    });
  });

  it('recognise hex, rgb and named SVG colour literals', () => {
    expect(colourLiteral.test("color: '#fff'")).toBe(true);
    expect(colourLiteral.test('rgba(0, 0, 0, 0.5)')).toBe(true);
    expect(colourLiteral.test('<Path fill="red" />')).toBe(true);
    expect(colourLiteral.test('<Path fill="none" stroke={roles.primary} />')).toBe(false);
  });

  it('keep colour literals out of platform-specific UI', () => {
    const offenders = ['app', 'src']
      .flatMap((dir) => platformFiles(join(mobileRoot, dir)))
      .filter((path) => colourLiteral.test(readFileSync(path, 'utf8')));
    expect(offenders.map((path) => relative(mobileRoot, path))).toEqual([]);
  });
});
