import { Icon } from './ds/icon.js';
import { Button } from './ds/button.js';
import { SegmentedControl } from './ds/segmented.js';
import { useCallback, useId, useRef, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { clientLog, DIAGNOSTIC_LOGS_ENDPOINT, logClient } from './diagnostic-log.js';
import { saveDiagnosticFile } from './bug-report.js';
import { EmptyState } from './ds/empty-state.js';
import { PanelDialog } from './ds/panel-dialog.js';
import { border, color, radius, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import { font } from './ds/tobs.stylex.js';

export type DiagnosticLogFilter = 'all' | 'error' | 'perf' | 'action';

export interface DiagnosticLogRow {
  id: number;
  ts: number;
  source: string;
  category: string;
  level: string;
  code: string;
  session?: string;
  fields: Record<string, string | number | boolean | null>;
}

const OFFLINE_HOST_LOG_COMMAND = 'deepseekbot diagnostic-logs --offline';

const FILTERS = {
  all: 'diagnosticLogs.filter.all',
  error: 'diagnosticLogs.filter.error',
  perf: 'diagnosticLogs.filter.perf',
  action: 'diagnosticLogs.filter.action',
} as const;

const TAGS = {
  action: 'diagnosticLogs.tag.action',
  navigation: 'diagnosticLogs.tag.navigation',
  error: 'diagnosticLogs.tag.error',
  perf: 'diagnosticLogs.tag.perf',
  invariant: 'diagnosticLogs.tag.invariant',
  lifecycle: 'diagnosticLogs.tag.lifecycle',
  network: 'diagnosticLogs.tag.network',
} as const;

function tagKey(row: DiagnosticLogRow) {
  if (row.source !== 'client') return 'diagnosticLogs.tag.host' as const;
  return TAGS[row.category as keyof typeof TAGS] ?? ('diagnosticLogs.tag.lifecycle' as const);
}

const styles = stylex.create({
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x3,
  },
  meta: {
    color: color.muted,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '240px',
    maxHeight: 'min(56vh, 520px)',
    margin: 0,
    padding: 0,
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    listStyle: 'none',
    borderRadius: radius.md,
    backgroundColor: color.well,
  },
  row: {
    display: 'grid',
    gridTemplateColumns: '84px 64px minmax(0, 1fr)',
    columnGap: space.x3,
    alignItems: 'baseline',
    paddingBlock: space.x2,
    paddingInline: space.x4,
    borderBottomWidth: border.hairline,
    borderBottomStyle: 'solid',
    borderBottomColor: color.divider,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
  },
  time: {
    color: color.muted,
    fontFamily: font.familyMono,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  tag: {
    justifySelf: 'start',
    paddingInline: space.x2,
    borderRadius: radius.xs,
    backgroundColor: color.hover,
    color: color.muted,
    whiteSpace: 'nowrap',
  },
  tagWarn: { backgroundColor: color.warningSoft, color: color.warning },
  tagError: { backgroundColor: color.dangerSoft, color: color.danger },
  body: { minWidth: 0 },
  code: { color: color.fg, fontWeight: text.strong },
  fields: {
    display: 'block',
    color: color.muted,
    fontFamily: font.familyMono,
    overflowWrap: 'anywhere',
  },
  status: { color: color.muted, padding: space.x4 },
  error: { color: color.danger, padding: space.x4 },
});

function timeOf(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

export function formatDiagnosticFields(fields: DiagnosticLogRow['fields']): string {
  return Object.entries(fields)
    .map(([key, value]) => `${key}=${typeof value === 'string' ? value : String(value)}`)
    .join('  ');
}

export function diagnosticLogText(rows: readonly DiagnosticLogRow[]): string {
  return rows
    .map((row) =>
      [
        new Date(row.ts).toISOString(),
        row.level.toUpperCase(),
        `${row.source}.${row.category}`,
        row.code,
        formatDiagnosticFields(row.fields),
      ]
        .filter((part) => part !== '')
        .join('  '),
    )
    .join('\n');
}

export function localConnectionLogRows(filter: DiagnosticLogFilter = 'all'): DiagnosticLogRow[] {
  return (clientLog()?.recentConnectionEvents() ?? [])
    .filter(
      (entry) =>
        filter === 'all' || (filter === 'error' && ['warn', 'error'].includes(entry.level)),
    )
    .map((entry, index) => ({ ...entry, id: -(index + 1), source: 'client', fields: {} }));
}

function isFieldValue(value: unknown): boolean {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

function isDiagnosticLogRow(value: unknown): value is DiagnosticLogRow {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  const fields = row['fields'];
  return (
    typeof row['id'] === 'number' &&
    typeof row['ts'] === 'number' &&
    ['source', 'category', 'level', 'code'].every((key) => typeof row[key] === 'string') &&
    (row['session'] === undefined || typeof row['session'] === 'string') &&
    typeof fields === 'object' &&
    fields !== null &&
    !Array.isArray(fields) &&
    Object.values(fields).every(isFieldValue)
  );
}

export async function readDiagnosticLogRows(
  filter: DiagnosticLogFilter,
  signal: AbortSignal,
  limit = 500,
) {
  const response = await fetch(`${DIAGNOSTIC_LOGS_ENDPOINT}?filter=${filter}&limit=${limit}`, {
    credentials: 'same-origin',
    signal,
  });
  const value = (await response.json()) as {
    entries?: unknown;
    error?: { code?: string };
    completeness?: { primary?: string };
  };
  if (!response.ok) throw new Error(value.error?.code ?? 'operation-failed');
  if (!Array.isArray(value.entries) || !value.entries.every(isDiagnosticLogRow))
    throw new Error('operation-failed');
  return { entries: value.entries, hostAvailable: value.completeness?.primary !== 'unavailable' };
}

export function DiagnosticLogsDialog({
  onClose,
  onBack,
  connectionFallback = false,
  t,
}: {
  onClose(): void;
  onBack?: () => void;
  connectionFallback?: boolean;
  t: BotHarnessTranslate;
}): ReactElement {
  const id = useId();
  const [filter, setFilter] = useState<DiagnosticLogFilter>('all');
  const [rows, setRows] = useState<DiagnosticLogRow[]>();
  const [error, setError] = useState<string>();
  const [local, setLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const active = useRef<AbortController | undefined>(undefined);

  const load = useCallback(
    (next: DiagnosticLogFilter) => {
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      setError(undefined);
      setLocal(false);
      const useLocal = () => {
        setRows(localConnectionLogRows(next));
        setLocal(true);
      };
      const signal = connectionFallback
        ? AbortSignal.any([controller.signal, AbortSignal.timeout(4000)])
        : controller.signal;
      const flush = clientLog()?.flush();
      const ready = connectionFallback ? Promise.resolve() : Promise.resolve(flush);
      ready
        .then(() => readDiagnosticLogRows(next, signal))
        .then(
          ({ entries, hostAvailable }) => {
            if (controller.signal.aborted) return;
            if (connectionFallback && !hostAvailable) useLocal();
            else setRows(entries);
          },
          (failure: unknown) => {
            if (controller.signal.aborted) return;
            if (connectionFallback) useLocal();
            else setError(failure instanceof Error ? failure.message : 'operation-failed');
          },
        );
    },
    [connectionFallback],
  );

  const mount = useMountedResource<HTMLDivElement>(() => {
    load('all');
    return () => active.current?.abort();
  }, [load]);

  const choose = (next: DiagnosticLogFilter) => {
    setFilter(next);
    setRows(undefined);
    load(next);
  };

  const copy = async () => {
    if (rows === undefined) return;
    try {
      await navigator.clipboard.writeText(diagnosticLogText([...rows].reverse()));
      setNotice(t('diagnosticLogs.copied'));
    } catch {
      setNotice(t('diagnosticLogs.copyFailed'));
    }
  };

  const download = async () => {
    setBusy(true);
    setNotice(undefined);
    try {
      logClient('action', 'diagnostic-logs-export');
      const flush = clientLog()?.flush();
      if (!connectionFallback) await flush;
      if (local) throw new Error('host-logs-unavailable');
      const response = await fetch(`${DIAGNOSTIC_LOGS_ENDPOINT}/export?hours=24`, {
        credentials: 'same-origin',
        ...(connectionFallback ? { signal: AbortSignal.timeout(4000) } : {}),
      });
      if (!response.ok) throw new Error(String(response.status));
      if (
        connectionFallback &&
        !response.headers.get('content-type')?.startsWith('application/zip')
      )
        throw new Error('invalid-export');
      const blob = await response.blob();
      const name =
        response.headers.get('content-disposition')?.match(/filename="([^"]+)"/u)?.[1] ??
        'deepseekbot-logs.zip';
      saveDiagnosticFile(blob, name);
      setNotice(t('diagnosticLogs.exported', { name }));
    } catch {
      if (connectionFallback) {
        const name = 'tobs-client-logs.txt';
        try {
          const text = diagnosticLogText(localConnectionLogRows().reverse());
          saveDiagnosticFile(new Blob([text], { type: 'text/plain' }), name);
          setNotice(t('diagnosticLogs.connectionExported', { name }));
        } catch {
          setNotice(t('diagnosticLogs.exportFailed'));
        }
      } else setNotice(t('diagnosticLogs.exportFailed'));
    } finally {
      setBusy(false);
    }
  };

  const tone = (row: DiagnosticLogRow) =>
    row.level === 'error' ? styles.tagError : row.level === 'warn' ? styles.tagWarn : null;

  return (
    <PanelDialog
      title={t('diagnosticLogs.title')}
      description={t('diagnosticLogs.intro')}
      size="medium"
      closeLabel={t('diagnostics.close')}
      onClose={onClose}
      data={{ 'data-diagnostic-logs': '' }}
      secondary={
        <span role="status" {...stylex.props(styles.meta)}>
          {notice ?? ''}
        </span>
      }
      actions={
        <>
          <Button
            variant="ghost"
            onClick={() => void copy()}
            disabled={rows === undefined || rows.length === 0}
          >
            <Icon name="copy" size={16} />
            {t('diagnosticLogs.copy')}
          </Button>
          <Button
            variant={onBack === undefined ? 'primary' : 'outline'}
            onClick={() => void download()}
            disabled={busy}
          >
            <Icon name="download" size={16} />
            {t('diagnosticLogs.export')}
          </Button>
          {onBack === undefined ? null : (
            <Button variant="primary" onClick={onBack} data-diagnostic-logs-back="">
              {t('diagnosticLogs.back')}
            </Button>
          )}
        </>
      }
    >
      <div ref={mount} {...stylex.props(styles.toolbar)}>
        <SegmentedControl
          id={id}
          controlsPanel
          label={t('diagnosticLogs.filter')}
          value={filter}
          options={(Object.keys(FILTERS) as DiagnosticLogFilter[]).map((value) => ({
            value,
            label: t(FILTERS[value]),
          }))}
          onChange={choose}
        />
        <span {...stylex.props(styles.meta)}>
          {rows === undefined ? '' : t('diagnosticLogs.count', { count: String(rows.length) })}
        </span>
      </div>
      {local ? (
        <div role="status" {...stylex.props(styles.meta)}>
          {t('diagnosticLogs.connectionLocal')}
          <br />
          <code>{OFFLINE_HOST_LOG_COMMAND}</code>
        </div>
      ) : null}
      <ul
        id={`${id}-${filter}-panel`}
        role="tabpanel"
        aria-label={t(FILTERS[filter])}
        {...stylex.props(styles.list)}
      >
        {error !== undefined ? (
          <li {...stylex.props(styles.error)}>{t('diagnosticLogs.failed', { code: error })}</li>
        ) : rows === undefined ? (
          <li {...stylex.props(styles.status)}>{t('diagnosticLogs.loading')}</li>
        ) : rows.length === 0 ? (
          <li>
            <EmptyState title={t('diagnosticLogs.empty')} />
          </li>
        ) : (
          rows.map((row) => (
            <li key={row.id} data-log-level={row.level} {...stylex.props(styles.row)}>
              <span {...stylex.props(styles.time)}>{timeOf(row.ts)}</span>
              <span {...stylex.props(styles.tag, tone(row))}>{t(tagKey(row))}</span>
              <span {...stylex.props(styles.body)}>
                <span {...stylex.props(styles.code)}>{row.code}</span>
                {Object.keys(row.fields).length === 0 ? null : (
                  <span {...stylex.props(styles.fields)}>{formatDiagnosticFields(row.fields)}</span>
                )}
              </span>
            </li>
          ))
        )}
      </ul>
    </PanelDialog>
  );
}
