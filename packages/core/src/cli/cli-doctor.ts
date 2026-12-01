import { existsSync } from 'node:fs';
import {
  HOST_COMPATIBILITY_PATH,
  readDshCompatibility,
  TOBS_DSH_RANGE,
  TOBS_DSH_RECOVERY_VERSION,
} from '@botharness/host-protocol/host-compatibility';

import type { DiagnosticLogList } from '../diagnostics/diagnostic-log.js';
import { BUG_REPORT_ISSUE_BASE } from '@botharness/host-protocol/bug-report-issue';
import {
  connectionAnalysisPrompt,
  readTobsVersion,
} from '@botharness/host-protocol/connection-analysis';
import type { BotCreateCliIo } from './bot-create-cli.js';
import {
  diagnosticEnvironment,
  diagnosticHome,
  hostConfigured,
  readLogsOffline,
} from './cli-diagnostic-logs.js';
import type { connectLiveHost } from './cli-live.js';
import { CliLiveError } from './cli-live-error.js';

import {
  doctorReport,
  DOCTOR_DAY_MS,
  DOCTOR_ERROR_LIMIT,
  updateCheck,
  type DoctorCheck,
} from '../diagnostics/doctor-report.js';

export const DOCTOR_COMMANDS = [
  {
    command: 'doctor',
    description:
      'one health report for Tob and coding agents: versions, Host, plugin, last update, errors in the last 24 hours, and a troubleshooting guide; reads logs.db directly with --offline or when the Host is unavailable',
  },
] as const;

const CONNECTION_HINT =
  'Possible causes include a DSH/Tobs version mismatch, a Tobs Plugin that did not load, or a lost connection. Collect the diagnostics in next before changing versions or restarting.';
const IM_PROVIDER_CONFLICT =
  'The running Host lists both standalone @xmanrui/dsh-im and Tobs as enabled in this Profile.';
const IM_PROVIDER_RECOVERY =
  'To switch to the Tobs Provider, schedule a restart, remove the standalone entry from this Profile and restart the same Profile. Keep the IM settings, credentials and history.';

export const DOCTOR_GUIDE = [
  'Run every command with the same CLI that printed this report (deepseekbot, tobs, or npx -y @botharness/tobs).',
  'Read each check whose status is not "ok" and follow its hint before guessing.',
  'Error details: diagnostic-logs --kind error --limit 100 (add --offline when the Host is down).',
  'To investigate SQLite corruption, run database-check on the machine that holds the Profile.',
  'For a failed update, read the file at last-update.logPath, then compare with the release notes: release-info.',
  'Never delete or edit files under DSH_HOME (chats, Memory, credentials). Copy the folder first if a fix has to touch it.',
  'Ask the Human before restarting, reinstalling, or changing settings, and report only what you verified.',
  'For a Client that keeps reconnecting, inspect Host and Client logs and compare the versions. Use analysisPrompt to share a bounded excerpt with another assistant.',
  `Report an issue at ${BUG_REPORT_ISSUE_BASE}. Review and attach the diagnostic bundle and relevant logs before submitting.`,
] as const;

async function runningHostCompatibility(host: Awaited<ReturnType<typeof connectLiveHost>>) {
  try {
    const { bytes } = await host.http(HOST_COMPATIBILITY_PATH);
    const value: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'));
    return { compatibility: readDshCompatibility(value), tobsVersion: readTobsVersion(value) };
  } catch (error) {
    if (!(error instanceof CliLiveError || error instanceof SyntaxError)) throw error;
    return undefined;
  }
}

async function hasImProviderConflict(host: Awaited<ReturnType<typeof connectLiveHost>>) {
  try {
    const bundles = await host.rpc<unknown>('pluginManager/listBundles', {});
    if (!Array.isArray(bundles)) return false;
    const enabled = new Set(
      bundles.flatMap((bundle: unknown) =>
        typeof bundle === 'object' &&
        bundle !== null &&
        'enabled' in bundle &&
        bundle.enabled === true &&
        'name' in bundle &&
        typeof bundle.name === 'string'
          ? [bundle.name]
          : [],
      ),
    );
    return (
      enabled.has('@xmanrui/dsh-im') &&
      (enabled.has('@botharness/tobs') || enabled.has('deepseekbot'))
    );
  } catch (error) {
    if (!(error instanceof CliLiveError)) throw error;
    return false;
  }
}

function followUpScope(
  values: { home?: string; host?: string; 'token-file'?: string },
  offline: boolean,
): string {
  const options: string[] = [];
  if (!offline && values.host !== undefined) options.push('--host <Host origin>');
  if (!offline && values['token-file'] !== undefined) options.push('--token-file <token file>');
  if (values.home !== undefined) options.push('--home <DSH home>');
  if (offline) options.push('--offline');
  return options.length === 0 ? '' : ` ${options.join(' ')}`;
}

export async function runDoctor(
  values: { offline?: boolean; home?: string; host?: string; 'token-file'?: string },
  io: BotCreateCliIo,
  connect: () => Promise<Awaited<ReturnType<typeof connectLiveHost>>>,
  now: () => number = Date.now,
): Promise<unknown> {
  const environment = diagnosticEnvironment();
  const dshHome = diagnosticHome(values, io);
  const checks: DoctorCheck[] = [];
  const since = now() - DOCTOR_DAY_MS;
  const errorQuery = new URLSearchParams({
    filter: 'error',
    since: String(since),
    limit: String(DOCTOR_ERROR_LIMIT),
  });

  checks.push(
    existsSync(dshHome)
      ? { id: 'dsh-home', status: 'ok' }
      : {
          id: 'dsh-home',
          status: 'fail',
          code: 'not-found',
          hint: 'Pass --home with the DSH home folder, or set DSH_HOME.',
        },
  );

  let errors: DiagnosticLogList | undefined;
  let source: 'host' | 'offline' = 'offline';
  let fallback: string | undefined;
  let runningDshVersion: string | undefined;
  let outsideDshRange = false;
  let runningTobsVersion: string | undefined;
  let connectionFailure: string | undefined;
  let host: Awaited<ReturnType<typeof connect>> | undefined;
  if (values.offline === true) {
    fallback = 'offline-requested';
    checks.push({ id: 'host', status: 'skip', code: fallback });
  } else if (!hostConfigured(values, io)) {
    fallback = 'host-not-configured';
    checks.push({
      id: 'host',
      status: 'skip',
      code: fallback,
      hint: 'Pass --host or set DEEPSEEKBOT_HOST to also check the running Host.',
    });
  } else {
    try {
      host = await connect();
      const { compatibility, tobsVersion } = (await runningHostCompatibility(host)) ?? {};
      runningDshVersion = compatibility?.dshVersion;
      outsideDshRange = compatibility?.supported === false;
      runningTobsVersion = tobsVersion;
      const { bytes } = await host.http(`/api/botharness/diagnostic-logs?${errorQuery}`);
      let parsed: unknown;
      try {
        parsed = JSON.parse(Buffer.from(bytes).toString('utf8'));
      } catch {
        parsed = undefined;
      }
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !Array.isArray((parsed as { entries?: unknown }).entries)
      )
        throw new CliLiveError('host-protocol-error', 'The Host returned an unreadable log list.');
      errors = parsed as DiagnosticLogList;
      source = 'host';
      checks.push({ id: 'host', status: 'ok' }, { id: 'plugin', status: 'ok' });
    } catch (error) {
      if (!(error instanceof CliLiveError)) throw error;
      fallback = error.code;
      if (error.code === 'not-found' || (error.code === 'host-refused' && error.status === 404)) {
        connectionFailure = 'The Host answered HTTP 404 for the Tobs diagnostic route.';
        if (outsideDshRange) fallback = 'unsupported-dsh-version';
        checks.push(
          { id: 'host', status: 'ok' },
          {
            id: 'plugin',
            status: 'fail',
            code: outsideDshRange ? 'unsupported-dsh-version' : 'plugin-not-loaded',
            ...(runningDshVersion === undefined ? {} : { dshVersion: runningDshVersion }),
            supportedDshRange: TOBS_DSH_RANGE,
            ...(outsideDshRange ? { recommendedDshVersion: TOBS_DSH_RECOVERY_VERSION } : {}),
            hint: CONNECTION_HINT,
          },
        );
      } else {
        connectionFailure = `The CLI could not read Tobs diagnostics from the Host (${error.code}).`;
        checks.push({
          id: 'host',
          status: 'fail',
          code: error.code,
          detail: error.message,
          hint:
            error.code === 'host-unauthorized'
              ? 'The Host is running but refused the login; check --token-file or the Host address.'
              : CONNECTION_HINT,
        });
      }
    }
  }

  const imProviderConflict =
    host !== undefined &&
    checks.some((check) => check.id === 'host' && check.status === 'ok') &&
    (await hasImProviderConflict(host));
  if (imProviderConflict)
    checks.push({
      id: 'im-provider',
      status: 'warn',
      code: 'standalone-im-provider-conflict',
      detail: IM_PROVIDER_CONFLICT,
      hint: IM_PROVIDER_RECOVERY,
    });

  if (host !== undefined && source === 'host') {
    try {
      checks.push(updateCheck(await host.rpc('updateRun', {})));
    } catch (error) {
      checks.push({
        id: 'last-update',
        status: 'skip',
        code: error instanceof CliLiveError ? error.code : 'update-status-unavailable',
      });
    }
  } else
    checks.push({
      id: 'last-update',
      status: 'skip',
      code: 'host-required',
      hint: 'The update record lives in the running Host.',
    });

  if (errors === undefined) {
    try {
      errors = readLogsOffline({ filter: 'error', since, limit: DOCTOR_ERROR_LIMIT }, values, io);
    } catch (error) {
      if (!(error instanceof CliLiveError)) throw error;
      checks.push({
        id: 'log',
        status: error.code === 'not-found' ? 'warn' : 'fail',
        code: error.code,
        detail: error.message,
      });
    }
  }
  if (errors !== undefined) {
    const completeness = errors.completeness;
    if (completeness?.['primary'] === 'unavailable') {
      checks.push({
        id: 'log',
        status: 'warn',
        code: existsSync(dshHome) ? 'log-unavailable' : 'not-found',
        source,
        completeness,
        hint: 'Export diagnostics to inspect retained health evidence; the error count is unavailable.',
      });
      errors = undefined;
    } else
      checks.push({
        id: 'log',
        status: completeness?.['status'] === 'partial' ? 'warn' : 'ok',
        ...(completeness?.['status'] === 'partial' ? { code: 'partial-evidence' } : {}),
        source,
        ...(completeness === undefined ? {} : { completeness }),
      });
  }

  const offline = source === 'offline';
  const scope = followUpScope(values, offline);
  const report = doctorReport({
    checks,
    errors,
    source,
    ...(fallback === undefined || !offline ? {} : { fallback }),
    environment: {
      ...environment,
      version: runningTobsVersion ?? environment.version,
      ...(runningDshVersion === undefined ? {} : { dshVersion: runningDshVersion }),
    },
    checkedAt: now(),
    next: [
      `diagnostic-logs --kind error --limit 100${scope}`,
      `diagnostic-logs-export --out tobs-logs.zip${scope}`,
      `bug-report --title "${imProviderConflict ? 'Standalone IM Provider conflict' : 'Tobs Client connection failure'}" --out tobs-diagnostics.zip${scope}`,
      'Copy analysisPrompt from this report, or rerun doctor with the same options and pipe to jq -r .analysisPrompt.',
    ],
    guide: DOCTOR_GUIDE,
  });
  return {
    ...report,
    analysisPrompt: connectionAnalysisPrompt({
      failure:
        [connectionFailure, imProviderConflict ? IM_PROVIDER_CONFLICT : undefined]
          .filter(Boolean)
          .join(' ') ||
        (errors?.entries.some((entry) => entry.code === 'activity-reconnecting')
          ? 'The Client recorded an Activity reconnect in the last 24 hours.'
          : 'The user reported a Client connection problem.'),
      versions: report.versions,
      logs: errors?.entries ?? [],
    }),
  };
}
