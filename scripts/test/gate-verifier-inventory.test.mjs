import { describe, expect, it } from 'vitest';

import {
  inventoryProblems,
  readInventoryFile,
  traceCommands,
  tracedCommands,
  trackedFiles,
} from '../gate/verifier-inventory.mjs';
import { readTree, traceVerifier } from '../gate/verifier.mjs';

const inventory = readInventoryFile();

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

it(
  'lists everything a real lint, format and typecheck run uses',
  { timeout: 600_000 },
  async () => {
    const { trace } = await traceCommands(tracedCommands());
    expect(trace.exec.size).toBeGreaterThan(50);
    expect(inventoryProblems({ trace, inventory, tracked: trackedFiles() })).toEqual([]);
  },
);
