import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const app = fileURLToPath(new URL('..', import.meta.url));

function xmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'build' || name === 'node_modules') return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return xmlFiles(path);
    return name.endsWith('.xml') ? [path] : [];
  });
}

const vectors = [
  ...xmlFiles(join(app, 'assets')),
  ...readdirSync(join(app, 'modules')).flatMap((module) => {
    const res = join(app, 'modules', module, 'android', 'src', 'main', 'res');
    try {
      return xmlFiles(res);
    } catch {
      return [];
    }
  }),
].filter((path) => readFileSync(path, 'utf8').includes('<vector'));

function attribute(tag: string, name: string): number {
  const value = new RegExp(`android:${name}="(-?[\\d.]+)"`).exec(tag)?.[1];
  return value === undefined ? 0 : Number(value);
}

function pathStarts(xml: string): { x: number; y: number }[] {
  const starts: { x: number; y: number }[] = [];
  const offsets: { x: number; y: number }[] = [];
  for (const [tag] of xml.matchAll(/<\/?group\b[^>]*>|<path\b[^>]*>/g)) {
    if (tag.startsWith('</group')) offsets.pop();
    else if (tag.startsWith('<group'))
      offsets.push({ x: attribute(tag, 'translateX'), y: attribute(tag, 'translateY') });
    else {
      const data = /android:pathData="([^"]+)"/.exec(tag)?.[1] ?? '';
      const move = /^\s*M\s*(-?[\d.]+)[\s,]*(-?[\d.]+)/.exec(data);
      if (move === null) continue;
      const shift = offsets.reduce(
        (sum, offset) => ({ x: sum.x + offset.x, y: sum.y + offset.y }),
        {
          x: 0,
          y: 0,
        },
      );
      starts.push({ x: Number(move[1]) + shift.x, y: Number(move[2]) + shift.y });
    }
  }
  return starts;
}

describe('vector drawables', () => {
  it('finds the app and module vector drawables', () => {
    expect(vectors.length).toBeGreaterThan(100);
  });

  it.each(vectors.map((path) => [relative(app, path), path]))(
    '%s starts every path inside its viewport',
    (_name, path) => {
      const xml = readFileSync(path, 'utf8');
      const width = attribute(xml, 'viewportWidth');
      const height = attribute(xml, 'viewportHeight');
      for (const start of pathStarts(xml)) {
        expect(start.x).toBeGreaterThanOrEqual(0);
        expect(start.x).toBeLessThanOrEqual(width);
        expect(start.y).toBeGreaterThanOrEqual(0);
        expect(start.y).toBeLessThanOrEqual(height);
      }
    },
  );
});
