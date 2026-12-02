import { readChannel } from './channel-management';
import { answer, record, text, type HostCall } from './host-answer';
import { readTeamMode } from './people';

export interface LeavingBot {
  readonly slug: string;
  readonly displayName: string;
}

export type RemovableHumans = ReadonlyMap<string, readonly LeavingBot[]>;

export const CHANNEL_REMOVAL_REFUSALS = [
  'channel-not-private',
  'channel-self-removal',
  'owner-protected',
  'member-not-found',
  'permission-required',
  'operation-key-conflict',
  'channel-not-found',
  'channel-member-removed',
] as const;

export type ChannelRemovalRefusal = (typeof CHANNEL_REMOVAL_REFUSALS)[number];

const PROBE_LIMIT = 100;

export function channelRemovalRefusal(error: unknown): ChannelRemovalRefusal | undefined {
  const code = record(error)?.['code'];
  return (CHANNEL_REMOVAL_REFUSALS as readonly unknown[]).includes(code)
    ? (code as ChannelRemovalRefusal)
    : undefined;
}

function isPreview(value: unknown): value is { humanId: string; bots: LeavingBot[] } {
  const row = record(value);
  return (
    text(row?.['humanId']) &&
    Array.isArray(row['bots']) &&
    row['bots'].every((bot: unknown) => {
      const entry = record(bot);
      return text(entry?.['slug']) && text(entry['displayName']);
    })
  );
}

export async function previewChannelHumanRemoval(
  host: HostCall,
  channelId: string,
  humanId: string,
): Promise<readonly LeavingBot[]> {
  return answer(
    await host.call('channelHumanRemovalPreview', { channelId, humanId }),
    isPreview,
    'channelHumanRemovalPreview',
  ).bots.map(({ slug, displayName }) => ({ slug, displayName }));
}

export async function removeChannelHuman(
  host: HostCall,
  channelId: string,
  humanId: string,
  operationKey: string,
): Promise<void> {
  await host.call('channelHumanRemove', { channelId, humanId, operationKey });
}

export async function readRemovableHumans(
  host: HostCall,
  channelId: string,
  humanIds: readonly string[],
): Promise<RemovableHumans> {
  const [team, view] = await Promise.all([readTeamMode(host), readChannel(host, channelId)]);
  const self = team.viewer.humanId;
  const role = view['role'];
  const manages =
    role === 'owner' || role === 'admin' || (team.viewer.owner && humanIds.includes(self));
  if (!team.enabled || record(view['visibility'])?.['kind'] !== 'private' || !manages)
    return new Map();
  const targets = humanIds.filter((humanId) => humanId !== self).slice(0, PROBE_LIMIT);
  const previews = await Promise.all(
    targets.map((humanId) =>
      previewChannelHumanRemoval(host, channelId, humanId).then(
        (bots) => [humanId, bots] as const,
        () => undefined,
      ),
    ),
  );
  return new Map(previews.filter((entry) => entry !== undefined));
}
