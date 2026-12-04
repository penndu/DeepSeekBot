import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Context } from '@deepseek-ai/cordis';
import { Session, SessionId } from '@deepseek-ai/dsh-session';
import { expect, it, vi } from 'vitest';
import { runAgentCli } from '../src/cli/cli-agent.js';
import { claudeQueryOptions } from '../src/engines/claude-engine.js';
import { codexProcessSpec } from '../src/engines/codex-engine.js';
import { EngineCliScope, redactEngineCliOutput } from '../src/engines/engine-cli-scope.js';
import type { EngineCliEnvironment } from '../src/engines/engine-session.js';
import { startTobCliBroker } from '../src/features/tob/cli-broker.js';
import * as cliShell from '../src/features/tob/cli-shell.js';
import { makeTobCliShim } from '../src/features/tob/cli-shell.js';
import { createAgentHooks } from '../src/features/tob/plugin.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { TOB_CLI_SHELL_CALL_HEADER } from '../src/kernel/tob-cli-request.js';
import { TobError } from '../src/tob/service.js';
import { createTempRoot } from './helpers.js';
import { fixture } from './team-member-lifecycle-fixtures.js';

const exec = promisify(execFile);
const windows = process.platform === 'win32';
const command = 'deepseekbot group-create';
const cwd = process.cwd();

function launchEnvironments(claudeCli: EngineCliEnvironment, codexCli: EngineCliEnvironment) {
  const env = {
    ...process.env,
    DEEPSEEKBOT_HOST_TOKEN: 'owner-token-fixture',
    DEEPSEEK_API_KEY: 'provider-key-fixture',
    DEEPSEEKBOT_AGENT_TOKEN: 'unrelated-agent-fixture',
  };
  const claude = claudeQueryOptions(
    { executable: 'claude', cwd, home: cwd, instructions: '', env, cli: claudeCli },
    {
      async canUseTool() {
        return { behavior: 'deny', message: 'outside this fixture' };
      },
      stderr() {},
    },
    { sessionId: 'test' },
  );
  const codex = codexProcessSpec({ command: 'codex', cwd, home: cwd, env, cli: codexCli });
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
        headers: {
          authorization: 'Bearer ' + io.env.DEEPSEEKBOT_AGENT_TOKEN,
          'content-type': 'application/json',
          ${JSON.stringify(TOB_CLI_SHELL_CALL_HEADER)}: io.env.DEEPSEEKBOT_AGENT_CALL_ID,
        },
        body: JSON.stringify({ command, args: {} }),
      });
      io.stdout(await response.text());
      return 0;
    }`,
  );
  const claudeShim = makeTobCliShim(entry, 'claude');
  const codexShim = makeTobCliShim(entry, 'codex');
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
    capture: (callId) => {
      const call = scope.capture(callId);
      if (call === undefined) throw new TobError('agent-context-expired');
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
  const { claude, codex } = launchEnvironments(
    { directory: claudeShim.directory, broker },
    { directory: codexShim.directory, broker },
  );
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
      error: { code: 'agent-context-expired' },
    });
    scope.observe({
      kind: 'tool-call',
      callId: 'main-shell',
      name: windows ? 'PowerShell' : 'Bash',
      arguments: JSON.stringify({ command }),
    });
    const pending = claudeShell({ ...claude.env, DEEPSEEKBOT_AGENT_CALL_ID: 'main-shell' });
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
    const codexEnv = { ...codex.env, CODEX_TOOL_CALL_ID: 'codex-shell' };
    expect(JSON.parse((await codexShell(codexEnv)).stdout)).toEqual({
      ok: true,
      value: { created: true },
    });
    scope.observe({
      kind: 'subagent-step',
      subagentId: 'child',
      step: { kind: 'tool-call', callId: 'child-shell', name: 'shell', arguments: command },
    });
    expect(
      JSON.parse((await codexShell({ ...codex.env, CODEX_TOOL_CALL_ID: 'child-shell' })).stdout),
    ).toMatchObject({
      error: { code: 'agent-context-expired' },
    });
    expect(writes).toEqual(['group-create', 'group-create']);
  } finally {
    scope.close();
    lifetime.abort();
    await broker.close();
    claudeShim.remove();
    codexShim.remove();
  }
}, 20_000);

it('redacts the broker lease and endpoint from approval reasons while keeping the policy input', () => {
  const broker = { token: 'lease-fixture+/', endpoint: 'http://127.0.0.1:1234' };
  const input = { command: 'deepseekbot capabilities' };
  const event = redactEngineCliOutput(
    {
      kind: 'approval',
      approvalId: 'approval',
      tool: 'shell',
      input,
      summary: `Check ${broker.token} or ${encodeURIComponent(broker.token)} at ${broker.endpoint}`,
    },
    broker,
  );
  expect(event).toMatchObject({ summary: 'Check [redacted] or [redacted] at [scoped-cli]', input });
});

it('uses the actual multiline Shell command to bind a Linux Codex broker request', () => {
  const session = Session.create(SessionId('codex-multiline'));
  const scope = new EngineCliScope(session, new AbortController().signal, true);
  const call = {
    kind: 'tool-call' as const,
    callId: 'multiline',
    name: 'shell',
    arguments: JSON.stringify({ command: 'printf "read"\ndeepseekbot settings botharness-client' }),
  };
  scope.observe({ kind: 'subagent-step', subagentId: 'child', step: call });
  expect(scope.capture(call.callId)).toBeUndefined();
  scope.observe(call);
  const captured = scope.capture(call.callId);
  expect(captured).toMatchObject({ callId: call.callId, session });
  scope.observe({ kind: 'tool-result', callId: call.callId, text: '', isError: false });
  expect(captured?.signal.aborted).toBe(true);
  expect(scope.capture(call.callId)).toBeUndefined();
});

it('redacts the broker lease and endpoint from subagent titles and prompts', () => {
  const broker = { token: 'lease-fixture', endpoint: 'http://127.0.0.1:1234' };
  const start = (prompt?: string) =>
    redactEngineCliOutput(
      {
        kind: 'subagent-start',
        subagentId: 'child',
        title: `Use ${broker.token}`,
        ...(prompt === undefined ? {} : { prompt }),
      },
      broker,
    );
  expect(start(`Call ${broker.endpoint} with ${broker.token}`)).toEqual({
    kind: 'subagent-start',
    subagentId: 'child',
    title: 'Use [redacted]',
    prompt: 'Call [scoped-cli] with [redacted]',
  });
  expect(start()).toEqual({ kind: 'subagent-start', subagentId: 'child', title: 'Use [redacted]' });
});

it('applies management grant changes to a broker that is already open', async () => {
  const { core } = fixture({ seed: false });
  core.registry.create({ slug: 'ada', displayName: 'Ada' });
  const session = Session.create(SessionId('engine-cli-grant'));
  core.ownership.claim({
    sessionId: session.id,
    botSlug: 'ada',
    rootRole: 'orchestrator',
    at: new Date().toISOString(),
  });
  const nativeAuthority = vi
    .spyOn(core.runtime, 'captureTobCliAuthority')
    .mockReturnValue(Object.assign(vi.fn(), { sources: [], ownerDm: true, beginWrite: vi.fn() }));
  const cliPath = vi.spyOn(cliShell, 'cliModulePath').mockReturnValue(import.meta.filename);
  const unused = vi.fn();
  const hooks = createAgentHooks(new Context(), {
    core,
    tobCliInvocation: { register: unused, require: unused },
    agentAdapter: { ownsModelFreeTobTurn: unused },
    tobSettingsOperations: { tobModelOperations: unused, tobMaintenanceOperations: unused },
    tobOperations: {
      skillBridgeFor: unused,
      memberOperations: unused,
      tobMemoryLeases: {
        grant: unused,
        list: unused,
        revoke: unused,
        active: unused,
        read: unused,
        reportFooter: unused,
      },
      tobBotCreationOperations: unused,
      tobBotProfileOperations: unused,
      tobMemoryEditOperations: unused,
      tobShareDraftOperations: unused,
      tobDiagnosticOperations: unused,
      tobHostCliOperations: unused,
      tobChannelOperations: unused,
    },
    tobVoiceOperations: unused,
    toolApproval: undefined,
  });
  const callId = 'live-engine-shell';
  const signal = new AbortController().signal;
  try {
    const live = await hooks.openEngineCli({
      engine: 'codex',
      sessionId: session.id,
      role: 'orchestrator',
      mode: 'workspace-write',
      cwd: createTempRoot('engine-cli-workspace-'),
      capture: (id) => (id === callId ? { session, callId, signal } : undefined),
    });
    try {
      const broker = live.env.broker;
      expect(broker).toBeDefined();
      if (!broker) throw new Error('Expected an engine CLI broker');
      expect(new URL(broker.endpoint).protocol).toBe(
        process.platform === 'linux' ? 'file:' : 'http:',
      );
      const invoke = () =>
        runAgentCli(
          'capabilities',
          [],
          { timeout: '5' },
          {
            env: {
              DEEPSEEKBOT_AGENT_ENDPOINT: broker.endpoint,
              DEEPSEEKBOT_AGENT_TOKEN: broker.token,
              DEEPSEEKBOT_AGENT_CALL_ID: callId,
            },
            stdout: vi.fn(),
            stderr: vi.fn(),
          },
          [],
        );
      const denied = { code: 'tob-authority-required' };
      const capabilities = { scope: 'global', ns: 'botharness-client' };
      await expect(invoke()).rejects.toMatchObject(denied);
      core.tob.setManagementGrant(OWNER_HUMAN_CONTEXT, 'ada', 'manage-app', true);
      await expect(invoke()).resolves.toMatchObject(capabilities);
      expect(nativeAuthority).toHaveBeenCalledTimes(1);
      core.tob.setManagementGrant(OWNER_HUMAN_CONTEXT, 'ada', 'manage-app', false);
      await expect(invoke()).rejects.toMatchObject(denied);
      core.tob.setManagementGrant(OWNER_HUMAN_CONTEXT, 'ada', 'manage-app', true);
      await expect(invoke()).resolves.toMatchObject(capabilities);
    } finally {
      await live.close();
    }
  } finally {
    cliPath.mockRestore();
    nativeAuthority.mockRestore();
  }
});
