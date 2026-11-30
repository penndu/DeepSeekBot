import { connectLiveHost } from '../src/cli/cli-live-host.js';
import { WORKSPACE_CLI_TICKET } from '../src/kernel/workspace-cli.js';
import { realpathSync } from 'node:fs';
import { expect, it } from 'vitest';
import { runBotCreateCli } from '../src/cli/bot-create-cli.js';
import { classifyTobHostCli } from '../src/features/tob/cli-host-commands.js';
import { alwaysAsksHuman } from '../src/features/tob/cli-approval.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { cliEffects } from '../src/kernel/cli-effects.js';
import { createTempRoot } from './helpers.js';
import { fixture } from './team-spaces-fixtures.js';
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
