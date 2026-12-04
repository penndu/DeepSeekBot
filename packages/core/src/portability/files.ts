import { createHash } from 'node:crypto';
import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  read,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  type Stats,
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';

export class ProfileBackupError extends Error {
  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
    readonly path?: string,
  ) {
    super(message, options);
    this.name = 'ProfileBackupError';
  }
}

export const digest = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');
export function portablePath(path: string): string {
  if (path.length > 1000 || path !== path.normalize('NFC') || path.includes('\\'))
    throw new ProfileBackupError('package-invalid', 'Unsupported package path');
  const parts = path.split('/');
  if (
    parts.some(
      (part) =>
        !part ||
        part === '.' ||
        part === '..' ||
        /[\u0000-\u001f\u007f<>:"|?*]/u.test(part) ||
        /[. ]$/u.test(part) ||
        /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/iu.test(part),
    )
  )
    throw new ProfileBackupError('package-invalid', 'Unsafe package path');
  return path;
}

export function physicalDirectory(path: string): string {
  let current = path;
  while (true) {
    const info = lstatSync(current);
    if (!info.isDirectory() || info.isSymbolicLink())
      throw new ProfileBackupError(
        'backup-unsupported-path',
        'Managed directory contains a link or is not a directory',
        undefined,
        current,
      );
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return realpathSync(path);
}

export function treeFiles(root: string): { path: string; local: string }[] {
  const canonical = physicalDirectory(root);
  const result: { path: string; local: string }[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const path = join(dir, entry.name);
      if (entry.isSymbolicLink())
        throw new ProfileBackupError(
          'backup-unsupported-path',
          'Managed files contain a link',
          undefined,
          path,
        );
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        const local = relative(canonical, path).split(sep).join('/');
        if (local.length > 1000)
          throw new ProfileBackupError(
            'backup-path-too-long',
            'Managed file path exceeds the archive limit',
            undefined,
            path,
          );
        try {
          result.push({ path, local: portablePath(local) });
        } catch (cause) {
          throw new ProfileBackupError(
            'backup-unsupported-path',
            'Unsupported managed filename',
            { cause },
            path,
          );
        }
      } else
        throw new ProfileBackupError(
          'backup-unsupported-path',
          'Unsupported managed file',
          undefined,
          path,
        );
    }
  };
  walk(canonical);
  return result;
}

export function fixedFile(
  path: string,
  maximumBytes = 512 * 1024 * 1024,
): { data: Buffer; verify(): void } {
  physicalDirectory(dirname(path));
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const before = fstatSync(fd);
    if (before.size > maximumBytes)
      throw new ProfileBackupError('too-large', 'Managed file exceeds package resource bound');
    const named = lstatSync(path);
    if (
      !before.isFile() ||
      named.isSymbolicLink() ||
      before.ino !== named.ino ||
      before.dev !== named.dev
    )
      throw new ProfileBackupError('snapshot-changed', 'Managed file identity changed');
    const data = readFileSync(fd);
    const hash = digest(data);
    return {
      data,
      verify() {
        physicalDirectory(dirname(path));
        const after = lstatSync(path);
        if (
          !after.isFile() ||
          after.isSymbolicLink() ||
          after.dev !== before.dev ||
          after.ino !== before.ino ||
          after.size !== before.size ||
          after.mtimeMs !== before.mtimeMs ||
          after.ctimeMs !== before.ctimeMs ||
          digest(readFileSync(path)) !== hash
        )
          throw new ProfileBackupError(
            'snapshot-changed',
            'Managed file changed during capture; retry',
          );
      },
    };
  } finally {
    closeSync(fd);
  }
}

export function sameManagedFile(before: Stats, after: Stats | undefined): boolean {
  return (
    after?.isFile() === true &&
    after.dev === before.dev &&
    after.ino === before.ino &&
    after.size === before.size &&
    after.mtimeMs === before.mtimeMs &&
    after.ctimeMs === before.ctimeMs
  );
}

const readChunk = promisify(read);
const chunkBytes = 1024 * 1024;

export async function collectManagedFile(
  path: string,
  expected: Stats,
  buffer: Buffer,
  onBytes: (bytes: number) => void,
): Promise<string> {
  const changed = () =>
    new ProfileBackupError('snapshot-changed', 'Managed file changed during capture; retry');
  physicalDirectory(dirname(path));
  if (!sameManagedFile(expected, lstatSync(path, { throwIfNoEntry: false }))) throw changed();
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    if (!sameManagedFile(expected, fstatSync(fd))) throw changed();
    const hash = createHash('sha256');
    let offset = 0;
    while (offset < expected.size) {
      const writeAt = buffer.length === expected.size ? offset : 0;
      const length = Math.min(chunkBytes, expected.size - offset);
      const bytes =
        expected.size <= chunkBytes
          ? readSync(fd, buffer, writeAt, length, offset)
          : (await readChunk(fd, buffer, writeAt, length, offset)).bytesRead;
      if (bytes === 0) throw changed();
      hash.update(buffer.subarray(writeAt, writeAt + bytes));
      offset += bytes;
      onBytes(bytes);
    }
    if (
      !sameManagedFile(expected, fstatSync(fd)) ||
      !sameManagedFile(expected, lstatSync(path, { throwIfNoEntry: false }))
    )
      throw changed();
    return hash.digest('hex');
  } finally {
    closeSync(fd);
  }
}
