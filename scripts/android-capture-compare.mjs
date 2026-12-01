import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

export const SCALE = 3;
const THRESHOLD = 0.15;
export const TOLERANCE = 0.002;
const ACCOUNT = /^(?:H, )?Human\b/;
const VOLATILE = [
  /\d{1,2}:\d{2}/,
  /\b(?:Active|ago|just now|Today|Yesterday)\b/i,
  /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b|\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w* \d+\b/,
  /^[MTWFS]$/,
];
const EDGE = 240;
const CENTRE = 420;

function steady(rect, width) {
  const right = rect.x + rect.width;
  const centre = rect.x + rect.width / 2;
  if (right > width * 0.9 && rect.width < EDGE) return { ...rect, x: right - EDGE, width: EDGE };
  if (Math.abs(centre - width / 2) < 20 && rect.width < CENTRE)
    return { ...rect, x: width / 2 - CENTRE / 2, width: CENTRE };
  return rect;
}

export function volatileRects(nodes, width, hostname = '') {
  return nodes
    .filter(({ label = '', value = '', text = '', rect }) => {
      if (rect === undefined) return false;
      if (ACCOUNT.test(label)) return true;
      if (label.includes(',')) return false;
      return [label, value, text].some(
        (content) =>
          VOLATILE.some((pattern) => pattern.test(content)) ||
          (hostname !== '' && content.includes(hostname)),
      );
    })
    .map(({ rect }) => steady(rect, width));
}

export function mask(png, rects) {
  for (const rect of rects) {
    const left = Math.max(0, Math.floor(rect.x));
    const top = Math.max(0, Math.floor(rect.y));
    const right = Math.min(png.width, Math.ceil(rect.x + rect.width));
    const bottom = Math.min(png.height, Math.ceil(rect.y + rect.height));
    for (let y = top; y < bottom; y += 1)
      for (let x = left; x < right; x += 1) {
        const at = (y * png.width + x) * 4;
        png.data.fill(128, at, at + 3);
        png.data[at + 3] = 255;
      }
  }
  return png;
}

export function shrink(png, scale = SCALE) {
  const width = Math.floor(png.width / scale);
  const height = Math.floor(png.height / scale);
  const out = new PNG({ width, height });
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      for (let channel = 0; channel < 4; channel += 1) {
        let sum = 0;
        for (let dy = 0; dy < scale; dy += 1)
          for (let dx = 0; dx < scale; dx += 1)
            sum += png.data[((y * scale + dy) * png.width + x * scale + dx) * 4 + channel];
        out.data[(y * width + x) * 4 + channel] = Math.round(sum / (scale * scale));
      }
  return out;
}

export function prepare(buffer, rects) {
  return PNG.sync.write(shrink(mask(PNG.sync.read(buffer), rects)));
}

export function compare(baseline, current) {
  if (baseline === undefined) return { status: 'new' };
  const before = PNG.sync.read(baseline);
  const after = PNG.sync.read(current);
  if (before.width !== after.width || before.height !== after.height)
    return {
      status: 'changed',
      reason: `size ${before.width}x${before.height} to ${after.width}x${after.height}`,
    };
  const diff = new PNG({ width: after.width, height: after.height });
  const pixels = pixelmatch(before.data, after.data, diff.data, after.width, after.height, {
    threshold: THRESHOLD,
  });
  const ratio = pixels / (after.width * after.height);
  return ratio <= TOLERANCE
    ? { status: 'same', ratio }
    : { status: 'changed', ratio, diff: PNG.sync.write(diff) };
}
