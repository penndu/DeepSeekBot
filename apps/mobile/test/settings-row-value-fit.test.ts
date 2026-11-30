import { describe, expect, it } from 'vitest';

import { valueBelowTitle } from '../src/ui/primitives/settings-row-model';

const value = (text: string) => ({ kind: 'value', text }) as const;
const fit = (title: string, room = 240) => ({ title, room, titleSize: 16, valueSize: 14 });

describe('Android settings row value', () => {
  it('puts a value that does not fit beside its title on the next line', () => {
    const long = value('All environments (recent: BotHarness Studio)');
    expect(valueBelowTitle(long, false, fit('Environment'))).toBe(true);
    expect(valueBelowTitle(value('全部环境（最近：BotHarness Studio）'), false, fit('环境'))).toBe(
      true,
    );
  });

  it('keeps a short value beside its title', () => {
    expect(valueBelowTitle(value('English'), false, fit('Language'))).toBe(false);
    expect(valueBelowTitle(value('跟随系统'), false, fit('外观'))).toBe(false);
  });

  it('moves every value below at large text and never moves another control', () => {
    expect(valueBelowTitle(value('On'), true, fit('Sound'))).toBe(true);
    expect(valueBelowTitle({ kind: 'chevron' }, true, fit('Voice'))).toBe(false);
    expect(valueBelowTitle(undefined, true)).toBe(false);
  });
});
