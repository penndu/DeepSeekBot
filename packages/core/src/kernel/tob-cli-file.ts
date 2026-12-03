import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { TOB_CLI_REQUEST_BYTES } from './tob-cli-request.js';

export const TOB_CLI_FILE_REQUEST_BYTES = 2 * TOB_CLI_REQUEST_BYTES + 4096;
export const TOB_CLI_FILE_RESPONSE_BYTES = 64 * 1024 * 1024;
export const TOB_CLI_REQUEST_FILE = /^([0-9a-f-]{36})\.request$/u;

const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export function supportsTobCliFileTransport(platform: NodeJS.Platform): boolean {
  return platform === 'linux' || platform === 'darwin';
}

export function sealTobCliFile(token: string, name: string, text: string): Buffer {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(token, 'base64url'), nonce);
  cipher.setAAD(Buffer.from(name));
  return Buffer.concat([nonce, cipher.update(text, 'utf8'), cipher.final(), cipher.getAuthTag()]);
}

export function unsealTobCliFile(token: string, name: string, data: Buffer): string {
  const cipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(token, 'base64url'),
    data.subarray(0, NONCE_BYTES),
  );
  cipher.setAAD(Buffer.from(name));
  cipher.setAuthTag(data.subarray(-TAG_BYTES));
  return Buffer.concat([
    cipher.update(data.subarray(NONCE_BYTES, -TAG_BYTES)),
    cipher.final(),
  ]).toString('utf8');
}

export async function readTobCliFile(path: string, limit: number): Promise<Buffer> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit) throw new Error('Invalid scoped CLI file');
    const data = Buffer.alloc(stat.size + 1);
    let length = 0;
    while (length < data.length) {
      const { bytesRead } = await file.read(data, length, data.length - length, length);
      if (bytesRead === 0) return data.subarray(0, length);
      length += bytesRead;
    }
    throw new Error('Scoped CLI file changed while reading');
  } finally {
    await file.close();
  }
}

export async function writeTobCliFile(path: string, data: Buffer): Promise<void> {
  const staging = path + '.tmp';
  const file = await open(staging, 'wx', 0o600);
  try {
    try {
      await file.writeFile(data);
    } finally {
      await file.close();
    }
    await rename(staging, path);
  } finally {
    await unlink(staging).catch(() => {});
  }
}
