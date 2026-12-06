import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it, vi } from 'vitest';
import { createHostRequests } from '@botharness/host-client/client-requests';
import { loadMemoryFolder, loadMemorySnapshot } from '@botharness/host-client/memory';
import { listCurrentFiles } from '../src/memory/accepted-git.js';
import { readMemoryFolderPage } from '../src/memory/folder-page.js';
import { createTempRoot } from './helpers.js';
import { relayPhoneFixture } from './relay-load-fixture.js';

const mapping = vi.hoisted((): { relay: string } => ({ relay: '' }));
vi.mock('ws', async (original) => {
  const actual = await original<typeof import('ws')>();
  return {
    ...actual,
    WebSocket: class extends actual.WebSocket {
      constructor(url: string | URL, options?: import('ws').ClientOptions) {
        super(String(url).replace('wss://relay.example.com', mapping.relay), options);
      }
    },
  };
});

const probe = process.env.BOTHARNESS_RELAY_PROBE;
const FOLDER = '.botharness/scratch';

function unpaged(root: string, folder: string) {
  const first = readMemoryFolderPage(root, { folder, limit: 500 });
  let cursor = first.nextCursor;
  const entries = [...first.entries];
  while (cursor !== undefined) {
    const page = readMemoryFolderPage(root, { folder, limit: 500, cursor });
    entries.push(...page.entries);
    cursor = page.nextCursor;
  }
  return { folder: first.folder, total: first.total, entries };
}

function memoryFixture(files: number): string {
  const root = createTempRoot(`relay-load-memory-${files}-`);
  mkdirSync(join(root, '.git'));
  writeFileSync(join(root, 'SOUL.md'), 'soul');
  writeFileSync(join(root, 'MEMORY.md'), 'memory');
  const deep = Math.floor(files / 2);
  for (let index = 0; index < deep; index++) {
    const dir = join(
      root,
      '.botharness',
      `task-${index % 40}`,
      'node_modules',
      `pkg-${index % 300}`,
    );
    if (index < 12_000) mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `file-${index}.js`), '');
  }
  mkdirSync(join(root, '.botharness', 'scratch'), { recursive: true });
  for (let index = 0; index < files - deep; index++)
    writeFileSync(
      join(root, '.botharness', 'scratch', `note-${String(index).padStart(6, '0')}.md`),
      '',
    );
  return root;
}

it.runIf(probe)(
  'benchmarks the Memory browser over the private relay',
  async () => {
    let root = '';
    let hostMs = 0;
    let bytes = 0;
    const realFetch = globalThis.fetch;
    const fixture = await relayPhoneFixture({
      ...(process.env.BOTHARNESS_TEST_GO_RELAY
        ? { binary: process.env.BOTHARNESS_TEST_GO_RELAY }
        : {}),
      phoneLink: {
        bytesPerSecond: Number(process.env.PHONE_BPS ?? 300_000),
        latencyMs: Number(process.env.PHONE_LATENCY ?? 60),
      },
      mapRelay: (url) => (mapping.relay = url),
      stubFetch: (map) =>
        vi.stubGlobal('fetch', (url: string, init: RequestInit) => realFetch(map(url), init)),
      handler: (request, body, response) => {
        const call = JSON.parse(body) as {
          rpcId: string;
          payload: { args: Record<string, unknown> };
        };
        const method = request.url?.split('/').at(-1);
        const started = performance.now();
        const value =
          method === 'memorySnapshot'
            ? {
                snapshot: {
                  head: 'a'.repeat(40),
                  files: listCurrentFiles(root),
                  provisional: false,
                  standing: [],
                },
              }
            : method === 'memoryFolder'
              ? {
                  page: {
                    head: 'a'.repeat(40),
                    provisional: false,
                    ...(call.payload.args['limit'] === 0
                      ? unpaged(root, String(call.payload.args['folder']))
                      : readMemoryFolderPage(root, call.payload.args)),
                  },
                }
              : {};
        hostMs += performance.now() - started;
        const text = JSON.stringify({
          type: 'server-response',
          rpcId: call.rpcId,
          result: { ok: true, value },
        });
        bytes += Buffer.byteLength(text);
        response.setHeader('content-type', 'application/json');
        response.end(text);
      },
    });
    const rows: string[] = [];
    try {
      for (const size of (process.env.PROBE_SIZES ?? '5000,20000,40000').split(',').map(Number)) {
        root = memoryFixture(size);
        for (const mode of (
          process.env.PROBE_MODES ?? 'snapshot,lazy-unpaged,paged-500,paged-120'
        ).split(',')) {
          const carrier = fixture.dial();
          const requests = createHostRequests(
            { routes: [fixture.origin], credential: 'probe', carrier },
            carrier,
            {},
            { 'content-type': 'application/json' },
            10_000,
            { route: fixture.origin },
          );
          await requests.call('ping', {}).catch(() => {});
          hostMs = 0;
          bytes = 0;
          const started = performance.now();
          let first = 0;
          let shown = 0;
          let outcome = 'ok';
          try {
            if (mode === 'snapshot') {
              const snapshot = await loadMemorySnapshot(requests.host, 'dm');
              shown = snapshot.files.filter((file) => file.startsWith(`${FOLDER}/`)).length;
              first = performance.now() - started;
            } else {
              const limit = mode === 'lazy-unpaged' ? 0 : mode === 'paged-500' ? 500 : undefined;
              let cursor: string | undefined;
              do {
                const page = await loadMemoryFolder(requests.host, 'dm', {
                  folder: FOLDER,
                  ...(cursor === undefined ? {} : { cursor }),
                  ...(limit === undefined ? {} : { limit }),
                });
                if (first === 0) first = performance.now() - started;
                shown += page.entries.length;
                cursor = page.nextCursor;
              } while (cursor !== undefined);
            }
          } catch (error) {
            const failure = error as Error & { reason?: string; cause?: unknown };
            outcome = `FAILED: ${failure.message}${failure.reason ? ` (route ${failure.reason})` : ''}${failure.cause instanceof Error ? ` (cause ${failure.cause.message})` : ''}`;
          }
          const total = performance.now() - started;
          rows.push(
            `| ${size} | ${mode} | ${first === 0 ? '—' : Math.round(first)} | ${Math.round(total)} | ${(bytes / 1024).toFixed(0)} | ${Math.round(hostMs)} | ${shown} | ${outcome} |`,
          );
          carrier.close?.();
        }
      }
      process.stdout.write(
        `\n| files | mode | first content ms | total ms | answer KiB | Host ms | entries | outcome |\n|---|---|---|---|---|---|---|---|\n${rows.join('\n')}\n`,
      );
    } finally {
      await fixture.close();
      vi.unstubAllGlobals();
    }
  },
  1_800_000,
);
