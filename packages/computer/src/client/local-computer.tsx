import type { ObserveResource } from '../../../core/src/channels/resource-events.js';
import { cancelled, watchComputerStatus } from './status-live.js';
import { Button } from '../../../client/src/client/ds/button.js';
import { Tag } from '../../../client/src/client/ds/tag.js';
import { localSetupFailure, unsupportedHost } from './local-setup-copy.js';
import type { RenderComputerSetupDiagnostics } from '../../../client/src/client/connection-diagnostics.js';
import type { ComputerRuntimeProbe } from '../provider.js';
import { useCallback, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { Note } from '../../../client/src/client/ds/note.js';
import { space } from '../../../client/src/client/ds/tokens.stylex.js';
import {
  MissingPackages,
  ProgressLine,
  formatProgressMiB,
} from '../../../client/src/client/missing-packages.js';
import { SidebarCardList, SidebarCardRow } from '../../../client/src/client/sidebar-card.js';
import type { ComputerTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';

const styles = stylex.create({
  detail: {
    display: 'grid',
    gap: space.x3,
    justifyItems: 'start',
  },
});

interface LocalMissing {
  packages?: string[];
  command?: string;
  install?: 'root' | 'sudo' | 'none';
}

interface LocalStatus {
  target?: string;
  probe?: ComputerRuntimeProbe;
  status?: {
    refusal?: string;
    permissions?: { accessibility: boolean; screenRecording: boolean };
    state?: string;
    phase?: string;
    detail?: string;
    progress?: { percent?: number; downloadedBytes?: number; totalBytes?: number };
    missing?: LocalMissing;
  };
  install?: { state?: string; packages?: string[]; percent?: number; text?: string };
}

export function LocalComputerStatus({
  t,
  observeResource,
  target = 'local',
  startPending = false,
  renderDiagnostics,
}: {
  t: ComputerTranslate;
  observeResource?: ObserveResource | undefined;
  target?: 'local' | 'current-desktop';
  startPending?: boolean;
  renderDiagnostics?: RenderComputerSetupDiagnostics | undefined;
}): ReactElement {
  const current = target === 'current-desktop';
  const [received, setPayload] = useState<LocalStatus>();
  const payload =
    received?.target === undefined || received.target === target ? received : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch('./api/computer/status', {
      credentials: 'same-origin',
      ...(signal === undefined ? {} : { signal }),
    });
    if (!response.ok) throw new Error('request-failed');
    const next = (await response.json()) as LocalStatus;
    if (!signal?.aborted) {
      setPayload(next);
      setError((old) => (old === 'request-failed' ? undefined : old));
    }
  }, []);
  const resource = useMountedResource<HTMLDivElement>(
    () =>
      watchComputerStatus(observeResource, async (signal) => {
        try {
          await refresh(signal);
        } catch {
          if (!cancelled(signal)) setError('request-failed');
        }
      }),
    [observeResource, refresh],
  );
  const installing = payload?.install?.state === 'installing';
  const preparing = startPending || busy || installing || payload?.status?.phase === 'starting';
  const missing = payload?.status?.missing;
  const unsupported = unsupportedHost(payload?.probe);
  const failureDetail =
    error ??
    (payload?.install?.state === 'failed' ? payload.install.text : undefined) ??
    (missing === undefined ? payload?.status?.detail : undefined) ??
    payload?.probe?.detail;
  const failed =
    failureDetail !== undefined ||
    payload?.probe?.available === false ||
    (missing === undefined && payload?.status?.state === 'failed');
  const failure = unsupported
    ? t('local.error.unsupported', { platform: unsupported.platform, arch: unsupported.arch })
    : failed
      ? localSetupFailure(error ?? payload?.status?.refusal, t)
      : undefined;
  const waitingForGnome = preparing && current && failure !== undefined;
  const permissions =
    payload?.status?.refusal === 'permissions-required' ? payload.status.permissions : undefined;
  const post = (path: string, body: Record<string, unknown>): void => {
    setBusy(true);
    setError(undefined);
    void fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then(async (response) => {
        if (!response.ok) {
          const refused = (await response.json().catch(() => ({}))) as { code?: string };
          setError(refused.code ?? 'request-failed');
          return;
        }
        await refresh();
      })
      .catch(() => setError('request-failed'))
      .finally(() => setBusy(false));
  };
  const check = (): void => post('./api/computer/start', { authorize: true, target });
  const install = (): void => post('./api/computer/install-packages', { authorize: true });
  const granted = payload?.status?.state === 'running';
  const download = payload?.status?.progress;
  const installLabel = installing
    ? {
        percent: payload?.install?.percent ?? 0,
        label: t('local.installing', {
          packages: (payload?.install?.packages ?? []).join(', '),
          percent: String(payload?.install?.percent ?? 0),
        }),
      }
    : undefined;
  const checkButton = (
    <Button
      size="sm"
      variant="outline"
      disabled={
        preparing ||
        payload?.probe?.available === false ||
        payload?.status?.refusal === 'desktop-locked'
      }
      onClick={check}
    >
      {t(preparing ? 'local.checking' : current ? 'local.desktop.check' : 'local.check')}
    </Button>
  );
  const packages = installing ? (payload?.install?.packages ?? []) : (missing?.packages ?? []);
  const body =
    packages.length > 0 && (missing !== undefined || installing) ? (
      <MissingPackages
        command={missing?.command ?? ''}
        access={missing?.install ?? 'root'}
        installing={installLabel}
        busy={busy}
        onInstall={install}
        labels={{
          missing: t('local.missing', { packages: packages.join(', ') }),
          manual: t('local.missing.manual'),
          install: t('local.install'),
          copy: t('local.copy'),
          copied: t('local.copied'),
        }}
      >
        {checkButton}
      </MissingPackages>
    ) : (
      <>
        {payload?.status?.phase === 'starting' && (download?.totalBytes ?? 0) > 0 ? (
          <ProgressLine
            percent={download?.percent ?? 0}
            label={t('local.downloading', {
              percent: String(download?.percent ?? 0),
              downloaded: formatProgressMiB(download?.downloadedBytes ?? 0),
              total: formatProgressMiB(download?.totalBytes ?? 0),
            })}
          />
        ) : null}
        {permissions ? (
          <>
            {!permissions.accessibility ? (
              <Button
                size="sm"
                variant="outline"
                disabled={preparing}
                onClick={() =>
                  post('./api/computer/open-permission-settings', {
                    authorize: true,
                    permission: 'accessibility',
                  })
                }
              >
                {t('local.open.accessibility')}
              </Button>
            ) : null}
            {!permissions.screenRecording ? (
              <Button
                size="sm"
                variant="outline"
                disabled={preparing}
                onClick={() =>
                  post('./api/computer/open-permission-settings', {
                    authorize: true,
                    permission: 'screen-recording',
                  })
                }
              >
                {t('local.open.screen')}
              </Button>
            ) : null}
            <Note>{t('local.permissions.help')}</Note>
          </>
        ) : null}
        {checkButton}
      </>
    );
  return (
    <div ref={resource}>
      <SidebarCardList className="bh-computer-cards">
        <SidebarCardRow
          icon="monitor"
          title={t(current ? 'rows.target.current-desktop' : 'local.title')}
          chips={
            granted ? (
              <Tag tone="success">{t(current ? 'entry.chip.running' : 'local.chip.granted')}</Tag>
            ) : preparing ? (
              <Tag tone="info">{t('local.chip.checking')}</Tag>
            ) : missing !== undefined ? (
              <Tag tone="warning">{t('local.chip.missing')}</Tag>
            ) : failure === undefined ? (
              <Tag tone="neutral">{t('local.chip.unchecked')}</Tag>
            ) : (
              <Tag tone="danger">{t('local.chip.failed')}</Tag>
            )
          }
          meta={t(
            current
              ? granted
                ? 'local.desktop.ready'
                : 'local.desktop.description'
              : granted
                ? 'local.granted'
                : 'local.description',
          )}
          detail={
            <div {...stylex.props(styles.detail)}>
              {failure === undefined ? null : waitingForGnome ? (
                <Note>{failure}</Note>
              ) : (
                <Note tone="danger">{failure}</Note>
              )}
              {body}
              {failure !== undefined && !waitingForGnome && renderDiagnostics ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => setDiagnosticsOpen(true)}>
                    {t('local.diagnostics')}
                  </Button>
                  {diagnosticsOpen
                    ? renderDiagnostics(failure, () => setDiagnosticsOpen(false))
                    : null}
                </>
              ) : null}
            </div>
          }
        />
      </SidebarCardList>
    </div>
  );
}
