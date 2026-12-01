import { INVISIBLE_CHARACTER } from '@botharness/host-protocol/connector-action';

const BREAK = /[\s\p{Zl}\p{Zp}\p{Cc}]+/gu;
const INVISIBLE = new RegExp(INVISIBLE_CHARACTER, 'gu');
const MARKS = /(\p{M}{4})\p{M}+/gu;

export function shownLine(value: string, limit: number): string {
  const clean = value
    .slice(0, 8 * limit)
    .replace(BREAK, ' ')
    .replace(INVISIBLE, '\ufffd')
    .replace(MARKS, '$1\ufffd')
    .trim();
  const points = [...clean];
  return points.length <= limit && value.length <= 8 * limit
    ? clean
    : `${points.slice(0, limit).join('').trimEnd()}…`;
}
