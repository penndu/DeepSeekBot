import { useRef, useState } from 'react';

import type { ApprovalChoice, DecisionResult } from '@botharness/host-client/requests';
import type { ImConnectPlatform } from '@botharness/host-client/shared/im-connect';
import type {
  WireImConnectAccount,
  WireImConnectAccountResult,
} from '@botharness/host-protocol/wire';
import { confirmAppDialog, showActionMenu } from '../primitives/app-dialog';
import type { DialogAction } from '../primitives/dialog-state';
import { Button } from '../primitives/button';
import { useStrings } from '../strings';
import { CardButtons, CardNote } from './action-card';

export type ImConnectAccounts = Extract<WireImConnectAccountResult, { kind: 'accounts' }>;

export interface ImConnectPort {
  accounts(): Promise<ImConnectAccounts>;
  use(id: string, confirmMove?: true): Promise<DecisionResult>;
  reconnect(id: string): Promise<ImConnectAccounts>;
}

type MenuAction = DialogAction & { icon: NonNullable<DialogAction['icon']> };
type Moving = Extract<WireImConnectAccount, { state: 'bound-elsewhere' }>;

export function ImConnectActions({
  platform,
  port,
  decision,
  connect,
  reject,
  ended,
  fail,
}: {
  platform: ImConnectPlatform;
  port: ImConnectPort | undefined;
  decision: ApprovalChoice | undefined;
  connect(id: string, confirmMove?: true): Promise<boolean>;
  reject(): void;
  ended(): Promise<boolean>;
  fail(text: string | undefined): void;
}) {
  const t = useStrings();
  const name = t.imApps.platform(platform);
  const [loading, setLoading] = useState(false);
  const [guided, setGuided] = useState(false);
  const [reuseUnavailable, setReuseUnavailable] = useState(false);
  const retry = useRef(false);
  const working = useRef(false);

  const run = async (work: (host: ImConnectPort) => Promise<void>, failure: () => string) => {
    if (port === undefined || working.current || decision !== undefined) return;
    working.current = true;
    setLoading(true);
    fail(undefined);
    try {
      await work(port);
    } catch {
      const message = failure();
      if (!(await ended())) fail(message);
    } finally {
      working.current = false;
      setLoading(false);
    }
  };

  const move = async (account: Moving) => {
    if (
      await confirmAppDialog(
        t.chatPlatform.moveTitle(account.name),
        t.chatPlatform.moveWarning(account.name, account.botName),
        t.chatPlatform.confirmMove,
      )
    )
      await connect(account.id, true);
  };

  const reconnect = (id: string) =>
    run(
      async (host) => {
        const fresh = await host.reconnect(id);
        retry.current = false;
        pick(fresh);
      },
      () => {
        retry.current = true;
        return t.chatPlatform.reconnectFailed;
      },
    );

  const choice = (account: WireImConnectAccount): MenuAction => {
    switch (account.state) {
      case 'bound-elsewhere':
        return {
          text: t.chatPlatform.moveAccount(account.name, account.botName),
          icon: 'join',
          onPress: () => move(account),
        };
      case 'disconnected':
        return {
          text: t.chatPlatform.reconnect(account.name),
          icon: 'retry',
          onPress: () => reconnect(account.id),
        };
      case 'reconnect-only':
        return {
          text: t.chatPlatform.reconnectSaved,
          icon: 'retry',
          onPress: () => reconnect(account.id),
        };
      case 'available':
      case 'bound-here':
        return {
          text: t.chatPlatform.useAccount(account.name),
          icon: 'person',
          onPress: () => connect(account.id),
        };
    }
  };

  const pick = (list: ImConnectAccounts) => {
    setReuseUnavailable(list.reuseUnavailable);
    const usable = list.choices.some(
      (account) => account.state !== 'disconnected' && account.state !== 'reconnect-only',
    );
    const actions = list.choices.map(choice);
    if (retry.current || list.reuseUnavailable || usable)
      actions.push({
        text: retry.current ? t.chatPlatform.reauthorize : t.chatPlatform.connectNew,
        icon: 'plus',
        onPress: () => setGuided(true),
      });
    showActionMenu(t.chatPlatform.pick(name), actions);
  };

  const begin = () =>
    run(
      async (host) => {
        const list = await host.accounts();
        const bound = list.choices.find((account) => account.state === 'bound-here');
        if (bound && list.choices.length === 1 && !list.reuseUnavailable) {
          await connect(bound.id);
          return;
        }
        if (list.choices.length > 0) {
          pick(list);
          return;
        }
        setReuseUnavailable(list.reuseUnavailable);
        if (guided) fail(t.chatPlatform.stillMissing(name));
        else setGuided(true);
      },
      () => t.chatPlatform.listFailed,
    );

  const busy = decision !== undefined;
  return (
    <>
      {port === undefined ? (
        <CardNote testID="im-connect-elsewhere">{t.chatPlatform.connectOnComputer}</CardNote>
      ) : null}
      {reuseUnavailable ? <CardNote>{t.chatPlatform.reuseUnavailable}</CardNote> : null}
      {guided ? (
        <CardNote testID="im-connect-guide" live>
          {t.chatPlatform.guide(name)}
        </CardNote>
      ) : null}
      <CardButtons stack>
        {port === undefined ? null : (
          <Button
            label={guided ? t.chatPlatform.checkAgain : t.chatPlatform.connect(name)}
            testID="im-connect-start"
            variant="card-solid"
            tone="primary"
            disabled={busy || loading}
            busy={loading || decision === 'allowed-once'}
            onPress={() => void begin()}
          />
        )}
        <Button
          label={t.chatPlatform.notNow}
          testID="approval-deny"
          variant="card-solid"
          disabled={busy || loading}
          busy={decision === 'rejected'}
          onPress={reject}
        />
      </CardButtons>
    </>
  );
}
