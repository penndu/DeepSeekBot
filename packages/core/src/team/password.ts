import { TeamError } from '../team-policy/error.js';
import * as nodeCrypto from 'node:crypto';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { z } from 'zod';

export const ARGON2_PARAMS = Object.freeze({ m: 19456, t: 2, p: 1, dkLen: 32, version: 19 });
export const passwordHashSchema = z.object({
  algorithm: z.literal('argon2id'),
  salt: z.string().regex(/^[a-f0-9]{32}$/u),
  hash: z.string().regex(/^[a-f0-9]{64}$/u),
  params: z.object({
    m: z.literal(19456),
    t: z.literal(2),
    p: z.literal(1),
    dkLen: z.literal(32),
    version: z.literal(19),
  }),
});
export type PasswordHash = z.infer<typeof passwordHashSchema>;

type NativeArgon2 = (
  algorithm: 'argon2id',
  parameters: {
    message: string;
    nonce: Buffer;
    parallelism: number;
    tagLength: number;
    memory: number;
    passes: number;
  },
  callback: (error: Error | null, key: Buffer) => void,
) => void;

const nativeArgon2Function = (nodeCrypto as { argon2?: NativeArgon2 }).argon2;

export const nativeArgon2: ((password: string, salt: string) => Promise<Buffer>) | undefined =
  nativeArgon2Function &&
  ((password, salt) =>
    new Promise<Buffer>((resolve, reject) =>
      nativeArgon2Function(
        'argon2id',
        {
          message: password,
          nonce: Buffer.from(salt, 'hex'),
          parallelism: ARGON2_PARAMS.p,
          tagLength: ARGON2_PARAMS.dkLen,
          memory: ARGON2_PARAMS.m,
          passes: ARGON2_PARAMS.t,
        },
        (error, key) => (error ? reject(error) : resolve(key)),
      ),
    ));

const argon2Unsupported = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ERR_CRYPTO_ARGON2_NOT_SUPPORTED';

let running = 0;
let nativeSupported = nativeArgon2 !== undefined;
const waiting: Array<() => void> = [];

async function derive(password: string, salt: string): Promise<Buffer> {
  if (waiting.length >= 16) throw new TeamError('rate-limited', 1);
  if (running >= 2) await new Promise<void>((resolve) => waiting.push(resolve));
  else running += 1;
  let worker: Worker | undefined;
  try {
    if (nativeArgon2 && nativeSupported) {
      try {
        return await nativeArgon2(password, salt);
      } catch (error) {
        if (!argon2Unsupported(error)) throw new Error('password-hash-failed', { cause: error });
        nativeSupported = false;
      }
    }
    worker = new Worker(
      `
    const { parentPort, workerData } = require('node:worker_threads');
    import(workerData.module).then(({ argon2id }) => {
      const hash = argon2id(workerData.password, Buffer.from(workerData.salt, 'hex'), workerData.params);
      parentPort.postMessage(Buffer.from(hash).toString('hex'));
    }).catch(() => process.exit(1));
  `,
      {
        eval: true,
        workerData: {
          module: import.meta.resolve('@noble/hashes/argon2.js'),
          password,
          salt,
          params: ARGON2_PARAMS,
        },
      },
    );
    const activeWorker = worker;
    return await new Promise<Buffer>((resolve, reject) => {
      activeWorker.once('message', (hash: unknown) => {
        if (typeof hash === 'string' && /^[a-f0-9]{64}$/u.test(hash))
          resolve(Buffer.from(hash, 'hex'));
        else reject(new Error('password-hash-failed'));
      });
      activeWorker.once('error', () => reject(new Error('password-hash-failed')));
      activeWorker.once('exit', () => reject(new Error('password-hash-failed')));
    });
  } finally {
    await worker?.terminate();
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  }
}

export function passwordFailureFacts(error: unknown): Record<string, string> {
  const hash = error instanceof Error && error.message === 'password-hash-failed';
  const source = hash && error.cause !== undefined ? error.cause : error;
  const code =
    source instanceof Error && 'code' in source && typeof source.code === 'string'
      ? source.code
      : undefined;
  const name = source instanceof Error ? source.name : typeof source;
  return {
    reason: hash ? 'hash' : 'unexpected',
    code: code !== undefined && /^[A-Z][A-Z0-9_]{1,63}$/u.test(code) ? code : 'none',
    error: /^[A-Za-z]{1,40}$/u.test(name) ? name : 'unknown',
  };
}

export function strongPassword(password: string): boolean {
  return password.length >= 10 && Buffer.byteLength(password) <= 1024;
}

export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = randomBytes(16).toString('hex');
  return {
    algorithm: 'argon2id',
    salt,
    hash: (await derive(password, salt)).toString('hex'),
    params: ARGON2_PARAMS,
  };
}

export async function verifyPassword(password: string, hash: PasswordHash): Promise<boolean> {
  const actual = await derive(password, hash.salt);
  return timingSafeEqual(actual, Buffer.from(hash.hash, 'hex'));
}

export const DUMMY_PASSWORD_HASH: PasswordHash = {
  algorithm: 'argon2id',
  salt: '00000000000000000000000000000000',
  hash: '0000000000000000000000000000000000000000000000000000000000000000',
  params: ARGON2_PARAMS,
};
