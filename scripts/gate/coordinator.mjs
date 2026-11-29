import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  addWorktree,
  treePaths,
  fetchBranch,
  fetchPullRequest,
  isAncestor,
  makeCandidate,
  pruneWorktrees,
  removeWorktree,
  worktreeGitMounts,
} from './candidate.mjs';
import { runJob, splitScriptJob, THIN_GATE_JOBS } from './jobs.mjs';
import { entryFor, foldEntries, latestRun, nextEntry, validLane } from './queue.mjs';
import { lockInputsKey, storePlan } from './store.mjs';
import { verifierChanges } from './verifier.mjs';

const ACTIVE = new Set(['queued', 'running']);
const HUMAN_LABEL = 'needs-human';
const WRITER_PERMISSIONS = new Set(['admin', 'maintain', 'write']);
const RETRY_LIMIT = 3;
const RETRY_BACKOFF_MS = 30_000;

export class GateRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function readPackageJson(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  } catch {
    return undefined;
  }
}

function treeModified(dir) {
  const status = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {
    cwd: dir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  return status.trim().length > 0;
}

export function forStore(job, mode) {
  if (mode !== 'shared' || !job.sharedStoreArgv) return job;
  return { ...job, argv: [...job.argv, ...job.sharedStoreArgv] };
}

export function jobStages(jobs) {
  const stages = [];
  jobs.forEach((job, index) => {
    const key = job.stage ?? `serial-${index}`;
    const last = stages.at(-1);
    if (last && last.key === key) last.jobs.push(job);
    else stages.push({ key, jobs: [job] });
  });
  return stages.map((stage) => stage.jobs);
}

export function checkPull(pull, sha) {
  if (pull.state !== 'open') throw new GateRefusal('not-open', 'The pull request is not open');
  if (pull.baseRef !== 'main') {
    throw new GateRefusal(
      'stacked',
      `The pull request targets ${pull.baseRef}; stacked pull requests wait for their base to land`,
    );
  }
  if (pull.head !== sha) {
    throw new GateRefusal('head-moved', `The pull request head is ${pull.head}, not ${sha}`);
  }
  if (pull.fork !== false) {
    throw new GateRefusal(
      'needs-human',
      'Pull requests from forks, or of unknown origin, need Vain',
    );
  }
  if (!WRITER_PERMISSIONS.has(pull.authorPermission)) {
    throw new GateRefusal('needs-human', 'Authors without write access need Vain');
  }
  if (pull.labels?.includes(HUMAN_LABEL)) {
    throw new GateRefusal(
      'needs-human',
      'needs-human pull requests need Pre-merge Evidence (ADR-0392), which the gate does not check yet',
    );
  }
}

export function createGate({
  ledger,
  repo,
  github,
  runner = 'docker',
  image,
  workDir,
  logDir,
  jobs = THIN_GATE_JOBS,
  fetchToken,
  storeDir,
  humanArea = () => undefined,
  now = () => new Date(),
}) {
  const entries = (pr) => foldEntries(ledger.events(pr));

  async function queue({ pr, sha, lane = 'normal', by }) {
    if (!Number.isInteger(pr) || pr <= 0) throw new GateRefusal('bad-request', 'Invalid PR number');
    if (!/^[0-9a-f]{40}$/.test(sha ?? '')) {
      throw new GateRefusal('bad-request', 'Queue with the full 40-character head SHA');
    }
    if (!validLane(lane)) throw new GateRefusal('bad-request', `Unknown lane: ${lane}`);
    checkPull(await github.pull(pr), sha);
    const existing = entryFor(entries(pr), pr);
    if (existing && ACTIVE.has(existing.status)) {
      if (existing.sha === sha) return existing;
      ledger.append('dropped', pr, { entrySeq: existing.queuedSeq, reason: 'requeued' });
    }
    ledger.append('queued', pr, { sha, lane, by });
    return entryFor(entries(pr), pr);
  }

  function prepareStore({ base, candidate, runId }) {
    if (!jobs.some((job) => job.store)) return { cleanup: () => {} };
    const plan = storePlan({
      baseKey: lockInputsKey(repo, base),
      candidateKey: lockInputsKey(repo, candidate),
      sharedDir: storeDir,
      workDir,
      runId,
    });
    mkdirSync(plan.dir, { recursive: true });
    const cleanup = () => {
      if (plan.mode === 'private') rmSync(plan.dir, { recursive: true, force: true });
    };
    return { dir: plan.dir, mode: plan.mode, cleanup };
  }

  async function verify(entry) {
    const runId = randomUUID().slice(0, 8);
    const date = now().toISOString();
    const { head, base } = fetchPullRequest(repo, entry.pr, { token: fetchToken });
    if (head !== entry.sha) {
      ledger.append('dropped', entry.pr, { entrySeq: entry.queuedSeq, reason: 'head-moved' });
      return;
    }
    const candidate = makeCandidate(repo, { base, head, pr: entry.pr, date });
    if (!candidate.conflict) {
      const changed = treePaths(repo, base, candidate.sha);
      const guarded = [
        ...changed.filter((path) => humanArea(path)),
        ...verifierChanges({ repo, base, candidate: candidate.sha, changed }),
      ];
      if (guarded.length > 0) {
        ledger.append('dropped', entry.pr, {
          entrySeq: entry.queuedSeq,
          reason: 'needs-human',
          paths: guarded.slice(0, 20),
        });
        return;
      }
    }
    ledger.append('run-started', entry.pr, {
      entrySeq: entry.queuedSeq,
      runId,
      base,
      head,
      date,
      candidate: candidate.sha ?? null,
    });
    const finish = (verdict, reason) =>
      ledger.append('run-finished', entry.pr, {
        entrySeq: entry.queuedSeq,
        runId,
        verdict,
        reason,
      });
    const record = (result) =>
      ledger.append('job-finished', entry.pr, { entrySeq: entry.queuedSeq, runId, ...result });
    if (candidate.conflict) return finish('fail', 'conflict');
    const dir = join(workDir, runId);
    let store;
    try {
      mkdirSync(workDir, { recursive: true });
      addWorktree(repo, candidate.sha, dir);
      const gitMounts = worktreeGitMounts(dir);
      store = prepareStore({ base, candidate: candidate.sha, runId });
      const packageJson = readPackageJson(dir);
      for (const stage of jobStages(jobs)) {
        if (stage.some((job) => job.readOnly) && treeModified(dir)) {
          return finish('fail', 'install-modified-tree');
        }
        const results = await Promise.all(
          stage.map((job) =>
            runJob({
              job: splitScriptJob(forStore(job, store.mode), packageJson),
              dir,
              runId,
              runner,
              image,
              logDir,
              gitMounts,
              storeDir: store.dir,
            }),
          ),
        );
        stage.forEach((job, index) =>
          record(job.store ? { ...results[index], store: store.mode } : results[index]),
        );
        const failed = stage.find((_, index) => results[index].exit !== 0);
        if (failed) return finish('fail', `job:${failed.name}`);
      }
      try {
        checkPull(await github.pull(entry.pr), entry.sha);
      } catch (error) {
        if (!(error instanceof GateRefusal)) throw error;
        return finish('fail', error.code);
      }
      return finish('pass', null);
    } catch (error) {
      return finish('fail', `error: ${error.message.split('\n')[0]}`);
    } finally {
      store?.cleanup();
      try {
        removeWorktree(repo, dir);
      } catch {
        rmSync(dir, { recursive: true, force: true });
        pruneWorktrees(repo);
      }
    }
  }

  let busy = false;
  async function runNext() {
    if (busy) return undefined;
    busy = true;
    try {
      return await runOne();
    } finally {
      busy = false;
    }
  }

  async function runOne() {
    const entry = nextEntry(foldEntries(ledger.events()), now());
    if (!entry) return undefined;
    try {
      checkPull(await github.pull(entry.pr), entry.sha);
      await verify(entry);
    } catch (error) {
      if (error instanceof GateRefusal) {
        ledger.append('dropped', entry.pr, { entrySeq: entry.queuedSeq, reason: error.code });
      } else if (entry.failures + 1 >= RETRY_LIMIT) {
        ledger.append('dropped', entry.pr, {
          entrySeq: entry.queuedSeq,
          reason: `error: ${error.message.split('\n')[0]}`,
        });
      } else {
        ledger.append('attempt-failed', entry.pr, {
          entrySeq: entry.queuedSeq,
          reason: error.message.split('\n')[0],
          retryAt: new Date(
            now().getTime() + RETRY_BACKOFF_MS * (entry.failures + 1),
          ).toISOString(),
        });
      }
    }
    return entryFor(entries(entry.pr), entry.pr);
  }

  async function eligibility({ pr, runId, sha }) {
    const current = () => {
      const entry = entryFor(entries(pr), pr);
      const run = latestRun(entry);
      if (entry?.status !== 'passed' || run?.runId !== runId || run.candidate !== sha) {
        throw new GateRefusal(
          'not-landable',
          `PR #${pr} has no passing run ${runId} for Candidate Commit ${sha}`,
        );
      }
      return entry;
    };
    const entry = current();
    checkPull(await github.pull(pr), entry.sha);
    return current();
  }

  function landedOnMain(candidateSha) {
    const main = fetchBranch(repo, { token: fetchToken });
    return isAncestor(repo, candidateSha, main);
  }

  function recordLanding({ pr, runId, sha, by }) {
    const entry = entryFor(entries(pr), pr);
    const run = latestRun(entry);
    if (entry?.status === 'landed' && entry.landed.candidate === sha) return entry;
    if (entry?.status !== 'passed' || run?.runId !== runId || run.candidate !== sha) {
      throw new GateRefusal('not-landable', 'Only the latest passing Candidate Commit can land');
    }
    if (!landedOnMain(sha)) {
      throw new GateRefusal('not-on-main', `main does not contain Candidate Commit ${sha}`);
    }
    ledger.append('landed', pr, {
      entrySeq: entry.queuedSeq,
      runId,
      candidate: sha,
      delegated: true,
      by,
    });
    return entryFor(entries(pr), pr);
  }

  function reconcileLandings() {
    const passed = foldEntries(ledger.events()).filter((entry) => entry.status === 'passed');
    if (passed.length === 0) return [];
    const main = fetchBranch(repo, { token: fetchToken });
    const landed = [];
    for (const entry of passed) {
      const run = latestRun(entry);
      if (!isAncestor(repo, run.candidate, main)) continue;
      ledger.append('landed', entry.pr, {
        entrySeq: entry.queuedSeq,
        runId: run.runId,
        candidate: run.candidate,
        delegated: true,
        by: 'reconciled',
      });
      landed.push(entry.pr);
    }
    return landed;
  }

  function reclaimRun(runId) {
    if (runner === 'docker') {
      try {
        const ids = execFileSync('docker', ['ps', '-aq', '--filter', `name=gate-${runId}-`], {
          encoding: 'utf8',
          windowsHide: true,
        })
          .split('\n')
          .filter(Boolean);
        if (ids.length > 0) {
          execFileSync('docker', ['rm', '--force', ...ids], { stdio: 'ignore', windowsHide: true });
        }
      } catch {}
    }
    for (const path of [join(workDir, runId), join(workDir, `${runId}-store`)]) {
      rmSync(path, { recursive: true, force: true });
    }
  }

  function recoverInterrupted() {
    const stranded = foldEntries(ledger.events()).filter((entry) => entry.status === 'running');
    for (const entry of stranded) {
      reclaimRun(latestRun(entry).runId);
      ledger.append('run-finished', entry.pr, {
        entrySeq: entry.queuedSeq,
        runId: latestRun(entry).runId,
        verdict: 'fail',
        reason: 'interrupted',
      });
      ledger.append('queued', entry.pr, { sha: entry.sha, lane: entry.lane, by: 'recovered' });
    }
    pruneWorktrees(repo);
    return stranded.map((entry) => entry.pr);
  }

  return {
    queue,
    runNext,
    recordLanding,
    eligibility,
    reconcileLandings,
    recoverInterrupted,
    status: (pr) => entryFor(entries(pr), pr),
    entries: () => foldEntries(ledger.events()),
  };
}
