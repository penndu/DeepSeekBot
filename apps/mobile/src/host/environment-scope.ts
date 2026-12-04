import { useCloudSnapshot } from '../cloud/native';
import { onlyEnvironment } from './conversation-environments';
import { useHostSession } from './host-session';
import { useConversationFilter } from './native-conversation-filter';

export function useOnlyEnvironment(): string | undefined {
  const { hosts } = useHostSession();
  const cloud = useCloudSnapshot();
  return onlyEnvironment(
    hosts.map((host) => host.hostId),
    cloud.error !== undefined || cloud.rows.some((row) => row.hasSession),
  );
}

export function useEnvironmentScope() {
  const [stored, setStored] = useConversationFilter();
  const only = useOnlyEnvironment();
  return [stored === 'all' ? (only ?? stored) : stored, setStored] as const;
}
