import type { HumanAttentionItem } from '@botharness/host-protocol/wire';
import { requestRef, type QuickApproval, type RequestRef } from '@botharness/host-client/requests';

const WAIT_MS = 5_000;

interface QuickApprovalSource<Client> {
  hostId: string;
  client: Client;
  items: readonly HumanAttentionItem[] | undefined;
}

export function createQuickApprovals<Client>(
  load: (client: Client, ref: RequestRef) => Promise<QuickApproval>,
  waitMs = WAIT_MS,
) {
  const known = new Map<string, QuickApproval | undefined>();
  const key = (hostId: string, item: HumanAttentionItem) => JSON.stringify([hostId, item.id]);
  const read = async (client: Client, item: HumanAttentionItem) => {
    const ref = requestRef(item);
    if (ref === undefined) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), waitMs);
    });
    return Promise.race([load(client, ref).catch(() => undefined), late]).finally(() =>
      clearTimeout(timer),
    );
  };
  return {
    async prepare(sources: () => readonly QuickApprovalSource<Client>[]): Promise<void> {
      for (;;) {
        const live = sources().flatMap(({ hostId, client, items }) =>
          (items ?? [])
            .filter((item) => item.kind === 'tool-approval')
            .map((item) => ({ id: key(hostId, item), client, item })),
        );
        const ids = new Set(live.map(({ id }) => id));
        for (const id of known.keys()) if (!ids.has(id)) known.delete(id);
        const missing = live.filter(({ id }) => !known.has(id));
        if (missing.length === 0) return;
        await Promise.all(
          missing.map(async ({ id, client, item }) => {
            known.set(id, await read(client, item));
          }),
        );
      }
    },
    get: (hostId: string, item: HumanAttentionItem) => known.get(key(hostId, item)),
  };
}
