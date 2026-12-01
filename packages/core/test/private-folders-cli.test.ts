import { connectLiveHost } from '../src/cli/cli-live-host.js';
import { WORKSPACE_CLI_TICKET } from '../src/kernel/workspace-cli.js';
import { mkdirSync, realpathSync, renameSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { runBotCreateCli } from '../src/cli/bot-create-cli.js';
import { classifyTobHostCli } from '../src/features/tob/cli-host-commands.js';
import { alwaysAsksHuman } from '../src/features/tob/cli-approval.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { cliEffects } from '../src/kernel/cli-effects.js';
import { createTempRoot } from './helpers.js';
import { alice, fixture } from './team-spaces-fixtures.js';
import { LAUNCH_TOKEN, serveHost } from './tob-cli-live-host.js';

it('lists, adds and removes Host private folders through the CLI', async () => {
  const { bridge } = fixture();
  const methods = bridge(owner);
  const origin = await serveHost(async (request) => {
    const { rpcId, method, payload } = await request.json();
    const path: unknown = payload.args.path;
    const result =
      method === 'botharness/privateFoldersList'
        ? methods.privateFoldersList()
        : method === 'botharness/privateFolderAdd'
          ? await methods.privateFolderAdd({ path })
          : method === 'botharness/privateFolderRemove'
            ? methods.privateFolderRemove({ path })
            : { ok: false, error: { code: 'unrecognized-method' } };
    return Response.json({ type: 'server-response', rpcId, result });
  });
  const cli = async (...argv: string[]) => {
    const stdout: string[] = [];
    const exit = await runBotCreateCli(argv, {
      env: { DEEPSEEKBOT_HOST: origin, DEEPSEEKBOT_HOST_TOKEN: LAUNCH_TOKEN },
      stdout: (value) => stdout.push(value),
      stderr: () => {},
    });
    expect(exit).toBe(0);
    return stdout.join('');
  };
  const path = realpathSync.native(createTempRoot());
  expect(JSON.parse(await cli('private-folders'))).toEqual({
    folders: [],
    isolation: 'not-isolated',
  });
  expect(JSON.parse(await cli('private-folder-add', path))).toEqual({
    folders: [{ path, realPath: path }],
    isolation: 'not-isolated',
  });
  expect(JSON.parse(await cli('private-folder-remove', path))).toEqual({
    folders: [],
    isolation: 'not-isolated',
  });
  expect(await cli('--help')).toContain('private-folder-add <absolute-path>');
});

it('keeps Bot reads refused and list mutations under explicit Human authority', () => {
  expect(() => classifyTobHostCli(['private-folders'])).toThrow('cli-command-refused');
  for (const command of ['private-folder-add', 'private-folder-remove']) {
    expect(classifyTobHostCli([command])).toMatchObject({ write: true });
    expect(cliEffects([command])?.authority).toBe('management');
    expect(alwaysAsksHuman(command)).toBe(true);
  }
});

it('carries broker scope on multiple requests outside Workspace commands', async () => {
  const routes: string[] = [];
  const token = 'synthetic-scoped-auth';
  const origin = await serveHost(async (request) => {
    const { rpcId, method, payload } = await request.json();
    expect(method).toBe('botharness/workspaceCliInvoke');
    expect(payload.args.ticket).toBe(token);
    routes.push(payload.args.method);
    return Response.json({ type: 'server-response', rpcId, result: { ok: true, value: {} } });
  });
  const { rpc } = await connectLiveHost(
    {},
    {
      env: {
        DEEPSEEKBOT_HOST: origin,
        DEEPSEEKBOT_HOST_TOKEN: LAUNCH_TOKEN,
        [WORKSPACE_CLI_TICKET]: token,
      },
      stdout() {},
      stderr() {},
    },
    AbortSignal.timeout(5000),
  );
  await rpc('channels', {});
  await rpc('settings/describe', {});
  expect(routes).toEqual(['botharness/channels', 'settings/describe']);
});

it('prints clash details for the Owner and hides them for members, brokered Bots and older peers', async () => {
  const root = realpathSync.native(createTempRoot('cli-clash-'));
  const existing = join(root, 'vault');
  const child = join(existing, 'sub');
  const grantedDir = join(root, 'shared-work');
  const sessionDir = join(root, 'session');
  const driftDir = join(root, 'drift');
  for (const dir of [existing, child, grantedDir, sessionDir, driftDir])
    mkdirSync(dir, { recursive: true });
  const f = fixture(undefined, () => [{ sessionId: 'sess-cli', cwd: sessionDir }]);
  const memberBot = f.createBot(alice, 'alice-cli-bot');
  f.db.transaction((db) =>
    db
      .prepare(
        'INSERT INTO workspace_grants (id, bot_slug, workspace_id, workspace_path, workspace_title, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(
        'grant-cli-conflict',
        memberBot.slug,
        'ws-cli-conflict',
        grantedDir,
        'Granted',
        '2026-11-30T00:00:00Z',
      ),
  );
  f.core.ownership.claim({
    sessionId: 'sess-cli',
    botSlug: memberBot.slug,
    rootRole: 'orchestrator',
    cwdReference: sessionDir,
    at: new Date().toISOString(),
  });
  f.core.privateFolders.add(owner, existing);
  f.core.privateFolders.add(owner, driftDir);
  renameSync(driftDir, join(root, 'drift-orig'));
  symlinkSync(f.home, driftDir, 'dir');

  let legacyPeer = false;
  const origin = await serveHost(async (request) => {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/api/botharness/team-as') {
      const { method, args } = await request.json();
      const methods = f.bridge(alice);
      const result =
        method === 'privateFoldersList'
          ? methods.privateFoldersList()
          : method === 'privateFolderAdd'
            ? await methods.privateFolderAdd(args)
            : { ok: false, error: { code: 'unrecognized-method' } };
      return Response.json(result);
    }
    const { rpcId, method, payload } = await request.json();
    const methods = f.bridge(owner);
    if (method === 'botharness/workspaceCliInvoke') {
      const result = await f.core.privateFolders.withBrokerTicket(
        { humanId: owner.humanId, reviewed: true, guard() {} },
        async (ticket) =>
          f.core.privateFolders.invokeBroker(owner, ticket, () =>
            payload.args.method === 'botharness/privateFolderAdd'
              ? methods.privateFolderAdd(payload.args.args)
              : { ok: false, error: { code: 'unrecognized-method' } },
          ),
      );
      return Response.json({ type: 'server-response', rpcId, result });
    }
    const result =
      method === 'botharness/privateFoldersList'
        ? methods.privateFoldersList()
        : method === 'botharness/privateFolderAdd'
          ? legacyPeer
            ? {
                ok: false,
                error: {
                  code: 'private-folder-overlap',
                  message: 'That directory overlaps a private folder already on the list.',
                },
              }
            : await methods.privateFolderAdd(payload.args)
          : { ok: false, error: { code: 'unrecognized-method' } };
    return Response.json({ type: 'server-response', rpcId, result });
  });

  const run = async (argv: string[], extraEnv: Record<string, string> = {}) => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const exit = await runBotCreateCli(argv, {
      env: { DEEPSEEKBOT_HOST: origin, DEEPSEEKBOT_HOST_TOKEN: LAUNCH_TOKEN, ...extraEnv },
      stdout: (value) => stdout.push(value),
      stderr: (value) => stderr.push(value),
    });
    return { exit, stdout: stdout.join(''), stderr: stderr.join('\n') };
  };

  const overlap = await run(['private-folder-add', child]);
  expect(overlap.exit).toBe(1);
  expect(JSON.parse(overlap.stdout)).toMatchObject({
    error: { code: 'private-folder-overlap', details: { path: existing } },
  });
  expect(overlap.stderr).toContain(existing);

  const granted = await run(['private-folder-add', grantedDir]);
  expect(granted.exit).toBe(1);
  expect(JSON.parse(granted.stdout)).toMatchObject({
    error: {
      code: 'private-folder-granted',
      details: { path: grantedDir, botSlug: memberBot.slug },
    },
  });
  expect(granted.stderr).toContain(grantedDir);
  expect(granted.stderr).toContain(memberBot.slug);

  const sessionClash = await run(['private-folder-add', sessionDir]);
  expect(sessionClash.exit).toBe(1);
  expect(JSON.parse(sessionClash.stdout)).toMatchObject({
    error: {
      code: 'private-folder-session-root',
      details: { path: sessionDir, sessionId: 'sess-cli' },
    },
  });
  expect(sessionClash.stderr).toContain(sessionDir);
  expect(sessionClash.stderr).toContain('sess-cli');

  const listed = await run(['private-folders']);
  expect(listed.exit).toBe(0);
  expect(JSON.parse(listed.stdout).folders).toContainEqual(
    expect.objectContaining({
      path: driftDir,
      conflict: expect.objectContaining({
        code: 'private-folder-host-data',
        details: { path: f.home },
      }),
    }),
  );

  const memberAttempt = await run(['private-folder-add', child, '--as', 'alice']);
  expect(memberAttempt.exit).toBe(1);
  expect(JSON.parse(memberAttempt.stdout).error.details).toBeUndefined();
  expect(memberAttempt.stdout).not.toContain(existing);
  expect(memberAttempt.stderr).not.toContain(existing);

  const brokeredAttempt = await run(['private-folder-add', child], {
    [WORKSPACE_CLI_TICKET]: 'broker-ticket',
  });
  expect(brokeredAttempt.exit).toBe(1);
  expect(JSON.parse(brokeredAttempt.stdout)).toMatchObject({
    error: { code: 'private-folder-overlap' },
  });
  expect(JSON.parse(brokeredAttempt.stdout).error.details).toBeUndefined();
  expect(brokeredAttempt.stdout).not.toContain(existing);
  expect(brokeredAttempt.stderr).not.toContain(existing);

  legacyPeer = true;
  const legacy = await run(['private-folder-add', child]);
  expect(legacy.exit).toBe(1);
  expect(JSON.parse(legacy.stdout)).toEqual({
    error: {
      code: 'private-folder-overlap',
      message: 'That directory overlaps a private folder already on the list.',
    },
  });
  expect(legacy.stderr).not.toContain(existing);
});
