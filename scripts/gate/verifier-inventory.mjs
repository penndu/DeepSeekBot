import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  INVENTORY_PATH,
  isVerifierConfig,
  readTree,
  traceVerifier,
  verifierEntries,
} from './verifier.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PRELOAD = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), 'verifier-trace.mjs'));
const MEMORY_FOR_PARALLEL_TRACE = 10 * 1024 ** 3;
const TOOL_PACKAGES = { tsc: 'typescript', oxfmt: 'oxfmt', oxlint: 'oxlint' };
const SOURCE_PATTERN = /\.(?:[cm]?[jt]sx?|css|html|mdx?|astro|py|swift|kt|java|go|c|h|rs)$/;

const SUBJECT_PATTERNS = [
  /^(?:packages|apps)\/[^/]+\/package\.json$/,
  /^package\.json$/,
  /^\.github\/workflows\//,
  /^packages\/deepseekbot\/cordis[^/]*\.yml$/,
  /^design\/tokens\//,
];

function toolScript(root, tool) {
  const name = TOOL_PACKAGES[tool];
  const dir = join(root, 'node_modules', name);
  const { bin } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  return join(dir, typeof bin === 'string' ? bin : bin[tool]);
}

export function tracedCommands(root = ROOT) {
  const { commands, unresolved } = verifierEntries(readTree(root, 'HEAD'));
  if (unresolved.length > 0) throw new Error(`Cannot trace ${unresolved.join(', ')}`);
  return commands.map(({ program, args, dir }) => ({
    argv: program === 'node' ? args : [toolScript(root, program), ...args],
    cwd: join(root, dir),
  }));
}

function run({ argv, cwd }, env) {
  return new Promise((done) => {
    const child = spawn(process.execPath, argv, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
    });
    const command = argv.join(' ');
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => done({ command, code: 1, output: String(error) }));
    child.on('close', (code) => done({ command, code, output: output.slice(-2_000) }));
  });
}

export function traceBudget(memoryLimit = process.constrainedMemory()) {
  if (!memoryLimit || memoryLimit >= MEMORY_FOR_PARALLEL_TRACE) return { parallelism: 4, env: {} };
  return { parallelism: 1, env: { GOMEMLIMIT: String(Math.floor(memoryLimit / 2)) } };
}

export async function traceCommands(commands, root = ROOT) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-trace-'));
  const budget = traceBudget();
  const env = {
    ...process.env,
    ...budget.env,
    GATE_TRACE_DIR: dir,
    GATE_TRACE_ROOT: root,
    NODE_OPTIONS: `--import=${PRELOAD.href}`,
  };
  try {
    const pending = [...commands];
    const results = [];
    await Promise.all(
      Array.from({ length: budget.parallelism }, async () => {
        while (pending.length > 0) results.push(await run(pending.shift(), env));
      }),
    );
    const trace = {};
    for (const file of readdirSync(dir))
      for (const line of readFileSync(join(dir, file), 'utf8').split('\n').filter(Boolean)) {
        const [kind, value] = line.split('\t');
        (trace[kind] ??= new Set()).add(value);
      }
    return { trace, failures: results.filter(({ code }) => code !== 0) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function inventoryProblems({ trace, inventory, tracked, traced = [] }) {
  const problems = [];
  const executed = new Set([...inventory.executed, ...traced]);
  const inputs = new Set(inventory.inputs);
  const records = new Set(inventory.records);
  const spawns = new Set(inventory.spawns);
  for (const path of trace.exec ?? [])
    if (tracked.has(path) && !executed.has(path) && !isVerifierConfig(path))
      problems.push(`executed but not listed: ${path}`);
  for (const path of trace.read ?? []) {
    if (!tracked.has(path) || executed.has(path) || inputs.has(path) || records.has(path)) continue;
    if (isVerifierConfig(path) || SOURCE_PATTERN.test(path)) continue;
    if (SUBJECT_PATTERNS.some((pattern) => pattern.test(path))) continue;
    problems.push(`read but not listed: ${path}`);
  }
  for (const name of trace.spawn ?? [])
    if (!spawns.has(name)) problems.push(`spawned but not listed: ${name}`);
  for (const name of trace.untraced ?? [])
    if (name !== 'git') problems.push(`child ran outside the trace: ${name}`);
  for (const command of trace.shell ?? []) problems.push(`shell command in a check: ${command}`);
  for (const path of [...inventory.executed, ...inputs, ...records])
    if (!tracked.has(path)) problems.push(`listed but not tracked: ${path}`);
  return problems.sort();
}

const CALL_PATTERN =
  /^(?:\d+\s+)?(\w+)\((?:(AT_FDCWD|-?\d+)(?:<([^>]*)>)?, )?"((?:[^"\\]|\\.)*)".*= (-1 ENOENT|\d+)/;
const CHILD_CALL = /^(?:\d+\s+)?(?:clone3?|v?fork)\(/;
const CHILD_PATTERN = /^(?:\d+\s+)?(?:clone3?|v?fork)\((.*)\)\s+= (\d+)/;
const FCHDIR_PATTERN = /^(?:\d+\s+)?fchdir\(\d+(?:<([^>]*)>)?\)\s+= 0/;
const RESOLVED_EXTENSION = /\.[cm]?[jt]sx?$/;
const RESOLVABLE = ['js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs', 'mts', 'cts'];
const PATHS_FROM_WORKING_DIRECTORY = new Set(['inotify_add_watch']);
const CONFIG_DATA = /\.(?:json[c5]?|ya?ml|toml|ini|txt)$/;
const CHECKED_DATA = [
  /^(?:packages|apps)\/.*\.json$/,
  /(^|\/)fixtures\//,
  /^\.(?:github|claude|agents)\//,
  ...SUBJECT_PATTERNS,
];
const OTHER_CHECK = /execve\([^\n]*(?:oxlint|\/tsc\b|tsgolint|scripts\/)/;
const GIT_REVISION_PATH = /^[\w./-]+:/;
const IMPORT_PROBE = /\.[cm]?[jt]sx?\.(json|node)$|\.d\.[cm]?ts$/;
const CONFIG_LIKE = /^\.|\.config\./;
const HARMLESS_LOOKUPS = new Set(['package.json', '.mailmap']);

function probesPlainSource(path, tracked, guarded) {
  if (!RESOLVED_EXTENSION.test(path)) return false;
  const stem = path.replace(RESOLVED_EXTENSION, '');
  const siblings = RESOLVABLE.map((extension) => `${stem}.${extension}`).filter((sibling) =>
    tracked.has(sibling),
  );
  return siblings.length > 0 && !siblings.some(guarded);
}

function pidOf(line) {
  return /^\d+/.exec(line)?.[0] ?? '';
}

function joinSplitCalls(strace) {
  const started = new Map();
  const lines = [];
  for (const line of strace.split('\n')) {
    const pid = pidOf(line);
    const resumed = /<\.\.\. \w+ resumed>(.*)$/.exec(line);
    if (line.endsWith('<unfinished ...>')) {
      const call = { text: line.slice(0, -'<unfinished ...>'.length) };
      started.set(pid, call);
      if (CHILD_CALL.test(call.text)) {
        call.placed = true;
        lines.push(call);
      }
    } else if (resumed && started.has(pid)) {
      const call = started.get(pid);
      call.text += resumed[1];
      if (!call.placed) lines.push(call);
      started.delete(pid);
    } else lines.push({ text: line });
  }
  return lines.map(({ text }) => text);
}

function trackDirectories(lines, root) {
  const first = pidOf(lines.find((line) => CALL_PATTERN.test(line)) ?? '');
  const directories = new Map([[first, { path: root }]]);
  const directory = (pid) => {
    if (!directories.has(pid)) directories.set(pid, { path: undefined });
    return directories.get(pid);
  };
  return {
    resolvePath(line, [, syscall, dirfd, annotated, target]) {
      if (target.startsWith('/')) return posix.normalize(target);
      const fromDescriptor =
        dirfd && dirfd !== 'AT_FDCWD' && !PATHS_FROM_WORKING_DIRECTORY.has(syscall);
      const base = fromDescriptor ? annotated : directory(pidOf(line)).path;
      return base?.startsWith('/') ? posix.join(base, target) : undefined;
    },
    move(line, path) {
      directory(pidOf(line)).path = path;
    },
    start(line) {
      const child = CHILD_PATTERN.exec(line);
      if (!child) return;
      const [, args, pid] = child;
      const parent = directory(pidOf(line));
      const inherited = args.includes('CLONE_FS') ? parent : { ...parent };
      directories.set(pid, directories.has(pid) ? { path: undefined } : inherited);
    },
  };
}

export function lookupProblems({ strace, root, tracked, inventory }) {
  const listed = [...inventory.inputs, ...inventory.records].map((path) => posix.basename(path));
  const known = new Set([...HARMLESS_LOOKUPS, ...listed]);
  const problems = new Set();
  const inventoried = new Set([...inventory.executed, ...inventory.inputs, ...inventory.records]);
  const formatsEveryFile = /execve\([^\n]*oxfmt[^\n]*--check/.test(strace);
  if (formatsEveryFile && OTHER_CHECK.test(strace))
    return ['one log holds format:check and another check; record each check in its own log'];
  const lines = joinSplitCalls(strace);
  const { resolvePath, move, start } = trackDirectories(lines, root);
  for (const line of lines) {
    start(line);
    const moved = FCHDIR_PATTERN.exec(line);
    if (moved) move(line, moved[1]);
    const call = CALL_PATTERN.exec(line);
    if (!call) continue;
    const [, syscall, , , target, result] = call;
    if (target === '') continue;
    const absolute = resolvePath(line, call);
    if (syscall === 'chdir' && result === '0') move(line, absolute);
    const missing = result === '-1 ENOENT';
    if (missing && GIT_REVISION_PATH.test(target)) continue;
    if (!absolute) {
      problems.add(`looked up from an unknown directory: ${syscall} ${target}`);
      continue;
    }
    if (!absolute.startsWith(`${root}/`)) continue;
    const path = absolute.slice(root.length + 1);
    const name = posix.basename(path);
    if (path === '.git' || path.startsWith('.git/')) continue;
    if (path.split('/').includes('node_modules')) continue;
    if (missing && IMPORT_PROBE.test(name)) continue;
    if (!missing) {
      if (!syscall.startsWith('open') || !tracked.has(path) || formatsEveryFile) continue;
      if (inventoried.has(path) || isVerifierConfig(path) || SOURCE_PATTERN.test(path)) continue;
      if (name === 'package.json' || CHECKED_DATA.some((pattern) => pattern.test(path))) continue;
      if (CONFIG_DATA.test(name) || CONFIG_LIKE.test(name))
        problems.add(`opened but not listed: ${path}`);
      continue;
    }
    if (tracked.has(path) || known.has(name) || isVerifierConfig(path)) continue;
    if (!CONFIG_LIKE.test(name) && (!name.includes('.') || SOURCE_PATTERN.test(name))) continue;
    const guarded = (sibling) => inventoried.has(sibling) || isVerifierConfig(sibling);
    if (probesPlainSource(path, tracked, guarded)) continue;
    problems.add(`looked up but not guarded: ${path}`);
  }
  return [...problems].sort();
}

export function trackedFiles(root = ROOT) {
  return readTree(root, 'HEAD').paths;
}

export function tracedFiles(inventory, root = ROOT) {
  return traceVerifier(readTree(root, 'HEAD'), inventory).files;
}

export function readInventoryFile(root = ROOT) {
  return JSON.parse(readFileSync(join(root, INVENTORY_PATH), 'utf8'));
}

function report(problems, message) {
  for (const problem of problems) process.stderr.write(`${problem}\n`);
  if (problems.length > 0) process.exitCode = 1;
  else process.stdout.write(`${message}\n`);
}

async function main(mode, rest) {
  if (mode === '--strace' && rest.length > 1) {
    const [root, ...files] = rest;
    const tracked = trackedFiles();
    const inventory = readInventoryFile();
    report(
      files.flatMap((file) =>
        lookupProblems({ strace: readFileSync(file, 'utf8'), root, tracked, inventory }),
      ),
      'Every config lookup is guarded',
    );
    return;
  }
  if (!['--check', '--write'].includes(mode))
    throw new Error(
      'Usage: node scripts/gate/verifier-inventory.mjs --check|--write|--strace <traced root> <strace log>...',
    );
  const { trace, failures } = await traceCommands(tracedCommands());
  for (const { command, code, output } of failures)
    process.stderr.write(`${command} exited ${String(code)}; its trace is incomplete\n${output}\n`);
  if (failures.length > 0) {
    process.exitCode = 1;
    return;
  }
  const tracked = trackedFiles();
  const inventory = readInventoryFile();
  if (mode === '--write') {
    inventory.executed = [...trace.exec]
      .filter((path) => tracked.has(path) && !isVerifierConfig(path))
      .sort();
    writeFileSync(join(ROOT, INVENTORY_PATH), `${JSON.stringify(inventory, null, 2)}\n`);
  }
  const traced = tracedFiles(inventory);
  const problems = inventoryProblems({ trace, inventory, tracked, traced });
  report(problems, `Verifier inventory matches ${String(trace.exec.size)} executed files`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main(process.argv[2], process.argv.slice(3));
