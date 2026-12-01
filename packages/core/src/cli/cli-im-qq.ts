import { setTimeout as delay } from 'node:timers/promises';
import { readQqProvisioning } from '@botharness/host-client/messaging';
import { CliLiveError } from './cli-live-error.js';

const prefix = 'qq-qr-';
const active = ['starting', 'pending', 'refreshing', 'connecting'];

export function isQqAuthorizationCommand(command: string, target: string): boolean {
  return (
    (command === 'im-authorize' && target === 'qq') ||
    ((command === 'pairing-status' || command === 'im-cancel') && target.startsWith(prefix))
  );
}

export async function runQqAuthorization(
  { command, target, wait }: { command: string; target: string; wait: boolean },
  rpc: (method: string, args: Record<string, unknown>) => Promise<unknown>,
  signal: AbortSignal,
) {
  const invoke = (method: string, payload: Record<string, unknown>) =>
    rpc('dsh-im/qq', { method, payload });
  const start = command === 'im-authorize';
  const attemptId = start ? undefined : target.slice(prefix.length);
  try {
    const method = start
      ? 'provision.begin'
      : command === 'im-cancel'
        ? 'provision.cancel'
        : 'provision.poll';
    let attempt = readQqProvisioning(
      await invoke(method, attemptId ? { attemptId } : { locale: 'zh-CN' }),
      attemptId,
    );
    while (wait && active.includes(attempt.status)) {
      await delay(attempt.pollIntervalMs, undefined, { signal });
      attempt = readQqProvisioning(
        await invoke('provision.poll', { attemptId: attempt.attemptId }),
        attempt.attemptId,
      );
    }
    const id = prefix + attempt.attemptId;
    return {
      authorization: {
        ...attempt,
        attemptId: id,
        platform: 'qq',
        next: active.includes(attempt.status)
          ? ['Scan the QR code with QQ before it expires.', `Poll pairing-status ${id} --wait.`]
          : attempt.status === 'connected'
            ? ['Bind the connected account with im-bind.']
            : [
                'Open desktop Settings › IM Bots › QQ. If setup still fails, export a diagnostics bundle.',
              ],
      },
    };
  } catch {
    throw new CliLiveError(
      signal.aborted ? 'authorization-timeout' : 'setup-failed',
      'Check the existing QQ attempt or open desktop Settings › IM Bots › QQ. If setup still fails, export a diagnostics bundle.',
    );
  }
}
