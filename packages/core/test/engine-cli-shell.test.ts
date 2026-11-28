import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Session, SessionId } from '@deepseek-ai/dsh-session';
import { expect, it, vi } from 'vitest';
import { claudeQueryOptions } from '../src/engines/claude-engine.js';
import { codexProcessSpec } from '../src/engines/codex-engine.js';
import { EngineCliScope } from '../src/engines/engine-cli-scope.js';
import type { EngineCliEnvironment } from '../src/engines/engine-session.js';
import { startTobCliBroker } from '../src/features/tob/cli-broker.js';
import { makeTobCliShim } from '../src/features/tob/cli-shell.js';
import { createTempRoot } from './helpers.js';

const exec = promisify(execFile);
const windows = process.platform === 'win32';
const command = 'deepseekbot group-create';
const cwd = process.cwd();

function launchEnvironments(cli: EngineCliEnvironment) {
  const env = {
    ...process.env,
    DEEPSEEKBOT_HOST_TOKEN: 'owner-token-fixture',
    DEEPSEEK_API_KEY: 'provider-key-fixture',
    DEEPSEEKBOT_AGENT_TOKEN: 'unrelated-agent-fixture',
  };
  const claude = claudeQueryOptions(
    { executable: 'claude', cwd, home: cwd, instructions: '', env, cli },
    {
      async canUseTool() {
        return { behavior: 'deny', message: 'outside this fixture' };
      },
      stderr() {},
    },
    { sessionId: 'test' },
  );
  const codex = codexProcessSpec({ command: 'codex', cwd, home: cwd, env, cli });
  return { claude, codex };
}

function run(file: string, args: string[], env: NodeJS.ProcessEnv) {
  return exec(file, args, { env, shell: false, windowsHide: true, timeout: 10_000 });
}

it('resolves the managed CLI from Subscription Engine shells and routes writes through approval', async () => {
  const root = createTempRoot('engine-cli-shell-');
  const entry = join(root, 'fixture.mjs');
  writeFileSync(
    entry,
    `export async function runBotCreateCli([command], io) {
      const response = await fetch(io.env.DEEPSEEKBOT_AGENT_ENDPOINT + '/invoke', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + io.env.DEEPSEEKBOT_AGENT_TOKEN, 'content-type': 'application/json' },
        body: JSON.stringify({ command, args: {} }),
      });
      io.stdout(await response.text());
      return 0;
    }`,
  );
  const shim = makeTobCliShim(entry, true);
  const lifetime = new AbortController();
  const scope = new EngineCliScope(Session.create(SessionId('engine-cli')), lifetime.signal);
  const writes: string[] = [];
  let allow = () => {};
  const review = new Promise<void>((resolve) => {
    allow = resolve;
  });
  const approve = vi.fn(() => review);
  const broker = await startTobCliBroker({
    signal: lifetime.signal,
    capture: () => {
      const call = scope.capture();
      if (call === undefined) return;
      return {
        signal: call.signal,
        authorize: () => call.signal.throwIfAborted(),
        readSetting: () => ({ scope: 'global', value: 1, revision: 1 }),
        async writeSetting() {
          throw new Error('unexpected settings write');
        },
        approve,
        prepareOperation: (requested) => ({
          proposal: { command: requested, target: 'QA', previousValue: null, patch: {} },
          run: (guard) => {
            guard();
            writes.push(requested);
            return { created: true };
          },
        }),
      };
    },
  });
  const cli = { directory: shim.directory, broker };
  const { claude, codex } = launchEnvironments(cli);
  const claudeShell = (env: NodeJS.ProcessEnv) =>
    windows
      ? run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], env)
      : run('/bin/sh', ['-c', command], env);
  const codexShell = (env: NodeJS.ProcessEnv) =>
    windows ? run('cmd.exe', ['/d', '/c', command], env) : run('/bin/sh', ['-c', command], env);
  try {
    for (const env of [claude.env, codex.env]) {
      expect(Object.keys(env).filter((key) => key.toUpperCase() === 'PATH')).toEqual(['PATH']);
      expect(env).not.toHaveProperty('DEEPSEEKBOT_HOST_TOKEN');
      expect(env).not.toHaveProperty('DEEPSEEK_API_KEY');
      expect(env).not.toHaveProperty('DEEPSEEKBOT_AGENT_TOKEN');
    }
    expect(codex.args.join(' ')).not.toContain(broker.token);
    expect(JSON.parse((await claudeShell(claude.env)).stdout)).toMatchObject({
      error: { code: 'tob-authority-required' },
    });
    scope.observe({
      kind: 'tool-call',
      callId: 'main-shell',
      name: windows ? 'PowerShell' : 'Bash',
      arguments: JSON.stringify({ command }),
    });
    const pending = claudeShell(claude.env);
    void pending.catch(() => {});
    await vi.waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    expect(writes).toEqual([]);
    allow();
    expect(JSON.parse((await pending).stdout)).toEqual({ ok: true, value: { created: true } });
    scope.observe({ kind: 'tool-result', callId: 'main-shell', text: '', isError: false });
    scope.observe({
      kind: 'tool-call',
      callId: 'codex-shell',
      name: 'shell',
      arguments: JSON.stringify({ command }),
    });
    expect(JSON.parse((await codexShell(codex.env)).stdout)).toEqual({
      ok: true,
      value: { created: true },
    });
    scope.observe({ kind: 'subagent-start', subagentId: 'child', title: 'Child' });
    expect(JSON.parse((await codexShell(codex.env)).stdout)).toMatchObject({
      error: { code: 'tob-authority-required' },
    });
    expect(writes).toEqual(['group-create', 'group-create']);
  } finally {
    scope.close();
    lifetime.abort();
    await broker.close();
    shim.remove();
  }
}, 20_000);
