import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

import { BODY_LENGTH, INVISIBLE_TEXT, MARKS, VISIBLE } from './action-text.js';
import { htmlBudget, htmlText, type HtmlBudget, type HtmlText } from './mail-html.js';

export const MAIL_TEXT = 32_000;
const PART_COST = 64;
const MAIL_COST = MAIL_TEXT + PART_COST;
const FIXED_COST = 2_400;
const CALL_COST = 2 * (MAIL_COST + FIXED_COST) + 8_000;
const OPENING_COST = BODY_LENGTH + PART_COST;
const TEXT_SCAN = 2 * MAIL_TEXT;
const HTML_SCAN = 128_000;
const CALL_SCAN = 384_000;
const CALL_TIME = 150;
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

const USER_INFO = /^(?:[a-z][a-z0-9+.-]*:[/\\]*|[/\\]{2,})[^/?#\\]*@/iu;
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

type CleanLink = ReturnType<typeof cleanLink>;

function cleanPart(
  part: ConnectorMailPart,
  links: Map<string, CleanLink>,
): { part: ConnectorMailPart; altered: boolean } {
  const { text, altered } = clean(part.text);
  if (part.link === undefined) return { part: { ...part, text }, altered };
  const link = links.get(part.link) ?? cleanLink(part.link);
  links.set(part.link, link);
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

function bounded(given: readonly ConnectorMailPart[], limit: number) {
  const links = new Map<string, CleanLink>();
  const kept: ConnectorMailPart[] = [];
  let left = limit;
  let altered = false;
  for (const [at, raw] of given.entries()) {
    const { part, altered: changed } = cleanPart(raw, links);
    if (at === given.length - 1) part.text = part.text.trimEnd();
    if (at === 0) part.text = part.text.replace(/^\s*\n/u, '');
    const { text, link, image, control } = part;
    if (text === '' && link === undefined && image !== true && control !== true) continue;
    altered ||= changed;
    if (cost(part) > left) {
      const room = left - (link?.length ?? 0) - PART_COST;
      const short = text.slice(0, Math.max(0, room)).replace(/[\ud800-\udbff]$/u, '');
      const whole = room >= 0 && (short !== '' || link !== undefined);
      if (whole) kept.push({ ...part, text: short });
      return { parts: kept, altered, cut: true, used: whole ? limit : limit - left };
    }
    kept.push(part);
    left -= cost(part);
  }
  return { parts: kept, altered, cut: false, used: limit - left };
}

export class MailBudget {
  #left = CALL_COST;
  #scan = CALL_SCAN;
  #html: HtmlBudget | undefined;

  get open(): boolean {
    return this.#left >= FIXED_COST + OPENING_COST && this.#scan > 0;
  }

  mail(): boolean {
    if (!this.open) return false;
    this.#left -= FIXED_COST;
    return true;
  }

  listed(size: number): boolean {
    if (size + PART_COST > this.#left - OPENING_COST) return false;
    this.#left -= size + PART_COST;
    return true;
  }

  body(raw: string, format: MailFormat): ConnectorMailBody | undefined {
    const limit = Math.min(MAIL_COST, this.#left);
    if (limit < OPENING_COST || this.#scan <= 0) return undefined;
    const html = format === 'html' ? raw.slice(0, HTML_SCAN) : undefined;
    const read = html === undefined ? undefined : this.#read(html);
    const refused = html !== undefined && read === undefined;
    const source = raw.slice(0, Math.min(TEXT_SCAN, this.#scan)).replace(/[\ud800-\udbff]$/u, '');
    if (html === undefined) this.#scan -= source.length;
    const parts = read?.parts ?? [{ text: source }];
    const kept = bounded(parts, refused ? Math.min(limit, 4 * OPENING_COST) : limit);
    this.#left -= kept.used + PART_COST;
    const scanned = (read === undefined ? source : html!).length;
    const also = [...(read?.also ?? [])].map(([kind, count]) => ({ kind, count }));
    const cut = kept.cut || scanned < raw.length;
    const blank =
      also.length === 0 &&
      !kept.parts.some(
        ({ text, link, image, control }) =>
          link !== undefined || image === true || control === true || VISIBLE.test(text),
      );
    return {
      parts: blank ? [] : kept.parts,
      ...(format === 'html' ? { html: true as const } : {}),
      ...(refused ? { source: 'limits' as const } : {}),
      ...(format === 'source' ? { source: 'format' as const } : {}),
      ...(also.length === 0 ? {} : { also }),
      ...(cut ? { cut: true as const } : {}),
      ...(kept.altered ? { altered: true as const } : {}),
      ...(blank ? { blank: true as const } : {}),
    };
  }

  #read(source: string): HtmlText | undefined {
    if (source.length > this.#scan) return undefined;
    this.#scan -= source.length;
    this.#html ??= htmlBudget(CALL_TIME);
    return htmlText(source, this.#html);
  }
}
