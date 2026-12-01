import { expect, it } from 'vitest';

import { radius } from '../src/ui/design/tokens';

it('follows the Material corner scale', () => {
  expect(radius).toEqual({ xs: 4, sm: 8, md: 12, lg: 16, xl: 28, round: 9999 });
});
