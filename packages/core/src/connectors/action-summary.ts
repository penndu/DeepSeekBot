import {
  CONNECTOR_ACTION_FIELDS,
  INVISIBLE_CHARACTER,
  type ConnectorAction,
  type ConnectorActionField,
  type ConnectorActionFieldKey,
  type ConnectorActionSummary,
  type ConnectorActionVerb,
} from '@botharness/host-protocol/connector-action';

import { composioRead } from './composio-reads.js';
import {
  composioBatchCalls,
  composioEntryAccount,
  serviceFor,
  type ComposioAccount,
} from './policy.js';

const ACTION_LIMIT = 50;
const VALUE_LIMIT = 100;
const ADDRESS_LENGTH = 320;
const TEXT_LENGTH = 200;
const NAME_LENGTH = 80;
const BODY_LENGTH = 280;
const BODY_LINES = 6;
const BODY_SCAN = 8_000;
const MARK_RUN = 4;
const NAMES_LIMIT = 12;

const INVISIBLE = new RegExp(INVISIBLE_CHARACTER, 'gu');
const INVISIBLE_TEXT = new RegExp(`(?![\\u200c\\u200d\\ufe0f])${INVISIBLE_CHARACTER}`, 'gu');
const MARKS = new RegExp(`(\\p{M}{${MARK_RUN}})\\p{M}+`, 'gu');
const VISIBLE = /[^\s\u200c\u200d\ufe0f\ufffd\p{M}]/u;

interface Shown {
  value: string;
  truncated: boolean;
}

function plain(value: string, pattern: RegExp): Shown {
  const clean = value
    .replace(/[\t\n\v\f\r\u0085\u2028\u2029\p{Zs}]+/gu, ' ')
    .replace(pattern, '\ufffd');
  const shown = clean.replace(MARKS, '$1\ufffd');
  return { value: shown.trim(), truncated: shown !== clean };
}

function shorten(value: string, limit: number): Shown {
  const points = [...value];
  return points.length <= limit
    ? { value, truncated: false }
    : { value: `${points.slice(0, limit).join('').trimEnd()}…`, truncated: true };
}

function line(value: string, limit = TEXT_LENGTH): Shown {
  const clean = plain(value, INVISIBLE_TEXT);
  const short = shorten(clean.value, limit);
  return { value: short.value, truncated: clean.truncated || short.truncated };
}

function opening(value: string): Shown {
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

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;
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

function addresses(value: string): Shown[] {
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

function unusualAddress(value: string): boolean {
  const parts = value.split(/[\s<>"]+/u).filter((part) => part.includes('@'));
  return (parts.length === 0 ? [value] : parts).some((part) => /[^ -~]/u.test(part));
}

type AddressKey = 'to' | 'cc' | 'bcc' | 'attendees';
type TextKey = 'subject' | 'title' | 'body' | 'start' | 'end' | 'timezone' | 'hours' | 'minutes';
type TextKeys = Partial<Record<TextKey, readonly string[]>>;

const PRIMARY: Readonly<Record<AddressKey, readonly string[]>> = {
  to: ['recipient_email', 'to'],
  cc: ['cc'],
  bcc: ['bcc'],
  attendees: ['attendees'],
};
const ADDRESS_NAMES: ReadonlySet<string> = new Set(['email', 'address', 'emailaddress', 'mail']);
const MOMENT_NAMES: ReadonlySet<string> = new Set(['dateTime', 'date_time', 'date']);
const ZONE_NAMES: ReadonlySet<string> = new Set(['timeZone', 'time_zone']);

const EVENT_KEYS: TextKeys = {
  start: ['start_datetime', 'start'],
  end: ['end_datetime', 'end'],
  timezone: ['timezone'],
  hours: ['event_duration_hour'],
  minutes: ['event_duration_minutes'],
};
const MAIL_KEYS: TextKeys = { subject: ['subject'], body: ['body'] };
const SLUG_KEYS: Readonly<Record<string, TextKeys>> = {
  GMAIL_SEND_EMAIL: MAIL_KEYS,
  GMAIL_CREATE_EMAIL_DRAFT: MAIL_KEYS,
  GMAIL_REPLY_TO_THREAD: { body: ['message_body'] },
  GOOGLECALENDAR_CREATE_EVENT: { ...EVENT_KEYS, title: ['summary'] },
  GOOGLECALENDAR_UPDATE_EVENT: { ...EVENT_KEYS, title: ['summary'] },
};

function normalized(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/gu, '');
}

function addressKey(name: string): AddressKey | undefined {
  const key = normalized(name);
  if (key.includes('bcc')) return 'bcc';
  if (/^cc|(?:emails?|recipients?|addresse?s?)cc$/u.test(key)) return 'cc';
  if (/attendee|invitee|guest/u.test(key)) return 'attendees';
  return /recipient|^to$|^to(?:e?mails?|address(?:es)?|users?)$|^e?mailto$/u.test(key)
    ? 'to'
    : undefined;
}

const NESTED_RANK = 3;

function rootRank(name: string): number {
  const key = addressKey(name);
  if (key === undefined) return NESTED_RANK;
  const primary = PRIMARY[key].indexOf(name);
  return primary < 0 ? 2 : primary;
}

function keyName(path: string): string {
  const shown = line(path.replace(/(?:\[\])+$/u, ''), NAME_LENGTH).value;
  return /^[\w$.[\]-]+$/u.test(shown) ? shown : JSON.stringify(shown);
}

const TEXT_SOURCES: ReadonlySet<string> = new Set([
  'account',
  'duration',
  ...Object.values(SLUG_KEYS).flatMap((keys) =>
    Object.values(keys).flatMap((names) =>
      names.flatMap((name) => [
        name,
        ...[...MOMENT_NAMES, ...ZONE_NAMES].map((inner) => `${name}.${inner}`),
      ]),
    ),
  ),
]);

function labels(
  sources: readonly string[],
  count: number,
  plainSources?: ReadonlySet<string>,
): { labels?: string[] } {
  const expected =
    plainSources === undefined || sources.every((source) => plainSources.has(source));
  return expected && new Set(sources).size < 2
    ? {}
    : { labels: sources.slice(0, count).map(keyName) };
}

class Others {
  readonly #names = new Set<string>();
  #count = 0;

  add(path: string): void {
    this.#count++;
    this.#names.add(keyName(path));
  }

  all(value: unknown, path: string): void {
    const parts = Array.isArray(value) ? value : record(value);
    if (parts === undefined || Object.keys(parts).length === 0) this.add(path);
    else if (Array.isArray(parts)) for (const part of parts) this.all(part, `${path}[]`);
    else
      for (const [name, part] of Object.entries(parts))
        this.all(part, path === '' ? name : `${path}.${name}`);
  }

  list(): { other: number; otherKeys?: string[]; otherMore?: number } {
    const names = [...this.#names];
    const more = names.length - NAMES_LIMIT;
    return {
      other: this.#count,
      ...(names.length === 0 ? {} : { otherKeys: names.slice(0, NAMES_LIMIT) }),
      ...(more > 0 ? { otherMore: more } : {}),
    };
  }
}

class Fields {
  readonly #text = new Map<ConnectorActionFieldKey, ConnectorActionField & { sources: string[] }>();
  readonly #people = new Map<AddressKey, (Shown & { rank: number; source: string })[]>();
  readonly #zones = new Set<string>();
  #hours: number | undefined;
  #minutes: number | undefined;
  readonly others = new Others();

  collect(input: Record<string, unknown>, keys: TextKeys | undefined): void {
    if (keys === undefined) {
      if (Object.keys(input).length > 0) this.others.all(input, '');
      return;
    }
    const reads = new Map<string, TextKey>();
    for (const key of ['subject', 'title', 'body', 'start', 'end', 'timezone'] as const)
      this.#claim(reads, key, input, keys[key]);
    for (const key of ['hours', 'minutes'] as const) this.#claim(reads, key, input, keys[key]);
    for (const [name, value] of Object.entries(input)) {
      const key = reads.get(name);
      if (key === undefined || !this.#read(key, name, value))
        this.#walk(name, value, undefined, rootRank(name), name);
    }
  }

  #claim(
    reads: Map<string, TextKey>,
    key: TextKey,
    input: Record<string, unknown>,
    names: readonly string[] = [],
  ): void {
    const read = new Set(names.map(normalized));
    for (const name of Object.keys(input)) if (read.has(normalized(name))) reads.set(name, key);
  }

  #read(key: TextKey, path: string, value: unknown): boolean {
    if (key === 'hours' || key === 'minutes') {
      if (typeof value !== 'number') return false;
      if ((key === 'hours' ? this.#hours : this.#minutes) !== undefined) return false;
      if (key === 'hours') this.#hours = value;
      else this.#minutes = value;
      return true;
    }
    if (typeof value === 'string' || typeof value === 'number') {
      this.text(key, String(value), path);
      return true;
    }
    const moment = key === 'start' || key === 'end' ? record(value) : undefined;
    if (moment === undefined || Object.keys(moment).length === 0) return false;
    for (const [name, part] of Object.entries(moment))
      if (typeof part === 'string' && MOMENT_NAMES.has(name))
        this.text(key, part, `${path}.${name}`);
      else if (typeof part === 'string' && ZONE_NAMES.has(name))
        this.text('timezone', part, `${path}.${name}`);
      else this.#walk(name, part, undefined, NESTED_RANK, `${path}.${name}`);
    return true;
  }

  #walk(
    name: string,
    value: unknown,
    context: AddressKey | undefined,
    rank: number,
    path: string,
  ): void {
    const own = addressKey(name);
    const key = own ?? context;
    const parts = Array.isArray(value) ? value : record(value);
    if (parts !== undefined) {
      if (Object.keys(parts).length === 0) this.others.add(path);
      else if (Array.isArray(parts))
        for (const part of parts) this.#walk(name, part, context, rank, `${path}[]`);
      else
        for (const [inner, part] of Object.entries(parts))
          this.#walk(
            inner,
            part,
            key,
            (addressKey(inner) ?? key) === key ? rank : NESTED_RANK,
            `${path}.${inner}`,
          );
      return;
    }
    const direct = own !== undefined || ADDRESS_NAMES.has(normalized(name));
    const people =
      key !== undefined && typeof value === 'string' && (direct || value.includes('@'))
        ? addresses(value)
        : [];
    if (key === undefined || people.length === 0) {
      this.others.add(path);
      return;
    }
    const list = this.#people.get(key) ?? [];
    const source = rank < NESTED_RANK ? path.replace(/[.[].*$/su, '') : path;
    for (const person of people) list.push({ ...person, rank, source });
    this.#people.set(key, list);
  }

  text(key: ConnectorActionFieldKey, raw: string, path: string): void {
    if (key === 'timezone') {
      if (this.#zones.has(raw)) return;
      this.#zones.add(raw);
    }
    if (raw === '') {
      this.others.add(path);
      return;
    }
    const shown = key === 'body' ? opening(raw) : line(raw);
    const field = this.#text.get(key) ?? { key, values: [], sources: [] };
    if (VISIBLE.test(shown.value)) {
      field.values.push(shown.value);
      field.sources.push(path);
    } else field.hidden = true;
    if (shown.truncated) field.truncated = true;
    this.#text.set(key, field);
  }

  #addressField(key: AddressKey): ConnectorActionField | undefined {
    const people = this.#people.get(key)?.toSorted((left, right) => left.rank - right.rank);
    if (people === undefined) return undefined;
    const listed = people.slice(0, VALUE_LIMIT);
    const values = listed.map(({ value }) => value);
    const omitted = people.length - values.length;
    const marked = values.flatMap((value, index) => (unusualAddress(value) ? [index] : []));
    return {
      key,
      values,
      ...(omitted === 0 ? {} : { omitted }),
      ...(people.some(({ truncated }) => truncated) ? { truncated: true } : {}),
      ...(marked.length === 0 ? {} : { marked }),
      ...labels(
        people.map(({ source }) => source),
        values.length,
      ),
    };
  }

  #textField(key: ConnectorActionFieldKey): ConnectorActionField[] {
    const found = this.#text.get(key);
    if (found === undefined) return [];
    const { sources, ...field } = found;
    return [{ ...field, ...labels(sources, field.values.length, TEXT_SOURCES) }];
  }

  list(): ConnectorActionField[] {
    const duration = [
      ...(this.#hours === undefined ? [] : [`${this.#hours} h`]),
      ...(this.#minutes === undefined ? [] : [`${this.#minutes} min`]),
    ].join(' ');
    if (duration !== '') this.text('duration', duration, 'duration');
    return CONNECTOR_ACTION_FIELDS.flatMap((key) =>
      key === 'to' || key === 'cc' || key === 'bcc' || key === 'attendees'
        ? (this.#addressField(key) ?? [])
        : this.#textField(key),
    );
  }
}

const VERBS: Readonly<Record<string, ConnectorActionVerb>> = {
  GMAIL_SEND_EMAIL: 'send-email',
  GMAIL_CREATE_EMAIL_DRAFT: 'draft-email',
  GMAIL_REPLY_TO_THREAD: 'reply-email',
  GOOGLECALENDAR_CREATE_EVENT: 'create-event',
  GOOGLECALENDAR_UPDATE_EVENT: 'update-event',
  GOOGLECALENDAR_DELETE_EVENT: 'delete-event',
};

const GOOGLE_ACTIONS: Readonly<
  Record<string, { slug: string; app: string; parameters: readonly string[] }>
> = {
  google_gmail_send: {
    slug: 'GMAIL_SEND_EMAIL',
    app: 'Gmail',
    parameters: ['to', 'subject', 'body'],
  },
  google_gmail_draft: {
    slug: 'GMAIL_CREATE_EMAIL_DRAFT',
    app: 'Gmail',
    parameters: ['to', 'subject', 'body'],
  },
  google_calendar_create_event: {
    slug: 'GOOGLECALENDAR_CREATE_EVENT',
    app: 'Google Calendar',
    parameters: ['summary', 'start', 'end'],
  },
};

function textKeys(slug: string): TextKeys | undefined {
  return Object.hasOwn(SLUG_KEYS, slug) ? SLUG_KEYS[slug] : undefined;
}

function actionName(slug: string, service: string): string {
  const rest = slug.slice(service.length + 1);
  if (!/^[A-Z0-9_]+$/u.test(rest)) return line(rest === '' ? slug : rest, NAME_LENGTH).value;
  const words = rest.toLowerCase().split('_').filter(Boolean).join(' ');
  return line(words.charAt(0).toUpperCase() + words.slice(1), NAME_LENGTH).value;
}

export function connectorAppLabel(app: string): string {
  return line(app, NAME_LENGTH).value;
}

export function composioActionLabel(
  slug: string,
  service: string,
): { action: string; verb?: ConnectorActionVerb } {
  const verb = Object.hasOwn(VERBS, slug) ? VERBS[slug] : undefined;
  return { action: actionName(slug, service), ...(verb === undefined ? {} : { verb }) };
}

export function googleActionLabel(
  toolName: string,
): { app: string; action: string; verb?: ConnectorActionVerb } | undefined {
  const known = Object.hasOwn(GOOGLE_ACTIONS, toolName) ? GOOGLE_ACTIONS[toolName] : undefined;
  return known === undefined
    ? undefined
    : { app: known.app, ...composioActionLabel(known.slug, googleService(known.slug)) };
}

function googleService(slug: string): string {
  return slug.slice(0, slug.indexOf('_')).toLowerCase();
}

function action(
  slug: string,
  service: string,
  app: string,
  fields: Fields,
  incomplete = false,
): ConnectorAction {
  return {
    service,
    app: connectorAppLabel(app),
    ...composioActionLabel(slug, service),
    fields: fields.list(),
    ...fields.others.list(),
    ...(textKeys(slug) === undefined ? {} : { known: true }),
    ...(incomplete ? { incomplete: true } : {}),
  };
}

export function googleActionSummary(
  toolName: string,
  args: unknown,
  account?: string,
): ConnectorActionSummary | undefined {
  const known = Object.hasOwn(GOOGLE_ACTIONS, toolName) ? GOOGLE_ACTIONS[toolName] : undefined;
  const input = record(args);
  if (known === undefined || input === undefined) return undefined;
  const fields = new Fields();
  if (account !== undefined) fields.text('account', account, 'account');
  fields.collect(
    Object.fromEntries(Object.entries(input).filter(([name]) => known.parameters.includes(name))),
    textKeys(known.slug),
  );
  const service = googleService(known.slug);
  return { actions: [action(known.slug, service, known.app, fields)], omitted: 0 };
}

const BATCH_SETTINGS: ReadonlySet<string> = new Set([
  'thought',
  'memory',
  'session_id',
  'session',
  'sync_response_to_workbench',
  'current_step',
  'current_step_metric',
  'next_step',
]);

export interface ComposioActionContext {
  services: readonly string[];
  appName(service: string): string;
  accounts: readonly ComposioAccount[];
}

function writesFirst(
  calls: NonNullable<ReturnType<typeof composioBatchCalls>>,
  services: readonly string[],
) {
  return calls
    .map(({ slug, input }, index) => {
      const service = serviceFor(slug, services) ?? slug.split('_', 1)[0]!.toLowerCase();
      return { slug, index, service, read: composioRead(slug, input) };
    })
    .toSorted((left, right) => Number(left.read) - Number(right.read));
}

export function composioActionSummary(
  args: unknown,
  context: ComposioActionContext,
): ConnectorActionSummary | undefined {
  const calls = composioBatchCalls(args);
  const { tools, ...beside } = record(args) ?? {};
  if (calls === undefined || !Array.isArray(tools)) return undefined;
  const others = new Others();
  const metadata: string[] = [];
  for (const [name, value] of Object.entries(beside))
    if (BATCH_SETTINGS.has(name)) metadata.push(name);
    else others.all(value, name);
  const rest = others.list();
  return {
    actions: writesFirst(calls, context.services)
      .slice(0, ACTION_LIMIT)
      .map(({ slug, index, service }) => {
        const entry = record(tools[index]) ?? {};
        const input = record(entry['arguments']);
        const incomplete = Object.hasOwn(entry, 'arguments') && input === undefined;
        const { tool_slug: _slug, arguments: raw, ...beside } = entry;
        const fields = new Fields();
        const account = composioEntryAccount(
          { batch: args, entry, input: raw },
          service,
          context.accounts,
        );
        if (account !== undefined) fields.text('account', account.label, 'account');
        if (incomplete) fields.others.all(raw, 'arguments');
        if (Object.keys(beside).length > 0) fields.others.all(beside, 'tools[]');
        if (input !== undefined) fields.collect(input, textKeys(slug));
        return {
          ...action(slug, service, context.appName(service), fields, incomplete),
          ...(account === undefined ? { accountUnclear: true } : {}),
        };
      }),
    omitted: Math.max(0, calls.length - ACTION_LIMIT),
    ...(rest.other === 0 ? {} : rest),
    ...(metadata.length === 0 ? {} : { metadata }),
  };
}
