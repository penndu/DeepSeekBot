import { Context } from '@deepseek-ai/cordis';
import * as connectionPlugin from '@deepseek-ai/dsh-client-connection';
import { credentialKey, credentialRef } from '@deepseek-ai/dsh-credentials';
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BROWSER_SESSION_RECORD,
  BrowserSessionRevokeError,
  createBrowserSessionRevoke,
  type BrowserSessionRevokeDependencies,
} from '../src/browser-sessions/revoke.js';
import { createBrowserSessionsMethods } from '../src/features/browser-sessions/methods.js';
import { classifyTobHostCli } from '../src/features/tob/cli-host-commands.js';
import { ALWAYS_ASK_CLI_COMMANDS } from '../src/features/tob/cli-approval.js';
import { TobError } from '../src/tob/service.js';
import { host, invoke, ok } from './cli-host-admin-fixture.js';
import { createTempRoot } from './helpers.js';

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

const API_KEY = credentialRef('OPENCODE_GO_API_KEY');
const API_KEY_VALUE = 'synthetic-6254-api-key-not-real';
const DEVICE_RECORD = credentialKey('botharness-devices', 'relay-device');
const DEVICE_PAYLOAD = { version: 1, credential: 'synthetic-6254-device-credential' };

async function credentialHost() {
  const dshHome = createTempRoot('browser-sessions-');
  const path = join(dshHome, '.credentials.yaml');
  const ctx = new Context();
  const fiber = ctx.plugin(LocalCredentialProvider, { path, watch: false });
  await fiber.await();
  cleanup.push(async () => {
    await fiber.dispose();
  });
  await ctx.credentials.set(API_KEY, API_KEY_VALUE);
  await ctx.credentials.modifyRecord(DEVICE_RECORD, () =>
    Promise.resolve({ kind: 'grant', payload: DEVICE_PAYLOAD }),
  );
  return { ctx, dshHome, path };
}

async function activateConnection(ctx: Context) {
  const fiber = ctx.plugin(connectionPlugin, {});
  await fiber.await();
  return fiber;
}

async function signingSecret(ctx: Context): Promise<unknown> {
  const record = await ctx.credentials.readRecord(BROWSER_SESSION_RECORD);
  return record?.kind === 'grant'
    ? (record.payload as Record<string, unknown>)['secret']
    : undefined;
}

function revokeFor(
  ctx: Context,
  dshHome: string,
  overrides: Partial<BrowserSessionRevokeDependencies> = {},
) {
  const restarts: string[] = [];
  const audits: unknown[] = [];
  const logs: string[] = [];
  const revoke = createBrowserSessionRevoke({
    dshHome,
    credentials: () => ctx.credentials,
    restarter: () => ({ restart: () => restarts.push('restart') }),
    audit: (entry) => audits.push(entry),
    log: (message) => logs.push(message),
    ...overrides,
  });
  return { revoke, restarts, audits, logs };
}

describe('browser session revocation (#6254)', () => {
  it('removes only the DSH signing record, keeps other credentials and restarts', async () => {
    const { ctx, dshHome, path } = await credentialHost();
    const connection = await activateConnection(ctx);
    const before = await signingSecret(ctx);
    expect(typeof before).toBe('string');
    await connection.dispose();

    const { revoke, restarts, audits, logs } = revokeFor(ctx, dshHome);
    const result = await revoke.revoke('owner-human');

    expect(result).toEqual({
      status: 'restarting',
      record: 'removed',
      audited: true,
      signIn: { launchUrlFile: join(dshHome, 'botharness', 'launch-url') },
    });
    expect(restarts).toEqual(['restart']);
    expect(audits).toEqual([{ humanId: 'owner-human', record: 'removed', restart: true }]);
    expect(await ctx.credentials.readRecord(BROWSER_SESSION_RECORD)).toBeUndefined();
    expect((await ctx.credentials.resolve(API_KEY))?.value).toBe(API_KEY_VALUE);
    expect(await ctx.credentials.readRecord(DEVICE_RECORD)).toEqual({
      kind: 'grant',
      payload: DEVICE_PAYLOAD,
    });
    const file = readFileSync(path, 'utf8');
    expect(file).not.toContain('client-connection/browser-session');
    expect(file).toContain(API_KEY_VALUE);
    for (const line of [...logs, JSON.stringify(audits), JSON.stringify(result)])
      expect(line).not.toContain(String(before));

    await activateConnection(ctx);
    const after = await signingSecret(ctx);
    expect(typeof after).toBe('string');
    expect(after).not.toBe(before);
  });

  it('reports a missing record, a manual restart and refuses a second run', async () => {
    const { ctx, dshHome } = await credentialHost();
    const { revoke, restarts } = revokeFor(ctx, dshHome, { restarter: () => undefined });
    expect(await revoke.revoke('owner-human')).toMatchObject({
      status: 'restart-required',
      record: 'absent',
    });
    expect(restarts).toEqual([]);
    await expect(revoke.revoke('owner-human')).rejects.toMatchObject({
      code: 'browser-sessions-revoke-pending',
    });
  });

  it('still revokes when the audit write fails and says so', async () => {
    const { ctx, dshHome } = await credentialHost();
    await activateConnection(ctx);
    const { revoke, logs } = revokeFor(ctx, dshHome, {
      audit: () => {
        throw new Error('audit-integrity-failed');
      },
    });
    expect(await revoke.revoke('owner-human')).toMatchObject({
      status: 'restarting',
      audited: false,
    });
    expect(logs).toEqual([
      'browser-sessions phase=revoked initiator=human record=removed restart=requested audited=false',
    ]);
  });

  it('refuses a read-only or missing credential store without restarting', async () => {
    const restarts: string[] = [];
    const deps = {
      dshHome: '/dsh',
      restarter: () => ({ restart: () => restarts.push('restart') }),
      audit: () => {},
      log: () => {},
    };
    await expect(
      createBrowserSessionRevoke({ ...deps, credentials: () => undefined }).revoke('h'),
    ).rejects.toBeInstanceOf(BrowserSessionRevokeError);
    await expect(
      createBrowserSessionRevoke({
        ...deps,
        credentials: () => ({
          describeRecord: () => Promise.resolve({ configured: true, writable: false }),
          deleteRecord: () => Promise.reject(new Error('must not delete')),
        }),
      }).revoke('h'),
    ).rejects.toMatchObject({ code: 'credentials-read-only' });
    await expect(
      createBrowserSessionRevoke({
        ...deps,
        credentials: () => ({
          describeRecord: () => Promise.resolve({ configured: true, writable: true }),
          deleteRecord: () => Promise.resolve(),
        }),
      }).revoke('h'),
    ).rejects.toMatchObject({ code: 'credentials-write-failed' });
    expect(restarts).toEqual([]);
  });
});

describe('browser session revocation is Human-only', () => {
  const calls: string[] = [];
  const browserSessions = {
    revoke: (humanId: string) => {
      calls.push(humanId);
      return Promise.resolve({
        status: 'restarting' as const,
        record: 'removed' as const,
        audited: true,
        signIn: { launchUrlFile: '/dsh/botharness/launch-url' },
      });
    },
  };

  it('refuses Bots, members and an unconfirmed call before touching credentials', async () => {
    const bot = createBrowserSessionsMethods({
      deps: { browserSessions },
      human: { humanId: 'owner', caller: 'bot' },
      isHostOwner: () => true,
    });
    const member = createBrowserSessionsMethods({
      deps: { browserSessions },
      human: { humanId: 'member' },
      isHostOwner: () => false,
    });
    const owner = createBrowserSessionsMethods({
      deps: { browserSessions },
      human: { humanId: 'owner' },
      isHostOwner: () => true,
    });
    expect(await bot.browserSessionsRevoke({ confirm: true })).toMatchObject({
      ok: false,
      error: { code: 'permission-required' },
    });
    expect(await member.browserSessionsRevoke({ confirm: true })).toMatchObject({
      ok: false,
      error: { code: 'permission-required' },
    });
    expect(await owner.browserSessionsRevoke({})).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(calls).toEqual([]);
    expect(await owner.browserSessionsRevoke({ confirm: true })).toMatchObject({
      ok: true,
      value: { revoked: { status: 'restarting' } },
    });
    expect(calls).toEqual(['owner']);
  });

  it('is refused for a Bot Shell in every spelling', () => {
    for (const argv of [
      ['host', 'revoke-browser-sessions', '--confirm'],
      ['host-revoke-browser-sessions', '--confirm'],
    ]) {
      expect(() => classifyTobHostCli(argv)).toThrow(TobError);
      try {
        classifyTobHostCli(argv);
      } catch (error) {
        expect((error as TobError).code).toBe('cli-command-refused');
      }
    }
    expect(ALWAYS_ASK_CLI_COMMANDS.has('host-revoke-browser-sessions')).toBe(true);
  });
});

describe('host revoke-browser-sessions', () => {
  it('signs out browsers only with --confirm and never prints a secret', async () => {
    const revoked = {
      status: 'restarting',
      record: 'removed',
      audited: true,
      signIn: { launchUrlFile: '/home/a/.dsh/botharness/launch-url' },
    };
    const live = await host(() => ok({ revoked }));
    for (const argv of [
      ['host', 'revoke-browser-sessions'],
      ['host', 'revoke-browser-sessions', 'extra', '--confirm'],
      ['host', 'sign-out', '--confirm'],
    ]) {
      const refused = await invoke(argv, live.url);
      expect(refused.code).not.toBe(0);
      expect(refused.json.error.code).toBe('usage');
    }
    expect(live.calls).toEqual([]);
    const done = await invoke(['host', 'revoke-browser-sessions', '--confirm'], live.url);
    expect(done.code).toBe(0);
    expect(done.json).toEqual({ revoked });
    expect(live.calls).toEqual([{ method: 'browserSessionsRevoke', args: { confirm: true } }]);
  });
});
