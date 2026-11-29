import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const LOCK_INPUTS = ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'patches'];

function git(repo, args, encoding = 'utf8') {
  return execFileSync('git', args, {
    cwd: repo,
    encoding,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    maxBuffer: 256 * 1024 * 1024,
  });
}

function objectId(repo, rev, path) {
  try {
    return git(repo, ['rev-parse', `${rev}:${path}`]).trim();
  } catch {
    return 'none';
  }
}

export function lockInputsKey(repo, rev) {
  return LOCK_INPUTS.map((path) => `${path}=${objectId(repo, rev, path)}`).join(';');
}

export function exportLockInputs(repo, rev, dir) {
  mkdirSync(dir, { recursive: true });
  const listed = git(repo, ['ls-tree', '-r', '--name-only', '-z', rev, '--', ...LOCK_INPUTS]);
  for (const path of listed.split('\0').filter(Boolean)) {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, git(repo, ['show', `${rev}:${path}`], 'buffer'));
  }
}

export function storePlan({ baseKey, candidateKey, sharedVolume, runId }) {
  if (baseKey === candidateKey) return { mode: 'shared', volume: sharedVolume, source: 'base' };
  return { mode: 'private', volume: `${sharedVolume}-run-${runId}`, source: 'candidate' };
}
