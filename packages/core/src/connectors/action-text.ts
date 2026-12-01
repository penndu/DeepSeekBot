import { INVISIBLE_CHARACTER } from '@botharness/host-protocol/connector-action';

export const NAME_LENGTH = 80;
export const BODY_LENGTH = 280;
const ADDRESS_LENGTH = 320;
const TEXT_LENGTH = 200;
const BODY_LINES = 6;
const BODY_SCAN = 8_000;
const MARK_RUN = 4;

const INVISIBLE = new RegExp(INVISIBLE_CHARACTER, 'gu');
export const INVISIBLE_TEXT = new RegExp(`(?![\\u200c\\u200d\\ufe0f])${INVISIBLE_CHARACTER}`, 'gu');
export const MARKS = new RegExp(`(\\p{M}{${MARK_RUN}})\\p{M}+`, 'gu');
export const VISIBLE = /[^\s\u200c\u200d\ufe0f\ufffd\p{M}]/u;

export interface Shown {
  value: string;
  truncated: boolean;
}

export function plain(value: string, pattern: RegExp): Shown {
  const clean = value
    .replace(/[\t\n\v\f\r\u0085\u2028\u2029\p{Zs}]+/gu, ' ')
    .replace(pattern, '\ufffd');
  const shown = clean.replace(MARKS, '$1\ufffd');
  return { value: shown.trim(), truncated: shown !== clean };
}

export function plainText(value: string): Shown {
  return plain(value, INVISIBLE_TEXT);
}

export function shorten(value: string, limit: number): Shown {
  const points = [...value];
  return points.length <= limit
    ? { value, truncated: false }
    : { value: `${points.slice(0, limit).join('').trimEnd()}…`, truncated: true };
}

export function line(value: string, limit = TEXT_LENGTH): Shown {
  const clean = plain(value, INVISIBLE_TEXT);
  const short = shorten(clean.value, limit);
  return { value: short.value, truncated: clean.truncated || short.truncated };
}

export function opening(value: string): Shown {
  const rows = value
    .slice(0, BODY_SCAN)
    .split(/[\n\r\u0085\u2028\u2029]/u)
    .map((row) => plain(row, INVISIBLE_TEXT))
    .filter((row) => row.value !== '');
  const head = rows.slice(0, BODY_LINES);
  const short = shorten(head.map((row) => row.value).join('\n'), BODY_LENGTH);
  const cut = short.truncated || rows.length > BODY_LINES || value.length > BODY_SCAN;
  return {
    value: cut && !short.truncated ? `${short.value}…` : short.value,
    truncated: cut || head.some((row) => row.truncated),
  };
}

function splitAddresses(value: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  for (const character of value) {
    if (character === '"') quoted = !quoted;
    if (/[\n\r]/u.test(character) || (!quoted && /[,;]/u.test(character))) {
      parts.push(current);
      current = '';
      if (character === '\n' || character === '\r') quoted = false;
    } else current += character;
  }
  if (quoted) return value.split(/[\n\r,;]/u);
  return [...parts, current];
}

export function addresses(value: string): Shown[] {
  return splitAddresses(value).flatMap((entry) => {
    const clean = plain(entry, INVISIBLE);
    const points = [...clean.value];
    const chunks: Shown[] = [];
    for (let at = 0; at < points.length; at += ADDRESS_LENGTH)
      chunks.push({
        value: points.slice(at, at + ADDRESS_LENGTH).join(''),
        truncated: clean.truncated,
      });
    return chunks;
  });
}

export function unusualAddress(value: string): boolean {
  const parts = value.split(/[\s<>"]+/u).filter((part) => part.includes('@'));
  return (parts.length === 0 ? [value] : parts).some((part) => /[^ -~]/u.test(part));
}
