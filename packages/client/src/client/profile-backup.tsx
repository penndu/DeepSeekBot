import { Checkbox } from './ds/checkbox.js';
import { HiddenFileInput } from './ds/input.js';
import { Button } from './ds/button.js';
import { useRef, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { BotHarnessTranslate } from './locale.js';
import { SettingsRow } from './ds/settings-row.js';
import { Note } from './ds/note.js';
import { PanelDialog } from './ds/panel-dialog.js';
import { color, space, text } from './ds/tokens.stylex.js';
import { useMountedResource } from './mounted-resource.js';
import {
  CopyChip,
  StatusBlock,
  StatusDisclosure,
  StatusFact,
  StatusStack,
} from './ds/status-block.js';
import { StepProgress } from './ds/step-progress.js';
import { DiagnosticLogsDialog } from './diagnostic-logs-dialog.js';
import { BugReportDialog } from './bug-report-dialog.js';
import {
  BackupFailureNotice,
  backupRequestFailure,
  failureText,
  readBackupResponse as result,
  type BackupRequestError,
} from './profile-backup-failure.js';
import type { BackupStep } from '@botharness/host-protocol/profile-backup-error';

const RESTORE_COMMAND =
  'tobs profile-backup-restore --file "environment.botharness-backup" --new-home "new-environment" --confirm';

const styles = stylex.create({
  section: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: space.x3,
    minWidth: 0,
    paddingTop: space.x4,
  },
  heading: {
    margin: 0,
    fontSize: text.titleSize,
    lineHeight: text.titleLine,
    fontWeight: text.strong,
  },
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x3,
    alignSelf: 'stretch',
  },
  muted: { color: color.muted },
  details: { alignSelf: 'stretch' },
  summary: { cursor: 'pointer', color: color.muted },
  facts: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: space.x5,
    margin: 0,
    paddingBlock: space.x2,
  },
  fact: { display: 'flex', flexDirection: 'column-reverse', gap: space.x1 },
  value: { margin: 0, fontWeight: text.strong },
  detailBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x2,
    paddingTop: space.x3,
  },
  text: { margin: 0, overflowWrap: 'anywhere' },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x3,
  },
  bot: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: space.x2,
    paddingBlock: space.x3,
    alignSelf: 'stretch',
  },
  pre: {
    alignSelf: 'stretch',
    margin: 0,
    padding: space.x3,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    backgroundColor: color.base,
  },
  code: { overflowWrap: 'anywhere' },
  stack: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: space.x3,
    alignSelf: 'stretch',
    minWidth: 0,
  },
});

const PATH = './api/botharness/profile-backup';
interface Preview {
  bots: number;
  files: number;
  estimatedBytes: number;
  token: string;
  collectProgress?: true;
  cancelPreview?: true;
  sessions: { count: number };
}
type CollectProgress = { filesDone: number; filesTotal: number; bytes: number };
type StartupChecks = { done: number; total: number };

function cancelBackupPreview(token: string) {
  void fetch(PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, cancel: true }),
    keepalive: true,
  }).catch(() => undefined);
}

function formatBackupBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function BackupCollectStatus({
  progress,
  t,
}: {
  progress: CollectProgress;
  t: BotHarnessTranslate;
}) {
  const label = t('backup.collectProgress', {
    done: progress.filesDone.toLocaleString(),
    total: progress.filesTotal.toLocaleString(),
    bytes: formatBackupBytes(progress.bytes),
  });
  return (
    <p
      role="progressbar"
      aria-label={t('backup.step.collect')}
      aria-valuenow={progress.filesDone}
      aria-valuemax={progress.filesTotal}
      aria-valuetext={label}
      {...stylex.props(styles.text, styles.muted)}
    >
      {label}
    </p>
  );
}
interface Recovery {
  restored: boolean;
  bots: {
    slug: string;
    displayName: string;
    activated: boolean;
    reason?: string;
    route?: { provider: string; model: string };
  }[];
}
interface Inspection {
  bytes: number;
  sha256: string;
  manifest: {
    id: string;
    counts: { bots: number; files: number; bytes: number };
    sessions: { count: number };
  };
}
export type ProfileBackupSettingsProps = { t: BotHarnessTranslate };
function BackupCounts({
  bots,
  files,
  bytes,
  estimated = false,
  t,
}: {
  bots: number;
  files: number;
  bytes: number;
  estimated?: boolean;
  t: ProfileBackupSettingsProps['t'];
}): ReactElement {
  return (
    <dl {...stylex.props(styles.facts)}>
      {[
        [t('backup.countBots'), bots.toLocaleString()],
        [t('backup.countFiles'), files.toLocaleString()],
        [t(estimated ? 'backup.estimatedSize' : 'backup.size'), formatBackupBytes(bytes)],
      ].map(([label, value]) => (
        <div key={label} {...stylex.props(styles.fact)}>
          <dt {...stylex.props(styles.muted)}>{label}</dt>
          <dd {...stylex.props(styles.value)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
type BackupArea = 'export' | 'import' | 'recovery';
export function ProfileBackupSettings({ t }: ProfileBackupSettingsProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [recovery, setRecovery] = useState<Recovery>();
  const [inspection, setInspection] = useState<Inspection>();
  const [bytes, setBytes] = useState<number>();
  const [collectProgress, setCollectProgress] = useState<CollectProgress>();
  const [startupChecks, setStartupChecks] = useState<StartupChecks>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{
    area: BackupArea;
    step: BackupStep;
    failure: BackupRequestError;
  }>();
  const [diagnostics, setDiagnostics] = useState<'logs' | 'report'>();
  const [acknowledged, setAcknowledged] = useState(false);
  const [contents, setContents] = useState(false);
  const [nextSteps, setNextSteps] = useState(false);
  const active = useRef<AbortController | undefined>(undefined);
  const reviewedToken = useRef<string | undefined>(undefined);
  const mounted = useRef(false);
  const file = useRef<HTMLInputElement>(null);
  const mount = useMountedResource<HTMLDivElement>(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
      if (reviewedToken.current) cancelBackupPreview(reviewedToken.current);
    };
  }, []);
  const run = async (
    area: BackupArea,
    work: (signal: AbortSignal) => Promise<void>,
    step: BackupStep = 'collect',
  ): Promise<void> => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      await work(controller.signal);
    } catch (failure) {
      if (mounted.current && !controller.signal.aborted)
        setError({
          area,
          step,
          failure: backupRequestFailure(failure),
        });
    } finally {
      if (mounted.current && active.current === controller) {
        active.current = undefined;
        setBusy(false);
      }
    }
  };
  const refresh = async (signal: AbortSignal) => {
    const response = await fetch(PATH + '/recovery', { signal });
    const value = await result<Recovery>(response);
    if (!signal.aborted) setRecovery(value);
  };
  const show = () => {
    setOpen(true);
    void run('recovery', refresh);
  };
  const close = () => {
    active.current?.abort();
    if (reviewedToken.current) cancelBackupPreview(reviewedToken.current);
    reviewedToken.current = undefined;
    setOpen(false);
    setPreview(undefined);
    setCollectProgress(undefined);
    setStartupChecks(undefined);
    setInspection(undefined);
    setAcknowledged(false);
  };
  const prepare = () =>
    run('export', async (signal) => {
      if (reviewedToken.current) cancelBackupPreview(reviewedToken.current);
      reviewedToken.current = undefined;
      setPreview(undefined);
      let token: string | undefined;
      let cancellable = false;
      try {
        for (;;) {
          const response = await fetch(PATH, {
            headers: { 'x-backup-prepare': token ?? 'start' },
            signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
          });
          if (response.status !== 202) {
            const value = await result<Preview>(response);
            token = value.token;
            cancellable = value.cancelPreview === true;
            if (!signal.aborted) {
              if (cancellable) reviewedToken.current = token;
              setPreview(value);
              setBytes(undefined);
            }
            return;
          }
          const pending = await result<{ token: string; startupChecks: StartupChecks }>(response);
          token = pending.token;
          cancellable = true;
          if (!signal.aborted) setStartupChecks(pending.startupChecks);
          await new Promise<void>((resolve) => setTimeout(resolve, 500));
          signal.throwIfAborted();
        }
      } finally {
        if (token && cancellable && reviewedToken.current !== token) cancelBackupPreview(token);
        if (mounted.current) setStartupChecks(undefined);
      }
    });
  const download = () =>
    run(
      'export',
      async (signal) => {
        if (!preview) return;
        const progressController = new AbortController();
        const polling = AbortSignal.any([signal, progressController.signal]);
        let nextPoll: ReturnType<typeof setTimeout> | undefined;
        const pollProgress = async () => {
          try {
            const progress = await result<CollectProgress | null>(
              await fetch(PATH, {
                headers: { 'x-backup-progress': preview.token },
                signal: AbortSignal.any([polling, AbortSignal.timeout(2500)]),
              }),
            );
            if (!polling.aborted) setCollectProgress(progress ?? undefined);
          } catch {
            return;
          } finally {
            if (!polling.aborted) nextPoll = setTimeout(() => void pollProgress(), 350);
          }
        };
        if (preview.collectProgress) {
          setCollectProgress({ filesDone: 0, filesTotal: preview.files, bytes: 0 });
          nextPoll = setTimeout(() => void pollProgress(), 350);
        }
        let response: Response | undefined;
        try {
          response = await fetch(PATH, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token: preview.token }),
            signal,
          });
        } finally {
          clearTimeout(nextPoll);
          progressController.abort();
          if (reviewedToken.current === preview.token) {
            reviewedToken.current = undefined;
            if (response === undefined) cancelBackupPreview(preview.token);
          }
          if (!signal.aborted) setCollectProgress(undefined);
        }
        if (!response.ok) {
          await result(response);
          return;
        }
        const blob = await response.blob();
        if (signal.aborted) return;
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download =
          response.headers.get('content-disposition')?.match(/filename="([^"]+)"/u)?.[1] ??
          'environment.botharness-backup';
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setBytes(blob.size);
        setPreview(undefined);
      },
      'write',
    );
  const inspect = (selected: File) =>
    run('import', async (signal) => {
      setInspection(undefined);
      const value = await result<Inspection>(
        await fetch(PATH + '/inspect', {
          method: 'POST',
          body: selected,
          headers: { 'content-type': 'application/octet-stream' },
          signal,
        }),
      );
      if (!signal.aborted) setInspection(value);
    });
  const act = (slug: string, action: 'authorize' | 'activate') =>
    run('recovery', async (signal) => {
      const value = await result<Recovery>(
        await fetch(PATH + '/' + action, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ slug, acknowledgeSplitBrain: acknowledged }),
          signal,
        }),
      );
      if (!signal.aborted) setRecovery(value);
    });
  return (
    <SettingsRow
      rootRef={mount}
      title={t('backup.title')}
      description={t('backup.description')}
      data={{ 'data-profile-backup-setting': '' }}
      control={
        <Button variant="outline" size="sm" onClick={show}>
          {t('backup.open')}
        </Button>
      }
    >
      {diagnostics === 'logs' ? (
        <DiagnosticLogsDialog t={t} onClose={() => setDiagnostics(undefined)} />
      ) : diagnostics === 'report' ? (
        <BugReportDialog t={t} onClose={() => setDiagnostics(undefined)} />
      ) : open ? (
        <PanelDialog
          size="medium"
          fill
          onClose={close}
          title={t('backup.title')}
          closeLabel={t('backup.close')}
          data={{ 'data-profile-backup': '' }}
        >
          <StatusStack>
            <StatusBlock
              icon={bytes === undefined ? 'archive' : 'check'}
              tone={bytes === undefined ? 'accent' : 'success'}
              title={t('backup.export')}
              body={
                bytes === undefined ? (
                  t('backup.sensitive')
                ) : (
                  <span role="status">{t('backup.complete', { bytes: String(bytes) })}</span>
                )
              }
              data={{
                'data-backup-export': bytes === undefined ? (preview ? 'ready' : 'idle') : 'done',
              }}
              action={
                preview ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void download()}
                  >
                    {t('backup.download')}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void prepare()}
                  >
                    {t('backup.prepare')}
                  </Button>
                )
              }
            >
              <StepProgress
                label={t('backup.panel.steps')}
                steps={[
                  t('backup.panel.stepPrepare'),
                  t('backup.panel.stepDownload'),
                  t('backup.panel.stepDone'),
                ]}
                step={bytes !== undefined ? 2 : preview ? 1 : 0}
              />
              {collectProgress ? (
                <BackupCollectStatus progress={collectProgress} t={t} />
              ) : preview ? (
                <div data-backup-preview {...stylex.props(styles.stack)}>
                  <BackupCounts
                    bots={preview.bots}
                    files={preview.files}
                    bytes={preview.estimatedBytes}
                    estimated
                    t={t}
                  />
                  <p {...stylex.props(styles.text, styles.muted)}>{t('backup.purge')}</p>
                </div>
              ) : null}
            </StatusBlock>
            {error?.area === 'export' ? (
              <BackupFailureNotice
                t={t}
                failure={error.failure}
                step={error.step}
                onLogs={() => setDiagnostics('logs')}
                onReport={() => setDiagnostics('report')}
              />
            ) : null}
            <StatusDisclosure
              icon="list-checks"
              title={t('backup.contents')}
              open={contents}
              onToggle={() => setContents(!contents)}
            >
              <p {...stylex.props(styles.text)}>{t('backup.identity')}</p>
              <p {...stylex.props(styles.text)}>{t('backup.excluded')}</p>
              <p {...stylex.props(styles.text)}>{t('backup.sessions')}</p>
              <p {...stylex.props(styles.text)}>{t('backup.limits')}</p>
            </StatusDisclosure>
          </StatusStack>
          <StatusStack>
            <HiddenFileInput
              ref={file}
              accept=".botharness-backup"
              aria-label={t('backup.select')}
              onChange={(event) => {
                const selected = event.currentTarget.files?.[0];
                if (selected) void inspect(selected);
                event.currentTarget.value = '';
              }}
            />
            <StatusBlock
              icon={inspection ? 'check' : 'archive-restore'}
              tone={inspection ? 'success' : 'accent'}
              title={t('backup.import')}
              body={
                inspection ? (
                  <span role="status">{t('backup.inspected')}</span>
                ) : (
                  t('backup.localRestore')
                )
              }
              data={{ 'data-backup-import': inspection ? 'inspected' : 'idle' }}
              action={
                <Button
                  variant={inspection ? 'outline' : 'primary'}
                  size="sm"
                  disabled={busy}
                  onClick={() => file.current?.click()}
                >
                  {t('backup.select')}
                </Button>
              }
            >
              {inspection ? (
                <div data-backup-inspection {...stylex.props(styles.stack)}>
                  <BackupCounts
                    bots={inspection.manifest.counts.bots}
                    files={inspection.manifest.counts.files}
                    bytes={inspection.bytes}
                    t={t}
                  />
                  <p {...stylex.props(styles.text)}>{t('backup.restoreCommand')}</p>
                  <CopyChip
                    value={RESTORE_COMMAND}
                    copyLabel={t('devices.route.copy')}
                    copiedLabel={t('devices.pair.copied')}
                    marker="data-backup-restore-command"
                  />
                  <p {...stylex.props(styles.text, styles.muted)}>{t('backup.restorePosture')}</p>
                </div>
              ) : null}
            </StatusBlock>
            {error?.area === 'import' ? (
              <StatusBlock
                icon="info"
                tone="warning"
                title={t('backup.panel.failedTitle')}
                body={failureText(error.failure.code, t, error.failure.status)}
              />
            ) : null}
            {inspection ? (
              <StatusDisclosure
                icon="info"
                title={t('backup.nextSteps')}
                hint={t('backup.integrity')}
                open={nextSteps}
                onToggle={() => setNextSteps(!nextSteps)}
              >
                <p {...stylex.props(styles.text)}>{t('backup.launch')}</p>
                <p {...stylex.props(styles.text)}>{t('backup.restoreDetails')}</p>
                <StatusFact label={t('backup.integrity')}>
                  <CopyChip
                    value={inspection.sha256}
                    copyLabel={t('devices.route.copy')}
                    copiedLabel={t('devices.pair.copied')}
                    well
                  />
                </StatusFact>
              </StatusDisclosure>
            ) : null}
          </StatusStack>
          {recovery?.restored ? (
            <section
              aria-label={t('backup.recovery')}
              data-backup-recovery
              {...stylex.props(styles.section)}
            >
              <div {...stylex.props(styles.header)}>
                <h3 {...stylex.props(styles.heading)}>{t('backup.recovery')}</h3>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void run('recovery', refresh)}
                >
                  {t('backup.refresh')}
                </Button>
              </div>
              <p {...stylex.props(styles.text, styles.muted)}>{t('backup.restorePosture')}</p>
              <details {...stylex.props(styles.details)}>
                <summary {...stylex.props(styles.summary)}>{t('backup.nextSteps')}</summary>
                <div {...stylex.props(styles.detailBody)}>
                  <p {...stylex.props(styles.text)}>{t('backup.repair')}</p>
                  <p {...stylex.props(styles.text)}>{t('backup.restoreDetails')}</p>
                </div>
              </details>
              <Checkbox
                checked={acknowledged}
                onChange={setAcknowledged}
                label={t('backup.acknowledge')}
              />
              {recovery.bots.map((bot) => (
                <div key={bot.slug} {...stylex.props(styles.bot)}>
                  <div {...stylex.props(styles.header)}>
                    <strong>{bot.displayName}</strong>
                    <span>{bot.activated ? t('backup.active') : t('backup.cold')}</span>
                  </div>
                  <div {...stylex.props(styles.muted)}>
                    {bot.route ? bot.route.provider + '/' + bot.route.model : t('backup.noModel')}
                  </div>
                  {bot.reason ? (
                    <p {...stylex.props(styles.text)}>
                      {bot.reason === 'model-plan-required'
                        ? t('backup.reason.plan')
                        : bot.reason === 'model-unavailable'
                          ? t('backup.reason.unavailable')
                          : bot.reason === 'model-authorization-required'
                            ? t('backup.reason.authorization')
                            : t('backup.reason.other')}
                    </p>
                  ) : null}
                  <div {...stylex.props(styles.actions)}>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || !bot.route}
                      onClick={() => void act(bot.slug, 'authorize')}
                    >
                      {t('backup.authorize')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || !!bot.reason || !acknowledged || bot.activated}
                      onClick={() => void act(bot.slug, 'activate')}
                    >
                      {t('backup.activate')}
                    </Button>
                  </div>
                </div>
              ))}
            </section>
          ) : null}
          {busy ? (
            <div role="status" {...stylex.props(styles.actions)}>
              {startupChecks ? (
                <span
                  role="progressbar"
                  aria-label={t('backup.startupChecks')}
                  aria-valuenow={startupChecks.done}
                  aria-valuemax={startupChecks.total}
                >
                  {t('backup.startupProgress', startupChecks)}
                </span>
              ) : (
                <span>{t('backup.working')}</span>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  active.current?.abort();
                  setBusy(false);
                }}
              >
                {t('backup.cancel')}
              </Button>
            </div>
          ) : null}
          {error?.area === 'recovery' ? (
            <Note tone="danger">{failureText(error.failure.code, t, error.failure.status)}</Note>
          ) : null}
        </PanelDialog>
      ) : null}
    </SettingsRow>
  );
}
