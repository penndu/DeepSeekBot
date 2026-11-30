import childProcess from 'node:child_process';
import fs from 'node:fs';
import { registerHooks, syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, threadId } from 'node:worker_threads';

const { GATE_TRACE_DIR: dir, GATE_TRACE_ROOT: root } = process.env;
const log = path.join(dir, `${process.pid}-${isMainThread ? 0 : threadId}-${Date.now()}.tsv`);
const append = fs.appendFileSync;
const seen = new Set();

function record(kind, value) {
  const line = `${kind}\t${value}\n`;
  if (seen.has(line)) return;
  seen.add(line);
  append(log, line);
}

function note(kind, target) {
  if (target === undefined || target === null || typeof target === 'number') return;
  let file;
  try {
    file = target instanceof URL ? fileURLToPath(target) : String(target);
  } catch {
    return;
  }
  const relative = path.relative(root, path.resolve(file)).split(path.sep).join('/');
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return;
  if (relative.startsWith('.git/') || relative.split('/').includes('node_modules')) return;
  record(kind, relative);
}

function wrap(owner, name, before) {
  const original = owner[name];
  if (typeof original !== 'function') return;
  owner[name] = Object.assign(function wrapped(...args) {
    before(...args);
    return original.apply(this, args);
  }, original);
}

for (const name of ['readFileSync', 'readFile', 'createReadStream', 'openSync', 'open'])
  wrap(fs, name, (target) => note('read', target));
for (const name of ['readFile', 'open']) wrap(fs.promises, name, (target) => note('read', target));
for (const name of ['copyFileSync', 'cpSync', 'copyFile'])
  wrap(fs, name, (target) => note('read', target));

function spawned(command, args, options) {
  const settings = Array.isArray(args) ? options : args;
  const name = path.basename(String(command)).replace(/\.(exe|cmd)$/i, '');
  record('spawn', name);
  if (settings?.env && !settings.env.NODE_OPTIONS?.includes(import.meta.url))
    record('untraced', name);
}
for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'fork'])
  wrap(childProcess, name, spawned);
for (const name of ['exec', 'execSync'])
  wrap(childProcess, name, (command) => record('shell', command));

syncBuiltinESMExports();
registerHooks({
  load(url, context, next) {
    if (url.startsWith('file:')) note('exec', new URL(url));
    return next(url, context);
  },
});
