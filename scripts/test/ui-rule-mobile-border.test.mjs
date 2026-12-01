import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { mobileSurfaceBorder } from '../ui-rule-mobile-border.mjs';

const { parse } = createRequire(import.meta.url)('@babel/parser');
const found = (source, file = 'apps/mobile/src/ui/chat/card.tsx') =>
  mobileSurfaceBorder(
    file,
    parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'] }),
  ).map((entry) => entry.text);

describe('mobileSurfaceBorder', () => {
  it('rejects a hairline around a surface', () => {
    expect(found('const a = { borderWidth: edge.hairline };')).toEqual(['borderWidth']);
    expect(found('const a = { borderWidth: 1 };')).toEqual(['borderWidth']);
    expect(found('const a = { borderWidth: on ? edge.hairline : 0 };')).toEqual(['borderWidth']);
    expect(found('const a = { borderWidth: StyleSheet.hairlineWidth };')).toEqual(['borderWidth']);
    expect(found('const a = [border(edge.hairline, color)];')).toEqual(['border']);
  });

  it('rejects an outlined button', () => {
    expect(found('const a = <OutlinedButton />;')).toEqual(['OutlinedButton']);
    expect(found('const a = <Button variant="outlined" />;')).toEqual(['outlined']);
    expect(found('const a = <Button variant="text" />;')).toEqual([]);
  });

  it('allows focus lines, dividers, shared edges and iOS files', () => {
    expect(found('const a = { borderWidth: edge.focus };')).toEqual([]);
    expect(found('const a = { borderWidth: 0 };')).toEqual([]);
    expect(found('const a = { borderBottomWidth: edge.hairline };')).toEqual([]);
    expect(found('const a = { ...surfaceEdge(color) };')).toEqual([]);
    expect(found('const a = { borderWidth: 1 };', 'apps/mobile/src/ui/chat/card.ios.tsx')).toEqual(
      [],
    );
  });
});
