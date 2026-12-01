import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { readTree, traceVerifier, verifierChanges } from '../gate/verifier.mjs';

const homes = [];
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'commit.gpgSign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();
}

const VERIFIER_SCRIPTS = {
  lint: 'node scripts/a.mjs && pnpm extra:check',
  'extra:check': 'node scripts/c.mjs --check',
  'format:check': 'oxfmt --check .',
  typecheck: 'tsc --noEmit && pnpm --filter @x/mobile typecheck',
};
const VERIFIER_INVENTORY = {
  executed: ['packages/core/migration.ts'],
  inputs: ['scripts/allowlist.json'],
  records: [],
  dynamic: [],
  spawns: [],
};

function verifierWorld(overrides = {}) {
  const repo = mkdtempSync(join(tmpdir(), 'gate-verifier-'));
  homes.push(repo);
  git(repo, 'init', '-q', '-b', 'main');
  const files = {
    'package.json': JSON.stringify({ scripts: VERIFIER_SCRIPTS, dependencies: { x: '1' } }),
    'apps/mobile/package.json': JSON.stringify({
      name: '@x/mobile',
      version: '1.0.0',
      scripts: { typecheck: 'tsc --noEmit -p tsconfig.json' },
    }),
    'apps/mobile/tsconfig.json': '{}',
    'pnpm-workspace.yaml':
      'packages:\n  - packages/*\n  # mobile\n  - "apps/*" # app\n\n  - deploy/relay\nshamefullyHoist: true\n',
    'scripts/a.mjs': "import { b } from './b.mjs';\nb();\n",
    'scripts/b.mjs': 'export function b() {}\n',
    'scripts/c.mjs': 'process.exit(0);\n',
    'scripts/allowlist.json': '[]',
    'scripts/unrelated.mjs': 'process.exit(0);\n',
    'packages/core/migration.ts':
      "import { shared } from './shared.js';\nimport type { T } from './types.js';\n",
    'packages/core/shared.ts': 'export const shared = 1;\n',
    'packages/core/types.ts': 'export type T = 1;\n',
    'packages/core/product.ts': 'export const product = 1;\n',
    'scripts/gate/verifier-inventory.json': JSON.stringify(VERIFIER_INVENTORY),
    ...overrides,
  };
  const commit = (message, entries) => {
    for (const [path, text] of Object.entries(entries)) {
      const file = join(repo, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
    git(repo, 'add', '-f', ...Object.keys(entries));
    git(
      repo,
      '-c',
      'user.name=Dev',
      '-c',
      'user.email=dev@example.invalid',
      'commit',
      '-qm',
      message,
    );
    return git(repo, 'rev-parse', 'HEAD');
  };
  const base = commit('verifier base', files);
  const change = (path, text) => {
    git(repo, 'checkout', '-q', '--detach', base);
    const head = commit(`change ${path}`, { [path]: text });
    return verifierChanges({ repo, base, candidate: head, changed: [path] });
  };
  return { repo, base, change };
}

it('traces the lint chain, its imports and the inventory from the trusted base', () => {
  const { repo, base } = verifierWorld();
  const traced = traceVerifier(readTree(repo, base), VERIFIER_INVENTORY);
  expect(traced.unresolved).toEqual([]);
  expect([...traced.manifests].sort()).toEqual(['apps/mobile/package.json', 'package.json']);
  expect([...traced.files].sort()).toEqual([
    'packages/core/migration.ts',
    'packages/core/shared.ts',
    'scripts/a.mjs',
    'scripts/b.mjs',
    'scripts/c.mjs',
  ]);
});

it('treats changes to the verifier as needing Vain', { timeout: 180_000 }, () => {
  const { change } = verifierWorld();
  for (const path of [
    'scripts/b.mjs',
    'scripts/c.mjs',
    'scripts/allowlist.json',
    'packages/core/migration.ts',
    'packages/core/shared.ts',
    'tsconfig.json',
    'packages/core/context.d.ts',
    'packages/core/style.d.css.ts',
    'scripts/unrelated.d.mts',
    '.oxlintrc.json',
    'packages/core/.oxlintrc.json',
    'packages/core/oxlint.config.ts',
    'packages/core/.oxfmtrc.jsonc',
    'packages/core/.gitignore',
    'packages/core/.editorconfig',
    '.npmrc',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'patches/typescript.patch',
    'node_modules/.bin/tsc',
    'oxlint-suppressions.json',
    '.pnp.cjs',
    'packages/core/package.yaml',
    'packages/core/shared.js',
    'packages/core/migration.js',
    'packages/core/shared/index.js',
    'packages/evil/package.json',
  ])
    expect(change(path, 'x\n'), path).toEqual([path]);
});

it('leaves ordinary changes to the gate', () => {
  const { change } = verifierWorld();
  for (const path of [
    'scripts/unrelated.mjs',
    'packages/core/product.ts',
    'packages/core/types.ts',
  ])
    expect(change(path, 'x\n'), path).toEqual([]);
});

it.each([
  ['pnpm -r typecheck', ['apps/mobile/package.json', 'package.json']],
  ['pnpm --filter @x/relay run typecheck', ['deploy/relay/package.json', 'package.json']],
])('follows %s into the workspace packages it runs', (typecheck, manifests) => {
  const { repo, base } = verifierWorld({
    'package.json': JSON.stringify({ scripts: { ...VERIFIER_SCRIPTS, typecheck } }),
    'deploy/relay/package.json': JSON.stringify({
      name: '@x/relay',
      scripts: typecheck.includes('relay') ? { typecheck: 'tsc --noEmit' } : {},
    }),
  });
  const traced = traceVerifier(readTree(repo, base), VERIFIER_INVENTORY);
  expect(traced.unresolved).toEqual([]);
  expect([...traced.manifests].sort()).toEqual(manifests);
});

it.each([
  ['a negated glob', "packages:\n  - packages/*\n  - '!apps/*'\n"],
  ['an inline list', 'packages: [packages/*, apps/*]\n'],
  ['a nested list', 'packages:\n  - packages/*\n  - - apps/*\n'],
])('refuses every PR when the workspace list on main contains %s', (_, workspace) => {
  const { change } = verifierWorld({ 'pnpm-workspace.yaml': workspace });
  expect(change('packages/core/product.ts', 'x\n')).toEqual([
    'unresolved verifier input: package.json#typecheck: pnpm --filter @x/mobile typecheck',
  ]);
});

it('compares every package.json field that can change which tool a check runs', () => {
  const { change } = verifierWorld();
  const root = { scripts: VERIFIER_SCRIPTS, dependencies: { x: '1' } };
  const mobile = {
    name: '@x/mobile',
    version: '1.0.0',
    scripts: { typecheck: 'tsc --noEmit -p tsconfig.json' },
  };
  const of = (path, value) => change(path, JSON.stringify(value));
  expect(of('package.json', { ...root, scripts: { lint: 'true' } })).toEqual(['package.json']);
  expect(of('package.json', { ...root, dependencies: { x: '2' } })).toEqual(['package.json']);
  expect(of('package.json', { ...root, bin: { tsc: './fake.mjs' } })).toEqual(['package.json']);
  expect(of('package.json', { ...root, description: 'new' })).toEqual([]);
  expect(of('apps/mobile/package.json', { ...mobile, version: '1.0.1' })).toEqual([]);
  expect(of('apps/mobile/package.json', { ...mobile, scripts: { typecheck: 'true' } })).toEqual([
    'apps/mobile/package.json',
  ]);
});

it.each([
  ['a shell pipeline', 'node scripts/c.mjs | true', 'package.json#lint: node scripts/c.mjs | true'],
  ['an unknown program', 'sh check', 'package.json#lint: sh check'],
  ['a node flag', 'node -e 1', 'package.json#lint: node -e 1'],
  ['a missing file', 'node scripts/gone.mjs', 'package.json#lint: node scripts/gone.mjs'],
  ['a missing script', 'pnpm gone', 'package.json#gone (missing script)'],
  ['an untracked config', 'oxlint -c my.json', 'package.json#lint: oxlint -c my.json'],
])('refuses every PR when the lint chain on main contains %s', (_, lint, reason) => {
  const { change } = verifierWorld({
    'package.json': JSON.stringify({ scripts: { ...VERIFIER_SCRIPTS, lint } }),
  });
  expect(change('packages/core/product.ts', 'x\n')).toEqual([
    `unresolved verifier input: ${reason}`,
  ]);
});

it('refuses every PR when a verifier import or the inventory cannot be resolved', () => {
  const refusal = (overrides) => verifierWorld(overrides).change('packages/core/product.ts', 'x\n');
  expect(refusal({ 'scripts/b.mjs': 'await import(process.argv[2]);\n' })).toEqual([
    'unresolved verifier input: scripts/b.mjs (dynamic import)',
  ]);
  expect(refusal({ 'scripts/b.mjs': "import './gone.mjs';\n" })).toEqual([
    'unresolved verifier input: scripts/b.mjs imports ./gone.mjs',
  ]);
  expect(refusal({ 'scripts/gate/verifier-inventory.json': '{' })).toEqual([
    'unresolved verifier input: scripts/gate/verifier-inventory.json (unreadable)',
  ]);
});
