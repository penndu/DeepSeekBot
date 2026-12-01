import {
  argbFromHex,
  Hct,
  hexFromArgb,
  MaterialDynamicColors,
  SchemeFidelity,
  SchemeMonochrome,
  SchemeTonalSpot,
  SchemeVibrant,
} from '@material/material-color-utilities';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { palette } from '@botharness/host-client/ui/design/palette.generated';
import { materialScheme, type MaterialRole } from '../src/ui/design/material-scheme';
import { THEME_COLORS, type ColorStyle } from '../src/ui/design/theme-options';

function reference(
  seed: string,
  dark: boolean,
  style: Exclude<ColorStyle, 'plain'> = 'vibrant',
): Record<string, string> {
  const source = Hct.fromInt(argbFromHex(seed));
  const styles = {
    vibrant: SchemeVibrant,
    soft: SchemeTonalSpot,
    trueColor: SchemeFidelity,
    monochrome: SchemeMonochrome,
  };
  const Variant = source.chroma < 8 ? SchemeMonochrome : styles[style];
  const scheme = new Variant(source, dark, 0);
  const roles = Object.keys(materialScheme(seed, dark ? 'dark' : 'light')) as MaterialRole[];
  return Object.fromEntries(
    roles.map((role) => [role, hexFromArgb(MaterialDynamicColors[role].getArgb(scheme))]),
  );
}

const seeds = fc
  .integer({ min: 0, max: 0xffffff })
  .map((value) => `#${value.toString(16).padStart(6, '0')}`);

describe('Android Material scheme (ADR-0201)', () => {
  it('matches the reference Material algorithm for any seed', () => {
    fc.assert(
      fc.property(seeds, fc.boolean(), (seed, dark) => {
        expect(materialScheme(seed, dark ? 'dark' : 'light')).toEqual(reference(seed, dark));
      }),
      { numRuns: 60 },
    );
  });

  it.each(['soft', 'trueColor', 'monochrome'] as const)(
    'matches the reference for the %s style',
    (style) => {
      for (const seed of Object.values(THEME_COLORS))
        for (const dark of [false, true])
          expect(materialScheme(seed, dark ? 'dark' : 'light', seed, style)).toEqual(
            reference(seed, dark, style),
          );
    },
  );

  it('keeps vibrant accents on the shared neutral surfaces in the plain style', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const plain = materialScheme('#3466db', scheme, '#8a5a34', 'plain');
      const vibrant = materialScheme('#3466db', scheme);
      expect(plain.primary).toBe(vibrant.primary);
      expect(plain.tertiaryContainer).toBe(vibrant.tertiaryContainer);
      expect(plain.surface).toBe(palette[scheme].base);
      expect(plain.surfaceContainer).toBe(palette[scheme].surface);
    }
  });

  it.each(['#000000', '#808080', '#ffffff', '#3466db', '#ffd60a'])(
    'matches the reference for %s',
    (seed) => {
      for (const dark of [false, true])
        expect(materialScheme(seed, dark ? 'dark' : 'light')).toEqual(reference(seed, dark));
    },
  );
});
