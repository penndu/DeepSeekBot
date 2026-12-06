import { useState, type ReactElement } from 'react';
import type { Context } from '@deepseek-ai/cordis';
import * as stylex from '@stylexjs/stylex';

import { TOBS_DSH_RANGE } from '@botharness/host-protocol/host-compatibility';
import {
  BUG_REPORT_ISSUE_BASE,
  bugReportIssueUrl,
} from '@botharness/host-protocol/bug-report-issue';
import {
  CONNECTION_LOG_LIMIT,
  connectionAnalysisPrompt,
} from '@botharness/host-protocol/connection-analysis';
import { clientDescription, saveDiagnosticFile, submitBugReport } from './bug-report.js';
import {
  DiagnosticLogsDialog,
  localConnectionLogRows,
  readDiagnosticLogRows,
} from './diagnostic-logs-dialog.js';
import { Button } from './ds/button.js';
import { Icon } from './ds/icon.js';
import { Note } from './ds/note.js';
import { PanelDialog } from './ds/panel-dialog.js';
import { TextAreaField } from './ds/field.js';
import { ink, layer, space, status, style, type } from './ds/tobs.stylex.js';
import {
  localHostVersions,
  readLocalHostCompatibility,
  type RosterHostFailure,
} from './host-compatibility.js';
import type { BotHarnessTranslate } from './locale.js';

export type ConnectionFailure =
  | RosterHostFailure
  | { code: 'roster-unavailable' | 'activity-reconnecting' };

type DiagnosticFailure =
  | ConnectionFailure
  | {
      code: 'computer-setup' | 'computer-access' | 'team-owner-password';
      summary: string;
      observation: string;
    };

export type RenderComputerSetupDiagnostics = (
  summary: string,
  onClose: () => void,
  step?: 'setup' | 'access',
) => ReactElement;

declare module '@deepseek-ai/cordis' {
  interface Context {
    botharnessComputerSetupDiagnostics: RenderComputerSetupDiagnostics;
  }
}

export function provideComputerSetupDiagnostics(ctx: Context, t: BotHarnessTranslate): void {
  ctx.provide('botharnessComputerSetupDiagnostics', (summary, onClose, step = 'setup') => (
    <ConnectionDiagnostics
      failure={{
        code: step === 'access' ? 'computer-access' : 'computer-setup',
        summary,
        observation: summary,
      }}
      onClose={onClose}
      t={t}
    />
  ));
}

const REPORT_TITLE = 'Tobs Client connection failure';
const SUMMARY_TITLES = {
  'computer-setup': 'connectionDiagnostic.computerSetup',
  'computer-access': 'connectionDiagnostic.computerAccess',
  'team-owner-password': 'team.password.diagnoseTitle',
} as const;
const CLIENT_BUNDLE_NAME = 'tobs-client-diagnostics.txt';

const TITLES = {
  'unsupported-dsh-version': 'connectionDiagnostic.unavailable',
  'plugin-not-loaded': 'connectionDiagnostic.unavailable',
  'roster-unavailable': 'connectionDiagnostic.unavailable',
  'activity-reconnecting': 'connectionDiagnostic.reconnecting',
} as const;

const OBSERVED = {
  'unsupported-dsh-version':
    'Channel list route returned HTTP 404 on DSH outside the supported range.',
  'plugin-not-loaded':
    'Channel list route returned HTTP 404. Check whether Tobs loaded in this Profile.',
  'roster-unavailable': 'The Client could not load the Channel list.',
  'activity-reconnecting': 'Activity sync was interrupted and the Client is reconnecting.',
} as const;

const styles = stylex.create({
  card: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    gap: space.x2,
    marginInline: space.x4,
    marginBlockEnd: space.x2,
    padding: space.x3,
    borderRadius: style.radiusCard,
    backgroundColor: layer.well,
  },
  title: {
    display: 'flex',
    alignItems: 'center',
    gap: space.x2,
    margin: 0,
    color: ink.primary,
    fontSize: type.labelSize,
    lineHeight: type.labelLine,
    fontWeight: type.labelWeight,
  },
  warning: { flexShrink: 0, color: status.warningInk },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'start',
    gap: space.x2,
  },
  action: {
    height: 'auto',
    minHeight: style.controlHeightSmall,
    paddingInline: space.x2,
    whiteSpace: 'normal',
    textAlign: 'start',
  },
});

export function connectionFailureSummary(failure: ConnectionFailure, t: BotHarnessTranslate) {
  const dshVersion = 'dshVersion' in failure ? failure.dshVersion : undefined;
  const possibleCause = t(
    dshVersion === undefined
      ? 'connectionDiagnostic.possibleCause'
      : 'connectionDiagnostic.versionCause',
    { version: dshVersion ?? '', range: TOBS_DSH_RANGE },
  );
  return { title: t(TITLES[failure.code]), possibleCause };
}

async function analysisEvidence(failure: DiagnosticFailure) {
  const client = clientDescription(navigator);
  await readLocalHostCompatibility(AbortSignal.timeout(1500));
  const versions = {
    ...('dshVersion' in failure && failure.dshVersion !== undefined
      ? { dsh: failure.dshVersion }
      : {}),
    ...localHostVersions(),
    client,
  };
  return {
    failure: 'observation' in failure ? failure.observation : OBSERVED[failure.code],
    versions,
  };
}

export function ConnectionDiagnostics({
  failure,
  onClose,
  t,
}: {
  failure: DiagnosticFailure;
  onClose?: () => void;
  t: BotHarnessTranslate;
}) {
  const [logs, setLogs] = useState(false);
  const [busy, setBusy] = useState<'bundle' | 'prompt'>();
  const [notice, setNotice] = useState<string>();
  const [issueUrl, setIssueUrl] = useState(BUG_REPORT_ISSUE_BASE);
  const [uncopiedPrompt, setUncopiedPrompt] = useState<string>();
  const computerStep =
    failure.code === 'computer-access'
      ? 'access'
      : failure.code === 'computer-setup'
        ? 'setup'
        : undefined;
  const operation = failure.code === 'team-owner-password' ? failure.code : undefined;
  const reportTitle = operation
    ? 'Tobs Team Owner password setup failure'
    : computerStep
      ? `Tobs Computer ${computerStep} failure`
      : REPORT_TITLE;
  const { title, possibleCause } =
    'summary' in failure
      ? { title: t(SUMMARY_TITLES[failure.code]), possibleCause: failure.summary }
      : connectionFailureSummary(failure, t);

  const download = async () => {
    setBusy('bundle');
    setNotice(undefined);
    try {
      const evidence = await analysisEvidence(failure);
      const result = await submitBugReport(
        {
          title: reportTitle,
          description: evidence.failure,
          includeLogs: true,
          hours: '24',
          files: [],
        },
        evidence.versions.client,
        fetch,
        AbortSignal.timeout(4000),
      ).catch(() => undefined);
      if (result !== undefined) {
        saveDiagnosticFile(result.blob, result.receipt.fileName);
        if (result.receipt.issueUrl.startsWith(BUG_REPORT_ISSUE_BASE + '&'))
          setIssueUrl(result.receipt.issueUrl);
        setNotice(t('diagnosticLogs.exported', { name: result.receipt.fileName }));
      } else {
        const data = {
          ...evidence,
          hostLogs: 'unavailable',
          clientLogs: localConnectionLogRows(),
        };
        saveDiagnosticFile(
          new Blob([JSON.stringify(data, null, 2)], { type: 'text/plain' }),
          CLIENT_BUNDLE_NAME,
        );
        setIssueUrl(
          bugReportIssueUrl({
            title: reportTitle,
            description: evidence.failure,
            environment: [
              `Tobs ${evidence.versions.tobs ?? 'unknown'}`,
              `DSH ${evidence.versions.dsh ?? 'unknown'}`,
              evidence.versions.client,
            ].join(' · '),
            fileName: CLIENT_BUNDLE_NAME,
          }),
        );
        setNotice(t('connectionDiagnostic.clientBundle'));
      }
    } catch {
      setNotice(t('diagnosticLogs.exportFailed'));
    } finally {
      setBusy(undefined);
    }
  };

  const copyPrompt = async () => {
    setBusy('prompt');
    setUncopiedPrompt(undefined);
    setNotice(undefined);
    try {
      const [evidence, host] = await Promise.all([
        analysisEvidence(failure),
        readDiagnosticLogRows('error', AbortSignal.timeout(4000), CONNECTION_LOG_LIMIT).catch(
          () => undefined,
        ),
      ]);
      const local = localConnectionLogRows().slice(0, 5);
      const remote = (host?.entries ?? []).slice(0, CONNECTION_LOG_LIMIT - local.length);
      const logs = [
        ...new Map(
          [...remote, ...local].map((row) => [`${row.ts}/${row.source}/${row.code}`, row]),
        ).values(),
      ].sort((a, b) => b.ts - a.ts);
      const prompt = connectionAnalysisPrompt({
        ...evidence,
        logs,
        computerStep,
        operation,
      });
      try {
        await navigator.clipboard.writeText(prompt);
        setNotice(t('connectionDiagnostic.copied'));
      } catch {
        setUncopiedPrompt(prompt);
        setNotice(t('connectionDiagnostic.copyFailed'));
      }
    } catch {
      setNotice(t('connectionDiagnostic.prepareFailed'));
    } finally {
      setBusy(undefined);
    }
  };

  const controls = (
    <>
      <Note>{possibleCause}</Note>
      <div {...stylex.props(styles.actions)}>
        <Button
          variant="outline"
          xstyle={styles.action}
          disabled={busy !== undefined}
          onClick={() => void download()}
        >
          <Icon name="download" size={16} />
          {t(busy === 'bundle' ? 'feedback.preparing' : 'feedback.download')}
        </Button>
        <Button variant="outline" xstyle={styles.action} onClick={() => setLogs(true)}>
          <Icon name="file" size={16} />
          {t('connectionDiagnostic.logs')}
        </Button>
        <Button
          variant="outline"
          xstyle={styles.action}
          disabled={busy !== undefined}
          onClick={() => void copyPrompt()}
        >
          <Icon name="copy" size={16} />
          {t(busy === 'prompt' ? 'feedback.preparing' : 'connectionDiagnostic.prompt')}
        </Button>
        <Button
          variant="outline"
          xstyle={styles.action}
          onClick={() => window.open(issueUrl, '_blank', 'noopener,noreferrer')}
        >
          <Icon name="external-link" size={16} />
          {t('connectionDiagnostic.report')}
        </Button>
      </div>
      <Note>{t('connectionDiagnostic.attach')}</Note>
      {notice === undefined ? null : <Note>{notice}</Note>}
      {uncopiedPrompt === undefined ? null : (
        <TextAreaField
          label={t('connectionDiagnostic.prompt')}
          value={uncopiedPrompt}
          onChange={() => {}}
          readOnly
        />
      )}
    </>
  );
  const logDialog = logs ? (
    <DiagnosticLogsDialog onClose={() => setLogs(false)} connectionFallback t={t} />
  ) : null;

  if (onClose !== undefined)
    return (
      logDialog ?? (
        <PanelDialog title={title} closeLabel={t('common.close')} onClose={onClose} scroll>
          {controls}
        </PanelDialog>
      )
    );

  return (
    <div
      data-connection-diagnostics=""
      data-activity-stale={failure.code === 'activity-reconnecting' ? '' : undefined}
      {...stylex.props(styles.card)}
    >
      <h2
        role={failure.code === 'activity-reconnecting' ? 'status' : 'alert'}
        {...stylex.props(styles.title)}
      >
        <Icon name="triangle-alert" size={16} {...stylex.props(styles.warning)} />
        {title}
      </h2>
      {controls}
      {logDialog}
    </div>
  );
}
