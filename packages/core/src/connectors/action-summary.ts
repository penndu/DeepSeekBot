import {
  CONNECTOR_ACTION_FIELDS,
  type ConnectorAction,
  type ConnectorActionField,
  type ConnectorActionFieldKey,
  type ConnectorActionSummary,
  type ConnectorActionVerb,
  type ConnectorMail,
} from '@botharness/host-protocol/connector-action';
import type { ConnectorScene } from '@botharness/host-protocol/connector-scene';

import {
  addresses,
  line,
  NAME_LENGTH,
  opening,
  unusualAddress,
  VISIBLE,
  type Shown,
} from './action-text.js';
import { MailBudget } from './mail-body.js';
import { MAIL_SLUGS, MailFields, type ActionExtra, type MailClaim } from './mail-fields.js';
import { sceneFields } from './scene-fields.js';
import { ActionOthers as Others, keyName } from './action-others.js';
import { record, normalized } from './action-args.js';
import { composioRead } from './composio-reads.js';
import {
  composioBatchCalls,
  composioEntryAccount,
  serviceFor,
  type ComposioAccount,
} from './policy.js';

const ACTION_LIMIT = 50;
const VALUE_LIMIT = 100;

type AddressKey = 'to' | 'cc' | 'bcc' | 'attendees';
type TextKey =
  | 'subject'
  | 'title'
  | 'body'
  | 'text'
  | 'range'
  | 'values'
  | 'start'
  | 'end'
  | 'timezone'
  | 'hours'
  | 'minutes';
type TextKeys = Partial<Record<TextKey, readonly string[]>>;
const READ_KEYS = [
  'subject',
  'title',
  'body',
  'text',
  'range',
  'start',
  'end',
  'timezone',
] as const;
const ROWS_SHOWN = 20;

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
const SHEET_KEYS: TextKeys = { range: ['range', 'first_cell_location'], values: ['values'] };
const SLUG_KEYS: Readonly<Record<string, TextKeys>> = {
  GMAIL_SEND_EMAIL: MAIL_KEYS,
  GMAIL_CREATE_EMAIL_DRAFT: MAIL_KEYS,
  GMAIL_REPLY_TO_THREAD: { subject: ['subject'], body: ['message_body'] },
  GOOGLECALENDAR_CREATE_EVENT: { ...EVENT_KEYS, title: ['summary'] },
  GOOGLECALENDAR_UPDATE_EVENT: { ...EVENT_KEYS, title: ['summary'] },
  GOOGLEDOCS_CREATE_DOCUMENT: { title: ['title'], text: ['text'] },
  GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN: { title: ['title'], text: ['markdown_text'] },
  GOOGLESHEETS_BATCH_UPDATE: SHEET_KEYS,
  GOOGLESHEETS_VALUES_UPDATE: SHEET_KEYS,
  GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND: SHEET_KEYS,
};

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

class Fields {
  readonly #text = new Map<ConnectorActionFieldKey, ConnectorActionField & { sources: string[] }>();
  readonly #people = new Map<AddressKey, (Shown & { rank: number; source: string })[]>();
  readonly #zones = new Set<string>();
  #hours: number | undefined;
  #minutes: number | undefined;
  readonly others = new Others();
  readonly #extra: ActionExtra | undefined;

  constructor(extra?: ActionExtra) {
    this.#extra = extra;
  }

  other(value: unknown, path: string): void {
    this.others.all(value, path);
    this.#extra?.others.all(value, path);
  }

  #other(path: string): void {
    this.others.add(path);
    this.#extra?.others.add(path);
  }

  extra(): { mail?: ConnectorMail; scene?: ConnectorScene } {
    return this.#extra?.list() ?? {};
  }

  collect(input: Record<string, unknown>, keys: TextKeys | undefined): void {
    this.#extra?.input?.(input);
    if (keys === undefined) {
      if (Object.keys(input).length > 0) {
        this.others.all(input, '');
        this.#extra?.whole(input);
      }
      return;
    }
    const reads = new Map<string, TextKey>();
    for (const key of READ_KEYS) this.#claim(reads, key, input, keys[key]);
    for (const key of ['hours', 'minutes', 'values'] as const)
      this.#claim(reads, key, input, keys[key]);
    for (const [name, value] of Object.entries(input)) {
      const key = reads.get(name);
      if (key === undefined || !this.#read(key, name, value))
        this.#walk(name, value, undefined, rootRank(name), name, this.#extra?.claim(name, value));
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
    if (key === 'values') return this.#rows(path, value);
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

  #rows(path: string, value: unknown): boolean {
    if (!Array.isArray(value) || value.length === 0) return false;
    const rows = value.map((row: unknown) => (Array.isArray(row) ? row : [row]));
    const cell = (part: unknown) =>
      part === null || ['string', 'number', 'boolean'].includes(typeof part);
    if (!rows.every((row) => row.every(cell))) return false;
    for (const row of rows.slice(0, ROWS_SHOWN))
      this.text('values', row.map((part) => (part === null ? '' : String(part))).join(' | '), path);
    const field = this.#text.get('values');
    if (rows.length > ROWS_SHOWN && field !== undefined)
      field.omitted = (field.omitted ?? 0) + rows.length - ROWS_SHOWN;
    return true;
  }

  #walk(
    name: string,
    value: unknown,
    context: AddressKey | undefined,
    rank: number,
    path: string,
    claim?: MailClaim,
  ): void {
    const own = addressKey(name);
    const key = own ?? context;
    const parts = Array.isArray(value) ? value : record(value);
    if (parts !== undefined) {
      if (Object.keys(parts).length === 0) this.#other(path);
      else if (Array.isArray(parts))
        for (const part of parts) this.#walk(name, part, context, rank, `${path}[]`, claim);
      else
        for (const [inner, part] of Object.entries(parts))
          this.#walk(
            inner,
            part,
            key,
            (addressKey(inner) ?? key) === key ? rank : NESTED_RANK,
            `${path}.${inner}`,
            claim?.inside(inner),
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
      if (claim?.take(value, path) !== true) this.#extra?.others.all(value, path);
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
      this.#other(path);
      return;
    }
    if (key === 'body') this.#extra?.body(raw, path);
    const shown = key === 'body' || key === 'text' ? opening(raw) : line(raw);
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
    ...fields.extra(),
  };
}

function fieldsFor(
  slug: string,
  service: string,
  budget: MailBudget,
  account?: { identity?: string },
): Fields {
  if (!budget.open) return new Fields();
  return new Fields(
    MAIL_SLUGS.has(slug)
      ? new MailFields(slug, budget, account?.identity)
      : sceneFields(slug, service, budget, account?.identity),
  );
}

export function googleActionSummary(
  toolName: string,
  args: unknown,
  account?: { label: string; identity?: string },
): ConnectorActionSummary | undefined {
  const known = Object.hasOwn(GOOGLE_ACTIONS, toolName) ? GOOGLE_ACTIONS[toolName] : undefined;
  const input = record(args);
  if (known === undefined || input === undefined) return undefined;
  const service = googleService(known.slug);
  const fields = fieldsFor(known.slug, service, new MailBudget(), account);
  if (account !== undefined) fields.text('account', account.label, 'account');
  fields.collect(
    Object.fromEntries(Object.entries(input).filter(([name]) => known.parameters.includes(name))),
    textKeys(known.slug),
  );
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
  accounts: readonly (ComposioAccount & { identity?: string })[];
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
  const budget = new MailBudget();
  return {
    actions: writesFirst(calls, context.services)
      .slice(0, ACTION_LIMIT)
      .map(({ slug, index, service }) => {
        const entry = record(tools[index]) ?? {};
        const input = record(entry['arguments']);
        const incomplete = Object.hasOwn(entry, 'arguments') && input === undefined;
        const { tool_slug: _slug, arguments: raw, ...beside } = entry;
        const account = composioEntryAccount(
          { batch: args, entry, input: raw },
          service,
          context.accounts,
        );
        const fields = fieldsFor(slug, service, budget, account);
        if (account !== undefined) fields.text('account', account.label, 'account');
        if (incomplete) fields.other(raw, 'arguments');
        if (Object.keys(beside).length > 0) fields.other(beside, 'tools[]');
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
