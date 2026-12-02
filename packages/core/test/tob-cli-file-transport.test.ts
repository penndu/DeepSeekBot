import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { runAgentCli } from '../src/cli/cli-agent.js';
import { startTobCliBroker, type TobCliBrokerOptions } from '../src/features/tob/cli-broker.js';
import { startTobCliFileTransport } from '../src/features/tob/cli-file-transport.js';
import { writeTobCliFile } from '../src/kernel/tob-cli-file.js';
import { TobError } from '../src/tob/service.js';
import { deferred } from './deferred.js';
import { createTempRoot } from './helpers.js';

const namespace = 'botharness-client';
const callId = 'live-shell';
const patch = '{"assignmentConcurrencyLimit":3}';

async function fixture(approve: TobCliBrokerOptions['approve']) {
  const workspace = createTempRoot('tob-cli-file-');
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
  const file = await startTobCliFileTransport(workspace, broker);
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

it.skipIf(process.platform !== 'linux')(
  'authenticates requests, waits for approval and ignores an already delivered request',
  async () => {
    const decision = deferred<void>();
    const approve = vi.fn(() => decision.promise);
    const broker = await fixture(approve);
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

it.skipIf(process.platform !== 'linux')(
  'cancels a waiting approval when the CLI times out',
  async () => {
    const approval = deferred<AbortSignal>();
    const decision = deferred<void>();
    const broker = await fixture((_proposal, signal) => {
      approval.resolve(signal);
      return decision.promise;
    });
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
