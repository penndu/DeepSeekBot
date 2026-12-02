import { createHostClient } from '@botharness/host-client/client';
import type { SavedHost } from '@botharness/host-client/hosts';
import { nativeCarrier } from './native-carrier';
import { mobileTransportLog } from './mobile-transport-log';
import {
  decideFromNotification,
  type ApprovalChoice,
  type RequestRef,
} from '@botharness/host-client/requests';

export async function decideOverRoute(
  host: SavedHost,
  route: string,
  ref: RequestRef,
  outcome: ApprovalChoice,
) {
  return mobileTransportLog('notification-decision', async () => {
    const client = createHostClient({ ...host, routes: [route], carrier: nativeCarrier() });
    try {
      return await decideFromNotification(client, ref, outcome);
    } finally {
      client.stop();
    }
  });
}
