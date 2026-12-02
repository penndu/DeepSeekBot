import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeChild extends EventEmitter {
  pid: number;
  exitCode: number | null;
  signalCode: NodeJS.Signals | null;
  stdin: PassThrough;
  stdout: PassThrough;
  stderr: PassThrough;
  kill: ReturnType<typeof vi.fn>;
  killMock: ReturnType<typeof vi.fn>;
}

const spawned: Array<{ file: string; options: Record<string, unknown>; child: FakeChild }> = [];
const executed: Array<{ file: string; args: string[]; options: Record<string, unknown> }> = [];
let nextPid = 7000;

function fakeChild(): FakeChild {
  const killMock = vi.fn(() => true);
  return Object.assign(new EventEmitter(), {
    killMock,
    pid: nextPid++,
    exitCode: null,
    signalCode: null,
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: killMock,
  });
}

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;

describe('engine children on Windows', () => {
  beforeEach(() => {
    spawned.length = 0;
    executed.length = 0;
    vi.resetModules();
    Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
    vi.doMock('node:child_process', async (importOriginal) => ({
      ...(await importOriginal<typeof import('node:child_process')>()),
      spawn: vi.fn((file: string, _args: string[], options: Record<string, unknown>) => {
        const child = fakeChild();
        spawned.push({ file, options, child });
        return child;
      }),
      execFile: vi.fn(
        (
          file: string,
          args: string[],
          options: Record<string, unknown>,
          done: (error: Error | null) => void,
        ) => {
          executed.push({ file, args, options });
          queueMicrotask(() => done(null));
          return fakeChild();
        },
      ),
    }));
  });

  afterEach(() => {
    Object.defineProperty(process, 'platform', platform);
    vi.doUnmock('node:child_process');
    vi.resetModules();
  });

  it('hides each engine window, keeps it out of a detached console and stops it with a tree kill', async () => {
    const { spawnClaudeProcess } = await import('../src/engines/claude-engine.js');
    const { spawnCodexTransport } = await import('../src/engines/codex-engine.js');
    const { runEngineCommand } = await import('../src/engines/engine-command.js');
    const env = { PATH: '', SystemRoot: 'C:\\Windows' };

    spawnClaudeProcess(
      {
        command: 'claude',
        args: ['--output-format', 'stream-json'],
        env,
        signal: new AbortController().signal,
      },
      () => undefined,
    );
    spawnCodexTransport({ command: 'codex', home: 'C:\\codex', cwd: 'C:\\work', env });
    const probe = runEngineCommand({ command: 'claude', env, extraEnv: {} }, ['--version']);

    expect(spawned).toHaveLength(3);
    for (const { options } of spawned)
      expect(options).toMatchObject({ detached: false, windowsHide: true, shell: false });

    const [claude, codex, version] = spawned.map(({ child }) => child as unknown as FakeChild);
    for (const child of [claude!, codex!, version!]) {
      expect((child as unknown as { kill(signal?: string): boolean }).kill('SIGTERM')).toBe(true);
    }
    await new Promise((resolve) => setImmediate(resolve));
    expect(executed).toEqual(
      [claude!, codex!, version!].map((child) => ({
        file: 'taskkill',
        args: ['/PID', String(child.pid), '/T', '/F'],
        options: { shell: false, windowsHide: true },
      })),
    );

    version!.emit('close', 0);
    await expect(probe).resolves.toMatchObject({ ok: true });
  });

  it('falls back to ending the process itself when taskkill fails', async () => {
    const childProcess = await import('node:child_process');
    vi.mocked(childProcess.execFile).mockImplementationOnce(((
      _file: string,
      _args: string[],
      _options: unknown,
      done: (error: Error | null) => void,
    ) => {
      queueMicrotask(() => done(new Error('taskkill unavailable')));
      return fakeChild();
    }) as unknown as typeof childProcess.execFile);
    const { spawnClaudeProcess } = await import('../src/engines/claude-engine.js');
    spawnClaudeProcess(
      { command: 'claude', args: [], env: { PATH: '' }, signal: new AbortController().signal },
      () => undefined,
    );
    const child = spawned[0]!.child;
    (child as unknown as { kill(signal?: string): boolean }).kill('SIGTERM');
    await new Promise((resolve) => setImmediate(resolve));
    expect(child.killMock).toHaveBeenCalledWith('SIGTERM');
  });
});
