import { execFileSync } from 'node:child_process';
import { runSteps } from './accepted-git.js';
import { MemoryAcceptError } from './accepted-types.js';
import { clipJsonText, jsonTextBytes } from '../kernel/json-text-budget.js';

export const MEMORY_ANSWER_BYTES_DEFAULT = 256 * 1024;
export const MEMORY_ANSWER_BYTES_MIN = 1024;
export const MEMORY_ANSWER_BYTES_MAX = 512 * 1024;
export const MEMORY_DIFF_FILES_MAX = 500;

export function validMemoryAnswerBytes(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= MEMORY_ANSWER_BYTES_MIN &&
    (value as number) <= MEMORY_ANSWER_BYTES_MAX
  );
}

export function runCapped(
  root: string,
  args: string[],
  maxBytes: number,
): { bytes: Buffer; truncated: boolean } {
  const step = runSteps(root, args, maxBytes + 1).next();
  if (step.done) return { bytes: step.value, truncated: false };
  try {
    const bytes = execFileSync('git', step.value.args, {
      ...step.value.options,
      shell: false,
      windowsHide: true,
    });
    return { bytes, truncated: false };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: unknown };
    if (failure.code === 'ENOBUFS' && Buffer.isBuffer(failure.stdout))
      return { bytes: failure.stdout.subarray(0, maxBytes), truncated: true };
    throw new MemoryAcceptError(
      'memory-invalid',
      `Memory Git operation failed: ${args[0] ?? 'unknown'}`,
    );
  }
}

export function clipPatch(
  patch: string,
  maxBytes: number,
  cut: boolean,
): { diff: string; complete: number; truncated: boolean } {
  const sections = patch === '' ? [] : patch.split(/(?=^diff --git )/mu);
  let used = 2;
  let complete = 0;
  const kept: string[] = [];
  for (const [index, section] of sections.entries()) {
    const cost = jsonTextBytes(section) - 2;
    const last = index === sections.length - 1;
    if (used + cost <= maxBytes && !(cut && last)) {
      kept.push(section);
      used += cost;
      complete += 1;
      continue;
    }
    const clipped = clipJsonText(section, maxBytes - used + 2);
    if (clipped.text !== '') kept.push(clipped.text);
    return { diff: kept.join(''), complete, truncated: true };
  }
  return { diff: kept.join(''), complete, truncated: false };
}
