import { describe, expect, it } from 'vitest';

import { textRamp, variantRamp } from '../src/ui/design/system-type';
import { TYPE_ROLES, typeScale } from '../src/ui/design/tokens';

describe('type roles', () => {
  it('has the same seven roles on both platforms, each with an iOS Dynamic Type ramp', () => {
    expect(Object.keys(typeScale.android)).toEqual([...TYPE_ROLES]);
    expect(Object.keys(typeScale.ios)).toEqual([...TYPE_ROLES]);
    expect(Object.keys(variantRamp)).toEqual([...TYPE_ROLES]);
  });

  it('fixes the Android sizes and line heights', () => {
    expect(typeScale.android).toEqual({
      meta: { size: 12, line: 16 },
      label: { size: 14, line: 20 },
      support: { size: 14, line: 20 },
      body: { size: 14, line: 20 },
      title: { size: 16, line: 24 },
      pageTitle: { size: 22, line: 28 },
      display: { size: 24, line: 32 },
    });
  });

  it('keeps iOS support and label equal to body, so moving text there changes nothing', () => {
    expect(typeScale.ios.support).toEqual(typeScale.ios.body);
    expect(typeScale.ios.label).toEqual(typeScale.ios.body);
    expect(textRamp(typeScale.ios.support.size)).toBe(variantRamp.support);
  });

  it('never goes below 12, and gives every role room for its line', () => {
    for (const scale of Object.values(typeScale))
      for (const { size, line, ...rest } of Object.values(scale)) {
        expect(size).toBeGreaterThanOrEqual(12);
        expect(line / size).toBeGreaterThanOrEqual(1.2);
        expect(rest).toEqual({});
      }
  });
});
