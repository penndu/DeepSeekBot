import { Directory, File, Paths } from 'expo-file-system';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

import type { HostLook } from '@botharness/host-client/ui/design/host-look';
import { createHostLooks } from '@botharness/host-client/host-look';

const file = (): File => new File(Paths.document, 'deepseekbot-host-looks.json');

export const hostLooks = createHostLooks({
  async read() {
    const stored = file();
    if (!stored.exists) return undefined;
    return JSON.parse(await stored.text()) as unknown;
  },
  write(value) {
    const stored = file();
    if (!stored.exists) stored.create();
    stored.writeSync(JSON.stringify(value));
  },
  forgetLegacyImages() {
    try {
      const pictures = new Directory(Paths.document, 'host-looks');
      if (pictures.exists) pictures.delete();
    } catch {}
  },
});

export function useHostLook(hostId: string | undefined): HostLook {
  return useSyncExternalStore(
    hostLooks.subscribe,
    useCallback(() => hostLooks.look(hostId ?? ''), [hostId]),
  );
}

export function useHostLocalNames(hostIds: readonly string[]): readonly string[] {
  const key = JSON.stringify(hostIds);
  const names = useSyncExternalStore(
    hostLooks.subscribe,
    useCallback(
      () => JSON.stringify(hostIds.map((hostId) => hostLooks.look(hostId).name ?? '')),
      [key],
    ),
  );
  return JSON.parse(names) as string[];
}

export function useHostLooks(hostIds: readonly string[]): (hostId: string) => HostLook {
  const key = JSON.stringify(hostIds);
  const looks = useSyncExternalStore(
    hostLooks.subscribe,
    useCallback(() => JSON.stringify(hostIds.map((hostId) => hostLooks.look(hostId))), [key]),
  );
  return useMemo(() => {
    const list = JSON.parse(looks) as HostLook[];
    const byHost = new Map(hostIds.map((hostId, index) => [hostId, list[index]]));
    return (hostId: string) => byHost.get(hostId) ?? hostLooks.look(hostId);
  }, [looks, key]);
}
