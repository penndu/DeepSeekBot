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
