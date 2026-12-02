import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBotTailnet } from '../src/devices/bot-tailnet.js';
import { createManagedPhoneRoute, detectPhoneRoutes } from '../src/devices/routes.js';
import { createTailscaleCommands, runTailscale } from '../src/devices/tailscale-process.js';

const fixtures: { home: string; pids: () => number[] }[] = [];

function stub(kind: 'ignore-term' | 'grandchild') {
  const home = mkdtempSync(join(tmpdir(), 'botharness-tailscale-test-'));
  const pidFile = join(home, 'pids');
  writeFileSync(pidFile, '');
  const announce = `require('node:fs').appendFileSync(${JSON.stringify(pidFile)}, process.pid + '\\n');`;
  const hold = `process.on('SIGTERM', () => {}); ${announce} setInterval(() => {}, 1000);`;
  const body =
    kind === 'ignore-term'
      ? hold
      : `${announce}
require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(hold)}], {
  shell: false, windowsHide: true, stdio: 'inherit'
});
setInterval(() => {}, 1000);`;
  writeFileSync(join(home, 'tailscale'), `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
  vi.stubEnv('PATH', home + delimiter + process.env.PATH);
  const pids = () => readFileSync(pidFile, 'utf8').split('\n').filter(Boolean).map(Number);
  fixtures.push({ home, pids });
  return { home, pids };
}

function running(pids: number[]): number[] {
  return pids.filter((pid) => {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const state = stat.slice(stat.lastIndexOf(')') + 2)[0];
      return state !== 'Z';
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  });
}

afterEach(() => {
  for (const { home, pids } of fixtures.splice(0)) {
    for (const pid of running(pids())) process.kill(pid, 'SIGKILL');
    rmSync(home, { recursive: true, force: true });
  }
  vi.unstubAllEnvs();
});

describe.skipIf(process.platform !== 'linux')('Tailscale process lifecycle', () => {
  it.each(['ignore-term', 'grandchild'] as const)(
    'reaps the command group on timeout (%s)',
    async (kind) => {
      const { pids } = stub(kind);
      const result = createBotTailnet()
        .snapshot()
        .catch((error: unknown) => error);
      try {
        await vi.waitFor(() => expect(pids()).toHaveLength(kind === 'grandchild' ? 2 : 1));
        await vi.waitFor(() => expect(running(pids())).toHaveLength(0), {
          timeout: 3900,
          interval: 50,
        });
        expect(await result).toMatchObject({ message: 'tailnet-unavailable' });
      } finally {
        for (const pid of running(pids())) process.kill(pid, 'SIGKILL');
        await result;
      }
    },
    8000,
  );

  it.each(['ignore-term', 'grandchild'] as const)(
    'reaps active status probes when publishing closes (%s)',
    async (kind) => {
      const { pids } = stub(kind);
      const publishing = createManagedPhoneRoute({
        port: 4000,
        read: async () => undefined,
        write: async () => {},
      });
      const status = publishing.status();
      try {
        await vi.waitFor(() => expect(pids()).toHaveLength(kind === 'grandchild' ? 2 : 1));
        await publishing.close();
        await vi.waitFor(() => expect(running(pids())).toHaveLength(0), {
          timeout: 1500,
          interval: 25,
        });
        expect(await status).toMatchObject({ tailscale: 'stopped' });
      } finally {
        for (const pid of running(pids())) process.kill(pid, 'SIGKILL');
        await status;
      }
    },
    8000,
  );

  it('shares a running status probe across callers and starts a new one after they finish', async () => {
    const { pids } = stub('ignore-term');
    const tailnet = createBotTailnet();
    const first = tailnet.snapshot().catch((error: unknown) => error);
    const second = detectPhoneRoutes({ port: 4000 });
    try {
      await vi.waitFor(() => expect(pids()).toHaveLength(1));
      await tailnet.close?.();
      expect(await first).toMatchObject({ message: 'tailnet-unavailable' });
      expect(running(pids())).toHaveLength(1);
      expect(await second).toMatchObject({ tailscale: 'stopped' });
      expect(pids()).toHaveLength(1);

      const next = createBotTailnet();
      const nextStatus = next.snapshot().catch((error: unknown) => error);
      await vi.waitFor(() => expect(pids()).toHaveLength(2));
      await next.close?.();
      expect(await nextStatus).toMatchObject({ message: 'tailnet-unavailable' });
      expect(running(pids())).toHaveLength(0);
    } finally {
      for (const pid of running(pids())) process.kill(pid, 'SIGKILL');
      await Promise.allSettled([first, second]);
    }
  }, 8000);

  it('cleans up a live command group when the Host exits before its timeout', async () => {
    const { home, pids } = stub('grandchild');
    const driver = join(home, 'host.mjs');
    writeFileSync(
      driver,
      `
      import { registerHooks } from 'node:module';
      registerHooks({ resolve(name, context, next) {
        return next(name.startsWith('.') && name.endsWith('.js') ? name.slice(0, -3) + '.ts' : name, context);
      } });
      const { createBotTailnet } = await import(${JSON.stringify(new URL('../src/devices/bot-tailnet.ts', import.meta.url).href)});
      process.once('SIGTERM', () => process.exit(0));
      await createBotTailnet().snapshot().catch(() => {});
    `,
    );
    const host = spawn(process.execPath, [driver], {
      shell: false,
      windowsHide: true,
      stdio: 'ignore',
    });
    const exited = once(host, 'exit');
    try {
      await vi.waitFor(() => expect(running(pids())).toHaveLength(2), { timeout: 1500 });
      host.kill('SIGTERM');
      expect(await exited).toEqual([0, null]);
      await vi.waitFor(() => expect(running(pids())).toHaveLength(0));
    } finally {
      if (host.exitCode === null && host.signalCode === null) host.kill('SIGKILL');
      await exited;
    }
  });
});

it('returns UTF-8 output and preserves nonzero exits and missing executables', async () => {
  const args = ['-e', 'process.stdout.write("ready ✓")'];
  await expect(runTailscale(process.execPath, args)).resolves.toBe('ready ✓');
  await expect(
    runTailscale(process.execPath, ['-e', 'console.error("refused"); process.exitCode = 7']),
  ).rejects.toMatchObject({ code: 7, stderr: 'refused\n' });
  await expect(runTailscale(`${process.execPath}.missing`, [])).rejects.toMatchObject({
    code: 'ENOENT',
  });
});

it('bounds a command independently of feature disposal', async () => {
  const run = createTailscaleCommands();
  await expect(
    run.run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 100 }),
  ).rejects.toMatchObject({ code: 'ETIMEDOUT' });
  await run.close();
  await expect(run.run(process.execPath, [])).rejects.toThrow('cancelled');
});

it.skipIf(process.platform === 'win32')(
  'treats an exited group that refuses signals (EPERM, macOS zombies) as gone and still stops a live command',
  async () => {
    const kill = process.kill.bind(process);
    const spy = vi.spyOn(process, 'kill').mockImplementation((pid, signal) => {
      if (pid < 0) throw Object.assign(new Error('kill EPERM'), { code: 'EPERM' });
      return kill(pid, signal);
    });
    try {
      await expect(
        runTailscale(process.execPath, ['-e', 'process.stdout.write("ok")']),
      ).resolves.toBe('ok');
      await new Promise((resolve) => setTimeout(resolve, 50));
      await expect(
        runTailscale(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 100 }),
      ).rejects.toMatchObject({ code: 'ETIMEDOUT' });
    } finally {
      spy.mockRestore();
    }
  },
);

it.skipIf(process.platform === 'win32')(
  'never throws an unexpected kill error out of cleanup',
  async () => {
    const kill = process.kill.bind(process);
    const warn = vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
    const spy = vi.spyOn(process, 'kill').mockImplementation((pid, signal) => {
      if (pid < 0) throw Object.assign(new Error('kill EINVAL'), { code: 'EINVAL' });
      return kill(pid, signal);
    });
    try {
      await expect(
        runTailscale(process.execPath, ['-e', 'process.stdout.write("ok")']),
      ).resolves.toBe('ok');
      await expect(
        runTailscale(process.execPath, ['-e', 'process.stdout.write("again")']),
      ).resolves.toBe('again');
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
      warn.mockRestore();
    }
  },
);
