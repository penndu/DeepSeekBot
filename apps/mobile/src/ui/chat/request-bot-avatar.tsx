import type { HostClient } from '@botharness/host-client/client';
import { useFocusedSnapshot } from '../../host/use-focused-snapshot';
import { BotPortrait } from '../bot-avatar';
import type { ApprovalCardPort } from './approval-card';
import type { ApprovalPresetPort } from './approval-preset';
import { useMarkSize, type RequestAsker } from './request-mark';

export function RequestBotAvatar({ client, slug }: { client: HostClient; slug: string }) {
  const bot = useFocusedSnapshot(client).roster?.bots.find((entry) => entry.slug === slug);
  const size = useMarkSize();
  return bot === undefined ? null : <BotPortrait bot={bot} size={size} />;
}

export function requestAsker(client: HostClient, slug: string, name: string): RequestAsker {
  return { name, avatar: <RequestBotAvatar client={client} slug={slug} /> };
}

export function askedBy(
  client: HostClient,
  slug: string,
  name: string,
  ports: { approval: ApprovalCardPort; preset: ApprovalPresetPort },
) {
  return { port: ports.approval, preset: ports.preset, asker: requestAsker(client, slug, name) };
}
