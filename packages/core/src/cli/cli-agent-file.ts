import { randomUUID } from 'node:crypto';
import { on } from 'node:events';
import { watch } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import {
  TOB_CLI_FILE_RESPONSE_BYTES,
  readTobCliFile,
  sealTobCliFile,
  unsealTobCliFile,
  writeTobCliFile,
} from '../kernel/tob-cli-file.js';
import { TOB_CLI_REQUEST_BYTES } from '../kernel/tob-cli-request.js';

export async function invokeTobCliFile(options: {
  directory: string;
  token: string;
  callId: string;
  body: string;
  timeoutMs: number;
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
  const watcher = watch(options.directory);
  try {
    const changes = on(watcher, 'change', { signal, close: ['close'] });
    try {
      const payload = JSON.stringify({ callId: options.callId, expiresAt, body: options.body });
      await writeTobCliFile(requestPath, sealTobCliFile(options.token, request, payload));
      for await (const [event, name] of changes) {
        if (event !== 'rename' || name !== response) continue;
        const data = await readTobCliFile(responsePath, TOB_CLI_FILE_RESPONSE_BYTES);
        const text = unsealTobCliFile(options.token, response, data);
        return new Response(text.slice(4), { status: Number(text.slice(0, 3)) });
      }
      throw new Error('Scoped CLI channel closed');
    } finally {
      await changes.return?.();
    }
  } finally {
    watcher.close();
    await unlink(requestPath).catch(() => {});
    await unlink(responsePath).catch(() => {});
  }
}
