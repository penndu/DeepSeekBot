import { readTeamMode } from '@botharness/host-client/people';
import {
  SETTINGS_SECTIONS,
  settingsAccessAllowed,
} from '@botharness/host-client/shared/settings-catalog';
import { CliLiveError } from './cli-live-error.js';

export const SETTINGS_CATALOG_COMMANDS = [
  {
    command: 'settings-catalog',
    description:
      'list every Settings page with its environment, the commands that read and write it, and whether this identity can change it; a member gets only the pages they can open (--as <member>, --client-id)',
  },
] as const;

export function isSettingsCatalogCommand(command: string): boolean {
  return command === 'settings-catalog';
}

type Host = {
  rpc(method: string, payload: Record<string, unknown>): Promise<unknown>;
  http(path: string): Promise<{ bytes: Uint8Array }>;
};

async function requireClient(host: Host, clientId: string): Promise<void> {
  const { bytes } = await host.http('/api/botharness/appearance-control');
  const answer = JSON.parse(new TextDecoder().decode(bytes)) as { clients?: { id: string }[] };
  if (!answer.clients?.some((client) => client.id === clientId))
    throw new CliLiveError(
      'appearance-client-stale',
      'That Client is not connected; list again with appearance-clients.',
    );
}

export async function runSettingsCatalogCommand(
  rest: string[],
  values: { as?: string; 'client-id'?: string },
  connect: () => Promise<Host>,
): Promise<unknown> {
  const clientId = values['client-id'];
  if (rest.length > 0) throw new CliLiveError('usage', 'settings-catalog takes no arguments.');
  if (clientId !== undefined && values.as !== undefined)
    throw new CliLiveError(
      'usage',
      'Use --client-id or --as: a Client belongs to the person who opened it.',
    );
  const host = await connect();
  if (clientId !== undefined) await requireClient(host, clientId);
  const { viewer: team } = await readTeamMode({
    call: (method, args = {}) => host.rpc(method, args),
  });
  if (values.as !== undefined && team.owner)
    throw new CliLiveError('as-command-unsupported', 'The Host did not answer as that member.');
  const viewer = { member: !team.owner, team };
  return {
    viewer: { humanId: team.humanId, owner: team.owner },
    sections: SETTINGS_SECTIONS.filter((section) =>
      settingsAccessAllowed(section.read, viewer),
    ).map((section) => ({
      id: section.id,
      environment: section.environment,
      ...(section.environment === 'device' && clientId !== undefined ? { clientId } : {}),
      ...(section.twin === undefined ? {} : { localPage: section.twin }),
      readPermission: section.read,
      writePermission: section.write,
      canWrite: settingsAccessAllowed(section.write, viewer),
      readWith: section.readWith,
      writeWith: section.writeWith,
    })),
  };
}
