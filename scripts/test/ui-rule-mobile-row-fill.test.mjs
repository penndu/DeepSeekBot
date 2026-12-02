import { describe, expect, it } from 'vitest';
import { parseSource } from '../check-ui-rules.mjs';
import { mobileRowFill } from '../ui-rule-mobile-row-fill.mjs';

const file = 'apps/mobile/src/ui/chat/example.tsx';
const check = (source) =>
  mobileRowFill(file, parseSource(source, file)).map(({ rule, line }) => [rule, line]);

describe('mobile row fill', () => {
  it('rejects flex: 1 without shrink on a child of a row', () => {
    expect(
      check(`
        export function Example({ theme, items }) {
          const column = { flex: 1, gap: 4 };
          return (
            <View style={{ flexDirection: theme.largeText ? 'column' : 'row' }}>
              <View style={{ flex: 1 }} />
              <Text style={[{ color: 'red' }, { flex: 1 }]} />
              {theme.on ? <View style={column} /> : null}
              {items.map((item) => (
                <View key={item} style={{ flex: 1 }} />
              ))}
            </View>
          );
        }
      `),
    ).toEqual([
      ['rowFill', 6],
      ['rowFill', 7],
      ['rowFill', 3],
      ['rowFill', 10],
    ]);
  });

  it('rejects flex: 1 with minWidth: 0 when the row is in another file', () => {
    expect(
      check(`
        export function Name() {
          return <View style={{ flex: 1, minWidth: 0, flexDirection: 'row' }} />;
        }
      `),
    ).toEqual([['rowFill', 3]]);
  });

  it('accepts rowFill, an explicit shrink and flex: 1 in a column', () => {
    expect(
      check(`
        import { rowFill } from '../design/tokens';
        export function Example() {
          return (
            <>
              <View style={{ flexDirection: 'row' }}>
                <View style={rowFill} />
                <View style={{ ...rowFill, gap: 4 }} />
                <Text style={{ flex: 1, flexShrink: 1 }} />
              </View>
              <View style={{ gap: 4 }}>
                <View style={{ flex: 1 }} />
              </View>
            </>
          );
        }
      `),
    ).toEqual([]);
  });
});
