import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createIndex, planJobs } from '../ci-plan.mjs';
import { webhookAlert } from '../gate/alert.mjs';
import { describeMain } from '../gate/cli.mjs';
import { pendingBuilds } from '../gate/dependency-builds.mjs';
import { containerArgs } from '../gate/jobs.mjs';
import { openLedger } from '../gate/ledger.mjs';
import { createPostMerge, foldPostMerge, POST_MERGE_JOBS, readPlan } from '../gate/post-merge.mjs';
import { testCommands } from '../gate/post-merge-plan.mjs';
import { foldEntries, unfinishedRuns } from '../gate/queue.mjs';
import { createGateServer } from '../gate/server.mjs';

vi.setConfig({ testTimeout: 120_000 });

const homes = [];
const ledgers = [];
afterEach(() => {
  for (const ledger of ledgers.splice(0)) ledger.close();
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();
}

const PLAN = `
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('.humanlayer', { recursive: true });
const reason = process.argv[3] ? 'since ' + process.argv[3] : 'everything';
writeFileSync('.humanlayer/gate-plan.json', JSON.stringify({ tests: 'full', reason, jobs: ['tests', 'ui-visual'] }));
`;
const TESTS = `
import { existsSync } from 'node:fs';
if (existsSync('infra.txt')) process.exit(137);
if (existsSync('broken.txt')) { console.error('expected 1 to be 2'); process.exit(1); }
`;

function setup({ alert = async () => {}, jobs } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'post-merge-'));
  homes.push(home);
  const origin = join(home, 'origin.git');
  const dev = join(home, 'dev');
  const repo = join(home, 'repo');
  git(home, 'init', '-q', '--bare', '-b', 'main', origin);
  git(home, 'clone', '-q', origin, dev);
  const land = (files) => {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dev, path)), { recursive: true });
      if (text === null) rmSync(join(dev, path));
      else writeFileSync(join(dev, path), text);
    }
    git(dev, 'add', '-A');
    git(dev, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.invalid', 'commit', '-qm', 'x');
    git(dev, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
    return git(dev, 'rev-parse', 'HEAD');
  };
  const first = land({
    '.gitignore': '.humanlayer\n',
    'scripts/gate/post-merge-plan.mjs': PLAN,
    'tests.mjs': TESTS,
  });
  git(home, 'clone', '-q', origin, repo);
  const ledger = openLedger(join(home, 'ledger.db'));
  ledgers.push(ledger);
  const alerts = [];
  let tick = Date.parse('2026-12-01T00:00:00Z');
  const create = (options = {}) =>
    createPostMerge({
      ledger,
      repo,
      runner: 'host',
      workDir: join(home, 'work'),
      logDir: join(home, 'logs'),
      setupJobs: [],
      jobs: jobs ?? [{ name: 'tests', argv: ['node', 'tests.mjs'], timeoutMs: 60_000 }],
      enabled: ['tests'],
      alert: async (text) => {
        await alert(text);
        alerts.push(text);
      },
      now: () => new Date(tick),
      ...options,
    });
  const wait = (ms) => {
    tick += ms;
  };
  return { home, land, first, ledger, alerts, create, wait, postMerge: create() };
}

it('records every selected job with the main SHA it tested', async () => {
  const { first, ledger, postMerge } = setup();
  expect(await postMerge.runNext()).toMatchObject({ verdict: 'pass', head: first, base: null });
  const jobs = ledger.events().filter((event) => event.kind === 'job-finished');
  expect(jobs).toMatchObject([
    { name: 'plan', head: first, exit: 0 },
    { name: 'tests', head: first, exit: 0 },
    { name: 'ui-visual', head: first, skipped: 'not-enabled' },
  ]);
  expect(await postMerge.runNext()).toBeUndefined();
  expect(postMerge.status()).toMatchObject({ lastVerified: first, failing: [] });
});

it('verifies commits that land during a run together in the next run', async () => {
  const { home, land, first, ledger, postMerge } = setup({
    jobs: [
      { name: 'tests', argv: ['node', '-e', 'setTimeout(() => {}, 1500)'], timeoutMs: 60_000 },
    ],
  });
  const running = postMerge.runNext();
  await vi.waitFor(
    () => expect(ledger.events().map(({ kind }) => kind)).toContain('post-merge-planned'),
    {
      timeout: 30_000,
    },
  );
  land({ 'a.txt': 'a' });
  const tip = land({ 'b.txt': 'b' });
  expect(await postMerge.runNext()).toBeUndefined();
  expect(await running).toMatchObject({ head: first });
  expect(await postMerge.runNext()).toMatchObject({
    head: tip,
    base: first,
    plan: { reason: `since ${first}` },
  });
  const started = ledger.events().filter((event) => event.kind === 'post-merge-started');
  expect(started).toHaveLength(2);
  expect(readdirSync(join(home, 'work'))).toEqual([]);
});

it('alerts once for a broken test and keeps the last verified commit', async () => {
  const { land, first, alerts, postMerge, create } = setup();
  await postMerge.runNext();
  const broken = land({ 'broken.txt': 'x' });
  expect(await postMerge.runNext()).toMatchObject({ verdict: 'fail', failing: ['tests'] });
  const next = land({ 'other.txt': 'x' });
  expect(await create().runNext()).toMatchObject({ verdict: 'fail', head: next, base: first });
  expect(alerts).toHaveLength(1);
  expect(alerts[0]).toContain(broken.slice(0, 12));
  expect(alerts[0]).toContain('tests');
  expect(postMerge.status()).toMatchObject({
    lastVerified: first,
    lastChecked: next,
    failing: ['tests'],
  });
  expect(describeMain(postMerge.status())).toMatch(/Failing: tests[\s\S]*expected 1 to be 2/);
  const fixed = land({ 'broken.txt': null });
  expect(await postMerge.runNext()).toMatchObject({ verdict: 'pass', head: fixed });
  land({ 'broken.txt': 'again' });
  await postMerge.runNext();
  expect(alerts).toHaveLength(2);
});

it('retries a failed alert without verifying the same commit again', async () => {
  let down = true;
  const errors = [];
  const { land, ledger, alerts, create } = setup({
    alert: async () => {
      if (down) throw new Error('webhook down');
    },
  });
  const postMerge = create({ onError: (error) => errors.push(error.message) });
  land({ 'broken.txt': 'x' });
  expect(await postMerge.runNext()).toMatchObject({ verdict: 'fail' });
  expect(errors).toContain('webhook down');
  down = false;
  expect(await postMerge.runNext()).toBeUndefined();
  expect(await postMerge.runNext()).toBeUndefined();
  expect(alerts).toHaveLength(1);
  expect(ledger.events().filter(({ kind }) => kind === 'post-merge-started')).toHaveLength(1);
});

it('still sends the alert after a later commit passes', async () => {
  let down = true;
  const { land, alerts, postMerge } = setup({
    alert: async () => {
      if (down) throw new Error('webhook down');
    },
  });
  const broken = land({ 'broken.txt': 'x' });
  await postMerge.runNext();
  land({ 'broken.txt': null });
  expect(await postMerge.runNext()).toMatchObject({ verdict: 'pass' });
  expect(alerts).toEqual([]);
  down = false;
  await postMerge.runNext();
  expect(alerts).toEqual([expect.stringContaining(broken.slice(0, 12))]);
  land({ 'broken.txt': 'again' });
  await postMerge.runNext();
  expect(alerts).toHaveLength(2);
});

it('keeps every failure episode while the webhook is down', async () => {
  let down = true;
  const { land, alerts, postMerge } = setup({
    alert: async () => {
      if (down) throw new Error('webhook down');
    },
  });
  const first = land({ 'broken.txt': 'x' });
  await postMerge.runNext();
  land({ 'broken.txt': null });
  await postMerge.runNext();
  const second = land({ 'broken.txt': 'again' });
  await postMerge.runNext();
  down = false;
  await postMerge.runNext();
  expect(alerts).toEqual([
    expect.stringContaining(first.slice(0, 12)),
    expect.stringContaining(second.slice(0, 12)),
  ]);
  land({ 'more.txt': 'x' });
  await postMerge.runNext();
  expect(alerts).toHaveLength(2);
});

it('does not let a late infrastructure alert silence the next outage', () => {
  let seq = 0;
  const events = [];
  const run = (head, verdict, failing = []) => {
    const runId = `r${(seq += 1)}`;
    events.push({ kind: 'post-merge-started', runId, head, base: null });
    events.push({ kind: 'post-merge-finished', runId, head, verdict, failing });
    return runId;
  };
  run('a', 'error');
  run('a', 'error');
  const outage = run('a', 'error');
  run('b', 'fail', ['tests']);
  events.push({ kind: 'ops-alerted', runId: outage, jobs: ['infrastructure'] });
  for (let count = 0; count < 3; count += 1) run('c', 'error');
  expect(foldPostMerge(events).pending.map(({ name, run: { head } }) => [name, head])).toEqual([
    ['tests', 'b'],
    ['infrastructure', 'c'],
  ]);
});

it('refuses a full plan that leaves out an enabled job', async () => {
  const { land, postMerge } = setup();
  const empty = PLAN.replace("['tests', 'ui-visual']", '[]');
  land({ 'scripts/gate/post-merge-plan.mjs': empty });
  expect(await postMerge.runNext()).toMatchObject({
    verdict: 'error',
    reason: 'The CI Plan lacks tests',
  });
  expect(postMerge.status().lastVerified).toBeNull();
});

it('refuses an incremental plan that leaves out a job its test mode needs', async () => {
  const { land, first, postMerge } = setup();
  await postMerge.runNext();
  const without = PLAN.replace("['tests', 'ui-visual']", "['build']");
  land({ 'scripts/gate/post-merge-plan.mjs': without, 'broken.txt': 'x' });
  expect(await postMerge.runNext()).toMatchObject({
    verdict: 'error',
    reason: 'The CI Plan lacks tests',
  });
  expect(postMerge.status().lastVerified).toBe(first);
});

it('sends later alerts when the webhook refuses an earlier one', async () => {
  let refused;
  const { land, alerts, postMerge } = setup({
    alert: async (text) => {
      if (!refused || text.includes(refused)) throw new Error('webhook refused it');
    },
  });
  refused = land({ 'broken.txt': 'x' }).slice(0, 12);
  await postMerge.runNext();
  land({ 'broken.txt': null });
  await postMerge.runNext();
  const second = land({ 'broken.txt': 'again' });
  await postMerge.runNext();
  expect(alerts).toEqual([expect.stringContaining(second.slice(0, 12))]);
});

it('verifies everything again when another job is enabled', async () => {
  const { first, ledger, postMerge, create } = setup();
  await postMerge.runNext();
  expect(postMerge.status()).toMatchObject({ verifiedJobs: ['tests'], notRun: ['ui-visual'] });
  const jobs = ['tests', 'ui-visual'].map((name) => ({
    name,
    argv: ['node', '-e', ''],
    timeoutMs: 60_000,
  }));
  const wider = create({ jobs, enabled: ['tests', 'ui-visual'] });
  expect(await wider.runNext()).toMatchObject({ verdict: 'pass', head: first, base: null });
  expect(wider.status().notRun).toEqual([]);
  expect(await create({ jobs }).runNext()).toBeUndefined();
  expect(ledger.events().filter(({ kind }) => kind === 'post-merge-started')).toHaveLength(2);
});

it('reads the CI Plan only from a plain file inside the worktree', () => {
  const { home } = setup();
  const dir = join(home, 'tree');
  mkdirSync(dir);
  mkdirSync(join(home, 'outside'));
  writeFileSync(join(home, 'outside', 'gate-plan.json'), '{"jobs":["tests"]}');
  symlinkSync(join(home, 'outside'), join(dir, '.humanlayer'), 'junction');
  expect(() => readPlan(dir)).toThrow('not a plain file');
  rmSync(join(dir, '.humanlayer'), { recursive: true });
  mkdirSync(join(dir, '.humanlayer', 'gate-plan.json'), { recursive: true });
  expect(() => readPlan(dir)).toThrow('not a plain file');
  rmSync(join(dir, '.humanlayer'), { recursive: true });
  mkdirSync(join(dir, '.humanlayer'));
  for (const tests of [['full'], 'most', undefined]) {
    const plan = JSON.stringify({ tests, reason: 'x', jobs: ['build'] });
    writeFileSync(join(dir, '.humanlayer', 'gate-plan.json'), plan);
    expect(() => readPlan(dir)).toThrow('no valid test mode');
  }
});

it('treats a killed job as an infrastructure error, retries it and alerts on the third', async () => {
  const { land, alerts, postMerge, wait } = setup();
  const head = land({ 'infra.txt': 'x' });
  for (const minutes of [5, 10]) {
    expect(await postMerge.runNext()).toMatchObject({ verdict: 'error', reason: 'killed: tests' });
    wait(minutes * 60_000 - 1);
    expect(await postMerge.runNext()).toBeUndefined();
    wait(1);
  }
  expect(alerts).toEqual([]);
  await postMerge.runNext();
  expect(alerts).toEqual([
    `Post-merge Verification can't run on main ${head.slice(0, 12)}: killed: tests`,
  ]);
  wait(3_600_000);
  expect(await postMerge.runNext()).toBeUndefined();
  expect(alerts).toHaveLength(1);
  expect(postMerge.status()).toMatchObject({ lastVerified: null, failing: [] });
});

it('reclaims an interrupted run and verifies the same commit again', async () => {
  const { home, first, ledger, postMerge, alerts } = setup();
  ledger.append('post-merge-started', null, { runId: 'gone', head: first, base: null });
  mkdirSync(join(home, 'work', 'gone'), { recursive: true });
  expect(postMerge.recoverInterrupted()).toEqual(['gone']);
  expect(existsSync(join(home, 'work', 'gone'))).toBe(false);
  expect(postMerge.recoverInterrupted()).toEqual([]);
  expect(await postMerge.runNext()).toMatchObject({ verdict: 'pass', head: first });
  expect(alerts).toEqual([]);
});

it('stays invisible to the Merge Queue', async () => {
  const { ledger, postMerge, first } = setup();
  await postMerge.runNext();
  ledger.append('post-merge-started', null, { runId: 'open', head: first, base: null });
  expect(foldEntries(ledger.events())).toEqual([]);
  expect(unfinishedRuns(ledger.events())).toEqual([]);
});

it('serves the state of main to authorized clients only', async () => {
  const { postMerge, first } = setup();
  await postMerge.runNext();
  const server = createGateServer({ gate: {}, token: 'secret', postMerge });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}/main`;
  const reply = await fetch(url, { headers: { authorization: 'Bearer secret' } });
  expect(await reply.json()).toMatchObject({ lastVerified: first });
  expect((await fetch(url)).status).toBe(401);
  await new Promise((done) => server.close(done));
});

it('selects the CI Plan jobs for a range and can run the ones it knows', () => {
  const index = createIndex(['packages/client/src/client/app.tsx'], () => '');
  const { jobs } = planJobs({
    event: 'pull_request',
    changes: [{ status: 'm', path: 'packages/client/src/client/app.tsx' }],
    index,
  });
  expect(jobs).toEqual(expect.arrayContaining(['build', 'tests', 'e2e-smoke', 'ui-visual']));
  expect(jobs).not.toContain('confinement');
  const all = planJobs({ event: 'push', index }).jobs;
  const known = POST_MERGE_JOBS.map(({ name }) => name);
  expect(known.filter((name) => !all.includes(name))).toEqual([]);
  expect(all.filter((name) => !known.includes(name))).toEqual(['android-native', 'private-relay']);
  expect(() => createPostMerge({ ledger: { events: () => [] }, enabled: ['tset'] })).toThrow(
    'Unknown Post-merge jobs: tset',
  );
});

it('caps a job container', () => {
  const args = containerArgs({
    image: 'i',
    dir: '/w',
    name: 'n',
    argv: ['x'],
    limits: { cpus: 4, memory: '8g', 'cpu-shares': 256 },
  });
  expect(args).toEqual(expect.arrayContaining(['--cpus', '4', '--memory', '8g']));
  expect(args.indexOf('--cpu-shares')).toBeLessThan(args.indexOf('i'));
});

it('posts an ops alert in the channel format without exposing the webhook URL', async () => {
  const sent = [];
  const fetchImpl = async (url, { body }) => {
    sent.push([url, JSON.parse(body)]);
    return new Response('{"code":0}');
  };
  const url = 'https://example.invalid/hook/secret';
  await webhookAlert({ kind: 'lark', url, fetchImpl })('broken');
  expect(sent).toEqual([[url, { msg_type: 'text', content: { text: 'broken' } }]]);
  const refuse = async () => new Response('{"code":19001}');
  await expect(webhookAlert({ kind: 'lark', url, fetchImpl: refuse })('x')).rejects.toThrow(
    'code 19001',
  );
  for (const bad of ['secret', 'http://x.invalid/secret', 'https://u:secret@x.invalid/'])
    expect(() => webhookAlert({ kind: 'slack', url: bad })).toThrow(
      'The ops webhook URL is not a plain https URL',
    );
  const broken = async (target) => {
    throw new TypeError(`Request cannot be sent: ${target}`);
  };
  await expect(webhookAlert({ kind: 'slack', url, fetchImpl: broken })('x')).rejects.toThrow(
    'The ops webhook returned TypeError',
  );
});

it('runs only the dependency build scripts the workspace allows', () => {
  const { home } = setup();
  const put = (path, value) => {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), value);
  };
  const manifest = JSON.stringify({ scripts: { postinstall: 'x', test: 'y' } });
  put('pnpm-workspace.yaml', 'allowBuilds:\n  good: true\n  bad: false\n');
  put('node_modules/.pnpm/lock.yaml', '');
  for (const name of ['good', 'bad', 'unlisted'])
    put(`node_modules/.pnpm/${name}@1/node_modules/${name}/package.json`, manifest);
  expect(pendingBuilds(home).map(({ name, script }) => [name, script])).toEqual([
    ['good', 'postinstall'],
  ]);
});

it('pins the job image to the repository Node version by digest', () => {
  const root = join(import.meta.dirname, '../..');
  const version = readFileSync(join(root, '.node-version'), 'utf8').trim().replace('v', '');
  const dockerfile = readFileSync(join(root, 'scripts/gate/Dockerfile'), 'utf8');
  expect(dockerfile).toMatch(new RegExp(`^FROM node:${version}-bookworm@sha256:[0-9a-f]{64}\n`));
});

it('defers the memory-heavy inventory trace to a run of its own', () => {
  const heavy = 'scripts/test/gate-verifier-inventory.test.mjs';
  expect(testCommands({ tests: 'none' })).toEqual([]);
  for (const plan of [{ tests: 'full' }, { tests: 'affected', related: ['a.ts'] }]) {
    const [others, alone, ...more] = testCommands(plan);
    expect(others.env).toEqual({ GATE_DEFER_TRACE: '1' });
    expect(alone).toEqual({ args: ['vitest', 'run', heavy], env: {} });
    expect(more).toEqual([]);
  }
});
