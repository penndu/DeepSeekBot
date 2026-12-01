import type { Unpairing } from '@botharness/host-client/pairing';
import { showAppDialog } from './primitives/app-dialog';
import { t } from './strings';

export function noticeHostKept(
  unpaired: { outcome: Promise<Unpairing> } | undefined,
  hostName: string,
): void {
  void unpaired?.outcome.then((outcome) => {
    if (outcome === 'revoked') return;
    showAppDialog(
      t.unpairHostKept(hostName),
      outcome === 'unconfirmed' ? t.unpairHostUnconfirmedDetail : t.unpairHostKeptDetail,
      [{ text: t.done }],
    );
  });
}
