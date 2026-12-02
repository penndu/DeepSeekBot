import { useRef, useState, type ReactElement } from 'react';

import { createBrowserUuid } from '@botharness/host-protocol/browser-uuid';

import {
  channelRemovalRefusal,
  readRemovableHumans,
  removeChannelHuman,
  type LeavingBot,
  type RemovableHumans,
} from '@botharness/host-client/channel-human-removal';
import { bridgeHost, type BridgeCall } from './bridge.js';
import { ConfirmDialog } from './ds/form-dialog.js';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';

const NONE: RemovableHumans = new Map();

export function channelRemovalErrorKey(error: unknown): BotHarnessKey {
  const refusal = channelRemovalRefusal(error);
  return refusal === undefined
    ? 'channelRemove.failed'
    : (`channelRemove.refused.${refusal}` as BotHarnessKey);
}

export function useRemovableHumans(
  call: BridgeCall | undefined,
  channelId: string | undefined,
  humanIds: readonly string[],
) {
  const [removable, setRemovable] = useState<RemovableHumans>(NONE);
  const [revision, setRevision] = useState(0);
  const key = humanIds.join('\n');
  const mount = useMountedResource<HTMLSpanElement>(() => {
    setRemovable(NONE);
    if (call === undefined || channelId === undefined || humanIds.length < 2) return;
    let live = true;
    readRemovableHumans(bridgeHost(call), channelId, humanIds).then(
      (next) => {
        if (live) setRemovable(next);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [call, channelId, key, revision]);
  return { mount, removable, refresh: () => setRevision((value) => value + 1) };
}

export function RemoveHumanDialog({
  call,
  channelId,
  human,
  bots,
  t,
  onClose,
  onRemoved,
}: {
  call: BridgeCall;
  channelId: string;
  human: { humanId: string; name: string };
  bots: readonly LeavingBot[];
  t: BotHarnessTranslate;
  onClose(): void;
  onRemoved(): void;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BotHarnessKey>();
  const operation = useRef(`remove-${createBrowserUuid()}`);
  const confirm = (): void => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    removeChannelHuman(bridgeHost(call), channelId, human.humanId, operation.current).then(
      () => {
        setBusy(false);
        onRemoved();
      },
      (failure: unknown) => {
        setBusy(false);
        setError(channelRemovalErrorKey(failure));
      },
    );
  };
  return (
    <ConfirmDialog
      title={t('channelRemove.title', { name: human.name })}
      description={t('channelRemove.body')}
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      confirmLabel={t('channelRemove.confirm')}
      busy={busy}
      error={error === undefined ? undefined : t(error)}
      onCancel={() => {
        if (!busy) onClose();
      }}
      onConfirm={confirm}
    >
      {bots.length === 0 ? null : (
        <div data-channel-remove-bots="">
          <p>{t('channelRemove.bots')}</p>
          <ul>
            {bots.map((bot) => (
              <li key={bot.slug}>{bot.displayName}</li>
            ))}
          </ul>
        </div>
      )}
    </ConfirmDialog>
  );
}
