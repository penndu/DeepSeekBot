import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createHostRequests } from '@botharness/host-client/client-requests';
import * as memoryClient from '@botharness/host-client/memory';
import { loadMemoryFile, loadMemoryGitCommitDiff } from '@botharness/host-client/memory';
import { relayPhoneFixture } from './relay-load-fixture.js';
import { createTestRegistry } from './registry-fixture.js';
import { createTempRoot, createTestOwnership, trackTestOwner } from './helpers.js';
import { feedbackFixture } from './message-feedback-fixture.js';
import { mountOperationalDatabase } from '../src/database/owner.js';
import { BOT_HARNESS_SCHEMA_PLAN } from '../src/database/schema-plan.js';
import { ensureMemoryRepository } from '../src/memory/repository.js';
import { createMemoryService } from '../src/memory/service.js';
import { createMemoryFileHttp } from '../src/memory/file-http.js';
import { createMemoryBridgeMethods } from '../src/features/memory/methods.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';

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
type ReadSlices = (
  client: {
    api(path: string, init: { response: 'bytes' }): Promise<{ status: number; body: unknown }>;
  },
  slug: string,
  path: string,
  size: number,
) => Promise<Uint8Array>;
const KiB = 1024;
const DEADLINE_MS = 10_000;
const FEEDBACK_SLICE = 256 * 1024;

function markdown(bytes: number, seed = 0): string {
  const lines: string[] = [];
  let size = 0;
  for (let index = 0; size < bytes; index += 1) {
    const line =
      index % 12 === 0
        ? `## 第 ${seed}-${index} 节 Section ${index}`
        : index % 2 === 0
          ? `- ${seed}:${index} Remember that the user prefers short, direct answers.`
          : `- ${seed}:${index} 用户喜欢简短直接的回答，周四的研讨会改到了周五。`;
    lines.push(line);
    size += Buffer.byteLength(line, 'utf8') + 1;
  }
  return lines.join('\n') + '\n';
}

function memoryFixture() {
  const home = createTempRoot();
  const database = trackTestOwner(
    mountOperationalDatabase({ dshHome: home, schemaPlan: BOT_HARNESS_SCHEMA_PLAN }),
  );
  const registry = createTestRegistry({
    database,
    rootDir: join(home, 'bots'),
    initializeMemory(memoryDir) {
      const r = ensureMemoryRepository({ memoryDir });
      return r.ok ? { ok: true } : { ok: false, message: r.message };
    },
  });
  expect(registry.create({ slug: 'atlas', displayName: 'Atlas' }).ok).toBe(true);
  const memory = createMemoryService({ registry, ownership: createTestOwnership(), database });
  const root = registry.memoryDirFor('atlas')!;
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', shell: false, windowsHide: true })
      .toString()
      .trim();
  const write = (path: string, body: string) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), body);
  };
  write('notes/file-300k.md', markdown(300 * KiB, 1));
  const big = markdown(2048 * KiB, 2);
  write('notes/file-2m.md', big);
  git('add', '-A');
  git('commit', '-m', 'Large files');
  for (let index = 0; index < 5; index += 1)
    write(`import/day-${index}.md`, markdown(200 * KiB, 10 + index));
  git('add', '-A');
  git('commit', '-m', 'Import about 1 MiB of Markdown');
  const methods = createMemoryBridgeMethods(
    OWNER_HUMAN_CONTEXT,
    { registry, memory } as Parameters<typeof createMemoryBridgeMethods>[1],
    () => ({ botSlug: 'atlas' }),
  );
  return { memory, methods, sha: git('rev-parse', 'HEAD'), bigSize: Buffer.byteLength(big) };
}

function heavyFeedback(megabytes: number) {
  const f = feedbackFixture();
  for (const message of f.messages)
    message.body = randomBytes(Math.round((megabytes * 1024 * 1024 * 1.9) / 41)).toString('base64');
  return f;
}

it.runIf(probe)(
  'measures Memory and feedback answers over the private relay',
  async () => {
    const memory = memoryFixture();
    const fileHttp = createMemoryFileHttp(memory.memory);
    let feedback = heavyFeedback(1);
    const answers: number[] = [];
    const realFetch = globalThis.fetch;
    const phone = await relayPhoneFixture({
      ...(process.env.BOTHARNESS_TEST_GO_RELAY
        ? { binary: process.env.BOTHARNESS_TEST_GO_RELAY }
        : {}),
      phoneLink: { bytesPerSecond: 300_000, latencyMs: 60 },
      mapRelay: (url) => (mapping.relay = url),
      stubFetch: (map) =>
        vi.stubGlobal('fetch', (url: string, init: RequestInit) => realFetch(map(url), init)),
      handler: (request, body, response) => {
        const url = (request.url ?? '').replace(/^\/botharness-device/u, '');
        const send = async (pending: Response | Promise<Response>) => {
          const answer = await pending;
          const bytes = Buffer.from(await answer.arrayBuffer());
          answers.push(bytes.length);
          response.writeHead(answer.status, Object.fromEntries(answer.headers));
          response.end(bytes);
        };
        if (url.includes('/message-feedback/')) {
          void send(
            feedback.handler(
              new Request('http://localhost' + url, {
                method: 'POST',
                body,
                headers: { 'content-type': 'application/json' },
              }),
            ),
          );
          return;
        }
        if (url.startsWith('/api/botharness/memory/file')) {
          void send(fileHttp(new Request('http://localhost' + url)));
          return;
        }
        const call = JSON.parse(body) as {
          rpcId: string;
          payload: { args: Record<string, unknown> };
        };
        const method = url.split('?')[0]!.split('/').at(-1) ?? '';
        const bridge = memory.methods as unknown as Record<string, (args: unknown) => unknown>;
        void Promise.resolve(bridge[method]?.(call.payload.args) ?? { ok: true, value: {} }).then(
          (result) => {
            const text = JSON.stringify({ type: 'server-response', rpcId: call.rpcId, result });
            answers.push(Buffer.byteLength(text));
            response.setHeader('content-type', 'application/json');
            response.end(text);
          },
        );
      },
    });
    const rows: string[] = [];
    const run = async (
      name: string,
      work: (requests: ReturnType<typeof createHostRequests>) => Promise<string>,
    ) => {
      const carrier = phone.dial();
      const requests = createHostRequests(
        { routes: [phone.origin], credential: 'probe', carrier },
        carrier,
        {},
        { 'content-type': 'application/json' },
        DEADLINE_MS,
        { route: phone.origin },
      );
      await requests.call('ping', {}).catch(() => {});
      answers.length = 0;
      const started = performance.now();
      let outcome: string;
      try {
        outcome = `ok ${await work(requests)}`;
      } catch (error) {
        const failure = error as Error & { code?: string; reason?: string; cause?: unknown };
        outcome = `FAILED ${failure.code ?? failure.message}${failure.reason ? ` (${failure.reason})` : ''}${failure.cause instanceof Error ? ` (cause ${failure.cause.message})` : ''}`;
      }
      const total = performance.now() - started;
      rows.push(
        `| ${name} | ${Math.round(total)} | ${answers.length} | ${(Math.max(0, ...answers) / KiB).toFixed(0)} | ${(answers.reduce((a, b) => a + b, 0) / KiB).toFixed(0)} | ${outcome} |`,
      );
      carrier.close?.();
    };
    const feedbackDownload = async (requests: ReturnType<typeof createHostRequests>) => {
      const api = (action: string, body: Record<string, unknown>, bytes = false) =>
        requests.api('/api/botharness/message-feedback/' + action, {
          body,
          timeoutMs: DEADLINE_MS,
          ...(bytes ? { response: 'bytes' as const } : {}),
        });
      const preview = await api('preview', { channelId: 'dm', messageId: 'm30' });
      if (preview.status >= 400)
        throw new Error(`preview ${preview.status} ${JSON.stringify(preview.body)}`);
      const { token, bytes: size } = preview.body as { token: string; bytes: number };
      const whole = async () => {
        const answer = await api('download', { token }, true);
        if (!(answer.body instanceof Uint8Array)) throw new Error(`download ${answer.status}`);
        return answer.body;
      };
      if (size <= FEEDBACK_SLICE) return whole();
      const archive = new Uint8Array(size);
      for (let offset = 0; offset < size;) {
        const answer = await api('download', { token, offset, length: FEEDBACK_SLICE }, true);
        if (offset === 0 && answer.status === 400) return whole();
        if (!(answer.body instanceof Uint8Array)) throw new Error(`download ${answer.status}`);
        archive.set(answer.body, offset);
        offset += answer.body.length;
      }
      return archive;
    };
    try {
      for (const [label, path] of [
        ['memoryFile 300 KiB .md', 'notes/file-300k.md'],
        ['memoryFile 2 MiB .md', 'notes/file-2m.md'],
      ] as const)
        await run(label, async ({ host }) => {
          const file = await loadMemoryFile(host, 'dm', path);
          const shown = Buffer.byteLength(file?.body ?? '');
          return `${(shown / KiB).toFixed(0)} KiB shown${(file as { truncated?: boolean })?.truncated ? ' (truncated)' : ''}`;
        });
      await run('full 2 MiB file (phone share)', async (requests) => {
        const read = (memoryClient as { readMemoryFile?: ReadSlices }).readMemoryFile;
        if (read !== undefined) {
          const bytes = await read(requests, 'atlas', 'notes/file-2m.md', memory.bigSize);
          return `${(bytes.length / KiB).toFixed(0)} KiB in slices`;
        }
        const answer = await requests.api(
          '/api/botharness/memory/file?slug=atlas&path=notes/file-2m.md',
          { response: 'bytes' },
        );
        if (!(answer.body instanceof Uint8Array)) throw new Error(`status ${answer.status}`);
        return `${(answer.body.length / KiB).toFixed(0)} KiB in one GET`;
      });
      await run('memoryGitCommitDiff ~1 MiB commit', async ({ host }) => {
        const diff = await loadMemoryGitCommitDiff(host, 'dm', memory.sha);
        return `${diff.files.length} files, patch ${(Buffer.byteLength(diff.diff) / KiB).toFixed(0)} KiB${(diff as { truncated?: boolean }).truncated ? ' (truncated)' : ''}`;
      });
      await run('memoryGitCommitDiff one file (--path)', async ({ host }) => {
        const diff = await loadMemoryGitCommitDiff(host, 'dm', memory.sha, {
          path: 'import/day-2.md',
        });
        return `${diff.files.length} files, patch ${(Buffer.byteLength(diff.diff) / KiB).toFixed(0)} KiB`;
      });
      for (const size of [1, 2, 4]) {
        feedback = heavyFeedback(size);
        await run(`feedback preview + download ${size} MiB`, async (requests) => {
          const bytes = await feedbackDownload(requests);
          return `zip ${(bytes.length / KiB).toFixed(0)} KiB`;
        });
      }
      for (const [label, path] of [
        ['older app: memoryFile 300 KiB .md', 'notes/file-300k.md'],
        ['older app: memoryFile 2 MiB .md', 'notes/file-2m.md'],
      ] as const)
        await run(label, async ({ host }) => {
          const answer = (await host.call('memoryFile', { channelId: 'dm', path })) as {
            file?: { body: string };
          };
          return `${(Buffer.byteLength(answer.file?.body ?? '') / KiB).toFixed(0)} KiB whole`;
        });
      feedback = heavyFeedback(1);
      await run('older app: feedback whole download 1 MiB', async (requests) => {
        const preview = await requests.api('/api/botharness/message-feedback/preview', {
          body: { channelId: 'dm', messageId: 'm30' },
          timeoutMs: DEADLINE_MS,
        });
        const { token } = preview.body as { token: string };
        const answer = await requests.api('/api/botharness/message-feedback/download', {
          body: { token },
          response: 'bytes',
          timeoutMs: DEADLINE_MS,
        });
        if (!(answer.body instanceof Uint8Array))
          throw new Error(`download ${answer.status} ${JSON.stringify(answer.body)}`);
        return `zip ${(answer.body.length / KiB).toFixed(0)} KiB`;
      });
      const table = `\n| scenario | total ms | answers | largest answer KiB | all answers KiB | outcome |\n|---|---|---|---|---|---|\n${rows.join('\n')}\n`;
      process.stdout.write(table);
      if (process.env.PROBE_OUT) writeFileSync(process.env.PROBE_OUT, table);
    } finally {
      await phone.close();
      vi.unstubAllGlobals();
    }
  },
  3_600_000,
);
