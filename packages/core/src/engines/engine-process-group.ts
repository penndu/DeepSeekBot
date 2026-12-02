import { execFile, execFileSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const ENGINE_PROCESS_GROUP = process.platform !== 'win32';
const WINDOWS = process.platform === 'win32';

type Kill = (signal?: NodeJS.Signals | number) => boolean;

const live = new Set<ChildProcess>();
const ownKill = new WeakMap<ChildProcess, Kill>();

interface EngineGroupRecord {
  pgid: number;
  argv0: string;
}

let recordPath: string | undefined;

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

export function killWindowsTree(pid: number, fallback: () => void): Promise<void> {
  return new Promise((resolve) => {
    execFile(
      'taskkill',
      ['/PID', String(pid), '/T', '/F'],
      { shell: false, windowsHide: true },
      (error) => {
        if (error) {
          try {
            fallback();
          } catch (failure) {
            warnOnce(failure);
          }
        }
        resolve();
      },
    );
  });
}

function stopWindowsTree(child: ChildProcess, signal: NodeJS.Signals | number): boolean {
  const kill = ownKill.get(child) ?? ((value) => child.kill(value));
  if (signal === 0) return kill(0);
  if (child.pid === undefined || exited(child)) return false;
  void killWindowsTree(child.pid, () => kill(signal));
  return true;
}

function killAllOnExit(): void {
  for (const child of live) {
    if (!WINDOWS) signalEngineGroup(child, 'SIGKILL');
    else if (!exited(child)) ownKill.get(child)?.('SIGKILL');
  }
}

function persistGroups(): void {
  if (recordPath === undefined) return;
  const records: EngineGroupRecord[] = [...live].flatMap((child) =>
    child.pid === undefined
      ? []
      : [{ pgid: child.pid, argv0: child.spawnargs[0] ?? child.spawnfile }],
  );
  try {
    mkdirSync(dirname(recordPath), { recursive: true });
    const temporary = `${recordPath}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(records)}\n`, { mode: 0o600 });
    renameSync(temporary, recordPath);
  } catch (error) {
    warnOnce(error);
  }
}

function readGroups(path: string): EngineGroupRecord[] {
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry: unknown) => {
      const record = entry as Partial<EngineGroupRecord> | null;
      return record !== null &&
        typeof record === 'object' &&
        Number.isInteger(record.pgid) &&
        (record.pgid ?? 0) > 1 &&
        typeof record.argv0 === 'string' &&
        record.argv0 !== ''
        ? [{ pgid: record.pgid!, argv0: record.argv0 }]
        : [];
    });
  } catch {
    return [];
  }
}

export interface EngineGroupReaper {
  groupAlive(pgid: number): boolean;
  commandOf(pid: number): string | undefined;
  killGroup(pgid: number): void;
}

const systemReaper: EngineGroupReaper = {
  groupAlive: (pgid) => {
    try {
      process.kill(-pgid, 0);
      return true;
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'EPERM';
    }
  },
  commandOf: (pid) => {
    try {
      const command = execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], {
        encoding: 'utf8',
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      return command === '' ? undefined : command;
    } catch {
      return undefined;
    }
  },
  killGroup: (pgid) => {
    try {
      process.kill(-pgid, 'SIGKILL');
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ESRCH' && code !== 'EPERM') warnOnce(error);
    }
  },
};

export function reapEngineGroups(path: string, reaper: EngineGroupReaper = systemReaper): number[] {
  if (!ENGINE_PROCESS_GROUP) return [];
  const reaped: number[] = [];
  for (const { pgid, argv0 } of readGroups(path)) {
    if (pgid === process.pid || pgid === process.ppid || !reaper.groupAlive(pgid)) continue;
    const leader = reaper.commandOf(pgid);
    if (leader !== undefined && leader !== argv0 && !leader.startsWith(`${argv0} `)) continue;
    reaper.killGroup(pgid);
    reaped.push(pgid);
  }
  return reaped;
}

export function recordEngineGroups(path: string, reaper?: EngineGroupReaper): number[] {
  if (!ENGINE_PROCESS_GROUP) return [];
  const reaped = reapEngineGroups(path, reaper);
  recordPath = path;
  persistGroups();
  return reaped;
}

export function ownEngineProcessGroup<T extends ChildProcess>(child: T): T {
  if (child.pid === undefined || ownKill.has(child)) return child;
  ownKill.set(child, child.kill.bind(child));
  child.kill = (signal: NodeJS.Signals | number = 'SIGTERM') =>
    WINDOWS ? stopWindowsTree(child, signal) : signalEngineGroup(child, signal);
  if (live.size === 0) process.once('exit', killAllOnExit);
  live.add(child);
  if (!WINDOWS) persistGroups();
  child.once('exit', () => {
    live.delete(child);
    if (live.size === 0) process.off('exit', killAllOnExit);
    if (!WINDOWS) persistGroups();
  });
  return child;
}
