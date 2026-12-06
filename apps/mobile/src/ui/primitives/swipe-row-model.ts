import { swipeRow } from '../design/tokens';

export type SwipeSettle = 'full' | 'open' | 'closed';

export function settleSwipe(
  offset: number,
  velocity: number,
  reveal: number,
  width: number,
  full = true,
): SwipeSettle {
  'worklet';
  const travel = -offset;
  if (full && width > 0 && travel >= width * swipeRow.fullRatio) return 'full';
  if (full && velocity <= -swipeRow.flick && travel > reveal) return 'full';
  if (velocity >= swipeRow.flick) return 'closed';
  if (velocity <= -swipeRow.flick) return travel > 0 ? 'open' : 'closed';
  return travel > reveal / 2 ? 'open' : 'closed';
}

export function swipeOffset(to: number, reveal: number, width: number, full: boolean): number {
  'worklet';
  if (full || to >= -reveal) return Math.max(-width, Math.min(0, to));
  return Math.max(-width, -reveal + (to + reveal) * swipeRow.resistance);
}

export function swipeArmed(offset: number, width: number): boolean {
  'worklet';
  return width > 0 && -offset >= width * swipeRow.fullRatio;
}

export function swipeActivation(open: boolean, passRight: boolean): number | [number, number] {
  'worklet';
  return open || !passRight ? [-swipeRow.start, swipeRow.start] : -swipeRow.start;
}
