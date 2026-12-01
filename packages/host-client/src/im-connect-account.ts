import type {
  WireImConnectAccount,
  WireImConnectAccountResult,
} from '@botharness/host-protocol/wire';
import { HostAnswerInvalid, record, type HostCall } from './host-answer';

export class ImConnectRecoveryError extends Error {
  constructor(
    readonly code: 'identity-stale' | 'reconnect-failed',
    message: string,
  ) {
    super(message);
  }
}

function isChoice(value: unknown): value is WireImConnectAccount {
  const row = record(value);
  if (
    !row ||
    typeof row.id !== 'string' ||
    typeof row.identity !== 'string' ||
    typeof row.name !== 'string'
  )
    return false;
  switch (row.state) {
    case 'available':
    case 'bound-here':
      return true;
    case 'bound-elsewhere':
      return typeof row.botName === 'string';
    case 'disconnected':
      return (
        typeof row.accountRef === 'string' &&
        (row.botName === undefined || typeof row.botName === 'string')
      );
    case 'reconnect-only':
      return typeof row.accountRef === 'string';
    default:
      return false;
  }
}

export async function imConnectAccount(
  host: HostCall,
  channelId: string,
  messageId: string,
  selection?: { id: string; confirmMove?: true },
): Promise<WireImConnectAccountResult> {
  const row = record(
    await host.call('imConnectAccount', {
      channelId,
      messageId,
      ...(selection === undefined ? {} : { selection }),
    }),
  );
  if (selection && row?.kind === 'accepted') return { kind: 'accepted' };
  if (
    !selection &&
    row?.kind === 'accounts' &&
    typeof row.platform === 'string' &&
    /^(qq|weixin|feishu|discord|slack)$/u.test(row.platform) &&
    typeof row.reuseUnavailable === 'boolean' &&
    Array.isArray(row.choices) &&
    row.choices.every(isChoice)
  )
    return {
      kind: 'accounts',
      platform: row.platform,
      choices: row.choices,
      reuseUnavailable: row.reuseUnavailable,
    };
  throw new HostAnswerInvalid('imConnectAccount returned an invalid answer.');
}

export async function reconnectImConnectAccount(
  host: HostCall,
  channelId: string,
  messageId: string,
  id: string,
): Promise<Extract<WireImConnectAccountResult, { kind: 'accounts' }>> {
  const listed = await imConnectAccount(host, channelId, messageId);
  if (listed.kind !== 'accounts') throw new HostAnswerInvalid('IM setup request unavailable.');
  const prior = listed.choices.find((row) => row.id === id);
  if (prior?.state !== 'disconnected' && prior?.state !== 'reconnect-only')
    throw new ImConnectRecoveryError('identity-stale', 'The listed IM account changed.');
  await host.call(`dsh-im/${listed.platform}`, {
    method: 'bot.reconnect',
    payload: { botId: prior.accountRef },
  });
  const fresh = await imConnectAccount(host, channelId, messageId);
  if (fresh.kind !== 'accounts') throw new HostAnswerInvalid('IM setup request unavailable.');
  const current = fresh.choices.find((row) => row.identity === prior.identity);
  if (prior.state === 'reconnect-only' && !current) return fresh;
  if (!current)
    throw new ImConnectRecoveryError('identity-stale', 'The listed IM account changed.');
  if (current.state === 'disconnected' || current.state === 'reconnect-only')
    throw new ImConnectRecoveryError('reconnect-failed', 'The IM account did not reconnect.');
  return fresh;
}
