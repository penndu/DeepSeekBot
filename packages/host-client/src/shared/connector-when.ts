import type { ConnectorAction } from '@botharness/host-protocol/connector-action';

import { formatTime, realTime } from './connector-action';

export interface ConnectorEventDay {
  month: string;
  day: string;
  weekday: string;
}

export interface ConnectorEventWhen {
  day: ConnectorEventDay;
  date: string;
  time?: string;
  until?: string;
  exclusive?: true;
  allDay?: true;
  zone?: string;
  local?: string;
  early?: true;
}

export interface ConnectorWhenSource {
  value: string;
  label?: string;
}

export type ConnectorWhenIssue = 'date' | 'zone' | 'conflict';

export interface ConnectorWhen {
  when?: ConnectorEventWhen;
  issue?: ConnectorWhenIssue;
  raw: ConnectorWhenSource[];
}

interface Written {
  raw: string;
  year: number;
  month: number;
  day: number;
  clock?: string;
  offset?: string;
}

const WRITTEN =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2})(?::00(?:\.0{1,9})?)?(Z|[+-]\d{2}:\d{2})?)?$/u;
const ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/u;

function written(raw: string): Written | undefined {
  const parts = WRITTEN.exec(raw);
  if (parts === null) return undefined;
  const [, year, month, day, clock, offset] = parts;
  if (!realTime(`${year}-${month}-${day}T${clock ?? '00:00'}:00${offset ?? 'Z'}`)) return undefined;
  return {
    raw,
    year: Number(year),
    month: Number(month),
    day: Number(day),
    ...(clock === undefined ? {} : { clock }),
    ...(offset === undefined ? {} : { offset }),
  };
}

function utcDate({ year, month, day }: Written): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function dated(
  value: Written,
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    calendar: 'gregory',
    numberingSystem: 'latn',
    timeZone: 'UTC',
  }).format(utcDate(value));
}

const fullDate = (value: Written, locale: string | undefined): string =>
  dated(value, locale, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });

function dayBlock(value: Written, locale: string | undefined): ConnectorEventDay {
  return {
    month: dated(value, locale, { month: 'short' }),
    day: String(value.day),
    weekday: dated(value, locale, { weekday: 'short' }),
  };
}

function zoneClock(zone: string, at: Date): string | undefined {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(at);
    const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
    return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
  } catch {
    return undefined;
  }
}

function knownZone(zone: string): boolean {
  return ZONE.test(zone) && zoneClock(zone, new Date(0)) !== undefined;
}

function matchesZone({ raw, offset, clock }: Written, zone: string): boolean {
  if (offset === undefined || clock === undefined) return true;
  return zoneClock(zone, new Date(raw)) === raw.slice(0, 16);
}

const shownOffset = (offset: string): string =>
  offset === 'Z' ? 'UTC' : `UTC${offset.replace('-', '\u2212')}`;

function localTime(value: Written, locale: string | undefined): string | undefined {
  if (value.offset === undefined) return undefined;
  const at = new Date(value.raw);
  const two = (part: number) => String(part).padStart(2, '0');
  const here = `${String(at.getFullYear()).padStart(4, '0')}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
  return here === value.raw.slice(0, 16) ? undefined : formatTime(value.raw, locale);
}

interface Part {
  values: string[];
  labels?: string[];
  clear: boolean;
}

function single(action: ConnectorAction, key: 'start' | 'end' | 'timezone'): Part {
  const field = action.fields.find((entry) => entry.key === key);
  return {
    values: field?.values ?? [],
    ...(field?.labels === undefined ? {} : { labels: field.labels }),
    clear:
      field === undefined ||
      (field.values.length === 1 &&
        field.labels === undefined &&
        field.hidden !== true &&
        field.truncated !== true),
  };
}

function sceneDate(action: ConnectorAction, key: 'startDate' | 'endDate'): Part {
  const fact = action.scene?.facts.find((entry) => entry.key === key);
  return {
    values: fact?.values ?? [],
    clear:
      fact === undefined ||
      (fact.values.length === 1 && (fact.omitted ?? 0) === 0 && fact.truncated !== true),
  };
}

function sources(parts: readonly (readonly [string, Part, boolean])[]): ConnectorWhenSource[] {
  const labelled = parts.some(([, { labels }]) => labels !== undefined);
  return parts.flatMap(([name, { labels, values }, last]) =>
    values.map((value, index) =>
      labelled ? { value, label: labels?.[index] ?? name } : { value: last ? `– ${value}` : value },
    ),
  );
}

function ends(first: Written, last: Written, exclusive: boolean): boolean {
  const [from, to] =
    first.offset === undefined || last.offset === undefined
      ? [first.raw.slice(0, 16), last.raw.slice(0, 16)]
      : [Date.parse(first.raw), Date.parse(last.raw)];
  return exclusive ? to <= from : to < from;
}

export function connectorWhen(action: ConnectorAction, locale: string | undefined): ConnectorWhen {
  const start = single(action, 'start');
  const end = single(action, 'end');
  const zone = single(action, 'timezone');
  const startDate = sceneDate(action, 'startDate');
  const endDate = sceneDate(action, 'endDate');
  const raw = sources([
    ['start', start, false],
    ['start_date', startDate, false],
    ['end', end, true],
    ['end_date', endDate, true],
  ]);
  const timed = start.values.length + end.values.length > 0;
  const dates = startDate.values.length + endDate.values.length > 0;
  const hidden = action.fields.some(
    (field) => (field.key === 'start' || field.key === 'end') && field.hidden === true,
  );
  const clear = [start, end, zone, startDate, endDate].every((part) => part.clear);
  if (hidden || (!timed && !dates && !(startDate.clear && endDate.clear)))
    return { raw, issue: 'date' };
  if (!timed && !dates) return { raw };
  const from = timed ? start.values[0] : startDate.values[0];
  if (!clear || (timed && dates) || from === undefined) return { raw, issue: 'date' };
  const to = timed ? end.values[0] : endDate.values[0];
  const first = written(from);
  const last = to === undefined ? undefined : written(to);
  if (first === undefined || (to !== undefined && last === undefined))
    return { raw, issue: 'date' };
  if (!timed && (first.clock !== undefined || last?.clock !== undefined))
    return { raw, issue: 'date' };
  const [named] = zone.values;
  if (named !== undefined && !knownZone(named)) return { raw, issue: 'zone' };
  if (
    named !== undefined &&
    (!matchesZone(first, named) || (last !== undefined && !matchesZone(last, named)))
  )
    return { raw, issue: 'conflict' };
  const allDay = first.clock === undefined;
  if (last !== undefined && (last.clock === undefined) !== allDay) return { raw, issue: 'date' };
  if (last !== undefined && (last.offset === undefined) !== (first.offset === undefined))
    return { raw, issue: 'zone' };
  const offsets = [...new Set([first, last].flatMap((part) => part?.offset ?? []))].map(
    shownOffset,
  );
  if (offsets.length > 1) return { raw, issue: 'conflict' };
  const zones = [...(named === undefined ? [] : [named]), ...offsets].join(' · ');
  const sameDay = last !== undefined && last.raw.slice(0, 10) === first.raw.slice(0, 10);
  const until =
    last === undefined
      ? undefined
      : allDay
        ? fullDate(last, locale)
        : sameDay
          ? last.clock
          : `${fullDate(last, locale)} ${last.clock}`;
  const local = localTime(first, locale);
  return {
    raw,
    when: {
      day: dayBlock(first, locale),
      date: fullDate(first, locale),
      ...(first.clock === undefined ? {} : { time: first.clock }),
      ...(until === undefined ? {} : { until }),
      ...(!timed && last !== undefined ? { exclusive: true as const } : {}),
      ...(dates ? { allDay: true as const } : {}),
      ...(zones === '' ? {} : { zone: zones }),
      ...(local === undefined ? {} : { local }),
      ...(last !== undefined && ends(first, last, !timed) ? { early: true as const } : {}),
    },
  };
}
