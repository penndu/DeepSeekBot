import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { mkdir, realpath, symlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { expect, it, vi } from 'vitest';
import { invokeTobCliFile } from '../src/cli/cli-agent-file.js';
import { runAgentCli } from '../src/cli/cli-agent.js';
import { startTobCliBroker, type TobCliBrokerOptions } from '../src/features/tob/cli-broker.js';
import { startTobCliMacFileTransport } from '../src/features/tob/cli-file-mac.js';
import {
  startTobCliFileTransport,
  usesTobCliFileTransport,
} from '../src/features/tob/cli-file-transport.js';
import type { EngineId, EngineWorkspaceMode } from '../src/engines/engine-session.js';
import { supportsTobCliFileTransport, writeTobCliFile } from '../src/kernel/tob-cli-file.js';
import { TobError } from '../src/tob/service.js';
import { deferred } from './deferred.js';
import { createTempRoot } from './helpers.js';

const namespace = 'botharness-client';
const callId = 'live-shell';
const patch = '{"assignmentConcurrencyLimit":3}';

const platforms: NodeJS.Platform[] = ['linux', 'darwin', 'win32'];
const engines: EngineId[] = ['codex', 'claude'];
const modes: EngineWorkspaceMode[] = ['workspace-write', 'read-only', 'danger-full-access'];

it.each(platforms)(
  'selects the scoped file transport for the supported turns on %s',
  (platform) => {
    for (const engine of engines) {
      for (const mode of modes) {
        expect(usesTobCliFileTransport(platform, engine, mode), `${engine}/${mode}`).toBe(
          platform !== 'win32' && engine === 'codex' && mode === 'workspace-write',
        );
      }
    }
  },
);

async function buildRelayWorker() {
  const outfile = join(createTempRoot('tob-cli-worker-'), 'tob-cli-file-worker.mjs');
  await build({
    entryPoints: [
      fileURLToPath(new URL('../src/features/tob/cli-file-worker.ts', import.meta.url)),
    ],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
  });
  return outfile;
}

async function fixture(
  approve: TobCliBrokerOptions['approve'],
  start: typeof startTobCliFileTransport,
  workspace = createTempRoot('tob-cli-file-'),
) {
  const lifetime = new AbortController();
  let setting = { scope: 'global' as const, value: 2, revision: 1 };
  const capture = vi.fn((id: string) => {
    if (id !== callId) throw new TobError('agent-context-expired');
    return {
      signal: lifetime.signal,
      authorize: () => {},
      readSetting: () => setting,
      async writeSetting(value: number, revision: number, authorize: () => void) {
        authorize();
        setting = { ...setting, value, revision: revision + 1 };
        return setting;
      },
      approve,
    };
  });
  const broker = await startTobCliBroker({ signal: lifetime.signal, capture });
  let file;
  try {
    file = await start(workspace, broker);
  } catch (error) {
    await broker.close();
    throw error;
  }
  const directory = fileURLToPath(file.endpoint);
  const run = (command: string, values: Record<string, unknown>, id = callId, token = file.token) =>
    runAgentCli(
      command,
      [namespace],
      { timeout: '5', ...values },
      {
        env: {
          DEEPSEEKBOT_AGENT_ENDPOINT: file.endpoint,
          DEEPSEEKBOT_AGENT_TOKEN: token,
          DEEPSEEKBOT_AGENT_CALL_ID: id,
        },
        stdout: vi.fn(),
        stderr: vi.fn(),
        readStdin: async () => patch,
      },
      [],
    );
  return {
    directory,
    token: file.token,
    capture,
    getSetting: () => setting,
    read: (id?: string) => run('settings', {}, id),
    readWithWrongToken: () =>
      run('settings', { timeout: '0.1' }, callId, randomBytes(32).toString('base64url')),
    write: (timeout?: string) =>
      run('settings-set', {
        'patch-stdin': true,
        'previous-value': '{"assignmentConcurrencyLimit":2}',
        'expected-revision': '1',
        ...(timeout === undefined ? {} : { timeout }),
      }),
    close: () => file.close(),
  };
}

it('relays from the physical workspace when its path is an alias', async () => {
  const worker = await buildRelayWorker();
  const decision = deferred<void>();
  const approve = vi.fn(() => decision.promise);
  const root = createTempRoot('tob-cli-alias-');
  const physical = join(root, 'private workspace');
  const alias = join(root, 'workspace alias');
  await mkdir(physical);
  await symlink(physical, alias, 'junction');
  const broker = await fixture(
    approve,
    (workspace, http) => startTobCliMacFileTransport(workspace, http, worker),
    alias,
  );
  try {
    expect(dirname(broker.directory)).toBe(await realpath(physical));
    const invoke = async (body: unknown) => {
      const response = await invokeTobCliFile({
        directory: broker.directory,
        token: broker.token,
        callId,
        body: JSON.stringify(body),
        timeoutMs: 5_000,
        pollResponse: true,
      });
      expect(response.status).toBe(200);
      return response.json();
    };
    await expect(invoke({ command: 'settings', args: { ns: namespace } })).resolves.toMatchObject({
      ok: true,
      value: { revision: 1 },
    });
    const result = invoke({
      command: 'settings-set',
      args: {
        ns: namespace,
        patch: { assignmentConcurrencyLimit: 3 },
        previousValue: { assignmentConcurrencyLimit: 2 },
        expectedRevision: 1,
      },
    });
    await vi.waitFor(() => expect(approve).toHaveBeenCalledOnce());
    expect(broker.getSetting().revision).toBe(1);
    decision.resolve();
    await expect(result).resolves.toMatchObject({ ok: true, value: { revision: 2 } });
    expect(broker.getSetting().revision).toBe(2);
  } finally {
    await broker.close();
  }
  expect(existsSync(broker.directory)).toBe(false);
});

async function startPlatformRelay(
  ...[workspace, broker]: Parameters<typeof startTobCliFileTransport>
) {
  return process.platform === 'darwin'
    ? startTobCliMacFileTransport(workspace, broker, await buildRelayWorker())
    : startTobCliFileTransport(workspace, broker);
}

it.skipIf(!supportsTobCliFileTransport(process.platform))(
  'authenticates requests, waits for approval and ignores an already delivered request',
  async () => {
    const decision = deferred<void>();
    const approve = vi.fn(() => decision.promise);
    const broker = await fixture(approve, startPlatformRelay);
    try {
      await expect(broker.readWithWrongToken()).rejects.toMatchObject({
        code: 'agent-unreachable',
      });
      expect(broker.capture).not.toHaveBeenCalled();
      await expect(broker.read('finished-shell')).rejects.toMatchObject({
        code: 'agent-context-expired',
      });
      await expect(broker.read()).resolves.toMatchObject({
        revision: 1,
        value: { assignmentConcurrencyLimit: 2 },
      });
      const result = expect(broker.write()).resolves.toMatchObject({
        revision: 2,
        value: { assignmentConcurrencyLimit: 3 },
      });
      await vi.waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
      expect(broker.getSetting().value).toBe(2);
      const request = readdirSync(broker.directory).find((name) => name.endsWith('.request'));
      if (request === undefined) throw new Error('No request waiting at the approval');
      const replay = join(broker.directory, request);
      const ciphertext = readFileSync(replay);
      expect(ciphertext.includes(patch)).toBe(false);
      decision.resolve();
      await result;
      broker.capture.mockClear();
      await writeTobCliFile(replay, ciphertext);
      await expect(broker.read()).resolves.toMatchObject({ revision: 2 });
      expect(broker.capture).toHaveBeenCalledTimes(1);
      expect(approve).toHaveBeenCalledTimes(1);
    } finally {
      await broker.close();
    }
    expect(existsSync(broker.directory)).toBe(false);
  },
);

it.skipIf(!supportsTobCliFileTransport(process.platform))(
  'cancels a waiting approval when the CLI times out',
  async () => {
    const approval = deferred<AbortSignal>();
    const decision = deferred<void>();
    const broker = await fixture((_proposal, signal) => {
      approval.resolve(signal);
      return decision.promise;
    }, startPlatformRelay);
    try {
      const result = expect(broker.write('1')).rejects.toMatchObject({
        code: 'agent-write-uncertain',
      });
      const signal = await approval.promise;
      await result;
      await vi.waitFor(() => expect(signal.aborted).toBe(true));
      decision.resolve();
      await expect(broker.read()).resolves.toMatchObject({ revision: 1 });
    } finally {
      await broker.close();
    }
  },
);
