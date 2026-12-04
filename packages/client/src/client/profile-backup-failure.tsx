import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  backupFailureSchema,
  type BackupFailureDetails,
  type BackupStep,
} from '@botharness/host-protocol/profile-backup-error';
import { Button } from './ds/button.js';
import { Icon } from './ds/icon.js';
import { StatusBlock } from './ds/status-block.js';
import { space } from './ds/tokens.stylex.js';
import { localHostVersions } from './host-compatibility.js';
import type { BotHarnessTranslate } from './locale.js';

const styles = stylex.create({
  metadata: { display: 'grid', gap: space.x1, overflowWrap: 'anywhere' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: space.x2 },
});

export class BackupRequestError extends Error {
  constructor(
    readonly code: string,
    readonly details?: BackupFailureDetails,
    readonly status?: number,
  ) {
    super(code);
  }
}

export async function readBackupResponse<T>(response: Response): Promise<T> {
  let value: unknown;
  try {
    value = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new BackupRequestError(
        response.ok ? 'backup-response-invalid' : 'http-error',
        undefined,
        response.status,
      );
    throw error;
  }
  if (!response.ok) {
    const failure = backupFailureSchema.safeParse(
      typeof value === 'object' && value !== null && 'error' in value ? value.error : undefined,
    ).data;
    throw new BackupRequestError(failure?.code ?? 'http-error', failure?.details, response.status);
  }
  return value as T;
}

export function backupRequestFailure(error: unknown): BackupRequestError {
  if (error instanceof BackupRequestError) return error;
  if (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'TimeoutError'
  )
    return new BackupRequestError('backup-request-timeout');
  if (error instanceof TypeError) return new BackupRequestError('backup-connection-failed');
  return new BackupRequestError('operation-failed');
}

export function failureText(code: string, t: BotHarnessTranslate, status?: number): string {
  switch (code) {
    case 'format-upgrade-required':
    case 'upgrade-required':
    case 'dependency-incompatible':
      return t('backup.error.upgrade');
    case 'package-invalid':
    case 'integrity-failed':
      return t('backup.error.invalid');
    case 'core-contract-invalid':
      return t('backup.error.coreContract');
    case 'source-unavailable':
      return t('backup.error.source');
    case 'preview-stale':
      return t('backup.error.stale');
    case 'disk-space-insufficient':
      return t('backup.error.space');
    case 'too-large':
      return t('backup.error.large');
    case 'required-file-missing':
      return t('backup.error.missing');
    case 'snapshot-changed':
    case 'backup-source-changed':
      return t('backup.error.changed');
    case 'backup-unsupported-path':
      return t('backup.error.unsupportedPath');
    case 'backup-source-not-readable':
      return t('backup.error.notReadable');
    case 'backup-destination-not-writable':
      return t('backup.error.notWritable');
    case 'backup-file-locked':
      return t('backup.error.locked');
    case 'backup-path-too-long':
      return t('backup.error.pathTooLong');
    case 'operation-busy':
    case 'destination-exists':
    case 'backup-collect-timeout':
    case 'backup-response-invalid':
    case 'backup-connection-failed':
    case 'backup-request-timeout':
    case 'backup-io-failed':
    case 'cancelled':
      return t(`backup.error.${code}`);
    case 'http-error':
      if (status === 401 || status === 403) return t('backup.error.httpDenied');
      if (status === 404 || status === 405) return t('backup.error.httpUnavailable');
      if (status === 408 || status === 504) return t('backup.error.backup-request-timeout');
      if (status === 413) return t('backup.error.large');
      if (status === 429) return t('backup.error.operation-busy');
      return t('backup.error.http');
    default:
      return t('backup.error');
  }
}

function browserOS(): string {
  const agent = navigator.userAgent;
  if (/Android/u.test(agent)) return 'Android';
  if (/iPhone|iPad/u.test(agent)) return 'iOS';
  if (/Windows/u.test(agent)) return 'Windows';
  if (/Macintosh/u.test(agent)) return 'macOS';
  if (/Linux/u.test(agent)) return 'Linux';
  return 'unknown';
}

export function BackupFailureNotice({
  failure,
  step,
  onLogs,
  onReport,
  t,
}: {
  failure: BackupRequestError;
  step: BackupStep;
  onLogs(): void;
  onReport(): void;
  t: BotHarnessTranslate;
}) {
  const [notice, setNotice] = useState('');
  const { code, details, status } = failure;
  const failedStep = details?.step ?? step;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        [
          `Code: ${code}`,
          `Step: ${failedStep}`,
          ...(status === undefined ? [] : [`HTTP status: ${status}`]),
          ...(details?.errno === undefined ? [] : [`Errno: ${details.errno}`]),
          ...(details?.syscall === undefined ? [] : [`Syscall: ${details.syscall}`]),
          ...(details?.path === undefined ? [] : [`Path: ${details.path}`]),
          `Tobs version: ${details?.version ?? localHostVersions().tobs ?? 'unknown'}`,
          `OS: ${details?.os ?? browserOS()}`,
        ].join('\n'),
      );
      setNotice(t('diagnosticLogs.copied'));
    } catch {
      setNotice(t('diagnosticLogs.copyFailed'));
    }
  };
  return (
    <StatusBlock
      icon="info"
      tone="warning"
      title={t('backup.panel.failedTitle')}
      body={<span role="alert">{failureText(code, t, status)}</span>}
    >
      <div {...stylex.props(styles.metadata)}>
        <span>{t('backup.failedStep', { step: t(`backup.step.${failedStep}`) })}</span>
        <code>{code === 'http-error' && status !== undefined ? `HTTP ${status}` : code}</code>
      </div>
      <div {...stylex.props(styles.actions)}>
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          <Icon name="copy" size={16} />
          {t('backup.copyError')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onLogs}>
          {t('diagnosticLogs.title')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onReport}>
          {t('bugReport.title')}
        </Button>
      </div>
      <div role="status">{notice}</div>
    </StatusBlock>
  );
}
