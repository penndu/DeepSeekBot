import type { ChildProcess } from 'node:child_process';

export const ENGINE_PROCESS_GROUP = process.platform !== 'win32';

type Kill = (signal?: NodeJS.Signals | number) => boolean;

const live = new Set<ChildProcess>();
const ownKill = new WeakMap<ChildProcess, Kill>();

let warned = false;
function warnOnce(error: unknown): void {
  if (warned) return;
  warned = true;
  process.emitWarning(`Engine process cleanup failed: ${String(error)}`, 'EngineCleanup');
}

function exited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

export function signalEngineGroup(child: ChildProcess, signal: NodeJS.Signals | number): boolean {
  const { pid } = child;
  if (pid === undefined) return false;
  const kill = ownKill.get(child) ?? ((value) => child.kill(value));
  try {
    return process.kill(-pid, signal);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ESRCH') return false;
    if (code === 'EPERM' && (signal === 0 || exited(child))) return false;
    if (code !== 'EPERM') warnOnce(error);
    if (exited(child) || signal === 0) return false;
    try {
      return kill(signal);
    } catch (fallback) {
      warnOnce(fallback);
      return false;
    }
  }
}

function killAllOnExit(): void {
  for (const child of live) signalEngineGroup(child, 'SIGKILL');
}

export function ownEngineProcessGroup<T extends ChildProcess>(child: T): T {
  if (!ENGINE_PROCESS_GROUP || child.pid === undefined || ownKill.has(child)) return child;
  ownKill.set(child, child.kill.bind(child));
  child.kill = (signal: NodeJS.Signals | number = 'SIGTERM') => signalEngineGroup(child, signal);
  if (live.size === 0) process.once('exit', killAllOnExit);
  live.add(child);
  child.once('exit', () => {
    live.delete(child);
    if (live.size === 0) process.off('exit', killAllOnExit);
  });
  return child;
}
