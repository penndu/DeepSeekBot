import { spawnSync } from 'node:child_process';
import {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const configPath = join(homedir(), '.config', 'botharness', 'ax-connectors.json');
const usage =
  'Usage: dev-connectors.mjs check | remove | setup [--composio] [--google] [--google-json <path>] [--from-env] [--replace]';
const alreadyConfigured = 'AX connectors already exist. Rerun setup with --replace to update them.';

class ConnectorSetupError extends Error {}

function privatePath(path, directory = false) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return false;
  if (directory ? !stat.isDirectory() : !stat.isFile())
    throw new ConnectorSetupError('AX connector storage must be a regular private file/directory.');
  if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0)
    throw new ConnectorSetupError(
      'AX connector storage must not be accessible by group or others.',
    );
  return true;
}

function validCredential(value) {
  return typeof value === 'string' && /^[\x21-\x7e]+$/u.test(value);
}

function checkedCredentials({ composioKey, googleClientId, googleClientSecret } = {}) {
  if (composioKey !== undefined && !validCredential(composioKey))
    throw new ConnectorSetupError('Enter a Composio project API key without spaces.');
  if (
    (googleClientId !== undefined || googleClientSecret !== undefined) &&
    (!validCredential(googleClientId) || !validCredential(googleClientSecret))
  )
    throw new ConnectorSetupError('Google Workspace requires both the OAuth client ID and secret.');
  if (composioKey === undefined && googleClientId === undefined)
    throw new ConnectorSetupError('Provide at least one connector credential.');
  return { composioKey, googleClientId, googleClientSecret };
}

function readGoogleClient(path) {
  if (!privatePath(path)) throw new ConnectorSetupError('Google OAuth client file is missing.');
  let web;
  try {
    web = JSON.parse(readFileSync(path, 'utf8'))?.web;
  } catch {
    throw new ConnectorSetupError('Google OAuth client file could not be read as JSON.');
  }
  if (!validCredential(web?.client_id) || !validCredential(web?.client_secret))
    throw new ConnectorSetupError(
      'Google OAuth client file must contain a Web application client.',
    );
  return { googleClientId: web.client_id, googleClientSecret: web.client_secret };
}

function hasConfig() {
  return privatePath(dirname(configPath), true) && privatePath(configPath);
}

export function resolveAxConnectors() {
  if (!hasConfig()) return undefined;
  let stored;
  try {
    stored = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch {
    throw new ConnectorSetupError('AX connector storage could not be read as JSON.');
  }
  return checkedCredentials(stored ?? {});
}

export function withoutAxConnectorEnvironment(environment) {
  const safe = { ...environment };
  delete safe.COMPOSIO_API_KEY;
  delete safe.GOOGLE_OAUTH_CLIENT_ID;
  delete safe.GOOGLE_OAUTH_CLIENT_SECRET;
  return safe;
}

export function configureAxConnectors(credentials, { cli, url }) {
  const target = new URL(url);
  const env = {
    ...withoutAxConnectorEnvironment(process.env),
    DEEPSEEKBOT_HOST: target.origin,
    DEEPSEEKBOT_HOST_TOKEN: target.searchParams.get('token'),
  };
  const configured = [];
  function add(provider, label, flags, secret) {
    const result = spawnSync(
      process.execPath,
      [cli, 'connector', 'add', provider, ...flags, '--timeout', '30'],
      {
        env,
        input: secret,
        stdio: ['pipe', 'ignore', 'ignore'],
        timeout: 40_000,
        shell: false,
        windowsHide: true,
      },
    );
    if (result.status !== 0 || result.error)
      throw new ConnectorSetupError(`Could not configure ${label} through the DeepSeekBot CLI.`);
    configured.push(provider);
  }
  if (credentials.composioKey)
    add('composio', 'Composio', ['--key-stdin'], credentials.composioKey);
  if (credentials.googleClientId)
    add(
      'google',
      'Google Workspace',
      ['--client-id', credentials.googleClientId, '--client-secret-stdin'],
      credentials.googleClientSecret,
    );
  return configured;
}

function save(credentials, replace) {
  const directory = dirname(configPath);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const existing = replace ? resolveAxConnectors() : undefined;
  privatePath(directory, true);
  const staging = mkdtempSync(join(directory, '.ax-connectors-'));
  const temporary = join(staging, 'credentials');
  try {
    writeFileSync(temporary, `${JSON.stringify({ ...existing, ...credentials })}\n`, {
      mode: 0o600,
    });
    if (existing) renameSync(temporary, configPath);
    else linkSync(temporary, configPath);
  } catch (error) {
    if (error.code === 'EEXIST') throw new ConnectorSetupError(alreadyConfigured);
    throw error;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

async function prompt(label, hidden = false) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY || !stdout.isTTY)
    throw new ConnectorSetupError('Use an interactive terminal or setup --from-env.');
  const output = hidden
    ? new Writable({
        write(_chunk, _encoding, callback) {
          callback();
        },
      })
    : stdout;
  const input = createInterface({ input: stdin, output, terminal: true });
  const closed = new AbortController();
  input.once('close', () => closed.abort());
  if (hidden) stdout.write(label);
  try {
    return await input.question(hidden ? '' : label, { signal: closed.signal });
  } finally {
    input.close();
    if (hidden) stdout.write('\n');
  }
}

async function setup({
  composio,
  google,
  'google-json': googleJson,
  'from-env': fromEnv,
  replace,
}) {
  if (hasConfig() && !replace) throw new ConnectorSetupError(alreadyConfigured);
  const credentials = googleJson === undefined ? {} : readGoogleClient(googleJson);
  if (composio || (!google && googleJson === undefined)) {
    const key = fromEnv
      ? process.env.COMPOSIO_API_KEY
      : await prompt('Composio project API key (hidden, Enter to skip): ', true);
    if (key?.trim()) credentials.composioKey = key.trim();
  }
  if (googleJson === undefined && (google || !composio)) {
    const id = fromEnv
      ? process.env.GOOGLE_OAUTH_CLIENT_ID
      : await prompt('Google OAuth client ID (Enter to skip): ');
    const secret = fromEnv
      ? process.env.GOOGLE_OAUTH_CLIENT_SECRET
      : id?.trim() && (await prompt('Google OAuth client secret (hidden): ', true));
    if (id?.trim() || secret?.trim()) {
      credentials.googleClientId = id?.trim();
      credentials.googleClientSecret = secret?.trim();
    }
  }
  checkedCredentials(credentials);
  save(credentials, replace);
}

function setupOptions(args) {
  try {
    return parseArgs({
      args,
      options: {
        composio: { type: 'boolean' },
        google: { type: 'boolean' },
        'google-json': { type: 'string' },
        'from-env': { type: 'boolean' },
        replace: { type: 'boolean' },
      },
    }).values;
  } catch {
    throw new ConnectorSetupError(usage);
  }
}

async function main() {
  const [mode = 'check', ...flags] = process.argv.slice(2);
  if (mode === 'setup') {
    await setup(setupOptions(flags));
  } else if (mode === 'remove' && flags.length === 0) {
    if (hasConfig()) unlinkSync(configPath);
  } else if (mode !== 'check' || flags.length) {
    throw new ConnectorSetupError(usage);
  }
  const credentials = resolveAxConnectors();
  console.log(`Composio: ${credentials?.composioKey ? 'configured' : 'missing'}`);
  console.log(`Google Workspace: ${credentials?.googleClientId ? 'configured' : 'missing'}`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  main().catch((error) => {
    console.error(
      error instanceof ConnectorSetupError
        ? error.message
        : 'AX connector storage operation failed.',
    );
    process.exitCode = 1;
  });
