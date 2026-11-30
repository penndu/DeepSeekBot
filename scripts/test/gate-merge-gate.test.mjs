import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it } from 'vitest';
import { addWorktree, makeCandidate, tokenAuthEnv, worktreeGitMounts } from '../gate/candidate.mjs';
import {
  containerArgs,
  removeRunContainers,
  runJob,
  splitScriptJob,
  THIN_GATE_JOBS,
} from '../gate/jobs.mjs';
import { delegatedLanding } from '../gate/client.mjs';
import { checkPull, createGate, forStore, jobStages } from '../gate/coordinator.mjs';
import { readOnlyGitHub } from '../gate/github.mjs';
import { exportLockInputs, lockInputsKey, storePlan } from '../gate/store.mjs';
import { readTree, traceVerifier, verifierChanges } from '../gate/verifier.mjs';
import { openLedger } from '../gate/ledger.mjs';
import { foldEntries, nextEntry } from '../gate/queue.mjs';
import { createGateServer } from '../gate/server.mjs';

const homes = [];
const ledgers = [];
afterEach(() => {
  for (const ledger of ledgers.splice(0)) ledger.close();
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function git(cwd, ...args) {
  return execFileSync('git', ['-c', 'commit.gpgSign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();
}

function commitFile(cwd, file, text, message) {
  writeFileSync(join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.invalid', 'commit', '-qm', message);
  return git(cwd, 'rev-parse', 'HEAD');
}

const MINIMAL_PACKAGE = JSON.stringify({
  scripts: { lint: 'oxlint', 'format:check': 'oxfmt --check .', typecheck: 'tsc --noEmit' },
});
const MINIMAL_INVENTORY = JSON.stringify({ executed: [], inputs: [] });

function fixture() {
  const home = mkdtempSync(join(tmpdir(), 'bh-gate-'));
  homes.push(home);
  const origin = join(home, 'origin.git');
  git(home, 'init', '-q', '--bare', '-b', 'main', origin);
  const dev = join(home, 'dev');
  git(home, 'clone', '-q', origin, dev);
  mkdirSync(join(dev, 'scripts/gate'), { recursive: true });
  commitFile(dev, 'package.json', MINIMAL_PACKAGE, 'package');
  commitFile(dev, 'scripts/gate/verifier-inventory.json', MINIMAL_INVENTORY, 'inventory');
  commitFile(dev, 'a.txt', 'one\n', 'base');
  git(dev, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
  const openPr = (pr, file, text) => {
    git(dev, 'checkout', '-q', '-B', `pr-${pr}`, 'origin/main');
    const head = commitFile(dev, file, text, `change for ${pr}`);
    git(dev, 'push', '-q', '--force', 'origin', `HEAD:refs/pull/${pr}/head`);
    return head;
  };
  const advanceMain = (file, text) => {
    git(dev, 'fetch', '-q', 'origin');
    git(dev, 'checkout', '-q', '-B', 'main-update', 'origin/main');
    commitFile(dev, file, text, `main ${file}`);
    git(dev, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
  };
  const coordinatorRepo = join(home, 'gate');
  git(home, 'clone', '-q', origin, coordinatorRepo);
  const vainRepo = join(home, 'vain');
  git(home, 'clone', '-q', origin, vainRepo);
  return { home, origin, openPr, advanceMain, coordinatorRepo, vainRepo };
}

function nodeJob(name, source) {
  return { name, argv: [process.execPath, '-e', source], timeoutMs: 30_000 };
}

function setup({
  jobs = [nodeJob('lint', 'process.exit(0)')],
  humanArea,
  pull,
  wrapLedger = (ledger) => ledger,
} = {}) {
  const world = fixture();
  const pulls = new Map();
  const ledger = openLedger(join(world.home, 'ledger.db'));
  ledgers.push(ledger);
  let tick = Date.parse('2026-11-29T10:00:00Z');
  const gate = createGate({
    ledger: wrapLedger(ledger),
    repo: world.coordinatorRepo,
    github: { pull: async (pr) => (pull ? pull(pulls, pr) : pulls.get(pr)) },
    runner: 'host',
    workDir: join(world.home, 'work'),
    logDir: join(world.home, 'logs'),
    jobs,
    humanArea,
    now: () => new Date((tick += 1000)),
  });
  const openPr = (pr, file, text) => {
    const head = world.openPr(pr, file, text);
    pulls.set(pr, {
      state: 'open',
      head,
      baseRef: 'main',
      labels: [],
      fork: false,
      authorPermission: 'write',
    });
    return head;
  };
  const push = (sha, base) =>
    git(
      world.vainRepo,
      'push',
      '-q',
      `--force-with-lease=refs/heads/main:${base}`,
      'origin',
      `${sha}:refs/heads/main`,
    );
  const client = {
    queue: (request) => gate.queue(request),
    status: async (pr) => gate.status(pr),
    landed: async (request) => gate.recordLanding(request),
    eligible: (request) => gate.eligibility(request),
  };
  const clock = {
    now: () => tick,
    set: (ms) => {
      tick = ms;
    },
  };
  return { world, gate, ledger, openPr, push, client, pulls, clock };
}

async function drain(gate) {
  while (await gate.runNext()) {}
}

it('refuses to update or delete Run Ledger rows', () => {
  const { ledger } = setup();
  ledger.append('queued', 1, { sha: 'a'.repeat(40), lane: 'normal' });
  const raw = new DatabaseSync(join(homes.at(-1), 'ledger.db'));
  expect(() => raw.exec("UPDATE gate_events SET kind = 'landed'")).toThrow('append-only');
  expect(() => raw.exec('DELETE FROM gate_events')).toThrow('append-only');
  raw.close();
  expect(ledger.events()).toHaveLength(1);
});

it('serves the priority lane first and otherwise first in first out', () => {
  const event = (seq, pr, lane) => ({ seq, kind: 'queued', pr, lane, sha: 'x' });
  const entries = foldEntries([
    event(1, 10, 'normal'),
    event(2, 11, 'normal'),
    event(3, 12, 'priority'),
  ]);
  expect(nextEntry(entries).pr).toBe(12);
  expect(nextEntry(entries.filter((entry) => entry.pr !== 12)).pr).toBe(10);
});

it('builds the same Candidate Commit from the same inputs on another clone', () => {
  const { world, openPr } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  const base = git(world.coordinatorRepo, 'rev-parse', 'HEAD');
  for (const repo of [world.coordinatorRepo, world.vainRepo])
    git(repo, 'fetch', '-q', 'origin', `refs/pull/7/head`);
  const date = '2026-11-29T10:00:00.000Z';
  const first = makeCandidate(world.coordinatorRepo, { base, head, pr: 7, date });
  const second = makeCandidate(world.vainRepo, { base, head, pr: 7, date });
  expect(first.conflict).toBe(false);
  expect(second.sha).toBe(first.sha);
});

it('checks a queued PR and lands exactly the verified Candidate Commit', async () => {
  const { world, gate, openPr, push, client } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
  await drain(gate);
  expect(gate.status(7).status).toBe('passed');
  const landed = await delegatedLanding({ client, repo: world.vainRepo, pr: 7, by: 'vain', push });
  expect(landed.status).toBe('landed');
  expect(git(world.origin, 'rev-parse', 'refs/heads/main')).toBe(landed.runs.at(-1).candidate);
}, 60_000);

it('checks a new Candidate Commit when main moves before landing', async () => {
  const { world, gate, openPr, push, client } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
  await drain(gate);
  const first = gate.status(7).runs.at(-1).candidate;
  world.advanceMain('c.txt', 'three\n');
  const failures = [];
  const worker = setInterval(() => {
    gate.runNext().catch((error) => failures.push(error));
  }, 20);
  try {
    const landed = await delegatedLanding({
      client,
      repo: world.vainRepo,
      pr: 7,
      by: 'vain',
      push,
      waitOptions: { pollMs: 20, timeoutMs: 20_000 },
    });
    expect(landed.runs).toHaveLength(1);
    expect(landed.runs[0].candidate).not.toBe(first);
    expect(git(world.origin, 'rev-parse', 'refs/heads/main')).toBe(landed.runs[0].candidate);
    expect(failures).toEqual([]);
  } finally {
    clearInterval(worker);
  }
}, 60_000);

it('records a failing job with its first error lines and never lands it', async () => {
  const { gate, openPr } = setup({
    jobs: [nodeJob('lint', "console.error('src/a.ts:1 lint error'); process.exit(1)")],
  });
  await gate.queue({ pr: 7, sha: openPr(7, 'b.txt', 'two\n'), by: 'coordinator' });
  await drain(gate);
  const entry = gate.status(7);
  expect(entry.status).toBe('failed');
  expect(entry.reason).toBe('job:lint');
  expect(entry.runs[0].jobs[0].excerpt).toContain('src/a.ts:1 lint error');
  expect(() =>
    gate.recordLanding({ pr: 7, runId: entry.runs[0].runId, sha: 'x', by: 'vain' }),
  ).toThrow();
});

it('records a merge conflict as a failed run', async () => {
  const { world, gate, openPr } = setup();
  const head = openPr(7, 'a.txt', 'pr side\n');
  world.advanceMain('a.txt', 'main side\n');
  await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
  await drain(gate);
  expect(gate.status(7)).toMatchObject({ status: 'failed', reason: 'conflict' });
});

it('runs jobs without the host environment', async () => {
  process.env.BOTHARNESS_GATE_TEST_SECRET = 'leak';
  try {
    const { gate, openPr } = setup({
      jobs: [nodeJob('env', 'process.exit(process.env.BOTHARNESS_GATE_TEST_SECRET ? 1 : 0)')],
    });
    await gate.queue({ pr: 7, sha: openPr(7, 'b.txt', 'two\n'), by: 'coordinator' });
    await drain(gate);
    expect(gate.status(7).status).toBe('passed');
  } finally {
    delete process.env.BOTHARNESS_GATE_TEST_SECRET;
  }
});

it('refuses stacked pull requests and stale heads', async () => {
  const { gate, openPr, pulls } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  await expect(gate.queue({ pr: 7, sha: 'f'.repeat(40), by: 'coordinator' })).rejects.toThrow(
    'head',
  );
  pulls.set(7, { ...pulls.get(7), baseRef: 'pr-6' });
  await expect(gate.queue({ pr: 7, sha: head, by: 'coordinator' })).rejects.toThrow('stacked');
});

it('rejects requests without the coordinator token', async () => {
  const { gate } = setup();
  const server = createGateServer({ gate, token: 'secret' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/entries`;
    expect((await fetch(url)).status).toBe(401);
    expect((await fetch(url, { headers: { authorization: 'Bearer secret' } })).status).toBe(200);
  } finally {
    server.close();
  }
});

it('reads pull request state from the public API without a token', async () => {
  const requests = [];
  const github = readOnlyGitHub({
    repository: 'BotHarness/DeepSeekBot',
    fetchImpl: async (url, { headers }) => {
      requests.push({ url, headers });
      return Response.json({
        state: 'open',
        head: { sha: 'a'.repeat(40) },
        base: { ref: 'main' },
        labels: [{ name: 'needs-human' }],
      });
    },
  });
  expect(await github.pull(7)).toEqual({
    state: 'open',
    head: 'a'.repeat(40),
    baseRef: 'main',
    labels: ['needs-human'],
    fork: true,
    authorPermission: null,
  });
  expect(requests[0].url).toBe('https://api.github.com/repos/BotHarness/DeepSeekBot/pulls/7');
  expect(requests[0].headers.authorization).toBeUndefined();
});

it('passes the fetch token to git through the environment, not argv', () => {
  const env = tokenAuthEnv('secret-token');
  expect(env.GIT_CONFIG_KEY_0).toBe('http.https://github.com/.extraHeader');
  expect(Buffer.from(env.GIT_CONFIG_VALUE_0.split(' ').at(-1), 'base64').toString()).toBe(
    'x-access-token:secret-token',
  );
  expect(tokenAuthEnv(undefined)).toEqual({});
});

it('mounts the worktree git metadata so jobs can run git, with shared refs read-only', () => {
  const { world } = setup();
  const dir = join(world.home, 'checkout');
  addWorktree(world.coordinatorRepo, git(world.coordinatorRepo, 'rev-parse', 'HEAD'), dir);
  const mounts = worktreeGitMounts(dir);
  expect(mounts.map((mount) => mount.readOnly)).toEqual([true, false]);
  expect(mounts[1].path.startsWith(mounts[0].path)).toBe(true);
  const args = containerArgs({
    image: 'img',
    dir,
    name: 'n',
    argv: ['git', 'ls-files'],
    gitMounts: mounts,
  });
  const volumes = args.filter((_, index) => args[index - 1] === '--volume');
  expect(volumes).toEqual([
    `${dir}:${dir}`,
    `${mounts[0].path}:${mounts[0].path}:ro`,
    `${mounts[1].path}:${mounts[1].path}`,
  ]);
  expect(args[args.indexOf('--workdir') + 1]).toBe(dir);
});

it('mounts the pnpm store only into an install that runs no project or dependency code', () => {
  const base = { image: 'img', dir: '/w', name: 'n', argv: ['pnpm'], storeDir: '/s' };
  const volumes = (args) => args.filter((_, index) => args[index - 1] === '--volume');
  expect(volumes(containerArgs({ ...base, store: 'read' }))).toContain('/s:/pnpm-store:ro');
  expect(volumes(containerArgs({ ...base, store: 'write' }))).toContain('/s:/pnpm-store');
  expect(volumes(containerArgs({ ...base }))).toEqual(['/w:/w']);
  expect(() => containerArgs({ ...base, storeDir: undefined, store: 'read' })).toThrow('store');
  const [install, ...rest] = THIN_GATE_JOBS;
  expect(install).toMatchObject({ name: 'install', store: 'write' });
  for (const flag of [
    '--ignore-scripts',
    '--ignore-pnpmfile',
    '--config.package-import-method=copy',
  ]) {
    expect(install.argv).toContain(flag);
  }
  expect(rest.every((job) => !job.store)).toBe(true);
  for (const job of rest) expect(job.argv).toContain('--config.verify-deps-before-run=false');
});

it('records a landing only when main contains the Candidate Commit, and reconciles lost receipts', async () => {
  const { world, gate, openPr } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
  await drain(gate);
  const run = gate.status(7).runs[0];
  expect(() =>
    gate.recordLanding({ pr: 7, runId: run.runId, sha: run.candidate, by: 'x' }),
  ).toThrow('main does not contain');
  git(world.coordinatorRepo, 'push', '-q', 'origin', `${run.candidate}:refs/heads/main`);
  expect(gate.reconcileLandings()).toEqual([7]);
  expect(gate.status(7)).toMatchObject({ status: 'landed', landed: { by: 'reconciled' } });
  expect(
    gate.recordLanding({ pr: 7, runId: run.runId, sha: run.candidate, by: 'vain' }).status,
  ).toBe('landed');
});

it('drops pull requests that touch human merge guardrail paths', async () => {
  const { gate, openPr } = setup({
    humanArea: (path) => (path === 'secret.txt' ? 'Auth' : undefined),
  });
  await gate.queue({ pr: 7, sha: openPr(7, 'secret.txt', 'key\n'), by: 'coordinator' });
  await drain(gate);
  expect(gate.status(7)).toMatchObject({
    status: 'dropped',
    reason: 'needs-human',
    paths: ['secret.txt'],
  });
});

it('refuses needs-human labelled pull requests at the queue', async () => {
  const { gate, openPr, pulls } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  pulls.set(7, { ...pulls.get(7), labels: ['needs-human'] });
  await expect(gate.queue({ pr: 7, sha: head, by: 'coordinator' })).rejects.toThrow(
    'Pre-merge Evidence',
  );
});

it('never publishes a pass when the head moves during the run', async () => {
  let calls = 0;
  const { gate, openPr } = setup({
    pull: (pulls, pr) => {
      calls += 1;
      return calls > 2 ? { ...pulls.get(pr), head: 'e'.repeat(40) } : pulls.get(pr);
    },
  });
  await gate.queue({ pr: 7, sha: openPr(7, 'b.txt', 'two\n'), by: 'coordinator' });
  await drain(gate);
  expect(gate.status(7)).toMatchObject({ status: 'failed', reason: 'head-moved' });
});

it('re-queues runs interrupted by a restart', async () => {
  const { gate, ledger, openPr } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
  const entry = gate.status(7);
  ledger.append('run-started', 7, { entrySeq: entry.queuedSeq, runId: 'gone', candidate: null });
  expect(gate.recoverInterrupted()).toEqual([7]);
  expect(gate.status(7)).toMatchObject({ status: 'queued', sha: head, by: 'recovered' });
});

it('reclaims an interrupted run that a requeue hides', async () => {
  const { world, gate, ledger, openPr } = setup();
  const first = openPr(7, 'b.txt', 'two\n');
  await gate.queue({ pr: 7, sha: first, by: 'coordinator' });
  const { queuedSeq } = gate.status(7);
  ledger.append('run-started', 7, { entrySeq: queuedSeq, runId: 'hidden', candidate: null });
  const second = openPr(7, 'b.txt', 'three\n');
  await gate.queue({ pr: 7, sha: second, by: 'coordinator' });
  const leftovers = ['hidden', 'hidden-store'].map((name) => join(world.home, 'work', name));
  for (const dir of leftovers) mkdirSync(dir, { recursive: true });
  expect(gate.recoverInterrupted()).toEqual([]);
  expect(leftovers.filter((dir) => existsSync(dir))).toEqual([]);
  expect(gate.status(7)).toMatchObject({ status: 'queued', sha: second, by: 'coordinator' });
  const before = ledger.events().length;
  gate.recoverInterrupted();
  expect(ledger.events()).toHaveLength(before);
  await drain(gate);
  expect(gate.status(7)).toMatchObject({ status: 'passed', sha: second });
});

it.each(['before', 'after'])(
  're-queues the PR after a crash %s a recovery write',
  async (moment) => {
    let crashing = false;
    const { gate, ledger, openPr } = setup({
      wrapLedger: (real) => ({
        ...real,
        append: (...args) => {
          if (crashing && moment === 'before') throw new Error('crash');
          const event = real.append(...args);
          if (crashing) throw new Error('crash');
          return event;
        },
      }),
    });
    const head = openPr(7, 'b.txt', 'two\n');
    await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
    const { queuedSeq } = gate.status(7);
    ledger.append('run-started', 7, { entrySeq: queuedSeq, runId: 'gone', candidate: null });
    crashing = true;
    expect(() => gate.recoverInterrupted()).toThrow('crash');
    crashing = false;
    gate.recoverInterrupted();
    expect(gate.status(7)).toMatchObject({ status: 'queued', sha: head, by: 'recovered' });
    await drain(gate);
    expect(gate.status(7).status).toBe('passed');
  },
);

it('keeps an interrupted run recoverable until its containers are gone', () => {
  const left = new Set(['c1']);
  let down = true;
  const run = (command) => {
    if (command === 'ps') return [...left].join('\n');
    if (down) throw new Error('docker is down');
    left.clear();
    return '';
  };
  expect(() => removeRunContainers('gone', run)).toThrow('docker is down');
  down = false;
  removeRunContainers('gone', run);
  const gone = (command) => {
    if (command === 'rm') {
      left.clear();
      throw new Error('No such container');
    }
    return [...left].join('\n');
  };
  left.add('c1');
  expect(() => removeRunContainers('gone', gone)).not.toThrow();
});

it('never records a recovery when reclaiming fails', async () => {
  const { gate, ledger, openPr, world } = setup();
  await gate.queue({ pr: 7, sha: openPr(7, 'b.txt', 'two\n'), by: 'coordinator' });
  const { queuedSeq } = gate.status(7);
  ledger.append('run-started', 7, { entrySeq: queuedSeq, runId: 'gone', candidate: null });
  let down = true;
  const restarted = createGate({
    ledger,
    repo: world.coordinatorRepo,
    runner: 'docker',
    workDir: join(world.home, 'work'),
    reclaimContainers: () => {
      if (down) throw new Error('docker is down');
    },
  });
  expect(() => restarted.recoverInterrupted()).toThrow('docker is down');
  expect(restarted.status(7).status).toBe('running');
  down = false;
  expect(restarted.recoverInterrupted()).toEqual([7]);
});

it('fails the job, not the coordinator, when its log cannot be written', async () => {
  const { world } = setup();
  const logDir = join(world.home, 'logs');
  mkdirSync(join(logDir, 'r-lint.log'), { recursive: true });
  const result = await runJob({
    job: nodeJob('lint', 'setTimeout(() => {}, 60_000)'),
    dir: world.home,
    runId: 'r',
    runner: 'host',
    logDir,
  });
  expect(result.exit).toBe(125);
  expect(result.excerpt).toContain("The job log can't be written");
});

it('refuses replacement inserts into the Run Ledger', () => {
  const { ledger } = setup();
  ledger.append('queued', 1, { sha: 'a'.repeat(40), lane: 'normal' });
  const raw = new DatabaseSync(join(homes.at(-1), 'ledger.db'));
  const replace =
    "INSERT OR REPLACE INTO gate_events (seq, at, kind, pr, payload_json) VALUES (1, 'x', 'landed', 1, '{}')";
  expect(() => raw.exec(replace)).toThrow('append-only');
  raw.close();
});

it('shares the store only when the lockfile inputs match main', () => {
  const { world } = setup();
  const repo = world.coordinatorRepo;
  const base = git(repo, 'rev-parse', 'HEAD');
  writeFileSync(join(repo, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  mkdirSync(join(repo, 'patches'));
  writeFileSync(join(repo, 'patches', 'x.patch'), 'diff\n');
  git(repo, 'add', '.');
  git(repo, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.invalid', 'commit', '-qm', 'lock');
  const changed = git(repo, 'rev-parse', 'HEAD');
  expect(lockInputsKey(repo, base)).not.toBe(lockInputsKey(repo, changed));
  expect(
    storePlan({ baseKey: 'k', candidateKey: 'k', sharedDir: '/s', workDir: '/w', runId: 'r' }),
  ).toEqual({
    mode: 'shared',
    dir: '/s',
    source: 'base',
  });
  expect(
    storePlan({ baseKey: 'k', candidateKey: 'j', sharedDir: '/s', workDir: '/w', runId: 'r' }),
  ).toMatchObject({
    mode: 'private',
    dir: join('/w', 'r-store'),
    source: 'candidate',
  });
  const out = join(world.home, 'lock');
  exportLockInputs(repo, changed, out);
  expect(readFileSync(join(out, 'pnpm-lock.yaml'), 'utf8')).toBe('lockfileVersion: 9\n');
  expect(existsSync(join(out, 'patches', 'x.patch'))).toBe(true);
  expect(existsSync(join(out, 'a.txt'))).toBe(false);
});

it('runs jobs as the gate user with a baked toolchain and a complete example config', () => {
  const dockerfile = readFileSync('scripts/gate/Dockerfile', 'utf8');
  expect(dockerfile).toContain("safe.directory '*'");
  expect(dockerfile).toContain('corepack disable && npm install -g pnpm@');
  expect(dockerfile).toContain('pnpm_config_manage_package_manager_versions=false');
  expect(dockerfile).toContain('pnpm --version');
  const config = JSON.parse(readFileSync('scripts/gate/gate.example.json', 'utf8'));
  const keys = [
    'repository',
    'repo',
    'ledger',
    'workDir',
    'logDir',
    'tokenFile',
    'githubTokenFile',
  ];
  for (const key of [...keys, 'image', 'pnpmStoreDir', 'listen'])
    expect(config).toHaveProperty(key);
  const args = containerArgs({ image: 'img', dir: '/w', name: 'n', argv: ['x'], user: '999:999' });
  const at = args.indexOf('--user');
  expect(args.slice(at, at + 4)).toEqual(['--user', '999:999', '--env', 'HOME=/tmp']);
});

it('runs jobs that share a stage together and fails on any of them', async () => {
  expect(
    jobStages([
      { name: 'a' },
      { name: 'b', stage: 's' },
      { name: 'c', stage: 's' },
      { name: 'd' },
    ]).map((stage) => stage.map((job) => job.name)),
  ).toEqual([['a'], ['b', 'c'], ['d']]);
  const { gate, openPr } = setup({
    jobs: [
      { ...nodeJob('lint', 'setTimeout(() => process.exit(0), 300)'), stage: 'checks' },
      { ...nodeJob('format', 'process.exit(3)'), stage: 'checks' },
    ],
  });
  await gate.queue({ pr: 7, sha: openPr(7, 'b.txt', 'two\n'), by: 'coordinator' });
  await drain(gate);
  const entry = gate.status(7);
  expect(entry).toMatchObject({ status: 'failed', reason: 'job:format' });
  expect(entry.runs[0].jobs.map((job) => job.name)).toEqual(['lint', 'format']);
});

it('skips the release-age registry check only when the dependency set matches main', () => {
  const [install] = THIN_GATE_JOBS;
  expect(forStore(install, 'shared').argv).toContain('--config.minimum-release-age=0');
  expect(forStore(install, 'private').argv).not.toContain('--config.minimum-release-age=0');
  expect(install.argv).not.toContain('--config.minimum-release-age=0');
});

it('runs an && chained lint script as parallel commands', () => {
  const lint = THIN_GATE_JOBS.find((job) => job.name === 'lint');
  const split = splitScriptJob(lint, {
    scripts: { lint: 'node a.mjs && pnpm b:check && node c.mjs --check' },
  });
  expect(split.argv.slice(0, 2)).toEqual(['sh', '-c']);
  expect(split.argv[2]).toContain("xargs -d '\n' -P 4");
  expect(split.env.GATE_COMMANDS.split('\n')).toEqual([
    'node a.mjs',
    'pnpm b:check',
    'node c.mjs --check',
  ]);
  expect(split.env.pnpm_config_verify_deps_before_run).toBe('false');
  expect(split.network).toBe('none');
  expect(splitScriptJob(lint, { scripts: { lint: 'oxlint .' } })).toBe(lint);
  expect(splitScriptJob(lint, undefined)).toBe(lint);
  const args = containerArgs({
    image: 'i',
    dir: '/w',
    name: 'n',
    argv: split.argv,
    env: split.env,
  });
  expect(args).toContain('GATE_COMMANDS=node a.mjs\npnpm b:check\nnode c.mjs --check');
});

it('runs check jobs without network so nothing can reinstall or exfiltrate', () => {
  for (const job of THIN_GATE_JOBS.filter((candidate) => candidate.stage === 'checks')) {
    expect(job.network).toBe('none');
    expect(job.env.pnpm_config_verify_deps_before_run).toBe('false');
  }
  expect(THIN_GATE_JOBS[0].network).toBeUndefined();
  const args = containerArgs({ image: 'i', dir: '/w', name: 'n', argv: ['x'], network: 'none' });
  expect(args.slice(args.indexOf('--network'), args.indexOf('--network') + 2)).toEqual([
    '--network',
    'none',
  ]);
});

it('admits only same-repository authors with write permission', async () => {
  const sha = 'a'.repeat(40);
  const pull = ({ permission = 'write', status = 200, ...overrides } = {}) =>
    readOnlyGitHub({
      repository: 'BotHarness/DeepSeekBot',
      fetchImpl: async (url) =>
        url.endsWith('/permission')
          ? Response.json({ permission }, { status })
          : Response.json({
              state: 'open',
              user: { login: 'dev' },
              head: { sha, repo: { full_name: 'BotHarness/DeepSeekBot' } },
              base: { ref: 'main', repo: { full_name: 'BotHarness/DeepSeekBot' } },
              labels: [],
              ...overrides,
            }),
    }).pull(7);
  const writer = await pull();
  expect(writer).toMatchObject({ fork: false, authorPermission: 'write' });
  expect(() => checkPull(writer, sha)).not.toThrow();
  const fork = await pull({ head: { sha, repo: { full_name: 'someone/DeepSeekBot' } } });
  expect(() => checkPull(fork, sha)).toThrow('forks');
  const downgraded = await pull({ permission: 'read' });
  expect(() => checkPull(downgraded, sha)).toThrow('write access');
  const unknownPermission = await pull({ status: 403 });
  expect(unknownPermission.authorPermission).toBeNull();
  expect(() => checkPull(unknownPermission, sha)).toThrow('write access');
  const unknownOrigin = await pull({ head: { sha, repo: null } });
  expect(unknownOrigin.fork).toBe(true);
});

it('authorizes a landing only for the exact passing run and Candidate Commit', async () => {
  const { gate, openPr, pulls } = setup();
  const head = openPr(7, 'b.txt', 'two\n');
  await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
  await drain(gate);
  const run = gate.status(7).runs.at(-1);
  const exact = { pr: 7, runId: run.runId, sha: run.candidate };
  expect((await gate.eligibility(exact)).status).toBe('passed');
  await expect(gate.eligibility({ ...exact, sha: 'b'.repeat(40) })).rejects.toThrow(
    'no passing run',
  );
  await expect(gate.eligibility({ ...exact, runId: 'other' })).rejects.toThrow('no passing run');
  pulls.set(7, { ...pulls.get(7), state: 'closed' });
  await expect(gate.eligibility(exact)).rejects.toThrow('not open');
  pulls.set(7, { ...pulls.get(7), state: 'open', baseRef: 'release' });
  await expect(gate.eligibility(exact)).rejects.toThrow('stacked');
});

it('backs off a failing entry so healthy work proceeds, then drops it', async () => {
  let failing = false;
  const { gate, openPr, clock } = setup({
    pull: (pulls, pr) => {
      if (failing && pr === 7) throw new Error('GitHub unavailable');
      return pulls.get(pr);
    },
  });
  await gate.queue({ pr: 7, sha: openPr(7, 'b.txt', 'two\n'), by: 'coordinator' });
  await gate.queue({ pr: 8, sha: openPr(8, 'c.txt', 'three\n'), by: 'coordinator' });
  failing = true;
  await gate.runNext();
  expect(gate.status(7)).toMatchObject({ status: 'queued', failures: 1 });
  expect(Date.parse(gate.status(7).retryAt) - clock.now()).toBe(30_000);
  await drain(gate);
  expect(gate.status(8).status).toBe('passed');
  expect(gate.status(7)).toMatchObject({ status: 'queued', failures: 1 });
  const retryWhenDue = async () => {
    const due = Date.parse(gate.status(7).retryAt);
    clock.set(due - 2_000);
    expect(await gate.runNext()).toBeUndefined();
    return gate.runNext();
  };
  expect(await retryWhenDue()).toMatchObject({ pr: 7, status: 'queued', failures: 2 });
  expect(Date.parse(gate.status(7).retryAt) - clock.now()).toBe(60_000);
  expect(await retryWhenDue()).toMatchObject({
    pr: 7,
    status: 'dropped',
    reason: 'error: GitHub unavailable',
  });
  clock.set(clock.now() + 600_000);
  expect(await gate.runNext()).toBeUndefined();
});

it('mounts the worktree and its git metadata read-only for check jobs', () => {
  for (const job of THIN_GATE_JOBS.filter((candidate) => candidate.stage === 'checks')) {
    expect(job.readOnly).toBe(true);
  }
  const gitMounts = [
    { path: '/r/.git', readOnly: true },
    { path: '/r/.git/worktrees/x', readOnly: false },
  ];
  const volumes = (args) => args.filter((_, index) => args[index - 1] === '--volume');
  const base = { image: 'i', dir: '/w', name: 'n', argv: ['x'], gitMounts };
  expect(volumes(containerArgs({ ...base, readOnly: true }))).toEqual([
    '/w:/w:ro',
    '/r/.git:/r/.git:ro',
    '/r/.git/worktrees/x:/r/.git/worktrees/x:ro',
  ]);
  expect(volumes(containerArgs(base))).toEqual([
    '/w:/w',
    '/r/.git:/r/.git:ro',
    '/r/.git/worktrees/x:/r/.git/worktrees/x',
  ]);
});

const VERIFIER_SCRIPTS = {
  lint: 'node scripts/a.mjs && pnpm extra:check',
  'extra:check': 'node scripts/c.mjs --check',
  'format:check': 'oxfmt --check .',
  typecheck: 'tsc --noEmit && pnpm --filter @x/mobile typecheck',
};
const VERIFIER_INVENTORY = {
  executed: ['packages/core/migration.ts'],
  inputs: ['scripts/allowlist.json'],
  records: [],
  dynamic: [],
  spawns: [],
};

function verifierWorld(overrides = {}) {
  const world = setup();
  const repo = world.world.coordinatorRepo;
  const files = {
    'package.json': JSON.stringify({ scripts: VERIFIER_SCRIPTS, dependencies: { x: '1' } }),
    'apps/mobile/package.json': JSON.stringify({
      name: '@x/mobile',
      version: '1.0.0',
      scripts: { typecheck: 'tsc --noEmit -p tsconfig.json' },
    }),
    'apps/mobile/tsconfig.json': '{}',
    'pnpm-workspace.yaml':
      'packages:\n  - packages/*\n  # mobile\n  - "apps/*" # app\n\n  - deploy/relay\nshamefullyHoist: true\n',
    'scripts/a.mjs': "import { b } from './b.mjs';\nb();\n",
    'scripts/b.mjs': 'export function b() {}\n',
    'scripts/c.mjs': 'process.exit(0);\n',
    'scripts/allowlist.json': '[]',
    'scripts/unrelated.mjs': 'process.exit(0);\n',
    'packages/core/migration.ts':
      "import { shared } from './shared.js';\nimport type { T } from './types.js';\n",
    'packages/core/shared.ts': 'export const shared = 1;\n',
    'packages/core/types.ts': 'export type T = 1;\n',
    'packages/core/product.ts': 'export const product = 1;\n',
    'scripts/gate/verifier-inventory.json': JSON.stringify(VERIFIER_INVENTORY),
    ...overrides,
  };
  const commit = (message, entries) => {
    for (const [path, text] of Object.entries(entries)) {
      const file = join(repo, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    }
    git(repo, 'add', '-f', ...Object.keys(entries));
    git(
      repo,
      '-c',
      'user.name=Dev',
      '-c',
      'user.email=dev@example.invalid',
      'commit',
      '-qm',
      message,
    );
    return git(repo, 'rev-parse', 'HEAD');
  };
  const base = commit('verifier base', files);
  const change = (path, text) => {
    git(repo, 'checkout', '-q', '--detach', base);
    const head = commit(`change ${path}`, { [path]: text });
    return verifierChanges({ repo, base, candidate: head, changed: [path] });
  };
  return { repo, base, change };
}

it('traces the lint chain, its imports and the inventory from the trusted base', () => {
  const { repo, base } = verifierWorld();
  const traced = traceVerifier(readTree(repo, base), VERIFIER_INVENTORY);
  expect(traced.unresolved).toEqual([]);
  expect([...traced.manifests].sort()).toEqual(['apps/mobile/package.json', 'package.json']);
  expect([...traced.files].sort()).toEqual([
    'packages/core/migration.ts',
    'packages/core/shared.ts',
    'scripts/a.mjs',
    'scripts/b.mjs',
    'scripts/c.mjs',
  ]);
});

it('treats changes to the verifier as needing Vain', { timeout: 60_000 }, () => {
  const { change } = verifierWorld();
  for (const path of [
    'scripts/b.mjs',
    'scripts/c.mjs',
    'scripts/allowlist.json',
    'packages/core/migration.ts',
    'packages/core/shared.ts',
    'tsconfig.json',
    '.oxlintrc.json',
    'packages/core/.oxlintrc.json',
    'packages/core/oxlint.config.ts',
    'packages/core/.oxfmtrc.jsonc',
    'packages/core/.gitignore',
    'packages/core/.editorconfig',
    '.npmrc',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'patches/typescript.patch',
    'node_modules/.bin/tsc',
    'oxlint-suppressions.json',
    '.pnp.cjs',
    'packages/core/package.yaml',
    'packages/core/shared.js',
    'packages/core/migration.js',
    'packages/core/shared/index.js',
    'packages/evil/package.json',
  ])
    expect(change(path, 'x\n'), path).toEqual([path]);
});

it('leaves ordinary changes to the gate', () => {
  const { change } = verifierWorld();
  for (const path of [
    'scripts/unrelated.mjs',
    'packages/core/product.ts',
    'packages/core/types.ts',
  ])
    expect(change(path, 'x\n'), path).toEqual([]);
});

it.each([
  ['pnpm -r typecheck', ['apps/mobile/package.json', 'package.json']],
  ['pnpm --filter @x/relay run typecheck', ['deploy/relay/package.json', 'package.json']],
])('follows %s into the workspace packages it runs', (typecheck, manifests) => {
  const { repo, base } = verifierWorld({
    'package.json': JSON.stringify({ scripts: { ...VERIFIER_SCRIPTS, typecheck } }),
    'deploy/relay/package.json': JSON.stringify({
      name: '@x/relay',
      scripts: typecheck.includes('relay') ? { typecheck: 'tsc --noEmit' } : {},
    }),
  });
  const traced = traceVerifier(readTree(repo, base), VERIFIER_INVENTORY);
  expect(traced.unresolved).toEqual([]);
  expect([...traced.manifests].sort()).toEqual(manifests);
});

it.each([
  ['a negated glob', "packages:\n  - packages/*\n  - '!apps/*'\n"],
  ['an inline list', 'packages: [packages/*, apps/*]\n'],
  ['a nested list', 'packages:\n  - packages/*\n  - - apps/*\n'],
])('refuses every PR when the workspace list on main contains %s', (_, workspace) => {
  const { change } = verifierWorld({ 'pnpm-workspace.yaml': workspace });
  expect(change('packages/core/product.ts', 'x\n')).toEqual([
    'unresolved verifier input: package.json#typecheck: pnpm --filter @x/mobile typecheck',
  ]);
});

it('compares every package.json field that can change which tool a check runs', () => {
  const { change } = verifierWorld();
  const root = { scripts: VERIFIER_SCRIPTS, dependencies: { x: '1' } };
  const mobile = {
    name: '@x/mobile',
    version: '1.0.0',
    scripts: { typecheck: 'tsc --noEmit -p tsconfig.json' },
  };
  const of = (path, value) => change(path, JSON.stringify(value));
  expect(of('package.json', { ...root, scripts: { lint: 'true' } })).toEqual(['package.json']);
  expect(of('package.json', { ...root, dependencies: { x: '2' } })).toEqual(['package.json']);
  expect(of('package.json', { ...root, bin: { tsc: './fake.mjs' } })).toEqual(['package.json']);
  expect(of('package.json', { ...root, description: 'new' })).toEqual([]);
  expect(of('apps/mobile/package.json', { ...mobile, version: '1.0.1' })).toEqual([]);
  expect(of('apps/mobile/package.json', { ...mobile, scripts: { typecheck: 'true' } })).toEqual([
    'apps/mobile/package.json',
  ]);
});

it.each([
  ['a shell pipeline', 'node scripts/c.mjs | true', 'package.json#lint: node scripts/c.mjs | true'],
  ['an unknown program', 'sh check', 'package.json#lint: sh check'],
  ['a node flag', 'node -e 1', 'package.json#lint: node -e 1'],
  ['a missing file', 'node scripts/gone.mjs', 'package.json#lint: node scripts/gone.mjs'],
  ['a missing script', 'pnpm gone', 'package.json#gone (missing script)'],
  ['an untracked config', 'oxlint -c my.json', 'package.json#lint: oxlint -c my.json'],
])('refuses every PR when the lint chain on main contains %s', (_, lint, reason) => {
  const { change } = verifierWorld({
    'package.json': JSON.stringify({ scripts: { ...VERIFIER_SCRIPTS, lint } }),
  });
  expect(change('packages/core/product.ts', 'x\n')).toEqual([
    `unresolved verifier input: ${reason}`,
  ]);
});

it('refuses every PR when a verifier import or the inventory cannot be resolved', () => {
  const refusal = (overrides) => verifierWorld(overrides).change('packages/core/product.ts', 'x\n');
  expect(refusal({ 'scripts/b.mjs': 'await import(process.argv[2]);\n' })).toEqual([
    'unresolved verifier input: scripts/b.mjs (dynamic import)',
  ]);
  expect(refusal({ 'scripts/b.mjs': "import './gone.mjs';\n" })).toEqual([
    'unresolved verifier input: scripts/b.mjs imports ./gone.mjs',
  ]);
  expect(refusal({ 'scripts/gate/verifier-inventory.json': '{' })).toEqual([
    'unresolved verifier input: scripts/gate/verifier-inventory.json (unreadable)',
  ]);
});

it('guards the paths of the Candidate Commit, including edits that a rename on main moves', async () => {
  const { world, gate, openPr } = setup({
    humanArea: (path) => (path === 'guarded/a.txt' ? 'Merge policy' : undefined),
  });
  const head = openPr(7, 'a.txt', 'pr edit\n');
  const dev = join(world.home, 'dev');
  git(dev, 'fetch', '-q', 'origin');
  git(dev, 'checkout', '-q', '-B', 'rename', 'origin/main');
  mkdirSync(join(dev, 'guarded'));
  git(dev, 'mv', 'a.txt', 'guarded/a.txt');
  git(
    dev,
    '-c',
    'user.name=Dev',
    '-c',
    'user.email=dev@example.invalid',
    'commit',
    '-qm',
    'move a',
  );
  git(dev, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
  await gate.queue({ pr: 7, sha: head, by: 'coordinator' });
  await drain(gate);
  expect(gate.status(7)).toMatchObject({
    status: 'dropped',
    reason: 'needs-human',
    paths: ['guarded/a.txt'],
  });
});

it('fails the run when install changes the checked tree', async () => {
  const { gate, openPr } = setup({
    jobs: [
      nodeJob('install', "require('node:fs').writeFileSync('planted.txt', 'x')"),
      { ...nodeJob('lint', 'process.exit(0)'), stage: 'checks', readOnly: true },
    ],
  });
  await gate.queue({ pr: 7, sha: openPr(7, 'b.txt', 'two\n'), by: 'coordinator' });
  await drain(gate);
  expect(gate.status(7)).toMatchObject({ status: 'failed', reason: 'install-modified-tree' });
});
