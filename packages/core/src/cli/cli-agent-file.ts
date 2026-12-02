import { randomUUID } from 'node:crypto';
import { on } from 'node:events';
import { watch } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  TOB_CLI_FILE_RESPONSE_BYTES,
  readTobCliFile,
  sealTobCliFile,
  unsealTobCliFile,
  writeTobCliFile,
} from '../kernel/tob-cli-file.js';
import { TOB_CLI_REQUEST_BYTES } from '../kernel/tob-cli-request.js';

async function waitForFileResponse(
  readResponse: () => Promise<Response>,
  signal: AbortSignal,
): Promise<Response> {
  while (true) {
    signal.throwIfAborted();
    try {
      return await readResponse();
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      await delay(100, undefined, { signal });
    }
  }
}

export async function invokeTobCliFile(options: {
  directory: string;
  token: string;
  callId: string;
  body: string;
  timeoutMs: number;
  pollResponse?: boolean;
}): Promise<Response> {
  if (Buffer.byteLength(options.body) > TOB_CLI_REQUEST_BYTES)
    return Response.json(
      { ok: false, error: { code: 'request-too-large', message: 'request-too-large' } },
      { status: 413 },
    );

  const id = randomUUID();
  const request = id + '.request';
  const response = id + '.response';
  const requestPath = join(options.directory, request);
  const responsePath = join(options.directory, response);
  const expiresAt = Date.now() + options.timeoutMs;
  const signal = AbortSignal.timeout(options.timeoutMs);
  const readResponse = async () => {
    const data = await readTobCliFile(responsePath, TOB_CLI_FILE_RESPONSE_BYTES);
    const text = unsealTobCliFile(options.token, response, data);
    return new Response(text.slice(4), { status: Number(text.slice(0, 3)) });
  };
  const watcher = options.pollResponse ? undefined : watch(options.directory);
  try {
    const payload = JSON.stringify({ callId: options.callId, expiresAt, body: options.body });
    const send = () =>
      writeTobCliFile(requestPath, sealTobCliFile(options.token, request, payload));
    if (watcher === undefined) {
      await send();
      return await waitForFileResponse(readResponse, signal);
    }
    const changes = on(watcher, 'change', { signal, close: ['close'] });
    try {
      await send();
      for await (const [event, name] of changes) {
        if (event !== 'rename' || name !== response) continue;
        return await readResponse();
      }
      throw new Error('Scoped CLI channel closed');
    } finally {
      await changes.return?.();
    }
  } finally {
    watcher?.close();
    await unlink(requestPath).catch(() => {});
    await unlink(responsePath).catch(() => {});
  }
}
