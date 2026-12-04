import { randomUUID } from 'node:crypto';
import { renameSync, writeFileSync } from 'node:fs';

export function atomicWriteFile(target: string, content: string, mode?: number): void {
  const temporary = `${target}.${randomUUID()}.tmp`;
  writeFileSync(temporary, content, { encoding: 'utf8', mode });
  renameSync(temporary, target);
}
