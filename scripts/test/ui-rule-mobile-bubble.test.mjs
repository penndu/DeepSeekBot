import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { mobileBubbleTone } from '../ui-rule-mobile-bubble.mjs';

const { parse } = createRequire(import.meta.url)('@babel/parser');
const found = (source) =>
  mobileBubbleTone(
    'apps/mobile/src/ui/chat/row.tsx',
    parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] }),
  ).map((entry) => entry.text);

describe('mobileBubbleTone', () => {
  it('rejects accent roles for the Human bubble', () => {
    expect(found("const ink = human ? 'onAccent' : 'fg';")).toEqual(['onAccent']);
    expect(found('const fill = human ? theme.color.accent : theme.color.surface;')).toEqual([
      'accent',
    ]);
    expect(found('const ink = human ? theme.color.onAccent : theme.color.fg;')).toEqual([
      'onAccent',
    ]);
    expect(found('const fill = human ? bubble.fill : theme.color.surface;')).toEqual(['surface']);
  });

  it('allows bubble tones and an accent control on a Bot bubble', () => {
    expect(found('const ink = human ? bubble.ink : theme.color.accent;')).toEqual([]);
    expect(found("const ink = human ? 'mine' : 'muted';")).toEqual([]);
    expect(found('const fill = chosen ? theme.color.accent : theme.color.surface;')).toEqual([]);
  });
});
