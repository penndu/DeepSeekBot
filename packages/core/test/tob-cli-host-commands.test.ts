import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startTobCliBroker, type TobCliBroker } from '../src/features/tob/cli-broker.js';
import {
  authorizeTobHostCli,
  classifyTobHostCli,
  createTobHostCliOperations,
  spawnHostCli,
  TOB_HOST_CLI_READS,
  type TobHostCliRunner,
} from '../src/features/tob/cli-host-commands.js';
import { TobError } from '../src/tob/service.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import type { PersonaBotRecord } from '../src/bots/persona-bot.js';
import type { ChannelRecord } from '../src/channels/channel.js';

const brokers: TobCliBroker[] = [];
afterEach(async () => {
  await Promise.all(brokers.splice(0).map((broker) => broker.close()));
});

async function host(run: TobHostCliRunner, approve = vi.fn(async (_proposal: unknown) => {})) {
  const prepareOperation = createTobHostCliOperations({ run });
  const broker = await startTobCliBroker({
    signal: new AbortController().signal,
    authorize: () => {},
    approve,
    readSetting: () => ({ scope: 'global', value: 1, revision: 1 }),
    writeSetting: async () => ({ scope: 'global', value: 1, revision: 1 }),
    prepareOperation,
    capabilities: [],
  });
  brokers.push(broker);
  const invoke = async (args: object) => {
    const response = await fetch(broker.endpoint + '/invoke', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + broker.token, 'content-type': 'application/json' },
      body: JSON.stringify({ command: 'cli', args }),
    });
    return (await response.json()) as Record<string, unknown>;
  };
  return { invoke, approve };
}

describe('Tob runs any Human CLI command on the Host', () => {
  it('attaches scoped Bot authority even for commands with no Workspace approval mapping', async () => {
    const run = vi.fn<TobHostCliRunner>(async () => ({ exitCode: 0, stdout: '{}' }));
    const prepare = createTobHostCliOperations({
      run,
      withWorkspaceTicket(reviewed, guard, execute) {
        expect(reviewed).toBe(false);
        guard();
        return execute('synthetic-scoped-test-ticket');
      },
    });
    const operation = await prepare('cli', { argv: ['channels'] });
    expect(operation).toBeDefined();
    await operation?.run(() => {});
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceTicket: 'synthetic-scoped-test-ticket',
      }),
    );
  });

  it('carries a Human decision independently of advance approval classification', async () => {
    const run = vi.fn<TobHostCliRunner>(async () => ({ exitCode: 0, stdout: '{}' }));
    const approvals: boolean[] = [];
    const prepare = createTobHostCliOperations({
      run,
      requiresExplicitApproval: () => true,
      withWorkspaceTicket(reviewed, _guard, execute) {
        approvals.push(reviewed);
        return execute('synthetic-scoped-test-ticket');
      },
    });
    const planned = await prepare('cli', { argv: ['private-folder-remove', '/data/private'] });
    await planned?.run(() => {});
    const review: { reviewed: true } = { reviewed: true };
    await planned?.run(Object.assign(() => {}, review));
    expect(approvals).toEqual([false, true]);
  });

  it('treats only known reads as reads, and anything else or any --out as a write', () => {
    expect(classifyTobHostCli(['channels'])).toEqual({ command: 'channels', write: false });
    expect(classifyTobHostCli(['memory-save', 'tob'])).toEqual({
      command: 'memory-save',
      write: true,
    });
    expect(classifyTobHostCli(['some-future-command'])).toMatchObject({ write: true });
    expect(classifyTobHostCli(['browser-observation', 'tob', '--out', '/tmp/a.png'])).toMatchObject(
      { write: true },
    );
    expect(classifyTobHostCli(['memory-file', 'tob', '--out=/tmp/a'])).toMatchObject({
      write: true,
    });
    for (const command of TOB_HOST_CLI_READS)
      expect(command).not.toMatch(/-(set|create|delete|install|put|unset|revoke|save|import)$/u);
  });

  it('refuses a chosen Host target, Human credentials, local transports and malformed input', () => {
    for (const argv of [
      ['channels', '--host', 'http://127.0.0.1:1'],
      ['channels', '--token-file=/tmp/x'],
      ['list', '--home', '/tmp/profile'],
      ['ssh-tunnel'],
    ])
      expect(() => classifyTobHostCli(argv)).toThrow(
        expect.objectContaining({ code: 'cli-command-refused' }),
      );
    expect(() => classifyTobHostCli(['--compact'])).toThrow(
      expect.objectContaining({ code: 'invalid-request' }),
    );
    const prepare = createTobHostCliOperations({ run: vi.fn() });
    expect(prepare('other', {})).toBeUndefined();
    for (const args of [
      { argv: [] },
      { argv: [1] },
      { argv: ['channels'], cwd: 'relative' },
      { argv: ['channels'], extra: true },
    ])
      expect(() => prepare('cli', args)).toThrow(TobError);
  });

  it('refuses the retired default model namespace before requesting generic CLI approval', async () => {
    const run = vi.fn<TobHostCliRunner>(async () => ({ exitCode: 0, stdout: '{}' }));
    const f = await host(run);
    expect(
      await f.invoke({ argv: ['settings-set', '--patch-stdin', 'agent-default-model'] }),
    ).toMatchObject({ ok: false, error: { code: 'unsupported-setting' } });
    expect(f.approve).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses schedule writes without an operation key or expected revision before any approval card', async () => {
    const run = vi.fn<TobHostCliRunner>(async () => ({ exitCode: 0, stdout: '{}' }));
    const f = await host(run);
    for (const argv of [
      ['schedule-create', 'tob', '--title', 'T', '--prompt', 'P', '--every', '3600'],
      ['schedule-update', 'tob', '--sid', 's1', '--title', 'T'],
      ['schedule-delete', 'tob', '--sid', 's1', '--confirm'],
    ]) {
      const refused = await f.invoke({ argv });
      expect(refused).toMatchObject({ ok: false, error: { code: 'usage' } });
      expect(JSON.stringify(refused)).toMatch(/--(operation-key|expected-revision)/u);
    }
    expect(f.approve).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it('retries a keyed schedule creation after an uncertain outcome with the same command', async () => {
    let attempts = 0;
    const run = vi.fn<TobHostCliRunner>(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('connection reset');
      return { exitCode: 0, stdout: '{"schedule":{"id":"s1"},"reconciled":true}' };
    });
    const f = await host(run);
    const argv = [
      'schedule-create',
      'tob',
      '--title',
      'T',
      '--prompt',
      'P',
      '--every',
      '3600',
      '--operation-key=tob-op-0001',
    ];
    expect(await f.invoke({ argv })).toMatchObject({
      ok: false,
      error: { code: 'operation-outcome-uncertain' },
    });
    expect(await f.invoke({ argv })).toEqual({
      ok: true,
      value: { schedule: { id: 's1' }, reconciled: true },
    });
    expect(classifyTobHostCli(['schedule-update', 'tob', '--expected-revision', 'r1'])).toEqual({
      command: 'schedule-update',
      write: true,
    });
    expect(run).toHaveBeenCalledTimes(2);
    expect(f.approve).toHaveBeenCalledTimes(2);
  });

  it('runs a read at once without an approval card', async () => {
    const run = vi.fn<TobHostCliRunner>(async () => ({
      exitCode: 0,
      stdout: '{"channels":[]}\n',
    }));
    const f = await host(run);
    expect(await f.invoke({ argv: ['channels'], stdin: '' })).toEqual({
      ok: true,
      value: { channels: [] },
    });
    expect(f.approve).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ argv: ['channels'], stdin: '', cwd: undefined }),
    );
  });

  it('asks for approval with the exact command and only a hash of stdin before a write runs', async () => {
    const order: string[] = [];
    const run = vi.fn<TobHostCliRunner>(async () => {
      order.push('run');
      return { exitCode: 0, stdout: '{"secret":{"name":"API_KEY"}}' };
    });
    const approve = vi.fn(async (_proposal: unknown) => {
      order.push('approve');
    });
    const f = await host(run, approve);
    const cwd = tmpdir();
    expect(await f.invoke({ argv: ['secret-put', 'API_KEY'], stdin: 'hunter2', cwd })).toEqual({
      ok: true,
      value: { secret: { name: 'API_KEY' } },
    });
    expect(order).toEqual(['approve', 'run']);
    const proposal = approve.mock.calls[0]![0] as Record<string, unknown>;
    expect(proposal).toMatchObject({
      command: 'secret-put',
      via: 'cli',
      previousValue: null,
      patch: { argv: ['secret-put', 'API_KEY'], cwd, stdinBytes: 7 },
    });
    expect(JSON.stringify(proposal)).not.toContain('hunter2');
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ stdin: 'hunter2', cwd }));
  });

  it('never runs a write the Human rejects', async () => {
    const run = vi.fn<TobHostCliRunner>();
    const f = await host(
      run,
      vi.fn(async (_proposal: unknown) => {
        throw new TobError('approval-denied');
      }),
    );
    expect(await f.invoke({ argv: ['memory-save', 'tob'] })).toMatchObject({
      ok: false,
      error: { code: 'approval-denied' },
    });
    expect(run).not.toHaveBeenCalled();
  });

  it('passes the Human CLI refusal code and message back to Tob', async () => {
    const f = await host(async () => ({
      exitCode: 2,
      stdout: '{"error":{"code":"usage","message":"schedule-create needs --cron."}}',
    }));
    expect(await f.invoke({ argv: ['schedules'] })).toEqual({
      ok: false,
      error: { code: 'usage', message: 'schedule-create needs --cron.' },
    });
  });

  it('reports an interrupted write as uncertain rather than failed', async () => {
    const f = await host(async () => {
      throw new Error('spawn failed');
    });
    expect(await f.invoke({ argv: ['pause', 'helper'] })).toMatchObject({
      error: { code: 'operation-outcome-uncertain' },
    });
  });

  it('spawns the Human CLI against this Host without the parent scoped context, and redacts the token', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tob-host-cli-'));
    const modulePath = join(dir, 'cli.mjs');
    writeFileSync(
      modulePath,
      `export async function runBotCreateCli(argv, io) {
        const stdin = await io.readStdin();
        io.stdout(JSON.stringify({ argv, stdin, cwd: process.cwd(), host: io.env.DEEPSEEKBOT_HOST,
          token: io.env.DEEPSEEKBOT_HOST_TOKEN, agent: io.env.DEEPSEEKBOT_AGENT_TOKEN ?? null }));
        return 0;
      }\n`,
    );
    process.env['DEEPSEEKBOT_AGENT_TOKEN'] = 'leaked';
    try {
      const run = spawnHostCli({
        modulePath: () => modulePath,
        host: () => ({ origin: 'http://127.0.0.1:9', token: 'launch-secret' }),
      });
      const result = await run({
        argv: ['channels', '--limit', '5'],
        stdin: 'in',
        cwd: dir,
        signal: undefined,
      });
      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({
        argv: ['channels', '--limit', '5'],
        stdin: 'in',
        cwd: expect.stringContaining('tob-host-cli-'),
        host: 'http://127.0.0.1:9',
        token: '[redacted]',
        agent: null,
      });
      await expect(
        spawnHostCli({ modulePath: () => modulePath, host: () => undefined })({
          argv: ['channels'],
          stdin: '',
          cwd: undefined,
          signal: undefined,
        }),
      ).rejects.toThrow(TobError);
    } finally {
      delete process.env['DEEPSEEKBOT_AGENT_TOKEN'];
    }
  });
});

it('does not admit write-capable read command families as broker reads', () => {
  expect(
    classifyTobHostCli(['channels', '--compact', 'send', 'channel', '--body-stdin']).write,
  ).toBe(true);
  expect(classifyTobHostCli(['devices', '--member', 'alex', '--revoke', 'grant']).write).toBe(true);
  expect(classifyTobHostCli(['channels']).write).toBe(false);
  expect(classifyTobHostCli(['channels', 'not-a-supported-action']).write).toBe(true);
  expect(classifyTobHostCli(['channels', '--unknown-option']).write).toBe(true);
});

it('keeps cursor continuation of content reads a broker read and still refuses foreign Bot DMs', () => {
  for (const argv of [
    ['channel-messages', 'dm-ada', '--cursor', 'eyJ2IjoxfQ'],
    ['channel-messages', 'dm-ada', '--limit', '20', '--cursor=eyJ2IjoxfQ'],
    ['bot-activity', 'ada', '--cursor', 'eyJ2IjoxfQ'],
  ])
    expect(classifyTobHostCli(argv)).toMatchObject({ write: false });
  const bots: Record<string, Pick<PersonaBotRecord, 'slug' | 'ownerHumanId'>> = {
    ada: { slug: 'ada' },
    eve: { slug: 'eve', ownerHumanId: 'someone-else' },
  };
  const channels: Record<string, Pick<ChannelRecord, 'id' | 'type' | 'members'>> = {
    'dm-ada': { id: 'dm-ada', type: 'dm', members: ['ada'] },
    'dm-eve': { id: 'dm-eve', type: 'dm', members: ['eve'] },
  };
  const deps = {
    registry: {
      getHistorical: (slug: string) => bots[slug] as PersonaBotRecord | undefined,
    },
    channels: {
      get: (id: string) => channels[id] as ChannelRecord | undefined,
    },
    human: OWNER_HUMAN_CONTEXT,
  };
  expect(() =>
    authorizeTobHostCli(['channel-messages', 'dm-ada', '--cursor', 'eyJ2IjoxfQ'], deps),
  ).not.toThrow();
  for (const argv of [
    ['channel-messages', 'dm-eve', '--cursor', 'eyJ2IjoxfQ'],
    ['channel-messages', 'dm-ada', '--cursor', 'dm-eve'],
    ['bot-activity', 'eve', '--cursor', 'eyJ2IjoxfQ'],
  ])
    expect(() => authorizeTobHostCli(argv, deps)).toThrow(
      expect.objectContaining({ code: 'permission-required' }),
    );
});
