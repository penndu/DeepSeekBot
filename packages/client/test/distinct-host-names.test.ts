import { expect, it } from 'vitest';
import { distinctHostNames } from '../src/client/distinct-host-names.js';

it('keeps unique names and adds the id ending only where names collide', () => {
  const names = distinctHostNames([
    { hostId: 'host-aaaa1111', name: 'g15' },
    { hostId: 'host-bbbb2222', name: 'G15 ' },
    { hostId: 'host-cccc3333', name: 'studio' },
    { hostId: 'host-aaaa1111', name: 'g15' },
  ]);
  expect(names.get('host-aaaa1111')).toBe('g15 · 1111');
  expect(names.get('host-bbbb2222')).toBe('G15  · 2222');
  expect(names.get('host-cccc3333')).toBe('studio');
});
