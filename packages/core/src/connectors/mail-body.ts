import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

import { INVISIBLE_TEXT, MARKS, VISIBLE } from './action-text.js';
import { htmlParts } from './mail-html.js';

export const MAIL_TEXT = 32_000;
const SCAN = 256_000;
const LINK = 2_000;
const LINK_SCAN = 8_000;
const PARTS = 1_000;

export type MailFormat = 'text' | 'html' | 'source';

interface Cleaned {
  text: string;
  altered: boolean;
}

function clean(value: string): Cleaned {
  const bare = value
    .replace(/\r\n|[\r\u0085\u2028\u2029]/gu, '\n')
    .replace(/\t/gu, '    ')
    .replace(/[\v\f\p{Zs}]/gu, ' ')
    .split('\n')
    .map((row) => row.replace(INVISIBLE_TEXT, '\ufffd'))
    .join('\n')
    .replace(/ {9,}/gu, '        ')
    .replace(/\n {1,8}(?=\n)/gu, '\n')
    .replace(/\n{4,}/gu, '\n\n\n');
  const text = bare.replace(MARKS, '$1\ufffd');
  return { text, altered: text !== bare };
}

const USER_INFO = /^(?:[a-z][a-z0-9+.-]*:[/\\]{0,3}|[/\\]{2,})[^/?#\\]*@/iu;
const MAIL_LINK = /^mailto:[!-~]+$/iu;

function cleanLink(value: string): Cleaned & { marked: boolean } {
  const shown = value
    .slice(0, LINK_SCAN)
    .replace(/[\t\n\r]/gu, '')
    .trim()
    .replace(INVISIBLE_TEXT, '\ufffd')
    .replace(/\s/gu, ' ')
    .replace(MARKS, '$1\ufffd');
  const points = [...shown];
  const long = points.length > LINK || value.length > LINK_SCAN;
  return {
    text: long ? `${points.slice(0, LINK).join('')}…` : shown,
    altered: long,
    marked: /[^ -~]/u.test(shown) || (USER_INFO.test(shown) && !MAIL_LINK.test(shown)),
  };
}

function cleanPart(part: ConnectorMailPart): { part: ConnectorMailPart; altered: boolean } {
  const { text, altered } = clean(part.text);
  if (part.link === undefined) return { part: { ...part, text }, altered };
  const link = cleanLink(part.link);
  return {
    part: {
      ...part,
      text,
      link: link.text,
      ...(link.marked ? { marked: true as const } : {}),
    },
    altered: altered || link.altered,
  };
}

function size({ text, link }: ConnectorMailPart): number {
  return text.length + (link?.length ?? 0);
}

function bounded(parts: readonly ConnectorMailPart[], limit: number) {
  const kept: ConnectorMailPart[] = [];
  let left = limit;
  for (const part of parts) {
    if (kept.length >= PARTS) return { parts: kept, cut: true, used: limit - left };
    if (size(part) > left) {
      const room = left - (part.link?.length ?? 0);
      const text = part.text.slice(0, Math.max(0, room)).replace(/[\ud800-\udbff]$/u, '');
      if (room >= 0 && (text !== '' || part.link !== undefined)) kept.push({ ...part, text });
      return { parts: kept, cut: true, used: limit };
    }
    kept.push(part);
    left -= size(part);
  }
  return { parts: kept, cut: false, used: limit - left };
}

function trimmed(parts: ConnectorMailPart[]): ConnectorMailPart[] {
  const last = parts.at(-1);
  if (last !== undefined) last.text = last.text.trimEnd();
  const first = parts[0];
  if (first !== undefined) first.text = first.text.replace(/^\s*\n/u, '');
  return parts.filter(
    ({ text, link, image }) => text !== '' || link !== undefined || image === true,
  );
}

export function mailBody(
  raw: string,
  format: MailFormat,
  limit: number,
): { body: ConnectorMailBody; used: number } {
  const source = raw.slice(0, SCAN).replace(/[\ud800-\udbff]$/u, '');
  const found =
    format === 'html' ? htmlParts(source) : { parts: [{ text: source }], notes: new Set<never>() };
  const cleaned = found.parts.map(cleanPart);
  const { parts, cut, used } = bounded(trimmed(cleaned.map(({ part }) => part)), limit);
  const blank = !parts.some(
    ({ text, link, image }) => link !== undefined || image === true || VISIBLE.test(text),
  );
  const notes = [...found.notes, ...(format === 'source' ? (['source'] as const) : [])];
  return {
    used,
    body: {
      parts: blank ? [] : parts,
      ...(format === 'html' ? { html: true as const } : {}),
      ...(notes.length === 0 ? {} : { notes }),
      ...(cut || raw.length > SCAN ? { cut: true as const } : {}),
      ...(cleaned.some(({ altered }) => altered) ? { altered: true as const } : {}),
      ...(blank ? { blank: true as const } : {}),
    },
  };
}
