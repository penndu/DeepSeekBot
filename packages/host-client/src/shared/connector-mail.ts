import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

const LONG_LINES = 12;
const LONG_TEXT = 700;
const LONG_PARTS = 24;
const PREVIEW_LINES = 7;
const PREVIEW_TEXT = 360;
const PREVIEW_PARTS = 12;
const PREVIEW_LINK = 160;
const IMAGE_TEXT = 40;
const FLAGGED = 3;
const FLAGGED_TEXT = 80;
const FLAGGED_LINK = 240;

const lines = (text: string): number => {
  let count = 0;
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) count++;
  return count;
};

function clipped(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit).replace(/[\ud800-\udbff]$/u, '')}…`;
}

function clippedLink(link: string, limit: number): string {
  if (link.length <= limit) return link;
  const scheme = /^(?:[a-z][a-z0-9+.-]*:)?[/\\]*/iu.exec(link)?.[0].length ?? 0;
  const rest = link.slice(scheme).search(/[/\\?#]/u);
  const end = rest < 0 ? link.length : scheme + rest;
  if (end <= limit) return clipped(link, limit);
  const half = Math.floor(limit / 2);
  return `${clipped(link, half)}${link.slice(end - half, end)}${end < link.length ? '…' : ''}`;
}

const weight = ({ text, link, image }: ConnectorMailPart): number =>
  text.length + Math.min(link?.length ?? 0, PREVIEW_LINK) + (image === true ? IMAGE_TEXT : 0);

function long(parts: readonly ConnectorMailPart[]): boolean {
  if (parts.length > LONG_PARTS) return true;
  let text = 0;
  let rows = 1;
  for (const part of parts) {
    text += weight(part);
    rows += lines(part.text);
    if (text > LONG_TEXT || rows > LONG_LINES) return true;
  }
  return false;
}

function fit(text: string, room: number, rows: number): string {
  const short = text.slice(0, Math.max(0, room));
  let end = -1;
  for (let row = 0; row <= rows; row++) {
    end = short.indexOf('\n', end + 1);
    if (end < 0) break;
  }
  return (end < 0 ? short : short.slice(0, end)).replace(/[\ud800-\udbff]$/u, '');
}

export function connectorMailPreview(body: ConnectorMailBody): ConnectorMailPart[] | undefined {
  if (!long(body.parts)) return undefined;
  const kept: ConnectorMailPart[] = [];
  let room = PREVIEW_TEXT;
  let rows = PREVIEW_LINES - 1;
  for (const part of body.parts) {
    if (kept.length === PREVIEW_PARTS || room <= 0) break;
    const text = fit(part.text, room, rows);
    const shown = {
      ...part,
      text,
      ...(part.link === undefined ? {} : { link: clippedLink(part.link, PREVIEW_LINK) }),
    };
    if (text !== '' || part.text === '') kept.push(shown);
    if (text !== part.text) break;
    room -= weight(part);
    rows -= lines(text);
  }
  const last = kept.at(-1);
  if (last !== undefined) last.text = last.text.trimEnd();
  return kept;
}

const words = (text: string): ReadonlySet<string> => new Set(text.split(' '));
const FILE_ENDS = words(
  'csv doc docx fig gif htm html jpeg jpg js json key md numbers pages pdf png ppt pptx py ts txt xls xlsx xml zip',
);
const TOP_LEVEL = words(
  'ai app biz br ca cc ch cloud cn co com de dev edu es eu example fr gov hk info io jp kr local mil net nl nz online org ru se sg shop site store test tv tw uk xyz',
);
const UNSEEN = /[\ufffd\u200c\u200d\ufe0f\u00ad]/gu;
const BREAKS = /[^\p{L}\p{N}\p{M}.-]+/u;

function hostName(word: string, named: boolean): string | undefined {
  let start = 0;
  let end = word.length;
  while (start < end && (word[start] === '.' || word[start] === '-')) start++;
  while (end > start && (word[end - 1] === '.' || word[end - 1] === '-')) end--;
  const given = word.slice(start, end);
  const host = given.toLowerCase();
  const labels = host.split('.');
  if (labels.length < 2 || labels.some((label) => label === '' || label.length > 63))
    return undefined;
  if (labels.length === 4 && labels.every((label) => /^\d{1,3}$/u.test(label))) return host;
  const last = labels.at(-1)!;
  if (!/^(?:\p{L}{2,24}|xn--[a-z0-9-]+)$/u.test(last)) return undefined;
  const loud = given === given.toUpperCase();
  const titled = /^\p{Lu}/u.test(given.split('.').at(-1)!) && !loud;
  const known = TOP_LEVEL.has(last) && !FILE_ENDS.has(last) && !titled;
  if (!named && !host.startsWith('www.') && !known) return undefined;
  return host.startsWith('www.') && labels.length > 2 ? host.slice(4) : host;
}

function shownNames(text: string): { hosts: string[]; mails: string[]; phones: string[] } {
  const clean = text.normalize('NFKC').replace(UNSEEN, '');
  const hosts = new Set<string>();
  const mails = new Set<string>();
  for (const word of clean.split(/[\s<>()[\]{}"'\u2018-\u201f\u00ab\u00bb,;]+/u)) {
    const at = word.indexOf('@');
    const mail = at > 0 && !word.includes('/') ? hostName(word.slice(at + 1), true) : undefined;
    const local = word.slice(word.lastIndexOf(':', at) + 1, at).toLowerCase();
    if (mail !== undefined) mails.add(`${local}@${mail}`);
  }
  for (const [address] of clean.matchAll(/https?:[/\\]{2}[^\s<>"'\u201c\u201d\u00ab\u00bb]+/giu)) {
    const host = targetHost(address);
    if (host !== undefined) hosts.add(host);
  }
  for (const word of clean.split(BREAKS)) {
    const host = word.includes('.') ? hostName(word, false) : undefined;
    if (host !== undefined) hosts.add(host);
  }
  const phones = (clean.match(/\+?\d[\d\s().-]{5,24}\d/gu) ?? []).map((phone) =>
    phone.replace(/\D/gu, ''),
  );
  return { hosts: [...hosts], mails: [...mails], phones };
}

function mailTargets(link: string): string[] {
  const query = link.indexOf('?');
  return link
    .slice('mailto:'.length, query < 0 ? undefined : query)
    .split(',')
    .flatMap((address) => shownNames(address).mails);
}

function targetHost(link: string): string | undefined {
  const start = /^(?:https?:[/\\]*|[/\\]{2,})/iu.exec(link)?.[0].length;
  if (start === undefined) return undefined;
  let authority = link.slice(start);
  const end = authority.search(/[/\\?#]/u);
  if (end >= 0) authority = authority.slice(0, end);
  authority = authority.slice(authority.lastIndexOf('@') + 1);
  const port = authority.lastIndexOf(':');
  if (port >= 0) authority = authority.slice(0, port);
  if (/[%[\]\ufffd]/u.test(authority)) return undefined;
  return hostName(authority.normalize('NFKC'), true);
}

function misleads(text: string, link: string): boolean {
  if (text.trim() === link) return false;
  const { hosts, mails, phones } = shownNames(text);
  if (/^tel:/iu.test(link)) {
    const target = link.replace(/\D/gu, '');
    const other = (phone: string) => !target.endsWith(phone) && !phone.endsWith(target);
    return hosts.length > 0 || mails.length > 0 || phones.some(other);
  }
  if (/^mailto:/iu.test(link)) {
    const targets = mailTargets(link);
    const names = targets.map((target) => target.slice(target.indexOf('@') + 1));
    return (
      mails.some((mail) => !targets.includes(mail)) || hosts.some((host) => !names.includes(host))
    );
  }
  if (mails.length > 0) return true;
  const target = targetHost(link);
  return hosts.some(
    (host) => target === undefined || (host !== target && !target.endsWith(`.${host}`)),
  );
}

export interface ConnectorMailLink {
  text: string;
  link: string;
  unusual: boolean;
}

export interface ConnectorMailWarnings {
  misleading: boolean;
  unusual: boolean;
  links: ConnectorMailLink[];
  more: number;
  flagged: ReadonlySet<number>;
}

export function connectorMailWarnings(body: ConnectorMailBody): ConnectorMailWarnings {
  const found: (ConnectorMailLink & { misleading: boolean })[] = [];
  const flagged = new Set<number>();
  let at = 0;
  while (at < body.parts.length) {
    const { link } = body.parts[at]!;
    let text = '';
    let unusual = false;
    const start = at;
    for (; at < body.parts.length && (at === start || body.parts[at]!.link === link); at++) {
      const part = body.parts[at]!;
      text += part.text;
      unusual ||= part.marked === true;
    }
    if (link === undefined) continue;
    const misleading = misleads(text, link);
    if (!misleading && !unusual) continue;
    for (let part = start; part < at; part++) flagged.add(part);
    found.push({
      text: clipped(text.trim(), FLAGGED_TEXT),
      link: clippedLink(link, FLAGGED_LINK),
      unusual,
      misleading,
    });
  }
  return {
    misleading: found.some(({ misleading }) => misleading),
    unusual: found.some(({ unusual }) => unusual),
    links: found.slice(0, FLAGGED).map(({ text, link, unusual }) => ({ text, link, unusual })),
    more: Math.max(0, found.length - FLAGGED),
    flagged,
  };
}
