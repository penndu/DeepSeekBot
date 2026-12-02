import { useState, type ReactElement } from 'react';

import type { BridgeActions } from './actions.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import { SessionAccountChip } from './session-target-chip.js';

type OwnedSession = Awaited<ReturnType<BridgeActions['readSessions']>>[number];

export function NativeSessionAccount({
  botSlug,
  sessionId,
  readSessions,
  t,
}: {
  botSlug: string;
  sessionId: string;
  readSessions: BridgeActions['readSessions'];
  t: BotHarnessTranslate;
}): ReactElement {
  const [session, setSession] = useState<OwnedSession>();
  const mount = useMountedResource<HTMLSpanElement>(() => {
    let active = true;
    void readSessions(botSlug).then(
      (rows) => {
        if (active) setSession(rows.find((row) => row.sessionId === sessionId));
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [botSlug, sessionId, readSessions]);
  return (
    <>
      <span ref={mount} hidden aria-hidden="true" />
      {session?.sessionId !== sessionId ? null : (
        <SessionAccountChip target={session.currentTarget} engine={session.engine} folds t={t} />
      )}
    </>
  );
}
