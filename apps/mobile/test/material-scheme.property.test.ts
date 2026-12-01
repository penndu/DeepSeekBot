import {
  argbFromHex,
  Hct,
  hexFromArgb,
  MaterialDynamicColors,
  SchemeMonochrome,
  SchemeVibrant,
} from '@material/material-color-utilities';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { materialScheme, type MaterialRole } from '../src/ui/design/material-scheme';

function reference(seed: string, dark: boolean): Record<string, string> {
  const source = Hct.fromInt(argbFromHex(seed));
  const Variant = source.chroma < 8 ? SchemeMonochrome : SchemeVibrant;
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

  it.each(['#000000', '#808080', '#ffffff', '#3466db', '#ffd60a'])(
    'matches the reference for %s',
    (seed) => {
      for (const dark of [false, true])
        expect(materialScheme(seed, dark ? 'dark' : 'light')).toEqual(reference(seed, dark));
    },
  );
});
