import { spawn, type ChildProcess } from 'node:child_process';
import { setMaxListeners } from 'node:events';

const TERM_GRACE_MS = 250;
const COMMAND_TIMEOUT_MS = 3000;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const TAILSCALE_APP = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';

export const TAILSCALE_BINARIES = ['tailscale', TAILSCALE_APP];

export type RunTailscale = (
  file: string,
  args: readonly string[],
  options?: { timeoutMs?: number },
) => Promise<string>;

interface Lifetime {
  done: Promise<void>;
  stop(): Promise<void>;
}

const lifetimes = new WeakMap<ChildProcess, Lifetime>();
const active = new Set<() => void>();

let warned = false;
function warnOnce(error: unknown): void {
  if (warned) return;
  warned = true;
  process.emitWarning(`Tailscale command cleanup failed: ${String(error)}`, 'TailscaleCleanup');
}

function killOnExit(): void {
  for (const kill of active) kill();
}

export function tailscaleLifetime(child: ChildProcess): Lifetime {
  return track(child, false);
}

function track(child: ChildProcess, group: boolean): Lifetime {
  const existing = lifetimes.get(child);
  if (existing) return existing;

  const grouped = group && process.platform !== 'win32';
  const signal = (signal: NodeJS.Signals | 0): boolean => {
    if (child.pid === undefined) return false;
    if (!grouped) {
      if (child.exitCode !== null || child.signalCode !== null || signal === 0) return false;
      return child.kill(signal);
    }
    try {
      return process.kill(-child.pid, signal);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ESRCH') return false;
      if (code === 'EPERM') {
        if (signal === 0 || child.exitCode !== null || child.signalCode !== null) return false;
        return child.kill(signal);
      }
      warnOnce(error);
      return false;
    }
  };
  let forced = false;
  const force = () => {
    if (forced) return;
    forced = true;
    signal('SIGKILL');
    child.stdout?.destroy();
    child.stderr?.destroy();
  };
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  let closed = false;
  let stopping = false;
  let grace: NodeJS.Timeout | undefined;
  const finish = () => {
    clearTimeout(grace);
    active.delete(force);
    if (active.size === 0) process.off('exit', killOnExit);
    resolveDone();
  };
  const stop = () => {
    if (!active.has(force) || stopping) return done;
    stopping = true;
    if (signal('SIGTERM') && process.platform !== 'win32') {
      grace = setTimeout(() => {
        force();
        if (closed) finish();
      }, TERM_GRACE_MS);
    }
    return done;
  };
  child.once('close', () => {
    closed = true;
    if (grouped && !forced && signal(0)) {
      void stop();
      if (grace !== undefined) return;
    }
    finish();
  });
  if (active.size === 0) process.once('exit', killOnExit);
  active.add(force);
  const lifetime = { done, stop };
  lifetimes.set(child, lifetime);
  return lifetime;
}

export function spawnTailscaleProcess(
  file: string,
  args: readonly string[],
  stderr: 'pipe' | 'ignore',
): ChildProcess {
  const child = spawn(file, args, {
    stdio: ['ignore', 'pipe', stderr],
    shell: false,
    windowsHide: true,
    detached: process.platform !== 'win32',
  });
  track(child, true);
  return child;
}

interface Flight {
  result: Promise<string>;
  stop(): Promise<void>;
  callers: number;
}

const hostFlightsKey = Symbol.for('botharness.tailscale-flights.v1');
const host: NodeJS.Process & { [hostFlightsKey]?: Map<string, Flight> } = process;
const commands = (host[hostFlightsKey] ??= new Map());

function launch(file: string, args: readonly string[], timeoutMs: number): Flight {
  const child = spawnTailscaleProcess(file, args, 'pipe');
  const lifetime = tailscaleLifetime(child);
  let failure: Error | undefined;
  const stop = (error = new Error('Tailscale command cancelled.')) => {
    failure ??= error;
    return lifetime.stop();
  };
  const collect = (stream: ChildProcess['stdout']) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    stream?.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_OUTPUT_BYTES) {
        void stop(new Error('Tailscale command output exceeded its limit.'));
        return;
      }
      chunks.push(chunk);
    });
    return () => Buffer.concat(chunks).toString('utf8');
  };
  const stdout = collect(child.stdout);
  const stderr = collect(child.stderr);
  child.once('error', (error) => {
    failure ??= error;
  });
  const deadline = setTimeout(
    () =>
      void stop(Object.assign(new Error('Tailscale command timed out.'), { code: 'ETIMEDOUT' })),
    timeoutMs,
  );
  return {
    callers: 0,
    stop,
    result: lifetime.done.then(() => {
      clearTimeout(deadline);
      if (failure) throw failure;
      if (child.exitCode !== 0) {
        const detail = stderr();
        const command = [file, ...args].join(' ');
        throw Object.assign(new Error(`Command failed: ${command}\n${detail}`), {
          code: child.exitCode,
          signal: child.signalCode,
          stdout: stdout(),
          stderr: detail,
        });
      }
      return stdout();
    }),
  };
}

async function run(
  file: string,
  args: readonly string[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<string> {
  const cancelled = () => new Error('Tailscale command cancelled.');
  if (signal?.aborted) throw cancelled();
  const key = JSON.stringify([file, ...args]);
  let flight = commands.get(key);
  if (!flight) {
    flight = launch(file, args, timeoutMs);
    commands.set(key, flight);
    const release = () => commands.delete(key);
    void flight.result.then(release, release);
  }
  flight.callers++;
  let abort: (() => void) | undefined;
  try {
    if (signal === undefined) return await flight.result;
    const cancelledResult = new Promise<never>((_resolve, reject) => {
      abort = () => reject(cancelled());
      signal.addEventListener('abort', abort, { once: true });
    });
    return await Promise.race([flight.result, cancelledResult]);
  } finally {
    if (abort !== undefined) signal?.removeEventListener('abort', abort);
    if (--flight.callers === 0 && commands.get(key) === flight) await flight.stop();
  }
}

export const runTailscale: RunTailscale = (file, args, options) =>
  run(file, args, options?.timeoutMs ?? COMMAND_TIMEOUT_MS);

export function createTailscaleCommands() {
  const controller = new AbortController();
  setMaxListeners(0, controller.signal);
  const pending = new Set<Promise<string>>();
  const runOwned: RunTailscale = (file, args, options) => {
    const result = run(file, args, options?.timeoutMs ?? COMMAND_TIMEOUT_MS, controller.signal);
    pending.add(result);
    const release = () => pending.delete(result);
    void result.then(release, release);
    return result;
  };
  return {
    run: runOwned,
    async close() {
      controller.abort();
      await Promise.allSettled(pending);
    },
  };
}
