import {
  connectorActionApps,
  INVISIBLE_CHARACTER,
  type ConnectorAction,
  type ConnectorActionFieldKey,
  type ConnectorActionSummary,
  type ConnectorMail,
  type ConnectorMailList,
  type ConnectorOthers,
} from '@botharness/host-protocol/connector-action';
import type { ConnectorScene } from '@botharness/host-protocol/connector-scene';

export type ConnectorActionRowKey = Exclude<ConnectorActionFieldKey, 'start' | 'end'> | 'time';

export interface ConnectorActionRow {
  key: ConnectorActionRowKey;
  values: string[];
  omitted: number;
  marked: number[];
  hidden: boolean;
  labels?: string[];
}

const EXACT_TIME =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-](\d{2}):(\d{2}))$/u;

export function realTime(value: string): boolean {
  const parts = EXACT_TIME.exec(value);
  if (parts === null) return false;
  const [year, month, day, hour, minute, second, zoneHour, zoneMinute] = parts
    .slice(1)
    .map((part) => Number(part ?? 0));
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month! - 1 &&
    date.getUTCDate() === day &&
    hour! < 24 &&
    minute! < 60 &&
    second! < 60 &&
    zoneHour! < 24 &&
    zoneMinute! < 60 &&
    Number.isFinite(Date.parse(value))
  );
}

export function formatTime(value: string, locale: string | undefined): string {
  if (!realTime(value)) return value;
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function timeValues(
  start: readonly string[],
  end: readonly string[],
  locale: string | undefined,
): string[] {
  if (start.length > 1 || end.length > 1) return [...start, ...end.map((value) => `– ${value}`)];
  if (start.length + end.length === 0) return [];
  const span = (values: (value: string) => string) =>
    start.length === 0
      ? `– ${end.map(values).join('')}`
      : [...start, ...end].map(values).join(' – ');
  const raw = span((value) => value);
  const formatted = span((value) => formatTime(value, locale));
  return formatted === raw ? [raw] : [formatted, raw];
}

const DURATION = /^(?:(\d+) h)?(?: ?(\d+) min)?$/u;

export function durationText(value: string, locale: string | undefined): string {
  const parts = DURATION.exec(value);
  if (parts === null || value === '' || locale?.toLowerCase().startsWith('zh') !== true)
    return value;
  const [, hours, minutes] = parts;
  return [
    ...(hours === undefined ? [] : [`${hours} 小时`]),
    ...(minutes === undefined ? [] : [`${minutes} 分钟`]),
  ].join(' ');
}

export function connectorActionRows(
  action: ConnectorAction,
  locale: string | undefined,
): ConnectorActionRow[] {
  const given = (key: 'start' | 'end') => action.fields.find((field) => field.key === key);
  const start = given('start');
  const end = given('end');
  const labelled = start?.labels !== undefined || end?.labels !== undefined;
  const time = labelled
    ? [...(start?.values ?? []), ...(end?.values ?? [])]
    : timeValues(start?.values ?? [], end?.values ?? [], locale);
  const timeLabels = labelled
    ? [start, end].flatMap((field) =>
        field === undefined ? [] : (field.labels ?? field.values.map(() => field.key)),
      )
    : undefined;
  let placed = false;
  return action.fields.flatMap(
    ({ key, values, omitted, marked, hidden, labels }): ConnectorActionRow[] => {
      if (key !== 'start' && key !== 'end')
        return [
          {
            key,
            values:
              key === 'duration' ? values.map((value) => durationText(value, locale)) : values,
            omitted: omitted ?? 0,
            marked: marked ?? [],
            hidden: hidden === true,
            ...(labels === undefined ? {} : { labels }),
          },
        ];
      if (placed) return [];
      placed = true;
      const unseen = start?.hidden === true || end?.hidden === true;
      return time.length === 0 && !unseen
        ? []
        : [
            {
              key: 'time',
              values: time,
              omitted: 0,
              marked: [],
              hidden: unseen,
              ...(timeLabels === undefined ? {} : { labels: timeLabels }),
            },
          ];
    },
  );
}

export interface ConnectorMailRow extends Omit<ConnectorActionRow, 'key'> {
  key: ConnectorActionRowKey | 'from' | 'attachments';
  unnamed: number;
}

export interface ConnectorMailView {
  mail: ConnectorMail;
  subject?: ConnectorActionRow;
  account?: { label: string; identity?: string };
  rows: ConnectorMailRow[];
  attachments?: ConnectorMailRow;
  addressed: boolean;
}

function mailRow(key: 'from' | 'attachments', list: ConnectorMailList): ConnectorMailRow {
  return {
    key,
    values: list.values,
    omitted: list.omitted ?? 0,
    marked: list.marked ?? [],
    hidden: false,
    unnamed: list.unnamed ?? 0,
    ...(list.labels === undefined ? {} : { labels: list.labels }),
  };
}

export function connectorMailView(
  action: ConnectorAction,
  locale: string | undefined,
): ConnectorMailView | undefined {
  const { mail } = action;
  if (mail === undefined || action.incomplete === true) return undefined;
  const rows = connectorActionRows(action, locale);
  const subject = rows.find(({ key }) => key === 'subject');
  const label = rows.find(({ key }) => key === 'account')?.values.join(', ');
  return {
    mail,
    ...(subject === undefined ? {} : { subject }),
    ...(label === undefined
      ? {}
      : {
          account: {
            label,
            ...(mail.identity === undefined || mail.identity === label
              ? {}
              : { identity: mail.identity }),
          },
        }),
    rows: [
      ...(mail.from === undefined ? [] : [mailRow('from', mail.from)]),
      ...rows
        .filter(({ key }) => key !== 'subject' && key !== 'account' && key !== 'body')
        .map((row) => ({ ...row, unnamed: 0 })),
    ],
    ...(mail.attachments === undefined
      ? {}
      : { attachments: mailRow('attachments', mail.attachments) }),
    addressed: rows.some(({ key }) => key === 'to' || key === 'cc' || key === 'bcc'),
  };
}

export function connectorSceneUsed(
  action: Pick<ConnectorAction, 'scene' | 'mail' | 'incomplete' | 'verb'>,
): ConnectorScene | undefined {
  const { scene, mail, incomplete, verb } = action;
  if (scene === undefined || mail !== undefined || incomplete === true) return undefined;
  return scene.kind === 'chat' ||
    verb === 'create-event' ||
    verb === 'update-event' ||
    verb === 'delete-event'
    ? scene
    : undefined;
}

export function connectorActionCount(summary: ConnectorActionSummary): number {
  return summary.actions.length + summary.omitted;
}

export function connectorActionOther(summary: ConnectorActionSummary): number {
  return summary.actions.reduce(
    (total, action) => total + ((action.mail ?? connectorSceneUsed(action))?.other ?? action.other),
    summary.other ?? 0,
  );
}

export function connectorActionOthers(
  given: ConnectorOthers & { other?: number } & Pick<
      ConnectorAction,
      'mail' | 'scene' | 'incomplete' | 'verb'
    >,
): {
  names: string[];
  more: number;
} {
  const source = given.mail ?? connectorSceneUsed(given) ?? given;
  const names = source.otherKeys ?? [];
  return { names, more: names.length === 0 ? (source.other ?? 0) : (source.otherMore ?? 0) };
}

export function connectorActionShortened(summary: ConnectorActionSummary): boolean {
  return summary.actions.some(
    ({ fields, mail, scene }) =>
      fields.some(
        ({ key, truncated }) => truncated === true && (mail === undefined || key !== 'body'),
      ) ||
      mail?.from?.truncated === true ||
      mail?.attachments?.truncated === true ||
      mail?.bodies.some(({ altered }) => altered === true) === true ||
      scene?.facts.some(({ truncated }) => truncated === true) === true ||
      scene?.bodies.some(({ altered }) => altered === true) === true,
  );
}

export function connectorActionUnread(summary: ConnectorActionSummary): boolean {
  return (
    summary.unavailable === true || summary.actions.some(({ incomplete }) => incomplete === true)
  );
}

export function connectorActionIncomplete(summary: ConnectorActionSummary): boolean {
  return (
    summary.unavailable === true ||
    summary.omitted > 0 ||
    connectorActionUnread(summary) ||
    summary.actions.some(({ accountUnclear }) => accountUnclear === true) ||
    connectorActionOther(summary) > 0 ||
    summary.metadata !== undefined ||
    connectorActionShortened(summary) ||
    summary.actions.some(({ fields }) =>
      fields.some(({ omitted, hidden }) => (omitted ?? 0) > 0 || hidden === true),
    ) ||
    summary.actions.some(({ mail, scene }) => mail !== undefined || scene !== undefined)
  );
}

const PREVIEW_APPS: ReadonlyMap<string, string> = new Map([
  ['google_gmail_send', 'Gmail'],
  ['google_gmail_draft', 'Gmail'],
  ['google_calendar_create_event', 'Google Calendar'],
  ['connector_request', ''],
  ['mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', ''],
]);

export function connectorPreviewSubject(toolName: string): string | undefined {
  return PREVIEW_APPS.get(toolName);
}

export function connectorWriteApps(request: {
  toolName: string;
  connectorAction?: ConnectorActionSummary;
}): string[] | undefined {
  if (request.connectorAction !== undefined) return connectorActionApps(request.connectorAction);
  if (request.toolName === 'connector_request') return undefined;
  const app = connectorPreviewSubject(request.toolName);
  return app === undefined ? undefined : app === '' ? [] : [app];
}

const HIDDEN = new RegExp(`(?!\\n)${INVISIBLE_CHARACTER}`, 'gu');

const FLOOD = /(\p{M}{4})(\p{M}+)/gu;

function escaped(character: string): string {
  const code = character.codePointAt(0) ?? 0;
  const hex = code.toString(16);
  return code > 0xffff ? `\\u{${hex}}` : `\\u${hex.padStart(4, '0')}`;
}

export function visibleInput(input: string): string {
  return input
    .replace(HIDDEN, escaped)
    .replace(FLOOD, (_run, kept: string, rest: string) => kept + [...rest].map(escaped).join(''));
}
