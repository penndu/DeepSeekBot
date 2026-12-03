import { fork } from 'node:child_process';
import { once } from 'node:events';
import { lstat, mkdtemp, realpath, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hostNodeEnv } from '../../execution/host-node-env.js';
import type { TobCliBroker } from './cli-broker.js';

const START_TIMEOUT_MS = 5_000;

export async function startTobCliMacFileTransport(
  cwd: string,
  broker: TobCliBroker,
  worker = fileURLToPath(new URL('./tob-cli-file-worker.mjs', import.meta.url)),
): Promise<TobCliBroker> {
  const spool = await mkdtemp(join(await realpath(cwd), '.tobs-cli-'));
  const identity = await lstat(spool, { bigint: true });
  if (!identity.isDirectory()) throw new Error('Scoped CLI directory was replaced');
  const removeSpool = async () => {
    const current = await lstat(spool, { bigint: true }).catch(() => undefined);
    if (current?.dev === identity.dev && current.ino === identity.ino)
      await rmdir(spool).catch(() => {});
  };

  try {
    const child = fork(worker, [], {
      cwd: spool,
      env: hostNodeEnv({}),
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      windowsHide: true,
    });
    const exited = new Promise<void>((resolve) => {
      child.once('exit', () => resolve());
      child.on('error', () => {
        if (child.pid === undefined) resolve();
      });
    });
    const ready = once(child, 'message', { signal: AbortSignal.timeout(START_TIMEOUT_MS) });
    let closed: Promise<void> | undefined;
    const close = () => {
      if (child.connected) child.disconnect();
      return (closed ??= Promise.all([broker.close(), exited.then(removeSpool)]).then(() => {}));
    };
    void exited.then(close).catch(() => {});

    try {
      child.send({
        endpoint: broker.endpoint,
        token: broker.token,
        dev: identity.dev.toString(),
        ino: identity.ino.toString(),
      });
      const result = await Promise.race([ready, exited]);
      if (result?.[0] !== 'ready') throw new Error('Scoped CLI relay failed to start');
      return { endpoint: pathToFileURL(spool).href, token: broker.token, close };
    } catch (error) {
      child.kill();
      await close();
      throw error;
    }
  } catch (error) {
    await removeSpool();
    throw error;
  }
}
