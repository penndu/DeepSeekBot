import type { HostIcon } from '@botharness/host-client/ui/design/host-look';
import type { HostSessionProject } from '@botharness/host-protocol/host-sessions';

export type SessionPlace = { hostIcon: HostIcon; hostName: string; folder?: string; path?: string };

export function folderName(cwd: string): string {
  const trimmed = cwd.replace(/[\\/]+$/u, '');
  return trimmed.split(/[\\/]/u).findLast((part) => part !== '') ?? cwd;
}

export function sessionPlace({
  hostIcon,
  hostName,
  cwd,
  project,
}: {
  hostIcon: HostIcon;
  hostName: string;
  cwd: string | undefined;
  project?: HostSessionProject | undefined;
}): SessionPlace {
  if (cwd === undefined || cwd === '') return { hostIcon, hostName };
  const folder =
    project === undefined
      ? folderName(cwd)
      : [project.name, project.worktree].filter(Boolean).join(' · ');
  return { hostIcon, hostName, folder, path: cwd };
}

export function sessionPlaceLabel(title: string, place: SessionPlace | undefined): string {
  return [title, place?.hostName, place?.folder].filter(Boolean).join(', ');
}

export function breakablePath(path: string): string {
  return path.replace(/([\\/_-])(?=.)/gu, '$1\u200b');
}

export function sessionMenuHeader(title: string, place: SessionPlace | undefined): string {
  const path = place?.path === undefined ? undefined : breakablePath(place.path);
  return [title, place?.hostName, path].filter(Boolean).join('\n');
}
