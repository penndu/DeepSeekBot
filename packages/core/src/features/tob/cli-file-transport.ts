import { constants, watch } from 'node:fs';
import { lstat, mkdtemp, open, readdir, rmdir, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import {
  TOB_CLI_FILE_REQUEST_BYTES,
  TOB_CLI_REQUEST_FILE,
  readTobCliFile,
  sealTobCliFile,
  supportsTobCliFileTransport,
  unsealTobCliFile,
  writeTobCliFile,
} from '../../kernel/tob-cli-file.js';
import { TOB_CLI_SHELL_CALL_HEADER, TOB_CLI_TIMEOUT_MS } from '../../kernel/tob-cli-request.js';
import type { TobCliBroker } from './cli-broker.js';
import type { EngineId, EngineWorkspaceMode } from '../../engines/engine-session.js';

const invocation = z.object({
  callId: z.string().max(512),
  expiresAt: z.number().int(),
  body: z.string(),
});
const spoolFile = /^[0-9a-f-]{36}\.(request|response)(\.tmp)?$/u;
const MAX_ACTIVE_REQUESTS = 16;

export function usesTobCliFileTransport(
  platform: NodeJS.Platform,
  engine: EngineId,
  mode: EngineWorkspaceMode,
): boolean {
  return supportsTobCliFileTransport(platform) && engine === 'codex' && mode === 'workspace-write';
}

export async function startTobCliFileTransport(
  cwd: string,
  broker: TobCliBroker,
): Promise<TobCliBroker> {
  const parent = await open(cwd, constants.O_RDONLY | constants.O_DIRECTORY);
  let created: string | undefined;
  let directory;
  try {
    created = await mkdtemp(`/proc/self/fd/${parent.fd}/.tobs-cli-`);
    directory = await open(
      created,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
  } catch (error) {
    if (created !== undefined) await rmdir(created).catch(() => {});
    await parent.close();
    throw error;
  }
  const spool = `/proc/self/fd/${directory.fd}`;
  const endpoint = pathToFileURL(join(cwd, basename(created))).href;
  const removeSpool = async () => {
    try {
      const [original, current] = await Promise.all([directory.stat(), lstat(created)]);
      if (original.dev === current.dev && original.ino === current.ino) await rmdir(created);
    } finally {
      await Promise.all([directory.close(), parent.close()]);
    }
  };
  try {
    const relay = watchTobCliFileRelay(spool, broker);
    const cleanup = async () => {
      try {
        await relay.close();
      } finally {
        await removeSpool();
      }
    };
    let closed: Promise<void> | undefined;
    const close = () =>
      (closed ??= Promise.all([broker.close(), cleanup().catch(() => {})]).then(() => {}));
    void relay.failed.then(close).catch(() => {});
    return { token: broker.token, endpoint, close };
  } catch (error) {
    await removeSpool().catch(() => {});
    throw error;
  }
}

export function watchTobCliFileRelay(
  spool: string,
  broker: Pick<TobCliBroker, 'endpoint' | 'token'>,
  { watchChanges = false } = {},
) {
  const invoke = new URL('/invoke', broker.endpoint);
  const lifetime = new AbortController();
  const active = new Map<string, { cancel: AbortController; done: Promise<void> }>();
  const consumed = new Map<string, number>();

  const relay = async (name: string, id: string, signal: AbortSignal) => {
    const data = await readTobCliFile(join(spool, name), TOB_CLI_FILE_REQUEST_BYTES);
    const request = invocation.parse(JSON.parse(unsealTobCliFile(broker.token, name, data)));
    const now = Date.now();
    const remaining = request.expiresAt - now;
    if (remaining <= 0 || remaining > TOB_CLI_TIMEOUT_MS) return;
    for (const [key, expiry] of consumed) if (expiry <= now) consumed.delete(key);
    consumed.set(id, request.expiresAt);
    const cancellation = AbortSignal.any([signal, AbortSignal.timeout(remaining)]);
    const response = await fetch(invoke, {
      method: 'POST',
      redirect: 'error',
      signal: cancellation,
      headers: {
        authorization: `Bearer ${broker.token}`,
        'content-type': 'application/json',
        [TOB_CLI_SHELL_CALL_HEADER]: request.callId,
      },
      body: request.body,
    });
    const payload = `${response.status}\n${await response.text()}`;
    cancellation.throwIfAborted();
    const reply = id + '.response';
    await writeTobCliFile(join(spool, reply), sealTobCliFile(broker.token, reply, payload));
  };

  const watcher = watch(spool, { persistent: false }, (event, name) => {
    if ((event !== 'rename' && !watchChanges) || name === null) return;
    const id = TOB_CLI_REQUEST_FILE.exec(name)?.[1];
    if (id === undefined || lifetime.signal.aborted) return;
    const request = active.get(id);
    if (request !== undefined) {
      void lstat(join(spool, name)).catch(() => request.cancel.abort());
      return;
    }
    if (active.size >= MAX_ACTIVE_REQUESTS || (consumed.get(id) ?? 0) > Date.now()) return;
    const cancel = new AbortController();
    const signal = AbortSignal.any([cancel.signal, lifetime.signal]);
    const done = relay(name, id, signal)
      .catch(() => {})
      .finally(() => active.delete(id));
    active.set(id, { cancel, done });
  });
  const failed = new Promise<void>((resolve) => watcher.once('error', () => resolve()));
  return {
    failed,
    async close() {
      watcher.close();
      lifetime.abort();
      await Promise.all([...active.values()].map(({ done }) => done));
      const files = await readdir(spool);
      await Promise.allSettled(
        files.filter((name) => spoolFile.test(name)).map((name) => unlink(join(spool, name))),
      );
    },
  };
}
