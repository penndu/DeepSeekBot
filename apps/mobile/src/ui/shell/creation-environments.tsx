import { shownHostName } from '@botharness/host-client/ui/design/host-look';

import { botCreationTargets } from '../../host/bot-creation-targets';
import type { HostAvailability } from '../../host/host-availability';
import { hostUnavailable } from '../../host/host-glance';
import { useHostSession } from '../../host/host-session';
import { hostLooks } from '../../host/native-host-look';
import { EnvironmentList } from '../primitives/environment-list';
import { useStrings } from '../strings';
import { hostDrawerRows, type HostDrawerRow } from './host-drawer-model';
import { useHostSections } from './host-sections';

export function CreationEnvironments({
  title,
  choices,
  value,
  disabled,
  onChange,
}: {
  title: string;
  choices: readonly HostAvailability[];
  value: string;
  disabled: boolean;
  onChange(hostId: string): void;
}) {
  const t = useStrings();
  const { hosts } = useHostSession();
  const named = hosts.map((host) => ({
    ...host,
    hostName: shownHostName(hostLooks.look(host.hostId), host.hostName),
  }));
  const rows = hostDrawerRows(
    named,
    undefined,
    Object.fromEntries(choices.map((choice) => [choice.hostId, { status: choice.status }])),
    { status: 'checking' },
  );
  const { online, offline, split } = useHostSections(rows);
  const targets = botCreationTargets(
    named.map((host) => ({ hostId: host.hostId, name: host.hostName })),
  );
  const options = (group: readonly HostDrawerRow[]) =>
    group.map((row) => {
      const status = row.glance.status;
      return {
        value: row.hostId,
        label: targets.find((target) => target.value === row.hostId)?.label ?? row.hostName,
        detail:
          status === 'online'
            ? t.hostOnline
            : status === 'offline'
              ? t.hostOffline
              : status === 'refused'
                ? t.hostRefused
                : t.hostChecking,
        disabled: hostUnavailable(status),
      };
    });
  const list = (heading: string, group: readonly HostDrawerRow[]) => (
    <EnvironmentList
      key={heading}
      title={heading}
      value={value}
      disabled={disabled}
      options={options(group)}
      onChange={onChange}
    />
  );
  return split ? (
    <>
      {online.length === 0 ? null : list(t.hostOnline, online)}
      {list(t.hostOffline, offline)}
    </>
  ) : (
    list(title, online)
  );
}
