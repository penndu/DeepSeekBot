import { hostLacksMethod, MethodRefused } from '@botharness/host-client/client-errors';
import type { HostClient } from '@botharness/host-client/client';

export type SessionHostFailure = {
  hostId: string;
  hostName: string;
  outdated: boolean;
  message: string;
  hostVersion?: string;
};

type FailedHost = {
  hostId: string;
  hostName: string;
  client: Partial<Pick<HostClient, 'getSnapshot'>>;
};

export class SessionHostsFailed extends Error {
  constructor(readonly failures: readonly SessionHostFailure[]) {
    super(failures[0]?.message ?? 'Session list unavailable');
  }
}

function lacksSessionList(error: unknown): boolean {
  return (
    hostLacksMethod(error) ||
    (error instanceof MethodRefused &&
      (error.code === 'gateway/method-not-found' || error.code === 'method-not-found'))
  );
}

export function sessionHostFailure(host: FailedHost, error: unknown): SessionHostFailure {
  const hostVersion = host.client.getSnapshot?.().compatibility?.hostVersion;
  const code = error instanceof MethodRefused ? `${error.code}: ` : '';
  return {
    hostId: host.hostId,
    hostName: host.hostName,
    outdated: lacksSessionList(error),
    message: code + (error instanceof Error ? error.message : String(error)),
    ...(hostVersion === undefined ? {} : { hostVersion }),
  };
}

export function settledFailures<T>(
  hosts: readonly FailedHost[],
  settled: readonly PromiseSettledResult<T>[],
): SessionHostFailure[] {
  return settled.flatMap((entry, index) =>
    entry.status === 'rejected' ? [sessionHostFailure(hosts[index]!, entry.reason)] : [],
  );
}

export function failuresOf(error: unknown): readonly SessionHostFailure[] {
  return error instanceof SessionHostsFailed ? error.failures : [];
}

type FailureStrings = {
  loadFailed: string;
  hostOutdated: string;
  hostsOutdated(names: string[]): string;
  outdatedReason: string;
  hostFailure(name: string, version: string | undefined, reason: string): string;
};

export function sessionFailureNotice(
  failures: readonly SessionHostFailure[],
  t: FailureStrings,
  showHost: boolean,
): { title: string; detail?: string } {
  if (failures.length === 0) return { title: t.loadFailed };
  const detail = failures
    .map((failure) =>
      t.hostFailure(
        failure.hostName,
        failure.hostVersion,
        failure.outdated ? t.outdatedReason : failure.message,
      ),
    )
    .join('\n');
  const title = failures.every((failure) => failure.outdated)
    ? showHost
      ? t.hostsOutdated(failures.map((failure) => failure.hostName))
      : t.hostOutdated
    : t.loadFailed;
  return { title, detail };
}
