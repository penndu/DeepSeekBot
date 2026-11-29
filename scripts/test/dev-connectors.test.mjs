import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

const roots = [];
const composioKey = 'ak_test-connector-project';
const googleId = 'test-connector.apps.googleusercontent.com';
const googleSecret = 'test-google-client-secret';

function fixture() {
  const home = mkdtempSync(join(tmpdir(), 'botharness-ax-connectors-'));
  roots.push(home);
  const path = join(home, '.config', 'botharness', 'ax-connectors.json');
  function run(args, credentials = {}) {
    return spawnSync(process.execPath, ['scripts/dev-connectors.mjs', ...args], {
      encoding: 'utf8',
      env: { HOME: home, USERPROFILE: home, ...credentials },
      shell: false,
      windowsHide: true,
    });
  }
  return { home, path, run };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('saves both credentials privately and reports their presence without values', () => {
  const { path, run } = fixture();
  const saved = run(['setup', '--from-env'], {
    COMPOSIO_API_KEY: composioKey,
    GOOGLE_OAUTH_CLIENT_ID: googleId,
    GOOGLE_OAUTH_CLIENT_SECRET: googleSecret,
  });
  const checked = run(['check']);
  expect([saved.status, checked.status]).toEqual([0, 0]);
  expect(checked.stdout).toMatch(/Composio: configured\b.*Google Workspace: configured/su);
  for (const value of [composioKey, googleId, googleSecret]) {
    expect(saved.stdout + saved.stderr + checked.stdout + checked.stderr).not.toContain(value);
    expect(readFileSync(path, 'utf8')).toContain(value);
  }
  if (process.platform !== 'win32') {
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(statSync(dirname(path)).mode & 0o777).toBe(0o700);
    chmodSync(path, 0o644);
    const exposed = run(['check']);
    expect(exposed.status).toBe(1);
    expect(exposed.stderr).toContain('group or others');
    expect(exposed.stdout + exposed.stderr).not.toContain(composioKey);
  }
});

it('requires explicit replacement and preserves credentials for the other provider', () => {
  const { path, run } = fixture();
  expect(run(['setup', '--composio', '--from-env'], { COMPOSIO_API_KEY: composioKey }).status).toBe(
    0,
  );
  const before = readFileSync(path, 'utf8');
  const google = {
    GOOGLE_OAUTH_CLIENT_ID: googleId,
    GOOGLE_OAUTH_CLIENT_SECRET: googleSecret,
  };
  const refused = run(['setup', '--google', '--from-env'], google);
  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain('--replace');
  expect(refused.stdout + refused.stderr).not.toContain(googleSecret);
  expect(readFileSync(path, 'utf8')).toBe(before);
  const replaced = run(['setup', '--google', '--from-env', '--replace'], google);
  expect(replaced.status).toBe(0);
  expect(replaced.stdout).toMatch(/Composio: configured\b.*Google Workspace: configured/su);
  expect(readFileSync(path, 'utf8')).toContain(composioKey);
  expect(readFileSync(path, 'utf8')).toContain(googleSecret);
  if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600);
});

it('requires a complete Google credential and removes saved credentials on request', () => {
  const { run } = fixture();
  const incomplete = run(['setup', '--google', '--from-env'], {
    GOOGLE_OAUTH_CLIENT_ID: googleId,
  });
  expect(incomplete.status).toBe(1);
  expect(incomplete.stdout + incomplete.stderr).not.toContain(googleId);
  expect(run(['setup', '--composio', '--from-env'], { COMPOSIO_API_KEY: composioKey }).status).toBe(
    0,
  );
  for (let index = 0; index < 2; index++) {
    const removed = run(['remove']);
    expect(removed.status).toBe(0);
    expect(removed.stdout).toMatch(/Composio: missing\b.*Google Workspace: missing/su);
  }
});

it('imports a private Google Web client download without printing its contents', () => {
  const { home, path, run } = fixture();
  const downloaded = join(home, 'google-client.json');
  writeFileSync(
    downloaded,
    JSON.stringify({
      web: {
        client_id: googleId,
        client_secret: googleSecret,
        project_id: 'fixture-project',
        redirect_uris: ['http://127.0.0.1:4310/botharness/connectors/oauth/callback'],
      },
    }),
    { mode: 0o600 },
  );
  if (process.platform !== 'win32') {
    chmodSync(downloaded, 0o644);
    const exposed = run(['setup', '--google-json', downloaded]);
    expect(exposed.status).toBe(1);
    expect(exposed.stderr).toContain('group or others');
    chmodSync(downloaded, 0o600);
  }
  const saved = run(['setup', '--google-json', downloaded]);
  expect(saved.status).toBe(0);
  expect(saved.stdout).toMatch(/Composio: missing\b.*Google Workspace: configured/su);
  expect(saved.stdout + saved.stderr).not.toContain(googleSecret);
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
    googleClientId: googleId,
    googleClientSecret: googleSecret,
  });
});

it('gives the product CLI each secret only on stdin and suppresses CLI output even on failure', () => {
  const { home, run } = fixture();
  const cli = join(home, 'fake-cli.mjs');
  const driver = join(home, 'driver.mjs');
  const credentials = {
    COMPOSIO_API_KEY: composioKey,
    GOOGLE_OAUTH_CLIENT_ID: googleId,
    GOOGLE_OAUTH_CLIENT_SECRET: googleSecret,
  };
  expect(run(['setup', '--from-env'], credentials).status).toBe(0);
  writeFileSync(
    cli,
    `import { readFileSync, writeFileSync } from 'node:fs';
const { env, argv } = process;
const secret = readFileSync(0, 'utf8');
const [command, action, provider, ...flags] = argv.slice(2);
const record = { command, action, flags, secret, host: env.DEEPSEEKBOT_HOST,
  leaked: Object.values(env).includes(secret) || argv.includes(secret) };
writeFileSync(new URL(provider + '.json', import.meta.url), JSON.stringify(record));
console.log(secret);
console.error(secret);
if (env.FAIL_PROVIDER === provider) process.exitCode = 1;`,
  );
  writeFileSync(
    driver,
    `import { configureAxConnectors, resolveAxConnectors } from ${JSON.stringify(new URL('../dev-connectors.mjs', import.meta.url).href)};
try {
  console.log(configureAxConnectors(resolveAxConnectors(), {
    cli: process.argv[2], url: 'http://127.0.0.1:4312/?token=fake-host-token'
  }).join(','));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}`,
  );
  function configure(failProvider) {
    return spawnSync(process.execPath, [driver, cli], {
      encoding: 'utf8',
      env: { HOME: home, USERPROFILE: home, ...credentials, FAIL_PROVIDER: failProvider },
      shell: false,
      windowsHide: true,
    });
  }
  const success = configure('');
  expect(success.status).toBe(0);
  expect(success.stdout.trim()).toBe('composio,google');
  const failure = configure('google');
  expect(failure.status).toBe(1);
  expect(failure.stderr).toContain('Google Workspace');
  for (const secret of [composioKey, googleSecret])
    expect(success.stdout + success.stderr + failure.stdout + failure.stderr).not.toContain(secret);
  for (const [provider, flags, secret] of [
    ['composio', ['--key-stdin'], composioKey],
    ['google', ['--client-id', googleId, '--client-secret-stdin'], googleSecret],
  ]) {
    const record = JSON.parse(readFileSync(join(home, `${provider}.json`), 'utf8'));
    expect(record).toEqual({
      command: 'connector',
      action: 'add',
      flags: [...flags, '--timeout', '30'],
      host: 'http://127.0.0.1:4312',
      secret,
      leaked: false,
    });
  }
});
