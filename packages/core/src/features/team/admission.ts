import { RemoteError, type PeerScope } from '@deepseek-ai/dsh-typert-protocol';
import { collectAdmission } from '../../humans/call-admission.js';
import { humanContext, type HumanContext } from '../../humans/context.js';
import {
  MEMBER_AUTHORITY_CHANGE_METHODS,
  MEMBER_SELF_ENDING_METHODS,
} from '../../team/member-methods.js';
import type { TeamService } from '../../team/service.js';
import { TeamError } from '../../team-policy/error.js';
import { channelDenial } from './member-remote-policy.js';

type Remote = { endpoint: string; args: Record<string, unknown> };

export class CallerRefused extends TeamError {}

const methodOf = (endpoint: string): string => endpoint.split('/').at(-1) ?? '';

export function admitCaller(
  team: TeamService,
  peer: PeerScope,
  method = '',
  refusal: () => string = () => 'credentials-invalid',
): void {
  try {
    team.assertCall(peer.principal, method);
  } catch (error) {
    if (error instanceof TeamError && error.code === 'credentials-invalid')
      throw new CallerRefused(refusal());
    throw error;
  }
}

function admitResource(team: TeamService, human: HumanContext, { endpoint, args }: Remote): void {
  const reason = channelDenial(team, human, methodOf(endpoint), args);
  if (reason !== undefined)
    throw new RemoteError(
      'remote-access/denied' as RemoteError['code'],
      `remote access: ${endpoint}: access denied (${reason})`,
      { action: endpoint, reason },
    );
}

export async function admittedCall<T>(
  team: TeamService,
  peer: PeerScope,
  remote: Remote,
  invoke: () => Promise<T>,
  refusal?: () => string,
): Promise<T> {
  if (peer.principal.kind !== 'botharness-member') return invoke();
  const { outcome, recheck } = await collectAdmission(peer.principal.humanId, invoke);
  const method = methodOf(remote.endpoint);
  const applied = outcome.status === 'fulfilled';
  if (!applied || !MEMBER_SELF_ENDING_METHODS.has(method)) admitCaller(team, peer, method, refusal);
  if (!applied || !MEMBER_AUTHORITY_CHANGE_METHODS.has(method)) {
    admitResource(team, humanContext(peer.principal.humanId), remote);
    recheck();
  }
  if (!applied) throw outcome.reason;
  return outcome.value;
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export function streamRemote(endpoint: string, payload: unknown): Remote {
  return { endpoint, args: record(record(payload)['args']) };
}

export function admittedEvent(
  team: TeamService,
  peer: PeerScope,
  remote: Remote,
  value: unknown,
): { value: unknown } | undefined {
  if (peer.principal.kind !== 'botharness-member') return { value };
  const human = humanContext(peer.principal.humanId);
  const method = methodOf(remote.endpoint);
  admitCaller(team, peer, method);
  admitResource(team, human, remote);
  const frame = record(value);
  if (method === 'followActivity') {
    const snapshot = record(frame['snapshot']);
    const bots = snapshot['bots'];
    if (!Array.isArray(bots) || bots.length === 0) return { value };
    const owned = team.bots.ownedSlugs(human);
    const kept = bots.filter((bot) => owned.has(text(record(bot)['slug'])));
    return {
      value:
        kept.length === bots.length ? value : { ...frame, snapshot: { ...snapshot, bots: kept } },
    };
  }
  if (method !== 'followRoster') return { value };
  if (frame['type'] === 'latest')
    return team.channelAccess.canRead(human, text(frame['channelId']), true)
      ? { value }
      : undefined;
  const placements = frame['placements'];
  if (Array.isArray(placements) && placements.length > 0) {
    const known = new Map<string, boolean>();
    const kept = placements.filter((placement) => {
      const id = text(record(placement)['channelId']);
      if (!known.has(id)) known.set(id, team.channelAccess.canKnow(human, id));
      return known.get(id);
    });
    if (kept.length === placements.length) return { value };
    return kept.length === 0 && frame['type'] === 'purged'
      ? undefined
      : { value: { ...frame, placements: kept } };
  }
  if (frame['type'] === 'skills') {
    const change = record(frame['change']);
    const ids = Array.isArray(change['channelIds']) ? change['channelIds'] : [];
    const kept = ids.filter((id) => team.channelAccess.canRead(human, text(id), true));
    if (kept.length === ids.length) return { value };
    return kept.length === 0
      ? undefined
      : { value: { ...frame, change: { channelIds: kept, botSlugs: [] } } };
  }
  return { value };
}
