import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import {
  addWorktree,
  discardWorktree,
  fetchBranch,
  isAncestor,
  pruneWorktrees,
  worktreeGitMounts,
} from './candidate.mjs';
import { reclaimRun, runJob, THIN_GATE_JOBS } from './jobs.mjs';

const MINUTE = 60_000;
const ERROR_LIMIT = 3;
const ERROR_BACKOFF_MS = 5 * MINUTE;
const INFRASTRUCTURE = 'infrastructure';
const PLANNED_FOR = {
  none: ['build'],
  affected: ['build', 'tests', 'e2e-smoke'],
  full: ['build', 'tests', 'docs-site', 'e2e-smoke', 'ui-visual', 'confinement', 'perf-budget'],
};
const PLAN_BYTES = 4 * 1024 * 1024;
const INFRASTRUCTURE_EXITS = new Set([125, 137]);
const JOB_NAME = /^[a-z][a-z0-9-]*$/;
const PLAN_FILE = '.humanlayer/gate-plan.json';
const BUILT_CLIENTS = ['computer', 'browser'].flatMap((name) => [
  `packages/${name}/lib/client.js`,
  `packages/${name}/lib/client.js.map`,
]);

const COMMON_ENV = { pnpm_config_verify_deps_before_run: 'false' };
const shell = (script) => ['sh', '-c', script];
const [install] = THIN_GATE_JOBS;

export const SETUP_JOBS = [
  { ...install, argv: [...install.argv, ...install.sharedStoreArgv] },
  {
    name: 'prepare',
    argv: ['node', 'scripts/gate/dependency-builds.mjs'],
    env: { PUPPETEER_SKIP_DOWNLOAD: '1' },
    timeoutMs: 20 * MINUTE,
  },
];

export const POST_MERGE_JOBS = [
  {
    name: 'build',
    argv: shell(`pnpm build && git diff --exit-code -- ${BUILT_CLIENTS.join(' ')}`),
    timeoutMs: 15 * MINUTE,
  },
  {
    name: 'tests',
    argv: ['node', 'scripts/gate/post-merge-plan.mjs', '--test'],
    timeoutMs: 60 * MINUTE,
  },
  {
    name: 'docs-site',
    argv: shell(
      'pnpm slides:build && pnpm vitest run apps/docs/test/changelog-public-surfaces.test.ts',
    ),
    timeoutMs: 15 * MINUTE,
  },
  { name: 'e2e-smoke', argv: ['pnpm', 'e2e:smoke'], timeoutMs: 15 * MINUTE },
  {
    name: 'ui-visual',
    argv: ['node', 'scripts/check-ui-visual.mjs', '--screenshots', '.humanlayer/ui-visual'],
    timeoutMs: 15 * MINUTE,
  },
  {
    name: 'confinement',
    argv: [
      'pnpm',
      'exec',
      'vitest',
      'run',
      'packages/core/test/member-confinement.test.ts',
      'packages/core/test/shell-reach.test.ts',
    ],
    env: { BOTHARNESS_REQUIRE_CONFINEMENT: '1' },
    timeoutMs: 15 * MINUTE,
  },
  {
    name: 'mobile-export',
    argv: ['pnpm', '--filter', '@botharness/mobile', 'export'],
    env: { EXPO_OFFLINE: '1', EXPO_PUBLIC_MARKETPLACE_AVATARS: 'on' },
    timeoutMs: 20 * MINUTE,
  },
  {
    name: 'perf-budget',
    argv: shell(
      'node scripts/verify-app.mjs launch --name perf --build' +
        ' && node scripts/perf-idle-timeline.mjs --messages 600 --label ci' +
        ' --budget scripts/perf-budgets/timeline.json --out .humanlayer/perf/ci' +
        '; code=$?; node scripts/verify-app.mjs stop --name perf; exit $code',
    ),
    env: {
      BH_E2E_INSTANCE: '.humanlayer/verify/perf/instance.json',
      DEEPSEEK_API_KEY: 'perf-budget-placeholder',
    },
    timeoutMs: 20 * MINUTE,
  },
];

function trackAlerts() {
  const episodes = new Map();
  const announced = new Set();
  let pending = [];
  const episode = (name) => `${name}#${episodes.get(name) ?? 0}`;
  const close = (name) => episodes.set(name, (episodes.get(name) ?? 0) + 1);
  return {
    pending: () => pending,
    fail(run, names) {
      for (const name of names) {
        const key = episode(name);
        if (announced.has(key) || pending.some((item) => item.key === key)) continue;
        pending.push({ run, name, key });
      }
    },
    sent(run, names) {
      for (const { key } of pending.filter((item) => item.run === run && names.includes(item.name)))
        announced.add(key);
      pending = pending.filter(({ key }) => !announced.has(key));
    },
    close,
    closeAll(names) {
      for (const name of names) close(name);
    },
  };
}

export function foldPostMerge(events) {
  const runs = new Map();
  const alerts = trackAlerts();
  const finished = [];
  const failed = new Set();
  let errors = 0;
  for (const event of events) {
    if (event.kind === 'post-merge-started') {
      runs.set(event.runId, {
        runId: event.runId,
        head: event.head,
        base: event.base,
        enabled: event.enabled ?? [],
        startedAt: event.at,
        jobs: [],
      });
    }
    const run = runs.get(event.runId);
    if (!run) continue;
    if (event.kind === 'post-merge-planned')
      run.plan = { tests: event.tests, reason: event.reason, jobs: event.jobs };
    if (event.kind === 'job-finished') run.jobs.push(event);
    if (event.kind === 'ops-alerted') alerts.sent(run, event.jobs);
    if (event.kind !== 'post-merge-finished') continue;
    const { verdict, reason, failing, retryAt, at } = event;
    Object.assign(run, { verdict, reason, failing, retryAt, finishedAt: at });
    if (verdict === 'interrupted') continue;
    errors = verdict === 'error' ? (finished.at(-1)?.head === run.head ? errors + 1 : 1) : 0;
    finished.push(run);
    if (verdict === 'fail') {
      for (const name of failing) failed.add(name);
      alerts.fail(run, failing);
    }
    if (verdict === 'error' && errors >= ERROR_LIMIT) alerts.fail(run, [INFRASTRUCTURE]);
    if (verdict === 'pass') alerts.closeAll([...failed, INFRASTRUCTURE]);
    if (verdict === 'fail') alerts.close(INFRASTRUCTURE);
  }
  return {
    unfinished: [...runs.values()].filter((run) => !run.verdict),
    last: finished.at(-1),
    lastPassed: finished.findLast((run) => run.verdict === 'pass'),
    lastChecked: finished.findLast((run) => run.verdict !== 'error'),
    errors,
    pending: alerts.pending(),
  };
}

export function pendingAlerts({ pending }) {
  const byRun = new Map();
  for (const { run, name } of pending) byRun.set(run, [...(byRun.get(run) ?? []), name]);
  return [...byRun].map(([run, jobs]) => ({ run, jobs }));
}

export function alertText(run, jobs) {
  const commit = run.head.slice(0, 12);
  if (run.verdict === 'error')
    return `Post-merge Verification can't run on main ${commit}: ${run.reason}`;
  const since = run.base ? ` since ${run.base.slice(0, 12)}` : '';
  return `Post-merge Verification failed on main ${commit}${since}: ${jobs.join(', ')}. Run: pnpm ci:status main`;
}

export function readPlan(dir) {
  const file = join(realpathSync(dir), PLAN_FILE);
  const stat = lstatSync(file);
  if (realpathSync(file) !== file || !stat.isFile() || stat.size > PLAN_BYTES)
    throw new Error('The CI Plan is not a plain file');
  const { tests, reason, jobs } = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(jobs) || !jobs.every((name) => JOB_NAME.test(name)))
    throw new Error('The CI Plan has no valid job list');
  if (typeof tests !== 'string' || !Object.hasOwn(PLANNED_FOR, tests))
    throw new Error('The CI Plan has no valid test mode');
  return { tests, reason: String(reason).slice(0, 400), jobs };
}

export function createPostMerge({
  ledger,
  repo,
  runner = 'docker',
  image,
  workDir,
  logDir,
  storeDir,
  fetchToken,
  enabled = [],
  limits = {},
  setupJobs = SETUP_JOBS,
  jobs = POST_MERGE_JOBS,
  alert = async () => {},
  onError = () => {},
  now = () => new Date(),
}) {
  if (enabled.length === 0) throw new Error('Post-merge Verification has no enabled jobs');
  const unknown = enabled.filter((name) => !jobs.some((job) => job.name === name));
  if (unknown.length > 0) throw new Error(`Unknown Post-merge jobs: ${unknown.join(', ')}`);
  const state = () => foldPostMerge(ledger.events());

  async function announce() {
    for (const { run, jobs: names } of pendingAlerts(state()))
      try {
        await alert(alertText(run, names));
        ledger.append('ops-alerted', null, { runId: run.runId, jobs: names });
      } catch (error) {
        onError(error);
      }
  }

  const covers = (run) => enabled.every((name) => run.enabled.includes(name));

  function nextTarget() {
    const head = fetchBranch(repo, { token: fetchToken });
    const { last, lastPassed, errors } = state();
    if (last?.head === head && covers(last)) {
      if (last.verdict !== 'error' || errors >= ERROR_LIMIT) return undefined;
      if (Date.parse(last.retryAt) > now().getTime()) return undefined;
    }
    const usable = lastPassed && covers(lastPassed) && isAncestor(repo, lastPassed.head, head);
    return { head, base: usable ? lastPassed.head : null };
  }

  async function verify({ head, base }) {
    const runId = randomUUID().slice(0, 8);
    const dir = join(workDir, runId);
    const note = (kind, payload) => ledger.append(kind, null, { runId, head, ...payload });
    note('post-merge-started', { base, enabled });
    const finish = (verdict, reason, failing = []) => {
      const { last, errors } = state();
      const delay = ERROR_BACKOFF_MS * (last?.head === head ? errors + 1 : 1);
      const retryAt = verdict === 'error' ? new Date(now().getTime() + delay).toISOString() : null;
      return note('post-merge-finished', { verdict, reason, failing, retryAt });
    };
    try {
      mkdirSync(workDir, { recursive: true });
      if (storeDir) mkdirSync(storeDir, { recursive: true });
      addWorktree(repo, head, dir);
      const gitMounts = worktreeGitMounts(dir);
      const run = async (job) => {
        const result = await runJob({
          job: { ...job, limits, env: { ...COMMON_ENV, ...job.env } },
          dir,
          runId,
          runner,
          image,
          logDir,
          gitMounts,
          storeDir,
        });
        note('job-finished', result);
        return result.exit;
      };
      const plan = {
        name: 'plan',
        argv: ['node', 'scripts/gate/post-merge-plan.mjs', '--write', ...(base ? [base] : [])],
        timeoutMs: 5 * MINUTE,
      };
      for (const job of [...setupJobs, plan])
        if ((await run(job)) !== 0) return finish('error', `${job.name} failed`);
      const selected = readPlan(dir);
      note('post-merge-planned', selected);
      const required = base ? PLANNED_FOR[selected.tests] : jobs.map(({ name }) => name);
      const missing = required.filter(
        (name) => enabled.includes(name) && !selected.jobs.includes(name),
      );
      if (missing.length > 0) return finish('error', `The CI Plan lacks ${missing.join(', ')}`);
      const failing = [];
      const killed = [];
      for (const name of selected.jobs) {
        const job = enabled.includes(name) && jobs.find((candidate) => candidate.name === name);
        if (!job) {
          note('job-finished', { name, skipped: 'not-enabled' });
          continue;
        }
        const exit = await run(job);
        if (INFRASTRUCTURE_EXITS.has(exit)) killed.push(name);
        else if (exit !== 0) failing.push(name);
      }
      if (failing.length > 0)
        return finish(
          'fail',
          killed.length > 0 ? `also killed: ${killed.join(', ')}` : null,
          failing,
        );
      if (killed.length > 0) return finish('error', `killed: ${killed.join(', ')}`);
      return finish('pass', null);
    } catch (error) {
      return finish('error', error.message.split('\n')[0]);
    } finally {
      discardWorktree(repo, dir);
    }
  }

  let busy = false;
  async function runNext() {
    if (busy) return undefined;
    busy = true;
    try {
      await announce();
      const target = nextTarget();
      if (!target) return undefined;
      await verify(target);
      await announce();
      return state().last;
    } finally {
      busy = false;
    }
  }

  function recoverInterrupted() {
    const { unfinished } = state();
    for (const { runId, head } of unfinished) {
      reclaimRun({ runner, workDir, runId });
      ledger.append('post-merge-finished', null, {
        runId,
        head,
        verdict: 'interrupted',
        reason: 'interrupted',
        failing: [],
        retryAt: null,
      });
    }
    pruneWorktrees(repo);
    return unfinished.map(({ runId }) => runId);
  }

  function status() {
    const { unfinished, lastPassed, lastChecked, last } = state();
    const skipped = (lastPassed?.jobs ?? []).filter((job) => job.skipped).map(({ name }) => name);
    return {
      lastVerified: lastPassed?.head ?? null,
      verifiedJobs: lastPassed?.enabled ?? [],
      notRun: skipped,
      lastChecked: lastChecked?.head ?? null,
      failing: lastChecked?.verdict === 'fail' ? lastChecked.failing : [],
      run: unfinished.at(-1) ?? last ?? null,
    };
  }

  return { runNext, recoverInterrupted, status };
}
