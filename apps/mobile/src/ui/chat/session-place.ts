import type { HostIcon } from '@botharness/host-client/ui/design/host-look';
import type { HostSessionProject } from '@botharness/host-protocol/host-sessions';
import type { SessionEngine } from '@botharness/host-client/session-detail';
import { engineAccountLabel } from '@botharness/host-client/turn-target';
import { isEngineId } from '@botharness/host-protocol/subscription-engine';
import type { TurnTarget } from '@botharness/host-protocol/turn-target';

export type SessionPlace = {
  hostIcon: HostIcon;
  hostName: string;
  folder?: string;
  path?: string;
  engine?: string;
};

export function sessionEngineLabel(
  target: TurnTarget | undefined,
  engine: Pick<SessionEngine, 'engine' | 'account'> | undefined,
): string | undefined {
  if (target?.kind === 'engine') return engineAccountLabel(target.engine, target.account);
  if (target === undefined && engine !== undefined && isEngineId(engine.engine))
    return engineAccountLabel(engine.engine, engine.account);
  return undefined;
}

export function folderName(cwd: string): string {
  const trimmed = cwd.replace(/[\\/]+$/u, '');
  return trimmed.split(/[\\/]/u).findLast((part) => part !== '') ?? cwd;
}

export function sessionPlace({
  hostIcon,
  hostName,
  cwd,
  project,
  engine,
}: {
  hostIcon: HostIcon;
  hostName: string;
  cwd: string | undefined;
  project?: HostSessionProject | undefined;
  engine?: string | undefined;
}): SessionPlace {
  const host = { hostIcon, hostName, ...(engine === undefined ? {} : { engine }) };
  if (cwd === undefined || cwd === '') return host;
  const folder =
    project === undefined
      ? folderName(cwd)
      : [project.name, project.worktree].filter(Boolean).join(' · ');
  return { ...host, folder, path: cwd };
}

export function sessionPlaceLabel(title: string, place: SessionPlace | undefined): string {
  return [title, place?.hostName, place?.folder, place?.engine].filter(Boolean).join(', ');
}

export function breakablePath(path: string): string {
  return path.replace(/([\\/_-])(?=.)/gu, '$1\u200b');
}

export function breakableAddress(text: string): string {
  return text.replace(/[^\s<>()]+@[^\s<>()]+/gu, (address) =>
    address.replace(/([@._-])(?=.)/gu, '$1​'),
  );
}

export function sessionMenuHeader(title: string, place: SessionPlace | undefined): string {
  const path = place?.path === undefined ? undefined : breakablePath(place.path);
  return [title, place?.hostName, path, place?.engine].filter(Boolean).join('\n');
}
