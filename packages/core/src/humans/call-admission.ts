import { AsyncLocalStorage } from 'node:async_hooks';
import type { HumanContext } from './context.js';

interface CallAdmission {
  readonly humanId: string;
  readonly checks: Map<string, () => void>;
  open: boolean;
}

const calls = new AsyncLocalStorage<CallAdmission>();

export function recordAdmission(human: HumanContext, key: string, check: () => void): void {
  const call = calls.getStore();
  if (call?.open && call.humanId === human.humanId && human.caller !== 'bot')
    call.checks.set(key, check);
}

export async function collectAdmission<T>(
  humanId: string,
  invoke: () => Promise<T>,
): Promise<{ outcome: PromiseSettledResult<T>; recheck: () => void }> {
  const call: CallAdmission = { humanId, checks: new Map(), open: true };
  const [outcome] = await Promise.allSettled([calls.run(call, invoke)]);
  call.open = false;
  return {
    outcome,
    recheck() {
      for (const check of call.checks.values()) check();
    },
  };
}
