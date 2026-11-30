import { spawnSync } from 'node:child_process';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';

const LIFECYCLE = ['preinstall', 'install', 'postinstall'];

export function pendingBuilds(root) {
  const { allowBuilds = {} } = parse(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'));
  const allowed = Object.keys(allowBuilds).filter((name) => allowBuilds[name] === true);
  const virtualStore = join(root, 'node_modules/.pnpm');
  const builds = [];
  const entries = readdirSync(virtualStore, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  );
  for (const { name: entry } of entries)
    for (const name of allowed) {
      const dir = join(virtualStore, entry, 'node_modules', name);
      if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
      const { scripts = {} } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      for (const script of LIFECYCLE) if (scripts[script]) builds.push({ dir, name, script });
    }
  return builds;
}

function main() {
  for (const { dir, name, script } of pendingBuilds(process.cwd())) {
    const started = Date.now();
    const child = spawnSync('npm', ['--ignore-scripts', 'run', script], {
      cwd: dir,
      stdio: 'inherit',
      shell: false,
      windowsHide: true,
    });
    if (child.error) throw child.error;
    process.stdout.write(`${name} ${script}: exit ${child.status} in ${Date.now() - started} ms\n`);
    if (child.status !== 0) return child.status ?? 137;
  }
  return 0;
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) process.exitCode = main();
