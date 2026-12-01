import { describe, expect, it } from 'vitest';

import { pressRipple } from '../src/ui/primitives/press-ripple';

describe('the Android press ripple', () => {
  it('clips to a rounded control and fills a square one', () => {
    expect(pressRipple({ borderRadius: 24, width: 48 })).toEqual({ clip: true, borderless: false });
    expect(pressRipple({ borderTopLeftRadius: 8 })).toEqual({ clip: true, borderless: false });
    expect(pressRipple({ minHeight: 48 })).toEqual({ clip: false, borderless: false });
  });

  it('never clips a control whose badge hangs outside it', () => {
    expect(pressRipple({ borderRadius: 24, width: 48, overflow: 'visible' })).toEqual({
      clip: false,
      borderless: true,
      radius: 24,
    });
  });

  it('draws nothing on a scrim or where it is turned off', () => {
    expect(
      pressRipple({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }),
    ).toBeUndefined();
    expect(pressRipple({ position: 'absolute', inset: 0 })).toBeUndefined();
    expect(pressRipple({ borderRadius: 8 }, 'none')).toBeUndefined();
  });
});
