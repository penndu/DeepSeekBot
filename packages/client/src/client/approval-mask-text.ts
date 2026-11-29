import type { BotHarnessKey } from './locale.js';

export function approvalStateKey(state: string): BotHarnessKey {
  if (state === 'pending') return 'approval.state.pending';
  if (state === 'rejected' || state === 'cancelled') return 'approval.state.declined';
  if (state === 'expired' || state === 'stopped') return 'approval.state.closed';
  return 'approval.state.done';
}

export function approvalDeciderShown({
  teamMode,
  deciderId,
  humanMembers,
}: {
  teamMode: boolean;
  deciderId: string;
  humanMembers: readonly { humanId: string }[];
}): boolean {
  if (!teamMode) return false;
  if (humanMembers.length > 1) return true;
  return humanMembers.length === 1 && humanMembers[0]!.humanId !== deciderId;
}
