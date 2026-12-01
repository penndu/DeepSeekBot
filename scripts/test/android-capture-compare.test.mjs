import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { compare, mask, prepare, shrink, volatileRects } from '../android-capture-compare.mjs';

function image(width, height, colour = [10, 20, 30, 255]) {
  const png = new PNG({ width, height });
  for (let at = 0; at < png.data.length; at += 4) png.data.set(colour, at);
  return png;
}
const bytes = (png) => PNG.sync.write(png);

describe('android capture comparison', () => {
  it('finds the texts that change with time, the account and this computer', () => {
    const rect = { x: 0, y: 0, width: 1080, height: 10 };
    const pick = (label) => volatileRects([{ label, rect }], 1080, 'WORK-PC').length === 1;
    for (const label of ['11:36 PM', 'Yesterday', 'Nov 7', 'Active 3 min ago', 'Wed', 'T'])
      expect([label, pick(label)]).toEqual([label, true]);
    expect(pick('WORK-PC')).toBe(true);
    expect(pick('Human, Not signed in to Tobs')).toBe(true);
    for (const label of ['Home', 'Ada', 'No messages yet', 'Release room, Yesterday'])
      expect([label, pick(label)]).toEqual([label, false]);
  });

  it('masks a time at the right edge with one size', () => {
    const at = (x, width) =>
      volatileRects([{ label: 'Yesterday', rect: { x, y: 0, width, height: 40 } }], 1080)[0];
    expect(at(907, 141)).toEqual(at(920, 128));
  });

  it('paints only inside the picture and shrinks by averaging', () => {
    const masked = mask(image(6, 6), [{ x: -3, y: -3, width: 6, height: 6 }]);
    expect([...masked.data.slice(0, 4)]).toEqual([128, 128, 128, 255]);
    expect([...masked.data.slice(-4)]).toEqual([10, 20, 30, 255]);
    const small = shrink(image(6, 6));
    expect([small.width, small.height, small.data[0]]).toEqual([2, 2, 10]);
  });

  it('reports new, same and changed captures', () => {
    const base = prepare(bytes(image(90, 90)), []);
    expect(compare(undefined, base).status).toBe('new');
    expect(compare(base, base)).toEqual({ status: 'same', ratio: 0 });
    const other = prepare(bytes(image(90, 90, [200, 20, 30, 255])), []);
    expect(compare(base, other)).toMatchObject({ status: 'changed', ratio: 1 });
    expect(compare(base, prepare(bytes(image(60, 90)), [])).reason).toBe('size 30x30 to 20x30');
  });
});
