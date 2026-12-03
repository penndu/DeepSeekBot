import { expect, it } from 'vitest';

import { composerFade, edgeFadeStops, scrollEdgeReveal } from '../src/ui/chat/edge-fade';
import { edgeFade, edgeFadeShape } from '../src/ui/design/tokens';

it('keeps the light edge curve when nothing floats over the edge', () => {
  expect(edgeFadeStops(80, 0)).toBe(edgeFade.stops);
});

it('reaches full opacity only at the screen edge and eases out over the whole fade', () => {
  const stops = edgeFadeStops(140, 76);
  expect(stops[0]).toEqual({ offset: 0, opacity: 1 });
  expect(stops.at(-1)).toEqual({ offset: 1, opacity: 0 });
  const chromeEdge = stops.find((stop) => stop.offset >= 76 / 140)!;
  expect(chromeEdge.opacity).toBeLessThan(0.5);
  for (let index = 1; index < stops.length; index += 1) {
    expect(stops[index]!.offset).toBeGreaterThan(stops[index - 1]!.offset);
    expect(stops[index]!.opacity).toBeLessThan(stops[index - 1]!.opacity);
  }
});

it('holds the system bar strip fully opaque before the curve starts', () => {
  const stops = edgeFadeStops(140, 76, 28);
  expect(stops[0]).toEqual({ offset: 0, opacity: 1 });
  expect(stops[1]).toEqual({ offset: 0.2, opacity: 1 });
  expect(stops.at(-1)).toEqual({ offset: 1, opacity: 0 });
});

it('lets the header fade start under the status bar, below opaque, and ease out evenly', () => {
  const stops = edgeFadeStops(140, 76, 0, edgeFadeShape);
  expect(stops[0]).toEqual({ offset: 0, opacity: edgeFadeShape.peak });
  expect(stops.at(-1)).toEqual({ offset: 1, opacity: 0 });
  const third = stops.find((stop) => stop.offset >= 1 / 3)!;
  expect(third.opacity).toBeGreaterThan(0.55);
});

it('hides the list top fade at the scroll top and reveals it as content passes under the header', () => {
  expect(scrollEdgeReveal(0, 24)).toBe(0);
  expect(scrollEdgeReveal(-40, 24)).toBe(0);
  expect(scrollEdgeReveal(12, 24)).toBe(0.5);
  expect(scrollEdgeReveal(24, 24)).toBe(1);
  expect(scrollEdgeReveal(600, 24)).toBe(1);
});

it('extends the Composer fade by the island floor it reaches behind', () => {
  expect(composerFade(120, 12, 0)).toEqual({ height: 108 + edgeFade.bottom, cover: 108, below: 0 });
  expect(composerFade(120, 12, 80)).toEqual({
    height: 188 + edgeFade.bottom,
    cover: 188,
    below: 80,
  });
});
