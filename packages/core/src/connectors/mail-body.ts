import type {
  ConnectorMailBody,
  ConnectorMailNote,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

import { BODY_LENGTH, INVISIBLE_TEXT, MARKS, VISIBLE } from './action-text.js';
import { htmlParts } from './mail-html.js';

export const MAIL_TEXT = 32_000;
const PART_COST = 64;
const MAIL_COST = MAIL_TEXT + PART_COST;
const CALL_COST = 2 * MAIL_COST;
const OPENING_COST = BODY_LENGTH + PART_COST;
const OPENINGS = 50;
const CALL_LIST = 16_000;
const BODY_SCAN = 256_000;
const CALL_SCAN = 512_000;
const SCAN_RATE = 8;
const LINK = 2_000;
const LINK_SCAN = 8_000;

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

function cost({ text, link }: ConnectorMailPart): number {
  return text.length + (link?.length ?? 0) + PART_COST;
}

function bounded(parts: readonly ConnectorMailPart[], limit: number) {
  const kept: ConnectorMailPart[] = [];
  let left = limit;
  for (const part of parts) {
    if (cost(part) > left) {
      const room = left - (part.link?.length ?? 0) - PART_COST;
      const text = part.text.slice(0, Math.max(0, room)).replace(/[\ud800-\udbff]$/u, '');
      const whole = room >= 0 && (text !== '' || part.link !== undefined);
      if (whole) kept.push({ ...part, text });
      return { parts: kept, cut: true, used: whole ? limit : limit - left };
    }
    kept.push(part);
    left -= cost(part);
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

function mailBody(raw: string, format: MailFormat, limit: number, scan: number) {
  const source = raw.slice(0, scan).replace(/[\ud800-\udbff]$/u, '');
  const whole = source.length === raw.length;
  const read = format === 'html' ? htmlParts(source, whole) : undefined;
  const cleaned = (read?.parts ?? [{ text: source }]).map(cleanPart);
  const { parts, cut, used } = bounded(trimmed(cleaned.map(({ part }) => part)), limit);
  const blank = !parts.some(
    ({ text, link, image }) => link !== undefined || image === true || VISIBLE.test(text),
  );
  const notes: ConnectorMailNote[] = [
    ...(read?.notes ?? []),
    ...(format === 'source' ? (['source'] as const) : []),
    ...(format === 'html' && read === undefined ? (['broken'] as const) : []),
  ];
  const body: ConnectorMailBody = {
    parts: blank ? [] : parts,
    ...(format === 'html' ? { html: true as const } : {}),
    ...(notes.length === 0 ? {} : { notes }),
    ...(cut || !whole ? { cut: true as const } : {}),
    ...(cleaned.some(({ altered }) => altered) ? { altered: true as const } : {}),
    ...(blank && !(cut && parts.length === 0) ? { blank: true as const } : {}),
  };
  return { body, used, scanned: source.length };
}

export class MailBudget {
  #bodies = CALL_COST;
  #openings = OPENINGS * OPENING_COST;
  #scan = CALL_SCAN;
  #list = CALL_LIST;

  body(raw: string, format: MailFormat, first: boolean): ConnectorMailBody | undefined {
    let limit = Math.min(MAIL_COST, this.#bodies);
    const opening = limit < OPENING_COST;
    if (opening) limit = first && this.#openings >= OPENING_COST ? OPENING_COST : 0;
    const scan = Math.min(BODY_SCAN, this.#scan, limit * SCAN_RATE);
    if (limit === 0 || scan === 0) return first ? { parts: [], cut: true } : undefined;
    const { body, used, scanned } = mailBody(raw, format, limit, scan);
    this.#scan -= scanned;
    if (opening) this.#openings -= OPENING_COST;
    else this.#bodies -= used;
    return body;
  }

  listed(size: number): boolean {
    if (size + PART_COST > this.#list) return false;
    this.#list -= size + PART_COST;
    return true;
  }
}
