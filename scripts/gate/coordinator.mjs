import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  addWorktree,
  fetchPullRequest,
  makeCandidate,
  removeWorktree,
  worktreeGitMounts,
} from './candidate.mjs';
import { LOCK_INPUTS, PREFETCH_JOB, runJob, THIN_GATE_JOBS } from './jobs.mjs';
import { entryFor, foldEntries, latestRun, nextEntry, validLane } from './queue.mjs';

const ACTIVE = new Set(['queued', 'running']);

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

  async function verify(entry, pull) {
    const runId = randomUUID().slice(0, 8);
    const date = now().toISOString();
    const { head, base } = fetchPullRequest(repo, entry.pr, { token: fetchToken });
    if (head !== entry.sha || pull.head !== entry.sha) {
      ledger.append('dropped', entry.pr, { entrySeq: entry.queuedSeq, reason: 'head-moved' });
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
    if (candidate.conflict) return finish('fail', 'conflict');
    const dir = join(workDir, runId);
    mkdirSync(workDir, { recursive: true });
    addWorktree(repo, candidate.sha, dir);
    const gitMounts = worktreeGitMounts(dir);
    const record = (result) =>
      ledger.append('job-finished', entry.pr, { entrySeq: entry.queuedSeq, runId, ...result });
    try {
      if (jobs.some((job) => job.store === 'read')) {
        const lockDir = join(workDir, `${runId}-lock`);
        mkdirSync(lockDir, { recursive: true });
        for (const input of LOCK_INPUTS) {
          if (existsSync(join(dir, input))) {
            cpSync(join(dir, input), join(lockDir, input), { recursive: true });
          }
        }
        try {
          const result = await runJob({
            job: PREFETCH_JOB,
            dir: lockDir,
            runId,
            runner,
            image,
            logDir,
            storeVolume,
          });
          record(result);
          if (result.exit !== 0) return finish('fail', `job:${PREFETCH_JOB.name}`);
        } finally {
          rmSync(lockDir, { recursive: true, force: true });
        }
      }
      for (const job of jobs) {
        const result = await runJob({
          job,
          dir,
          runId,
          runner,
          image,
          logDir,
          gitMounts,
          storeVolume,
        });
        record(result);
        if (result.exit !== 0) return finish('fail', `job:${job.name}`);
      }
      return finish('pass', null);
    } finally {
      removeWorktree(repo, dir);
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
    const pull = await github.pull(entry.pr);
    try {
      checkPull(pull, entry.sha);
    } catch (error) {
      if (!(error instanceof GateRefusal)) throw error;
      ledger.append('dropped', entry.pr, { entrySeq: entry.queuedSeq, reason: error.code });
      return entryFor(entries(entry.pr), entry.pr);
    }
    await verify(entry, pull);
    return entryFor(entries(entry.pr), entry.pr);
  }

  function recordLanding({ pr, runId, sha, by }) {
    const entry = entryFor(entries(pr), pr);
    const run = latestRun(entry);
    if (entry?.status !== 'passed' || run?.runId !== runId || run.candidate !== sha) {
      throw new GateRefusal('not-landable', 'Only the latest passing Candidate Commit can land');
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

  return {
    queue,
    runNext,
    recordLanding,
    status: (pr) => entryFor(entries(pr), pr),
    entries: () => foldEntries(ledger.events()),
  };
}
