import { execFileSync, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { spawnClaudeProcess } from '../src/engines/claude-engine.js';
import { spawnCodexTransport } from '../src/engines/codex-engine.js';
import { runEngineCommand } from '../src/engines/engine-command.js';
import { signalEngineGroup } from '../src/engines/engine-process-group.js';
import { createTempRoot } from './helpers.js';

const PATH = '/usr/bin:/bin';
const REPORT_AND_SIGNAL_GROUP = 'ps -o pgid= -p $$; kill -WINCH 0';

function ownGroup(): string {
  return execFileSync('ps', ['-o', 'pgid=', '-p', String(process.pid)], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  }).trim();
}

function settles(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) resolve();
    else child.once('close', () => resolve());
  });
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(process.platform === 'win32')('engine child process groups', () => {
  const winches: number[] = [];
  const onWinch = () => winches.push(Date.now());

  afterEach(() => {
    process.off('SIGWINCH', onWinch);
    winches.length = 0;
    vi.restoreAllMocks();
  });

  it('keeps a group-wide signal from a Claude Code, Codex or probe child away from the Host', async () => {
    process.on('SIGWINCH', onWinch);
    const host = ownGroup();

    const claude = spawnClaudeProcess(
      {
        command: 'sh',
        args: ['-c', REPORT_AND_SIGNAL_GROUP],
        env: { PATH },
        signal: new AbortController().signal,
      },
      () => undefined,
    ) as ChildProcess;
    let claudeOut = '';
    claude.stdout?.on('data', (chunk: Buffer) => (claudeOut += chunk.toString('utf8')));
    await settles(claude);

    const probe = await runEngineCommand({ command: 'sh', env: { PATH }, extraEnv: {} }, [
      '-c',
      REPORT_AND_SIGNAL_GROUP,
    ]);

    const root = createTempRoot('engine-group-');
    const codexCommand = join(root, 'codex');
    writeFileSync(codexCommand, `#!/bin/sh\n{ ${REPORT_AND_SIGNAL_GROUP}; } >&2\n`);
    chmodSync(codexCommand, 0o755);
    const codex = spawnCodexTransport({
      command: codexCommand,
      home: root,
      cwd: root,
      env: { PATH },
    });
    const codexExit = await new Promise<string>((resolve) => codex.onExit(resolve));

    await new Promise((resolve) => setTimeout(resolve, 100));
    for (const group of [claudeOut, probe.stdout, /\):\s*(\d+)/u.exec(codexExit)?.[1] ?? ''])
      expect(group.trim()).not.toBe(host);
    expect(winches).toEqual([]);
  });

  it('stops the whole engine group, including a helper the CLI started', async () => {
    const claude = spawnClaudeProcess(
      {
        command: 'sh',
        args: ['-c', 'sleep 30 & echo $!; wait'],
        env: { PATH },
        signal: new AbortController().signal,
      },
      () => undefined,
    ) as ChildProcess;
    const helper = await new Promise<number>((resolve) =>
      claude.stdout?.once('data', (chunk: Buffer) => resolve(Number(chunk.toString('utf8')))),
    );
    expect(alive(helper)).toBe(true);
    claude.kill('SIGTERM');
    await settles(claude);
    await vi.waitFor(() => expect(alive(helper)).toBe(false), { timeout: 2000 });
  });

  it('never throws while signalling a group that is gone or not permitted', () => {
    const child = Object.assign(new EventEmitter(), {
      pid: 424242,
      exitCode: null as number | null,
      signalCode: null,
      kill: vi.fn(() => true),
    }) as unknown as ChildProcess;
    const fail = (code: string) =>
      vi.spyOn(process, 'kill').mockImplementation(() => {
        throw Object.assign(new Error(code), { code });
      });
    const warning = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);

    fail('ESRCH');
    expect(signalEngineGroup(child, 'SIGTERM')).toBe(false);
    fail('EPERM');
    expect(signalEngineGroup(child, 'SIGTERM')).toBe(true);
    expect(child.kill).toHaveBeenCalledWith('SIGTERM');
    (child as { exitCode: number | null }).exitCode = 0;
    expect(signalEngineGroup(child, 'SIGKILL')).toBe(false);
    fail('EINVAL');
    expect(() => signalEngineGroup(child, 'SIGTERM')).not.toThrow();
    expect(warning).toHaveBeenCalledTimes(1);
  });
});
