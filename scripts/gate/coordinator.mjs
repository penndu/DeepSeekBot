import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  addWorktree,
  changedPaths,
  fetchBranch,
  fetchPullRequest,
  isAncestor,
  makeCandidate,
  pruneWorktrees,
  removeWorktree,
  worktreeGitMounts,
} from './candidate.mjs';
import { PREFETCH_JOB, runJob, THIN_GATE_JOBS } from './jobs.mjs';
import { entryFor, foldEntries, latestRun, nextEntry, validLane } from './queue.mjs';
import { exportLockInputs, lockInputsKey, storePlan } from './store.mjs';

const ACTIVE = new Set(['queued', 'running']);
const HUMAN_LABEL = 'needs-human';

export class GateRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function checkPull(pull, sha) {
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
  if (pull.labels?.includes(HUMAN_LABEL)) {
    throw new GateRefusal(
      'needs-human',
      'needs-human pull requests need Pre-merge Evidence (ADR-0392), which the gate does not check yet',
    );
  }
}

function dockerVolume(args) {
  execFileSync('docker', ['volume', ...args], { stdio: 'ignore', windowsHide: true });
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
  storeVolume,
  humanArea = () => undefined,
  now = () => new Date(),
}) {
  const entries = (pr) => foldEntries(ledger.events(pr));
  const hydrated = new Set();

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

  async function prepareStore({ base, candidate, runId, record }) {
    if (!jobs.some((job) => job.store === 'read')) return { cleanup: () => {} };
    const plan = storePlan({
      baseKey: lockInputsKey(repo, base),
      candidateKey: lockInputsKey(repo, candidate),
      sharedVolume: storeVolume,
      runId,
    });
    const sourceRev = plan.source === 'base' ? base : candidate;
    const key = lockInputsKey(repo, sourceRev);
    const cleanup = () => {
      if (plan.mode === 'private') dockerVolume(['rm', '--force', plan.volume]);
    };
    if (plan.mode === 'shared' && hydrated.has(key)) return { volume: plan.volume, cleanup };
    const lockDir = join(workDir, `${runId}-lock`);
    try {
      exportLockInputs(repo, sourceRev, lockDir);
      const result = await runJob({
        job: PREFETCH_JOB,
        dir: lockDir,
        runId,
        runner,
        image,
        logDir,
        storeVolume: plan.volume,
      });
      record({ ...result, store: plan.mode });
      if (result.exit !== 0) return { failed: true, cleanup };
      if (plan.mode === 'shared') hydrated.add(key);
      return { volume: plan.volume, cleanup };
    } finally {
      rmSync(lockDir, { recursive: true, force: true });
    }
  }

  async function verify(entry) {
    const runId = randomUUID().slice(0, 8);
    const date = now().toISOString();
    const { head, base } = fetchPullRequest(repo, entry.pr, { token: fetchToken });
    if (head !== entry.sha) {
      ledger.append('dropped', entry.pr, { entrySeq: entry.queuedSeq, reason: 'head-moved' });
      return;
    }
    const guarded = changedPaths(repo, base, head).filter((path) => humanArea(path));
    if (guarded.length > 0) {
      ledger.append('dropped', entry.pr, {
        entrySeq: entry.queuedSeq,
        reason: 'needs-human',
        paths: guarded.slice(0, 20),
      });
      return;
    }
    const candidate = makeCandidate(repo, { base, head, pr: entry.pr, date });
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
      store = await prepareStore({ base, candidate: candidate.sha, runId, record });
      if (store.failed) return finish('fail', `job:${PREFETCH_JOB.name}`);
      for (const job of jobs) {
        const result = await runJob({
          job,
          dir,
          runId,
          runner,
          image,
          logDir,
          gitMounts,
          storeVolume: store.volume,
        });
        record(result);
        if (result.exit !== 0) return finish('fail', `job:${job.name}`);
      }
      const pull = await github.pull(entry.pr);
      if (pull.state !== 'open' || pull.head !== entry.sha || pull.labels?.includes(HUMAN_LABEL)) {
        return finish('fail', 'head-moved');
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
    const entry = nextEntry(foldEntries(ledger.events()));
    if (!entry) return undefined;
    try {
      checkPull(await github.pull(entry.pr), entry.sha);
    } catch (error) {
      if (!(error instanceof GateRefusal)) throw error;
      ledger.append('dropped', entry.pr, { entrySeq: entry.queuedSeq, reason: error.code });
      return entryFor(entries(entry.pr), entry.pr);
    }
    await verify(entry);
    return entryFor(entries(entry.pr), entry.pr);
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

  function recoverInterrupted() {
    const stranded = foldEntries(ledger.events()).filter((entry) => entry.status === 'running');
    for (const entry of stranded) {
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
    reconcileLandings,
    recoverInterrupted,
    status: (pr) => entryFor(entries(pr), pr),
    entries: () => foldEntries(ledger.events()),
  };
}
