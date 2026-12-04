import { describe, expect, it } from 'vitest';

import {
  inventoryProblems,
  lookupProblems,
  readInventoryFile,
  traceCommands,
  tracedCommands,
  traceBudget,
  tracedFiles,
  trackedFiles,
} from '../gate/verifier-inventory.mjs';
import { readTree, traceVerifier } from '../gate/verifier.mjs';

const inventory = readInventoryFile();
const GIB = 1024 ** 3;

it.each([0, 10 * GIB + 1, 2 ** 64])(
  'keeps parallel traces with a memory limit of %s bytes',
  (limit) => {
    expect(traceBudget(limit)).toEqual({ parallelism: 4, env: {} });
  },
);

it.each([6, 10])('runs traces serially with a Go memory budget at %s GiB', (limitGiB) => {
  expect(traceBudget(limitGiB * GIB)).toEqual({
    parallelism: 1,
    env: { GOMEMLIMIT: String((limitGiB * GIB) / 2) },
  });
});

it('resolves every verifier entry point and import in this checkout', () => {
  const { files, unresolved } = traceVerifier(readTree(process.cwd(), 'HEAD'), inventory);
  expect(unresolved).toEqual([]);
  for (const path of inventory.executed) expect(files).toContain(path);
});

describe('inventory problems', () => {
  const tracked = new Set(['scripts/a.mjs', 'scripts/a.json', 'packages/x/src/a.ts']);
  const listed = { executed: ['scripts/a.mjs'], inputs: [], records: [], spawns: ['git'] };
  const problems = (trace) =>
    inventoryProblems({
      tracked,
      inventory: listed,
      trace: Object.fromEntries(Object.entries(trace).map(([kind, list]) => [kind, new Set(list)])),
    });

  it('accepts listed code, checked sources and untracked files', () => {
    expect(
      problems({
        exec: ['scripts/a.mjs'],
        read: ['packages/x/src/a.ts', 'lib/out.json'],
        spawn: ['git'],
      }),
    ).toEqual([]);
  });

  it('accepts unlisted code that the static trace already guards', () => {
    const trace = { exec: new Set(['packages/x/src/a.ts', 'scripts/a.mjs']) };
    const traced = ['packages/x/src/a.ts'];
    expect(inventoryProblems({ tracked, inventory: listed, trace, traced })).toEqual([]);
    expect(inventoryProblems({ tracked, inventory: listed, trace })).toEqual([
      'executed but not listed: packages/x/src/a.ts',
    ]);
  });

  it('reports unlisted code, data, programs, shells and untraced children', () => {
    expect(
      problems({
        exec: ['packages/x/src/a.ts'],
        read: ['scripts/a.json'],
        spawn: ['curl'],
        shell: ['true'],
        untraced: ['node'],
      }),
    ).toEqual([
      'child ran outside the trace: node',
      'executed but not listed: packages/x/src/a.ts',
      'read but not listed: scripts/a.json',
      'shell command in a check: true',
      'spawned but not listed: curl',
    ]);
  });
});

it('reports an unlisted config file that a native tool opened', () => {
  const whole = '12 openat(AT_FDCWD, "/w/repo/policy.toml", O_RDONLY) = 7';
  const split = [
    '12 openat(AT_FDCWD, "/w/repo/policy.toml", O_RDONLY <unfinished ...>',
    '13 access("/etc/x", F_OK) = 0',
    '12 <... openat resumed>) = 7',
  ].join('\n');
  const tracked = new Set(['policy.toml']);
  for (const strace of [whole, split])
    expect(lookupProblems({ strace, root: '/w/repo', tracked, inventory })).toEqual([
      'opened but not listed: policy.toml',
    ]);
});

it('resolves native lookups from the working directory and directory descriptors', () => {
  const problems = (...lines) =>
    lookupProblems({
      strace: lines.join('\n'),
      root: '/w/repo',
      tracked: new Set(['packages/x/policy.toml']),
      inventory,
    });
  const listed = ['opened but not listed: packages/x/policy.toml'];
  const unknown = ['looked up from an unknown directory: openat policy.toml'];
  const start = '10 execve("/usr/bin/tool", ["tool"], 0x1) = 0';
  const spawned = '10 clone(child_stack=NULL, flags=CLONE_CHILD_SETTID|SIGCHLD) = 12';
  const thread = '10 clone(child_stack=0x1, flags=CLONE_VM|CLONE_FS) = 12';
  const enter = (pid) => `${pid} chdir("packages/x") = 0`;
  const open = (pid, dirfd = 'AT_FDCWD') =>
    `${pid} openat(${dirfd}, "policy.toml", O_RDONLY) = 7</w/repo/packages/x/policy.toml>`;

  expect(problems(start, open(10))).toEqual([]);
  expect(problems(start, enter(10), open(10))).toEqual(listed);
  expect(problems(start, '10 fchdir(5</w/repo/packages/x>) = 0', open(10))).toEqual(listed);
  expect(problems(start, open(10, '5</w/repo/packages/x>'))).toEqual(listed);
  expect(
    problems(
      start,
      enter(10),
      '10 clone(child_stack=NULL, flags=SIGCHLD <unfinished ...>',
      '10 <... clone resumed>) = 12',
      '10 chdir("/") = 0',
      open(12),
    ),
  ).toEqual(listed);
  expect(
    problems(
      start,
      enter(10),
      '10 clone(child_stack=NULL, flags=SIGCHLD <unfinished ...>',
      open(12),
      '10 <... clone resumed>) = 12',
    ),
  ).toEqual(listed);
  expect(problems(start, thread, enter(12), open(10))).toEqual(listed);
  expect(problems(start, spawned, enter(12), open(10))).toEqual([]);
  expect(problems(start, open(10, '5'))).toEqual(unknown);
  expect(problems(start, '10 fchdir(5) = 0', open(10))).toEqual(unknown);
  expect(problems(start, open(12))).toEqual(unknown);
});

it('tells module resolution of plain source apart from a tool looking for its config', () => {
  const missing = (path) => `12 access("/w/repo/${path}", F_OK) = -1 ENOENT (No such file)`;
  const problems = (strace, files) =>
    lookupProblems({ strace, root: '/w/repo', tracked: new Set(files), inventory });
  const probe = missing('apps/mobile/app.config.ts');
  const unguarded = ['looked up but not guarded: apps/mobile/app.config.ts'];
  expect(problems(probe, ['apps/mobile/app.config.js'])).toEqual([]);
  expect(problems(probe, [])).toEqual(unguarded);
  const executed = { ...inventory, executed: ['apps/mobile/app.config.js'] };
  expect(
    lookupProblems({
      strace: probe,
      root: '/w/repo',
      tracked: new Set(executed.executed),
      inventory: executed,
    }),
  ).toEqual(unguarded);
  const opened = (path) => `12 openat(AT_FDCWD, "/w/repo/${path}", O_RDONLY) = 7`;
  for (const path of ['rules:tool.toml', 'policy.js.json'])
    expect(problems(opened(path), [path])).toEqual([`opened but not listed: ${path}`]);
  const manifest = opened('deploy/x/package.json');
  expect(problems(manifest, ['deploy/x/package.json'])).toEqual([]);
});

it('refuses a log that mixes format:check with another check', () => {
  const strace = [
    '11 execve("/w/repo/node_modules/.bin/oxfmt", ["oxfmt", "--check", "."], 0x1) = 0',
    '12 openat(AT_FDCWD, "/w/repo/policy.toml", O_RDONLY) = 7',
  ];
  const problems = (lines) =>
    lookupProblems({
      strace: lines.join('\n'),
      root: '/w/repo',
      tracked: new Set(['policy.toml']),
      inventory,
    });
  expect(problems(strace)).toEqual([]);
  for (const other of [
    '13 execve("/w/repo/node_modules/.bin/oxlint", ["oxlint"], 0x1) = 0',
    '13 execve("/usr/local/bin/node", ["node", "scripts/health.mjs"], 0x1) = 0',
  ])
    expect(problems([...strace, other])).toEqual([
      'one log holds format:check and another check; record each check in its own log',
    ]);
});

it('reports a config lookup that no rule guards', () => {
  const strace = [
    '12 openat(AT_FDCWD, "/w/repo/.newtoolrc", O_RDONLY) = -1 ENOENT (No such file or directory)',
    '12 access("/w/repo/packages/x/.oxlintrc.json", F_OK) = -1 ENOENT (No such file or directory)',
    '12 openat(AT_FDCWD, "/w/repo/oxlint-suppressions.json", O_RDONLY) = -1 ENOENT (No such file)',
    '12 openat(AT_FDCWD, "/etc/other.json", O_RDONLY) = -1 ENOENT (No such file or directory)',
  ].join('\n');
  expect(lookupProblems({ strace, root: '/w/repo', tracked: new Set(), inventory })).toEqual([
    'looked up but not guarded: .newtoolrc',
  ]);
});

it.skipIf(process.env['GATE_DEFER_TRACE'])(
  'lists everything a real lint, format and typecheck run uses',
  { timeout: 1_500_000 },
  async () => {
    const { trace, failures } = await traceCommands(tracedCommands());
    expect(failures).toEqual([]);
    expect(trace.exec.size).toBeGreaterThan(50);
    const traced = tracedFiles(inventory);
    expect(inventoryProblems({ trace, inventory, traced, tracked: trackedFiles() })).toEqual([]);
  },
);
