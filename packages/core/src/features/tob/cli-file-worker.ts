import { once } from 'node:events';
import { stat } from 'node:fs/promises';
import { z } from 'zod';
import { watchTobCliFileRelay } from './cli-file-transport.js';

const lease = z.object({
  endpoint: z.string(),
  token: z.string(),
  dev: z.string(),
  ino: z.string(),
});

if (process.send !== undefined) {
  const parent = new AbortController();
  process.once('disconnect', () => parent.abort());
  const [message] = await once(process, 'message', { signal: parent.signal });
  const broker = lease.parse(message);
  const identity = await stat('.', { bigint: true });
  if (identity.dev.toString() !== broker.dev || identity.ino.toString() !== broker.ino)
    throw new Error('Scoped CLI directory was replaced');

  parent.signal.throwIfAborted();
  const relay = watchTobCliFileRelay('.', broker, { watchChanges: true });
  try {
    const disconnected = once(process, 'disconnect');
    process.send('ready');
    await Promise.race([disconnected, relay.failed]);
  } finally {
    if (process.connected) process.disconnect();
    await relay.close();
  }
}
