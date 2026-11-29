import { describe, expect, it } from 'vitest';
import { readDshCompatibility } from '../src/host-compatibility.js';

describe('readDshCompatibility', () => {
  it.each([
    ['0.2.2-rc.5', true],
    ['0.2.0-rc.2', true],
    ['0.2.0', true],
    ['0.2.3-alpha.3', true],
    ['0.2.3-alpha.3+vendor.1', true],
    ['0.2.3', true],
    ['0.2.4-alpha.1', false],
    ['0.2.2-rc.5+build.7', true],
    ['0.3.0', false],
    ['0.1.9', false],
  ] as const)('classifies %s', (dshVersion, supported) => {
    expect(readDshCompatibility({ dshVersion })).toEqual({ dshVersion, supported });
  });

  it.each([
    '',
    'latest',
    '0.2',
    '0.2.2+',
    '0.2.2+a+b',
    '0.2.2-01',
    '0.2.2-01+build.7',
    '0.2.2-rc.05',
  ])('gives no verdict for %j', (dshVersion) => {
    expect(readDshCompatibility({ dshVersion })).toBeUndefined();
  });
});
