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
  /\.d\.(?:[^/]+\.)?[cm]?ts$/,
  /(^|\/)(\.npmrc|\.pnpmrc|\.pnpmfile\.[cm]?js|pnpm-workspace\.yaml|pnpm-lock\.yaml)$/,
  /(^|\/)(\.pnp\.[cm]?js|package\.(yaml|json5)|[^/]*-suppressions\.json)$/,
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

function workspaceGlobs(text) {
  const lines = (text ?? '').split(/\r?\n/);
  const start = lines.indexOf('packages:');
  if (start < 0 || lines.indexOf('packages:', start + 1) >= 0) return undefined;
  const globs = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    const item = /^\s*-\s+(['"]?)([\w./-]+(?:\/\*)?)\1\s*(?:#.*)?$/.exec(line);
    if (item) globs.push(item[2]);
    else if (/^[\w'"]/.test(line)) break;
    else return undefined;
  }
  return globs;
}

function workspaceManifests(tree) {
  const globs = workspaceGlobs(tree.read('pnpm-workspace.yaml'));
  if (!globs) return undefined;
  const dirs = new Set(globs);
  const manifests = [...tree.paths].filter((path) => {
    if (posix.basename(path) !== 'package.json') return false;
    const dir = posix.dirname(path);
    return dirs.has(dir) || dirs.has(`${posix.dirname(dir)}/*`);
  });
  tree.load(manifests);
  return manifests;
}

export function verifierEntries(tree) {
  const files = new Set();
  const manifests = new Set(['package.json']);
  const commands = [];
  const unresolved = [];
  const seen = new Set();
  const visit = (manifest, name) => {
    const key = `${manifest}#${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    manifests.add(manifest);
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
      const [program, ...args] = part.split(/\s+/);
      if (program === 'pnpm') {
        const targets = pnpmTargets(tree, manifest, args);
        if (!targets) refuse();
        for (const [target, script] of targets ?? []) visit(target, script);
        continue;
      }
      commands.push({ program, args, dir });
      if (program === 'node') {
        const file = args[0] && posix.normalize(posix.join(dir, args[0]));
        if (!file || args[0].startsWith('-') || !tree.paths.has(file)) refuse();
        else files.add(file);
      } else if (TOOLS.has(program)) {
        const configs = args.flatMap((arg, index) =>
          /^(-p|--project|-c|--config)$/.test(arg) ? [args[index + 1]] : [],
        );
        const known = configs.every((config) => {
          const path = config && posix.normalize(posix.join(dir, config));
          return path && tree.paths.has(path) && isVerifierConfig(path);
        });
        if (!known || args.some((arg) => /^--?[\w-]+=.*(config|json|rc)/.test(arg))) refuse();
      } else {
        refuse();
      }
    }
  };
  for (const name of VERIFIED_SCRIPTS) visit('package.json', name);
  return { files, manifests, commands, unresolved };
}

function pnpmTargets(tree, manifest, words) {
  let rest = [...words];
  let select = () => [manifest];
  if (rest[0] === '-r' || rest[0] === '--recursive') {
    rest = rest.slice(1);
    select = (script) =>
      workspaceManifests(tree)?.filter((path) => parsePackage(tree.read(path))?.scripts?.[script]);
  } else if (rest[0] === '--filter') {
    const name = rest[1];
    rest = rest.slice(2);
    select = () =>
      workspaceManifests(tree)?.filter((path) => parsePackage(tree.read(path))?.name === name);
  }
  if (rest[0] === 'run') rest = rest.slice(1);
  if (rest.length !== 1 || !/^[\w:-]+$/.test(rest[0])) return undefined;
  const targets = select(rest[0]);
  if (!targets || targets.length === 0) return undefined;
  return targets.map((target) => [target, rest[0]]);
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

function stem(path) {
  return path.replace(/\.[^./]+$/, '');
}

export function shadowsVerifierFile(files) {
  const stems = new Set([...files].filter((path) => CODE_PATTERN.test(path)).map(stem));
  const indexed = new Set(
    [...stems]
      .filter((path) => posix.basename(path) === 'index')
      .map((path) => posix.dirname(path)),
  );
  return (path) => {
    if (stems.has(path) || stems.has(stem(path)) || indexed.has(stem(path))) return true;
    return posix.basename(stem(path)) === 'index' && stems.has(posix.dirname(path));
  };
}

export function verifierChanges({ repo, base, candidate, changed }) {
  const tree = readTree(repo, base);
  const inventory = readInventory(tree);
  const { files, unresolved } = traceVerifier(tree, inventory);
  const inputs = new Set(inventory?.inputs ?? []);
  const refused = unresolved.map((reason) => `unresolved verifier input: ${reason}`);
  if (!inventory) refused.unshift(`unresolved verifier input: ${INVENTORY_PATH} (unreadable)`);
  const after = readTree(repo, candidate);
  const shadows = shadowsVerifierFile(files);
  const touched = changed.filter((path) => {
    if (files.has(path) || inputs.has(path) || isVerifierConfig(path)) return true;
    if (!tree.paths.has(path) && shadows(path)) return true;
    return (
      posix.basename(path) === 'package.json' && packageChange(tree.read(path), after.read(path))
    );
  });
  return [...touched, ...refused];
}
