import {
  INVISIBLE_CHARACTER,
  type ConnectorAction,
  type ConnectorActionFieldKey,
  type ConnectorActionSummary,
} from '@botharness/host-protocol/connector-action';

export type ConnectorActionRowKey = Exclude<ConnectorActionFieldKey, 'start' | 'end'> | 'time';

export interface ConnectorActionRow {
  key: ConnectorActionRowKey;
  values: string[];
  omitted: number;
  marked: number[];
}

const EXACT_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/u;

function formatTime(value: string, locale: string | undefined): string {
  if (!EXACT_TIME.test(value) || !Number.isFinite(Date.parse(value))) return value;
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

export function connectorActionRows(
  action: ConnectorAction,
  locale: string | undefined,
): ConnectorActionRow[] {
  const times = (key: 'start' | 'end') =>
    (action.fields.find((field) => field.key === key)?.values ?? []).map((value) =>
      formatTime(value, locale),
    );
  const start = times('start');
  const end = times('end');
  const time =
    start.length <= 1 && end.length <= 1
      ? [[...start, ...end].join(' – ')].filter((value) => value !== '')
      : [...start, ...end.map((value) => `– ${value}`)];
  let placed = false;
  return action.fields.flatMap(({ key, values, omitted, marked }): ConnectorActionRow[] => {
    if (key !== 'start' && key !== 'end')
      return [{ key, values, omitted: omitted ?? 0, marked: marked ?? [] }];
    if (placed) return [];
    placed = true;
    return time.length === 0 ? [] : [{ key: 'time', values: time, omitted: 0, marked: [] }];
  });
}

export function connectorActionCount(summary: ConnectorActionSummary): number {
  return summary.actions.length + summary.omitted;
}

export function connectorActionOther(summary: ConnectorActionSummary): number {
  return summary.actions.reduce((total, { other }) => total + other, summary.other ?? 0);
}

export function connectorActionShortened(summary: ConnectorActionSummary): boolean {
  return summary.actions.some(({ fields }) => fields.some(({ truncated }) => truncated === true));
}

export function connectorActionUnread(summary: ConnectorActionSummary): boolean {
  return summary.actions.some(({ incomplete }) => incomplete === true);
}

export function connectorActionIncomplete(summary: ConnectorActionSummary): boolean {
  return (
    summary.omitted > 0 ||
    connectorActionUnread(summary) ||
    connectorActionOther(summary) > 0 ||
    connectorActionShortened(summary) ||
    summary.actions.some(({ fields }) => fields.some(({ omitted }) => (omitted ?? 0) > 0))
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

const HIDDEN = new RegExp(`(?!\\n)${INVISIBLE_CHARACTER}`, 'gu');

export function visibleInput(input: string): string {
  return input.replace(HIDDEN, (character) => {
    const code = character.codePointAt(0) ?? 0;
    const hex = code.toString(16);
    return code > 0xffff ? `\\u{${hex}}` : `\\u${hex.padStart(4, '0')}`;
  });
}
