import { Context } from '@deepseek-ai/cordis';
import { once } from 'node:events';
import {
  createWriteStream,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Console } from 'node:console';
import { afterEach, describe, expect, it } from 'vitest';

import { mountDiagnosticLog } from '../src/diagnostics/diagnostic-log.js';
import {
  guardHostOutput,
  KEEP_OUTPUT_CREDENTIALS_ENV,
  LAUNCH_URL_FILENAME,
  mountHostOutputRedaction,
  type HostOutputStream,
} from '../src/diagnostics/host-output.js';
import { createDiagnosticRedactor } from '../src/diagnostics/redaction.js';
import { redactUrlCredentials } from '../src/logs/url-credentials.js';
import { hostLoginUrl } from '../src/runtime/host-login-url.js';
import { openLogDatabase } from '../src/logs/log-db.js';

const TOKEN = 'synthetic6251LaunchTokenNotReal_AAAA';
const LAUNCH_LINE = `dsh web: http://127.0.0.1:31971/?token=${TOKEN} (LAN: http://192.168.1.20:31971/?token=${TOKEN})`;
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function temporary(): string {
  const dir = mkdtempSync(join(tmpdir(), 'url-credential-'));
  dirs.push(dir);
  return dir;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

function bytesUnder(dir: string): string {
  return filesUnder(dir)
    .map((path) => readFileSync(path).toString('latin1'))
    .join('\n');
}

const environment = () => ({
  version: 'test',
  platform: process.platform,
  arch: process.arch,
  node: process.version,
});

describe('URL credential redactor', () => {
  it.each([
    ['query', `http://h:1/?token=${TOKEN}`, 'http://h:1/?token=[redacted]'],
    ['fragment', `http://h:1/#token=${TOKEN}`, 'http://h:1/#token=[redacted]'],
    [
      'later parameter',
      `https://h/cb?state=ok&code=${TOKEN}&x=1`,
      'https://h/cb?state=ok&code=[redacted]&x=1',
    ],
    ['api key', `https://h/v1?api_key=${TOKEN}`, 'https://h/v1?api_key=[redacted]'],
    ['secret', `https://h/v1?client_secret=${TOKEN}`, 'https://h/v1?client_secret=[redacted]'],
    ['password', `https://h/v1?password=${TOKEN}`, 'https://h/v1?password=[redacted]'],
    [
      'signed URL',
      `https://h/o?X-Amz-Signature=${TOKEN}`,
      'https://h/o?X-Amz-Signature=[redacted]',
    ],
    ['userinfo', `https://bot:${TOKEN}@h/x`, 'https://bot:[redacted]@h/x'],
  ])('redacts a %s credential and keeps the route', (_name, input, expected) => {
    expect(redactUrlCredentials(input)).toBe(expected);
  });

  it('keeps ordinary parameters, ports and JSON validity', () => {
    expect(redactUrlCredentials('http://h:8080/a?page=2&sort=asc#top')).toBe(
      'http://h:8080/a?page=2&sort=asc#top',
    );
    const json = JSON.stringify({ url: `http://h/?token=${TOKEN}"x` });
    expect(JSON.parse(redactUrlCredentials(json))).toEqual({ url: 'http://h/?token=[redacted]"x' });
  });

  it('is the rule the diagnostic redactor applies, including fragments', () => {
    const redactor = createDiagnosticRedactor({ homes: [] });
    expect(redactor.text(`${LAUNCH_LINE} http://h/#token=${TOKEN}`)).not.toContain(TOKEN);
    expect(redactor.report()['url-secret']).toBe(3);
  });
});

describe('Host logger to logs.db', () => {
  it('never writes a launch token to disk', async () => {
    const dshHome = temporary();
    const ctx = new Context();
    let host: { child: Context; events: ReturnType<typeof mountDiagnosticLog> } | undefined;
    const fiber = ctx.plugin((child) => {
      host = { child, events: mountDiagnosticLog(child, { dshHome, homes: [], environment }) };
    });
    await fiber;
    host!.child.logger.warn(LAUNCH_LINE);
    host!.child.logger.error(`request to http://127.0.0.1:31971/#token=${TOKEN} failed`);
    host!.events.record('dsh-web', 'announced', { url: LAUNCH_LINE }, { level: 'warn' });
    await fiber.dispose();

    expect(bytesUnder(dshHome)).not.toContain(TOKEN);
    const database = openLogDatabase({ dir: join(dshHome, 'botharness') });
    try {
      const rows = database.range(0, Number.MAX_SAFE_INTEGER);
      expect(rows.map((row) => `${row.detail} ${row.payload ?? ''}`).join('\n')).toContain(
        'http://127.0.0.1:31971/?token=[redacted]',
      );
      expect(rows).toHaveLength(3);
    } finally {
      database.close();
    }
  });
});

describe('Host output', () => {
  async function capture(stream: ReturnType<typeof createWriteStream>, write: () => void) {
    write();
    stream.end();
    await once(stream, 'finish');
  }

  it('redacts the dsh web line on redirected output and restores the stream', async () => {
    const dir = temporary();
    const file = join(dir, 'host.log');
    const stream = createWriteStream(file);
    const original = stream.write;
    const restore = guardHostOutput(stream as unknown as HostOutputStream);
    await capture(stream, () => {
      new Console(stream).log(LAUNCH_LINE);
      stream.write(Buffer.from(`retry http://h/#token=${TOKEN}\n`));
    });
    restore();

    const log = readFileSync(file, 'utf8');
    expect(log).not.toContain(TOKEN);
    expect(log).toContain(
      'dsh web: http://127.0.0.1:31971/?token=[redacted] (LAN: http://192.168.1.20:31971/?token=[redacted])',
    );
    expect(stream.write).toBe(original);
  });

  it('leaves a terminal clickable and honours the dev launcher opt-out', () => {
    const seen: unknown[] = [];
    const terminal: HostOutputStream = {
      isTTY: true,
      write: (chunk) => seen.push(chunk) > 0,
    };
    guardHostOutput(terminal)();
    terminal.write(LAUNCH_LINE);

    const piped: HostOutputStream = { write: (chunk) => seen.push(chunk) > 0 };
    const ctx = new Context();
    mountHostOutputRedaction(ctx, {
      dshHome: temporary(),
      loginUrl: () => undefined,
      env: { [KEEP_OUTPUT_CREDENTIALS_ENV]: '1' },
      streams: [piped],
    });
    piped.write(LAUNCH_LINE);
    expect(seen).toEqual([LAUNCH_LINE, LAUNCH_LINE]);
  });

  it('keeps the login URL in a private file instead of the log', async () => {
    const dshHome = temporary();
    const seen: unknown[] = [];
    const piped: HostOutputStream = { write: (chunk) => seen.push(chunk) > 0 };
    const ctx = new Context();
    ctx.provide('connection', {
      authenticatedUrl: (base: string) => `${base}?token=${TOKEN}`,
    });
    ctx.provide('webServer', { getOrigin: () => 'http://127.0.0.1:31971' });
    const fiber = ctx.plugin((child) => {
      mountHostOutputRedaction(child, {
        dshHome,
        loginUrl: (webCtx) => hostLoginUrl(webCtx, `${webCtx.webServer.getOrigin()}/`),
        env: {},
        streams: [piped],
      });
    });
    await fiber;
    const path = join(dshHome, 'botharness', LAUNCH_URL_FILENAME);
    expect(readFileSync(path, 'utf8')).toBe(`http://127.0.0.1:31971/?token=${TOKEN}\n`);
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600);

    piped.write(LAUNCH_LINE);
    expect(seen.join('')).not.toContain(TOKEN);
    await fiber.dispose();
    expect(filesUnder(dshHome)).toEqual([]);
  });
});
