import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { createIndex, localCommands, planJobs, ROOT, trackedFiles } from '../ci-plan.mjs';
import { pnpmCommand } from '../dev-package-manager.mjs';

export const PLAN_FILE = '.humanlayer/gate-plan.json';
const MEMORY_HEAVY_TEST = 'scripts/test/gate-verifier-inventory.test.mjs';

export function changesSince(base, root = ROOT) {
  const fields = execFileSync(
    'git',
    ['diff', '--name-status', '-z', '--no-renames', base, 'HEAD', '--'],
    { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, shell: false, windowsHide: true },
  ).split('\0');
  const changes = [];
  for (let at = 0; at < fields.length - 1; at += 2)
    changes.push({ status: fields[at].toLowerCase(), path: fields[at + 1] });
  return changes;
}

function write(base) {
  const index = createIndex(trackedFiles(), (file) => readFileSync(join(ROOT, file), 'utf8'));
  const changes = base ? changesSince(base) : [];
  const result = planJobs({ event: base ? 'pull_request' : 'push', changes, index });
  const file = join(ROOT, PLAN_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(result));
  process.stdout.write(`${result.tests}: ${result.reason}\n${result.jobs.join(', ')}\n`);
  return 0;
}

export function testCommands(plan) {
  const commands = localCommands({ ...plan, docsSite: false });
  if (commands.length === 0) return [];
  return [
    ...commands.map((args) => ({ args, env: { GATE_DEFER_TRACE: '1' } })),
    { args: ['vitest', 'run', MEMORY_HEAVY_TEST], env: {} },
  ];
}

function test() {
  const result = JSON.parse(readFileSync(join(ROOT, PLAN_FILE), 'utf8'));
  mkdirSync(join(homedir(), '.cache'), { recursive: true });
  for (const { args, env } of testCommands(result)) {
    const [command, commandArgs] = pnpmCommand(args);
    const child = spawnSync(command, commandArgs, {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: 'inherit',
      shell: false,
      windowsHide: true,
    });
    if (child.error) throw child.error;
    if (child.status !== 0) return child.status ?? 137;
  }
  return 0;
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) {
  const [mode, base] = process.argv.slice(2);
  if (mode === '--write') process.exitCode = write(base);
  else if (mode === '--test') process.exitCode = test();
  else throw new Error('Usage: node scripts/gate/post-merge-plan.mjs --write [base] | --test');
}
