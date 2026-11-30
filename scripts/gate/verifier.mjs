import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

import { LOCK_INPUTS } from './store.mjs';

export const VERIFIED_SCRIPTS = ['lint', 'format:check', 'typecheck'];
export const INVENTORY_PATH = 'scripts/gate/verifier-inventory.json';

const CONFIG_PATTERNS = [
  /(^|\/)\.?(oxlint|oxfmt|prettier|eslint)(rc)?(\.config)?(\.[^/]*)?$/,
  /(^|\/)\.(oxfmt|oxlint|prettier|eslint|git)ignore$/,
  /(^|\/)\.(gitattributes|gitmodules|editorconfig)$/,
  /(^|\/)[tj]sconfig[^/]*\.json$/,
  /(^|\/)(\.npmrc|\.pnpmrc|\.pnpmfile\.[cm]?js|pnpm-workspace\.yaml|pnpm-lock\.yaml)$/,
  /(^|\/)node_modules(\/|$)/,
  /^scripts\/[^/]*baseline[^/]*\.(json|mjs)$/,
  /^scripts\/lint-rules\//,
  /^scripts\/guardrails\.json$/,
];
const PACKAGE_KEYS_THAT_CANNOT_AFFECT_CHECKS = new Set([
  'version',
  'description',
  'keywords',
  'author',
  'license',
  'homepage',
  'repository',
  'bugs',
  'files',
]);
const TOOLS = new Set(['tsc', 'oxfmt', 'oxlint']);
const SHELL_SYNTAX = /[|;<>`$(){}*?!"'\\\n]|&(?!&)|(?<!&)&(?=[^&])|(^|\s)[A-Za-z_]\w*=/;
const IMPORT_PATTERN =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s*)(['"])(\.{1,2}\/[^'"\n]+)\1/gm;
const TYPE_IMPORT_PATTERN =
  /^\s*(?:import|export)\s+type\s+(?:[\w$]+|\*\s+as\s+[\w$]+|\{[^}]*\})\s+from\s+['"][^'"\n]+['"]/gm;
const DYNAMIC_PATTERN = /(?<![\w.$])(?:import|require)\s*\((?!\s*(?:['"][^'"\n]*['"]\s*\)|\)))/;
const CODE_PATTERN = /\.(?:[cm]?[jt]s|[jt]sx)$/;

function git(repo, args, input) {
  return execFileSync('git', args, {
    cwd: repo,
    input,
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
    maxBuffer: 256 * 1024 * 1024,
  });
}

export function readTree(repo, rev) {
  const paths = new Set(
    git(repo, ['ls-tree', '-r', '-z', '--name-only', rev]).toString().split('\0').filter(Boolean),
  );
  const cache = new Map();
  const load = (wanted) => {
    const missing = [...new Set(wanted)].filter((path) => paths.has(path) && !cache.has(path));
    if (missing.length === 0) return;
    const output = git(
      repo,
      ['cat-file', '--batch'],
      missing.map((path) => `${rev}:${path}\n`).join(''),
    );
    let offset = 0;
    for (const path of missing) {
      const end = output.indexOf(10, offset);
      const [, type, size] = output.subarray(offset, end).toString().split(' ');
      if (type !== 'blob') throw new Error(`Cannot read ${path} at ${rev}`);
      const length = Number(size);
      cache.set(path, output.subarray(end + 1, end + 1 + length).toString());
      offset = end + 1 + length + 1;
    }
  };
  return {
    paths,
    load,
    read: (path) => {
      load([path]);
      return cache.get(path);
    },
  };
}

function parsePackage(text) {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function readInventory(tree) {
  const text = tree.read(INVENTORY_PATH);
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text);
    return Array.isArray(value.executed) && Array.isArray(value.inputs) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function workspacePackage(tree, name) {
  const manifests = [...tree.paths].filter((path) =>
    /^(packages|apps)\/[^/]+\/package\.json$/.test(path),
  );
  tree.load(manifests);
  return manifests.find((path) => parsePackage(tree.read(path))?.name === name);
}

export function verifierEntries(tree) {
  const files = new Set();
  const manifests = new Set(['package.json']);
  const unresolved = [];
  const seen = new Set();
  const visit = (manifest, name) => {
    const key = `${manifest}#${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    const command = parsePackage(tree.read(manifest))?.scripts?.[name];
    if (typeof command !== 'string') {
      unresolved.push(`${key} (missing script)`);
      return;
    }
    const dir = posix.dirname(manifest);
    for (const part of command.split('&&').map((text) => text.trim())) {
      const refuse = () => unresolved.push(`${key}: ${part}`);
      if (!part || SHELL_SYNTAX.test(part)) {
        refuse();
        continue;
      }
      const words = part.split(/\s+/);
      if (words[0] === 'node') {
        const file = words[1] && posix.normalize(posix.join(dir, words[1]));
        if (!file || words[1].startsWith('-') || !tree.paths.has(file)) refuse();
        else files.add(file);
      } else if (words[0] === 'pnpm') {
        let rest = words.slice(1);
        let target = manifest;
        if (rest[0] === '--filter') {
          target = workspacePackage(tree, rest[1]);
          rest = rest.slice(2);
        }
        if (rest[0] === 'run') rest = rest.slice(1);
        if (!target || rest.length !== 1 || !/^[\w:-]+$/.test(rest[0])) {
          refuse();
          continue;
        }
        manifests.add(target);
        visit(target, rest[0]);
      } else if (TOOLS.has(words[0])) {
        for (let index = 1; index < words.length; index += 1) {
          if (!/^(-p|--project|-c|--config)$/.test(words[index])) continue;
          const config = words[index + 1] && posix.normalize(posix.join(dir, words[index + 1]));
          if (!config || !tree.paths.has(config) || !isVerifierConfig(config)) refuse();
        }
        if (words.some((word) => /^--?[\w-]+=.*(config|json|rc)/.test(word))) refuse();
      } else {
        refuse();
      }
    }
  };
  for (const name of VERIFIED_SCRIPTS) {
    if (typeof parsePackage(tree.read('package.json'))?.scripts?.[name] === 'string')
      visit('package.json', name);
    else unresolved.push(`package.json#${name} (missing script)`);
  }
  return { files, manifests, unresolved };
}

function importCandidates(from, specifier) {
  const path = posix.normalize(posix.join(posix.dirname(from), specifier));
  return [
    path,
    path.replace(/\.js$/, '.ts'),
    path.replace(/\.js$/, '.tsx'),
    path.replace(/\.mjs$/, '.mts'),
  ];
}

export function traceVerifier(tree, inventory) {
  const entries = verifierEntries(tree);
  const unresolved = [...entries.unresolved];
  const files = new Set();
  const dynamic = new Set(inventory?.dynamic ?? []);
  let pending = [...entries.files, ...(inventory?.executed ?? [])];
  while (pending.length > 0) {
    const wave = [...new Set(pending)].filter((path) => !files.has(path));
    pending = [];
    tree.load(wave);
    for (const file of wave) {
      files.add(file);
      const source = tree.read(file);
      if (source === undefined) {
        unresolved.push(`${file} (missing)`);
        continue;
      }
      if (!CODE_PATTERN.test(file)) continue;
      const text = source.replaceAll(TYPE_IMPORT_PATTERN, '');
      if (DYNAMIC_PATTERN.test(text) && !dynamic.has(file))
        unresolved.push(`${file} (dynamic import)`);
      for (const match of text.matchAll(IMPORT_PATTERN)) {
        const found = importCandidates(file, match[2]).find((path) => tree.paths.has(path));
        if (found) pending.push(found);
        else unresolved.push(`${file} imports ${match[2]}`);
      }
    }
  }
  return { files, manifests: entries.manifests, unresolved };
}

export function isVerifierConfig(path) {
  return (
    CONFIG_PATTERNS.some((pattern) => pattern.test(path)) ||
    LOCK_INPUTS.some((input) => path === input || path.startsWith(`${input}/`))
  );
}

export function packageChange(before, after) {
  const from = parsePackage(before);
  const to = parsePackage(after);
  if (!from || !to) return true;
  return [...new Set([...Object.keys(from), ...Object.keys(to)])].some(
    (key) =>
      !PACKAGE_KEYS_THAT_CANNOT_AFFECT_CHECKS.has(key) &&
      JSON.stringify(from[key]) !== JSON.stringify(to[key]),
  );
}

export function verifierChanges({ repo, base, candidate, changed }) {
  const tree = readTree(repo, base);
  const inventory = readInventory(tree);
  const { files, unresolved } = traceVerifier(tree, inventory);
  const inputs = new Set(inventory?.inputs ?? []);
  const refused = unresolved.map((reason) => `unresolved verifier input: ${reason}`);
  if (!inventory) refused.unshift(`unresolved verifier input: ${INVENTORY_PATH} (unreadable)`);
  const after = readTree(repo, candidate);
  const touched = changed.filter((path) => {
    if (files.has(path) || inputs.has(path) || isVerifierConfig(path)) return true;
    return (
      posix.basename(path) === 'package.json' && packageChange(tree.read(path), after.read(path))
    );
  });
  return [...touched, ...refused];
}
