import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { ScrollView } from 'react-native';

import {
  channelRemovalRefusal,
  removeChannelHuman,
  type LeavingBot,
} from '@botharness/host-client/channel-human-removal';
import type { HostCall } from '@botharness/host-client/host-answer';
import { space } from '../design/tokens';
import { Button } from '../primitives/button';
import { Text } from '../primitives/text';
import { useStrings } from '../strings';
import { Sheet, SheetActions, SheetCallout } from './sheet';

export function removalFailureText(
  copy: ReturnType<typeof useStrings>['personRemove'],
  failure: unknown,
): string {
  const refusal = channelRemovalRefusal(failure);
  return refusal === undefined ? copy.failed : copy.refused[refusal];
}

export function RemovePersonSheet({
  host,
  channelId,
  person,
  bots,
  onClose,
  onRemoved,
}: {
  host: HostCall;
  channelId: string;
  person: { humanId: string; displayName: string };
  bots: readonly LeavingBot[];
  onClose(): void;
  onRemoved(): void;
}) {
  const t = useStrings();
  const copy = t.personRemove;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const operation = useRef(`remove-${randomUUID()}`);
  const title = copy.title(person.displayName);
  const confirm = () => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    removeChannelHuman(host, channelId, person.humanId, operation.current).then(
      () => {
        setBusy(false);
        onRemoved();
      },
      (failure: unknown) => {
        setBusy(false);
        setError(removalFailureText(copy, failure));
      },
    );
  };
  return (
    <Sheet
      visible
      label={title}
      title={title}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <ScrollView
        nestedScrollEnabled
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: space.x5, gap: space.x3 }}
      >
        <Text>{copy.body}</Text>
        {bots.length === 0 ? null : (
          <>
            <Text variant="support" tone="muted">
              {copy.bots}
            </Text>
            {bots.map((bot) => (
              <Text key={bot.slug} testID={`remove-person-bot-${bot.slug}`}>
                {bot.displayName}
              </Text>
            ))}
          </>
        )}
      </ScrollView>
      {error === undefined ? null : <SheetCallout tone="danger">{error}</SheetCallout>}
      <SheetActions>
        <Button label={t.cancel} on="sheet" disabled={busy} onPress={onClose} />
        <Button
          label={copy.confirm}
          testID="remove-person-confirm"
          tone="danger"
          on="sheet"
          busy={busy}
          disabled={busy}
          onPress={confirm}
        />
      </SheetActions>
    </Sheet>
  );
}
