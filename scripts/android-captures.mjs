import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, prepare, volatileRects } from './android-capture-compare.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const usage =
  'Use --serial <serial> --owner <task> --batch <batch> [--agent-device <command>] [--name <instance>] [--only <screen>] [--update]';
const [serial, owner, batch] = ['--serial', '--owner', '--batch'].map((name) => option(name));
if (!serial || !owner || !batch) throw new Error(usage);
const name = option('--name', 'android-captures');
const only = option('--only');
const update = args.includes('--update');
const tool = option('--agent-device');
const baselines = join(root, 'apps/mobile/captures/android');
const out = join(root, '.humanlayer/android-captures');
mkdirSync(baselines, { recursive: true });
mkdirSync(out, { recursive: true });

const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
  cwd: root,
  shell: false,
  windowsHide: true,
  encoding: 'utf8',
}).trim();
const lease = JSON.parse(
  readFileSync(join(dirname(common), '.humanlayer/device-qa/windows/active.json'), 'utf8'),
);
if (
  lease.serial !== serial ||
  lease.owner !== owner ||
  lease.batch !== batch ||
  resolve(lease.worktree) !== root
)
  throw new Error('ANDROID_QA_LEASE_MISMATCH');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
function device(...command) {
  const argv = tool
    ? [tool, ...command]
    : ['npx', 'agent-device', ...command, '--platform', 'android', '--serial', serial];
  return execFileSync('cmd.exe', ['/d', '/c', ...argv.map(String)], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: 90_000,
    maxBuffer: 64 * 1024 * 1024,
  });
}
function nodes() {
  const found = [];
  const walk = (value) => {
    if (value === null || typeof value !== 'object') return;
    if (value.rect !== undefined) found.push(value);
    for (const child of Object.values(value)) walk(child);
  };
  walk(JSON.parse(device('snapshot', '-i', '--json')));
  if (!found.some(({ label }) => label?.startsWith('!,'))) return found;
  device('react-native', 'dismiss-overlay');
  return nodes();
}
async function until(read, what, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await sleep(700);
  }
  throw new Error(`Timed out: ${what}`);
}
const labelled = (label) =>
  nodes().find((node) => node.label === label || node.label?.startsWith(`${label},`));
async function tap(label) {
  const { rect } = await until(() => labelled(label), label);
  device('press', Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2));
  await sleep(1500);
}
async function hold(label) {
  const { rect } = await until(() => labelled(label), label);
  device(
    'longpress',
    Math.round(rect.x + rect.width / 2),
    Math.round(rect.y + rect.height / 2),
    900,
  );
  await sleep(1500);
}
const back = async () => {
  device('back', '--system');
  await sleep(1500);
};

function instance() {
  const file = join(root, '.humanlayer/verify', name, 'instance.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
}
if (instance() === undefined)
  execFileSync(
    process.execPath,
    ['scripts/verify-app.mjs', 'launch', '--name', name, '--no-ax-model', '--no-deepseek-secret'],
    { cwd: root, shell: false, windowsHide: true, stdio: 'inherit' },
  );
const host = instance();
const origin = new URL(host.url).origin;
if (new URL(origin).hostname !== '127.0.0.1') throw new Error('ISOLATED_LOOPBACK_HOST_REQUIRED');
const login = await fetch(host.url, { redirect: 'manual' });
const cookie = login.headers
  .getSetCookie()
  .map((entry) => entry.split(';')[0])
  .join('; ');
async function http(path, body) {
  const response = await fetch(origin + path, {
    headers: { cookie, 'content-type': 'application/json', origin },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`HOST_HTTP_${response.status} ${path}`);
  return response.json();
}
function rpc(method, payload = {}) {
  const text = execFileSync(
    process.execPath,
    [
      'scripts/verify-app.mjs',
      'rpc',
      `botharness/${method}`,
      JSON.stringify(payload),
      '--name',
      name,
    ],
    { cwd: root, shell: false, windowsHide: true, encoding: 'utf8' },
  );
  return JSON.parse(text.slice(text.indexOf('{')));
}
async function seed() {
  if (rpc('list').bots.some((bot) => bot.displayName === 'Ada')) return;
  const bots = ['Ada', 'Grace', 'Linus'].map(
    (displayName) => rpc('create', { displayName, roles: ['research'] }).bot,
  );
  const dms = bots.map(({ slug }) => rpc('channelDm', { slug }).channel.id);
  rpc('channelCreate', { name: 'Release room', members: bots.map(({ slug }) => slug) });
  for (const section of ['Work', 'Home']) rpc('sectionCreate', { name: section });
  rpc('channelSend', { channelId: dms[0], body: 'Can you check the release notes?' });
  await sleep(10_000);
}
async function pair() {
  const { devices } = await http('/api/botharness/devices');
  if (devices.some((entry) => entry.revokedAt == null)) return;
  const { link } = await http('/api/botharness/devices/offer', { origin });
  const payload = JSON.parse(
    Buffer.from(new URL(link).searchParams.get('p'), 'base64url').toString('utf8'),
  );
  payload.routes = [origin];
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  device('open', `deepseekbot-dev://pair?p=${encoded}`);
  const shown = async (title) =>
    (
      await until(
        () => nodes().find((node) => node.label?.startsWith(`${title} fingerprint: `)),
        `${title} fingerprint`,
      )
    ).label
      .split(': ')[1]
      .replaceAll(' ', '');
  const own = createHash('sha256')
    .update(Buffer.from(payload.encryption.publicKey, 'hex'))
    .digest('hex');
  if ((await shown('Computer')) !== own) throw new Error('COMPUTER_FINGERPRINT_MISMATCH');
  await tap('Fingerprints match');
  const phone = await shown('Phone');
  const request = await until(
    async () =>
      ((await http('/api/botharness/devices/requests')).pendingKeys ?? []).find(
        (entry) =>
          entry.approved === false &&
          createHash('sha256').update(Buffer.from(entry.publicKey, 'hex')).digest('hex') === phone,
      ),
    'phone key',
  );
  await http('/api/botharness/devices/approve-key', {
    receipt: request.receipt,
    publicKey: request.publicKey,
    confirm: true,
  });
  await until(() => labelled('Theme color') ?? labelled('Blue'), 'Customize computer');
  const field = nodes().find((node) => node.type?.includes('EditText'));
  device('press', Math.round(field.rect.x + field.rect.width / 2), Math.round(field.rect.y + 40));
  device('type', 'Captures');
  await tap('Blue');
  await tap('Save');
}

const APP = 'ai.botharness.deepseekbot.dev';
async function home() {
  for (let step = 0; step < 8; step += 1) {
    const shown = nodes();
    const has = (label) => shown.some((node) => node.label === label);
    if (has('Close')) await tap('Close');
    else if (has('Search') && has('Captures') && has('Create or join')) return;
    else if (has('Chats')) await tap('Chats');
    else if (shown.some((node) => node.bundleId === APP)) await back();
    else {
      device('open', APP);
      await sleep(4000);
    }
  }
  throw new Error('Chats not reached');
}
async function menu() {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await home();
    await hold('Grace');
    if (labelled('Move to section')) return;
  }
  throw new Error('The chat menu did not open');
}
const screens = {
  chats: async () => {},
  dm: () => tap('Ada'),
  group: () => tap('Release room'),
  settings: () => tap('Settings'),
  menu,
  sheet: async () => {
    await menu();
    await tap('Move to section');
    await tap('New section');
    await until(() => labelled('Unsectioned'), 'section sheet');
  },
};
async function still(path) {
  let last = '';
  for (let attempt = 0; attempt < 10; attempt += 1) {
    device('screenshot', path);
    const buffer = readFileSync(path);
    const digest = createHash('sha256').update(buffer).digest('hex');
    if (digest === last) return buffer;
    last = digest;
    await sleep(1500);
  }
  return readFileSync(path);
}

device('open', APP);
await sleep(4000);
await seed();
await pair();
await home();
await tap('Ada');
const report = [];
for (const scheme of ['light', 'dark']) {
  device('settings', 'appearance', scheme);
  await sleep(2500);
  for (const [screen, open] of Object.entries(screens)) {
    if (only !== undefined && only !== screen) continue;
    await home();
    const behind = screen === 'menu' ? nodes() : [];
    await open();
    await sleep(1500);
    const id = `${screen}-${scheme}`;
    const raw = join(out, `${id}-raw.png`);
    const buffer = await still(raw);
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    const bars = [
      { x: 0, y: 0, width, height: 110 },
      { x: 0, y: height - 60, width, height: 60 },
    ];
    const current = prepare(buffer, [
      ...bars,
      ...volatileRects([...behind, ...nodes()], width, hostname()),
    ]);
    writeFileSync(join(out, `${id}.png`), current);
    const file = join(baselines, `${id}.png`);
    const result = compare(existsSync(file) ? readFileSync(file) : undefined, current);
    if (result.diff) writeFileSync(join(out, `${id}-diff.png`), result.diff);
    if (update) writeFileSync(file, current);
    report.push({ id, status: result.status, ratio: result.ratio, reason: result.reason });
    if (screen !== 'sheet') await back();
  }
}
await home();
device('settings', 'appearance', 'light');
for (const { id, status, ratio, reason } of report)
  console.log(
    `${status.padEnd(8)}${id}${ratio === undefined ? '' : ` ${(ratio * 100).toFixed(2)}%`}${reason ? ` (${reason})` : ''}`,
  );
console.log(update ? `Baselines written to ${baselines}` : `Captures and differences in ${out}`);
if (!update && report.some(({ status }) => status !== 'same')) process.exitCode = 1;
