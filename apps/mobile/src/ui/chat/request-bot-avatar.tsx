import type { ReactNode } from 'react';

import type { HostClient } from '@botharness/host-client/client';
import { useFocusedSnapshot } from '../../host/use-focused-snapshot';
import { BotPortrait } from '../bot-avatar';
import type { ApprovalCardPort } from './approval-card';
import type { ApprovalPresetPort } from './approval-preset';
import { useMarkSize, type RequestAsker } from './request-mark';

export function RequestBotAvatar({
  client,
  slug,
  join,
}: {
  client: HostClient;
  slug: string;
  join: ReactNode;
}) {
  const bot = useFocusedSnapshot(client).roster?.bots.find((entry) => entry.slug === slug);
  const size = useMarkSize();
  return bot === undefined ? null : (
    <>
      <BotPortrait bot={bot} size={size} />
      {join}
    </>
  );
}

export function requestAsker(client: HostClient, slug: string, name: string): RequestAsker {
  return {
    name,
    avatar: (join) => <RequestBotAvatar client={client} slug={slug} join={join} />,
  };
}

export function askedBy(
  client: HostClient,
  slug: string,
  name: string,
  ports: { approval: ApprovalCardPort; preset: ApprovalPresetPort },
) {
  return { port: ports.approval, preset: ports.preset, asker: requestAsker(client, slug, name) };
}
