import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { runDoctor } from '../src/cli/cli-doctor.js';
import { CliLiveError } from '../src/cli/cli-live-error.js';
import { openLogDatabase } from '../src/logs/log-db.js';
import { createLogHealth } from '../src/diagnostics/log-health.js';
import { HOST_COMPATIBILITY_PATH } from '@botharness/host-protocol/host-compatibility';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

type Connect = Parameters<typeof runDoctor>[2];
const io = () => ({ env: {} as Record<string, string>, stdout: () => {}, stderr: () => {} });
const NOW = Date.parse('2026-11-09T22:00:00Z');

function homeWithErrors(codes: string[], at: () => number = () => NOW - 60_000) {
  const home = mkdtempSync(join(tmpdir(), 'doctor-home-'));
  dirs.push(home);
  const database = openLogDatabase({ dir: join(home, 'botharness'), now: at });
  for (const code of codes)
    database.write({
      plugin: 'client',
      owner: 'profile-shared',
      kind: 'client.error',
      detail: code,
      payload: JSON.stringify({ level: 'error' }),
    });
  database.close();
  return home;
}

type Check = { id: string; status: string; code?: string; [key: string]: unknown };
const check = (result: unknown, id: string) =>
  (result as { checks: Check[] }).checks.find((entry) => entry.id === id);

describe('doctor CLI', () => {
  it('reports both enabled IM bundles even while the Tobs routes are unavailable', async () => {
    const home = homeWithErrors([]);
    const rpc = vi.fn(async () => [
      { name: '@xmanrui/dsh-im', enabled: true },
      { name: '@botharness/tobs', enabled: true },
    ]);
    const http = vi.fn(async () => {
      throw new CliLiveError('not-found', 'not found');
    });
    const result = await runDoctor(
      { home, host: 'http://127.0.0.1:1' },
      io() as never,
      (async () => ({ http, rpc })) as unknown as Connect,
      () => NOW,
    );
    expect(rpc).toHaveBeenCalledWith('pluginManager/listBundles', {});
    expect(check(result, 'im-provider')).toMatchObject({
      status: 'warn',
      code: 'standalone-im-provider-conflict',
      hint: expect.stringContaining('Keep the IM settings, credentials and history'),
    });
    expect(result).toMatchObject({
      analysisPrompt: expect.stringContaining('both standalone @xmanrui/dsh-im and Tobs'),
      next: expect.arrayContaining([
        expect.stringContaining('bug-report --title "Standalone IM Provider conflict"'),
      ]),
    });
  });

  it('warns about known loss with a readable primary instead of declaring zero errors healthy', async () => {
    const home = homeWithErrors([]);
    createLogHealth(join(home, 'botharness')).failure('write-failed', new Error(), 3);
    const result = await runDoctor(
      { home, offline: true },
      io() as never,
      vi.fn() as unknown as Connect,
      () => NOW,
    );
    expect(check(result, 'log')).toMatchObject({
      status: 'warn',
      code: 'partial-evidence',
      completeness: { status: 'partial', primary: 'available' },
    });
    expect(check(result, 'errors-24h')).toMatchObject({
      status: 'warn',
      count: 0,
      completeness: { status: 'partial' },
    });
  });

  it('marks the error count unavailable when an existing primary cannot be read', async () => {
    const home = homeWithErrors([]);
    writeFileSync(join(home, 'botharness', 'logs.db'), 'owned unreadable fixture');
    const result = await runDoctor(
      { home, offline: true },
      io() as never,
      vi.fn() as unknown as Connect,
      () => NOW,
    );
    expect(check(result, 'dsh-home')).toMatchObject({ status: 'ok' });
    expect(check(result, 'log')).toMatchObject({
      status: 'warn',
      code: 'log-unavailable',
      completeness: { primary: 'unavailable' },
    });
    expect(check(result, 'errors-24h')).toMatchObject({ status: 'skip', code: 'log-unavailable' });
  });

  it('reports from logs.db alone when the Host is down, with a guide for agents', async () => {
    const home = homeWithErrors([
      'channel-load-timeout',
      'channel-load-timeout phase=retry attempt=2',
      'ws-closed',
    ]);
    const connect = vi.fn(async () => {
      throw new CliLiveError('host-unreachable', 'connect ECONNREFUSED');
    }) as unknown as Connect;
    const result = await runDoctor(
      { home, host: 'http://127.0.0.1:1' },
      io() as never,
      connect,
      () => NOW,
    );
    expect(result).toMatchObject({ ok: false, source: 'offline', fallback: 'host-unreachable' });
    expect(check(result, 'dsh-home')).toMatchObject({ status: 'ok' });
    expect(check(result, 'host')).toMatchObject({ status: 'fail', code: 'host-unreachable' });
    expect(check(result, 'last-update')).toMatchObject({ status: 'skip', code: 'host-required' });
    expect(check(result, 'log')).toMatchObject({ status: 'ok', source: 'offline' });
    expect(check(result, 'errors-24h')).toMatchObject({
      status: 'warn',
      count: 3,
      top: [
        { code: 'client.error:channel-load-timeout', count: 2 },
        { code: 'client.error:ws-closed', count: 1 },
      ],
    });
    expect((result as { guide: string[] }).guide.join('\n')).toContain('Never delete');
    expect((result as { next: string[] }).next.slice(0, 3)).toEqual([
      'diagnostic-logs --kind error --limit 100 --home <DSH home> --offline',
      'diagnostic-logs-export --out tobs-logs.zip --home <DSH home> --offline',
      'bug-report --title "Tobs Client connection failure" --out tobs-diagnostics.zip --home <DSH home> --offline',
    ]);
    expect(JSON.stringify(result)).not.toContain(home);
  });

  it('checks the running Host, its plugin and the last update', async () => {
    const home = homeWithErrors([]);
    const http = vi.fn(async (path: string) => ({
      bytes: new TextEncoder().encode(
        JSON.stringify(
          path === HOST_COMPATIBILITY_PATH ? { dshVersion: '0.2.2-rc.5' } : { entries: [] },
        ),
      ),
      response: new Response(),
    }));
    const rpc = vi.fn(async () => ({
      kind: 'release',
      name: '@botharness/tobs',
      version: '1.6.2',
      phase: 'failed',
      failure: { reason: 'install-failed', diagnostic: 'ERR_PNPM', logPath: '/tmp/u.log' },
    }));
    const result = await runDoctor(
      { home, host: 'http://127.0.0.1:1', 'token-file': join(home, 'token') },
      io() as never,
      (async () => ({ http, rpc })) as unknown as Connect,
      () => NOW,
    );
    expect(result).toMatchObject({ ok: true, source: 'host', versions: { dsh: '0.2.2-rc.5' } });
    expect((result as { next: string[] }).next[1]).toBe(
      'diagnostic-logs-export --out tobs-logs.zip --host <Host origin> --token-file <token file> --home <DSH home>',
    );
    expect(JSON.stringify(result)).not.toContain(home);
    expect(result).not.toHaveProperty('fallback');
    expect(http.mock.calls[1]![0]).toContain('/api/botharness/diagnostic-logs?filter=error');
    expect(rpc).toHaveBeenCalledWith('updateRun', {});
    expect(check(result, 'plugin')).toMatchObject({ status: 'ok' });
    expect(check(result, 'last-update')).toMatchObject({
      status: 'warn',
      code: 'install-failed',
      version: '1.6.2',
      logPath: '/tmp/u.log',
    });
    expect(check(result, 'errors-24h')).toMatchObject({ status: 'ok', count: 0 });
  });

  it('reports a possible mismatch and evidence steps when the diagnostic route is missing', async () => {
    const home = homeWithErrors([]);
    const http = vi.fn(async (path: string) => {
      if (path !== HOST_COMPATIBILITY_PATH) throw new CliLiveError('not-found', 'HTTP 404');
      return {
        bytes: new TextEncoder().encode(
          JSON.stringify({ dshVersion: '0.2.4-alpha.1', tobsVersion: '1.8.0' }),
        ),
      };
    });
    const rpc = vi.fn();
    const result = await runDoctor(
      { home, host: 'http://127.0.0.1:1' },
      io() as never,
      (async () => ({ http, rpc })) as unknown as Connect,
      () => NOW,
    );
    expect(result).toMatchObject({
      ok: false,
      source: 'offline',
      versions: { dsh: '0.2.4-alpha.1', tobs: '1.8.0' },
      analysisPrompt: expect.stringContaining('DSH: 0.2.4-alpha.1'),
      next: expect.arrayContaining([
        expect.stringContaining('diagnostic-logs --kind error'),
        expect.stringContaining('diagnostic-logs-export --out'),
        expect.stringContaining('bug-report --title'),
        expect.stringContaining('jq -r .analysisPrompt'),
      ]),
    });
    expect(check(result, 'host')).toMatchObject({ status: 'ok' });
    expect(check(result, 'plugin')).toMatchObject({
      status: 'fail',
      code: 'unsupported-dsh-version',
      supportedDshRange: '>=0.2.0-0 <0.2.4-0',
      recommendedDshVersion: '0.2.2-rc.5',
      hint: expect.stringContaining('Possible causes'),
    });
    expect(http.mock.calls).toEqual([
      [HOST_COMPATIBILITY_PATH],
      [expect.stringContaining('/api/botharness/diagnostic-logs')],
    ]);
    expect(rpc.mock.calls).toEqual([['pluginManager/listBundles', {}]]);
  });

  it('says the plugin did not load when the Host answers not-found', async () => {
    const code = 'not-found';
    const home = homeWithErrors(['boot-failed']);
    const http = vi.fn(async () => {
      throw new CliLiveError(code, 'Not found');
    });
    const result = await runDoctor(
      { home, host: 'http://127.0.0.1:1' },
      io() as never,
      (async () => ({ http, rpc: vi.fn() })) as unknown as Connect,
      () => NOW,
    );
    expect(result).toMatchObject({ ok: false, source: 'offline', fallback: code });
    expect(check(result, 'host')).toMatchObject({ status: 'ok' });
    expect(check(result, 'plugin')).toMatchObject({
      status: 'fail',
      code: 'plugin-not-loaded',
      hint: expect.stringContaining('Possible causes'),
    });
    expect(result).toHaveProperty('analysisPrompt', expect.stringContaining('boot-failed'));
    expect(check(result, 'errors-24h')).toMatchObject({ count: 1 });
  });

  it('falls back to logs.db when the Host answers with something that is not a log list', async () => {
    const home = homeWithErrors(['boot-failed']);
    for (const body of ['<html>proxy error</html>', '{"ok":true}']) {
      const http = vi.fn(async () => ({ bytes: new TextEncoder().encode(body) }));
      const result = await runDoctor(
        { home, host: 'http://127.0.0.1:1' },
        io() as never,
        (async () => ({ http, rpc: vi.fn() })) as unknown as Connect,
        () => NOW,
      );
      expect(result).toMatchObject({ source: 'offline', fallback: 'host-protocol-error' });
      expect(check(result, 'errors-24h')).toMatchObject({ count: 1 });
    }
  });

  it('works offline without connecting and flags a missing DSH home', async () => {
    const connect = vi.fn() as unknown as Connect;
    const home = join(tmpdir(), 'doctor-missing-home-does-not-exist');
    const result = await runDoctor({ home, offline: true }, io() as never, connect, () => NOW);
    expect(connect).not.toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false, source: 'offline', fallback: 'offline-requested' });
    expect(check(result, 'dsh-home')).toMatchObject({ status: 'fail', code: 'not-found' });
    expect(check(result, 'log')).toMatchObject({ status: 'warn', code: 'not-found' });
    expect(check(result, 'errors-24h')).toMatchObject({ status: 'skip' });
  });
});

describe('doctor through the tobs entry point', () => {
  it('accepts --home for doctor and the offline log export', async () => {
    const { runBotCreateCli } = await import('../src/cli/bot-create-cli.js');
    const home = homeWithErrors(['boot-failed'], Date.now);
    const lines: string[] = [];
    const cli = {
      env: {} as Record<string, string>,
      stdout: (t: string) => lines.push(t),
      stderr: () => {},
    };
    expect(await runBotCreateCli(['doctor', '--home', home], cli)).toBe(0);
    expect(JSON.parse(lines.pop()!)).toMatchObject({
      source: 'offline',
      fallback: 'host-not-configured',
    });
    const out = join(home, 'logs.zip');
    expect(
      await runBotCreateCli(
        ['diagnostic-logs-export', '--offline', '--home', home, '--out', out],
        cli,
      ),
    ).toBe(0);
    expect(JSON.parse(lines.pop()!)).toMatchObject({ saved: true, source: 'offline', entries: 1 });
    expect(await runBotCreateCli(['diagnostic-logs', '--offline', '--home', home], cli)).toBe(0);
    expect(JSON.parse(lines.pop()!)).toMatchObject({
      source: 'offline',
      entries: [{ code: 'boot-failed' }],
    });
  });
});

describe('doctor against a real Host response', () => {
  async function fakeHost(status: number, body: string) {
    const { createServer } = await import('node:http');
    const server = createServer((req, res) => {
      const url = new URL(req.url!, 'http://localhost');
      if (req.method === 'GET' && url.searchParams.has('token')) {
        res.setHeader('set-cookie', 'authority=signed; HttpOnly');
        res.writeHead(302, { location: '/' }).end();
        return;
      }
      res.writeHead(status, { 'content-type': 'text/plain' }).end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no address');
    return { url: `http://127.0.0.1:${address.port}`, close: () => server.close() };
  }

  it.each([
    [404, 'not found', { id: 'plugin', status: 'fail', code: 'plugin-not-loaded' }],
    [503, 'busy', { id: 'host', status: 'fail', code: 'host-refused' }],
  ])('maps a plain-text %i from the log route', async (status, body, expected) => {
    const { runBotCreateCli } = await import('../src/cli/bot-create-cli.js');
    const home = homeWithErrors(['boot-failed'], Date.now);
    const host = await fakeHost(status, body);
    try {
      const lines: string[] = [];
      const code = await runBotCreateCli(['doctor', '--home', home], {
        env: { DEEPSEEKBOT_HOST: host.url, DEEPSEEKBOT_HOST_TOKEN: 'doctor-token' },
        stdout: (text: string) => lines.push(text),
        stderr: () => {},
      });
      expect(code).toBe(0);
      const result = JSON.parse(lines.join(''));
      expect(result).toMatchObject({ source: 'offline', fallback: 'host-refused' });
      expect(check(result, expected.id)).toMatchObject(expected);
      if (status !== 404) expect(check(result, 'plugin')).toBeUndefined();
    } finally {
      host.close();
    }
  });
});
