import type { Context } from '@deepseek-ai/cordis';
import { chmodSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { redactUrlCredentials } from '../logs/url-credentials.js';

export const KEEP_OUTPUT_CREDENTIALS_ENV = 'BOTHARNESS_UNREDACTED_HOST_OUTPUT';
export const LAUNCH_URL_FILENAME = 'launch-url';

type Write = (chunk: unknown, ...rest: unknown[]) => boolean;

export interface HostOutputStream {
  isTTY?: boolean;
  write: Write;
}

const UTF8 = /^utf-?8$/iu;
const guarded = new WeakSet<HostOutputStream>();

function redactChunk(chunk: unknown, encoding: unknown): unknown {
  if (typeof chunk === 'string')
    return encoding === undefined || typeof encoding === 'function' || UTF8.test(String(encoding))
      ? redactUrlCredentials(chunk)
      : chunk;
  if (!(chunk instanceof Uint8Array)) return chunk;
  const text = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString('utf8');
  const redacted = redactUrlCredentials(text);
  return redacted === text ? chunk : Buffer.from(redacted, 'utf8');
}

export function guardHostOutput(stream: HostOutputStream): () => void {
  if (stream.isTTY === true || guarded.has(stream)) return () => {};
  const original = stream.write;
  const write: Write = (chunk, ...rest) =>
    original.call(stream, redactChunk(chunk, rest[0]), ...rest);
  stream.write = write;
  guarded.add(stream);
  return () => {
    guarded.delete(stream);
    if (stream.write === write) stream.write = original;
  };
}

export function writeLaunchUrlFile(dir: string, url: string): string {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, LAUNCH_URL_FILENAME);
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${url}\n`, { mode: 0o600 });
  chmodSync(temporary, 0o600);
  renameSync(temporary, path);
  return path;
}

export function mountHostOutputRedaction(
  ctx: Context,
  options: {
    dshHome: string;
    loginUrl: (webCtx: Context) => string | undefined;
    env?: NodeJS.ProcessEnv;
    streams?: readonly HostOutputStream[];
  },
): void {
  const env = options.env ?? process.env;
  const streams = options.streams ?? [
    process.stdout as unknown as HostOutputStream,
    process.stderr as unknown as HostOutputStream,
  ];
  if (env[KEEP_OUTPUT_CREDENTIALS_ENV] !== '1')
    ctx.effect(() => {
      const restore = streams.map(guardHostOutput);
      return () => {
        for (const undo of restore) undo();
      };
    }, 'botharness: host output redaction');
  const dir = join(options.dshHome, 'botharness');
  ctx.inject(['connection', 'webServer'], (webCtx) => {
    webCtx.effect(() => {
      let path: string | undefined;
      try {
        const url = options.loginUrl(webCtx);
        if (url !== undefined) path = writeLaunchUrlFile(dir, url);
      } catch (error) {
        webCtx.logger.warn(
          `launch-url phase=failed reason=${error instanceof Error ? ((error as NodeJS.ErrnoException).code ?? error.name) : 'unknown'}`,
        );
      }
      if (path !== undefined)
        webCtx.logger.info(
          `launch-url phase=written file=$DSH_HOME/botharness/${LAUNCH_URL_FILENAME}`,
        );
      return () => {
        if (path === undefined) return;
        try {
          rmSync(path, { force: true });
        } catch {}
      };
    }, 'botharness: launch URL file');
  });
}
