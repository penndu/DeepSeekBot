import { isConnectorScene, type ConnectorScene } from './connector-scene';

export const INVISIBLE_CHARACTER =
  '[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Co}\\p{Zl}\\p{Zp}\\u034f\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u2065\\u2800\\u3164\\uffa0\\ufe00-\\ufe0f\\ufff0-\\ufff8\\u{e0000}-\\u{e0fff}]';

export const CONNECTOR_ACTION_FIELDS = [
  'account',
  'to',
  'cc',
  'bcc',
  'subject',
  'title',
  'start',
  'end',
  'duration',
  'timezone',
  'attendees',
  'body',
  'text',
  'range',
  'values',
] as const;
export type ConnectorActionFieldKey = (typeof CONNECTOR_ACTION_FIELDS)[number];

export const CONNECTOR_ACTION_VERBS = [
  'send-email',
  'draft-email',
  'reply-email',
  'create-event',
  'update-event',
  'delete-event',
] as const;
export type ConnectorActionVerb = (typeof CONNECTOR_ACTION_VERBS)[number];

export interface ConnectorActionField {
  key: ConnectorActionFieldKey;
  values: string[];
  omitted?: number;
  truncated?: true;
  marked?: number[];
  hidden?: true;
  labels?: string[];
}

export interface ConnectorOthers {
  otherKeys?: string[];
  otherMore?: number;
}

export const CONNECTOR_MAIL_EXTRAS = [
  'styles',
  'scripts',
  'templates',
  'titles',
  'comments',
  'embedded',
  'images',
  'labels',
  'links',
] as const;
export type ConnectorMailExtra = (typeof CONNECTOR_MAIL_EXTRAS)[number];

export interface ConnectorMailPart {
  text: string;
  link?: string;
  image?: true;
  control?: true;
  marked?: true;
}

export interface ConnectorMailBody {
  parts: ConnectorMailPart[];
  label?: string;
  html?: true;
  source?: 'format' | 'limits';
  also?: { kind: ConnectorMailExtra; count: number }[];
  cut?: true;
  altered?: true;
  blank?: true;
}

export interface ConnectorMailList {
  values: string[];
  omitted?: number;
  truncated?: true;
  marked?: number[];
  labels?: string[];
  unnamed?: number;
}

export interface ConnectorMail extends ConnectorOthers {
  other: number;
  identity?: string;
  from?: ConnectorMailList;
  attachments?: ConnectorMailList;
  reply?: true;
  bodies: ConnectorMailBody[];
}

export interface ConnectorAction extends ConnectorOthers {
  service: string;
  app: string;
  action: string;
  verb?: ConnectorActionVerb;
  fields: ConnectorActionField[];
  other: number;
  incomplete?: true;
  accountUnclear?: true;
  known?: true;
  mail?: ConnectorMail;
  scene?: ConnectorScene;
}

export interface ConnectorActionSummary extends ConnectorOthers {
  actions: ConnectorAction[];
  omitted: number;
  other?: number;
  metadata?: string[];
  unavailable?: true;
}

export const UNAVAILABLE_CONNECTOR_ACTION: ConnectorActionSummary = {
  actions: [],
  omitted: 0,
  unavailable: true,
};

export function connectorActionApps(summary: ConnectorActionSummary): string[] {
  return [...new Set(summary.actions.map(({ app }) => app))];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const names = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.length > 0 && value.every((name) => typeof name === 'string')
    ? value
    : undefined;

function parseOthers(row: Record<string, unknown>): ConnectorOthers {
  const otherKeys = names(row['otherKeys']);
  const otherMore = row['otherMore'];
  return {
    ...(otherKeys === undefined ? {} : { otherKeys }),
    ...(count(otherMore) ? { otherMore } : {}),
  };
}

const MAIL_KEYS: ReadonlySet<string> = new Set([
  'other',
  'otherKeys',
  'otherMore',
  'identity',
  'from',
  'attachments',
  'reply',
  'bodies',
]);
const MAIL_LIST_KEYS: ReadonlySet<string> = new Set([
  'values',
  'omitted',
  'truncated',
  'marked',
  'labels',
  'unnamed',
]);
const MAIL_BODY_KEYS: ReadonlySet<string> = new Set([
  'parts',
  'label',
  'html',
  'source',
  'also',
  'cut',
  'altered',
  'blank',
]);
const EXTRA_KEYS: ReadonlySet<string> = new Set(['kind', 'count']);
const MAIL_PART_KEYS: ReadonlySet<string> = new Set(['text', 'link', 'image', 'control', 'marked']);

function only(value: unknown, keys: ReadonlySet<string>): Record<string, unknown> | undefined {
  const row = record(value);
  return row !== undefined && Object.keys(row).every((key) => keys.has(key)) ? row : undefined;
}

const flag = (value: unknown): boolean => value === undefined || value === true;
const optional = (value: unknown): boolean => value === undefined || typeof value === 'string';
const total = (value: unknown): boolean => value === undefined || count(value);
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

function isMailList(value: unknown): value is ConnectorMailList {
  const row = only(value, MAIL_LIST_KEYS);
  const values = row?.['values'];
  if (row === undefined || !strings(values)) return false;
  const labels = row['labels'];
  const marked = row['marked'];
  return (
    total(row['omitted']) &&
    total(row['unnamed']) &&
    flag(row['truncated']) &&
    (labels === undefined || (strings(labels) && labels.length === values.length)) &&
    (marked === undefined ||
      (Array.isArray(marked) && marked.every((mark) => count(mark) && mark < values.length)))
  );
}

function isMailPart(value: unknown): value is ConnectorMailPart {
  const row = only(value, MAIL_PART_KEYS);
  return (
    row !== undefined &&
    typeof row['text'] === 'string' &&
    optional(row['link']) &&
    flag(row['image']) &&
    flag(row['control']) &&
    flag(row['marked'])
  );
}

function isExtra(value: unknown): boolean {
  const row = only(value, EXTRA_KEYS);
  return (
    row !== undefined &&
    CONNECTOR_MAIL_EXTRAS.some((kind) => kind === row['kind']) &&
    count(row['count'])
  );
}

function isMailBody(value: unknown): value is ConnectorMailBody {
  const row = only(value, MAIL_BODY_KEYS);
  const parts = row?.['parts'];
  const also = row?.['also'];
  return (
    row !== undefined &&
    Array.isArray(parts) &&
    parts.every(isMailPart) &&
    optional(row['label']) &&
    flag(row['html']) &&
    flag(row['cut']) &&
    flag(row['altered']) &&
    flag(row['blank']) &&
    [undefined, 'format', 'limits'].some((source) => source === row['source']) &&
    (also === undefined || (Array.isArray(also) && also.every(isExtra)))
  );
}

function isMail(value: unknown): value is ConnectorMail {
  const row = only(value, MAIL_KEYS);
  const bodies = row?.['bodies'];
  const otherKeys = row?.['otherKeys'];
  return (
    row !== undefined &&
    count(row['other']) &&
    total(row['otherMore']) &&
    (otherKeys === undefined || strings(otherKeys)) &&
    optional(row['identity']) &&
    flag(row['reply']) &&
    (row['from'] === undefined || isMailList(row['from'])) &&
    (row['attachments'] === undefined || isMailList(row['attachments'])) &&
    Array.isArray(bodies) &&
    bodies.every(isMailBody)
  );
}

function parseField(value: unknown): ConnectorActionField | undefined {
  const row = record(value);
  const key = CONNECTOR_ACTION_FIELDS.find((name) => name === row?.['key']);
  const values = row?.['values'];
  if (row === undefined || key === undefined || !Array.isArray(values)) return undefined;
  if (!values.every((entry): entry is string => typeof entry === 'string')) return undefined;
  const omitted = row['omitted'];
  if (omitted !== undefined && !count(omitted)) return undefined;
  const labels = names(row['labels']);
  const marks = row['marked'];
  const marked = Array.isArray(marks)
    ? marks.filter((mark): mark is number => count(mark) && mark < values.length)
    : [];
  return {
    key,
    values,
    ...(omitted === undefined ? {} : { omitted }),
    ...(row['truncated'] === true ? { truncated: true } : {}),
    ...(marked.length === 0 ? {} : { marked }),
    ...(row['hidden'] === true ? { hidden: true } : {}),
    ...(labels?.length === values.length ? { labels } : {}),
  };
}

function parseAction(value: unknown): ConnectorAction | undefined {
  const row = record(value);
  if (
    row === undefined ||
    typeof row['service'] !== 'string' ||
    typeof row['app'] !== 'string' ||
    typeof row['action'] !== 'string' ||
    !Array.isArray(row['fields']) ||
    !count(row['other'])
  )
    return undefined;
  const verb = CONNECTOR_ACTION_VERBS.find((name) => name === row['verb']);
  const fields: ConnectorActionField[] = [];
  const mail = row['mail'];
  const scene = row['scene'];
  let unread = 0;
  for (const entry of row['fields']) {
    const field = parseField(entry);
    if (field === undefined) unread++;
    else fields.push(field);
  }
  return {
    service: row['service'],
    app: row['app'],
    action: row['action'],
    ...(verb === undefined ? {} : { verb }),
    fields,
    other: row['other'] + unread,
    ...parseOthers(row),
    ...(row['incomplete'] === true ? { incomplete: true } : {}),
    ...(row['known'] === true ? { known: true } : {}),
    ...(row['accountUnclear'] === true ? { accountUnclear: true } : {}),
    ...(unread === 0 && isMail(mail) ? { mail } : {}),
    ...(unread === 0 && isConnectorScene(scene, { isList: isMailList, isBody: isMailBody })
      ? { scene }
      : {}),
  };
}

function parseSummary(value: unknown): ConnectorActionSummary | undefined {
  const row = record(value);
  if (!Array.isArray(row?.['actions']) || !count(row['omitted'])) return undefined;
  const actions = row['actions'].flatMap((entry) => parseAction(entry) ?? []);
  if (actions.length === 0 || actions.length !== row['actions'].length) return undefined;
  const other = row['other'];
  if (other !== undefined && !count(other)) return undefined;
  const metadata = names(row['metadata']);
  return {
    actions,
    omitted: row['omitted'],
    ...(other === undefined ? {} : { other }),
    ...parseOthers(row),
    ...(metadata === undefined ? {} : { metadata }),
  };
}

export function parseConnectorActionSummary(value: unknown): ConnectorActionSummary | undefined {
  return value === undefined ? undefined : (parseSummary(value) ?? UNAVAILABLE_CONNECTOR_ACTION);
}
