import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

import type { ConnectorMailRow } from './connector-action';

const LONG_LINES = 12;
const LONG_TEXT = 700;
const PREVIEW_LINES = 7;
const PREVIEW_TEXT = 360;
const PEOPLE_SHOWN = 3;
const PEOPLE_LONG = 5;

const lines = (text: string): number => text.split('\n').length - 1;

function size(parts: readonly ConnectorMailPart[]): { text: number; lines: number } {
  return parts.reduce(
    (total, { text, link }) => ({
      text: total.text + text.length + (link?.length ?? 0),
      lines: total.lines + lines(text),
    }),
    { text: 0, lines: 1 },
  );
}

function fit(text: string, room: number, rows: number): string {
  const kept = text
    .split('\n')
    .slice(0, rows + 1)
    .join('\n');
  return kept.slice(0, Math.max(0, room)).replace(/[\ud800-\udbff]$/u, '');
}

export function connectorMailPreview(body: ConnectorMailBody): ConnectorMailPart[] | undefined {
  const whole = size(body.parts);
  if (whole.lines <= LONG_LINES && whole.text <= LONG_TEXT) return undefined;
  const kept: ConnectorMailPart[] = [];
  let room = PREVIEW_TEXT;
  let rows = PREVIEW_LINES - 1;
  for (const part of body.parts) {
    const link = part.link?.length ?? 0;
    if (link > room && kept.length > 0) break;
    const text = fit(part.text, Math.max(room - link, 0), rows);
    if (text !== '' || part.text === '') kept.push({ ...part, text });
    if (text !== part.text) break;
    room -= text.length + link;
    rows -= lines(text);
    if (room <= 0) break;
  }
  const last = kept.at(-1);
  if (last !== undefined) last.text = last.text.trimEnd();
  return kept;
}

const FILE_END =
  /\.(?:pdf|docx?|xlsx?|pptx?|csv|txt|zip|png|jpe?g|gif|html?|md|json|xml|js|ts|py|fig|key|pages|numbers)$/iu;
const HOST = /^(?:https?:)?[/\\]*(?:[^/?#\\]*@)?([^/?#:\\\s]+)/iu;

function shownHosts(text: string): string[] {
  const words = text.trim().split(/[\s<>()"'“”]+/u);
  return words.flatMap((word) => {
    const named = /^(?:https?:[/\\]{2}|www\.)/iu.test(word);
    const alone =
      words.length === 1 &&
      !FILE_END.test(word) &&
      /^(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?:[/?#:].*)?$/u.test(word);
    const host = named || alone ? HOST.exec(word)?.[1] : undefined;
    return host === undefined ? [] : [host.toLowerCase().replace(/^www\.|[.,;]+$/gu, '')];
  });
}

function misleading({ text, link }: ConnectorMailPart): boolean {
  if (link === undefined || text === link) return false;
  const target = /^[a-z][a-z0-9+.-]*:(?![/\\])/iu.test(link)
    ? ''
    : (HOST.exec(link)?.[1] ?? '').toLowerCase().replace(/^www\./u, '');
  return shownHosts(text).some((host) => host !== target && !target.endsWith(`.${host}`));
}

export function connectorMailLinks(body: ConnectorMailBody): {
  misleading: boolean;
  unusual: boolean;
} {
  return {
    misleading: body.parts.some(misleading),
    unusual: body.parts.some(({ link, marked }) => link !== undefined && marked === true),
  };
}

export function connectorMailShown(
  row: Pick<ConnectorMailRow, 'values' | 'labels' | 'marked'>,
): number[] | undefined {
  if (row.values.length <= PEOPLE_LONG) return undefined;
  const named = new Set<string>();
  const kept = row.values.flatMap((_value, index) => {
    const label = row.labels?.[index];
    const first = label !== undefined && !named.has(label);
    if (label !== undefined) named.add(label);
    return index < PEOPLE_SHOWN || first || row.marked.includes(index) ? [index] : [];
  });
  return kept.length === row.values.length ? undefined : kept;
}
