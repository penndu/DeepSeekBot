import { expect, it, vi } from 'vitest';

vi.mock('@expo/ui/swift-ui/modifiers', () => ({
  buttonStyle: (style: string) => ({ style }),
  glassEffect: (effect: unknown) => ({ effect }),
}));

const { glassButton, glassShape } = await import('../src/ui/surface/glass-modifiers.ios');

it.each([
  ['prominent', 'glassProminent', 'borderedProminent'],
  ['regular', 'glass', 'bordered'],
  ['plain', 'glass', 'plain'],
] as const)('gives a %s button a native style with and without glass', (kind, glass, opaque) => {
  expect(glassButton(true, kind)).toEqual({ style: glass });
  expect(glassButton(false, kind)).toEqual({ style: opaque });
});

it('draws glass in the named shape only where it is available', () => {
  expect(glassShape(false, { shape: 'capsule', interactive: true })).toEqual([]);
  expect(glassShape(true, { shape: 'capsule', interactive: true })).toEqual([
    { effect: { glass: { variant: 'regular', interactive: true }, shape: 'capsule' } },
  ]);
  expect(glassShape(true, { shape: 'roundedRectangle', cornerRadius: 24 })).toEqual([
    { effect: { glass: { variant: 'regular' }, shape: 'roundedRectangle', cornerRadius: 24 } },
  ]);
});
