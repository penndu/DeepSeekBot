import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

export const VERIFIED_SCRIPTS = ['lint', 'format:check', 'typecheck'];

const CONFIG_PATTERNS = [
  /^\.oxlintrc[^/]*$/,
  /^\.oxfmtrc[^/]*$/,
  /^\.oxfmtignore$/,
  /(^|\/)tsconfig[^/]*\.json$/,
  /^scripts\/[^/]*baseline[^/]*\.(json|mjs)$/,
  /^scripts\/lint-rules\//,
  /^scripts\/guardrails\.json$/,
];
const IMPORT_PATTERN =
  /(?:from\s+|import\s*\(\s*|require\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm;
const NODE_FILE_PATTERN = /\bnode\s+((?:\.\/)?[\w./-]+\.(?:mjs|cjs|js))/g;
const PNPM_SCRIPT_PATTERN = /\bpnpm\s+(?:run\s+)?([\w:-]+)/g;
const TRACE_LIMIT = 2_000;

function show(repo, rev, path) {
  try {
    return execFileSync('git', ['show', `${rev}:${path}`], {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
}

export function packageScripts(repo, rev) {
  const text = show(repo, rev, 'package.json');
  if (text === undefined) return {};
  try {
    return JSON.parse(text).scripts ?? {};
  } catch {
    return {};
  }
}

export function verifierEntryFiles(scripts) {
  const files = new Set();
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name) || typeof scripts[name] !== 'string') return;
    seen.add(name);
    const command = scripts[name];
    for (const match of command.matchAll(NODE_FILE_PATTERN)) files.add(posix.normalize(match[1]));
    for (const match of command.matchAll(PNPM_SCRIPT_PATTERN)) visit(match[1]);
  };
  for (const name of VERIFIED_SCRIPTS) visit(name);
  return files;
}

function resolveImport(repo, rev, from, specifier) {
  const base = posix.normalize(posix.join(posix.dirname(from), specifier));
  for (const candidate of [base, `${base}.mjs`, `${base}.js`, `${base}/index.mjs`]) {
    if (show(repo, rev, candidate) !== undefined) return candidate;
  }
  return undefined;
}

export function verifierFiles(repo, rev) {
  const pending = [...verifierEntryFiles(packageScripts(repo, rev))];
  const files = new Set();
  while (pending.length > 0 && files.size < TRACE_LIMIT) {
    const file = pending.pop();
    if (files.has(file)) continue;
    const text = show(repo, rev, file);
    if (text === undefined) continue;
    files.add(file);
    for (const match of text.matchAll(IMPORT_PATTERN)) {
      const resolved = resolveImport(repo, rev, file, match[1]);
      if (resolved && !files.has(resolved)) pending.push(resolved);
    }
  }
  return files;
}

export function isVerifierConfig(path) {
  return CONFIG_PATTERNS.some((pattern) => pattern.test(path));
}

function mergeBase(repo, base, head) {
  return execFileSync('git', ['merge-base', base, head], {
    cwd: repo,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();
}

export function verifierChanges({ repo, base, head, changed }) {
  const files = verifierFiles(repo, base);
  const touched = changed.filter((path) => isVerifierConfig(path) || files.has(path));
  if (changed.includes('package.json')) {
    const before = JSON.stringify(packageScripts(repo, mergeBase(repo, base, head)));
    const after = JSON.stringify(packageScripts(repo, head));
    if (before !== after) touched.push('package.json#scripts');
  }
  return touched;
}
