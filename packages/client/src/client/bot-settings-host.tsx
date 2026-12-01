import type { ReactElement } from 'react';

import { useMessageHost } from './message-host.js';
import { remoteHosts, THIS_HOST } from './remote-hosts.js';
import { TargetName } from './target-name.js';
import { useThisHost } from './this-host.js';
import type { BotHarnessTranslate } from './locale.js';

export function BotOwningHost({ t }: { t: BotHarnessTranslate }): ReactElement {
  const host = useMessageHost();
  const here = useThisHost();
  if (host === undefined)
    return <TargetName hostId={here.id ?? THIS_HOST} name={here.name ?? t('remoteHosts.this')} />;
  const saved = remoteHosts()
    .getSnapshot()
    .hosts.find((entry) => entry.host.hostId === host.hostId)?.host;
  return <TargetName hostId={host.hostId ?? ''} name={saved?.hostName ?? ''} />;
}
